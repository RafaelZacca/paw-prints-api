import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { PetsModule } from './../src/pets/pets.module';
import { JwtStrategy } from './../src/auth/strategies/jwt.strategy';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { PrismaModule } from './../src/shared/prisma/prisma.module';

const JWT_SECRET = 'e2e-secret';

type PetRow = { id: number; userId: number; name: string; [key: string]: unknown };
type Include = { images?: boolean; medicalRecords?: boolean } | undefined;

/**
 * Minimal in-memory stand-in for prisma.pet, so this spec needs no database.
 * Like Prisma, it returns `images`/`medicalRecords` only when `include` asks for them.
 */
function createFakePrisma() {
  const rows: PetRow[] = [];
  const images = new Map<number, unknown[]>();
  const medicalRecords = new Map<number, unknown[]>();
  let nextId = 1;
  const withRelations = (row: PetRow, include: Include) => ({
    ...row,
    ...(include?.images ? { images: images.get(row.id) ?? [] } : {}),
    ...(include?.medicalRecords ? { medicalRecords: medicalRecords.get(row.id) ?? [] } : {}),
  });
  const seed = (userId: number, name: string) => {
    const row: PetRow = { id: nextId++, userId, name };
    rows.push(row);
    images.set(row.id, [{ id: row.id, petId: row.id, imageBase64: `img-${name}`, isDefault: true }]);
    medicalRecords.set(row.id, [{ id: row.id, petId: row.id, title: `record-${name}` }]);
    return row;
  };
  const pet = {
    findMany: jest.fn(({ where, include }: { where: { userId: number }; include?: Include }) =>
      Promise.resolve(rows.filter((r) => r.userId === where.userId).map((r) => withRelations(r, include))),
    ),
    findFirst: jest.fn(({ where, include }: { where: { id: number; userId: number }; include?: Include }) => {
      const row = rows.find((r) => r.id === where.id && r.userId === where.userId);
      return Promise.resolve(row ? withRelations(row, include) : null);
    }),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
      const row = { ...data, id: nextId++ } as unknown as PetRow;
      rows.push(row);
      return Promise.resolve({ ...row });
    }),
  };
  // The accounts the tokens below belong to: JwtStrategy looks the caller up on every request.
  const users = [
    { id: 1, email: 'a@e2e.test' },
    { id: 2, email: 'b@e2e.test' },
    { id: 3, email: 'c@e2e.test' },
  ];
  const user = {
    findUnique: jest.fn(({ where }: { where: { id: number } }) => Promise.resolve(users.find((u) => u.id === where.id) ?? null)),
  };
  return { rows, seed, prisma: { pet, user } };
}

