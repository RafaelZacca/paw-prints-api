import { BadRequestException, ExecutionContext } from '@nestjs/common';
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

  it.each([
    ['no state', undefined],
    ['a plain platform name', 'web'],
    ['a URL', 'https://evil.example'],
    ['an access token', jwtService.sign({ userId: 1, email: 'a@example.test' })],
  ])('should reject %s before exchanging the code', async (_label, state) => {
    const exchange = passportCanActivate();
    const request: { query: Record<string, unknown>; signInPlatform?: string } = { query: { code: 'c', state } };

    await expect(new GoogleCallbackGuard(config(bothUrls), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Invalid or expired sign-in state'),
    );
    expect(exchange).not.toHaveBeenCalled();
    expect(request.signInPlatform).toBeUndefined();
  });

  it('should reject a valid state for a platform that is no longer configured', async () => {
    const exchange = passportCanActivate();
    const request = { query: { code: 'c', state: signInState.create({ platform: 'mobile' }) } };

    await expect(new GoogleCallbackGuard(config({ web: 'http://localhost:4200' }), signInState).canActivate(contextFor(request))).rejects.toThrow(
      new BadRequestException('Sign-in for mobile is not configured'),
    );
    expect(exchange).not.toHaveBeenCalled();
  });
});
