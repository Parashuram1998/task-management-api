import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '../generated/prisma/enums';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

type RegisteredUser = Awaited<ReturnType<AuthService['register']>>;
type LoginResponse = Awaited<ReturnType<AuthService['login']>>;

describe('AuthController', () => {
  let controller: AuthController;

  const mockAuthService = {
    register: jest.fn<AuthService['register']>(),
    login: jest.fn<AuthService['login']>(),
  };

  const registerDto: Parameters<AuthService['register']>[0] = {
    name: 'Test User',
    email: 'test@example.com',
    password: 'ExamplePassword123!',
  };

  const loginDto: Parameters<AuthService['login']>[0] = {
    email: 'test@example.com',
    password: 'ExamplePassword123!',
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('register', () => {
    it('should forward the registration DTO once and return the service response', async () => {
      // Arrange
      const registeredUser: RegisteredUser = {
        id: 5,
        name: registerDto.name,
        email: registerDto.email,
        role: Role.USER,
        createdAt: new Date('2026-12-01T10:00:00Z'),
      };
      mockAuthService.register.mockResolvedValue(registeredUser);

      // Act
      const result = await controller.register(registerDto);

      // Assert
      expect(mockAuthService.register).toHaveBeenCalledTimes(1);
      expect(mockAuthService.register).toHaveBeenCalledWith(registerDto);
      expect(result).toStrictEqual(registeredUser);
    });

    it('should propagate a registration rejection unchanged', async () => {
      // Arrange
      const error = new Error('Registration failed');
      mockAuthService.register.mockRejectedValue(error);

      // Act
      const result = controller.register(registerDto);

      // Assert
      await expect(result).rejects.toBe(error);
      expect(mockAuthService.register).toHaveBeenCalledTimes(1);
    });
  });

  describe('login', () => {
    it('should forward the login DTO once and return the service response', async () => {
      // Arrange
      const loginResponse: LoginResponse = {
        accessToken: 'mocked-access-token',
      };
      mockAuthService.login.mockResolvedValue(loginResponse);

      // Act
      const result = await controller.login(loginDto);

      // Assert
      expect(mockAuthService.login).toHaveBeenCalledTimes(1);
      expect(mockAuthService.login).toHaveBeenCalledWith(loginDto);
      expect(result).toStrictEqual(loginResponse);
    });

    it('should propagate a login rejection unchanged', async () => {
      // Arrange
      const error = new Error('Login failed');
      mockAuthService.login.mockRejectedValue(error);

      // Act
      const result = controller.login(loginDto);

      // Assert
      await expect(result).rejects.toBe(error);
      expect(mockAuthService.login).toHaveBeenCalledTimes(1);
    });
  });
});
