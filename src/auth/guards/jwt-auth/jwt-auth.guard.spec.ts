import { describe, expect, it, jest } from '@jest/globals';
import { Test } from '@nestjs/testing';

class MockPassportGuard {}

const mockAuthGuard = jest
  .fn<(strategy: string) => typeof MockPassportGuard>()
  .mockReturnValue(MockPassportGuard);

jest.unstable_mockModule('@nestjs/passport', () => ({
  AuthGuard: mockAuthGuard,
}));

describe('JwtAuthGuard', () => {
  it('should initialize a Passport guard for the jwt strategy', async () => {
    // Arrange
    const { JwtAuthGuard } = await import('./jwt-auth.guard.js');

    // Act
    const module = await Test.createTestingModule({
      providers: [JwtAuthGuard],
    }).compile();
    const guard = module.get(JwtAuthGuard);

    // Assert
    expect(guard).toBeInstanceOf(MockPassportGuard);
    expect(mockAuthGuard).toHaveBeenCalledTimes(1);
    expect(mockAuthGuard).toHaveBeenCalledWith('jwt');
  });
});
