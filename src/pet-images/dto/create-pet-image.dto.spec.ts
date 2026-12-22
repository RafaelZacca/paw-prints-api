import { BadRequestException } from '@nestjs/common';
import { MAX_PET_ID } from '../../pets/pipes/parse-pet-id.pipe';
import { createValidationPipe } from '../../shared/validation/global-validation';
import { CreatePetImageDto } from './create-pet-image.dto';

describe('CreatePetImageDto', () => {
  const pipe = createValidationPipe();
  const validate = (body: unknown) => pipe.transform(body, { type: 'body', metatype: CreatePetImageDto });
  const imageBase64 = 'data:image/png;base64,AAA';

  it.each([1, 42, MAX_PET_ID, 1e3])('should accept the petId %p', async (petId) => {
    await expect(validate({ petId, imageBase64 })).resolves.toEqual({ petId, imageBase64 });
  });

  it('should strip keys that are not in the dto', async () => {
    const result = await validate({ petId: 1, imageBase64, id: 424242, isDefault: false, pet: { connect: { id: 2 } }, foo: 'bar' });

    expect(result).toEqual({ petId: 1, imageBase64 });
  });

  it.each([undefined, null])('should reject a missing petId (%p) with 400', async (petId) => {
    await expect(validate({ petId, imageBase64 })).rejects.toThrow(new BadRequestException('Validation failed (petId is required)'));
  });

  it.each(['abc', 1.5, '1.5', '', '5', '007', '1e3', '+5', String(MAX_PET_ID), true, {}, []])(
    'should reject the non-integer petId %p with 400',
    async (petId) => {
      await expect(validate({ petId, imageBase64 })).rejects.toThrow(new BadRequestException('Validation failed (petId must be an integer)'));
    },
  );

  it.each([0, -1, MAX_PET_ID + 1, 99999999999])('should reject the out-of-range petId %p with 400', async (petId) => {
    await expect(validate({ petId, imageBase64 })).rejects.toThrow(new BadRequestException(`Validation failed (petId must be between 1 and ${MAX_PET_ID})`));
  });

  it.each([undefined, null, ''])('should reject a missing imageBase64 (%p) with 400', async (value) => {
    await expect(validate({ petId: 1, imageBase64: value })).rejects.toThrow(new BadRequestException('Validation failed (imageBase64 is required)'));
  });

  it('should reject a non-string imageBase64 with 400', async () => {
    await expect(validate({ petId: 1, imageBase64: 5 })).rejects.toThrow(new BadRequestException('Validation failed (imageBase64 must be a string)'));
  });

  it.each(['\u0000', 'AAA\u0000', '\ud800'])('should reject an imageBase64 the database cannot store (%p) with 400', async (value) => {
    await expect(validate({ petId: 1, imageBase64: value })).rejects.toThrow(
      new BadRequestException('Validation failed (imageBase64 contains invalid characters)'),
    );
  });

  it('should report both fields of an empty body in dto order', async () => {
    await expect(validate({})).rejects.toThrow(new BadRequestException('Validation failed (petId is required; imageBase64 is required)'));
  });
});
