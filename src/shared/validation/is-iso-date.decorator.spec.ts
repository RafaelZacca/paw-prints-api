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
    expectRejected(value);
  });

  describe('storable range (UTC years 0000 to 9999)', () => {
    it.each([
      '9999-12-31T23:59:59Z',
      '9999-12-31T23:59:59.999Z',
      '9999-12-31T23:59:59+14:00',
      '0000-01T00:00Z',
      '0001-01T00:00:00+14:00',
      '0000-12T23:59:59-14:00',
    ])('should accept the edge %p', (value) => {
      expect(validate(value)).toHaveLength(0);
    });

    it.each(['9999-12-31T23:00:00-01:00', '9999-12-31T23:59:59.999-14:00', '0000-01T00:00:00+14:00', '0000-01T00:00:00.000+00:01'])(
      'should reject %p, whose UTC year is outside the range',
      (value) => {
        expectRejected(value);
      },
    );

    it.each(['+010000-01-01T00:00:00Z', '-000001-01-01T00:00:00Z', '+002023-01-01', '10000-01-01'])('should reject the expanded year %p', (value) => {
      expectRejected(value);
    });
  });

  describe('a date-time without an offset', () => {
    // It is read in the server's time zone, so the verdict must follow the UTC year of that reading wherever the tests run.
    it.each(['9999-12-31T23:59:59', '0000-01T00:00'])('should judge %p by its UTC year in the current time zone', (value) => {
      const utcYear = new Date(value).getUTCFullYear();

      if (utcYear >= 0 && utcYear <= 9999) {
        expect(validate(value)).toHaveLength(0);
      } else {
        expectRejected(value);
      }
    });

    it('should accept 9999-12-31T00:00:00 in every time zone', () => {
      expect(validate('9999-12-31T00:00:00')).toHaveLength(0);
    });
  });
});

function expectRejected(value: unknown) {
  const errors = validate(value);

  expect(errors).toHaveLength(1);
  expect(errors[0].constraints).toEqual({ isIsoDate: 'date must be an ISO 8601 date' });
}
