import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { GoogleStrategy } from './../src/auth/strategies/google.strategy';

/**
 * The account a Google sign-in creates or refreshes, whatever the Google profile contains.
 *
 * As in auth.e2e-spec.ts, only the two Google calls of the callback are stubbed on the strategy instance. Each test
 * hands it a profile shaped the way passport-google-oauth20 builds one from Google's userinfo: no `name` when both
 * name parts are missing, no `photos` without a picture, no `emails` without an email. The guards, AuthService, the
 * issued JWT and GET /users/me all run for real, on a small in-memory model of users and pets.
 */

type OAuthCallback = (err: unknown, accessToken?: string, refreshToken?: string, params?: object) => void;
type StubbedGoogleStrategy = {
  _oauth2: { getOAuthAccessToken(code: string, params: object, callback: OAuthCallback): void };
  userProfile(accessToken: string, done: (err?: unknown, profile?: unknown) => void): void;
};
type GoogleProfile = {
  id: string;
  displayName?: string;
  name?: { givenName?: string; familyName?: string };
  emails?: { value: string; verified?: boolean }[];
  photos?: { value: string }[];
};
type UserRow = { id: number; email: string; sub: string; name: string; image: string | null; createdAt: Date };
type UserData = Omit<UserRow, 'id' | 'createdAt'>;
type UserQuery = { where: { id: number }; select: Record<string, boolean | { select: { pets: true } }> };
type UpsertQuery = { where: { sub: string }; create: UserData; update: Partial<UserData> };

const JWT_SECRET = process.env.JWT_SECRET as string;
const WEB_CALLBACK = 'http://web.e2e.test/auth/callback?token=';
const MOBILE_CALLBACK = 'pawprints-e2e://callback?token=';
const GOOGLE_FAILED_BODY = { message: 'Google sign-in failed', error: 'Unauthorized', statusCode: 401 };
const NONCE = 'QAnonceQAnonceQAnonce01';

const OLD_PHOTO = 'https://photos.e2e.test/ana-old.png';
const NEW_PHOTO = 'https://photos.e2e.test/ana-new.png';
const ANA_SUB = 'google-ana-sub';
const ANA_CREATED_AT = new Date('2026-03-14T10:00:00Z');

/** A profile as passport-google-oauth20 parses it. */
function googleProfile(sub: string, userinfo: { given_name?: string; family_name?: string; name?: string; email?: string; picture?: string }): GoogleProfile {
  const profile: GoogleProfile = { id: sub, displayName: userinfo.name };
  if (userinfo.given_name || userinfo.family_name) profile.name = { givenName: userinfo.given_name, familyName: userinfo.family_name };
  if (userinfo.email) profile.emails = [{ value: userinfo.email, verified: true }];
  if (userinfo.picture) profile.photos = [{ value: userinfo.picture }];
  return profile;
}

function createFakePrisma() {
  // An existing account, stored before names were built correctly, with two pets.
  const users: UserRow[] = [{ id: 1, email: 'ana@e2e.test', sub: ANA_SUB, name: 'Ana undefined', image: OLD_PHOTO, createdAt: ANA_CREATED_AT }];
  const petCounts = new Map<number, number>([[1, 2]]);
  let nextId = 2;

  const user = {
    // Behaves like Prisma's upsert on the unique `sub`.
    upsert: jest.fn(({ where, create, update }: UpsertQuery) => {
      const existing = users.find((u) => u.sub === where.sub);
      if (existing) {
        Object.assign(existing, update);
        return Promise.resolve({ ...existing });
      }
      const row: UserRow = { id: nextId++, createdAt: new Date(), ...create };
      users.push(row);
      return Promise.resolve({ ...row });
    }),
    // Shared by JwtStrategy and UsersService.findOne, both with a select, like the real client.
    findUnique: jest.fn(({ where, select }: UserQuery) => {
      const row = users.find((u) => u.id === where.id);
      if (!row) return Promise.resolve(null);
      return Promise.resolve(
        Object.fromEntries(
          Object.keys(select).map((key) => (key === '_count' ? [key, { pets: petCounts.get(row.id) ?? 0 }] : [key, row[key as keyof UserRow]])),
        ),
      );
    }),
  };
  return { user, users };
}

