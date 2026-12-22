import { BadRequestException } from '@nestjs/common';
import { AppConfig } from '../shared/config/app-config';
import { loginRedirectBaseUrl, loginRedirectUrl } from './login-redirect';

describe('login redirect', () => {
  const config = (loginRedirectUrls: AppConfig['loginRedirectUrls']): AppConfig => ({
    port: '3000',
    jwtSecret: 'unit-secret',
    google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
    platform: 'web',
    loginRedirectUrls,
  });
  const both = config({ web: 'http://localhost:4200', mobile: 'pawprints' });

  it('should send a mobile sign-in to the app deep link', () => {
    expect(loginRedirectUrl(both, 'mobile', 'jwt')).toBe('pawprints://callback?token=jwt');
  });

  it('should send a web sign-in to the web callback page', () => {
    expect(loginRedirectUrl(both, 'web', 'jwt')).toBe('http://localhost:4200/auth/callback?token=jwt');
  });

  it('should return the configured base URL', () => {
    expect(loginRedirectBaseUrl(both, 'mobile')).toBe('pawprints');
  });

  it('should reject a platform without a configured URL', () => {
    const webOnly = config({ web: 'http://localhost:4200' });

    expect(() => loginRedirectBaseUrl(webOnly, 'mobile')).toThrow(new BadRequestException('Sign-in for mobile is not configured'));
    expect(() => loginRedirectUrl(webOnly, 'mobile', 'jwt')).toThrow(BadRequestException);
  });
});
