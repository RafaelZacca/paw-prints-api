import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { GoogleStrategy } from './../src/auth/strategies/google.strategy';
import { APP_CONFIG, loadAppConfig } from './../src/shared/config/app-config';
import { SignInStateService, SIGN_IN_STATE_AUDIENCE } from './../src/auth/sign-in-state.service';

/**
 * Google sign-in from start to callback, per platform.
 *
 * Exchanging a code needs real Google credentials, so the two calls the Google strategy makes on the callback
 * (code for access token, access token for profile) are stubbed on the strategy instance. Everything else is real:
 * the guards, the signed state, AuthService and the JWT it issues. The database is a small in-memory user model.
 * No network call is made.
 */

type OAuthCallback = (err: unknown, accessToken?: string, refreshToken?: string, params?: object) => void;
type StubbedGoogleStrategy = {
  _oauth2: { getOAuthAccessToken(code: string, params: object, callback: OAuthCallback): void };
  userProfile(accessToken: string, done: (err?: unknown, profile?: unknown) => void): void;
};

const JWT_SECRET = process.env.JWT_SECRET as string;
const WEB_CALLBACK = 'http://web.e2e.test/auth/callback?token=';
const MOBILE_CALLBACK = 'pawprints-e2e://callback?token=';
const INVALID_STATE_BODY = { message: 'state must be one of: web, mobile', error: 'Bad Request', statusCode: 400 };
const FORGED_STATE_BODY = { message: 'Invalid or expired sign-in state', error: 'Bad Request', statusCode: 400 };
const MOBILE_NOT_CONFIGURED_BODY = { message: 'Sign-in for mobile is not configured', error: 'Bad Request', statusCode: 400 };
const GOOGLE_FAILED_BODY = { message: 'Google sign-in failed', error: 'Unauthorized', statusCode: 401 };

const googleProfile = {
  id: 'google-sub-1',
  name: { givenName: 'Ada', familyName: 'Lovelace' },
  emails: [{ value: 'ada@e2e.test' }],
  photos: [{ value: 'http://photos.e2e.test/ada.png' }],
};

