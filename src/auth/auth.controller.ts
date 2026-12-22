import { Controller, Get, Inject, UseGuards, Req, Res } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig } from '../shared/config/app-config';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    @Inject(APP_CONFIG) private config: AppConfig,
  ) {}

  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {
    // Passport will handle redirection automatically
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleAuthRedirect(@Req() req, @Res() res) {
    const { access_token } = await this.authService.googleLogin(req.user);

    if (this.config.platform === 'mobile') {
      const mobileRedirectUrl = `${this.config.loginRedirectUrls[this.config.platform]}://callback?token=${access_token}`;

      return res.redirect(mobileRedirectUrl);
    } else {
      const webRedirectUrl = `${this.config.loginRedirectUrls[this.config.platform]}/auth/callback?token=${access_token}`;
      return res.redirect(webRedirectUrl);
    }
  }
}
