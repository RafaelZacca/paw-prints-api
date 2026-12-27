import { BadRequestException, ExecutionContext, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig, Platform } from '../../shared/config/app-config';
import { GoogleUser } from '../google-user';
import { loginRedirectBaseUrl } from '../login-redirect';
import { SignInStateService } from '../sign-in-state.service';

/**
 * Errors passport reports when Google refuses or fails the sign-in: the code exchange (TokenError, InternalOAuthError),
 * an `error` sent back instead of a code (AuthorizationError) or the profile request (UserInfoError),
 * or a profile the API can't sign in with (GoogleProfileError, from the Google strategy).
 * Matched by name, as passport-oauth2 is not a direct dependency of the API.
 */
const GOOGLE_SIGN_IN_ERRORS = new Set(['TokenError', 'InternalOAuthError', 'AuthorizationError', 'UserInfoError', 'GoogleProfileError']);

/** A usable authorization code: exactly one non-empty value. */
function isAuthorizationCode(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/** The callback request once GoogleCallbackGuard has let it through. */
export interface GoogleCallbackRequest {
  /** Set by passport from the Google profile (GoogleStrategy.validate). */
  user: GoogleUser;
  /** Platform from the verified sign-in state. */
  signInPlatform: Platform;
  /** Nonce from the verified sign-in state, when the client sent one. */
  signInNonce?: string;
}

/**
 * Finishes the Google sign-in. The state must be one the API signed (and not expired) before the code is exchanged
 * with Google, so a forged callback creates no user and issues no token. The platform and nonce it holds are put on the request.
 */
@Injectable()
export class GoogleCallbackGuard extends AuthGuard('google') {
  private readonly logger = new Logger(GoogleCallbackGuard.name);

  constructor(
    @Inject(APP_CONFIG) private config: AppConfig,
    private signInState: SignInStateService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const signIn = this.signInState.verify(request.query.state);
    if (!signIn) {
      throw new BadRequestException('Invalid or expired sign-in state');
    }
    // The configuration may have changed since the state was signed.
    loginRedirectBaseUrl(this.config, signIn.platform);
    // Without `error`, passport treats a request with no usable code as the start of a new sign-in and redirects to
    // Google again. A callback must carry exactly one code; Google's own errors still go to passport.
    if (!request.query.error && !isAuthorizationCode(request.query.code)) {
      throw new BadRequestException('Sign-in callback has no authorization code');
    }
    request.signInPlatform = signIn.platform;
    request.signInNonce = signIn.nonce;
    // The code exchange with Google happens only here.
    return (await super.canActivate(context)) as boolean;
  }

  /** A sign-in Google refused is the user's failed login (401), not a server error. Nothing from Google reaches the response. */
  handleRequest<TUser = unknown>(err: unknown, user: unknown, info: unknown, context: ExecutionContext, status?: unknown): TUser {
    if (err instanceof Error && GOOGLE_SIGN_IN_ERRORS.has(err.name)) {
      // An AuthorizationError's message comes from the callback's query string, so only its name is logged.
      this.logger.warn(`Google sign-in failed: ${err.name === 'AuthorizationError' ? err.name : `${err.name}: ${err.message}`}`);
      throw new UnauthorizedException('Google sign-in failed');
    }
    return super.handleRequest(err, user, info, context, status);
  }
}
