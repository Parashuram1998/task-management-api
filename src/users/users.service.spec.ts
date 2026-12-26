import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { Role, TaskStatus } from '../generated/prisma/enums';
import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { UserQueryDto } from './dto/user-query.dto';
import { UserSortBy } from './enums/user-sort-by.enum';
import { SortOrder } from '../common/enum/sort-order.enum';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';

import type { UsersService as UsersServiceType } from './users.service';
import { DeleteProfileDto } from './dto/delete-profile.dto';

const mockBcryptCompare =
  jest.fn<(password: string, hash: string) => Promise<boolean>>();

jest.unstable_mockModule('bcrypt', () => ({
  compare: mockBcryptCompare,
}));

type MockUserRecord = Awaited<ReturnType<UsersServiceType['findOne']>>;

type MockUserTasks = Awaited<ReturnType<UsersServiceType['findUserTasks']>>;

type MockAuthenticationUser = NonNullable<
  Awaited<ReturnType<UsersServiceType['findUserForAuthentication']>>
>;

type MockUserLookup =
  | MockUserRecord
  | MockUserTasks
  | MockAuthenticationUser
  | { id: number }
  | { role: Role }
  | { passwordHash: string | null }
  | { id: number; role: Role; deletedAt: Date | null }
  | null;

type PaginationTransactionResult = [MockUserRecord[], number];

type TransactionResult =
  PaginationTransactionResult | MockUserRecord | { message: string };

type TransactionCallback = (
  tx: Prisma.TransactionClient,
) => Promise<TransactionResult>;

type TransactionInput = Prisma.PrismaPromise<unknown>[] | TransactionCallback;

type TransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

