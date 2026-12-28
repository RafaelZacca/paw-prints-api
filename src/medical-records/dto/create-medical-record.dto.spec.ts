import { BadRequestException } from '@nestjs/common';
import { createValidationPipe } from '../../shared/validation/global-validation';
import { CreateMedicalRecordDto } from './create-medical-record.dto';

describe('CreateMedicalRecordDto', () => {
  const pipe = createValidationPipe();
  const validate = (body: unknown) => pipe.transform(body, { type: 'body', metatype: CreateMedicalRecordDto });
  const body = { petId: 1, title: 'Rabies', type: 'VACCINE', description: 'Yearly shot', date: '2026-01-10' };
  const failed = (violations: string) => new BadRequestException(`Validation failed (${violations})`);

  describe('nextDueDate', () => {
    it.each(['2027-01-10', null])('should accept the nextDueDate %p', async (nextDueDate) => {
      await expect(validate({ ...body, nextDueDate })).resolves.toEqual({ ...body, nextDueDate });
    });

    it('should accept a body without nextDueDate', async () => {
      await expect(validate(body)).resolves.toEqual(body);
    });

    it('should strip keys that are not in the dto', async () => {
      await expect(validate({ ...body, nextDueDate: '2027-01-10', foo: 'bar' })).resolves.toEqual({ ...body, nextDueDate: '2027-01-10' });
    });

    it('should accept a nextDueDate on the same day as date', async () => {
      await expect(validate({ ...body, nextDueDate: '2026-01-10' })).resolves.toEqual({ ...body, nextDueDate: '2026-01-10' });
    });

    it('should reject a nextDueDate before date with 400', async () => {
      await expect(validate({ ...body, nextDueDate: '2026-01-09' })).rejects.toThrow(failed('nextDueDate must not be before date'));
    });

    it.each(['', '2027-02-30', '10/01/2027', '0000-01-01', '10000-01-01'])('should reject the invalid nextDueDate %p with 400', async (nextDueDate) => {
      await expect(validate({ ...body, nextDueDate })).rejects.toThrow(failed('nextDueDate must be an ISO 8601 date'));
    });

    it('should reject a non-string nextDueDate with 400', async () => {
      await expect(validate({ ...body, nextDueDate: 20270110 })).rejects.toThrow(failed('nextDueDate must be a string'));
    });

    it('should reject a nextDueDate the database cannot store with 400', async () => {
      await expect(validate({ ...body, nextDueDate: '\u0000' })).rejects.toThrow(failed('nextDueDate contains invalid characters'));
    });
  });

  describe('an invalid date with a well-formed nextDueDate', () => {
    it.each([
      [undefined, '2026-01-09', 'date is required'],
      [undefined, '2027-01-10', 'date is required'],
      ['', '2027-01-10', 'date is required'],
      ['not-a-date', '2027-01-10', 'date must be an ISO 8601 date'],
      ['2026-02-30', '2026-01-09', 'date must be an ISO 8601 date'],
      [20260110, '2027-01-10', 'date must be a string'],
    ])('should report only the date violation for date %p and nextDueDate %p', async (date, nextDueDate, violation) => {
      await expect(validate({ ...body, date, nextDueDate })).rejects.toThrow(failed(violation));
    });
  });

  it('should report both invalid dates in dto order', async () => {
    await expect(validate({ ...body, date: 'x', nextDueDate: '' })).rejects.toThrow(
      failed('date must be an ISO 8601 date; nextDueDate must be an ISO 8601 date'),
    );
  });
});
