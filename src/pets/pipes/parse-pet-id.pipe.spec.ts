import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { MAX_PET_ID, ParsePetIdPipe } from './parse-pet-id.pipe';

describe('ParsePetIdPipe', () => {
  const pipe = new ParsePetIdPipe();
  const metadata: ArgumentMetadata = { type: 'param', data: 'id' };

  it.each([
    ['1', 1],
    ['42', 42],
    [String(MAX_PET_ID), MAX_PET_ID],
  ])('should parse %p to %p', async (value, expected) => {
    await expect(pipe.transform(value, metadata)).resolves.toBe(expected);
  });

  it.each(['abc', '1.5', '', '12abc'])('should reject the non-numeric id %p with 400 (AC4)', async (value) => {
    await expect(pipe.transform(value, metadata)).rejects.toThrow(BadRequestException);
  });

  it.each(['0', '-1', String(MAX_PET_ID + 1), '99999999999', '99999999999999999999999'])('should reject the out-of-range id %p with 400', async (value) => {
    await expect(pipe.transform(value, metadata)).rejects.toThrow(new BadRequestException(`Validation failed (id must be between 1 and ${MAX_PET_ID})`));
  });
});
