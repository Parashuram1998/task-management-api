import { Test, TestingModule } from '@nestjs/testing';
import { UsersCleanupService } from './users-cleanup.service';

describe('UserCleanupService', () => {
  let service: UsersCleanupService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [UsersCleanupService],
    }).compile();

    service = module.get<UsersCleanupService>(UsersCleanupService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
