import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { UserQueryDto } from './dto/user-query.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { DeleteProfileDto } from './dto/delete-profile.dto';
import * as bcrypt from 'bcrypt';

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userQuery: UserQueryDto) {
    const { page, limit, sortOrder, sortBy, search, role } = userQuery;

    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(role && { role }),
      ...(search && {
        OR: [
          {
            name: {
              contains: search,
              mode: 'insensitive',
            },
          },
          {
            email: {
              contains: search,
              mode: 'insensitive',
            },
          },
        ],
      }),
    };

    const orderBy: Prisma.UserOrderByWithRelationInput[] = [
      {
        [sortBy]: sortOrder,
      },
      {
        id: sortOrder,
      },
    ];

    const [users, total] = await this.prisma.$transaction(
      [
        this.prisma.user.findMany({
          where,
          skip,
          take: limit,
          orderBy,
          select: userSelect,
        }),

        this.prisma.user.count({ where }),
      ],
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );

    return {
      data: users,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(userId: number, role: Role, id: number) {
    if (role !== Role.ADMIN && userId !== id) {
      throw new ForbiddenException(
        'You are not authorized to access this user profile',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id, deletedAt: null },
      select: userSelect,
    });

    if (!user) {
      throw new NotFoundException(`User with the id ${id} is not found.`);
    }

    return user;
  }

  async findUserTasks(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        name: true,
        tasks: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!user) {
      throw new NotFoundException(`User with id ${userId} is not found.`);
    }

    return user;
  }

  async updateProfile(userId: number, updateProfileDto: UpdateProfileDto) {
    return this.updateUserRecord(userId, {
      name: updateProfileDto.name,
    });
  }

  async updateUser(userId: number, updateUserDto: UpdateUserDto) {
    const { name, role } = updateUserDto;

    if (name === undefined && role === undefined) {
      throw new BadRequestException(
        'At least one property should be available to update',
      );
    }
    return this.updateUserRecord(userId, {
      ...(name !== undefined && { name }),
      ...(role !== undefined && { role }),
    });
  }

  private async updateUserRecord(
    userId: number,
    data: {
      name?: string;
      role?: Role;
    },
  ) {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            if (data.role === Role.USER) {
              const targetUser = await tx.user.findUnique({
                where: { id: userId, deletedAt: null },
                select: { role: true },
              });

              if (!targetUser) {
                throw new NotFoundException(
                  `User with ID ${userId} is not found`,
                );
              }

              if (targetUser.role === Role.ADMIN) {
                const adminCount = await tx.user.count({
                  where: { role: Role.ADMIN, deletedAt: null },
                });

                if (adminCount <= 1) {
                  throw new ConflictException('Cannot demote the last Admin');
                }
              }
            }

            return tx.user.update({
              where: { id: userId, deletedAt: null },
              data,
              select: userSelect,
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2025') {
            throw new NotFoundException(`User with ID ${userId} is not found`);
          }

          if (error.code === 'P2034') {
            continue;
          }
        }

        throw error;
      }
    }

    throw new ConflictException(
      'Unable to update user due to concurrent changes. Please try again.',
    );
  }

  async deleteMyProfile(userId: number, deleteProfileDto: DeleteProfileDto) {
    const { password } = deleteProfileDto;

    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: { passwordHash: true },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException(`Invalid credentials`);
    }

    return this.softDeleteUser(userId, userId);
  }

  async deleteUser(adminId: number, userId: number) {
    if (adminId === userId) {
      throw new BadRequestException(
        'To delete your own account, use DELETE /users/me with password confirmation.',
      );
    }
    return this.softDeleteUser(userId, adminId);
  }

  private async softDeleteUser(userId: number, deletedBy: number) {
    const maxAttempts = 3;

    const response = {
      message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const user = await tx.user.findUnique({
              where: { id: userId },
              select: {
                id: true,
                role: true,
                deletedAt: true,
              },
            });

            if (!user) {
              throw new NotFoundException(`User with id ${userId} not found.`);
            }

            if (user.deletedAt !== null) {
              return response;
            }

            if (user.role === Role.ADMIN) {
              const adminCount = await tx.user.count({
                where: { role: Role.ADMIN, deletedAt: null },
              });

              if (adminCount <= 1) {
                throw new ConflictException(`Cannot delete the last Admin`);
              }
            }

            const deletedAt = new Date();

            await tx.user.update({
              where: { id: userId, deletedAt: null },
              data: { deletedAt, deletedBy },
              select: { id: true },
            });

            await tx.task.updateMany({
              where: { userId, deletedAt: null },
              data: { deletedAt, deletedBy },
            });

            return response;
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2025') {
            throw new NotFoundException(`User with ID ${userId} is not found`);
          }

          if (error.code === 'P2034') {
            continue;
          }
        }

        throw error;
      }
    }

    throw new ConflictException(
      'Unable to delete user due to concurrent changes. Please try again.',
    );
  }

  async ensureUserExists(
    id: number,
    client: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const user = await client.user.findUnique({
      where: { id, deletedAt: null },
      select: { id: true },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} is not found`);
    }
  }

  async findUserForAuthentication(userId: number) {
    return await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });
  }
}
