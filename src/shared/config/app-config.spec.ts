import { ConfigValidationError, isPlatform, loadAppConfig, readJwtSecret } from './app-config';

const validEnv = (): NodeJS.ProcessEnv => ({
  DATABASE_URL: 'postgresql://user:db-password-value@localhost:5432/db',
  JWT_SECRET: 'jwt-secret-value',
  GOOGLE_CLIENT_ID: 'google-client-id-value',
  GOOGLE_CLIENT_SECRET: 'google-client-secret-value',
  API_URL: 'http://api.example.test',
  WEB_REDIRECT_URL: 'http://web.example.test',
  MOBILE_REDIRECT_URL: 'pawprints-app',
});

function errorFor(env: NodeJS.ProcessEnv): ConfigValidationError {
  try {
    loadAppConfig(env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected loadAppConfig to throw');
}

describe('loadAppConfig', () => {
  it('should return the typed config for a valid environment', () => {
    expect(loadAppConfig(validEnv())).toEqual({
      port: '3000',
      jwtSecret: 'jwt-secret-value',
      google: {
        clientId: 'google-client-id-value',
        clientSecret: 'google-client-secret-value',
        callbackUrl: 'http://api.example.test/auth/google/callback',
      },
      platform: 'web',
      loginRedirectUrls: { web: 'http://web.example.test', mobile: 'pawprints-app' },
    });
  });

  it('should name every missing variable in one error when nothing is set', () => {
    const error = errorFor({});

    expect(error.name).toBe('ConfigValidationError');
    expect(error.message).toBe(
      'Invalid configuration: missing required environment variables: DATABASE_URL, JWT_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, API_URL, WEB_REDIRECT_URL',
    );
  });

  it('should name only the variables that are missing', () => {
    const env = validEnv();
    delete env.GOOGLE_CLIENT_ID;
    delete env.GOOGLE_CLIENT_SECRET;
    delete env.API_URL;

    expect(errorFor(env).message).toBe('Invalid configuration: missing required environment variables: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, API_URL');
  });

  it.each([
    ['empty', ''],
    ['whitespace-only', '   '],
    ['tab and newline', '\t\n'],
  ])('should treat an %s value as missing', (_label, value) => {
    expect(errorFor({ ...validEnv(), JWT_SECRET: value }).message).toBe('Invalid configuration: missing required environment variables: JWT_SECRET');
    expect(errorFor({ ...validEnv(), API_URL: value }).message).toBe('Invalid configuration: missing required environment variables: API_URL');
  });

  describe('PLATFORM', () => {
    it.each([
      ['unset', undefined],
      ['empty', ''],
      ['whitespace-only', '  '],
    ])('should default to web when %s', (_label, value) => {
      const config = loadAppConfig({ ...validEnv(), PLATFORM: value });

      expect(config.platform).toBe('web');
      expect(config.loginRedirectUrls.web).toBe('http://web.example.test');
    });

    it.each(['web', 'mobile'] as const)('should use %s as the default platform and keep both redirect URLs', (platform) => {
      const config = loadAppConfig({ ...validEnv(), PLATFORM: platform });

      expect(config.platform).toBe(platform);
      expect(config.loginRedirectUrls).toEqual({ web: 'http://web.example.test', mobile: 'pawprints-app' });
    });

    it.each([
      ['unset', undefined],
      ['empty', ''],
      ['whitespace-only', '   '],
    ])('should leave mobile out, without an error, when PLATFORM is web and MOBILE_REDIRECT_URL is %s', (_label, value) => {
      const config = loadAppConfig({ ...validEnv(), PLATFORM: 'web', MOBILE_REDIRECT_URL: value });

      expect(config.loginRedirectUrls).toEqual({ web: 'http://web.example.test' });
    });

    it('should leave web out, without an error, when PLATFORM is mobile and WEB_REDIRECT_URL is unset', () => {
      const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: 'mobile' };
      delete env.WEB_REDIRECT_URL;

      expect(loadAppConfig(env).loginRedirectUrls).toEqual({ mobile: 'pawprints-app' });
    });

    it('should accept a platform surrounded by whitespace', () => {
      expect(loadAppConfig({ ...validEnv(), PLATFORM: ' mobile ' }).platform).toBe('mobile');
    });

    it.each([
      ['unset', undefined],
      ['web', 'web'],
    ])('should require WEB_REDIRECT_URL when PLATFORM is %s', (_label, platform) => {
      const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: platform };
      delete env.WEB_REDIRECT_URL;
      delete env.MOBILE_REDIRECT_URL;

      expect(errorFor(env).message).toBe('Invalid configuration: missing required environment variables: WEB_REDIRECT_URL');
    });

    it('should require MOBILE_REDIRECT_URL when PLATFORM is mobile', () => {
      const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: 'mobile' };
      delete env.WEB_REDIRECT_URL;
      delete env.MOBILE_REDIRECT_URL;

      expect(errorFor(env).message).toBe('Invalid configuration: missing required environment variables: MOBILE_REDIRECT_URL');
    });

    it.each(['desktop', 'Mobile', 'WEB'])('should reject %s and name the allowed values without echoing it', (platform) => {
      const error = errorFor({ ...validEnv(), PLATFORM: platform });

      expect(error.message).toBe('Invalid configuration: PLATFORM must be one of: web, mobile');
      expect(error.message).not.toContain(platform);
    });

    it('should not require a redirect URL when the platform is invalid', () => {
      const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: 'desktop' };
      delete env.WEB_REDIRECT_URL;
      delete env.MOBILE_REDIRECT_URL;

      expect(errorFor(env).message).toBe('Invalid configuration: PLATFORM must be one of: web, mobile');
    });
  });

  it('should report missing variables and an invalid platform together', () => {
    const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: 'desktop', JWT_SECRET: '' };
    delete env.DATABASE_URL;

    expect(errorFor(env).message).toBe(
      'Invalid configuration: missing required environment variables: DATABASE_URL, JWT_SECRET; PLATFORM must be one of: web, mobile',
    );
  });

  it('should never include a configured value in the error message', () => {
    const env: NodeJS.ProcessEnv = { ...validEnv(), PLATFORM: 'secret-platform-value' };
    delete env.API_URL;
    const { message } = errorFor(env);

    for (const value of Object.values(env)) {
      expect(message).not.toContain(value);
    }
  });

  describe('PORT', () => {
    it.each([
      ['unset', undefined],
      ['empty', ''],
      ['whitespace-only', ' '],
    ])('should default to 3000 when %s', (_label, port) => {
      expect(loadAppConfig({ ...validEnv(), PORT: port }).port).toBe('3000');
    });

    it('should use the configured port', () => {
      expect(loadAppConfig({ ...validEnv(), PORT: '8080' }).port).toBe('8080');
    });
  });

  it('should return values as given, without trimming them', () => {
    const config = loadAppConfig({ ...validEnv(), JWT_SECRET: ' padded-secret ', API_URL: 'http://api.example.test ' });

    expect(config.jwtSecret).toBe(' padded-secret ');
    expect(config.google.callbackUrl).toBe('http://api.example.test /auth/google/callback');
  });

  it('should return redirect URLs as given, without trimming them', () => {
    const config = loadAppConfig({ ...validEnv(), WEB_REDIRECT_URL: ' http://web.example.test ', MOBILE_REDIRECT_URL: 'pawprints-app ' });

    expect(config.loginRedirectUrls).toEqual({ web: ' http://web.example.test ', mobile: 'pawprints-app ' });
  });
});

describe('isPlatform', () => {
  it.each(['web', 'mobile'])('should accept %s', (value) => {
    expect(isPlatform(value)).toBe(true);
  });

  it.each([
    ['MOBILE', 'MOBILE'],
    ['a trailing space', 'mobile '],
    ['an empty string', ''],
    ['an array', ['web']],
    ['undefined', undefined],
  ])('should reject %s', (_label, value) => {
    expect(isPlatform(value)).toBe(false);
  });
});

describe('readJwtSecret', () => {
  it('should return the secret as given', () => {
    expect(readJwtSecret({ JWT_SECRET: ' jwt-secret-value ' })).toBe(' jwt-secret-value ');
  });

  it.each([
    ['unset', undefined],
    ['empty', ''],
    ['whitespace-only', '   '],
  ])('should throw a ConfigValidationError naming JWT_SECRET when %s', (_label, value) => {
    expect(() => readJwtSecret({ JWT_SECRET: value })).toThrow(new ConfigValidationError(['missing required environment variables: JWT_SECRET']));
  });
});
