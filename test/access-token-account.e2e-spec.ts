import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../src/generated/prisma/client';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/shared/prisma/prisma.service';

/**
 * A signed, unexpired access token is only accepted while its account still exists with the same email.
 *
 * The whole app is wired as in production, so the real AuthModule provides JwtStrategy. Only PrismaService is
 * replaced, by a small in-memory model of users and pets. No database or network is used.
 */

const UNAUTHORIZED_BODY = { message: 'Unauthorized', statusCode: 401 };
const INTERNAL_ERROR_BODY = { statusCode: 500, message: 'Internal server error' };

type UserRow = { id: number; email: string; sub: string; name: string; image: string | null; createdAt: Date };
type PetRow = { id: number; userId: number; name: string; birthDate: Date };
type UserQuery = { where: { id: number }; select: Record<string, boolean | { select: { pets: true } }> };

function createFakePrisma() {
  const users: UserRow[] = [
    { id: 1, email: 'ana@e2e.test', sub: 'google-ana', name: 'Ana', image: null, createdAt: new Date('2026-01-01T00:00:00Z') },
    { id: 2, email: 'bob@e2e.test', sub: 'google-bob', name: 'Bob', image: null, createdAt: new Date('2026-01-02T00:00:00Z') },
  ];
  const pets: PetRow[] = [
    { id: 1, userId: 1, name: 'Luna', birthDate: new Date('2020-01-15T00:00:00.000Z') },
    { id: 2, userId: 2, name: 'Rex', birthDate: new Date('2021-04-10T00:00:00.000Z') },
  ];
  const user = {
    // Shared by JwtStrategy and UsersService.findOne, both with a select, like the real client.
    findUnique: jest.fn(({ where, select }: UserQuery) => {
      const row = users.find((u) => u.id === where.id);
      if (!row) return Promise.resolve(null);
      return Promise.resolve(
        Object.fromEntries(
          Object.keys(select).map((key) =>
            key === '_count' ? [key, { pets: pets.filter((p) => p.userId === row.id).length }] : [key, row[key as keyof UserRow]],
          ),
        ),
      );
    }),
  };
  const pet = {
    findMany: jest.fn(({ where }: { where: { userId: number } }) => Promise.resolve(pets.filter((p) => p.userId === where.userId))),
    findFirst: jest.fn(({ where }: { where: { id: number; userId: number } }) =>
      Promise.resolve(pets.find((p) => p.id === where.id && p.userId === where.userId) ?? null),
    ),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...data, id: 3 })),
  };
  const petImage = {
    findMany: jest.fn().mockResolvedValue([]),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...data, id: 1 })),
  };
  const medicalRecord = {
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...data, id: 1 })),
  };
  return { user, pet, petImage, medicalRecord };
}

