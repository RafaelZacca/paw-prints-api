import { JwtService } from '@nestjs/jwt';
import { isSignInNonce, SIGN_IN_STATE_AUDIENCE, SignInStateService } from './sign-in-state.service';

describe('isSignInNonce', () => {
  it.each([
    ['22 characters', 'A'.repeat(22)],
    ['128 characters', 'b'.repeat(128)],
    ['the full alphabet', 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'],
  ])('should accept %s', (_label, value) => {
    expect(isSignInNonce(value)).toBe(true);
  });

  it.each([
    ['21 characters', 'A'.repeat(21)],
    ['129 characters', 'A'.repeat(129)],
    ['an empty string', ''],
    ['a space', `${'A'.repeat(22)} `],
    ['a dot', `${'A'.repeat(22)}.`],
    ['a slash', `${'A'.repeat(22)}/`],
    ['a plus', `${'A'.repeat(22)}+`],
    ['an equals sign', `${'A'.repeat(22)}=`],
    ['an ampersand', `${'A'.repeat(22)}&token=evil`],
    ['CR LF', `\r\n${'A'.repeat(22)}`],
    ['an array', ['A'.repeat(22), 'B'.repeat(22)]],
    ['a number', 1234567890],
    ['undefined', undefined],
  ])('should reject %s', (_label, value) => {
    expect(isSignInNonce(value)).toBe(false);
  });
});

describe('SignInStateService', () => {
  const secret = 'unit-state-secret';
  const jwtService = new JwtService({ secret, signOptions: { expiresIn: '30d' } });
  const service = new SignInStateService(jwtService);

  it.each(['web', 'mobile'] as const)('should round-trip the %s platform', (platform) => {
    expect(service.verify(service.create({ platform }))).toEqual({ platform });
  });

  it.each(['web', 'mobile'] as const)('should round-trip the %s platform with a nonce', (platform) => {
    const nonce = 'b_-9'.repeat(32);

    expect(service.verify(service.create({ platform, nonce }))).toEqual({ platform, nonce });
  });

  it('should sign exactly the platform when there is no nonce', () => {
    const token = service.create({ platform: 'web' });

    expect(Object.keys(jwtService.decode(token)).sort()).toEqual(['aud', 'exp', 'iat', 'platform']);
    expect(service.verify(token)).toEqual({ platform: 'web' });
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
    [
      'a state signed with another secret that carries a nonce',
      new JwtService({ secret: 'other-secret' }).sign({ platform: 'web', nonce: 'A'.repeat(22) }, { audience: SIGN_IN_STATE_AUDIENCE, expiresIn: '10m' }),
    ],
  ])('should return null for %s', (_label, token) => {
    expect(service.verify(token)).toBeNull();
  });

  it.each([
    ['an empty nonce', ''],
    ['a 21-character nonce', 'A'.repeat(21)],
    ['a nonce with an extra parameter', `${'A'.repeat(22)}&token=x`],
    ['a numeric nonce', 1234567890],
  ])('should return null for a correctly signed state with %s', (_label, nonce) => {
    const token = jwtService.sign({ platform: 'web', nonce }, { audience: SIGN_IN_STATE_AUDIENCE, expiresIn: '10m' });

    expect(service.verify(token)).toBeNull();
  });
});
