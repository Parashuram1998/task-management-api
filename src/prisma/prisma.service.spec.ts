import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  let service: PrismaService;

  beforeEach(async () => {
    const originalDatabaseUrl = process.env.DATABASE_URL;

    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';

    try {
      const module: TestingModule = await Test.createTestingModule({
        providers: [PrismaService],
      }).compile();

      service = module.get<PrismaService>(PrismaService);
    } finally {
      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    }
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
