import { BadRequestException, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfig, Platform } from '../../shared/config/app-config';
import { SignInStateService } from '../sign-in-state.service';
import { GoogleSignInGuard } from './google-sign-in.guard';

describe('GoogleSignInGuard', () => {
  const signInState = new SignInStateService(new JwtService({ secret: 'unit-secret' }));

  const config = (platform: Platform, loginRedirectUrls: AppConfig['loginRedirectUrls']): AppConfig => ({
    port: '3000',
    jwtSecret: 'unit-secret',
    google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
    platform,
    loginRedirectUrls,
  });
  const bothUrls = { web: 'http://localhost:4200', mobile: 'pawprints' };

  const contextFor = (query: Record<string, unknown>) => ({ switchToHttp: () => ({ getRequest: () => ({ query }) }) }) as unknown as ExecutionContext;

  const signedPlatform = (guard: GoogleSignInGuard, query: Record<string, unknown>) =>
    signInState.verify(guard.getAuthenticateOptions(contextFor(query)).state)?.platform;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(['web', 'mobile'] as const)('should send Google a signed state for %s', (platform) => {
    const guard = new GoogleSignInGuard(config('web', bothUrls), signInState);

    expect(signedPlatform(guard, { state: platform })).toBe(platform);
  });

  it.each(['web', 'mobile'] as const)('should use the default platform (%s) when the request has no state', (platform) => {
    const guard = new GoogleSignInGuard(config(platform, bothUrls), signInState);

    expect(signedPlatform(guard, {})).toBe(platform);
  });

  it.each([
    ['a URL', 'https://evil.example'],
    ['a scheme-relative URL', '//evil.example'],
    ['upper case', 'MOBILE'],
    ['a trailing space', 'mobile '],
    ['a list', 'web,mobile'],
    ['a repeated parameter', ['web', 'mobile']],
    ['an empty value', ''],
    ['an object', { a: 'b' }],
  ])('should reject %s without signing a state', (_label, state) => {
    const create = jest.spyOn(signInState, 'create');
    const guard = new GoogleSignInGuard(config('web', bothUrls), signInState);

    expect(() => guard.getAuthenticateOptions(contextFor({ state }))).toThrow(new BadRequestException('state must be one of: web, mobile'));
    expect(create).not.toHaveBeenCalled();
  });

  it('should reject a platform without a configured redirect URL', () => {
    const create = jest.spyOn(signInState, 'create');
    const guard = new GoogleSignInGuard(config('web', { web: 'http://localhost:4200' }), signInState);

    expect(() => guard.getAuthenticateOptions(contextFor({ state: 'mobile' }))).toThrow(new BadRequestException('Sign-in for mobile is not configured'));
    expect(create).not.toHaveBeenCalled();
    expect(signedPlatform(guard, { state: 'web' })).toBe('web');
  });
});
