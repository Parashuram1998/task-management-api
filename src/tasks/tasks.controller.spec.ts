import { Test, TestingModule } from '@nestjs/testing';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { TaskStatus } from './enums/task-status.enum';
import { Role } from '../generated/prisma/client';
import { TaskQueryDto } from './dto/task-query-dto';

describe('TasksController', () => {
  let controller: TasksController;

  const mockTasksService = {
    findAll: jest.fn<TasksService['findAll']>(),
    findOne: jest.fn<TasksService['findOne']>(),
    create: jest.fn<TasksService['create']>(),
    update: jest.fn<TasksService['update']>(),
    remove: jest.fn<TasksService['remove']>(),
  };

  const user = {
    userId: 5,
    email: 'test@example.com',
    role: Role.USER,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [
        {
          provide: TasksService,
          useValue: mockTasksService,
        },
      ],
    }).compile();

    controller = module.get<TasksController>(TasksController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should call taskService.findAll with correct arguments', () => {
    const taskQueryDto = new TaskQueryDto();

    controller.findAll(user, taskQueryDto);

    expect(mockTasksService.findAll).toHaveBeenCalledWith(
      user.userId,
      taskQueryDto,
    );
  });

  it('should return the same result received from tasksService.findAll to User', async () => {
    const taskQueryDto = new TaskQueryDto();

    taskQueryDto.page = 2;
    taskQueryDto.limit = 10;

    const mockTasksData: Awaited<ReturnType<TasksService['findAll']>> = {
      data: [
        {
          id: 11,
          title: 'Learn Jest',
          description: 'Write unit test cases',
          status: TaskStatus.PENDING,
          createdAt: new Date('2026-11-26T10:00:00'),
          updatedAt: new Date('2026-11-26T10:00:00'),
          userId: user.userId,
          deletedAt: null,
          deletedBy: null,
        },
      ],
      pagination: {
        total: 25,
        page: taskQueryDto.page,
        limit: taskQueryDto.limit,
        totalPages: 3,
      },
    };

    mockTasksService.findAll.mockResolvedValue(mockTasksData);

    const result = await controller.findAll(user, taskQueryDto);

    expect(result).toStrictEqual(mockTasksData);
  });

  it('should call taskService.findOne with correct arguments', () => {
    const taskId = 2;
    controller.findOne(user, taskId);
    expect(mockTasksService.findOne).toHaveBeenCalledWith(user.userId, taskId);
  });

  it('should return the same result received from tasksService.findOne to User', async () => {
    const taskId = 2;

    const mockTaskData: Awaited<ReturnType<TasksService['findOne']>> = {
      id: taskId,
      title: 'Learn Jest',
      description: 'Write unit test cases',
      status: TaskStatus.PENDING,
      createdAt: new Date('2026-11-26T10:00:00'),
      updatedAt: new Date('2026-11-26T10:00:00'),
      userId: user.userId,
      deletedAt: null,
      deletedBy: null,
      user: {
        id: user.userId,
        name: 'test user',
        email: user.email,
      },
    };

    mockTasksService.findOne.mockResolvedValue(mockTaskData);

    const result = await controller.findOne(user, taskId);

    expect(result).toStrictEqual(mockTaskData);
  });

  it('should call taskService.create with correct arguments', () => {
    const createTaskDto = {
      title: 'Learn Jest',
      description: 'Write unit test cases',
    };

    controller.create(user, createTaskDto);
    expect(mockTasksService.create).toHaveBeenCalledWith(
      user.userId,
      createTaskDto,
    );
  });

  it('should return the same result received from tasksService.create to User', async () => {
    const createTaskDto = {
      title: 'Learn Jest',
      description: 'Write unit test cases',
    };

    const mockCreatedTaskData: Awaited<ReturnType<TasksService['create']>> = {
      id: 2,
      ...createTaskDto,
      status: TaskStatus.PENDING,
      createdAt: new Date('2026-11-26T10:00:00'),
      updatedAt: new Date('2026-11-26T10:00:00'),
      userId: user.userId,
      deletedAt: null,
      deletedBy: null,
    };

    mockTasksService.create.mockResolvedValue(mockCreatedTaskData);

    const result = await controller.create(user, createTaskDto);

    expect(result).toStrictEqual(mockCreatedTaskData);
  });

  it('should call taskService.update with correct arguments', () => {
    const updateTaskDto = {
      title: 'Learn Jest',
      description: 'Write unit test cases',
    };

    const taskId = 2;

    controller.update(user, taskId, updateTaskDto);
    expect(mockTasksService.update).toHaveBeenCalledWith(
      user.userId,
      taskId,
      updateTaskDto,
    );
  });

  it('should return the same result received from tasksService.update to User', async () => {
    const updateTaskDto = {
      title: 'Learn Jest',
      description: 'Write unit test cases',
    };

    const taskId = 2;

    const mockUpdatedTaskData: Awaited<ReturnType<TasksService['update']>> = {
      id: taskId,
      ...updateTaskDto,
      status: TaskStatus.PENDING,
      createdAt: new Date('2026-11-26T10:00:00'),
      updatedAt: new Date('2026-11-26T10:00:00'),
      userId: user.userId,
      deletedAt: null,
      deletedBy: null,
    };

    mockTasksService.update.mockResolvedValue(mockUpdatedTaskData);

    const result = await controller.update(user, taskId, updateTaskDto);

    expect(result).toStrictEqual(mockUpdatedTaskData);
  });

  it('should call taskService.remove with correct arguments', () => {
    const taskId = 2;
    controller.remove(user, taskId);
    expect(mockTasksService.remove).toHaveBeenCalledWith(user.userId, taskId);
  });

  it('should return the same result received from tasksService.remove to User', async () => {
    const taskId = 2;

    const mockDeletedTaskData: Awaited<ReturnType<TasksService['remove']>> = {
      message: `Task with id ${taskId} has been deleted`,
      data: {
        id: taskId,
        title: 'Learn Jest',
        description: 'Write unit test cases',
        status: TaskStatus.PENDING,
        createdAt: new Date('2026-11-26T10:00:00'),
        updatedAt: new Date('2026-11-26T10:00:00'),
        userId: user.userId,
        deletedAt: null,
        deletedBy: null,
      },
    };

    mockTasksService.remove.mockResolvedValue(mockDeletedTaskData);

    const result = await controller.remove(user, taskId);

    expect(result).toStrictEqual(mockDeletedTaskData);
  });
});
