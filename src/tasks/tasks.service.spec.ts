import { Test, TestingModule } from '@nestjs/testing';
import { TasksService } from './tasks.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { TaskStatus } from './enums/task-status.enum';
import { Prisma } from '../generated/prisma/client';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { TaskQueryDto } from './dto/task-query-dto';
import { TaskSortBy } from './enums/task-sort-by.enum';
import { SortOrder } from '../common/enum/sort-order.enum';

describe('TasksService', () => {
  let service: TasksService;

  type MockTask = {
    id: number;
    title: string;
  };

  type TransactionResult = [MockTask[], number];

  type MockTaskRecord = {
    id: number;
    title: string;
    description: string;
    status: TaskStatus;
    userId: number;
  };

  type TransactionCallback = (
    tx: Prisma.TransactionClient,
  ) => Promise<MockTaskRecord>;

  type TransactionInput = Prisma.PrismaPromise<unknown>[] | TransactionCallback;

  type TransactionOptions = {
    isolationLevel?: Prisma.TransactionIsolationLevel;
  };

  type MockFoundTask = {
    id: number;
    title: string;
    status: TaskStatus;
    userId: number;
    user: {
      id: number;
      name: string;
      email: string;
    };
  };

  const mockPrisma = {
    task: {
      findMany: jest.fn(),
      findUnique:
        jest.fn<
          (args: Prisma.TaskFindUniqueArgs) => Promise<MockFoundTask | null>
        >(),
      count: jest.fn(),
      create: jest.fn<
        (args: {
          data: {
            title: string;
            description: string;
            user: {
              connect: {
                id: number;
              };
            };
          };
        }) => Promise<MockTaskRecord>
      >(),
      update:
        jest.fn<(args: Prisma.TaskUpdateArgs) => Promise<MockTaskRecord>>(),
      delete:
        jest.fn<(args: Prisma.TaskDeleteArgs) => Promise<MockTaskRecord>>(),
    },
    $transaction:
      jest.fn<
        (
          input: TransactionInput,
          options?: TransactionOptions,
        ) => Promise<TransactionResult | MockTaskRecord>
      >(),
  };

  const mockTransactionClient = {
    task: {
      create:
        jest.fn<(args: Prisma.TaskCreateArgs) => Promise<MockTaskRecord>>(),
    },
  };

  const transactionClient =
    mockTransactionClient as unknown as Prisma.TransactionClient;

  const mockUserService = {
    ensureUserExists: jest.fn<UsersService['ensureUserExists']>(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    mockPrisma.$transaction.mockImplementation(async (input) => {
      if (typeof input === 'function') {
        return input(transactionClient);
      }

      return [[], 0];
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
        {
          provide: UsersService,
          useValue: mockUserService,
        },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  //FindAll

  it('should return tasks with pagination information', async () => {
    const taskQueryDto = new TaskQueryDto();

    const mockTasks = [
      { id: 1, title: 'Learn Jest' },
      { id: 2, title: 'Write Unit Tests' },
    ];

    mockPrisma.$transaction.mockResolvedValue([mockTasks, 25]);

    const result = await service.findAll(5, taskQueryDto);

    expect(result).toEqual({
      data: mockTasks,
      pagination: {
        total: 25,
        page: 1,
        limit: 10,
        totalPages: 3,
      },
    });
  });

  it('should pass correct pagination and user filters to prisma', async () => {
    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    const taskQueryDto = new TaskQueryDto();
    taskQueryDto.limit = 10;
    taskQueryDto.page = 2;
    await service.findAll(5, taskQueryDto);

    expect(mockPrisma.task.findMany).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
      },
      skip: 10,
      take: 10,
      orderBy: [
        {
          createdAt: 'desc',
        },
        { id: 'desc' },
      ],
    });

    expect(mockPrisma.task.count).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
      },
    });
  });

  it('should pass status and search filters to prisma', async () => {
    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    const taskQueryDto = new TaskQueryDto();
    taskQueryDto.status = TaskStatus.COMPLETED;
    taskQueryDto.search = 'nestjs';

    await service.findAll(5, taskQueryDto);

    expect(mockPrisma.task.findMany).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
        status: TaskStatus.COMPLETED,
        title: {
          contains: 'nestjs',
          mode: 'insensitive',
        },
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          createdAt: 'desc',
        },
        { id: 'desc' },
      ],
    });

    expect(mockPrisma.task.count).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
        status: TaskStatus.COMPLETED,
        title: {
          contains: 'nestjs',
          mode: 'insensitive',
        },
      },
    });
  });

  it('should not provide status and search filters when they are not provided', async () => {
    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    const taskQueryDto = new TaskQueryDto();

    await service.findAll(5, taskQueryDto);

    expect(mockPrisma.task.findMany).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          createdAt: 'desc',
        },
        { id: 'desc' },
      ],
    });
  });

  it('should apply custom sorting with secondary sorting by id', async () => {
    const taskQueryDto = new TaskQueryDto();
    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    const userId = 5;
    taskQueryDto.page = 1;
    taskQueryDto.limit = 10;
    taskQueryDto.sortBy = TaskSortBy.TITLE;
    taskQueryDto.sortOrder = SortOrder.ASC;

    await service.findAll(userId, taskQueryDto);

    expect(mockPrisma.task.findMany).toHaveBeenCalledWith({
      where: {
        userId: 5,
        deletedAt: null,
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          title: 'asc',
        },
        { id: 'asc' },
      ],
    });
  });

  it('should use RepeatableRead isolation level for pagination', async () => {
    const userId = 5;
    const taskQueryDto = new TaskQueryDto();

    mockPrisma.$transaction.mockResolvedValue([[], 0]);

    await service.findAll(userId, taskQueryDto);

    // Assert
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  });

  //Create

  it('should create the task and associate it with the user', async () => {
    const userId = 5;

    const createTaskDto = {
      title: 'Learn Jest',
      description: 'Practice unit testing',
    };

    const createdTask = {
      id: 1,
      ...createTaskDto,
      status: TaskStatus.PENDING,
      userId,
    };

    mockUserService.ensureUserExists.mockResolvedValue(undefined);
    mockTransactionClient.task.create.mockResolvedValue(createdTask);

    const result = await service.create(userId, createTaskDto);

    expect(mockUserService.ensureUserExists).toHaveBeenCalledWith(
      userId,
      transactionClient,
    );

    expect(mockTransactionClient.task.create).toHaveBeenCalledWith({
      data: {
        ...createTaskDto,
        user: {
          connect: {
            id: userId,
          },
        },
      },
    });

    expect(mockPrisma.task.create).not.toHaveBeenCalled();

    expect(result).toEqual(createdTask);
  });

  it('should not create a task if user validation fails', async () => {
    const userId = 999;

    const createTaskDto = {
      title: 'Learn Jest',
      description: 'Write unit tests',
    };

    const validationError = new Error('User not found.');

    mockUserService.ensureUserExists.mockRejectedValue(validationError);

    await expect(service.create(userId, createTaskDto)).rejects.toThrow(
      'User not found.',
    );

    expect(mockUserService.ensureUserExists).toHaveBeenCalledWith(
      userId,
      transactionClient,
    );
    expect(mockTransactionClient.task.create).not.toHaveBeenCalled();
    expect(mockPrisma.task.create).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when Prisma returns P2003', async () => {
    const userId = 999;

    const createTaskDto = {
      title: 'Learn Jest',
      description: 'Practice unit testing',
    };

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Foreign key constraint failed',
      {
        code: 'P2003',
        clientVersion: '7.10.1',
      },
    );

    mockUserService.ensureUserExists.mockResolvedValue(undefined);
    mockTransactionClient.task.create.mockRejectedValue(prismaError);

    await expect(service.create(userId, createTaskDto)).rejects.toThrow(
      new NotFoundException(`User with ID ${userId} is not found`),
    );
  });

  it('should use Serializable isolation level for task creation', async () => {
    // Arrange
    const userId = 5;

    const createTaskDto = {
      title: 'Learn NestJS',
      description: 'Practice interactive transactions',
    };

    const createdTask: MockTaskRecord = {
      id: 1,
      ...createTaskDto,
      status: TaskStatus.PENDING,
      userId,
    };

    mockUserService.ensureUserExists.mockResolvedValue(undefined);

    mockTransactionClient.task.create.mockResolvedValue(createdTask);

    // Act
    await service.create(userId, createTaskDto);

    // Assert
    expect(mockPrisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('should throw NotFoundException when Prisma returns P2025 during task creation', async () => {
    // Arrange
    const userId = 5;

    const createTaskDto = {
      title: 'Learn NestJS',
      description: 'Practice error handling',
    };

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Required record not found',
      {
        code: 'P2025',
        clientVersion: '7.10.1',
      },
    );

    mockUserService.ensureUserExists.mockResolvedValue(undefined);

    mockTransactionClient.task.create.mockRejectedValue(prismaError);

    // Act & Assert
    await expect(service.create(userId, createTaskDto)).rejects.toThrow(
      new NotFoundException(`User with ID ${userId} is not found`),
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.task.create).toHaveBeenCalledTimes(1);
  });

  it('should retry the transaction when Prisma returns P2034 and successfully create the task', async () => {
    // Arrange
    const userId = 5;

    const createTaskDto = {
      title: 'Learn NestJS',
      description: 'Practice transaction retries',
    };

    const createdTask: MockTaskRecord = {
      id: 1,
      ...createTaskDto,
      status: TaskStatus.PENDING,
      userId,
    };

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Transaction failed due to a write conflict or deadlock',
      {
        code: 'P2034',
        clientVersion: '7.10.1',
      },
    );

    mockUserService.ensureUserExists.mockResolvedValue(undefined);

    mockTransactionClient.task.create
      .mockRejectedValueOnce(prismaError)
      .mockResolvedValueOnce(createdTask);

    // Act
    const result = await service.create(userId, createTaskDto);

    // Assert
    expect(result).toEqual(createdTask);

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);

    expect(mockUserService.ensureUserExists).toHaveBeenCalledTimes(2);

    expect(mockTransactionClient.task.create).toHaveBeenCalledTimes(2);

    expect(mockPrisma.task.create).not.toHaveBeenCalled();
  });

  it('should throw ConflictException after exhausting all transaction retry attempts', async () => {
    // Arrange
    const userId = 5;

    const createTaskDto = {
      title: 'Learn NestJS',
      description: 'Practice retry exhaustion',
    };

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Transaction failed due to a write conflict or deadlock',
      {
        code: 'P2034',
        clientVersion: '7.10.1',
      },
    );

    mockUserService.ensureUserExists.mockResolvedValue(undefined);

    mockTransactionClient.task.create.mockRejectedValue(prismaError);

    // Act & Assert
    await expect(service.create(userId, createTaskDto)).rejects.toThrow(
      new ConflictException(
        'Unable to create task due to concurrent changes. Please try again.',
      ),
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(3);

    expect(mockUserService.ensureUserExists).toHaveBeenCalledTimes(3);

    expect(mockTransactionClient.task.create).toHaveBeenCalledTimes(3);

    expect(mockPrisma.task.create).not.toHaveBeenCalled();
  });

  it('should propagate unexpected errors without retrying the transaction', async () => {
    // Arrange
    const userId = 5;

    const createTaskDto = {
      title: 'Learn NestJS',
      description: 'Practice unexpected error handling',
    };

    const unexpectedError = new Error('Unexpected database error');

    mockUserService.ensureUserExists.mockResolvedValue(undefined);

    mockTransactionClient.task.create.mockRejectedValue(unexpectedError);

    // Act & Assert
    await expect(service.create(userId, createTaskDto)).rejects.toBe(
      unexpectedError,
    );

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    expect(mockUserService.ensureUserExists).toHaveBeenCalledTimes(1);

    expect(mockTransactionClient.task.create).toHaveBeenCalledTimes(1);

    expect(mockPrisma.task.create).not.toHaveBeenCalled();
  });

  //FindOne

  it('should return a task by Id for given user', async () => {
    const userId = 5;
    const taskId = 10;

    const mockTask = {
      id: taskId,
      title: 'Learn Jest',
      status: TaskStatus.PENDING,
      userId,
      user: {
        id: userId,
        name: 'Parasharam',
        email: 'test@example.com',
      },
    };

    mockPrisma.task.findUnique.mockResolvedValue(mockTask);

    const result = await service.findOne(userId, taskId);

    expect(mockPrisma.task.findUnique).toHaveBeenCalledWith({
      where: { userId, id: taskId, deletedAt: null },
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

    expect(result).toEqual(mockTask);
  });

  it('should throw NotFoundException when task is not found', async () => {
    const userId = 5;
    const taskId = 999;

    mockPrisma.task.findUnique.mockResolvedValue(null);

    await expect(service.findOne(userId, taskId)).rejects.toThrow(
      new NotFoundException(`Task with ID ${taskId} is not found`),
    );

    expect(mockPrisma.task.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId, id: taskId, deletedAt: null },
      }),
    );
  });

  //Update

  it('should update the task when userId and TaskId is provided', async () => {
    const userId = 5;
    const taskId = 10;

    const updateTaskDto = {
      title: 'Updated title',
      description: 'Updated Description',
    };

    const updatedTask = {
      id: taskId,
      ...updateTaskDto,
      status: TaskStatus.PENDING,
      userId,
    };

    mockPrisma.task.update.mockResolvedValue(updatedTask);

    const result = await service.update(userId, taskId, updateTaskDto);

    expect(mockPrisma.task.update).toHaveBeenCalledWith({
      where: { id: taskId, userId, deletedAt: null },
      data: updateTaskDto,
    });

    expect(result).toEqual(updatedTask);
  });

  it('should throw NotFoundException when Prisma returns P2025', async () => {
    const userId = 5;
    const taskId = 10;

    const updateTaskDto = {
      title: 'Updated title',
      description: 'Updated Description',
    };

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Foreign key constraint failed',
      {
        code: 'P2025',
        clientVersion: '7.10.1',
      },
    );

    mockPrisma.task.update.mockRejectedValue(prismaError);

    await expect(service.update(userId, taskId, updateTaskDto)).rejects.toThrow(
      new NotFoundException(`Task with ID ${taskId} is not found`),
    );
  });

  //Delete

  it('should delete the task when userId and taskId is provided', async () => {
    const userId = 5;
    const taskId = 10;

    const mockTask: MockTaskRecord = {
      id: taskId,
      title: 'Deleted Task',
      description: 'Deleted Tasks Description',
      status: TaskStatus.PENDING,
      userId,
    };

    const expectedResult = {
      message: `Task with id ${taskId} has been deleted`,
      data: mockTask,
    };

    mockPrisma.task.delete.mockResolvedValue(mockTask);

    const result = await service.remove(userId, taskId);

    expect(mockPrisma.task.delete).toHaveBeenCalledWith({
      where: { id: taskId, userId, deletedAt: null },
    });

    expect(result).toEqual(expectedResult);
  });

  it('should throw NotFoundException when Prisma returns P2025 in remove', async () => {
    const userId = 5;
    const taskId = 10;

    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Record to delete not found',
      {
        code: 'P2025',
        clientVersion: '7.10.1',
      },
    );

    mockPrisma.task.delete.mockRejectedValue(prismaError);

    await expect(service.remove(userId, taskId)).rejects.toThrow(
      new NotFoundException(`Task with ID ${taskId} is not found`),
    );

    expect(mockPrisma.task.delete).toHaveBeenCalledWith({
      where: { id: taskId, userId, deletedAt: null },
    });
  });
});
