import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import {
  describe,
  beforeEach,
  afterEach,
  it,
  expect,
  jest,
} from '@jest/globals';

import { UsersCleanupService } from './users-cleanup.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';

type CleanupResult = Awaited<
  ReturnType<UsersCleanupService['cleanupDeletedUsers']>
>;

type MockEligibleUser = {
  id: number;
};

type TransactionCallback = (
  tx: Prisma.TransactionClient,
) => Promise<CleanupResult>;

type TransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

describe('UsersCleanupService', () => {
  let service: UsersCleanupService;

  const mockPrisma = {
    $transaction:
      jest.fn<
        (
          callback: TransactionCallback,
          options?: TransactionOptions,
        ) => Promise<CleanupResult>
      >(),
  };

  const mockTransactionClient = {
    user: {
      findMany:
        jest.fn<
          (args: Prisma.UserFindManyArgs) => Promise<MockEligibleUser[]>
        >(),

      deleteMany:
        jest.fn<
          (args: Prisma.UserDeleteManyArgs) => Promise<Prisma.BatchPayload>
        >(),
    },

    task: {
      deleteMany:
        jest.fn<
          (args: Prisma.TaskDeleteManyArgs) => Promise<Prisma.BatchPayload>
        >(),
    },
  };

  const transactionClient =
    mockTransactionClient as unknown as Prisma.TransactionClient;

  const mockCurrentDate = new Date('2026-12-28T00:00:00.000Z');

  const expectedCutoffDate = new Date('2026-11-28T00:00:00.000Z');

  const mockEligibleUsers: MockEligibleUser[] = [{ id: 5 }, { id: 6 }];

  const mockCleanupResult: CleanupResult = {
    deletedUsers: 2,
    deletedTasks: 5,
  };

  beforeEach(async () => {
    jest.resetAllMocks();

    jest.useFakeTimers();
    jest.setSystemTime(mockCurrentDate);

    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    mockPrisma.$transaction.mockImplementation(async (callback) =>
      callback(transactionClient),
    );

    mockTransactionClient.user.findMany.mockResolvedValue(mockEligibleUsers);

    mockTransactionClient.task.deleteMany.mockResolvedValue({
      count: mockCleanupResult.deletedTasks,
    });

    mockTransactionClient.user.deleteMany.mockResolvedValue({
      count: mockCleanupResult.deletedUsers,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersCleanupService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<UsersCleanupService>(UsersCleanupService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('cleanupDeletedUsers', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });

    it('should find users deleted at or before the 30-day cutoff', async () => {
      await service.cleanupDeletedUsers();

      expect(mockTransactionClient.user.findMany).toHaveBeenCalledWith({
        where: {
          deletedAt: {
            lte: expectedCutoffDate,
          },
        },
        select: {
          id: true,
        },
      });

      expect(mockTransactionClient.user.findMany).toHaveBeenCalledTimes(1);
    });

    it('should execute cleanup using a Serializable transaction', async () => {
      await service.cleanupDeletedUsers();

      expect(mockPrisma.$transaction).toHaveBeenCalledWith(
        expect.any(Function),
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('should return zero deletion counts when no eligible users exist', async () => {
      mockTransactionClient.user.findMany.mockResolvedValue([]);

      const result = await service.cleanupDeletedUsers();

      expect(result).toStrictEqual({
        deletedUsers: 0,
        deletedTasks: 0,
      });

      expect(mockTransactionClient.task.deleteMany).not.toHaveBeenCalled();

      expect(mockTransactionClient.user.deleteMany).not.toHaveBeenCalled();
    });

    it('should permanently delete eligible users and their associated tasks', async () => {
      await service.cleanupDeletedUsers();

      expect(mockTransactionClient.task.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: {
            in: [5, 6],
          },
        },
      });

      expect(mockTransactionClient.user.deleteMany).toHaveBeenCalledWith({
        where: {
          id: {
            in: [5, 6],
          },
          deletedAt: {
            lte: expectedCutoffDate,
          },
        },
      });

      expect(mockTransactionClient.task.deleteMany).toHaveBeenCalledTimes(1);

      expect(mockTransactionClient.user.deleteMany).toHaveBeenCalledTimes(1);
    });

    it('should delete associated tasks before deleting users', async () => {
      await service.cleanupDeletedUsers();

      const taskDeletionOrder =
        mockTransactionClient.task.deleteMany.mock.invocationCallOrder[0];

      const userDeletionOrder =
        mockTransactionClient.user.deleteMany.mock.invocationCallOrder[0];

      expect(taskDeletionOrder).toBeLessThan(userDeletionOrder);
    });

    it('should return the actual deletion counts received from Prisma', async () => {
      const result = await service.cleanupDeletedUsers();

      expect(result).toStrictEqual(mockCleanupResult);
    });

    it('should propagate database errors and stop subsequent deletion operations', async () => {
      const databaseError = new Error('Task deletion failed');

      mockTransactionClient.task.deleteMany.mockRejectedValue(databaseError);

      await expect(service.cleanupDeletedUsers()).rejects.toBe(databaseError);

      expect(mockTransactionClient.user.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('cleanup execution triggers', () => {
    it('should execute cleanup during application bootstrap', async () => {
      const cleanupSpy = jest.spyOn(service, 'cleanupDeletedUsers');

      await service.onApplicationBootstrap();

      expect(cleanupSpy).toHaveBeenCalledTimes(1);
    });

    it('should execute cleanup when the scheduled handler is invoked', async () => {
      const cleanupSpy = jest.spyOn(service, 'cleanupDeletedUsers');

      await service.handleScheduledCleanup();

      expect(cleanupSpy).toHaveBeenCalledTimes(1);
    });

    it('should log cleanup start and successful completion', async () => {
      await service.handleScheduledCleanup();

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Starting cleanup of deleted users and their tasks.',
      );

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Cleanup completed. Deleted users: 2, Deleted tasks: 5',
      );

      expect(Logger.prototype.error).not.toHaveBeenCalled();
    });
  });

  describe('cleanup execution control', () => {
    it('should skip cleanup when another execution is already running', async () => {
      let resolveCleanup!: (result: CleanupResult) => void;

      const pendingCleanup = new Promise<CleanupResult>((resolve) => {
        resolveCleanup = resolve;
      });

      const cleanupSpy = jest
        .spyOn(service, 'cleanupDeletedUsers')
        .mockReturnValueOnce(pendingCleanup);

      // Start the first execution without awaiting it.
      const firstExecution = service.onApplicationBootstrap();

      try {
        // Attempt another execution while the first is pending.
        await service.handleScheduledCleanup();

        expect(cleanupSpy).toHaveBeenCalledTimes(1);

        expect(Logger.prototype.warn).toHaveBeenCalledWith(
          'Cleanup is already running. Skipping execution.',
        );
      } finally {
        // Complete the pending cleanup even if an assertion fails.
        resolveCleanup(mockCleanupResult);

        await firstExecution;
      }
    });

    it('should allow another cleanup execution after successful completion', async () => {
      const cleanupSpy = jest.spyOn(service, 'cleanupDeletedUsers');

      await service.onApplicationBootstrap();

      await service.handleScheduledCleanup();

      expect(cleanupSpy).toHaveBeenCalledTimes(2);

      expect(Logger.prototype.warn).not.toHaveBeenCalled();
    });
  });

  describe('cleanup error handling', () => {
    it('should handle and log errors without propagating them from the scheduled handler', async () => {
      const cleanupError = new Error('Database connection failed');

      jest
        .spyOn(service, 'cleanupDeletedUsers')
        .mockRejectedValueOnce(cleanupError);

      await expect(service.handleScheduledCleanup()).resolves.toBeUndefined();

      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Error occurred while cleaning up deleted users.',
        cleanupError.stack,
      );

      expect(Logger.prototype.log).not.toHaveBeenCalledWith(
        expect.stringContaining('Cleanup completed.'),
      );
    });

    it('should handle and log non-Error exceptions', async () => {
      const cleanupError = 'Unexpected cleanup failure';

      jest
        .spyOn(service, 'cleanupDeletedUsers')
        .mockRejectedValueOnce(cleanupError);

      await expect(service.handleScheduledCleanup()).resolves.toBeUndefined();

      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Error occurred while cleaning up deleted users.',
        cleanupError,
      );
    });

    it('should allow another cleanup execution after a failure', async () => {
      const cleanupError = new Error('Temporary database failure');

      const cleanupSpy = jest
        .spyOn(service, 'cleanupDeletedUsers')
        .mockRejectedValueOnce(cleanupError);

      await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();

      await expect(service.handleScheduledCleanup()).resolves.toBeUndefined();

      expect(cleanupSpy).toHaveBeenCalledTimes(2);

      expect(Logger.prototype.error).toHaveBeenCalledTimes(1);

      expect(Logger.prototype.warn).not.toHaveBeenCalled();

      expect(Logger.prototype.log).toHaveBeenCalledWith(
        'Cleanup completed. Deleted users: 2, Deleted tasks: 5',
      );
    });
  });
});
