import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import passport from 'passport';
import type {
  JwtFromRequestFunction,
  StrategyOptionsWithoutRequest,
} from 'passport-jwt';
import { Role } from '../../generated/prisma/enums';
import { UsersService } from '../../users/users.service';
import type { JwtStrategy as JwtStrategyType } from './jwt.strategy';

type JwtPayload = Parameters<JwtStrategyType['validate']>[0];
type ActiveUser = NonNullable<
  Awaited<ReturnType<UsersService['findUserForAuthentication']>>
>;

const mockExtractToken = jest.fn<JwtFromRequestFunction<unknown>>();
const mockBearerExtractor = jest.fn<() => JwtFromRequestFunction<unknown>>();
const mockPassportOptions =
  jest.fn<(options: StrategyOptionsWithoutRequest) => void>();

jest.unstable_mockModule('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: mockBearerExtractor },
  Strategy: class MockPassportJwtStrategy {
    readonly name = 'jwt';

    constructor(options: StrategyOptionsWithoutRequest) {
      mockPassportOptions(options);
    }
  },
}));

describe('JwtStrategy', () => {
  let strategy: JwtStrategyType;

  const dummySecret = 'jwt-strategy-unit-test-secret';
  const mockConfigService = {
    getOrThrow: jest.fn<(key: string) => string>(),
  };
  const mockUsersService = {
    findUserForAuthentication:
      jest.fn<UsersService['findUserForAuthentication']>(),
  };

  const payload: JwtPayload = {
    sub: 5,
    email: 'previous@example.com',
    role: Role.USER,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.spyOn(passport, 'use').mockReturnValue(passport);
    mockConfigService.getOrThrow.mockReturnValue(dummySecret);
    mockBearerExtractor.mockReturnValue(mockExtractToken);

    const { JwtStrategy } = await import('./jwt.strategy.js');
    const module = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: UsersService, useValue: mockUsersService },
      ],
    }).compile();

    strategy = module.get(JwtStrategy);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should initialize with the configured secret and Bearer token extractor', () => {
    expect(strategy).toBeDefined();
    expect(mockConfigService.getOrThrow).toHaveBeenCalledTimes(1);
    expect(mockConfigService.getOrThrow).toHaveBeenCalledWith('JWT_SECRET');
    expect(mockBearerExtractor).toHaveBeenCalledTimes(1);
    expect(mockPassportOptions).toHaveBeenCalledWith({
      jwtFromRequest: mockExtractToken,
      ignoreExpiration: false,
      secretOrKey: dummySecret,
    });
  });

  describe('validate', () => {
    it.each([
      { change: 'promotion', tokenRole: Role.USER, currentRole: Role.ADMIN },
      { change: 'demotion', tokenRole: Role.ADMIN, currentRole: Role.USER },
    ])(
      'should use current user details after $change',
      async ({ tokenRole, currentRole }) => {
        // Arrange
        const tokenPayload: JwtPayload = { ...payload, role: tokenRole };
        const activeUser: ActiveUser = {
          id: tokenPayload.sub,
          email: 'current@example.com',
          role: currentRole,
        };
        mockUsersService.findUserForAuthentication.mockResolvedValue(
          activeUser,
        );

        // Act
        const result = await strategy.validate(tokenPayload);

        // Assert
        expect(mockUsersService.findUserForAuthentication).toHaveBeenCalledWith(
          tokenPayload.sub,
        );
        expect(
          mockUsersService.findUserForAuthentication,
        ).toHaveBeenCalledTimes(1);
        expect(result).toStrictEqual({
          userId: activeUser.id,
          email: activeUser.email,
          role: activeUser.role,
        });
      },
    );

    it('should reject validation when no active user is found', async () => {
      // Arrange
      mockUsersService.findUserForAuthentication.mockResolvedValue(null);

      // Act
      const result = strategy.validate(payload);

      // Assert
      await expect(result).rejects.toThrow(
        new UnauthorizedException('User not found'),
      );
    });

    it('should propagate an unexpected user lookup error unchanged', async () => {
      // Arrange
      const error = new Error('User lookup failed');
      mockUsersService.findUserForAuthentication.mockRejectedValue(error);

      // Act
      const result = strategy.validate(payload);

      // Assert
      await expect(result).rejects.toBe(error);
    });
  });
});