describe('Access token account check (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: ReturnType<typeof createFakePrisma>;

  async function createApp() {
    prisma = createFakePrisma();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    // Bound to 127.0.0.1: supertest would otherwise listen on every interface.
    await app.listen(0, '127.0.0.1');
  }

  beforeEach(() => createApp());

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  /** Signed like a sign-in: the app's own secret and 30-day lifetime. */
  const tokenFor = (userId: number, email: string) => app.get(JwtService).sign({ userId, email });

  const newPet = { name: 'Milo', description: 'new', type: 'dog', breed: 'Mix', birthDate: '2023-01-01', gender: 'male', location: 'Salta' };
  const newImage = { petId: 2, imageBase64: 'aW1n' };
  const newRecord = { petId: 2, title: 'Rabies', type: 'VACCINE', description: 'yearly shot', date: '2026-12-01' };

  /** No handler behind the guard may have reached the data layer. */
  function expectNoDataAccess() {
    expect(prisma.pet.findMany).not.toHaveBeenCalled();
    expect(prisma.pet.findFirst).not.toHaveBeenCalled();
    expect(prisma.pet.create).not.toHaveBeenCalled();
    expect(prisma.petImage.findMany).not.toHaveBeenCalled();
    expect(prisma.petImage.create).not.toHaveBeenCalled();
    expect(prisma.medicalRecord.create).not.toHaveBeenCalled();
  }

  describe('a token whose account was deleted', () => {
    const deletedToken = () => tokenFor(9, 'zoe@e2e.test');

    it('should answer 401 on GET /users/me (AC1)', async () => {
      const response = await http().get('/users/me').set('Authorization', `Bearer ${deletedToken()}`).expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.user.findUnique.mock.calls[0][0].where).toEqual({ id: 9 });
    });

    it('should still look up the largest id the column can hold', async () => {
      const response = await http()
        .get('/users/me')
        .set('Authorization', `Bearer ${tokenFor(2147483647, 'max@e2e.test')}`)
        .expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.user.findUnique.mock.calls[0][0].where).toEqual({ id: 2147483647 });
    });

    it.each([
      ['GET /pets', () => http().get('/pets')],
      ['GET /pets/1', () => http().get('/pets/1')],
      ['POST /pets', () => http().post('/pets').send(newPet)],
      ["POST /pet-images on another user's pet", () => http().post('/pet-images').send(newImage)],
      ["POST /medical-records on another user's pet", () => http().post('/medical-records').send(newRecord)],
    ])('should answer 401 on %s and write nothing (AC2)', async (_label, send) => {
      const response = await send().set('Authorization', `Bearer ${deletedToken()}`).expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expectNoDataAccess();
    });
  });

  describe('a token whose id now belongs to another account (AC3)', () => {
    const reusedToken = () => tokenFor(1, 'old@e2e.test');

    it.each(['/users/me', '/pets'])("should answer 401 on GET %s without the new owner's data", async (path) => {
      const response = await http().get(path).set('Authorization', `Bearer ${reusedToken()}`).expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expect(response.text).not.toContain('ana@e2e.test');
      expect(response.text).not.toContain('Luna');
      expectNoDataAccess();
    });
  });

  describe('a token for an existing account (AC4)', () => {
    const anaToken = () => tokenFor(1, 'ana@e2e.test');

    it('should return the profile on GET /users/me', async () => {
      const response = await http().get('/users/me').set('Authorization', `Bearer ${anaToken()}`).expect(200);

      expect(Object.keys(response.body as object).sort()).toEqual(['createdAt', 'email', 'id', 'image', 'name', 'petQuantity']);
      expect(response.body).toEqual({ id: 1, name: 'Ana', email: 'ana@e2e.test', image: null, createdAt: '2026-01-01T00:00:00.000Z', petQuantity: 1 });
      expect(response.text).not.toContain('google-ana');
      expect(response.text).not.toContain('Luna');
    });

    it("should return only the caller's pets on GET /pets", async () => {
      const response = await http().get('/pets').set('Authorization', `Bearer ${anaToken()}`).expect(200);

      expect(response.body).toEqual([{ id: 1, userId: 1, name: 'Luna', birthDate: '2020-01-15' }]);
    });

    it('should create a pet for the caller on POST /pets', async () => {
      const response = await http().post('/pets').set('Authorization', `Bearer ${anaToken()}`).send(newPet).expect(201);

      expect(response.body).toMatchObject({ id: 3, name: 'Milo', userId: 1 });
    });
  });

  describe('a token that was already refused (AC5)', () => {
    const jwt = () => app.get(JwtService);
    const otherSecret = new JwtService({ secret: 'not-the-e2e-secret' });
    // Same secret, no default lifetime, so the payload can carry an exp in the past.
    const sameSecret = new JwtService({ secret: process.env.JWT_SECRET });

    /** The state the API sends to Google: signed with the same secret, but never an access token. */
    async function signInState() {
      const response = await http().get('/auth/google?state=web').expect(302);
      return new URL(response.headers.location).searchParams.get('state') as string;
    }

    it.each([
      ['no Authorization header', () => undefined],
      ['a token signed with another secret', () => otherSecret.sign({ userId: 1, email: 'ana@e2e.test' })],
      ['an expired token', () => sameSecret.sign({ userId: 1, email: 'ana@e2e.test', exp: Math.floor(Date.now() / 1000) - 60 })],
      ['a token without userId', () => jwt().sign({ email: 'ana@e2e.test' })],
      ['a token with userId 0', () => jwt().sign({ userId: 0, email: 'ana@e2e.test' })],
      ['a token with a string userId', () => jwt().sign({ userId: '1', email: 'ana@e2e.test' })],
      ['a token with a userId just above the id column range', () => jwt().sign({ userId: 2147483648, email: 'ana@e2e.test' })],
      ['a token with a userId far above the id column range', () => jwt().sign({ userId: 3000000000, email: 'ana@e2e.test' })],
      ['a token without email', () => jwt().sign({ userId: 1 })],
      ['a sign-in state', signInState],
    ])('should answer 401 to %s without looking the account up', async (_label, tokenOf) => {
      const token = await tokenOf();
      const call = http().get('/users/me');

      const response = await (token === undefined ? call : call.set('Authorization', `Bearer ${token}`)).expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('when the account lookup fails (AC6)', () => {
    let logError: jest.SpyInstance;

    beforeEach(() => {
      logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    it.each([
      [
        'the database cannot be reached',
        () => new Prisma.PrismaClientKnownRequestError("Can't reach database server", { code: 'P1001', clientVersion: 'test' }),
      ],
      ['the client cannot start', () => new Prisma.PrismaClientInitializationError("Can't reach database server", 'test')],
    ])('should answer 500, not 401, when %s', async (_label, failure) => {
      prisma.user.findUnique.mockRejectedValueOnce(failure());

      const response = await http()
        .get('/users/me')
        .set('Authorization', `Bearer ${tokenFor(1, 'ana@e2e.test')}`)
        .expect(500);

      expect(response.body).toEqual(INTERNAL_ERROR_BODY);
      expect(response.text).not.toContain('reach database');
      expect(logError).toHaveBeenCalled();
    });
  });
});
