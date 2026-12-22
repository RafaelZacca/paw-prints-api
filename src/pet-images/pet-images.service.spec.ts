import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PetImagesService } from './pet-images.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { OWNER_ID_ERROR, PetsService } from '../pets/pets.service';
import { CreatePetImageDto } from './dto/create-pet-image.dto';

describe('PetImagesService', () => {
  let service: PetImagesService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PetImagesService,
        // The real PetsService, so the shared ownership check (and its owner id guard) really runs.
        PetsService,
        {
          provide: PrismaService,
          useValue: {
            pet: {
              findFirst: jest.fn(),
            },
            petImage: {
              findMany: jest.fn(),
              create: jest.fn(),
            },
          },
        },
      ],
    }).compile();

    service = module.get<PetImagesService>(PetImagesService);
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

    it('should set isDefault to true when it is the first image for the pet', async () => {
      const createDto: CreatePetImageDto = {
        petId: 1,
        imageBase64: 'base64-image-string',
      };

      // No existing images found
      (prisma.petImage.findMany as jest.Mock).mockResolvedValue([]);

      const expectedCreatedImage = {
        id: 1,
        petId: createDto.petId,
        imageBase64: createDto.imageBase64,
        isDefault: true,
      };

      (prisma.petImage.create as jest.Mock).mockResolvedValue(expectedCreatedImage);

      const result = await service.create(createDto, 1, 1);

      expect(prisma.pet.findFirst).toHaveBeenCalledWith({ where: { id: 1, userId: 1 }, include: undefined });

      expect(prisma.petImage.findMany).toHaveBeenCalledWith({
        where: { petId: createDto.petId },
      });

      expect(prisma.petImage.create).toHaveBeenCalledWith({
        data: {
          petId: createDto.petId,
          imageBase64: createDto.imageBase64,
          isDefault: true,
        },
      });

      expect(result).toEqual(expectedCreatedImage);
    });

    it('should set isDefault to false when there are already images for the pet', async () => {
      const createDto: CreatePetImageDto = {
        petId: 2,
        imageBase64: 'another-base64-string',
      };

      // Already has images
      (prisma.petImage.findMany as jest.Mock).mockResolvedValue([{ id: 99, petId: 2, imageBase64: 'some-other-image', isDefault: true }]);

      const expectedCreatedImage = {
        id: 2,
        petId: createDto.petId,
        imageBase64: createDto.imageBase64,
        isDefault: false,
      };

      (prisma.petImage.create as jest.Mock).mockResolvedValue(expectedCreatedImage);

      const result = await service.create(createDto, 2, 1);

      expect(prisma.pet.findFirst).toHaveBeenCalledWith({ where: { id: 2, userId: 1 }, include: undefined });

      expect(prisma.petImage.findMany).toHaveBeenCalledWith({
        where: { petId: createDto.petId },
      });

      expect(prisma.petImage.create).toHaveBeenCalledWith({
        data: {
          petId: createDto.petId,
          imageBase64: createDto.imageBase64,
          isDefault: false,
        },
      });

      expect(result).toEqual(expectedCreatedImage);
    });

    it('should throw NotFoundException without reading or writing images when the pet is missing or not owned (AC3)', async () => {
      (prisma.pet.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.create({ petId: 3, imageBase64: 'img' }, 3, 1)).rejects.toThrow(new NotFoundException('Pet not found'));

      expect(prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(prisma.petImage.create).not.toHaveBeenCalled();
    });

    it.each([undefined, 0, -1, 1.5, '1'] as unknown as number[])('should reject the owner id %p with a plain Error before any query (AC8)', async (userId) => {
      await expect(service.create({ petId: 1, imageBase64: 'img' }, 1, userId)).rejects.toThrow(new Error(OWNER_ID_ERROR));

      expect(prisma.pet.findFirst).not.toHaveBeenCalled();
      expect(prisma.petImage.findMany).not.toHaveBeenCalled();
      expect(prisma.petImage.create).not.toHaveBeenCalled();
    });

    it('should only write the validated petId, the image and isDefault, ignoring other body keys (AC6)', async () => {
      (prisma.petImage.findMany as jest.Mock).mockResolvedValue([]);
      const dto = { petId: 99, imageBase64: 'img', id: 424242, createdAt: '2000-01-01T00:00:00Z', pet: { connect: { id: 2 } } } as unknown as CreatePetImageDto;

      await service.create(dto, 1, 1);

      expect(prisma.petImage.findMany).toHaveBeenCalledWith({ where: { petId: 1 } });
      expect(prisma.petImage.create).toHaveBeenCalledWith({ data: { petId: 1, imageBase64: 'img', isDefault: true } });
    });
  });
});
