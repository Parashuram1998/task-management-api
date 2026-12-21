import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { Cron } from '@nestjs/schedule';

@Injectable()
export class UsersCleanupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersCleanupService.name);
  private readonly retentionDays = 30;
  private isCleanupRunning = false;

  constructor(private readonly prisma: PrismaService) {}

  async cleanupDeletedUsers() {
    const cutoffDate = new Date(
      Date.now() - this.retentionDays * 24 * 60 * 60 * 1000,
    );

    return this.prisma.$transaction(
      async (tx) => {
        const users = await tx.user.findMany({
          where: { deletedAt: { lte: cutoffDate } },
          select: { id: true },
        });

        if (users.length === 0) {
          return {
            deletedUsers: 0,
            deletedTasks: 0,
          };
        }

        const userIds = users.map((user) => user.id);

        const deletedTasks = await tx.task.deleteMany({
          where: {
            userId: {
              in: userIds,
            },
          },
        });

        const deletedUsers = await tx.user.deleteMany({
          where: {
            id: {
              in: userIds,
            },
            deletedAt: {
              lte: cutoffDate,
            },
          },
        });

        return {
          deletedUsers: deletedUsers.count,
          deletedTasks: deletedTasks.count,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.runCleanup();
  }

  @Cron('0 2 * * *', {
    name: 'deleted-users-cleanup',
    timeZone: 'Asia/Kolkata',
    waitForCompletion: true,
  })
  async handleScheduledCleanup(): Promise<void> {
    await this.runCleanup();
  }

  private async runCleanup(): Promise<void> {
    if (this.isCleanupRunning) {
      this.logger.warn('Cleanup is already running. Skipping execution.');
      return;
    }

    this.isCleanupRunning = true;

    try {
      this.logger.log('Starting cleanup of deleted users and their tasks.');

      const result = await this.cleanupDeletedUsers();

      this.logger.log(
        `Cleanup completed. Deleted users: ${result.deletedUsers}, Deleted tasks: ${result.deletedTasks}`,
      );
    } catch (error) {
      this.logger.error(
        'Error occurred while cleaning up deleted users.',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isCleanupRunning = false;
    }
  }
}
