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

  it.each([
    'not-a-date',
    '31/12/2020',
    '10/04/2021',
    '2023-02-30',
    '2021-02-30',
    '2021-13-01',
    '2023-W01',
    '20230101',
    '',
    123,
    20210410,
    null,
    undefined,
    {},
    [],
  ])('should reject %p', (value) => {
    expectRejected(value);
  });

  describe('calendar forms only', () => {
    it.each([
      // What ion-datetime sends from the mobile app.
      '2023-01-01T00:00:00',
      '2023-01-01T10:00',
      '2023-01-01T10:00Z',
      '2023-01-01T10:00+05:30',
      '2023-01-01T10:00:00.1Z',
      '2023-01-01T10:00:00.12',
      '2023-01-01T10:00:00.123-03:00',
      '2023-12-31T23:59:59Z',
      '2024-02-29',
      '2000-02-29',
      // A leap day in years 0001 to 0099, which `Date.UTC()` and `new Date(y, m)` would read as 1901 to 1999.
      '0004-02-29',
    ])('should accept %p', (value) => {
      expect(validate(value)).toHaveLength(0);
    });

    it.each([
      // Signed and expanded years, which `new Date()` stores as a different year.
      '-2023-01-01',
      '+2023-01-01',
      '-1000-01-01',
      '+002023-01-01T00:00:00Z',
      // Ordinal and week dates.
      '0000-001',
      '2023-001',
      '2023-W01',
      '2023-W01-1',
      // Basic format without separators.
      '20230101T100000Z',
      '2023-01-01T10:00:00+0300',
      // Reduced precision.
      '2023',
      '9999-12',
      '0000-01T00:00Z',
      // Times and offsets out of range or in other forms.
      '2023-01-01T24:00',
      '2023-01-01T24:00:00',
      '2023-01-01T23:60',
      '2023-01-01T23:59:60',
      '2023-01-01T10:00:00.1234Z',
      '2023-01-01T10:00:00+03',
      '2023-01-01T10:00:00+24:00',
      '2023-01-01T10:00:00+03:60',
      '2023-01-01T10',
      '2023-01-01 10:00:00',
      '2023-01-01t10:00:00z',
      '2023-01-01T10:00:00z',
      ' 2023-01-01',
      '2023-01-01\n',
      // Dates that don't exist.
      '2023-02-29',
      '1900-02-29',
      '2023-04-31',
      '2023-13-01',
      '2023-00-10',
      '2023-01-00',
      '2023-01-32',
      '0050-02-30',
      '0100-02-29',
    ])('should reject %p', (value) => {
      expectRejected(value);
    });
  });

  describe('allowed years (0001 to 9999, as written)', () => {
    // The time and offset never move the date to another year: only the written date is checked and stored.
    it.each([
      '0001-01-01',
      '0004-02-29',
      '0099-12-31',
      '9999-12-31',
      '9999-12-31T23:59:59',
      '9999-12-31T23:59:59Z',
      '9999-12-31T23:59:59+14:00',
      '9999-12-31T23:00:00-01:00',
      '9999-12-31T23:59:59.999-14:00',
      '0001-01-01T00:00:00+14:00',
    ])('should accept the edge %p', (value) => {
      expect(validate(value)).toHaveLength(0);
    });

    it.each(['0000-01-01', '0000-02-29', '0000-01-01T00:00Z', '0000-12-31T23:59:59-14:00', '0000-01-01T00:00:00+14:00', '0000-01-01T00:00:00.000+00:01'])(
      'should reject %p, in year 0000',
      (value) => {
        expectRejected(value);
      },
    );

    it.each(['+010000-01-01T00:00:00Z', '-000001-01-01T00:00:00Z', '+002023-01-01', '10000-01-01'])('should reject the expanded year %p', (value) => {
      expectRejected(value);
    });
  });
});

function expectRejected(value: unknown) {
  const errors = validate(value);

  expect(errors).toHaveLength(1);
  expect(errors[0].constraints).toEqual({ isIsoDate: 'date must be an ISO 8601 date' });
}
