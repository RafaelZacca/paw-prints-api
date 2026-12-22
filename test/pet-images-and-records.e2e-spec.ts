import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { PetsModule } from './../src/pets/pets.module';
import { PetImagesModule } from './../src/pet-images/pet-images.module';
import { MedicalRecordsModule } from './../src/medical-records/medical-records.module';
import { JwtStrategy } from './../src/auth/strategies/jwt.strategy';
import { PrismaService } from './../src/shared/prisma/prisma.service';
import { applyGlobalValidation } from './../src/shared/validation/global-validation';

const JWT_SECRET = 'e2e-secret';

type PetRow = { id: number; userId: number; name: string };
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
    const row: PetRow = { id: nextPetId++, userId, name };
    pets.push(row);
    return row;
  };
  const seedImage = (petId: number, isDefault: boolean) => {
    images.push({ id: nextImageId++, petId, imageBase64: `seed-img-${petId}`, isDefault, createdAt: new Date('2024-01-01') });
  };
  const seedRecord = (petId: number) => {
    records.push({ id: nextRecordId++, petId, title: `seed-record-${petId}`, type: 'CHECKUP', createdAt: new Date('2024-01-01') });
  };
  const pet = {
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
  return { pets, images, records, seedPet, seedImage, seedRecord, prisma: { pet, petImage, medicalRecord } };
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
      imports: [PetsModule, PetImagesModule, MedicalRecordsModule],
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
    ];
    const cases = routes.flatMap(([route, body]) => invalid.map(([label, petId, message]) => [route, label, body(petId), message] as const));

    it.each(cases)('%s returns 400 for a %s petId and never touches the database', async (route, _label, body, message) => {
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
});
