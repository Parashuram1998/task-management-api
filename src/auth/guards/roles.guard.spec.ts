import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Role } from '../../generated/prisma/enums';
import { ROLES_KEY, Roles } from '../decorators/roles.decorator';
import type { JwtStrategy } from '../strategies/jwt.strategy';
import { RolesGuard } from './roles.guard';

type AuthenticatedUser = Awaited<ReturnType<JwtStrategy['validate']>>;
type HttpRequest = { user?: AuthenticatedUser };

@Roles(Role.ADMIN)
class RoleFixtureController {
  @Roles(Role.USER)
  withHandlerRoles() {}

  withClassRoles() {}
}

describe('RolesGuard', () => {
  let guard: RolesGuard;

  const admin: AuthenticatedUser = {
    userId: 5,
    email: 'admin@example.com',
    role: Role.ADMIN,
  };

  const mockReflector = {
    getAllAndOverride:
      jest.fn<
        (
          key: string,
          targets: [
            handler: ReturnType<ExecutionContext['getHandler']>,
            controller: ReturnType<ExecutionContext['getClass']>,
          ],
        ) => Role[] | undefined
      >(),
  };

  const mockHttpContext = {
    getRequest: jest.fn<() => HttpRequest>(),
  };
  const mockContext = {
    getHandler: jest.fn<ExecutionContext['getHandler']>(),
    getClass: jest.fn<ExecutionContext['getClass']>(),
    switchToHttp: jest.fn<() => typeof mockHttpContext>(),
  };
  const context = mockContext as unknown as ExecutionContext;

  beforeEach(async () => {
    jest.resetAllMocks();
    mockContext.getHandler.mockReturnValue(
      RoleFixtureController.prototype.withClassRoles,
    );
    mockContext.getClass.mockReturnValue(RoleFixtureController);
    mockContext.switchToHttp.mockReturnValue(mockHttpContext);
    mockHttpContext.getRequest.mockReturnValue({ user: admin });

    const module = await Test.createTestingModule({
      providers: [RolesGuard, { provide: Reflector, useValue: mockReflector }],
    }).compile();
    guard = module.get(RolesGuard);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should allow access without reading the request when role metadata is missing', () => {
    // Arrange
    mockReflector.getAllAndOverride.mockReturnValue(undefined);

    // Act
    const result = guard.canActivate(context);

    // Assert
    expect(mockReflector.getAllAndOverride).toHaveBeenCalledTimes(1);
    expect(mockReflector.getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      RoleFixtureController.prototype.withClassRoles,
      RoleFixtureController,
    ]);
    expect(mockContext.switchToHttp).not.toHaveBeenCalled();
    expect(result).toBe(true);
  });

  it('should deny access when the required roles list is empty', () => {
    // Arrange
    mockReflector.getAllAndOverride.mockReturnValue([]);

    // Act
    const result = guard.canActivate(context);

    // Assert
    expect(result).toBe(false);
  });

  it('should allow access when the user matches the second permitted role', () => {
    // Arrange
    mockReflector.getAllAndOverride.mockReturnValue([Role.USER, Role.ADMIN]);

    // Act
    const result = guard.canActivate(context);

    // Assert
    expect(result).toBe(true);
  });

  it('should deny access when roles are required and the request has no user', () => {
    // Arrange
    mockReflector.getAllAndOverride.mockReturnValue([Role.ADMIN]);
    mockHttpContext.getRequest.mockReturnValue({});

    // Act
    const result = guard.canActivate(context);

    // Assert
    expect(result).toBe(false);
  });

  describe('role metadata precedence', () => {
    beforeEach(() => {
      const reflector = new Reflector();
      mockReflector.getAllAndOverride.mockImplementation((key, targets) =>
        reflector.getAllAndOverride<Role[] | undefined>(key, targets),
      );
    });

    it('should deny a user permitted by the class when handler roles exclude them', () => {
      // Arrange
      mockContext.getHandler.mockReturnValue(
        RoleFixtureController.prototype.withHandlerRoles,
      );

      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(result).toBe(false);
    });

    it('should allow a matching user when only the class declares roles', () => {
      // Act
      const result = guard.canActivate(context);

      // Assert
      expect(mockReflector.getAllAndOverride).toHaveReturnedWith([Role.ADMIN]);
      expect(result).toBe(true);
    });
  });
});
