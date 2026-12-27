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
    date: new Date('2025-03-10').toISOString(),
  };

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
              create: jest.fn(),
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
      const expectedCreatedRecord = { id: 1, ...createDto, type: MedicalRecordTypes.VACCINE };

      (prisma.medicalRecord.create as jest.Mock).mockResolvedValue(expectedCreatedRecord);

      const result = await service.create(createDto, 1, 1);

      expect(prisma.pet.findFirst).toHaveBeenCalledWith({ where: { id: 1, userId: 1 }, include: undefined });
      expect(prisma.medicalRecord.create).toHaveBeenCalledWith({
        data: {
          petId: 1,
          title: 'Cold vaccine',
          type: MedicalRecordTypes.VACCINE,
          description: 'A regular cold vaccine',
          imageBase64: 'base64-image-string',
          date: createDto.date,
        },
      });

      expect(result).toEqual(expectedCreatedRecord);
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

      expect(Object.keys(createdData()).sort()).toEqual(['date', 'description', 'imageBase64', 'petId', 'title', 'type']);
      expect(createdData().petId).toBe(1);
    });
  });
});
