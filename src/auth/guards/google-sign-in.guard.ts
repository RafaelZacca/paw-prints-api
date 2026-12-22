import { BadRequestException, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig, isPlatform, Platform, PLATFORMS } from '../../shared/config/app-config';
import { loginRedirectBaseUrl } from '../login-redirect';
import { SignInStateService } from '../sign-in-state.service';

/**
 * Starts the Google sign-in. The client's `state` query parameter (`web` or `mobile`) picks the platform to return to;
 * without it the configured default is used. Google receives a state signed by the API, never the client's value.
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
    const requested: unknown = context.switchToHttp().getRequest().query.state;
    let platform: Platform;
    if (requested === undefined) {
      platform = this.config.platform;
    } else if (isPlatform(requested)) {
      platform = requested;
    } else {
      // A repeated parameter (array), an empty value or anything else: rejected without echoing it.
      throw new BadRequestException(`state must be one of: ${PLATFORMS.join(', ')}`);
    }
    // Fail before redirecting to Google when this platform has no redirect URL.
    loginRedirectBaseUrl(this.config, platform);
    return { state: this.signInState.create({ platform }) };
  }
}