describe('Pets ownership (e2e)', () => {
  let app: INestApplication<App>;
  let store: ReturnType<typeof createFakePrisma>;
  let a1: PetRow;
  let a2: PetRow;
  let b1: PetRow;

  const jwt = new JwtService({ secret: JWT_SECRET });
  const tokenFor = (userId: number, email: string) => jwt.sign({ userId, email }, { expiresIn: '1h' });
  const tokenA = tokenFor(1, 'a@e2e.test');
  const tokenB = tokenFor(2, 'b@e2e.test');
  const tokenC = tokenFor(3, 'c@e2e.test');
  const tamperedToken = new JwtService({ secret: 'not-the-secret' }).sign({ userId: 1, email: 'a@e2e.test' });
  const expiredToken = jwt.sign({ userId: 1, email: 'a@e2e.test', exp: Math.floor(Date.now() / 1000) - 60 });
  const noUserIdToken = jwt.sign({ email: 'a@e2e.test' }, { expiresIn: '1h' });
  const stringUserIdToken = jwt.sign({ userId: '1', email: 'a@e2e.test' }, { expiresIn: '1h' });

  const newPet = {
    name: 'A3',
    description: 'new',
    type: 'dog',
    breed: 'Mix',
    birthDate: '2023-01-01',
    gender: 'female',
    location: 'Salta',
  };

  beforeEach(async () => {
    process.env.JWT_SECRET = JWT_SECRET;
    store = createFakePrisma();
    a1 = store.seed(1, 'A1');
    a2 = store.seed(1, 'A2');
    b1 = store.seed(2, 'B1');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, PetsModule],
      providers: [JwtStrategy],
    })
      .overrideProvider(PrismaService)
      .useValue(store.prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    // Listen once on a fixed loopback address so supertest reuses this server. Without it, supertest opens a new
    // random port per request, which occasionally collided with another local listener (flaky "Parse Error").
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const ids = (body: PetRow[]) => body.map((p) => p.id).sort();

  describe('GET /pets (AC1)', () => {
    it("returns only the caller's pets with their relations", async () => {
      const res = await request(server()).get('/pets').set('Authorization', `Bearer ${tokenA}`).expect(200);

      expect(ids(res.body as PetRow[])).toEqual([a1.id, a2.id]);
      for (const pet of res.body as PetRow[]) {
        expect(pet.images).toEqual([expect.objectContaining({ petId: pet.id, imageBase64: `img-${pet.name}` })]);
        expect(pet.medicalRecords).toEqual([expect.objectContaining({ petId: pet.id, title: `record-${pet.name}` })]);
      }
    });

    it('returns [] for a user with no pets', async () => {
      await request(server()).get('/pets').set('Authorization', `Bearer ${tokenC}`).expect(200).expect([]);
    });
  });

  describe('GET /pets/:id', () => {
    it("returns the caller's own pet (AC2)", async () => {
      const res = await request(server()).get(`/pets/${a1.id}`).set('Authorization', `Bearer ${tokenA}`).expect(200);

      expect(res.body).toMatchObject({
        id: a1.id,
        name: 'A1',
        userId: 1,
        images: [expect.objectContaining({ petId: a1.id, imageBase64: 'img-A1' })],
        medicalRecords: [expect.objectContaining({ petId: a1.id, title: 'record-A1' })],
      });
    });

    it("returns the same 404 for another user's pet and for a missing id (AC3)", async () => {
      const notOwned = await request(server()).get(`/pets/${b1.id}`).set('Authorization', `Bearer ${tokenA}`).expect(404);
      const missing = await request(server()).get('/pets/999999').set('Authorization', `Bearer ${tokenA}`).expect(404);

      expect(notOwned.body).toEqual(missing.body);
      expect(notOwned.body).toEqual({ message: 'Pet not found', error: 'Not Found', statusCode: 404 });
    });

    it('returns 400 for a non-numeric id (AC4)', async () => {
      const res = await request(server()).get('/pets/abc').set('Authorization', `Bearer ${tokenA}`).expect(400);

      expect(res.body).toEqual({ message: 'Validation failed (numeric string is expected)', error: 'Bad Request', statusCode: 400 });
    });

    it.each(['0', '-1', '2147483648', '99999999999'])('returns 400 for the out-of-range id %s and never queries the database', async (id) => {
      const res = await request(server()).get(`/pets/${id}`).set('Authorization', `Bearer ${tokenA}`).expect(400);

      expect(res.body).toEqual({ message: 'Validation failed (id must be between 1 and 2147483647)', error: 'Bad Request', statusCode: 400 });
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('POST /pets', () => {
    it('sets the owner from the token when the body has no userId (AC5)', async () => {
      const res = await request(server()).post('/pets').set('Authorization', `Bearer ${tokenA}`).send(newPet).expect(201);

      expect(res.body).toMatchObject({ name: 'A3', userId: 1, type: 'DOG', gender: 'FEMALE' });
      const list = await request(server()).get('/pets').set('Authorization', `Bearer ${tokenA}`).expect(200);
      expect(ids(list.body as PetRow[])).toContain((res.body as PetRow).id);
    });

    it.each([2, '2'])('ignores a body userId of %p and uses the token owner (AC6)', async (userId) => {
      const res = await request(server())
        .post('/pets')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...newPet, userId })
        .expect(201);

      expect((res.body as PetRow).userId).toBe(1);
      const listB = await request(server()).get('/pets').set('Authorization', `Bearer ${tokenB}`).expect(200);
      expect(ids(listB.body as PetRow[])).toEqual([b1.id]);
    });

    it('does not pass unknown body keys such as id to the database', async () => {
      await request(server())
        .post('/pets')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...newPet, id: 777, createdAt: '2000-01-01' })
        .expect(201);

      const data = store.prisma.pet.create.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('id');
      expect(data).not.toHaveProperty('createdAt');
      expect(data.userId).toBe(1);
    });
  });

  describe('unauthenticated access (AC7)', () => {
    const authHeaders: [string, () => Record<string, string>][] = [
      ['no Authorization header', () => ({})],
      ['a tampered token', () => ({ Authorization: `Bearer ${tamperedToken}` })],
      ['an expired token', () => ({ Authorization: `Bearer ${expiredToken}` })],
      ['a validly signed token without userId', () => ({ Authorization: `Bearer ${noUserIdToken}` })],
      ['a validly signed token with a string userId', () => ({ Authorization: `Bearer ${stringUserIdToken}` })],
    ];

    it.each(authHeaders)('returns 401 on every route with %s', async (_label, headers) => {
      const routes = [
        request(server()).get('/pets').set(headers()),
        request(server()).get(`/pets/${a1.id}`).set(headers()),
        request(server()).post('/pets').set(headers()).send(newPet),
      ];

      for (const res of await Promise.all(routes)) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Unauthorized', statusCode: 401 });
      }
      expect(store.rows).toHaveLength(3);
      expect(store.prisma.pet.findMany).not.toHaveBeenCalled();
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.pet.create).not.toHaveBeenCalled();
    });
  });
});
