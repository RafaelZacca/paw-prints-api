import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { MedicalRecordsService } from './medical-records.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { OWNER_ID_ERROR, PetsService } from '../pets/pets.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { MedicalRecordTypes } from '../generated/prisma/client';

describe('MedicalRecordsService', () => {
  let service: MedicalRecordsService;
  let prisma: PrismaService;

  const createDto: CreateMedicalRecordDto = {
    petId: 1,
    title: 'Cold vaccine',
    type: 'vaccine' as MedicalRecordTypes,
    description: 'A regular cold vaccine',
    imageBase64: 'base64-image-string',
    date: '2025-03-10',
  };

  // A `date` column comes back from Prisma as UTC midnight of the stored date.
  const midnight = (date: string) => new Date(`${date}T00:00:00.000Z`);
  const createdData = () => (prisma.medicalRecord.create as jest.Mock).mock.calls[0][0].data as Record<string, unknown>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MedicalRecordsService,
        // The real PetsService, so the shared ownership check (and its owner id guard) really runs.
        PetsService,
        {
          provide: PrismaService,
          useValue: {
            pet: {
              findFirst: jest.fn(),
            },
            medicalRecord: {
              // Like Prisma, the created row is returned with its id.
              create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ ...data, id: 1 })),
            },
          },
        },
      ],
    }).compile();

    service = module.get<MedicalRecordsService>(MedicalRecordsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    beforeEach(() => {
      (prisma.pet.findFirst as jest.Mock).mockImplementation(({ where }: { where: { id: number; userId: number } }) =>
        Promise.resolve({ id: where.id, userId: 1 }),
      );
    });

    it('should check ownership, then call Prisma medicalRecord.create with the explicit fields and an upper-cased type', async () => {
      const createdRow = { id: 1, ...createDto, type: MedicalRecordTypes.VACCINE, date: midnight('2025-03-10'), nextDueDate: null };

      (prisma.medicalRecord.create as jest.Mock).mockResolvedValue(createdRow);

      const result = await service.create(createDto, 1, 1);

      expect(prisma.pet.findFirst).toHaveBeenCalledWith({ where: { id: 1, userId: 1 }, include: undefined });
      expect(prisma.medicalRecord.create).toHaveBeenCalledWith({
        data: {
          petId: 1,
          title: 'Cold vaccine',
          type: MedicalRecordTypes.VACCINE,
          description: 'A regular cold vaccine',
          imageBase64: 'base64-image-string',
          date: midnight('2025-03-10'),
          nextDueDate: null,
        },
      });

      expect(result).toEqual({ ...createdRow, date: '2025-03-10' });
    });

    it.each(['2026-01-10', '2026-01-10T01:00:00', '2026-01-10T23:30:00', '2026-01-10T23:30:00-03:00', '2026-01-10T00:00:00Z'])(
      'should store the date %p as 10 January 2026 and return it as YYYY-MM-DD',
      async (date) => {
        const result = await service.create({ ...createDto, date }, 1, 1);

        expect(createdData().date).toEqual(midnight('2026-01-10'));
        expect(result.date).toBe('2026-01-10');
      },
    );

    it('should store the nextDueDate 2027-01-10 as UTC midnight and return it as YYYY-MM-DD', async () => {
      const result = await service.create({ ...createDto, nextDueDate: '2027-01-10' }, 1, 1);

      expect(createdData().nextDueDate).toEqual(midnight('2027-01-10'));
      expect(result.nextDueDate).toBe('2027-01-10');
    });

    it.each(['2027-01-10T01:00:00', '2027-01-10T23:30:00-03:00', '2027-01-10T00:00:00Z'])(
      'should store the nextDueDate %p as 10 January 2027 and return it as YYYY-MM-DD',
      async (nextDueDate) => {
        const result = await service.create({ ...createDto, nextDueDate }, 1, 1);

        expect(createdData().nextDueDate).toEqual(midnight('2027-01-10'));
        expect(result.nextDueDate).toBe('2027-01-10');
      },
    );

    it.each([
      ['omitted', undefined],
      ['null', null],
    ])('should store and return a null nextDueDate when it is %s', async (_label, nextDueDate) => {
      const result = await service.create({ ...createDto, nextDueDate }, 1, 1);

      expect(createdData()).toHaveProperty('nextDueDate', null);
      expect(result).toHaveProperty('nextDueDate', null);
    });

    it('should return a null nextDueDate for a row that has no nextDueDate key', async () => {
      (prisma.medicalRecord.create as jest.Mock).mockResolvedValue({ id: 1, ...createDto, type: MedicalRecordTypes.VACCINE, date: midnight('2025-03-10') });

      const result = await service.create(createDto, 1, 1);

      expect(result).toHaveProperty('nextDueDate', null);
    });

    it('should throw NotFoundException without writing when the pet is missing or not owned (AC4)', async () => {
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.create(createDto, 3, 1)).rejects.toThrow(new NotFoundException('Pet not found'));

      expect(prisma.medicalRecord.create).not.toHaveBeenCalled();
    });

    it.each([undefined, 0, -1, 1.5, '1'] as unknown as number[])('should reject the owner id %p with a plain Error before any query (AC8)', async (userId) => {
      await expect(service.create(createDto, 1, userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));

      expect(prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(prisma.medicalRecord.create).not.toHaveBeenCalled();
    });

    it('should not pass unknown body keys such as id, createdAt or pet to Prisma and should use the validated petId (AC6)', async () => {
      const dto = { ...createDto, petId: 99, id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: 2 } } } as unknown as CreateMedicalRecordDto;

      await service.create(dto, 1, 1);

      expect(Object.keys(createdData()).sort()).toEqual(['date', 'description', 'imageBase64', 'nextDueDate', 'petId', 'title', 'type']);
      expect(createdData().petId).toBe(1);
    });
  });
});
