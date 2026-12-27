import { PassportStrategy } from '@nestjs/passport';
import { Inject, Injectable } from '@nestjs/common';
import { Profile, Strategy } from 'passport-google-oauth20';
import { APP_CONFIG, AppConfig } from '../../shared/config/app-config';
import { GoogleUser, googleUserFromProfile } from '../google-user';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({
      clientID: config.google.clientId,
      clientSecret: config.google.clientSecret,
      callbackURL: config.google.callbackUrl,
      scope: ['openid', 'email', 'profile'],
    });
  }

  /** The returned user is put on the request; a thrown GoogleProfileError reaches GoogleCallbackGuard. */
  validate(accessToken: string, refreshToken: string, profile: Profile): GoogleUser {
    return googleUserFromProfile(profile);
  }
}
