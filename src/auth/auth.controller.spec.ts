import { Test } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from '@nestjs/passport';
import { APP_CONFIG, AppConfig, Platform } from '../shared/config/app-config';

describe('AuthController', () => {
  const mockAuthService = {
    googleLogin: jest.fn(),
  };

  const mockRequest = {
    user: { email: 'test@example.com', providerId: '12345' },
  };

  const mockResponse = {
    redirect: jest.fn(),
  };

  async function createController(platform: Platform, loginRedirectUrl: string): Promise<AuthController> {
    const config: AppConfig = {
      port: '3000',
      jwtSecret: 'unit-secret',
      google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
      platform,
      loginRedirectUrls: { [platform]: loginRedirectUrl },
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
      .overrideGuard(AuthGuard('google'))
      .useValue({
        canActivate: () => true,
      })
      .compile();

    return module.get<AuthController>(AuthController);
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should redirect to mobile deep link if platform is mobile', async () => {
    const controller = await createController('mobile', 'pawprints');
    mockAuthService.googleLogin.mockResolvedValue({ access_token: 'test-token' });

    await controller.googleAuthRedirect(mockRequest as any, mockResponse as any);

    expect(mockAuthService.googleLogin).toHaveBeenCalledWith(mockRequest.user);
    expect(mockResponse.redirect).toHaveBeenCalledWith('pawprints://callback?token=test-token');
  });

  it('should redirect to web callback page if platform is web', async () => {
    const controller = await createController('web', 'http://localhost:4200');
    mockAuthService.googleLogin.mockResolvedValue({ access_token: 'test-token' });

    await controller.googleAuthRedirect(mockRequest as any, mockResponse as any);

    expect(mockAuthService.googleLogin).toHaveBeenCalledWith(mockRequest.user);
    expect(mockResponse.redirect).toHaveBeenCalledWith('http://localhost:4200/auth/callback?token=test-token');
  });
});
