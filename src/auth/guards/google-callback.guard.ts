import { BadRequestException, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig, Platform } from '../../shared/config/app-config';
import { loginRedirectBaseUrl } from '../login-redirect';
import { SignInStateService } from '../sign-in-state.service';

/** The callback request once GoogleCallbackGuard has let it through. */
export interface GoogleCallbackRequest {
  /** Set by passport from the Google profile. */
  user: unknown;
  /** Platform from the verified sign-in state. */
  signInPlatform: Platform;
}

/**
 * Finishes the Google sign-in. The state must be one the API signed (and not expired) before the code is exchanged
 * with Google, so a forged callback creates no user and issues no token. The platform it holds is put on the request.
 */
@Injectable()
export class GoogleCallbackGuard extends AuthGuard('google') {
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
    request.signInPlatform = signIn.platform;
    // The code exchange with Google happens only here.
    return (await super.canActivate(context)) as boolean;
  }
}
