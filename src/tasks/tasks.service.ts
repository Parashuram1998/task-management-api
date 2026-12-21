import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { UsersService } from '../users/users.service';
import { TaskQueryDto } from './dto/task-query-dto';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userService: UsersService,
  ) {}

  async findAll(userId: number, taskQueryDto: TaskQueryDto) {
    const { page, limit, sortBy, sortOrder, search, status } = taskQueryDto;
    const skip = (page - 1) * limit;

    const where: Prisma.TaskWhereInput = {
      deletedAt: null,
      userId,
      ...(status && { status }),
      ...(search && {
        title: {
          contains: search,
          mode: 'insensitive',
        },
      }),
    };

    const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
      {
        [sortBy]: sortOrder,
      },
      {
        id: sortOrder,
      },
    ];

    const [tasks, total] = await this.prisma.$transaction(
      [
        this.prisma.task.findMany({
          where,
          skip,
          take: limit,
          orderBy,
        }),
        this.prisma.task.count({ where }),
      ],
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );

    return {
      data: tasks,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(userId: number, id: number) {
    const task = await this.prisma.task.findUnique({
      where: { userId, id, deletedAt: null },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task with ID ' + id + ' is not found');
    }

    return task;
  }

  async create(userId: number, createTaskDto: CreateTaskDto) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            await this.userService.ensureUserExists(userId, tx);

            return tx.task.create({
              data: {
                ...createTaskDto,
                user: {
                  connect: { id: userId },
                },
              },
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          if (error.code === 'P2003' || error.code === 'P2025') {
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
      'Unable to create task due to concurrent changes. Please try again.',
    );
  }

  async update(userId: number, id: number, updateTaskDto: UpdateTaskDto) {
    try {
      return await this.prisma.task.update({
        where: {
          id,
          userId,
          deletedAt: null,
        },
        data: updateTaskDto,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException(`Task with ID ${id} is not found`);
      }

      throw error;
    }
  }

  async remove(userId: number, id: number) {
    try {
      const task = await this.prisma.task.delete({
        where: {
          id,
          userId,
          deletedAt: null,
        },
      });

      return {
        message: `Task with id ${id} has been deleted`,
        data: task,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException(`Task with ID ${id} is not found`);
      }

      throw error;
    }
  }
}
