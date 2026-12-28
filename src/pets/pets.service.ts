import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CreatePetDto } from './dto/create-pet.dto';
import { Pet, PetWithRelations, toPet } from './entities/pet.entity';
import { PetGender, PetTypes, Prisma } from '../generated/prisma/client';
import { parseCalendarDate } from '../shared/dates/calendar-date';

export const OWNER_ID_ERROR = 'PetsService: owner id must be a positive integer';

@Injectable()
export class PetsService {
  constructor(private prisma: PrismaService) {}

  async create(createPetDto: CreatePetDto, userId: number): Promise<Pet> {
    this.assertUserId(userId);
    // Only the DTO's own fields are copied: the owner comes from the token, and any other key in the body
    // (userId, id, createdAt, ...) never reaches Prisma.
    const data: Prisma.PetUncheckedCreateInput = {
      name: createPetDto.name,
      description: createPetDto.description,
      breed: createPetDto.breed,
      location: createPetDto.location,
      birthDate: parseCalendarDate(createPetDto.birthDate),
      gender: createPetDto.gender.toUpperCase() as PetGender,
      type: createPetDto.type.toUpperCase() as PetTypes,
      userId,
    };
    const created = await this.prisma.pet.create({
      data,
    });
    return toPet(created);
  }

  async findAll(userId: number): Promise<Pet[]> {
    this.assertUserId(userId);
    const rows = await this.prisma.pet.findMany({
      where: { userId },
      include: { images: true, medicalRecords: true },
    });
    return rows.map(toPet);
  }

  async findOne(id: number, userId: number): Promise<Pet> {
    return toPet(await this.findOwnedOrThrow(id, userId, { images: true, medicalRecords: true }));
  }

  /**
   * Shared ownership check (reused by PPA-002): returns the pet only if it belongs to `userId`.
   * A missing pet and another user's pet both throw the same 404 on purpose, so ids can't be enumerated.
   * It returns the row as stored; `findOne` turns it into the response.
   */
  async findOwnedOrThrow(id: number, userId: number, include?: Prisma.PetInclude): Promise<PetWithRelations> {
    this.assertUserId(userId);
    const pet = await this.prisma.pet.findFirst({ where: { id, userId }, include });
    if (!pet) {
      throw new NotFoundException('Pet not found');
    }
    return pet;
  }

  /**
   * Defence in depth: Prisma drops `undefined` from a `where`, so a missing owner would silently mean "every user's pets".
   * JwtStrategy already rejects tokens without a valid userId (401), so reaching this means a server bug (e.g. a caller
   * passing the wrong field). It throws a plain Error on purpose: Nest logs it and answers 500, instead of a 401 that
   * would blame the client's credentials. Either way it fails closed.
   */
  private assertUserId(userId: number): void {
    if (!Number.isInteger(userId) || userId < 1) {
      throw new Error(OWNER_ID_ERROR);
    }
  }
}
