import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { OWNER_ID_ERROR, PetsService } from './pets.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreatePetDto } from './dto/create-pet.dto';
import { PetGender, PetTypes } from '../generated/prisma/client';

describe('PetsService', () => {
  let service: PetsService;
  let prisma: PrismaService;

  const createDto: CreatePetDto = {
    name: 'Lucky',
    description: 'A friendly dog',
    type: PetTypes.DOG,
    breed: 'Labradoodle',
    birthDate: '2022-05-01',
    gender: PetGender.MALE,
    location: 'Salta Capital, Salta',
  };

  const createdData = (call = 0) => (prisma.pet.create as jest.Mock).mock.calls[call][0].data as Record<string, unknown>;
  // A `date` column comes back from Prisma as UTC midnight of the stored date.
  const midnight = (date: string) => new Date(`${date}T00:00:00.000Z`);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PetsService,
        {
          provide: PrismaService,
          useValue: {
            pet: {
              // Like Prisma, the created row is returned with its id.
              create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...data, id: 1 })),
              findMany: jest.fn(),
              findFirst: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<PetsService>(PetsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create the pet owned by the given userId (AC5)', async () => {
      const createdRow = { id: 1, ...createDto, birthDate: midnight('2022-05-01'), userId: 7 };
      (prisma.pet.create as jest.Mock).mockResolvedValue(createdRow);

      const result = await service.create(createDto, 7);

      expect(prisma.pet.create).toHaveBeenCalledWith({
        data: { ...createDto, birthDate: midnight('2022-05-01'), userId: 7 },
      });
      expect(result).toEqual({ ...createdRow, birthDate: '2022-05-01' });
    });

    it('should upper-case type and gender', async () => {
      await service.create({ ...createDto, type: 'dog' as PetTypes, gender: 'female' as PetGender }, 7);

      expect(createdData()).toMatchObject({ type: PetTypes.DOG, gender: PetGender.FEMALE });
    });

    it.each([99, '99'])('should ignore a userId sent in the body (%p) and use the token owner (AC6)', async (bodyUserId) => {
      const dto = { ...createDto, userId: bodyUserId } as unknown as CreatePetDto;

      await service.create(dto, 7);

      expect(createdData().userId).toBe(7);
    });

    it('should not pass unknown body keys such as id or createdAt to Prisma (no mass assignment)', async () => {
      const dto = { ...createDto, id: 123, createdAt: '2000-01-01', user: { connect: { id: 2 } } } as unknown as CreatePetDto;

      await service.create(dto, 7);

      expect(Object.keys(createdData()).sort()).toEqual(['birthDate', 'breed', 'description', 'gender', 'location', 'name', 'type', 'userId']);
    });
  });

  describe('findAll', () => {
    it('should only return pets owned by the given userId (AC1)', async () => {
      const rows = [
        { id: 1, name: 'Lucky', type: PetTypes.DOG, birthDate: midnight('2022-05-01'), images: [], medicalRecords: [] },
        { id: 2, name: 'Max', type: PetTypes.CAT, birthDate: midnight('2019-11-30'), images: [], medicalRecords: [] },
      ];
      (prisma.pet.findMany as jest.Mock).mockResolvedValue(rows);

      const result = await service.findAll(1);

      expect(prisma.pet.findMany).toHaveBeenCalledWith({
        where: { userId: 1 },
        include: { images: true, medicalRecords: true },
      });
      expect(result).toEqual([
        { ...rows[0], birthDate: '2022-05-01' },
        { ...rows[1], birthDate: '2019-11-30' },
      ]);
    });

    it('should return an empty array for a user with no pets (AC1)', async () => {
      (prisma.pet.findMany as jest.Mock).mockResolvedValue([]);

      await expect(service.findAll(3)).resolves.toEqual([]);
    });
  });

  describe('findOne', () => {
    it('should look the pet up by id and owner and include relations (AC2)', async () => {
      const row = { id: 1, name: 'Lucky', type: PetTypes.DOG, birthDate: midnight('2022-05-01'), images: [], medicalRecords: [] };
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(row);

      const result = await service.findOne(1, 1);

      expect(prisma.pet.findFirst).toHaveBeenCalledWith({
        where: { id: 1, userId: 1 },
        include: { images: true, medicalRecords: true },
      });
      expect(result).toEqual({ ...row, birthDate: '2022-05-01' });
    });

    it('should throw NotFoundException when the pet is missing or not owned (AC3)', async () => {
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.findOne(3, 1)).rejects.toThrow(new NotFoundException('Pet not found'));
    });
  });

  describe('findOwnedOrThrow', () => {
    it('should query by id and owner without relations when no include is given', async () => {
      const pet = { id: 5, name: 'Lucky', birthDate: midnight('2022-05-01') };
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(pet);

      await expect(service.findOwnedOrThrow(5, 2)).resolves.toEqual(pet);
      expect(prisma.pet.findFirst).toHaveBeenCalledWith({ where: { id: 5, userId: 2 }, include: undefined });
    });

    it("should throw the same NotFoundException for a missing pet and another user's pet (AC3)", async () => {
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(null);

      const missing = await service.findOwnedOrThrow(999999, 1).catch((e: unknown) => e);
      const notOwned = await service.findOwnedOrThrow(3, 1).catch((e: unknown) => e);

      expect(missing).toBeInstanceOf(NotFoundException);
      expect(notOwned).toBeInstanceOf(NotFoundException);
      expect((missing as NotFoundException).getResponse()).toEqual((notOwned as NotFoundException).getResponse());
      expect((missing as NotFoundException).message).toBe('Pet not found');
    });
  });

  describe('calendar dates', () => {
    it.each(['2021-04-10', '2021-04-10T01:00:00', '2021-04-10T23:30:00', '2021-04-10T23:30:00-03:00', '2021-04-10T00:00:00Z'])(
      'should store the birthDate %p as 10 April 2021 and return it as YYYY-MM-DD',
      async (birthDate) => {
        const result = await service.create({ ...createDto, birthDate }, 7);

        expect(createdData().birthDate).toEqual(midnight('2021-04-10'));
        expect(result.birthDate).toBe('2021-04-10');
      },
    );

    it('should not add a medicalRecords key to a created pet', async () => {
      const result = await service.create(createDto, 7);

      expect(result).not.toHaveProperty('medicalRecords');
    });

    const rowWithRecords = () => ({
      id: 1,
      userId: 1,
      name: 'Lucky',
      birthDate: midnight('2021-04-10'),
      images: [],
      medicalRecords: [
        { id: 1, petId: 1, title: 'Rabies', date: midnight('2026-01-10'), nextDueDate: midnight('2027-01-10') },
        { id: 2, petId: 1, title: 'Checkup', date: midnight('0001-01-01'), nextDueDate: null },
      ],
    });

    it('should return the birthDate and every record date as YYYY-MM-DD from findAll', async () => {
      (prisma.pet.findMany as jest.Mock).mockResolvedValue([rowWithRecords()]);

      const [pet] = await service.findAll(1);

      expect(pet.birthDate).toBe('2021-04-10');
      expect(pet.medicalRecords?.map((r) => r.date)).toEqual(['2026-01-10', '0001-01-01']);
      expect(pet.medicalRecords?.map((r) => r.nextDueDate)).toEqual(['2027-01-10', null]);
    });

    it('should return the birthDate and every record date as YYYY-MM-DD from findOne', async () => {
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(rowWithRecords());

      const pet = await service.findOne(1, 1);

      expect(pet).toEqual({
        ...rowWithRecords(),
        birthDate: '2021-04-10',
        medicalRecords: [
          { id: 1, petId: 1, title: 'Rabies', date: '2026-01-10', nextDueDate: '2027-01-10' },
          { id: 2, petId: 1, title: 'Checkup', date: '0001-01-01', nextDueDate: null },
        ],
      });
    });

    it('should return the stored row unchanged from findOwnedOrThrow', async () => {
      const row = rowWithRecords();
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(row);

      await expect(service.findOwnedOrThrow(1, 1)).resolves.toBe(row);
      expect(row.birthDate).toEqual(midnight('2021-04-10'));
    });
  });

  describe('owner guard (defence in depth, a server bug: plain Error -> 500)', () => {
    const badUserIds = [undefined, null, NaN, '1', 1.5, 0, -1] as unknown as number[];

    it.each(badUserIds)('findAll should reject userId %p without querying', async (userId) => {
      await expect(service.findAll(userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));
      expect(prisma.pet.findMany).not.toHaveBeenCalled();
    });

    it.each(badUserIds)('findOwnedOrThrow should reject userId %p without querying', async (userId) => {
      await expect(service.findOwnedOrThrow(1, userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));
      expect(prisma.pet.findFirst).not.toHaveBeenCalled();
    });

    it.each(badUserIds)('findOne should reject userId %p without querying', async (userId) => {
      await expect(service.findOne(1, userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));
      expect(prisma.pet.findFirst).not.toHaveBeenCalled();
    });

    it.each(badUserIds)('create should reject userId %p without writing', async (userId) => {
      await expect(service.create(createDto, userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));
      expect(prisma.pet.create).not.toHaveBeenCalled();
    });
  });
});
