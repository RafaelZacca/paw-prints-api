import { ArgumentMetadata, BadRequestException, Injectable, ParseIntPipe, PipeTransform } from '@nestjs/common';

/** Largest value a Postgres `int4` (Prisma `Int`) column can hold. */
export const MAX_PET_ID = 2147483647;

/**
 * Parses the `:id` route param of a pet. Non-numeric values and ids outside 1..MAX_PET_ID
 * are rejected with 400, so they never reach Prisma (which would fail with a 500).
 */
@Injectable()
export class ParsePetIdPipe implements PipeTransform<string, Promise<number>> {
  private readonly parseInt = new ParseIntPipe();

  async transform(value: string, metadata: ArgumentMetadata): Promise<number> {
    const id = await this.parseInt.transform(value, metadata);
    if (id < 1 || id > MAX_PET_ID) {
      throw new BadRequestException(`Validation failed (id must be between 1 and ${MAX_PET_ID})`);
    }
    return id;
  }
}
