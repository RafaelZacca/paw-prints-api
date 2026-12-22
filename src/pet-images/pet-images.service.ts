import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PetsService } from '../pets/pets.service';
import { CreatePetImageDto } from './dto/create-pet-image.dto';
import { PetImage } from './entities/pet-image.entity';

@Injectable()
export class PetImagesService {
  constructor(
    private prisma: PrismaService,
    private petsService: PetsService,
  ) {}

  async create(createPetImageDto: CreatePetImageDto, petId: number, userId: number): Promise<PetImage> {
    // The pet id from the body is only trusted after this check: another user's pet and a missing pet both give 404.
    await this.petsService.findOwnedOrThrow(petId, userId);

    const imagesForPet = await this.prisma.petImage.findMany({
      where: { petId },
    });

    const isFirstImage = imagesForPet.length === 0;

    return this.prisma.petImage.create({
      data: {
        petId,
        imageBase64: createPetImageDto.imageBase64,
        isDefault: isFirstImage,
      },
    });
  }
}
