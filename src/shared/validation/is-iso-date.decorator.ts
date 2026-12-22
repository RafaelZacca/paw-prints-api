import { ValidateBy, ValidationOptions } from 'class-validator';

export const IS_ISO_DATE = 'isIsoDate';

/**
 * The calendar forms clients send: `YYYY-MM-DD`, optionally followed by `THH:mm`, `:ss`, `.sss` (1 to 3 digits) and
 * `Z` or `±HH:mm`. Signed or expanded years, ordinal dates (`2023-001`), week dates (`2023-W01`) and the basic format
 * without separators are left out on purpose: `new Date()` reads some of them as a different date
 * (`-2023-01-01` becomes 2023-01-01, `0000-001` becomes 2000-01-01), which would be stored without any error.
 */
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/;

/**
 * The UTC years the services can store. Outside them `toISOString()` switches to the expanded `±YYYYYY` form,
 * which Prisma rejects, so `9999-12-31T23:00:00-01:00` (year 10000 in UTC) would otherwise end in a 500.
 */
const MIN_UTC_YEAR = 0;
const MAX_UTC_YEAR = 9999;

function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one; UTC keeps the server's time zone out of it.
  const date = new Date(0);
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

function isCalendarDate(value: string): boolean {
  const match = CALENDAR_DATE.exec(value);
  if (!match) {
    return false;
  }

  // Missing time or offset parts become 0, which passes their checks.
  const [year, month, day, hour, minute, second, offsetHour, offsetMinute] = match.slice(1).map((part) => Number(part ?? 0));

  // Hour 24 is rejected: `new Date()` would roll `T24:00` over to the next day.
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month) &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    offsetHour <= 23 &&
    offsetMinute <= 59
  );
}

function isStorableInstant(value: string): boolean {
  // NaN for an unparseable value, so both comparisons fail.
  const year = new Date(value).getUTCFullYear();
  return year >= MIN_UTC_YEAR && year <= MAX_UTC_YEAR;
}

/**
 * Checks that the value is an ISO 8601 calendar date or date-time (see `CALENDAR_DATE`) that exists, and whose instant
 * falls in UTC years 0000 to 9999, so it is stored as the date that was sent.
 * A date-time without an offset is read in the server's time zone, so whether `9999-12-31T23:59:59` fits depends on it.
 */
export function IsIsoDate(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_ISO_DATE,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isCalendarDate(value) && isStorableInstant(value),
        defaultMessage: () => '$property must be an ISO 8601 date',
      },
    },
    validationOptions,
  );
}
