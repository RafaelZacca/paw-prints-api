import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';
import { ConfigValidationError } from '../../shared/config/app-config';
import { PrismaService } from '../../shared/prisma/prisma.service';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let prisma: { user: { findUnique: jest.Mock } };
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = 'unit-secret';
    prisma = { user: { findUnique: jest.fn().mockResolvedValue({ id: 1, email: 'a@test.dev' }) } };
    strategy = new JwtStrategy(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    // Assigning undefined to process.env stores the string "undefined", so an unset variable is deleted instead.
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['whitespace-only', '   '],
  ])('should refuse to build when JWT_SECRET is %s', (_label, value) => {
    if (value === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = value;
    }

    expect(() => new JwtStrategy(prisma as unknown as PrismaService)).toThrow(
      new ConfigValidationError(['missing required environment variables: JWT_SECRET']),
    );
  });

  it('should return userId and email for an existing account, after one lookup by id', async () => {
    await expect(strategy.validate({ userId: 1, email: 'a@test.dev', iat: 1 })).resolves.toEqual({ userId: 1, email: 'a@test.dev' });

    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 1 }, select: { id: true, email: true } });
  });

  it.each([
    ['missing userId', { email: 'a@test.dev' }],
    ['null userId', { userId: null, email: 'a@test.dev' }],
    ['string userId', { userId: '1', email: 'a@test.dev' }],
    ['non-integer userId', { userId: 1.5, email: 'a@test.dev' }],
    ['zero userId', { userId: 0, email: 'a@test.dev' }],
    ['negative userId', { userId: -1, email: 'a@test.dev' }],
    ['userId just above the id column range', { userId: 2147483648, email: 'a@test.dev' }],
    ['userId far above the id column range', { userId: 3000000000, email: 'a@test.dev' }],
    ['missing email', { userId: 1 }],
    ['non-string email', { userId: 1, email: 42 }],
    ['undefined payload', undefined],
  ])('should reject a payload with %s, without a lookup', async (_label, payload) => {
    await expect(strategy.validate(payload)).rejects.toThrow(UnauthorizedException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('should look up the largest id the column can hold', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 2147483647, email: 'a@test.dev' });

    await expect(strategy.validate({ userId: 2147483647, email: 'a@test.dev' })).resolves.toEqual({ userId: 2147483647, email: 'a@test.dev' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 2147483647 }, select: { id: true, email: true } });
  });

  it('should reject a token whose account no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(strategy.validate({ userId: 1, email: 'a@test.dev' })).rejects.toThrow(UnauthorizedException);
  });

  it('should reject a token whose id now belongs to another account', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1, email: 'someone-else@test.dev' });

    await expect(strategy.validate({ userId: 1, email: 'a@test.dev' })).rejects.toThrow(UnauthorizedException);
  });

  it('should compare the email exactly, case included', async () => {
    await expect(strategy.validate({ userId: 1, email: 'A@test.dev' })).rejects.toThrow(UnauthorizedException);
  });

  it('should let a failed lookup through unchanged instead of answering 401', async () => {
    const err = new Error("Can't reach database server");
    prisma.user.findUnique.mockRejectedValue(err);

    const result = strategy.validate({ userId: 1, email: 'a@test.dev' });

    await expect(result).rejects.toBe(err);
    await expect(result).rejects.not.toBeInstanceOf(UnauthorizedException);
  });
});
