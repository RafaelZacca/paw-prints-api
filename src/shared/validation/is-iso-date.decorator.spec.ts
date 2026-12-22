import { validateSync } from 'class-validator';
import { IsIsoDate } from './is-iso-date.decorator';

class Sample {
  @IsIsoDate()
  date: unknown;
}

function validate(value: unknown) {
  const sample = new Sample();
  sample.date = value;
  return validateSync(sample);
}

describe('IsIsoDate', () => {
  it.each(['2023-01-01', '2023-01-01T00:00:00', '2024-05-01T10:00:00Z', '2024-05-01T10:00:00.000Z', '2024-05-01T10:00:00-03:00'])(
    'should accept %p',
    (value) => {
      expect(validate(value)).toHaveLength(0);
    },
  );

  it.each(['not-a-date', '31/12/2020', '2023-02-30', '2023-W01', '20230101', '', 123, null, undefined, {}, []])('should reject %p', (value) => {
    const errors = validate(value);

    expect(errors).toHaveLength(1);
    expect(errors[0].constraints).toEqual({ isIsoDate: 'date must be an ISO 8601 date' });
  });
});
