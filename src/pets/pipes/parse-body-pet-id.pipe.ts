import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { MAX_PET_ID } from './parse-pet-id.pipe';

/**
 * Parses the `petId` field of a request body. A missing value, anything that isn't a whole number and ids outside
 * 1..MAX_PET_ID are rejected with 400, so they never reach Prisma (which would fail with a 500).
 * Whole-number strings such as "5" are accepted for now, as the medical-records route always did (PPA-003 may tighten it).
 */
@Injectable()
export class ParseBodyPetIdPipe implements PipeTransform<unknown, number> {
  transform(value: unknown): number {
    if (value === undefined || value === null) {
      throw new BadRequestException('Validation failed (petId is required)');
    }

    let id: number;
    if (typeof value === 'number' && Number.isInteger(value)) {
      id = value;
    } else if (typeof value === 'string' && /^-?\d+$/.test(value)) {
      id = Number(value);
    } else {
      throw new BadRequestException('Validation failed (petId must be an integer)');
    }

    if (id < 1 || id > MAX_PET_ID) {
      throw new BadRequestException(`Validation failed (petId must be between 1 and ${MAX_PET_ID})`);
    }
    return id;
  }
}
