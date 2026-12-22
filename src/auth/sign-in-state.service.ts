import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isPlatform, Platform } from '../shared/config/app-config';

/** Audience of a sign-in state. It keeps a state and an access token from being used in place of each other. */
export const SIGN_IN_STATE_AUDIENCE = 'google-sign-in-state';
/** How long a sign-in may take on Google's side before the state expires. */
export const SIGN_IN_STATE_TTL = '10m';
/** The only algorithm a sign-in state is signed with (the JwtService default for a string secret). */
const SIGN_IN_STATE_ALGORITHM = 'HS256';
/** A client-chosen sign-in nonce: 22 to 128 base64url characters (at least 128 bits when random). */
export const SIGN_IN_NONCE_PATTERN = /^[A-Za-z0-9_-]{22,128}$/;

/** Whether a value is a well-formed sign-in nonce. */
export function isSignInNonce(value: unknown): value is string {
  return typeof value === 'string' && SIGN_IN_NONCE_PATTERN.test(value);
}

/** What the API remembers about a sign-in between `GET /auth/google` and the callback. */
export interface SignInState {
  platform: Platform;
  /** Chosen by the client at the start and echoed on the final redirect, so the client can refuse a sign-in it didn't start. */
  nonce?: string;
}

/**
 * Creates and checks the OAuth `state` sent to Google: a short-lived JWT signed with JWT_SECRET.
 * The client's request selects the platform and may add a nonce; the value Google sends back is still always one the API signed.
 */
@Injectable()
export class SignInStateService {
  constructor(private jwtService: JwtService) {}

  create(state: SignInState): string {
    const payload = state.nonce === undefined ? { platform: state.platform } : { platform: state.platform, nonce: state.nonce };
    return this.jwtService.sign(payload, { audience: SIGN_IN_STATE_AUDIENCE, expiresIn: SIGN_IN_STATE_TTL });
  }

  /** Returns the sign-in state, or null when the token is missing, forged, expired or without `exp`, signed with another algorithm, meant for another audience or malformed. */
  verify(token: unknown): SignInState | null {
    if (typeof token !== 'string' || token === '') {
      return null;
    }
    let payload: { platform?: unknown; nonce?: unknown; exp?: unknown };
    try {
      // maxAge enforces the TTL from `iat` even if `exp` were set further out.
      payload = this.jwtService.verify<{ platform?: unknown; nonce?: unknown; exp?: unknown }>(token, {
        audience: SIGN_IN_STATE_AUDIENCE,
        algorithms: [SIGN_IN_STATE_ALGORITHM],
        maxAge: SIGN_IN_STATE_TTL,
      });
    } catch {
      return null;
    }
    // Every state the API creates expires: one without `exp` was not made by `create`.
    if (typeof payload.exp !== 'number') {
      return null;
    }
    if (!isPlatform(payload.platform)) {
      return null;
    }
    if (payload.nonce === undefined) {
      return { platform: payload.platform };
    }
    // A nonce claim that is not a well-formed nonce never reaches the redirect: the whole state is refused.
    return isSignInNonce(payload.nonce) ? { platform: payload.platform, nonce: payload.nonce } : null;
  }
}
