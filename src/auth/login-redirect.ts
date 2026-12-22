import { BadRequestException } from '@nestjs/common';
import { AppConfig, Platform } from '../shared/config/app-config';

/**
 * The configured redirect base for a platform. The platform only selects an entry from the configuration:
 * no client value is ever part of the URL.
 */
export function loginRedirectBaseUrl(config: AppConfig, platform: Platform): string {
  const base = config.loginRedirectUrls[platform];
  if (base === undefined) {
    throw new BadRequestException(`Sign-in for ${platform} is not configured`);
  }
  return base;
}

/** Where a finished sign-in sends the user: the app's deep link on mobile, the web app's callback page on web. */
export function loginRedirectUrl(config: AppConfig, platform: Platform, token: string): string {
  const base = loginRedirectBaseUrl(config, platform);
  return platform === 'mobile' ? `${base}://callback?token=${token}` : `${base}/auth/callback?token=${token}`;
}
