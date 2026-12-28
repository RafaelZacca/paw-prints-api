import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { PetsService } from '../pets/pets.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { MedicalRecord, toMedicalRecord } from './entities/medical-record.entity';
import { MedicalRecordTypes, Prisma } from '../generated/prisma/client';
import { parseCalendarDate } from '../shared/dates/calendar-date';

@Injectable()
export class MedicalRecordsService {
  constructor(
    private prisma: PrismaService,
    private petsService: PetsService,
  ) {}

  async create(createMedicalRecordDto: CreateMedicalRecordDto, petId: number, userId: number): Promise<MedicalRecord> {
    // The pet id from the body is only trusted after this check: another user's pet and a missing pet both give 404.
    await this.petsService.findOwnedOrThrow(petId, userId);

    // Only the DTO's own fields are copied: any other key in the body (id, createdAt, pet, ...) never reaches Prisma.
    const data: Prisma.MedicalRecordUncheckedCreateInput = {
      petId,
      title: createMedicalRecordDto.title,
      type: createMedicalRecordDto.type.toUpperCase() as MedicalRecordTypes,
      description: createMedicalRecordDto.description,
      imageBase64: createMedicalRecordDto.imageBase64,
      date: parseCalendarDate(createMedicalRecordDto.date),
      nextDueDate: createMedicalRecordDto.nextDueDate ? parseCalendarDate(createMedicalRecordDto.nextDueDate) : null,
    };
    const created = await this.prisma.medicalRecord.create({
      data,
    });
    return toMedicalRecord(created);
  }
}
