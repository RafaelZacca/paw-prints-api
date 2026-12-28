import { Test } from '@nestjs/testing';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../src/generated/prisma/client';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/shared/prisma/prisma.service';

/**
 * GET /users/me returns only the caller's profile: id, name, email, image, createdAt and the number of pets.
 * The Google account id (`sub`) and the pet rows stay on the server.
 *
 * The whole app is wired as in production. Only PrismaService is replaced, by a small in-memory model of users and
 * pets. No database or network is used.
 */

const PROFILE_KEYS = ['createdAt', 'email', 'id', 'image', 'name', 'petQuantity'];
const UNAUTHORIZED_BODY = { message: 'Unauthorized', statusCode: 401 };
const INTERNAL_ERROR_BODY = { statusCode: 500, message: 'Internal server error' };

type UserRow = { id: number; email: string; sub: string; name: string; image: string | null; createdAt: Date };
type PetRow = {
  id: number;
  userId: number;
  name: string;
  type: string;
  breed: string;
  birthDate: Date;
  gender: string;
  location: string;
  description: string;
};
type UserQuery = { where: { id: number }; select: Record<string, boolean | { select: { pets: true } }> };

const ANA_SUB = 'google-ana-sub-7731';
const ANA_PETS = [
  { name: 'Zanahoria-E2E', description: 'Afraid of thunderstorms DESC-ANA-1' },
  { name: 'Pimienta-E2E', description: 'Sleeps in the library DESC-ANA-2' },
];

function createFakePrisma() {
  const users: UserRow[] = [
    { id: 1, email: 'ana@e2e.test', sub: ANA_SUB, name: 'Ana', image: 'https://img.e2e.test/ana.png', createdAt: new Date('2026-03-14T10:00:00Z') },
    {
      id: 2,
      email: 'bruno@e2e.test',
      sub: 'google-bruno-sub',
      name: 'Bruno',
      image: 'https://img.e2e.test/bruno.png',
      createdAt: new Date('2026-04-01T10:00:00Z'),
    },
    { id: 3, email: 'carla@e2e.test', sub: 'google-carla-sub', name: 'Carla', image: null, createdAt: new Date('2026-05-01T10:00:00Z') },
  ];
  const petFields = { type: 'DOG', breed: 'Mix', birthDate: new Date('2020-01-15T00:00:00.000Z'), gender: 'FEMALE', location: 'Salta' };
  const pets: PetRow[] = [
    { id: 1, userId: 1, ...petFields, ...ANA_PETS[0] },
    { id: 2, userId: 1, ...petFields, ...ANA_PETS[1] },
    { id: 3, userId: 2, ...petFields, name: 'Rex-E2E', description: 'DESC-BRUNO-1' },
  ];
  const withRelations = (row: PetRow) => ({ ...row, images: [], medicalRecords: [] });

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
    findMany: jest.fn(({ where }: { where: { userId: number } }) => Promise.resolve(pets.filter((p) => p.userId === where.userId).map(withRelations))),
    findFirst: jest.fn(({ where }: { where: { id: number; userId: number } }) => {
      const row = pets.find((p) => p.id === where.id && p.userId === where.userId);
      return Promise.resolve(row ? withRelations(row) : null);
    }),
    create: jest.fn(({ data }: { data: Omit<PetRow, 'id'> }) => {
      const row = { ...data, id: pets.length + 1 };
      pets.push(row);
      return Promise.resolve(row);
    }),
  };
  /** Removes an account, as a deletion between two requests (or between two queries of one request) would. */
  const deleteUser = (id: number) => {
    users.splice(
      users.findIndex((u) => u.id === id),
      1,
    );
  };
  return { user, pet, deleteUser };
}

