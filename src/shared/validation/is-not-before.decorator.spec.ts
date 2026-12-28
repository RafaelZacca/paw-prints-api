import { validateSync } from 'class-validator';
import { IsIsoDate } from './is-iso-date.decorator';
import { IsNotBefore } from './is-not-before.decorator';

class Sample {
  @IsIsoDate()
  date: unknown;

  @IsIsoDate()
  @IsNotBefore('date')
  next: unknown;
}

function validate(date: unknown, next: unknown) {
  const sample = new Sample();
  sample.date = date;
  sample.next = next;
  return validateSync(sample);
}

function constraintsOf(date: unknown, next: unknown) {
  return validate(date, next).find((error) => error.property === 'next')?.constraints ?? {};
}

describe('IsNotBefore', () => {
  it.each([
    ['2026-01-10', '2027-01-10'],
    ['2026-01-10', '2026-01-10'],
    // The same written day, even where the instants would order the other way.
    ['2026-01-10T23:00:00', '2026-01-10T01:00:00-03:00'],
    ['2026-01-10T23:00:00Z', '2026-01-10T00:30:00+14:00'],
    ['0001-01-01', '9999-12-31'],
  ])('should accept date %p with next %p', (date, next) => {
    expect(validate(date, next)).toHaveLength(0);
  });

  it.each([
    ['2026-01-10', '2026-01-09'],
    // An earlier written day that is a later instant.
    ['2026-01-10T00:00:00+14:00', '2026-01-09T23:00:00-12:00'],
    ['9999-12-31', '0001-01-01'],
  ])('should reject date %p with next %p', (date, next) => {
    const errors = validate(date, next);

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('next');
    expect(errors[0].constraints).toEqual({ isNotBefore: 'next must not be before date' });
  });

  it.each([undefined, null, '', '2027-02-30', 20270110])('should skip the comparison when next is %p', (next) => {
    expect(constraintsOf('2026-01-10', next)).not.toHaveProperty('isNotBefore');
  });

  it.each([undefined, null, '', 'not-a-date', '2026-02-30'])('should skip the comparison when date is %p', (date) => {
    expect(constraintsOf(date, '2026-01-09')).not.toHaveProperty('isNotBefore');
  });
});
