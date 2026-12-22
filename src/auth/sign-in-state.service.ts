import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isPlatform, Platform } from '../shared/config/app-config';

/** Audience of a sign-in state. It keeps a state and an access token from being used in place of each other. */
export const SIGN_IN_STATE_AUDIENCE = 'google-sign-in-state';
/** How long a sign-in may take on Google's side before the state expires. */
export const SIGN_IN_STATE_TTL = '10m';

/** What the API remembers about a sign-in between `GET /auth/google` and the callback. */
export interface SignInState {
  platform: Platform;
}

/**
 * Creates and checks the OAuth `state` sent to Google: a short-lived JWT signed with JWT_SECRET.
 * The client's request only selects the platform; the value Google sends back is always one the API signed.
 */
@Injectable()
export class SignInStateService {
  constructor(private jwtService: JwtService) {}

  create(state: SignInState): string {
    return this.jwtService.sign({ platform: state.platform }, { audience: SIGN_IN_STATE_AUDIENCE, expiresIn: SIGN_IN_STATE_TTL });
  }

  /** Returns the sign-in state, or null when the token is missing, forged, expired, meant for another audience or malformed. */
  verify(token: unknown): SignInState | null {
    if (typeof token !== 'string' || token === '') {
      return null;
    }
    let payload: { platform?: unknown };
    try {
      payload = this.jwtService.verify<{ platform?: unknown }>(token, { audience: SIGN_IN_STATE_AUDIENCE });
    } catch {
      return null;
    }
    return isPlatform(payload.platform) ? { platform: payload.platform } : null;
  }
}