describe('Google sign-in (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: { user: { findUnique: jest.Mock; create: jest.Mock } };
  let exchange: jest.SpyInstance;

  async function createApp(envOverrides: NodeJS.ProcessEnv = {}) {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 7, ...data })),
      },
    };
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(APP_CONFIG)
      .useValue(loadAppConfig({ ...process.env, ...envOverrides }))
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    // Bound to 127.0.0.1: supertest would otherwise listen on every interface.
    await app.listen(0, '127.0.0.1');

    const strategy: StubbedGoogleStrategy = app.get(GoogleStrategy);
    exchange = jest.spyOn(strategy._oauth2, 'getOAuthAccessToken').mockImplementation((_code, _params, callback) => {
      callback(null, 'google-access-token', 'google-refresh-token', {});
    });
    jest.spyOn(strategy, 'userProfile').mockImplementation((_accessToken, done) => done(null, googleProfile));
  }

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  /** Starts a sign-in and returns the state the API sent to Google. */
  async function startSignIn(query: string): Promise<string> {
    const response = await http()
      .get(`/auth/google${query}`)
      .expect(302)
      .expect('Location', /^https:\/\/accounts\.google\.com\//);
    const state = new URL(response.headers.location).searchParams.get('state');
    expect(state).toEqual(expect.any(String));
    return state as string;
  }

  const finishSignIn = (state: string) => http().get('/auth/google/callback').query({ code: 'google-code', state });

  /** The JWT the callback redirect carries, checked against JWT_SECRET. */
  function issuedToken(location: string, prefix: string) {
    expect(location.startsWith(prefix)).toBe(true);
    return new JwtService({ secret: JWT_SECRET }).verify<{ userId: number; email: string }>(location.slice(prefix.length));
  }

  describe('GET /auth/google', () => {
    beforeEach(() => createApp());

    it.each(['mobile', 'web'])('should send Google a signed state for %s', async (platform) => {
      const state = await startSignIn(`?state=${platform}`);

      expect(state).not.toBe(platform);
      expect(new JwtService({ secret: JWT_SECRET }).verify(state, { audience: SIGN_IN_STATE_AUDIENCE })).toMatchObject({ platform });
    });

    it('should use the default platform (PLATFORM=web) when no state is given', async () => {
      const state = await startSignIn('');

      expect(new JwtService().decode(state)).toMatchObject({ platform: 'web', aud: SIGN_IN_STATE_AUDIENCE });
    });

    it.each([
      ['a URL', '?state=https://evil.example'],
      ['a scheme-relative URL', '?state=//evil.example'],
      ['upper case', '?state=MOBILE'],
      ['a trailing space', '?state=mobile%20'],
      ['a list', '?state=web,mobile'],
      ['a repeated parameter', '?state=web&state=mobile'],
      ['an empty value', '?state='],
      ['a bare parameter', '?state'],
    ])('should answer 400 to %s and not redirect', async (_label, query) => {
      const response = await http().get(`/auth/google${query}`).expect(400);

      expect(response.body).toEqual(INVALID_STATE_BODY);
      expect(response.headers.location).toBeUndefined();
    });
  });

  describe('GET /auth/google/callback', () => {
    it('should return a mobile sign-in to the app while the default platform is web', async () => {
      await createApp();
      const state = await startSignIn('?state=mobile');

      const response = await finishSignIn(state).expect(302);

      expect(issuedToken(response.headers.location, MOBILE_CALLBACK)).toMatchObject({ userId: 7, email: 'ada@e2e.test' });
      expect(exchange).toHaveBeenCalledTimes(1);
    });

    it('should return a web sign-in to the web app while the default platform is mobile', async () => {
      await createApp({ PLATFORM: 'mobile' });
      const state = await startSignIn('?state=web');

      const response = await finishSignIn(state).expect(302);

      expect(issuedToken(response.headers.location, WEB_CALLBACK)).toMatchObject({ userId: 7, email: 'ada@e2e.test' });
    });

    it('should serve both clients from one running app', async () => {
      await createApp();
      const mobileState = await startSignIn('?state=mobile');
      const webState = await startSignIn('?state=web');

      const mobile = await finishSignIn(mobileState).expect(302);
      const web = await finishSignIn(webState).expect(302);

      expect(issuedToken(mobile.headers.location, MOBILE_CALLBACK).userId).toBe(7);
      expect(issuedToken(web.headers.location, WEB_CALLBACK).userId).toBe(7);
    });

    it('should return a sign-in without state to the default platform', async () => {
      await createApp();
      const state = await startSignIn('');

      const response = await finishSignIn(state).expect(302);

      expect(issuedToken(response.headers.location, WEB_CALLBACK).userId).toBe(7);
    });

    describe('with a missing or forged state', () => {
      beforeEach(() => createApp());

      const otherSecret = new JwtService({ secret: 'not-the-e2e-secret' });
      const sameSecret = new JwtService({ secret: JWT_SECRET });

      it.each([
        ['no state', () => undefined],
        ['a plain platform name', () => 'web'],
        ['a URL', () => 'https://evil.example'],
        ['a state signed with another secret', () => otherSecret.sign({ platform: 'web' }, { audience: SIGN_IN_STATE_AUDIENCE })],
        ['an expired state', () => sameSecret.sign({ platform: 'web', exp: Math.floor(Date.now() / 1000) - 60 }, { audience: SIGN_IN_STATE_AUDIENCE })],
        ['an access token', () => app.get(JwtService).sign({ userId: 1, email: 'a@e2e.test' })],
        // Signed by the app like an access token (no audience), but with a valid platform: only the audience check refuses it.
        ['an access-token-shaped token with a platform', () => app.get(JwtService).sign({ platform: 'web' })],
      ])('should answer 400 to %s, before Google is contacted and without a token', async (_label, stateFor) => {
        const state = stateFor();
        const query = state === undefined ? { code: 'google-code' } : { code: 'google-code', state };

        // The stubbed code exchange would succeed: the state alone is what is refused.
        const response = await http().get('/auth/google/callback').query(query).expect(400);

        expect(response.body).toEqual(FORGED_STATE_BODY);
        expect(response.headers.location).toBeUndefined();
        expect(response.text).not.toContain('token');
        expect(exchange).not.toHaveBeenCalled();
        expect(prisma.user.create).not.toHaveBeenCalled();
      });
    });
  });

  describe('when Google rejects the sign-in', () => {
    let warn: jest.SpyInstance;

    beforeEach(async () => {
      await createApp();
      warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });

    it.each([
      // What the oauth client reports when Google's token endpoint refuses the code: passport turns it into a TokenError.
      ['refuses the code', { statusCode: 400, data: '{"error":"invalid_grant","error_description":"Bad Request"}' }, 'TokenError'],
      // A failure without a usable answer from Google: passport turns it into an InternalOAuthError.
      ['cannot be reached', new Error('socket hang up'), 'InternalOAuthError'],
      ['answers with a server error', { statusCode: 503, data: '<html>unavailable</html>' }, 'InternalOAuthError'],
    ])('should answer 401 when Google %s, without details and without a token', async (_label, failure, errorName) => {
      exchange.mockImplementation((_code, _params, callback: OAuthCallback) => callback(failure));
      const state = await startSignIn('?state=mobile');

      const response = await finishSignIn(state).expect(401);

      expect(response.body).toEqual(GOOGLE_FAILED_BODY);
      expect(response.headers.location).toBeUndefined();
      expect(exchange).toHaveBeenCalledTimes(1);
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      const logged = String(warn.mock.calls[0][0]);
      expect(logged).toContain(errorName);
      expect(logged).not.toContain('google-code');
      expect(logged).not.toContain(state);
    });

    it('should answer 401 when Google returns an error instead of a code', async () => {
      const state = await startSignIn('?state=web');

      const response = await http().get('/auth/google/callback').query({ error: 'server_error', error_description: 'Something failed', state }).expect(401);

      expect(response.body).toEqual(GOOGLE_FAILED_BODY);
      expect(exchange).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).not.toContain('Something failed');
    });

    it('should keep answering 401 when the user denies access', async () => {
      const state = await startSignIn('?state=web');

      const response = await http().get('/auth/google/callback').query({ error: 'access_denied', state }).expect(401);

      expect(response.body).toEqual({ message: 'Unauthorized', statusCode: 401 });
      expect(exchange).not.toHaveBeenCalled();
    });
  });

  describe('with only the web redirect URL configured', () => {
    beforeEach(() => createApp({ MOBILE_REDIRECT_URL: '' }));

    it('should answer 400 to a mobile sign-in before redirecting to Google', async () => {
      const response = await http().get('/auth/google?state=mobile').expect(400);

      expect(response.body).toEqual(MOBILE_NOT_CONFIGURED_BODY);
      expect(response.headers.location).toBeUndefined();
    });

    it('should still start a web sign-in', async () => {
      await startSignIn('?state=web');
    });

    it('should answer 400 to a valid mobile state at the callback, before Google is contacted', async () => {
      const mobileState = new SignInStateService(new JwtService({ secret: JWT_SECRET })).create({ platform: 'mobile' });

      const response = await finishSignIn(mobileState).expect(400);

      expect(response.body).toEqual(MOBILE_NOT_CONFIGURED_BODY);
      expect(response.headers.location).toBeUndefined();
      expect(exchange).not.toHaveBeenCalled();
    });
  });

  describe('sign-in state and access token are not interchangeable', () => {
    beforeEach(() => createApp());

    it('should refuse a sign-in state as a Bearer token', async () => {
      const state = await startSignIn('?state=web');

      await http().get('/users/me').set('Authorization', `Bearer ${state}`).expect(401);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
  });
});
