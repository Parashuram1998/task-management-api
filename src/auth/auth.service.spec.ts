import { describe, beforeEach, it, expect, jest } from '@jest/globals';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, type User } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthService as AuthServiceType } from './auth.service';
import type { LoginDto } from './dto/login.dto';
import type { RegisterDto } from './dto/register.dto';

const mockBcryptHash =
  jest.fn<(password: string, saltRounds: number) => Promise<string>>();
const mockBcryptCompare =
  jest.fn<(password: string, hash: string) => Promise<boolean>>();

jest.unstable_mockModule('bcrypt', () => ({
  hash: mockBcryptHash,
  compare: mockBcryptCompare,
}));

type RegisteredUser = Awaited<ReturnType<AuthServiceType['register']>>;

describe('AuthService', () => {
  let service: AuthServiceType;

  const mockPrisma = {
    user: {
      findUnique:
        jest.fn<(args: Prisma.UserFindUniqueArgs) => Promise<User | null>>(),
      create:
        jest.fn<(args: Prisma.UserCreateArgs) => Promise<RegisteredUser>>(),
    },
  };

  const mockJwtService = {
    signAsync:
      jest.fn<
        (payload: { sub: number; email: string; role: Role }) => Promise<string>
      >(),
  };

  const registerDto: RegisterDto = {
    name: 'Test User',
    email: 'test@example.com',
    password: 'ExamplePassword123!',
  };

  const loginDto: LoginDto = {
    email: registerDto.email,
    password: registerDto.password,
  };

  const mockPasswordHash = 'mocked-password-hash';
  const registeredUser: RegisteredUser = {
    id: 5,
    name: registerDto.name,
    email: registerDto.email,
    role: Role.USER,
    createdAt: new Date('2026-12-01T10:00:00Z'),
  };

  const activeUser: User = {
    ...registeredUser,
    passwordHash: mockPasswordHash,
    updatedAt: registeredUser.createdAt,
    deletedAt: null,
    deletedBy: null,
  };

  const deletedUser: User = {
    ...activeUser,
    deletedAt: new Date('2026-12-02T10:00:00Z'),
    deletedBy: activeUser.id,
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    const { AuthService } = await import('./auth.service.js');

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
      ],
    }).compile();

    service = module.get<AuthServiceType>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    beforeEach(() => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockBcryptHash.mockResolvedValue(mockPasswordHash);
    });

    it('should register with a hashed password, use the database role default and return public fields', async () => {
      // Arrange
      mockPrisma.user.create.mockResolvedValue(registeredUser);

      // Act
      const result = await service.register(registerDto);

      // Assert
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: registerDto.email },
      });
      expect(mockBcryptHash).toHaveBeenCalledWith(registerDto.password, 12);
      expect(mockPrisma.user.create).toHaveBeenCalledTimes(1);
      expect(mockPrisma.user.create).toHaveBeenCalledWith({
        data: {
          name: registerDto.name,
          email: registerDto.email,
          passwordHash: mockPasswordHash,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      });
      expect(result).toStrictEqual(registeredUser);
    });

    it.each([
      { status: 'active', user: activeUser },
      { status: 'soft-deleted', user: deletedUser },
    ])('should reject an email held by a $status user', async ({ user }) => {
      mockPrisma.user.findUnique.mockResolvedValue(user);

      await expect(service.register(registerDto)).rejects.toThrow(
        new ConflictException(
          `User with email ${registerDto.email} is already exist`,
        ),
      );
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: registerDto.email },
      });
      expect(mockBcryptHash).not.toHaveBeenCalled();
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });

    it('should translate Prisma P2002 during creation into a conflict', async () => {
      const error = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint violation',
        { code: 'P2002', clientVersion: Prisma.prismaVersion.client },
      );
      mockPrisma.user.create.mockRejectedValue(error);

      await expect(service.register(registerDto)).rejects.toThrow(
        new ConflictException('Email is already registered'),
      );
    });

    it.each([
      {
        kind: 'a Prisma error with another code',
        error: new Prisma.PrismaClientKnownRequestError('Write conflict', {
          code: 'P2034',
          clientVersion: Prisma.prismaVersion.client,
        }),
      },
      { kind: 'an unexpected error', error: new Error('Database unavailable') },
    ])('should propagate $kind from user creation', async ({ error }) => {
      mockPrisma.user.create.mockRejectedValue(error);

      await expect(service.register(registerDto)).rejects.toBe(error);
    });

    it('should propagate lookup failures before hashing or creating the user', async () => {
      const error = new Error('User lookup failed');
      mockPrisma.user.findUnique.mockRejectedValue(error);

      await expect(service.register(registerDto)).rejects.toBe(error);
      expect(mockBcryptHash).not.toHaveBeenCalled();
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });

    it('should propagate hashing failures without creating the user', async () => {
      const error = new Error('Password hashing failed');
      mockBcryptHash.mockRejectedValue(error);

      await expect(service.register(registerDto)).rejects.toBe(error);
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    const invalidCredentials = new UnauthorizedException(
      'Invalid Email or Password',
    );

    it.each([Role.USER, Role.ADMIN])(
      'should return a signed access token for an active %s account',
      async (role) => {
        // Arrange
        const accessToken = 'mocked-access-token';
        mockPrisma.user.findUnique.mockResolvedValue({ ...activeUser, role });
        mockBcryptCompare.mockResolvedValue(true);
        mockJwtService.signAsync.mockResolvedValue(accessToken);

        // Act
        const result = await service.login(loginDto);

        // Assert
        expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
          where: { email: loginDto.email, deletedAt: null },
        });
        expect(mockBcryptCompare).toHaveBeenCalledWith(
          loginDto.password,
          mockPasswordHash,
        );
        expect(mockJwtService.signAsync).toHaveBeenCalledTimes(1);
        expect(mockJwtService.signAsync).toHaveBeenCalledWith({
          sub: activeUser.id,
          email: activeUser.email,
          role,
        });
        expect(result).toStrictEqual({ accessToken });
      },
    );

    it('should reject login when the lookup finds no active account', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toThrow(invalidCredentials);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: loginDto.email, deletedAt: null },
      });
      expect(mockBcryptCompare).not.toHaveBeenCalled();
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });

    it.each([
      { kind: 'null', passwordHash: null },
      { kind: 'empty', passwordHash: '' },
    ])(
      'should reject login with a $kind password hash',
      async ({ passwordHash }) => {
        mockPrisma.user.findUnique.mockResolvedValue({
          ...activeUser,
          passwordHash,
        });

        await expect(service.login(loginDto)).rejects.toThrow(
          invalidCredentials,
        );
        expect(mockBcryptCompare).not.toHaveBeenCalled();
        expect(mockJwtService.signAsync).not.toHaveBeenCalled();
      },
    );

    it('should reject an incorrect password without signing a token', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(activeUser);
      mockBcryptCompare.mockResolvedValue(false);

      await expect(service.login(loginDto)).rejects.toThrow(invalidCredentials);
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });

    it('should propagate lookup failures before comparing or signing', async () => {
      const error = new Error('User lookup failed');
      mockPrisma.user.findUnique.mockRejectedValue(error);

      await expect(service.login(loginDto)).rejects.toBe(error);
      expect(mockBcryptCompare).not.toHaveBeenCalled();
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });

    it('should propagate password comparison failures without signing', async () => {
      const error = new Error('Password comparison failed');
      mockPrisma.user.findUnique.mockResolvedValue(activeUser);
      mockBcryptCompare.mockRejectedValue(error);

      await expect(service.login(loginDto)).rejects.toBe(error);
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
    });

    it('should propagate JWT signing failures', async () => {
      const error = new Error('JWT signing failed');
      mockPrisma.user.findUnique.mockResolvedValue(activeUser);
      mockBcryptCompare.mockResolvedValue(true);
      mockJwtService.signAsync.mockRejectedValue(error);

      await expect(service.login(loginDto)).rejects.toBe(error);
    });
  });
});
