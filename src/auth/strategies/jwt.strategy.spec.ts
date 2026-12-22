import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';
import { ConfigValidationError } from '../../shared/config/app-config';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  const originalSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = 'unit-secret';
    strategy = new JwtStrategy();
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

    expect(() => new JwtStrategy()).toThrow(new ConfigValidationError(['missing required environment variables: JWT_SECRET']));
  });

  it('should return userId and email for a valid payload', () => {
    expect(strategy.validate({ userId: 1, email: 'a@test.dev', iat: 1 })).toEqual({ userId: 1, email: 'a@test.dev' });
  });

  it.each([
    ['missing userId', { email: 'a@test.dev' }],
    ['null userId', { userId: null, email: 'a@test.dev' }],
    ['string userId', { userId: '1', email: 'a@test.dev' }],
    ['non-integer userId', { userId: 1.5, email: 'a@test.dev' }],
    ['zero userId', { userId: 0, email: 'a@test.dev' }],
    ['negative userId', { userId: -1, email: 'a@test.dev' }],
    ['undefined payload', undefined],
  ])('should reject a payload with %s', (_label, payload) => {
    expect(() => strategy.validate(payload)).toThrow(UnauthorizedException);
  });
});
