import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PetsController } from './pets.controller';
import { PetsService } from './pets.service';
import { CreatePetDto } from './dto/create-pet.dto';
import { AuthGuard } from '@nestjs/passport';
import { PetGender, PetTypes } from '../generated/prisma/client';

describe('PetsController', () => {
  let controller: PetsController;
  let service: PetsService;

  const req = { user: { userId: 1, email: 'a@test.dev' } };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PetsController],
      providers: [
        {
          provide: PetsService,
          useValue: {
            create: jest.fn(),
            findAll: jest.fn(),
            findOne: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(AuthGuard('jwt'))
      .useValue({ canActivate: () => true }) // ✅ Bypass AuthGuard
      .compile();

    controller = module.get<PetsController>(PetsController);
    service = module.get<PetsService>(PetsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should call PetsService.create with the dto and the token user id (AC5/AC6)', async () => {
      const createDto: CreatePetDto = {
        name: 'Lucky',
        description: 'A friendly dog',
        type: PetTypes.DOG,
        breed: 'Labradoodle',
        birthDate: '2022-05-01',
        gender: PetGender.MALE,
        location: 'Salta Capital, Salta',
      };

      const expectedCreatedPet = { id: 1, ...createDto, userId: 1 };

      (service.create as jest.Mock).mockResolvedValue(expectedCreatedPet);

      const result = await controller.create(createDto, req);

      expect(service.create).toHaveBeenCalledWith(createDto, 1);
      expect(result).toEqual(expectedCreatedPet);
    });
  });

  describe('findAll', () => {
    it('should call PetsService.findAll with the token user id (AC1)', async () => {
      const expectedPets = [
        { id: 1, name: 'Lucky', type: PetTypes.DOG },
        { id: 2, name: 'Max', type: PetTypes.CAT },
      ];

      (service.findAll as jest.Mock).mockResolvedValue(expectedPets);

      const result = await controller.findAll(req);

      expect(service.findAll).toHaveBeenCalledWith(1);
      expect(result).toEqual(expectedPets);
    });
  });

  describe('findOne', () => {
    it('should call PetsService.findOne with the id and the token user id (AC2)', async () => {
      const expectedPet = { id: 1, name: 'Lucky', type: PetTypes.DOG };

      (service.findOne as jest.Mock).mockResolvedValue(expectedPet);

      const result = await controller.findOne(1, req);

      expect(service.findOne).toHaveBeenCalledWith(1, 1);
      expect(result).toEqual(expectedPet);
    });

    it('should propagate NotFoundException from the service (AC3)', async () => {
      (service.findOne as jest.Mock).mockRejectedValue(new NotFoundException('Pet not found'));

      await expect(controller.findOne(3, req)).rejects.toThrow(NotFoundException);
    });
  });
});
