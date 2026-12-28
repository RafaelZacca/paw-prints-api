import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { PetsModule } from './../src/pets/pets.module';
import { PetImagesModule } from './../src/pet-images/pet-images.module';
import { PetImagesService } from './../src/pet-images/pet-images.service';
import { MedicalRecordsModule } from './../src/medical-records/medical-records.module';
import { MedicalRecordsService } from './../src/medical-records/medical-records.service';
import { JwtStrategy } from './../src/auth/strategies/jwt.strategy';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { PrismaModule } from './../src/shared/prisma/prisma.module';
import { applyGlobalValidation } from './../src/shared/validation/global-validation';

const JWT_SECRET = 'e2e-secret';

type PetRow = { id: number; userId: number; name: string; birthDate: Date };
type ImageRow = { id: number; petId: number; imageBase64: string; isDefault: boolean; createdAt: Date };
type RecordRow = { id: number; petId: number; title: string; type: string; createdAt: Date; [key: string]: unknown };
type Include = { images?: boolean; medicalRecords?: boolean } | undefined;

/**
 * Minimal in-memory stand-in for prisma.pet, prisma.petImage and prisma.medicalRecord, so this spec needs no database.
 * The create fakes reject a petId with no pet, like the foreign key would: a 404 here therefore proves the ownership
 * check ran, not that the write failed.
 */
function createFakePrisma() {
  const pets: PetRow[] = [];
  const images: ImageRow[] = [];
  const records: RecordRow[] = [];
  let nextPetId = 1;
  let nextImageId = 1;
  let nextRecordId = 1;
  const assertPetExists = (petId: unknown) => {
    if (!pets.some((p) => p.id === petId)) {
      throw new Error(`Foreign key constraint failed (petId ${String(petId)})`);
    }
  };
  const withRelations = (row: PetRow, include: Include) => ({
    ...row,
    ...(include?.images ? { images: images.filter((i) => i.petId === row.id) } : {}),
    ...(include?.medicalRecords ? { medicalRecords: records.filter((r) => r.petId === row.id) } : {}),
  });
  const seedPet = (userId: number, name: string) => {
    // Like Prisma, a `date` column holds UTC midnight of the stored date.
    const row: PetRow = { id: nextPetId++, userId, name, birthDate: new Date('2020-01-15T00:00:00.000Z') };
    pets.push(row);
    return row;
  };
  const seedImage = (petId: number, isDefault: boolean) => {
    images.push({ id: nextImageId++, petId, imageBase64: `seed-img-${petId}`, isDefault, createdAt: new Date('2024-01-01') });
  };
  const seedRecord = (petId: number) => {
    records.push({
      id: nextRecordId++,
      petId,
      title: `seed-record-${petId}`,
      type: 'CHECKUP',
      date: new Date('2024-01-01T00:00:00.000Z'),
      nextDueDate: null,
      createdAt: new Date('2024-01-01'),
    });
  };
  const pet = {
    findMany: jest.fn(({ where, include }: { where: { userId: number }; include?: Include }) =>
      Promise.resolve(pets.filter((p) => p.userId === where.userId).map((p) => withRelations(p, include))),
    ),
    findFirst: jest.fn(({ where, include }: { where: { id: number; userId: number }; include?: Include }) => {
      const row = pets.find((p) => p.id === where.id && p.userId === where.userId);
      return Promise.resolve(row ? withRelations(row, include) : null);
    }),
  };
  const petImage = {
    findMany: jest.fn(({ where }: { where: { petId: number } }) => Promise.resolve(images.filter((i) => i.petId === where.petId))),
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
      assertPetExists(data.petId);
      const row = { ...data, id: nextImageId++, createdAt: new Date() } as unknown as ImageRow;
      images.push(row);
      return Promise.resolve({ ...row });
    }),
  };
  const medicalRecord = {
    create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
      assertPetExists(data.petId);
      const row = { ...data, id: nextRecordId++, createdAt: new Date() } as unknown as RecordRow;
      records.push(row);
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
  return { pets, images, records, seedPet, seedImage, seedRecord, prisma: { pet, petImage, medicalRecord, user } };
}