describe('Google profile on sign-in (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: ReturnType<typeof createFakePrisma>;
  let profile: GoogleProfile;

  beforeEach(async () => {
    prisma = createFakePrisma();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    // Bound to 127.0.0.1: supertest would otherwise listen on every interface.
    await app.listen(0, '127.0.0.1');

    const strategy: StubbedGoogleStrategy = app.get(GoogleStrategy);
    jest.spyOn(strategy._oauth2, 'getOAuthAccessToken').mockImplementation((_code, _params, callback) => {
      callback(null, 'google-access-token', 'google-refresh-token', {});
    });
    jest.spyOn(strategy, 'userProfile').mockImplementation((_accessToken, done) => done(null, profile));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  /** Runs GET /auth/google and its callback with the given Google profile, and checks the callback's status. */
  async function callback(googleUser: GoogleProfile, status: number, query = '?state=web') {
    profile = googleUser;
    const start = await http().get(`/auth/google${query}`).expect(302);
    const state = new URL(start.headers.location).searchParams.get('state') as string;
    return http().get('/auth/google/callback').query({ code: 'google-code', state }).expect(status);
  }

  /** A full sign-in: the 302 to the client, and the token it carries. */
  async function signIn(googleUser: GoogleProfile, query = '?state=web', prefix = WEB_CALLBACK) {
    const response = await callback(googleUser, 302, query);
    const location: string = response.headers.location;
    expect(location.startsWith(prefix)).toBe(true);
    const token = new URL(location).searchParams.get('token') as string;
    return { location, token, payload: new JwtService({ secret: JWT_SECRET }).verify<{ userId: number; email: string }>(token) };
  }

  const me = async (token: string) => (await http().get('/users/me').set('Authorization', `Bearer ${token}`).expect(200)).body as Record<string, unknown>;
  const rowFor = (sub: string) => prisma.users.find((u) => u.sub === sub);

  it('should store only the given name when there is no family name (AC1)', async () => {
    const { token } = await signIn(googleProfile('sub-ac1', { given_name: 'Ana', email: 'ana.ac1@e2e.test', picture: NEW_PHOTO }));

    expect(await me(token)).toMatchObject({ name: 'Ana', email: 'ana.ac1@e2e.test', image: NEW_PHOTO });
    expect(rowFor('sub-ac1')).toMatchObject({ name: 'Ana', image: NEW_PHOTO });
  });

  it.each([
    ['only a family name', { family_name: 'Souza' }, 'Souza'],
    ['names with extra spaces', { given_name: '  Ana ', family_name: ' Souza ' }, 'Ana Souza'],
    ['no name parts but a display name', { name: 'Ana Souza' }, 'Ana Souza'],
    ['no name parts and no display name', {}, 'ana.souza'],
  ])('should build the name from %s (AC2)', async (_label, names, expected) => {
    const { token } = await signIn(googleProfile('sub-ac2', { ...names, email: 'ana.souza@example.com', picture: NEW_PHOTO }));

    const body = await me(token);
    expect(body.name).toBe(expected);
    expect(body.name).not.toContain('undefined');
    expect(rowFor('sub-ac2')?.name).toBe(expected);
  });

  it('should sign in a new user without a Google picture and return image as null (AC3)', async () => {
    const { token } = await signIn(googleProfile('sub-ac3', { given_name: 'Rui', family_name: 'Costa', email: 'rui@e2e.test' }));

    const response = await http().get('/users/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(response.body).toMatchObject({ name: 'Rui Costa', image: null });
    expect(response.text).toContain('"image":null');
    expect(rowFor('sub-ac3')?.image).toBeNull();
  });

  it('should clear the picture of a returning user whose Google account has none (AC3)', async () => {
    const { token, payload } = await signIn(googleProfile(ANA_SUB, { given_name: 'Ana', family_name: 'Souza', email: 'ana@e2e.test' }));

    expect(payload.userId).toBe(1);
    expect(await me(token)).toMatchObject({ id: 1, image: null });
    expect(rowFor(ANA_SUB)?.image).toBeNull();
  });

  it('should refresh the name and picture of a returning user and keep everything else (AC4)', async () => {
    const before = { ...rowFor(ANA_SUB) };
    const userCount = prisma.users.length;

    const { token, payload } = await signIn(googleProfile(ANA_SUB, { given_name: 'Ana', family_name: 'Souza', email: 'ana@e2e.test', picture: NEW_PHOTO }));

    expect(before).toMatchObject({ name: 'Ana undefined', image: OLD_PHOTO });
    expect(payload).toMatchObject({ userId: 1, email: 'ana@e2e.test' });
    expect(await me(token)).toEqual({
      id: 1,
      name: 'Ana Souza',
      email: 'ana@e2e.test',
      image: NEW_PHOTO,
      createdAt: ANA_CREATED_AT.toISOString(),
      petQuantity: 2,
    });
    expect(prisma.users).toHaveLength(userCount);

    // Signing in again after the Google photo was removed.
    const again = await signIn(googleProfile(ANA_SUB, { given_name: 'Ana', family_name: 'Souza', email: 'ana@e2e.test' }));

    expect(again.payload.userId).toBe(1);
    expect(await me(again.token)).toMatchObject({ id: 1, name: 'Ana Souza', image: null, petQuantity: 2 });
    expect(prisma.users).toHaveLength(userCount);
  });

  it('should answer 401 to a profile without an email, without a token or any account change (AC5)', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const before = JSON.stringify(prisma.users);

    const response = await callback(googleProfile('sub-ac5', { given_name: 'Ana', family_name: 'Souza', picture: NEW_PHOTO }), 401);

    expect(response.body).toEqual(GOOGLE_FAILED_BODY);
    expect(response.headers.location).toBeUndefined();
    expect(response.text).not.toContain('token');
    expect(prisma.user.upsert).not.toHaveBeenCalled();
    expect(JSON.stringify(prisma.users)).toBe(before);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('GoogleProfileError');
  });

  it.each([
    ['mobile', MOBILE_CALLBACK],
    ['web', WEB_CALLBACK],
  ])('should keep a full profile unchanged on %s, with the nonce (AC6)', async (platform, prefix) => {
    const { location, token } = await signIn(
      googleProfile('sub-ada', { given_name: 'Ada', family_name: 'Lovelace', name: 'Ada Lovelace', email: 'ada@e2e.test', picture: NEW_PHOTO }),
      `?state=${platform}&nonce=${NONCE}`,
      prefix,
    );

    expect(location.endsWith(`&nonce=${NONCE}`)).toBe(true);
    expect(await me(token)).toMatchObject({ name: 'Ada Lovelace', email: 'ada@e2e.test', image: NEW_PHOTO, petQuantity: 0 });
  });
});
