import { isISO8601, ValidateBy, ValidationOptions } from 'class-validator';

export const IS_ISO_DATE = 'isIsoDate';

/**
 * The UTC years the services can store. Outside them `toISOString()` switches to the expanded `±YYYYYY` form,
 * which Prisma rejects, so `9999-12-31T23:00:00-01:00` (year 10000 in UTC) would otherwise end in a 500.
 */
const MIN_UTC_YEAR = 0;
const MAX_UTC_YEAR = 9999;

function isStorableInstant(value: string): boolean {
  // NaN for an unparseable value, so both comparisons fail.
  const year = new Date(value).getUTCFullYear();
  return year >= MIN_UTC_YEAR && year <= MAX_UTC_YEAR;
}

/**
 * Checks that the value is an ISO 8601 date or date-time string that `new Date()` can also parse, and whose instant
 * falls in UTC years 0000 to 9999.
 * `isISO8601` alone accepts forms such as `2023-W01` or `20230101`, which `new Date()` turns into an invalid date.
 * A date-time without an offset is read in the server's time zone, so whether `9999-12-31T23:59:59` fits depends on it.
 */
export function IsIsoDate(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_ISO_DATE,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isISO8601(value, { strict: true }) && isStorableInstant(value),
        defaultMessage: () => '$property must be an ISO 8601 date',
      },
    },
    validationOptions,
  );
}
