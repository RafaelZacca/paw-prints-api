import { MedicalRecord as MedicalRecordRow, Pet as PetRow, PetGender, PetImage as PetImageRow, PetTypes } from '../../generated/prisma/client';
import { MedicalRecord, toMedicalRecord } from '../../medical-records/entities/medical-record.entity';
import { PetImage } from '../../pet-images/entities/pet-image.entity';
import { formatCalendarDate } from '../../shared/dates/calendar-date';

export class Pet {
  id: number;
  name: string;
  type: PetTypes;
  breed: string;
  /** Calendar date, `YYYY-MM-DD`. */
  birthDate: string;
  gender: PetGender;
  location: string;
  medicalRecords?: MedicalRecord[];
  images?: PetImage[];
}

/** A pet row as Prisma returns it, with the relations a query included. */
export type PetWithRelations = PetRow & { images?: PetImageRow[]; medicalRecords?: MedicalRecordRow[] };

/**
 * The pet as the API returns it: every column as stored, with `birthDate` and each record's `date` as `YYYY-MM-DD`.
 * `medicalRecords` is only present when the query included it.
 */
export function toPet(row: PetWithRelations): Pet {
  const { medicalRecords, ...pet } = row;
  return {
    ...pet,
    birthDate: formatCalendarDate(row.birthDate),
    ...(medicalRecords ? { medicalRecords: medicalRecords.map(toMedicalRecord) } : {}),
  };
}
