import { Controller, Get, Inject, UseGuards, Req, Res } from '@nestjs/common';
import { AuthService } from './auth.service';
import { APP_CONFIG, AppConfig } from '../shared/config/app-config';
import { GoogleSignInGuard } from './guards/google-sign-in.guard';
import { GoogleCallbackGuard, GoogleCallbackRequest } from './guards/google-callback.guard';
import { loginRedirectUrl } from './login-redirect';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    @Inject(APP_CONFIG) private config: AppConfig,
  ) {}

  @Get('google')
  @UseGuards(GoogleSignInGuard)
  googleAuth() {
    // Passport will handle redirection automatically
  }

  @Get('google/callback')
  @UseGuards(GoogleCallbackGuard)
  async googleAuthRedirect(@Req() req: GoogleCallbackRequest, @Res() res) {
    const { access_token } = await this.authService.googleLogin(req.user);

    // signInPlatform comes from the verified sign-in state (GoogleCallbackGuard), not from PLATFORM; so does signInNonce.
    return res.redirect(loginRedirectUrl(this.config, req.signInPlatform, access_token, req.signInNonce));
  }
}
