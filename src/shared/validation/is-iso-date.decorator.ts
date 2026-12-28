import { ValidateBy, ValidationOptions } from 'class-validator';

export const IS_ISO_DATE = 'isIsoDate';

/**
 * The calendar forms clients send: `YYYY-MM-DD`, optionally followed by `THH:mm`, `:ss`, `.sss` (1 to 3 digits) and
 * `Z` or `±HH:mm`. Signed or expanded years, ordinal dates (`2023-001`), week dates (`2023-W01`) and the basic format
 * without separators are left out on purpose: the stored date is the leading `YYYY-MM-DD` as written, which only this
 * extended form has.
 */
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2}))?)?$/;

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

  // Hour 24 is rejected: in ISO 8601 `T24:00` is the start of the next day, so the written date would be the wrong one.
  // Year 0000 is rejected: Postgres has no year 0. The four-digit pattern already caps the year at 9999.
  return (
    year >= 1 &&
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

/** Whether the value is a string that `IsIsoDate` accepts. */
export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && isCalendarDate(value);
}

/**
 * Checks that the value is an ISO 8601 calendar date or date-time (see `CALENDAR_DATE`) whose date exists, in years
 * 0001 to 9999. Only the date part is stored: a time and an offset are checked for form, then ignored, so
 * `2021-04-10T23:30:00-03:00` stands for 10 April whatever the server's time zone.
 */
export function IsIsoDate(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_ISO_DATE,
      validator: {
        validate: (value: unknown) => isIsoDate(value),
        defaultMessage: () => '$property must be an ISO 8601 date',
      },
    },
    validationOptions,
  );
}
