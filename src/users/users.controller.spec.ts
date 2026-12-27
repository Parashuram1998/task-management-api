import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { Role, TaskStatus } from '../generated/prisma/enums';
import { UserQueryDto } from './dto/user-query.dto';
import { UserSortBy } from './enums/user-sort-by.enum';
import { SortOrder } from '../common/enum/sort-order.enum';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { DeleteProfileDto } from './dto/delete-profile.dto';

type MockUserRecord = Awaited<ReturnType<UsersService['findOne']>>;

type MockUsersList = Awaited<ReturnType<UsersService['findAll']>>;

type MockUserTasks = Awaited<ReturnType<UsersService['findUserTasks']>>;

type MockDeleteResponse = Awaited<ReturnType<UsersService['deleteUser']>>;

type AuthenticatedUser = Parameters<UsersController['findOne']>[0];

describe('UsersController', () => {
  let controller: UsersController;

  const mockUsersService = {
    findAll: jest.fn<UsersService['findAll']>(),
    findOne: jest.fn<UsersService['findOne']>(),
    findUserTasks: jest.fn<UsersService['findUserTasks']>(),
    updateProfile: jest.fn<UsersService['updateProfile']>(),
    updateUser: jest.fn<UsersService['updateUser']>(),
    deleteMyProfile: jest.fn<UsersService['deleteMyProfile']>(),
    deleteUser: jest.fn<UsersService['deleteUser']>(),
  };

  const mockUser: AuthenticatedUser = {
    userId: 5,
    email: 'test@example.com',
    role: Role.USER,
  };

  const mockAdmin: AuthenticatedUser = {
    userId: 1,
    email: 'admin@example.com',
    role: Role.ADMIN,
  };

  const mockUserRecord: MockUserRecord = {
    id: mockUser.userId,
    name: 'Test User',
    email: mockUser.email,
    role: mockUser.role,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
    deletedAt: null,
  };

  const mockAdminRecord: MockUserRecord = {
    id: mockAdmin.userId,
    name: 'Test Admin',
    email: mockAdmin.email,
    role: mockAdmin.role,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    updatedAt: new Date('2026-12-01T10:00:00Z'),
    deletedAt: null,
  };

  const mockUserTasks: MockUserTasks = {
    id: mockUserRecord.id,
    name: mockUserRecord.name,
    tasks: [
      {
        id: 11,
        title: 'Learn NestJS',
        description: 'Complete controller unit testing',
        status: TaskStatus.IN_PROGRESS,
        userId: mockUserRecord.id,
        createdAt: new Date('2026-12-02T10:00:00Z'),
        updatedAt: new Date('2026-12-02T10:00:00Z'),
        deletedAt: null,
        deletedBy: null,
      },
    ],
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
      ],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should call usersService.findAll with the correct query arguments', async () => {
    // Arrange
    const query: UserQueryDto = {
      page: 2,
      limit: 10,
      search: 'Test',
      role: Role.USER,
      sortBy: UserSortBy.NAME,
      sortOrder: SortOrder.ASC,
    };

    const mockResponse: MockUsersList = {
      data: [mockUserRecord],
      pagination: {
        total: 11,
        page: query.page,
        limit: query.limit,
        totalPages: 2,
      },
    };

    mockUsersService.findAll.mockResolvedValue(mockResponse);

    // Act
    await controller.findAll(query);

    // Assert
    expect(mockUsersService.findAll).toHaveBeenCalledWith(query);

    expect(mockUsersService.findAll).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.findAll', async () => {
    // Arrange
    const query: UserQueryDto = {
      page: 1,
      limit: 10,
      sortBy: UserSortBy.CREATED_AT,
      sortOrder: SortOrder.DESC,
    };

    const mockResponse: MockUsersList = {
      data: [mockUserRecord, mockAdminRecord],
      pagination: {
        total: 2,
        page: query.page,
        limit: query.limit,
        totalPages: 1,
      },
    };

    mockUsersService.findAll.mockResolvedValue(mockResponse);

    // Act
    const result = await controller.findAll(query);

    // Assert
    expect(result).toStrictEqual(mockResponse);
  });

  it('should call usersService.findOne with the correct arguments', async () => {
    // Arrange
    const user = mockAdmin;
    const id = mockUserRecord.id;

    mockUsersService.findOne.mockResolvedValue(mockUserRecord);

    // Act
    await controller.findOne(user, id);

    // Assert
    expect(mockUsersService.findOne).toHaveBeenCalledWith(
      user.userId,
      user.role,
      id,
    );

    expect(mockUsersService.findOne).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.findOne', async () => {
    // Arrange
    const user = mockUser;
    const id = mockUserRecord.id;

    mockUsersService.findOne.mockResolvedValue(mockUserRecord);

    // Act
    const result = await controller.findOne(user, id);

    // Assert
    expect(result).toStrictEqual(mockUserRecord);
  });

  it('should call usersService.findUserTasks with the correct user ID', async () => {
    // Arrange
    const id = mockUserRecord.id;

    mockUsersService.findUserTasks.mockResolvedValue(mockUserTasks);

    // Act
    await controller.findUserTasks(id);

    // Assert
    expect(mockUsersService.findUserTasks).toHaveBeenCalledWith(id);

    expect(mockUsersService.findUserTasks).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.findUserTasks', async () => {
    // Arrange
    const id = mockUserRecord.id;

    mockUsersService.findUserTasks.mockResolvedValue(mockUserTasks);

    // Act
    const result = await controller.findUserTasks(id);

    // Assert
    expect(result).toStrictEqual(mockUserTasks);
  });

  it('should call usersService.updateProfile with the correct arguments', async () => {
    // Arrange
    const user = mockUser;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    const mockResponse: MockUserRecord = {
      ...mockUserRecord,
      name: updateProfileDto.name,
      updatedAt: new Date('2026-12-26T10:00:00Z'),
    };

    mockUsersService.updateProfile.mockResolvedValue(mockResponse);

    // Act
    await controller.updateProfile(user, updateProfileDto);

    // Assert
    expect(mockUsersService.updateProfile).toHaveBeenCalledWith(
      user.userId,
      updateProfileDto,
    );

    expect(mockUsersService.updateProfile).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.updateProfile', async () => {
    // Arrange
    const user = mockUser;

    const updateProfileDto: UpdateProfileDto = {
      name: 'Updated User',
    };

    const mockResponse: MockUserRecord = {
      ...mockUserRecord,
      name: updateProfileDto.name,
      updatedAt: new Date('2026-12-26T10:00:00Z'),
    };

    mockUsersService.updateProfile.mockResolvedValue(mockResponse);

    // Act
    const result = await controller.updateProfile(user, updateProfileDto);

    // Assert
    expect(result).toStrictEqual(mockResponse);
  });

  it('should call usersService.updateUser with the correct arguments', async () => {
    // Arrange
    const id = mockUserRecord.id;

    const updateUserDto: UpdateUserDto = {
      name: 'Updated User',
      role: Role.ADMIN,
    };

    const mockResponse: MockUserRecord = {
      ...mockUserRecord,
      name: 'Updated User',
      role: Role.ADMIN,
      updatedAt: new Date('2026-12-26T10:00:00Z'),
    };

    mockUsersService.updateUser.mockResolvedValue(mockResponse);

    // Act
    await controller.updateUser(id, updateUserDto);

    // Assert
    expect(mockUsersService.updateUser).toHaveBeenCalledWith(id, updateUserDto);

    expect(mockUsersService.updateUser).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.updateUser', async () => {
    // Arrange
    const id = mockUserRecord.id;

    const updateUserDto: UpdateUserDto = {
      role: Role.ADMIN,
    };

    const mockResponse: MockUserRecord = {
      ...mockUserRecord,
      role: Role.ADMIN,
      updatedAt: new Date('2026-12-26T10:00:00Z'),
    };

    mockUsersService.updateUser.mockResolvedValue(mockResponse);

    // Act
    const result = await controller.updateUser(id, updateUserDto);

    // Assert
    expect(result).toStrictEqual(mockResponse);
  });

  it('should call usersService.deleteMyProfile with the correct arguments', async () => {
    // Arrange
    const user = mockUser;

    const deleteProfileDto: DeleteProfileDto = {
      password: 'TestPassword123!',
    };

    const mockResponse: MockDeleteResponse = {
      message: `User with ID ${user.userId} and associated tasks have been deleted successfully.`,
    };

    mockUsersService.deleteMyProfile.mockResolvedValue(mockResponse);

    // Act
    await controller.deleteMyProfile(user, deleteProfileDto);

    // Assert
    expect(mockUsersService.deleteMyProfile).toHaveBeenCalledWith(
      user.userId,
      deleteProfileDto,
    );

    expect(mockUsersService.deleteMyProfile).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.deleteMyProfile', async () => {
    // Arrange
    const user = mockUser;

    const deleteProfileDto: DeleteProfileDto = {
      password: 'TestPassword123!',
    };

    const mockResponse: MockDeleteResponse = {
      message: `User with ID ${user.userId} and associated tasks have been deleted successfully.`,
    };

    mockUsersService.deleteMyProfile.mockResolvedValue(mockResponse);

    // Act
    const result = await controller.deleteMyProfile(user, deleteProfileDto);

    // Assert
    expect(result).toStrictEqual(mockResponse);
  });

  it('should call usersService.deleteUser with the correct arguments', async () => {
    // Arrange
    const user = mockAdmin;
    const id = mockUserRecord.id;

    const mockResponse: MockDeleteResponse = {
      message: `User with ID ${id} and associated tasks have been deleted successfully.`,
    };

    mockUsersService.deleteUser.mockResolvedValue(mockResponse);

    // Act
    await controller.deleteUser(user, id);

    // Assert
    expect(mockUsersService.deleteUser).toHaveBeenCalledWith(user.userId, id);

    expect(mockUsersService.deleteUser).toHaveBeenCalledTimes(1);
  });

  it('should return the same response received from usersService.deleteUser', async () => {
    // Arrange
    const user = mockAdmin;
    const id = mockUserRecord.id;

    const mockResponse: MockDeleteResponse = {
      message: `User with ID ${id} and associated tasks have been deleted successfully.`,
    };

    mockUsersService.deleteUser.mockResolvedValue(mockResponse);

    // Act
    const result = await controller.deleteUser(user, id);

    // Assert
    expect(result).toStrictEqual(mockResponse);
  });
});