describe('User profile (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: ReturnType<typeof createFakePrisma>;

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
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  /** Signed like a sign-in: the app's own secret and 30-day lifetime. */
  const tokenFor = (userId: number, email: string) => app.get(JwtService).sign({ userId, email });
  const anaToken = () => tokenFor(1, 'ana@e2e.test');
  const getProfile = (token: string) => http().get('/users/me').set('Authorization', `Bearer ${token}`);

  const newPet = { name: 'Nube-E2E', description: 'DESC-CARLA-1', type: 'cat', breed: 'Mix', birthDate: '2022-02-02', gender: 'female', location: 'Salta' };

  describe('GET /users/me', () => {
    it('should return exactly the six profile fields (AC1)', async () => {
      const response = await getProfile(anaToken()).expect(200);

      expect(Object.keys(response.body as object).sort()).toEqual(PROFILE_KEYS);
      expect(response.body).toEqual({
        id: 1,
        name: 'Ana',
        email: 'ana@e2e.test',
        image: 'https://img.e2e.test/ana.png',
        createdAt: '2026-03-14T10:00:00.000Z',
        petQuantity: 2,
      });
    });

    it('should not send the Google account id in the body or the headers (AC2)', async () => {
      const response = await getProfile(anaToken()).expect(200);

      expect(response.body).not.toHaveProperty('sub');
      expect(response.body).not.toHaveProperty('googleId');
      expect(response.text).not.toContain(ANA_SUB);
      expect(JSON.stringify(response.headers)).not.toContain(ANA_SUB);
    });

    it('should not send the pet rows (AC3)', async () => {
      const response = await getProfile(anaToken()).expect(200);

      expect(response.body).not.toHaveProperty('pets');
      for (const { name, description } of ANA_PETS) {
        expect(response.text).not.toContain(name);
        expect(response.text).not.toContain(description);
      }
    });

    it("should count only the caller's own pets (AC4)", async () => {
      const response = await getProfile(tokenFor(2, 'bruno@e2e.test')).expect(200);

      expect(response.body).toMatchObject({ id: 2, petQuantity: 1 });
    });

    it('should send image as null, with the key present, and a count of 0 for a user without picture or pets (AC4)', async () => {
      const response = await getProfile(tokenFor(3, 'carla@e2e.test')).expect(200);

      expect(Object.keys(response.body as object).sort()).toEqual(PROFILE_KEYS);
      expect(response.body).toMatchObject({ id: 3, image: null, petQuantity: 0 });
      expect(response.text).toContain('"image":null');
    });

    it('should count a pet created with POST /pets (AC4)', async () => {
      const carlaToken = tokenFor(3, 'carla@e2e.test');

      await http().post('/pets').set('Authorization', `Bearer ${carlaToken}`).send(newPet).expect(201);
      const response = await getProfile(carlaToken).expect(200);

      expect(response.body).toMatchObject({ id: 3, petQuantity: 1 });
    });

    it('should answer 401 when the account is deleted between the token check and the profile query (AC5)', async () => {
      const lookup = prisma.user.findUnique.getMockImplementation() as (query: UserQuery) => Promise<unknown>;
      // The token check still finds the account; it is gone by the time the profile is read.
      prisma.user.findUnique.mockImplementationOnce((query: UserQuery) => {
        const found = lookup(query);
        prisma.deleteUser(1);
        return found;
      });

      const response = await getProfile(anaToken()).expect(401);

      expect(response.body).toEqual(UNAUTHORIZED_BODY);
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
      expect(prisma.user.findUnique.mock.calls[1][0].select).toHaveProperty('_count');
    });

    it('should answer 500, not 401, when the profile query fails after the token check (AC5)', async () => {
      const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const lookup = prisma.user.findUnique.getMockImplementation() as (query: UserQuery) => Promise<unknown>;
      // The token check finds the account; the database is unreachable by the time the profile is read.
      prisma.user.findUnique
        .mockImplementationOnce((query: UserQuery) => lookup(query))
        .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Can't reach database server", { code: 'P1001', clientVersion: 'test' }));

      const response = await getProfile(anaToken()).expect(500);

      expect(response.body).toEqual(INTERNAL_ERROR_BODY);
      expect(response.text).not.toContain('reach database');
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
      expect(prisma.user.findUnique.mock.calls[1][0].select).toHaveProperty('_count');
      expect(logError).toHaveBeenCalled();
    });
  });

  describe('the pet endpoints still hold the pets and no user data (AC3, AC6)', () => {
    it('should return both pets with their fields on GET /pets', async () => {
      const response = await http().get('/pets').set('Authorization', `Bearer ${anaToken()}`).expect(200);

      expect(response.body).toEqual([
        expect.objectContaining({ id: 1, userId: 1, ...ANA_PETS[0] }),
        expect.objectContaining({ id: 2, userId: 1, ...ANA_PETS[1] }),
      ]);
    });

    it.each([
      ['GET /pets', 200, () => http().get('/pets')],
      ['GET /pets/1', 200, () => http().get('/pets/1')],
      ['POST /pets', 201, () => http().post('/pets').send(newPet)],
    ])('should not send the Google account id or a user object on %s', async (_label, status, send) => {
      const response = await send().set('Authorization', `Bearer ${anaToken()}`).expect(status);

      expect(response.text).not.toContain(ANA_SUB);
      expect(response.text).not.toContain('"user"');
    });
  });
});
