import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { PetsModule } from './../src/pets/pets.module';
import { PetsService } from './../src/pets/pets.service';
import { JwtStrategy } from './../src/auth/strategies/jwt.strategy';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { applyGlobalValidation } from './../src/shared/validation/global-validation';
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
    // Like Prisma, a `date` column holds UTC midnight of the stored date.
    const row: PetRow = { id: nextId++, userId, name, birthDate: new Date('2020-01-15T00:00:00.000Z') };
    rows.push(row);
    images.set(row.id, [{ id: row.id, petId: row.id, imageBase64: `img-${name}`, isDefault: true }]);
    medicalRecords.set(row.id, [{ id: row.id, petId: row.id, title: `record-${name}`, date: new Date('2026-01-10T00:00:00.000Z') }]);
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
    applyGlobalValidation(app);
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

    it.each(['abc', '1e3', '0x10', '%205'])('returns 400 for the non-numeric id %s (AC4)', async (id) => {
      const res = await request(server()).get(`/pets/${id}`).set('Authorization', `Bearer ${tokenA}`).expect(400);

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

  describe('body validation (PPA-003)', () => {
    const badRequest = (message: string) => ({ message: `Validation failed (${message})`, error: 'Bad Request', statusCode: 400 });
    // The exact payload the mobile app sends, including the userId the API ignores.
    const mobilePet = {
      name: 'Rex',
      birthDate: '2023-01-01T00:00:00',
      location: 'Salta',
      gender: 'MALE',
      breed: 'Mix',
      description: 'Good boy',
      type: 'DOG',
      userId: 2,
    };
    const postPet = (body: unknown, token = tokenA) =>
      request(server())
        .post('/pets')
        .set('Authorization', `Bearer ${token}`)
        .send(body as object);
    const fields = ['name', 'description', 'type', 'breed', 'birthDate', 'gender', 'location'] as const;
    const freeText = ['name', 'description', 'breed', 'location'];
    const expectNoWrite = () => {
      expect(store.prisma.pet.create).not.toHaveBeenCalled();
      expect(store.rows).toHaveLength(3);
    };
    let serviceSpy: jest.SpyInstance | undefined;

    afterEach(() => {
      serviceSpy?.mockRestore();
      serviceSpy = undefined;
    });

    it('accepts the mobile payload and takes the owner from the token (AC1)', async () => {
      const res = await postPet(mobilePet).expect(201);

      expect(res.body).toMatchObject({ name: 'Rex', userId: 1, type: 'DOG', gender: 'MALE', birthDate: '2023-01-01' });
    });

    it('strips unknown keys before they reach the service or the response (AC2)', async () => {
      const extras = { userId: 2, id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: b1.id } }, isDefault: true, foo: 'bar' };
      const create = (serviceSpy = jest.spyOn(app.get(PetsService), 'create'));
      const res = await postPet({ ...mobilePet, ...extras }).expect(201);

      // The dto the service receives holds only the declared fields, whatever the service copies afterwards.
      expect(create).toHaveBeenCalledTimes(1);
      expect(Object.keys(create.mock.calls[0][0]).sort()).toEqual([...fields].sort());

      const data = store.prisma.pet.create.mock.calls[0][0].data;
      for (const key of ['id', 'createdAt', 'pet', 'isDefault', 'foo']) {
        expect(data).not.toHaveProperty(key);
      }
      for (const key of ['pet', 'isDefault', 'foo']) {
        expect(res.body).not.toHaveProperty(key);
      }
      expect(data.userId).toBe(1);
      expect((res.body as PetRow).id).not.toBe(424242);
    });

    const oneRuleBroken: [string, Record<string, unknown>, string][] = [
      ...fields.flatMap((field) => [
        [`missing ${field}`, { [field]: undefined }, `${field} is required`] as [string, Record<string, unknown>, string],
        [`null ${field}`, { [field]: null }, `${field} is required`] as [string, Record<string, unknown>, string],
        [`empty ${field}`, { [field]: '' }, `${field} is required`] as [string, Record<string, unknown>, string],
        [`numeric ${field}`, { [field]: 123 }, `${field} must be a string`] as [string, Record<string, unknown>, string],
        [`${field} with a NUL character`, { [field]: 'a\u0000b' }, `${field} contains invalid characters`] as [string, Record<string, unknown>, string],
        [`${field} with an unpaired surrogate`, { [field]: '\ud800' }, `${field} contains invalid characters`] as [string, Record<string, unknown>, string],
      ]),
      ['unknown type', { type: 'LIZARD' }, 'type must be one of: DOG, CAT, BIRD, REPTILE, FISH, RODENT, HORSE, COW, SHEEP, GOAT, PIG'],
      ['unknown gender', { gender: 'OTHER' }, 'gender must be one of: MALE, FEMALE'],
      ['unparseable birthDate', { birthDate: 'not-a-date' }, 'birthDate must be an ISO 8601 date'],
      ['day-first birthDate', { birthDate: '31/12/2020' }, 'birthDate must be an ISO 8601 date'],
      ['week birthDate', { birthDate: '2023-W01' }, 'birthDate must be an ISO 8601 date'],
      ['basic-format birthDate', { birthDate: '20230101' }, 'birthDate must be an ISO 8601 date'],
      ['impossible birthDate', { birthDate: '2023-02-30' }, 'birthDate must be an ISO 8601 date'],
      ['impossible birthDate before year 0100', { birthDate: '0050-02-30' }, 'birthDate must be an ISO 8601 date'],
      ['non-leap-year birthDate in year 0100', { birthDate: '0100-02-29' }, 'birthDate must be an ISO 8601 date'],
      ['birthDate in year 0000', { birthDate: '0000-01-01T00:00:00+14:00' }, 'birthDate must be an ISO 8601 date'],
      ['birthDate on a day of year 0000', { birthDate: '0000-01-01' }, 'birthDate must be an ISO 8601 date'],
      ['birthDate after year 9999', { birthDate: '10000-01-01' }, 'birthDate must be an ISO 8601 date'],
      ['signed-year birthDate', { birthDate: '-2023-01-01' }, 'birthDate must be an ISO 8601 date'],
      ['plus-signed-year birthDate', { birthDate: '+2023-01-01' }, 'birthDate must be an ISO 8601 date'],
      ['signed four-digit year birthDate', { birthDate: '-1000-01-01' }, 'birthDate must be an ISO 8601 date'],
      ['ordinal birthDate', { birthDate: '0000-001' }, 'birthDate must be an ISO 8601 date'],
      ['year-month birthDate', { birthDate: '9999-12' }, 'birthDate must be an ISO 8601 date'],
      ['hour-24 birthDate', { birthDate: '2023-01-01T24:00' }, 'birthDate must be an ISO 8601 date'],
      ['four-digit-fraction birthDate', { birthDate: '2023-01-01T10:00:00.1234Z' }, 'birthDate must be an ISO 8601 date'],
      ['basic-offset birthDate', { birthDate: '2023-01-01T10:00:00+0300' }, 'birthDate must be an ISO 8601 date'],
    ];

    it.each(oneRuleBroken)('returns a single-message 400 for one broken rule (%s) and writes nothing (AC3)', async (_label, change, message) => {
      const res = await postPet({ ...mobilePet, ...change }).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expectNoWrite();
    });

    it.each([
      ['9999-12-31T23:59:59Z', '9999-12-31'],
      ['9999-12-31T23:00:00-01:00', '9999-12-31'],
      ['0001-01-01T00:00:00+14:00', '0001-01-01'],
      ['0001-01-01', '0001-01-01'],
      ['0004-02-29', '0004-02-29'],
      ['2024-02-29', '2024-02-29'],
      ['2023-01-01T10:00+05:30', '2023-01-01'],
      ['2023-01-01T10:00:00.1-03:00', '2023-01-01'],
    ])('stores the birthDate %p as the date written in it, %p (AC8)', async (birthDate, stored) => {
      const res = await postPet({ ...mobilePet, birthDate }).expect(201);

      expect(res.body).toMatchObject({ birthDate: stored });
    });

    it('stores a birthDate without an offset as the date written in it, whatever the server time zone', async () => {
      const res = await postPet({ ...mobilePet, birthDate: '9999-12-31T23:59:59' }).expect(201);

      expect(res.body).toMatchObject({ birthDate: '9999-12-31' });
    });

    it('accepts text with characters outside the Basic Multilingual Plane (AC8)', async () => {
      const res = await postPet({ ...mobilePet, name: 'Rex \ud83d\udc36' }).expect(201);

      expect(res.body).toMatchObject({ name: 'Rex \ud83d\udc36' });
    });

    it('lists every invalid field in dto order (AC4)', async () => {
      const res = await postPet({ name: 'Rex' }).expect(400);

      expect(res.body).toEqual(
        badRequest('description is required; type is required; breed is required; birthDate is required; gender is required; location is required'),
      );
      expectNoWrite();
    });

    it('reports one message per field when several fields have the wrong type or value (AC4)', async () => {
      const res = await postPet({ ...mobilePet, name: 123, birthDate: '31/12/2020' }).expect(400);

      expect(res.body).toEqual(badRequest('name must be a string; birthDate must be an ISO 8601 date'));
    });

    it('returns 401 for an invalid body without a token (AC6)', async () => {
      const res = await request(server()).post('/pets').send({}).expect(401);

      expect(res.body).toEqual({ message: 'Unauthorized', statusCode: 401 });
      expectNoWrite();
    });

    const values: unknown[] = [123, null, true, {}, [], 'x', '', 'a\u0000b', '\ud800'];
    const matrix = fields.flatMap((field) => values.map((value) => [field, value] as const));

    it.each(matrix)('never answers 500 when %s is %p (AC8)', async (field, value) => {
      const res = await postPet({ ...mobilePet, [field]: value });

      expect(res.status).toBe(value === 'x' && freeText.includes(field) ? 201 : 400);
    });

    it.each([[[]], [[{ name: 'Rex' }]]])('returns 400 for the array body %p (AC8)', async (body) => {
      const res = await postPet(body).expect(400);

      expect((res.body as { message: string }).message).toMatch(/^Validation failed \(/);
      expectNoWrite();
    });
  });

  describe('calendar dates', () => {
    const badRequest = (message: string) => ({ message: `Validation failed (${message})`, error: 'Bad Request', statusCode: 400 });
    const postPet = (birthDate: unknown) =>
      request(server())
        .post('/pets')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...newPet, birthDate });
    const getPets = async () => (await request(server()).get('/pets').set('Authorization', `Bearer ${tokenA}`).expect(200)).body as PetRow[];
    const getPet = async (id: number) => (await request(server()).get(`/pets/${id}`).set('Authorization', `Bearer ${tokenA}`).expect(200)).body as PetRow;

    it('returns a YYYY-MM-DD birthDate exactly as sent, on create, list and read', async () => {
      const res = await postPet('2021-04-10').expect(201);
      const id = (res.body as PetRow).id;

      expect(res.body).toMatchObject({ birthDate: '2021-04-10' });
      expect((await getPets()).find((p) => p.id === id)).toMatchObject({ birthDate: '2021-04-10' });
      expect(await getPet(id)).toMatchObject({ birthDate: '2021-04-10' });
    });

    it.each(['2021-04-10T01:00:00', '2021-04-10T23:30:00', '2021-04-10T23:30:00-03:00', '2021-04-10T00:00:00Z'])(
      'keeps only the date written in the date-time %p',
      async (birthDate) => {
        const res = await postPet(birthDate).expect(201);

        expect(res.body).toMatchObject({ birthDate: '2021-04-10' });
        expect(store.prisma.pet.create.mock.calls[0][0].data.birthDate).toEqual(new Date('2021-04-10T00:00:00.000Z'));
      },
    );

    it("returns the dates of the pet's medical records as YYYY-MM-DD on list and read", async () => {
      const listed = (await getPets()).find((p) => p.id === a1.id);
      const read = await getPet(a1.id);

      for (const pet of [listed, read]) {
        expect(pet).toMatchObject({ birthDate: '2020-01-15', medicalRecords: [expect.objectContaining({ date: '2026-01-10' })] });
      }
    });

    it.each([
      ['2021-02-30', 'birthDate must be an ISO 8601 date'],
      ['2021-13-01', 'birthDate must be an ISO 8601 date'],
      ['10/04/2021', 'birthDate must be an ISO 8601 date'],
      ['0000-01-01', 'birthDate must be an ISO 8601 date'],
      ['10000-01-01', 'birthDate must be an ISO 8601 date'],
      ['', 'birthDate is required'],
      [20210410, 'birthDate must be a string'],
    ])('rejects the birthDate %p with a 400 and writes nothing', async (birthDate, message) => {
      const res = await postPet(birthDate).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expect(store.prisma.pet.create).not.toHaveBeenCalled();
      expect(store.rows).toHaveLength(3);
    });
  });
});