describe('UsersService', () => {
  let service: UsersServiceType;

  const mockPrisma = {
    user: {
      findMany:
        jest.fn<(args: Prisma.UserFindManyArgs) => Promise<MockUserRecord[]>>(),

      findUnique:
        jest.fn<(args: Prisma.UserFindUniqueArgs) => Promise<MockUserLookup>>(),

      count: jest.fn<(args: Prisma.UserCountArgs) => Promise<number>>(),

      update:
        jest.fn<(args: Prisma.UserUpdateArgs) => Promise<MockUserRecord>>(),
    },

    task: {
      updateMany:
        jest.fn<
          (args: Prisma.TaskUpdateManyArgs) => Promise<Prisma.BatchPayload>
        >(),
    },

    $transaction:
      jest.fn<
        (
          input: TransactionInput,
          options?: TransactionOptions,
        ) => Promise<TransactionResult>
      >(),
  };

  const mockTransactionClient = {
    user: {
      findUnique:
        jest.fn<(args: Prisma.UserFindUniqueArgs) => Promise<MockUserLookup>>(),

      count: jest.fn<(args: Prisma.UserCountArgs) => Promise<number>>(),

      update:
        jest.fn<
          (
            args: Prisma.UserUpdateArgs,
          ) => Promise<MockUserRecord | { id: number }>
        >(),
    },

    task: {
      updateMany:
        jest.fn<
          (args: Prisma.TaskUpdateManyArgs) => Promise<Prisma.BatchPayload>
        >(),
    },
  };

  const transactionClient =
    mockTransactionClient as unknown as Prisma.TransactionClient;

  const mockUserSelect = {
    id: true,
    name: true,
    email: true,
    role: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,
  } satisfies Prisma.UserSelect;

  const mockUser: MockUserRecord = {
    id: 5,
    name: 'Test User',
    email: 'test@example.com',
    role: Role.USER,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
    deletedAt: null,
  };

  const mockUserTasks: MockUserTasks = {
    id: mockUser.id,
    name: mockUser.name,
    tasks: [
      {
        id: 11,
        title: 'Learn NestJS',
        description: 'Complete UsersService unit testing',
        status: TaskStatus.IN_PROGRESS,
        userId: mockUser.id,
        createdAt: new Date('2026-12-02T10:00:00Z'),
        updatedAt: new Date('2026-12-02T10:00:00Z'),
        deletedAt: null,
        deletedBy: null,
      },
      {
        id: 10,
        title: 'Learn Prisma',
        description: 'Understand Prisma transactions',
        status: TaskStatus.COMPLETED,
        userId: mockUser.id,
        createdAt: new Date('2026-12-01T10:00:00Z'),
        updatedAt: new Date('2026-12-01T10:00:00Z'),
        deletedAt: null,
        deletedBy: null,
      },
    ],
  };

  const createPrismaError = (code: string) =>
    new Prisma.PrismaClientKnownRequestError(`Prisma error: ${code}`, {
      code,
      clientVersion: '7.10.1',
    });

  const deleteProfileDto: DeleteProfileDto = {
    password: 'TestPassword123!',
  };

  const mockPasswordHash = 'mocked-password-hash';

  beforeEach(async () => {
    jest.resetAllMocks();

    const { UsersService } = await import('./users.service.js');

    mockPrisma.$transaction.mockImplementation(async (input) => {
      if (typeof input === 'function') {
        return input(transactionClient);
      }

      return [[], 0];
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<UsersServiceType>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return users with pagination information', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    userQuery.page = 2;
    userQuery.limit = 10;

    mockPrisma.$transaction.mockResolvedValue([[mockUser], 21]);

    // Act
    const result = await service.findAll(userQuery);

    // Assert
    expect(result).toStrictEqual({
      data: [mockUser],
      pagination: {
        total: 21,
        page: 2,
        limit: 10,
        totalPages: 3,
      },
    });
  });

  it('should pass correct pagination parameters and exclude deleted users', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    userQuery.page = 3;
    userQuery.limit = 10;

    mockPrisma.$transaction.mockResolvedValue([[mockUser], 21]);

    // Act
    await service.findAll(userQuery);

    // Assert
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
      },
      skip: 20,
      take: 10,
      orderBy: [{ createdAt: SortOrder.DESC }, { id: SortOrder.DESC }],
      select: mockUserSelect,
    });

    expect(mockPrisma.user.count).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
      },
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should apply role and case-insensitive search filters', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    userQuery.role = Role.USER;
    userQuery.search = 'test';

    const expectedWhere: Prisma.UserWhereInput = {
      deletedAt: null,
      role: Role.USER,
      OR: [
        {
          name: {
            contains: 'test',
            mode: 'insensitive',
          },
        },
        {
          email: {
            contains: 'test',
            mode: 'insensitive',
          },
        },
      ],
    };

    mockPrisma.$transaction.mockResolvedValue([[mockUser], 1]);

    // Act
    await service.findAll(userQuery);

    // Assert
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expectedWhere,
      }),
    );

    expect(mockPrisma.user.count).toHaveBeenCalledWith({
      where: expectedWhere,
    });
  });

  it('should not include role and search filters when they are not provided', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    mockPrisma.$transaction.mockResolvedValue([[mockUser], 1]);

    // Act
    await service.findAll(userQuery);

    // Assert
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
        },
      }),
    );

    expect(mockPrisma.user.count).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
      },
    });
  });

  it('should apply requested sorting with id as a secondary sort field', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    userQuery.sortBy = UserSortBy.NAME;
    userQuery.sortOrder = SortOrder.ASC;

    mockPrisma.$transaction.mockResolvedValue([[mockUser], 1]);

    // Act
    await service.findAll(userQuery);

    // Assert
    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ name: SortOrder.ASC }, { id: SortOrder.ASC }],
      }),
    );
  });

  it('should return an empty list with pagination information when no users match', async () => {
    // Arrange
    const userQuery = new UserQueryDto();

    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    // Act
    const result = await service.findAll(userQuery);

    // Assert
    expect(result).toStrictEqual({
      data: [],
      pagination: {
        total: 0,
        page: userQuery.page,
        limit: userQuery.limit,
        totalPages: 0,
      },
    });
  });

  it('should return the user profile when a user accesses their own profile', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue(mockUser);

    // Act
    const result = await service.findOne(userId, Role.USER, userId);

    // Assert
    expect(result).toStrictEqual(mockUser);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: mockUserSelect,
    });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('should allow an Admin to access another user profile', async () => {
    // Arrange
    const adminId = 1;
    const targetUserId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue(mockUser);

    // Act
    const result = await service.findOne(adminId, Role.ADMIN, targetUserId);

    // Assert
    expect(result).toStrictEqual(mockUser);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: targetUserId,
        deletedAt: null,
      },
      select: mockUserSelect,
    });
  });

  it('should throw ForbiddenException when a user accesses another user profile', async () => {
    // Arrange
    const userId = 10;
    const targetUserId = mockUser.id;

    // Act & Assert
    await expect(
      service.findOne(userId, Role.USER, targetUserId),
    ).rejects.toThrow(ForbiddenException);

    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when an authorized user lookup returns null', async () => {
    // Arrange
    const adminId = 1;
    const targetUserId = 99;

    mockPrisma.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(
      service.findOne(adminId, Role.ADMIN, targetUserId),
    ).rejects.toThrow(NotFoundException);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: targetUserId,
        deletedAt: null,
      },
      select: mockUserSelect,
    });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('should return a user with associated tasks', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue(mockUserTasks);

    // Act
    const result = await service.findUserTasks(userId);

    // Assert
    expect(result).toStrictEqual(mockUserTasks);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('should retrieve only active users and active tasks ordered by creation date', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue(mockUserTasks);

    // Act
    await service.findUserTasks(userId);

    // Assert
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        tasks: {
          where: {
            deletedAt: null,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });
  });

  it('should return an empty tasks array when the user has no active tasks', async () => {
    // Arrange
    const userId = mockUser.id;

    const mockUserWithoutTasks: MockUserTasks = {
      id: userId,
      name: mockUser.name,
      tasks: [],
    };

    mockPrisma.user.findUnique.mockResolvedValue(mockUserWithoutTasks);

    // Act
    const result = await service.findUserTasks(userId);

    // Assert
    expect(result).toStrictEqual(mockUserWithoutTasks);
  });

  it('should throw NotFoundException when the user is not found', async () => {
    // Arrange
    const userId = 99;

    mockPrisma.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(service.findUserTasks(userId)).rejects.toThrow(
      NotFoundException,
    );

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  //ensureUserExists

  it('should complete successfully when an active user exists', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      id: userId,
    });

    // Act & Assert
    await expect(service.ensureUserExists(userId)).resolves.toBeUndefined();

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('should throw NotFoundException when an active user does not exist', async () => {
    // Arrange
    const userId = 99;

    mockPrisma.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(service.ensureUserExists(userId)).rejects.toThrow(
      NotFoundException,
    );

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });
  });

  it('should use the provided transaction client instead of the root Prisma client', async () => {
    // Arrange
    const userId = mockUser.id;

    mockTransactionClient.user.findUnique.mockResolvedValue({
      id: userId,
    });

    // Act & Assert
    await expect(
      service.ensureUserExists(userId, transactionClient),
    ).resolves.toBeUndefined();

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledTimes(1);

    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when the user does not exist within the transaction', async () => {
    // Arrange
    const userId = 99;

    mockTransactionClient.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(
      service.ensureUserExists(userId, transactionClient),
    ).rejects.toThrow(NotFoundException);

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
      },
    });

    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });

  //findUserForAuthentication

  it('should return authentication details for an active user', async () => {
    // Arrange
    const userId = mockUser.id;

    const mockAuthenticationUser: MockAuthenticationUser = {
      id: userId,
      email: mockUser.email,
      role: Role.ADMIN,
    };

    mockPrisma.user.findUnique.mockResolvedValue(mockAuthenticationUser);

    // Act
    const result = await service.findUserForAuthentication(userId);

    // Assert
    expect(result).toStrictEqual(mockAuthenticationUser);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('should return null when an active user is not found for authentication', async () => {
    // Arrange
    const userId = 99;

    mockPrisma.user.findUnique.mockResolvedValue(null);

    // Act
    const result = await service.findUserForAuthentication(userId);

    // Assert
    expect(result).toBeNull();

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });
  });

  it('should propagate unexpected database errors during authentication lookup', async () => {
    // Arrange
    const userId = mockUser.id;
    const databaseError = new Error('Database connection failed');

    mockPrisma.user.findUnique.mockRejectedValue(databaseError);

    // Act & Assert
    await expect(service.findUserForAuthentication(userId)).rejects.toBe(
      databaseError,
    );

    expect(mockPrisma.user.findUnique).toHaveBeenCalledTimes(1);
  });

  //updateProfile

  it('should successfully update the user profile', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    const updatedUser: MockUserRecord = {
      ...mockUser,
      name: updateProfileDto.name,
      updatedAt: new Date('2026-12-24T10:00:00Z'),
    };

    mockTransactionClient.user.update.mockResolvedValue(updatedUser);

    // Act
    const result = await service.updateProfile(userId, updateProfileDto);

    // Assert
    expect(result).toStrictEqual(updatedUser);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should update only the name using a Serializable transaction', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateProfileDto = {
      name: 'Updated User',
      email: 'another@example.com',
      role: Role.ADMIN,
    };

    mockTransactionClient.user.update.mockResolvedValue({
      ...mockUser,
      name: updateProfileDto.name,
    });

    // Act
    await service.updateProfile(userId, updateProfileDto);

    // Assert
    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        name: updateProfileDto.name,
      },
      select: mockUserSelect,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });

    expect(mockPrisma.user.update).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.findUnique).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when Prisma returns P2025', async () => {
    // Arrange
    const userId = 99;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    mockTransactionClient.user.update.mockRejectedValue(
      createPrismaError('P2025'),
    );

    // Act & Assert
    await expect(
      service.updateProfile(userId, updateProfileDto),
    ).rejects.toThrow(NotFoundException);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);
  });

  it('should retry the transaction when Prisma returns P2034 and succeed', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    const updatedUser: MockUserRecord = {
      ...mockUser,
      name: updateProfileDto.name,
    };

    mockTransactionClient.user.update
      .mockRejectedValueOnce(createPrismaError('P2034'))
      .mockResolvedValueOnce(updatedUser);

    // Act
    const result = await service.updateProfile(userId, updateProfileDto);

    // Assert
    expect(result).toStrictEqual(updatedUser);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(2);
  });

  it('should throw ConflictException when all transaction attempts fail with P2034', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    mockTransactionClient.user.update.mockRejectedValue(
      createPrismaError('P2034'),
    );

    // Act & Assert
    await expect(
      service.updateProfile(userId, updateProfileDto),
    ).rejects.toThrow(ConflictException);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(3);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(3);
  });

  it('should propagate unexpected errors without retrying the transaction', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    const databaseError = new Error('Database connection failed');

    mockTransactionClient.user.update.mockRejectedValue(databaseError);

    // Act & Assert
    await expect(service.updateProfile(userId, updateProfileDto)).rejects.toBe(
      databaseError,
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);
  });

  //updateUser

  it('should allow an Admin to update only the user name', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      name: 'Updated User',
    };

    const updatedUser: MockUserRecord = {
      ...mockUser,
      name: 'Updated User',
    };

    mockTransactionClient.user.update.mockResolvedValue(updatedUser);

    // Act
    const result = await service.updateUser(userId, updateUserDto);

    // Assert
    expect(result).toStrictEqual(updatedUser);

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        name: 'Updated User',
      },
      select: mockUserSelect,
    });

    expect(mockTransactionClient.user.findUnique).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();
  });

  it('should successfully promote a user to Admin', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.ADMIN,
    };

    const updatedUser: MockUserRecord = {
      ...mockUser,
      role: Role.ADMIN,
    };

    mockTransactionClient.user.update.mockResolvedValue(updatedUser);

    // Act
    const result = await service.updateUser(userId, updateUserDto);

    // Assert
    expect(result).toStrictEqual(updatedUser);

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        role: Role.ADMIN,
      },
      select: mockUserSelect,
    });

    expect(mockTransactionClient.user.findUnique).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();
  });

  it('should update both name and role while ignoring unsupported fields', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto = {
      name: 'Updated Admin',
      role: Role.ADMIN,
      email: 'another@example.com',
    };

    const updatedUser: MockUserRecord = {
      ...mockUser,
      name: 'Updated Admin',
      role: Role.ADMIN,
    };

    mockTransactionClient.user.update.mockResolvedValue(updatedUser);

    // Act
    const result = await service.updateUser(userId, updateUserDto);

    // Assert
    expect(result).toStrictEqual(updatedUser);

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        name: 'Updated Admin',
        role: Role.ADMIN,
      },
      select: mockUserSelect,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });

    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  it('should throw BadRequestException when no update fields are provided', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {};

    // Act & Assert
    await expect(service.updateUser(userId, updateUserDto)).rejects.toThrow(
      BadRequestException,
    );

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();
  });

  it('should update an existing USER to USER without checking the Admin count', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.USER,
    };

    mockTransactionClient.user.findUnique.mockResolvedValue({
      role: Role.USER,
    });

    mockTransactionClient.user.update.mockResolvedValue(mockUser);

    // Act
    const result = await service.updateUser(userId, updateUserDto);

    // Assert
    expect(result).toStrictEqual(mockUser);

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        role: true,
      },
    });

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        role: Role.USER,
      },
      select: mockUserSelect,
    });
  });

  it('should allow Admin demotion when more than one active Admin exists', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.USER,
    };

    mockTransactionClient.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
    });

    mockTransactionClient.user.count.mockResolvedValue(2);

    mockTransactionClient.user.update.mockResolvedValue({
      ...mockUser,
      role: Role.USER,
    });

    // Act
    const result = await service.updateUser(userId, updateUserDto);

    // Assert
    expect(result.role).toBe(Role.USER);

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        role: true,
      },
    });

    expect(mockTransactionClient.user.count).toHaveBeenCalledWith({
      where: {
        role: Role.ADMIN,
        deletedAt: null,
      },
    });

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        role: Role.USER,
      },
      select: mockUserSelect,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should throw ConflictException when demoting the last active Admin', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.USER,
    };

    mockTransactionClient.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
    });

    mockTransactionClient.user.count.mockResolvedValue(1);

    // Act & Assert
    await expect(service.updateUser(userId, updateUserDto)).rejects.toThrow(
      new ConflictException('Cannot demote the last Admin'),
    );

    expect(mockTransactionClient.user.count).toHaveBeenCalledWith({
      where: {
        role: Role.ADMIN,
        deletedAt: null,
      },
    });

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should throw NotFoundException when the target user is unavailable during role update', async () => {
    // Arrange
    const userId = 99;

    const updateUserDto: UpdateUserDto = {
      role: Role.USER,
    };

    mockTransactionClient.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(service.updateUser(userId, updateUserDto)).rejects.toThrow(
      NotFoundException,
    );

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        role: true,
      },
    });

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should revalidate the Admin count after a transaction conflict and prevent last Admin demotion', async () => {
    // Arrange
    const userId = mockUser.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.USER,
    };

    mockTransactionClient.user.findUnique.mockResolvedValue({
      role: Role.ADMIN,
    });

    mockTransactionClient.user.count
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);

    mockTransactionClient.user.update.mockRejectedValueOnce(
      createPrismaError('P2034'),
    );

    // Act & Assert
    await expect(service.updateUser(userId, updateUserDto)).rejects.toThrow(
      new ConflictException('Cannot demote the last Admin'),
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledTimes(2);

    expect(mockTransactionClient.user.count).toHaveBeenCalledTimes(2);

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

    expect(mockPrisma.user.update).not.toHaveBeenCalled();
  });

  //deleteMyProfile

  it('should throw UnauthorizedException when the active user is not found', async () => {
    // Arrange
    const userId = 99;

    mockPrisma.user.findUnique.mockResolvedValue(null);

    // Act & Assert
    await expect(
      service.deleteMyProfile(userId, deleteProfileDto),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      select: {
        passwordHash: true,
      },
    });

    expect(mockBcryptCompare).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('should throw UnauthorizedException when the user has no password hash', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: null,
    });

    // Act & Assert
    await expect(
      service.deleteMyProfile(userId, deleteProfileDto),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockBcryptCompare).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('should throw UnauthorizedException when the provided password is incorrect', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: mockPasswordHash,
    });

    mockBcryptCompare.mockResolvedValue(false);

    // Act & Assert
    await expect(
      service.deleteMyProfile(userId, deleteProfileDto),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockBcryptCompare).toHaveBeenCalledWith(
      deleteProfileDto.password,
      mockPasswordHash,
    );

    expect(mockBcryptCompare).toHaveBeenCalledTimes(1);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

    expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();
  });

  it('should successfully soft delete the user and associated tasks when the password is correct', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: mockPasswordHash,
    });

    mockBcryptCompare.mockResolvedValue(true);

    mockTransactionClient.user.findUnique.mockResolvedValue({
      id: userId,
      role: Role.USER,
      deletedAt: null,
    });

    mockTransactionClient.user.update.mockResolvedValue({
      id: userId,
    });

    mockTransactionClient.task.updateMany.mockResolvedValue({
      count: 2,
    });

    // Act
    const result = await service.deleteMyProfile(userId, deleteProfileDto);

    // Assert
    expect(result).toStrictEqual({
      message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
    });

    expect(mockBcryptCompare).toHaveBeenCalledWith(
      deleteProfileDto.password,
      mockPasswordHash,
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });

    expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
      where: {
        id: userId,
      },
      select: {
        id: true,
        role: true,
        deletedAt: true,
      },
    });

    expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.task.updateMany).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should use the same deletion timestamp and user ID for user and task audit metadata', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: mockPasswordHash,
    });

    mockBcryptCompare.mockResolvedValue(true);

    mockTransactionClient.user.findUnique.mockResolvedValue({
      id: userId,
      role: Role.USER,
      deletedAt: null,
    });

    mockTransactionClient.user.update.mockResolvedValue({
      id: userId,
    });

    mockTransactionClient.task.updateMany.mockResolvedValue({
      count: 2,
    });

    // Act
    await service.deleteMyProfile(userId, deleteProfileDto);

    // Assert
    const userUpdateArgs = mockTransactionClient.user.update.mock.calls[0][0];

    const deletedAt = userUpdateArgs.data.deletedAt;

    expect(deletedAt).toBeInstanceOf(Date);

    expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
      where: {
        id: userId,
        deletedAt: null,
      },
      data: {
        deletedAt,
        deletedBy: userId,
      },
      select: {
        id: true,
      },
    });

    expect(mockTransactionClient.task.updateMany).toHaveBeenCalledWith({
      where: {
        userId,
        deletedAt: null,
      },
      data: {
        deletedAt,
        deletedBy: userId,
      },
    });

    expect(mockPrisma.user.update).not.toHaveBeenCalled();
    expect(mockPrisma.task.updateMany).not.toHaveBeenCalled();
  });

  it('should prevent the last active Admin from deleting their own account', async () => {
    // Arrange
    const userId = mockUser.id;

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: mockPasswordHash,
    });

    mockBcryptCompare.mockResolvedValue(true);

    mockTransactionClient.user.findUnique.mockResolvedValue({
      id: userId,
      role: Role.ADMIN,
      deletedAt: null,
    });

    mockTransactionClient.user.count.mockResolvedValue(1);

    // Act & Assert
    await expect(
      service.deleteMyProfile(userId, deleteProfileDto),
    ).rejects.toThrow(new ConflictException('Cannot delete the last Admin'));

    expect(mockBcryptCompare).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.user.count).toHaveBeenCalledWith({
      where: {
        role: Role.ADMIN,
        deletedAt: null,
      },
    });

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

    expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should propagate unexpected password verification errors without deleting the account', async () => {
    // Arrange
    const userId = mockUser.id;

    const bcryptError = new Error('Password verification failed unexpectedly');

    mockPrisma.user.findUnique.mockResolvedValue({
      passwordHash: mockPasswordHash,
    });

    mockBcryptCompare.mockRejectedValue(bcryptError);

    // Act & Assert
    await expect(
      service.deleteMyProfile(userId, deleteProfileDto),
    ).rejects.toBe(bcryptError);

    expect(mockBcryptCompare).toHaveBeenCalledTimes(1);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

    expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();
  });

  describe('deleteUser', () => {
    it('should throw BadRequestException when an Admin attempts to delete their own account through deleteUser', async () => {
      // Arrange
      const adminId = 5;
      const userId = adminId;

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toThrow(
        BadRequestException,
      );

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();

      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();

      expect(mockBcryptCompare).not.toHaveBeenCalled();
    });

    it('should allow an Admin to soft delete an active user and associated tasks', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockResolvedValue({
        id: userId,
      });

      mockTransactionClient.task.updateMany.mockResolvedValue({
        count: 2,
      });

      // Act
      const result = await service.deleteUser(adminId, userId);

      // Assert
      expect(result).toStrictEqual({
        message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
      });

      expect(mockTransactionClient.user.findUnique).toHaveBeenCalledWith({
        where: {
          id: userId,
        },
        select: {
          id: true,
          role: true,
          deletedAt: true,
        },
      });

      expect(mockPrisma.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.task.updateMany).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

      expect(mockBcryptCompare).not.toHaveBeenCalled();

      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should record the Admin ID and the same deletion timestamp for the user and associated tasks', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockResolvedValue({
        id: userId,
      });

      mockTransactionClient.task.updateMany.mockResolvedValue({
        count: 2,
      });

      // Act
      await service.deleteUser(adminId, userId);

      // Assert
      const userUpdateArgs = mockTransactionClient.user.update.mock.calls[0][0];

      const deletedAt = userUpdateArgs.data.deletedAt;

      expect(deletedAt).toBeInstanceOf(Date);

      expect(mockTransactionClient.user.update).toHaveBeenCalledWith({
        where: {
          id: userId,
          deletedAt: null,
        },
        data: {
          deletedAt,
          deletedBy: adminId,
        },
        select: {
          id: true,
        },
      });

      expect(mockTransactionClient.task.updateMany).toHaveBeenCalledWith({
        where: {
          userId,
          deletedAt: null,
        },
        data: {
          deletedAt,
          deletedBy: adminId,
        },
      });

      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(mockPrisma.task.updateMany).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when the target user does not exist', async () => {
      // Arrange
      const adminId = 1;
      const userId = 99;

      mockTransactionClient.user.findUnique.mockResolvedValue(null);

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toThrow(
        NotFoundException,
      );

      expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

      expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

      expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should return success without modifying records when the user is already soft deleted', async () => {
      // Arrange
      const adminId = 2;
      const userId = mockUser.id;

      const originalDeletedAt = new Date('2026-12-18T10:00:00Z');

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.ADMIN,
        deletedAt: originalDeletedAt,
      });

      // Act
      const result = await service.deleteUser(adminId, userId);

      // Assert
      expect(result).toStrictEqual({
        message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
      });

      expect(mockTransactionClient.user.update).not.toHaveBeenCalled();

      expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();

      expect(mockTransactionClient.user.count).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should allow deletion of an Admin when more than one active Admin exists', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.ADMIN,
        deletedAt: null,
      });

      mockTransactionClient.user.count.mockResolvedValue(2);

      mockTransactionClient.user.update.mockResolvedValue({
        id: userId,
      });

      mockTransactionClient.task.updateMany.mockResolvedValue({
        count: 2,
      });

      // Act
      const result = await service.deleteUser(adminId, userId);

      // Assert
      expect(result).toStrictEqual({
        message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
      });

      expect(mockTransactionClient.user.count).toHaveBeenCalledWith({
        where: {
          role: Role.ADMIN,
          deletedAt: null,
        },
      });

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.task.updateMany).toHaveBeenCalledTimes(1);

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException when Prisma returns P2025 during user deletion', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockRejectedValue(
        createPrismaError('P2025'),
      );

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toThrow(
        NotFoundException,
      );

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should retry the deletion transaction when Prisma returns P2034 and succeed', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockResolvedValue({
        id: userId,
      });

      mockTransactionClient.task.updateMany
        .mockRejectedValueOnce(createPrismaError('P2034'))
        .mockResolvedValueOnce({
          count: 2,
        });

      // Act
      const result = await service.deleteUser(adminId, userId);

      // Assert
      expect(result).toStrictEqual({
        message: `User with ID ${userId} and associated tasks have been deleted successfully.`,
      });

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.user.findUnique).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.task.updateMany).toHaveBeenCalledTimes(2);
    });

    it('should throw ConflictException when all deletion transaction attempts fail with P2034', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockRejectedValue(
        createPrismaError('P2034'),
      );

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toThrow(
        new ConflictException(
          'Unable to delete user due to concurrent changes. Please try again.',
        ),
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(3);

      expect(mockTransactionClient.user.findUnique).toHaveBeenCalledTimes(3);

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(3);

      expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();
    });

    it('should propagate unexpected task deletion errors without retrying the transaction', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      const databaseError = new Error('Task deletion failed unexpectedly');

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.USER,
        deletedAt: null,
      });

      mockTransactionClient.user.update.mockResolvedValue({
        id: userId,
      });

      mockTransactionClient.task.updateMany.mockRejectedValue(databaseError);

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toBe(
        databaseError,
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.task.updateMany).toHaveBeenCalledTimes(1);
    });

    it('should revalidate the Admin count after a transaction conflict and prevent deletion of the last Admin', async () => {
      // Arrange
      const adminId = 1;
      const userId = mockUser.id;

      mockTransactionClient.user.findUnique.mockResolvedValue({
        id: userId,
        role: Role.ADMIN,
        deletedAt: null,
      });

      mockTransactionClient.user.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(1);

      mockTransactionClient.user.update.mockRejectedValueOnce(
        createPrismaError('P2034'),
      );

      // Act & Assert
      await expect(service.deleteUser(adminId, userId)).rejects.toThrow(
        new ConflictException('Cannot delete the last Admin'),
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.user.findUnique).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.user.count).toHaveBeenCalledTimes(2);

      expect(mockTransactionClient.user.update).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.task.updateMany).not.toHaveBeenCalled();
    });
  });
});
