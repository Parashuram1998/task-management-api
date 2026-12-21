import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { describe, beforeEach, it, expect, jest } from '@jest/globals';

describe('UsersController', () => {
  let controller: UsersController;

  const mockUsersService = {
    findAll: jest.fn<UsersService['findAll']>(),
    findOne: jest.fn<UsersService['findOne']>(),
    create: jest.fn<UsersService['create']>(),
    findUserTasks: jest.fn<UsersService['findUserTasks']>(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: mockUsersService }],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  //it('should call usersService.findAll with correct Arguments', () => {});
});
