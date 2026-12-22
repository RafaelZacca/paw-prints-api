import { BadRequestException, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig, isPlatform, Platform, PLATFORMS } from '../../shared/config/app-config';
import { loginRedirectBaseUrl } from '../login-redirect';
import { isSignInNonce, SignInStateService } from '../sign-in-state.service';

const NONCE_RULE_MESSAGE = 'nonce must be 22 to 128 characters from A-Z, a-z, 0-9, - and _';

/**
 * Starts the Google sign-in. The client's `state` query parameter (`web` or `mobile`) picks the platform to return to;
 * without it the configured default is used. Google receives a state signed by the API, never the client's value.
 * An optional `nonce` query parameter is kept inside that signed state and echoed on the final redirect.
 */
@Injectable()
export class GoogleSignInGuard extends AuthGuard('google') {
  constructor(
    @Inject(APP_CONFIG) private config: AppConfig,
    private signInState: SignInStateService,
  ) {
    super();
  }

  getAuthenticateOptions(context: ExecutionContext): { state: string } {
    const query = context.switchToHttp().getRequest().query;
    const requested: unknown = query.state;
    let platform: Platform;
    if (requested === undefined) {
      platform = this.config.platform;
    } else if (isPlatform(requested)) {
      platform = requested;
    } else {
      // A repeated parameter (array), an empty value or anything else: rejected without echoing it.
      throw new BadRequestException(`state must be one of: ${PLATFORMS.join(', ')}`);
    }
    const nonce: unknown = query.nonce;
    if (nonce !== undefined && !isSignInNonce(nonce)) {
      // An empty, repeated (array) or malformed value: rejected without echoing it, before anything is signed.
      throw new BadRequestException(NONCE_RULE_MESSAGE);
    }
    // Fail before redirecting to Google when this platform has no redirect URL.
    loginRedirectBaseUrl(this.config, platform);
    return { state: this.signInState.create(nonce === undefined ? { platform } : { platform, nonce }) };
  }
}
