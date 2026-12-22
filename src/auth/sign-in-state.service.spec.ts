import { JwtService } from '@nestjs/jwt';
import { SIGN_IN_STATE_AUDIENCE, SignInStateService } from './sign-in-state.service';

describe('SignInStateService', () => {
  const secret = 'unit-state-secret';
  const jwtService = new JwtService({ secret, signOptions: { expiresIn: '30d' } });
  const service = new SignInStateService(jwtService);

  it.each(['web', 'mobile'] as const)('should round-trip the %s platform', (platform) => {
    expect(service.verify(service.create({ platform }))).toEqual({ platform });
  });

  it('should sign a 10-minute token for the sign-in state audience', () => {
    const payload = jwtService.decode(service.create({ platform: 'mobile' }));

    expect(payload).toMatchObject({ platform: 'mobile', aud: SIGN_IN_STATE_AUDIENCE });
    expect(payload.exp - payload.iat).toBe(600);
  });

  it('should reject an expired state', () => {
    const now = Date.now();
    const token = service.create({ platform: 'web' });
    const spy = jest.spyOn(Date, 'now').mockReturnValue(now + 601 * 1000);
    try {
      expect(service.verify(token)).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it.each([
    ['undefined', undefined],
    ['an empty string', ''],
    ['an array', ['web', 'mobile']],
    ['a plain platform name', 'web'],
    ['a URL', 'https://evil.example'],
    ['a state signed with another secret', new JwtService({ secret: 'other-secret' }).sign({ platform: 'web' }, { audience: SIGN_IN_STATE_AUDIENCE })],
    ['an access token (no audience)', jwtService.sign({ userId: 1, email: 'a@example.test' })],
    ['a token for another audience', jwtService.sign({ platform: 'web' }, { audience: 'something-else' })],
    ['an expired state', new JwtService({ secret }).sign({ platform: 'web', exp: Math.floor(Date.now() / 1000) - 60 }, { audience: SIGN_IN_STATE_AUDIENCE })],
    ['an unknown platform', jwtService.sign({ platform: 'desktop' }, { audience: SIGN_IN_STATE_AUDIENCE })],
    ['a state without a platform', jwtService.sign({}, { audience: SIGN_IN_STATE_AUDIENCE })],
    // Same secret, payload and fresh 30-day exp as an access token would have: only the audience tells it apart.
    ['an access-token-shaped token with a platform and no audience', jwtService.sign({ platform: 'web' })],
    ['a state signed with HS512', jwtService.sign({ platform: 'web' }, { audience: SIGN_IN_STATE_AUDIENCE, algorithm: 'HS512', expiresIn: '10m' })],
    ['a state without exp', new JwtService({ secret }).sign({ platform: 'web' }, { audience: SIGN_IN_STATE_AUDIENCE })],
    [
      'a state issued more than 10 minutes ago with a later exp',
      jwtService.sign({ platform: 'web', iat: Math.floor(Date.now() / 1000) - 11 * 60 }, { audience: SIGN_IN_STATE_AUDIENCE }),
    ],
  ])('should return null for %s', (_label, token) => {
    expect(service.verify(token)).toBeNull();
  });
});
