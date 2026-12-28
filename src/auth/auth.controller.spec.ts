import { Test } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { APP_CONFIG, AppConfig, Platform } from '../shared/config/app-config';
import { GoogleSignInGuard } from './guards/google-sign-in.guard';
import { GoogleCallbackGuard } from './guards/google-callback.guard';

describe('AuthController', () => {
  const mockAuthService = {
    googleLogin: jest.fn(),
  };

  const mockResponse = {
    redirect: jest.fn(),
  };

  const requestFrom = (signInPlatform: Platform, signInNonce?: string) => ({
    user: { sub: '12345', email: 'test@example.com', name: 'Test User', picture: null },
    signInPlatform,
    signInNonce,
  });

  async function createController(defaultPlatform: Platform): Promise<AuthController> {
    const config: AppConfig = {
      port: '3000',
      jwtSecret: 'unit-secret',
      google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
      platform: defaultPlatform,
      loginRedirectUrls: { web: 'http://localhost:4200', mobile: 'pawprints' },
    };

    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        { provide: APP_CONFIG, useValue: config },
      ],
    })
      .overrideGuard(GoogleSignInGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(GoogleCallbackGuard)
      .useValue({ canActivate: () => true })
      .compile();

    return module.get<AuthController>(AuthController);
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  // The default PLATFORM is set to the other platform in each case: the sign-in's own platform decides.
  it('should redirect a mobile sign-in to the mobile deep link, whatever the default platform', async () => {
    const controller = await createController('web');
    const request = requestFrom('mobile');
    mockAuthService.googleLogin.mockResolvedValue({ access_token: 'test-token' });

    await controller.googleAuthRedirect(request, mockResponse as any);

    expect(mockAuthService.googleLogin).toHaveBeenCalledWith(request.user);
    expect(mockResponse.redirect).toHaveBeenCalledWith('pawprints://callback?token=test-token');
  });

  it('should redirect a web sign-in to the web callback page, whatever the default platform', async () => {
    const controller = await createController('mobile');
    const request = requestFrom('web');
    mockAuthService.googleLogin.mockResolvedValue({ access_token: 'test-token' });

    await controller.googleAuthRedirect(request, mockResponse as any);

    expect(mockAuthService.googleLogin).toHaveBeenCalledWith(request.user);
    expect(mockResponse.redirect).toHaveBeenCalledWith('http://localhost:4200/auth/callback?token=test-token');
  });

  it.each([
    ['mobile', 'pawprints://callback?token=test-token&nonce='],
    ['web', 'http://localhost:4200/auth/callback?token=test-token&nonce='],
  ] as const)('should echo the sign-in nonce on the %s redirect', async (platform, prefix) => {
    const controller = await createController('web');
    const nonce = 'A'.repeat(22);
    mockAuthService.googleLogin.mockResolvedValue({ access_token: 'test-token' });

    await controller.googleAuthRedirect(requestFrom(platform, nonce), mockResponse as any);

    expect(mockResponse.redirect).toHaveBeenCalledWith(`${prefix}${nonce}`);
  });
});
