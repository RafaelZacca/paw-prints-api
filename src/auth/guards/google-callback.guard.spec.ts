import { BadRequestException, ExecutionContext, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfig } from '../../shared/config/app-config';
import { SignInStateService } from '../sign-in-state.service';
import { GoogleCallbackGuard } from './google-callback.guard';

describe('GoogleCallbackGuard', () => {
  const jwtService = new JwtService({ secret: 'unit-secret' });
  const signInState = new SignInStateService(jwtService);

  const config = (loginRedirectUrls: AppConfig['loginRedirectUrls']): AppConfig => ({
    port: '3000',
    jwtSecret: 'unit-secret',
    google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
    platform: 'web',
    loginRedirectUrls,
  });
  const bothUrls = { web: 'http://localhost:4200', mobile: 'pawprints' };

  // The passport AuthGuard's canActivate is where the code is exchanged with Google.
  const passportCanActivate = () => jest.spyOn(Object.getPrototypeOf(GoogleCallbackGuard.prototype), 'canActivate').mockResolvedValue(true);

  const contextFor = (request: { query: Record<string, unknown>; signInPlatform?: string }) =>
    ({ switchToHttp: () => ({ getRequest: () => request }) }) as unknown as ExecutionContext;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['web', 'mobile'] as const)('should put the %s platform on the request and then exchange the code', async (platform) => {
    const exchange = passportCanActivate();
    const request: { query: Record<string, unknown>; signInPlatform?: string } = { query: { code: 'c', state: signInState.create({ platform }) } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).resolves.toBe(true);

    expect(request.signInPlatform).toBe(platform);
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it('should put the nonce from the state on the request', async () => {
    const exchange = passportCanActivate();
    const nonce = 'b_-9'.repeat(32);
    const request: { query: Record<string, unknown>; signInPlatform?: string; signInNonce?: string } = {
      query: { code: 'c', state: signInState.create({ platform: 'mobile', nonce }) },
    };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).resolves.toBe(true);

    expect(request.signInPlatform).toBe('mobile');
    expect(request.signInNonce).toBe(nonce);
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it('should leave the nonce unset when the sign-in had none', async () => {
    passportCanActivate();
    const request: { query: Record<string, unknown>; signInNonce?: string } = { query: { code: 'c', state: signInState.create({ platform: 'web' }) } };

    await new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request));

    expect(request.signInNonce).toBeUndefined();
  });

  it.each([
    ['no state', undefined],
    ['a plain platform name', 'web'],
    ['a URL', 'https://evil.example'],
    ['an access token', jwtService.sign({ userId: 1, email: 'a@example.test' })],
    ['an access-token-shaped token with a platform and no audience', jwtService.sign({ platform: 'web' }, { expiresIn: '30d' })],
  ])('should reject %s before exchanging the code', async (_label, state) => {
    const exchange = passportCanActivate();
    const request: { query: Record<string, unknown>; signInPlatform?: string } = { query: { code: 'c', state } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Invalid or expired sign-in state'),
    );
    expect(exchange).not.toHaveBeenCalled();
    expect(request.signInPlatform).toBeUndefined();
  });

  it.each([
    ['no code', undefined],
    ['an empty code', ''],
    ['a repeated code', ['a', 'b']],
    ['an object', { a: 'b' }],
  ])('should reject a valid state with %s and no error without exchanging anything', async (_label, code) => {
    const exchange = passportCanActivate();
    const request: { query: Record<string, unknown>; signInPlatform?: string } = { query: { code, state: signInState.create({ platform: 'web' }) } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Sign-in callback has no authorization code'),
    );
    expect(exchange).not.toHaveBeenCalled();
    expect(request.signInPlatform).toBeUndefined();
  });

  it('should reject an empty error with no code as a callback without a code', async () => {
    const exchange = passportCanActivate();
    const request = { query: { error: '', state: signInState.create({ platform: 'web' }) } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Sign-in callback has no authorization code'),
    );
    expect(exchange).not.toHaveBeenCalled();
  });

  it('should let passport answer an error from Google that comes without a code', async () => {
    const exchange = passportCanActivate();
    const request = { query: { error: 'access_denied', state: signInState.create({ platform: 'web' }) } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).resolves.toBe(true);
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no state', undefined],
    ['a forged state', 'https://evil.example'],
  ])('should report %s before a missing code', async (_label, state) => {
    const exchange = passportCanActivate();

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor({ query: { state } }))).rejects.toThrow(
      new BadRequestException('Invalid or expired sign-in state'),
    );
    expect(exchange).not.toHaveBeenCalled();
  });

  it('should reject a valid state for a platform that is no longer configured', async () => {
    const exchange = passportCanActivate();
    const request = { query: { code: 'c', state: signInState.create({ platform: 'mobile' }) } };

    await expect(new GoogleCallbackGuard(config({ web: 'http://localhost:4200' }), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Sign-in for mobile is not configured'),
    );
    expect(exchange).not.toHaveBeenCalled();
  });

  describe('handleRequest', () => {
    const guard = new GoogleCallbackGuard(config(bothUrls), signInState);
    const context = contextFor({ query: {} });
    const named = (name: string, message: string) => Object.assign(new Error(message), { name });

    let warn: jest.SpyInstance;
    beforeEach(() => {
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    it.each([
      ['TokenError', 'Malformed auth code.'],
      ['InternalOAuthError', 'Failed to obtain access token'],
      ['UserInfoError', 'Invalid Credentials'],
      ['GoogleProfileError', 'Google profile has no email address'],
    ])('should turn a %s into a 401 and log it once', (name, message) => {
      expect(() => guard.handleRequest(named(name, message), false, undefined, context)).toThrow(new UnauthorizedException('Google sign-in failed'));
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(`Google sign-in failed: ${name}: ${message}`);
    });

    it('should log only the name of an AuthorizationError, whose message comes from the request', () => {
      expect(() => guard.handleRequest(named('AuthorizationError', 'text from the query string'), false, undefined, context)).toThrow(
        new UnauthorizedException('Google sign-in failed'),
      );
      expect(warn).toHaveBeenCalledWith('Google sign-in failed: AuthorizationError');
    });

    it('should rethrow any other error unchanged', () => {
      const error = new TypeError('a bug');

      expect(() => guard.handleRequest(error, false, undefined, context)).toThrow(error);
      expect(warn).not.toHaveBeenCalled();
    });

    it('should keep the default 401 when there is no user and no error (access denied)', () => {
      expect(() => guard.handleRequest(null, false, { message: 'User denied access' }, context)).toThrow(new UnauthorizedException());
      expect(warn).not.toHaveBeenCalled();
    });

    it('should return the user from Google', () => {
      const user = { email: 'a@example.test' };

      expect(guard.handleRequest(null, user, undefined, context)).toBe(user);
    });
  });
});