describe('Pet images and medical records ownership (e2e)', () => {
  let app: INestApplication<App>;
  let store: ReturnType<typeof createFakePrisma>;
  let a1: PetRow;
  let b1: PetRow;

  const jwt = new JwtService({ secret: JWT_SECRET });
  const tokenFor = (userId: number, email: string) => jwt.sign({ userId, email }, { expiresIn: '1h' });
  const tokenA = tokenFor(1, 'a@e2e.test');
  const tokenB = tokenFor(2, 'b@e2e.test');
  const tokenC = tokenFor(3, 'c@e2e.test');
  const tamperedToken = new JwtService({ secret: 'not-the-secret' }).sign({ userId: 1, email: 'a@e2e.test' });
  const expiredToken = jwt.sign({ userId: 1, email: 'a@e2e.test', exp: Math.floor(Date.now() / 1000) - 60 });

  const notFound = { message: 'Pet not found', error: 'Not Found', statusCode: 404 };
  const imageBody = (petId: unknown) => ({ petId, imageBase64: 'aW1n' });
  const recordBody = (petId: unknown) => ({ petId, title: 'Rabies', type: 'vaccine', description: 'Yearly shot', date: '2026-12-01' });
  const extraKeys = (petId: number) => ({ id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: petId } } });

  beforeEach(async () => {
    process.env.JWT_SECRET = JWT_SECRET;
    store = createFakePrisma();
    a1 = store.seedPet(1, 'A1');
    b1 = store.seedPet(2, 'B1');
    store.seedImage(b1.id, true);
    store.seedRecord(b1.id);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, PetsModule, PetImagesModule, MedicalRecordsModule],
      providers: [JwtStrategy],
    })
      .overrideProvider(PrismaService)
      .useValue(store.prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    applyGlobalValidation(app);
    await app.init();
    // Listen once on a fixed loopback address so supertest reuses this server (see pets.e2e-spec.ts).
    await app.listen(0, '127.0.0.1');
  });

  afterEach(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const getPet = async (id: number, token: string) => {
    const res = await request(server()).get(`/pets/${id}`).set('Authorization', `Bearer ${token}`).expect(200);
    return res.body as { images: ImageRow[]; medicalRecords: RecordRow[] };
  };
  const postImage = (body: object, token = tokenA) => request(server()).post('/pet-images').set('Authorization', `Bearer ${token}`).send(body);
  const postRecord = (body: object, token = tokenA) => request(server()).post('/medical-records').set('Authorization', `Bearer ${token}`).send(body);

  describe('POST /pet-images', () => {
    it("adds images to the owner's pet, the first one as default (AC1)", async () => {
      const first = await postImage(imageBody(a1.id)).expect(201);
      const second = await postImage(imageBody(a1.id)).expect(201);

      expect(first.body).toMatchObject({ petId: a1.id, imageBase64: 'aW1n', isDefault: true });
      expect(second.body).toMatchObject({ petId: a1.id, isDefault: false });
      const pet = await getPet(a1.id, tokenA);
      expect(pet.images.map((i) => i.id)).toEqual([(first.body as ImageRow).id, (second.body as ImageRow).id]);
    });

    it("returns the same 404 for another user's pet and for a missing pet, and writes nothing (AC3)", async () => {
      const notOwned = await postImage(imageBody(b1.id)).expect(404);
      const missing = await postImage(imageBody(999999)).expect(404);
      const otherUser = await postImage(imageBody(a1.id), tokenC).expect(404);

      expect(notOwned.body).toEqual(notFound);
      expect(missing.body).toEqual(notOwned.body);
      expect(otherUser.body).toEqual(notOwned.body);
      expect(store.prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(store.prisma.petImage.create).not.toHaveBeenCalled();
      const petB = await getPet(b1.id, tokenB);
      expect(petB.images).toEqual([expect.objectContaining({ petId: b1.id, imageBase64: `seed-img-${b1.id}`, isDefault: true })]);
    });
  });

  describe('POST /medical-records', () => {
    it("adds a record to the owner's pet with the type upper-cased (AC2)", async () => {
      const res = await postRecord(recordBody(a1.id)).expect(201);

      expect(res.body).toMatchObject({ petId: a1.id, title: 'Rabies', type: 'VACCINE', description: 'Yearly shot' });
      const pet = await getPet(a1.id, tokenA);
      expect(pet.medicalRecords.map((r) => r.id)).toEqual([(res.body as RecordRow).id]);
    });

    it("returns the same 404 for another user's pet and for a missing pet, and writes nothing (AC4)", async () => {
      const notOwned = await postRecord(recordBody(b1.id)).expect(404);
      const missing = await postRecord(recordBody(999999)).expect(404);
      const otherUser = await postRecord(recordBody(a1.id), tokenC).expect(404);

      expect(notOwned.body).toEqual(notFound);
      expect(missing.body).toEqual(notOwned.body);
      expect(otherUser.body).toEqual(notOwned.body);
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
      const petB = await getPet(b1.id, tokenB);
      expect(petB.medicalRecords).toEqual([expect.objectContaining({ petId: b1.id, title: `seed-record-${b1.id}` })]);
    });
  });

  describe('petId validation (AC5)', () => {
    const routes: [string, (petId: unknown) => object][] = [
      ['/pet-images', imageBody],
      ['/medical-records', recordBody],
    ];
    const invalid: [string, unknown, string][] = [
      ['missing', undefined, 'Validation failed (petId is required)'],
      ['non-numeric', 'abc', 'Validation failed (petId must be an integer)'],
      ['decimal', 1.5, 'Validation failed (petId must be an integer)'],
      ['zero', 0, 'Validation failed (petId must be between 1 and 2147483647)'],
      ['negative', -1, 'Validation failed (petId must be between 1 and 2147483647)'],
      ['int4 + 1', 2147483648, 'Validation failed (petId must be between 1 and 2147483647)'],
      ['far out of int4', 99999999999, 'Validation failed (petId must be between 1 and 2147483647)'],
      ['string 5', '5', 'Validation failed (petId must be an integer)'],
      ['zero-padded string', '007', 'Validation failed (petId must be an integer)'],
      ['boolean', true, 'Validation failed (petId must be an integer)'],
    ];
    const cases = routes.flatMap(([route, body]) => invalid.map(([label, petId, message]) => [route, label, body(petId), message] as const));

    it.each(cases)('%s returns 400 for an invalid petId (%s) and never touches the database', async (route, _label, body, message) => {
      const res = await request(server()).post(route).set('Authorization', `Bearer ${tokenA}`).send(body).expect(400);

      expect(res.body).toEqual({ message, error: 'Bad Request', statusCode: 400 });
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(store.prisma.petImage.create).not.toHaveBeenCalled();
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
    });

    it.each(routes)('%s rejects a string petId, even a whole-number one', async (route, body) => {
      for (const petId of [String(a1.id), '007']) {
        const res = await request(server()).post(route).set('Authorization', `Bearer ${tokenA}`).send(body(petId)).expect(400);

        expect(res.body).toEqual({ message: 'Validation failed (petId must be an integer)', error: 'Bad Request', statusCode: 400 });
      }
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.petImage.create).not.toHaveBeenCalled();
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
    });

    it.each(routes)('%s reads the JSON number 1e3 as the integer 1000', async (route, body) => {
      const raw = JSON.stringify(body(0)).replace('"petId":0', '"petId":1e3');
      const res = await request(server()).post(route).set('Authorization', `Bearer ${tokenA}`).set('Content-Type', 'application/json').send(raw).expect(404);

      expect(res.body).toEqual(notFound);
      expect(store.prisma.pet.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1000, userId: 1 } }));
    });
  });

  describe('no mass assignment (AC6)', () => {
    it.each([
      ['/pet-images', imageBody],
      ['/medical-records', recordBody],
    ] as [string, (petId: unknown) => object][])('%s ignores id, createdAt and pet in the body', async (route, body) => {
      const before = Date.now();
      const res = await request(server())
        .post(route)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ ...body(a1.id), ...extraKeys(b1.id) })
        .expect(201);

      const created = res.body as { id: number; petId: number; createdAt: string };
      expect(created.id).not.toBe(424242);
      expect(created.petId).toBe(a1.id);
      expect(new Date(created.createdAt).getTime()).toBeGreaterThanOrEqual(before - 1000);

      const create = route === '/pet-images' ? store.prisma.petImage.create : store.prisma.medicalRecord.create;
      const data = create.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('id');
      expect(data).not.toHaveProperty('createdAt');
      expect(data).not.toHaveProperty('pet');

      const petB = await getPet(b1.id, tokenB);
      expect(petB.images).toHaveLength(1);
      expect(petB.medicalRecords).toHaveLength(1);
    });
  });

  describe('unauthenticated access (AC7)', () => {
    const authHeaders: [string, () => Record<string, string>][] = [
      ['no Authorization header', () => ({})],
      ['a tampered token', () => ({ Authorization: `Bearer ${tamperedToken}` })],
      ['an expired token', () => ({ Authorization: `Bearer ${expiredToken}` })],
    ];

    it.each(authHeaders)('returns 401 on both routes with %s, even for an invalid petId', async (_label, headers) => {
      const responses = await Promise.all([
        request(server()).post('/pet-images').set(headers()).send(imageBody(a1.id)),
        request(server()).post('/medical-records').set(headers()).send(recordBody(a1.id)),
        request(server()).post('/pet-images').set(headers()).send(imageBody('abc')),
        request(server()).post('/medical-records').set(headers()).send(recordBody(undefined)),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: 'Unauthorized', statusCode: 401 });
      }
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(store.prisma.petImage.create).not.toHaveBeenCalled();
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
      expect(store.images).toHaveLength(1);
      expect(store.records).toHaveLength(1);
    });
  });

  describe('body validation (PPA-003)', () => {
    const badRequest = (message: string) => ({ message: `Validation failed (${message})`, error: 'Bad Request', statusCode: 400 });
    // The exact payloads the mobile app sends. A record without a photo has imageBase64: ''.
    const mobileImage = (petId: number) => ({ petId, imageBase64: 'data:image/png;base64,AAA' });
    const mobileRecord = (petId: number) => ({
      title: 'Rabies',
      description: 'Yearly',
      date: '2024-05-01T10:00:00',
      type: 'VACCINE',
      imageBase64: '',
      petId,
    });
    const post = (route: string, body: unknown, token = tokenA) =>
      request(server())
        .post(route)
        .set('Authorization', `Bearer ${token}`)
        .send(body as object);
    const expectNoDatabaseCall = () => {
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(store.prisma.petImage.create).not.toHaveBeenCalled();
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
    };
    let serviceSpy: jest.SpyInstance | undefined;

    afterEach(() => {
      serviceSpy?.mockRestore();
      serviceSpy = undefined;
    });

    it('accepts the mobile image payload (AC1)', async () => {
      const res = await post('/pet-images', mobileImage(a1.id)).expect(201);

      expect(res.body).toMatchObject({ petId: a1.id, imageBase64: 'data:image/png;base64,AAA', isDefault: true });
    });

    it.each([[''], [null], [undefined], ['data:image/png;base64,AAA']])('accepts the mobile record payload with imageBase64 %p (AC1)', async (imageBase64) => {
      const res = await post('/medical-records', { ...mobileRecord(a1.id), imageBase64 }).expect(201);

      expect(res.body).toMatchObject({ petId: a1.id, title: 'Rabies', type: 'VACCINE' });
    });

    it('strips unknown keys on /pet-images, and isDefault still follows the first-image rule (AC2)', async () => {
      const extras = { userId: 2, id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: b1.id } }, foo: 'bar' };
      const create = (serviceSpy = jest.spyOn(app.get(PetImagesService), 'create'));
      const first = await post('/pet-images', { ...mobileImage(a1.id), ...extras, isDefault: false }).expect(201);
      const second = await post('/pet-images', { ...mobileImage(a1.id), ...extras, isDefault: true }).expect(201);

      // The dto the service receives holds only the declared fields, whatever the service copies afterwards.
      expect(create).toHaveBeenCalledTimes(2);
      for (const [dto] of create.mock.calls) {
        expect(dto).toEqual(mobileImage(a1.id));
      }

      expect(first.body).toMatchObject({ petId: a1.id, isDefault: true });
      expect(second.body).toMatchObject({ petId: a1.id, isDefault: false });
      for (const res of [first, second]) {
        expect((res.body as ImageRow).id).not.toBe(424242);
        expect(res.body).not.toHaveProperty('foo');
        expect(res.body).not.toHaveProperty('pet');
        expect(res.body).not.toHaveProperty('userId');
      }
      for (const [{ data }] of store.prisma.petImage.create.mock.calls as [{ data: Record<string, unknown> }][]) {
        for (const key of ['userId', 'id', 'createdAt', 'pet', 'foo']) {
          expect(data).not.toHaveProperty(key);
        }
      }
      expect(store.images.filter((i) => i.petId === b1.id)).toHaveLength(1);
    });

    it('strips unknown keys on /medical-records (AC2)', async () => {
      const extras = { userId: 2, id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: b1.id } }, isDefault: true, foo: 'bar' };
      const create = (serviceSpy = jest.spyOn(app.get(MedicalRecordsService), 'create'));
      const res = await post('/medical-records', { ...mobileRecord(a1.id), ...extras }).expect(201);

      expect(create).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toEqual(mobileRecord(a1.id));

      expect((res.body as RecordRow).id).not.toBe(424242);
      expect(res.body).not.toHaveProperty('foo');
      expect(res.body).not.toHaveProperty('isDefault');
      const data = store.prisma.medicalRecord.create.mock.calls[0][0].data;
      for (const key of ['userId', 'id', 'createdAt', 'pet', 'isDefault', 'foo']) {
        expect(data).not.toHaveProperty(key);
      }
      expect(store.records.filter((r) => r.petId === b1.id)).toHaveLength(1);
    });

    type Row = [string, string, Record<string, unknown>, string];
    const invalidCharacters = (route: string, field: string): Row[] => [
      [route, `${field} with a NUL character`, { [field]: 'a\u0000b' }, `${field} contains invalid characters`],
      [route, `${field} with an unpaired surrogate`, { [field]: '\ud800' }, `${field} contains invalid characters`],
    ];
    const requiredString = (route: string, field: string): Row[] => [
      [route, `missing ${field}`, { [field]: undefined }, `${field} is required`],
      [route, `null ${field}`, { [field]: null }, `${field} is required`],
      [route, `empty ${field}`, { [field]: '' }, `${field} is required`],
      [route, `numeric ${field}`, { [field]: 123 }, `${field} must be a string`],
      ...invalidCharacters(route, field),
    ];
    const oneRuleBroken: Row[] = [
      ...requiredString('/pet-images', 'imageBase64'),
      ...['title', 'type', 'description', 'date'].flatMap((field) => requiredString('/medical-records', field)),
      ['/medical-records', 'unknown type', { type: 'DENTAL' }, 'type must be one of: VACCINE, CHECKUP, SURGERY'],
      ['/medical-records', 'unparseable date', { date: 'not-a-date' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'week date', { date: '2023-W01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'basic-format date', { date: '20230101' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'impossible date before year 0100', { date: '0050-02-30' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'non-leap-year date in year 0100', { date: '0100-02-29' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'date in year 0000', { date: '0000-01-01T00:00:00+14:00' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'date on a day of year 0000', { date: '0000-01-01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'date after year 9999', { date: '10000-01-01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'signed-year date', { date: '-2023-01-01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'plus-signed-year date', { date: '+2023-01-01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'signed four-digit year date', { date: '-1000-01-01' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'ordinal date', { date: '0000-001' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'year-month date', { date: '9999-12' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'hour-24 date', { date: '2023-01-01T24:00' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'four-digit-fraction date', { date: '2023-01-01T10:00:00.1234Z' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'basic-offset date', { date: '2023-01-01T10:00:00+0300' }, 'date must be an ISO 8601 date'],
      ['/medical-records', 'numeric imageBase64', { imageBase64: 5 }, 'imageBase64 must be a string'],
      ...invalidCharacters('/medical-records', 'imageBase64'),
      ['/medical-records', 'imageBase64 that is only a NUL character', { imageBase64: '\u0000' }, 'imageBase64 contains invalid characters'],
      ['/pet-images', 'imageBase64 that is only a NUL character', { imageBase64: '\u0000' }, 'imageBase64 contains invalid characters'],
    ];

    it.each(oneRuleBroken)(
      '%s returns a single-message 400 for one broken rule (%s) and never touches the database (AC3, AC6)',
      async (route, _label, change, message) => {
        const valid = route === '/pet-images' ? mobileImage(a1.id) : mobileRecord(a1.id);
        const res = await post(route, { ...valid, ...change }).expect(400);

        expect(res.body).toEqual(badRequest(message));
        expectNoDatabaseCall();
      },
    );

    it.each([
      ['9999-12-31T23:59:59Z', '9999-12-31'],
      ['9999-12-31T23:00:00-01:00', '9999-12-31'],
      ['0001-01-01T00:00:00+14:00', '0001-01-01'],
      ['0001-01-01', '0001-01-01'],
      ['0004-02-29', '0004-02-29'],
      ['2024-02-29', '2024-02-29'],
      ['2023-01-01T10:00+05:30', '2023-01-01'],
      ['2023-01-01T10:00:00.1-03:00', '2023-01-01'],
    ])('/medical-records stores the date %p as the date written in it, %p (AC8)', async (date, stored) => {
      const res = await post('/medical-records', { ...mobileRecord(a1.id), date }).expect(201);

      expect(res.body).toMatchObject({ date: stored });
    });

    it('/medical-records stores a date without an offset as the date written in it, whatever the server time zone', async () => {
      const res = await post('/medical-records', { ...mobileRecord(a1.id), date: '9999-12-31T23:59:59' }).expect(201);

      expect(res.body).toMatchObject({ date: '9999-12-31' });
    });

    it.each([
      ['/pet-images', 'petId is required; imageBase64 is required'],
      ['/medical-records', 'petId is required; title is required; type is required; description is required; date is required'],
    ])('%s lists every invalid field of an empty body in dto order (AC4)', async (route, message) => {
      const res = await post(route, {}).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expectNoDatabaseCall();
    });

    it("answers 400, not 404, for an invalid body that targets another user's pet (AC6)", async () => {
      const image = await post('/pet-images', { petId: b1.id }).expect(400);
      const record = await post('/medical-records', { ...mobileRecord(b1.id), date: 'not-a-date' }).expect(400);

      expect(image.body).toEqual(badRequest('imageBase64 is required'));
      expect(record.body).toEqual(badRequest('date must be an ISO 8601 date'));
      expectNoDatabaseCall();
    });

    const values: unknown[] = [123, null, true, {}, [], 'x', '', 'a\u0000b', '\ud800'];
    const fieldsByRoute: [string, string[]][] = [
      ['/pet-images', ['petId', 'imageBase64']],
      ['/medical-records', ['petId', 'title', 'type', 'description', 'imageBase64', 'date', 'nextDueDate']],
    ];
    // A valid but unknown petId (123) passes validation and gets the ownership 404.
    const expectedStatus = (route: string, field: string, value: unknown) => {
      if (field === 'petId' && value === 123) return 404;
      if (value === 'x' && ['imageBase64', 'title', 'description'].includes(field)) return 201;
      if (route === '/medical-records' && field === 'imageBase64' && (value === null || value === '')) return 201;
      if (route === '/medical-records' && field === 'nextDueDate' && value === null) return 201;
      return 400;
    };
    const matrix = fieldsByRoute.flatMap(([route, fields]) => fields.flatMap((field) => values.map((value) => [route, field, value] as const)));

    it.each(matrix)('%s never answers 500 when %s is %p (AC8)', async (route, field, value) => {
      const valid = route === '/pet-images' ? mobileImage(a1.id) : mobileRecord(a1.id);
      const res = await post(route, { ...valid, [field]: value });

      expect(res.status).toBe(expectedStatus(route, field, value));
    });

    it.each([
      ['/pet-images', []],
      ['/pet-images', [{ petId: 1, imageBase64: 'aW1n' }]],
      ['/medical-records', []],
      ['/medical-records', [{ petId: 1, title: 'Rabies', type: 'VACCINE', description: 'Yearly', date: '2024-05-01' }]],
    ])('%s returns 400 for the array body %p (AC8)', async (route, body) => {
      const res = await post(route, body).expect(400);

      expect((res.body as { message: string }).message).toMatch(/^Validation failed \(/);
      expectNoDatabaseCall();
    });
  });

  describe('calendar dates on medical records', () => {
    const badRequest = (message: string) => ({ message: `Validation failed (${message})`, error: 'Bad Request', statusCode: 400 });
    const postDate = (date: unknown) => postRecord({ ...recordBody(a1.id), date });

    it('returns a YYYY-MM-DD date exactly as sent, on create and nested in the pet list and the pet', async () => {
      const res = await postDate('2026-01-10').expect(201);
      const id = (res.body as RecordRow).id;

      expect(res.body).toMatchObject({ date: '2026-01-10' });
      const list = await request(server()).get('/pets').set('Authorization', `Bearer ${tokenA}`).expect(200);
      const listed = (list.body as { id: number; medicalRecords: RecordRow[] }[]).find((p) => p.id === a1.id);
      expect(listed?.medicalRecords.find((r) => r.id === id)).toMatchObject({ date: '2026-01-10' });
      expect((await getPet(a1.id, tokenA)).medicalRecords.find((r) => r.id === id)).toMatchObject({ date: '2026-01-10' });
    });

    it.each(['2026-01-10T23:30:00-03:00', '2026-01-10T00:00:00Z', '2026-01-10T01:00:00'])('keeps only the date written in the date-time %p', async (date) => {
      const res = await postDate(date).expect(201);

      expect(res.body).toMatchObject({ date: '2026-01-10' });
      expect(store.prisma.medicalRecord.create.mock.calls[0][0].data.date).toEqual(new Date('2026-01-10T00:00:00.000Z'));
    });

    it.each([
      ['2021-02-30', 'date must be an ISO 8601 date'],
      ['2021-13-01', 'date must be an ISO 8601 date'],
      ['10/04/2021', 'date must be an ISO 8601 date'],
      ['0000-01-01', 'date must be an ISO 8601 date'],
      ['10000-01-01', 'date must be an ISO 8601 date'],
      ['', 'date is required'],
      [20210410, 'date must be a string'],
    ])('rejects the date %p with a 400 and writes nothing', async (date, message) => {
      const res = await postDate(date).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
      expect(store.records).toHaveLength(1);
    });
  });

  describe('next due date on medical records', () => {
    const badRequest = (message: string) => ({ message: `Validation failed (${message})`, error: 'Bad Request', statusCode: 400 });
    const postNextDue = (nextDueDate: unknown, change: object = {}, token = tokenA) =>
      postRecord({ ...recordBody(a1.id), date: '2026-01-10', nextDueDate, ...change }, token);
    const createdData = () => store.prisma.medicalRecord.create.mock.calls[0][0].data;

    it('returns the nextDueDate exactly as sent, on create and nested in the pet list and the pet', async () => {
      const res = await postNextDue('2027-01-10').expect(201);
      const id = (res.body as RecordRow).id;

      expect(res.body).toMatchObject({ date: '2026-01-10', nextDueDate: '2027-01-10' });
      const list = await request(server()).get('/pets').set('Authorization', `Bearer ${tokenA}`).expect(200);
      const listed = (list.body as { id: number; medicalRecords: RecordRow[] }[]).find((p) => p.id === a1.id);
      expect(listed?.medicalRecords.find((r) => r.id === id)).toMatchObject({ nextDueDate: '2027-01-10' });
      expect((await getPet(a1.id, tokenA)).medicalRecords.find((r) => r.id === id)).toMatchObject({ nextDueDate: '2027-01-10' });
    });

    it('returns a null nextDueDate when it is omitted', async () => {
      const res = await postRecord({ ...recordBody(a1.id), date: '2026-01-10' }).expect(201);
      const id = (res.body as RecordRow).id;

      expect(res.body).toHaveProperty('nextDueDate', null);
      expect(createdData()).toHaveProperty('nextDueDate', null);
      expect((await getPet(a1.id, tokenA)).medicalRecords.find((r) => r.id === id)).toHaveProperty('nextDueDate', null);
    });

    it('returns a null nextDueDate when it is sent as null', async () => {
      const res = await postNextDue(null).expect(201);
      const id = (res.body as RecordRow).id;

      expect(res.body).toHaveProperty('nextDueDate', null);
      expect(createdData()).toHaveProperty('nextDueDate', null);
      expect((await getPet(a1.id, tokenA)).medicalRecords.find((r) => r.id === id)).toHaveProperty('nextDueDate', null);
    });

    it('rejects a nextDueDate before date with a 400 and writes nothing', async () => {
      const res = await postNextDue('2026-01-09').expect(400);

      expect(res.body).toEqual(badRequest('nextDueDate must not be before date'));
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
      expect(store.records).toHaveLength(1);
    });

    it('accepts a nextDueDate on the same day as date', async () => {
      const res = await postNextDue('2026-01-10').expect(201);

      expect(res.body).toMatchObject({ date: '2026-01-10', nextDueDate: '2026-01-10' });
    });

    it.each([
      ['', 'nextDueDate must be an ISO 8601 date'],
      ['2027-02-30', 'nextDueDate must be an ISO 8601 date'],
      ['10/01/2027', 'nextDueDate must be an ISO 8601 date'],
      ['0000-01-01', 'nextDueDate must be an ISO 8601 date'],
      ['10000-01-01', 'nextDueDate must be an ISO 8601 date'],
      [20270110, 'nextDueDate must be a string'],
    ])('rejects the nextDueDate %p with a 400 and writes nothing', async (nextDueDate, message) => {
      const res = await postNextDue(nextDueDate).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
      expect(store.records).toHaveLength(1);
    });

    it.each([
      [undefined, 'date is required'],
      ['not-a-date', 'date must be an ISO 8601 date'],
    ])('reports only the date violation when date is %p and nextDueDate is well formed', async (date, message) => {
      const res = await postNextDue('2027-01-10', { date }).expect(400);

      expect(res.body).toEqual(badRequest(message));
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
    });

    it('compares and stores the dates as written in date-time forms', async () => {
      const res = await postNextDue('2026-01-10T01:00:00-03:00', { date: '2026-01-10T23:00:00' }).expect(201);

      expect(res.body).toMatchObject({ date: '2026-01-10', nextDueDate: '2026-01-10' });
      expect(createdData().date).toEqual(new Date('2026-01-10T00:00:00.000Z'));
      expect(createdData().nextDueDate).toEqual(new Date('2026-01-10T00:00:00.000Z'));
    });

    it("answers 400, not 404, for a nextDueDate before date on another user's pet", async () => {
      const res = await postRecord({ ...recordBody(b1.id), date: '2026-01-10', nextDueDate: '2026-01-09' }).expect(400);

      expect(res.body).toEqual(badRequest('nextDueDate must not be before date'));
      expect(store.prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(store.prisma.medicalRecord.create).not.toHaveBeenCalled();
    });
  });
});
