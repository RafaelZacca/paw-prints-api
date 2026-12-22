import { BadRequestException } from '@nestjs/common';
import { MAX_PET_ID } from './parse-pet-id.pipe';
import { ParseBodyPetIdPipe } from './parse-body-pet-id.pipe';

describe('ParseBodyPetIdPipe', () => {
  const pipe = new ParseBodyPetIdPipe();

  it.each([
    [1, 1],
    [42, 42],
    ['5', 5],
    [MAX_PET_ID, MAX_PET_ID],
    [String(MAX_PET_ID), MAX_PET_ID],
  ])('should parse %p to %p', (value, expected) => {
    expect(pipe.transform(value)).toBe(expected);
  });

  it.each([undefined, null])('should reject a missing petId (%p) with 400', (value) => {
    expect(() => pipe.transform(value)).toThrow(new BadRequestException('Validation failed (petId is required)'));
  });

  it.each(['abc', 1.5, '1.5', '', '12abc', ' 5', '1e3', '+5', true, {}, []])('should reject the non-integer petId %p with 400', (value) => {
    expect(() => pipe.transform(value)).toThrow(new BadRequestException('Validation failed (petId must be an integer)'));
  });

  it.each([0, -1, '0', '-1', MAX_PET_ID + 1, 99999999999, '99999999999', '99999999999999999999999'])(
    'should reject the out-of-range petId %p with 400',
    (value) => {
      expect(() => pipe.transform(value)).toThrow(new BadRequestException(`Validation failed (petId must be between 1 and ${MAX_PET_ID})`));
    },
  );
});
