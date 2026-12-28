/**
 * A calendar date (a birthday, the day of a visit) is carried as UTC midnight of that date: Prisma reads and writes a
 * `date` column that way, so neither the server's nor the client's time zone can move it to another day.
 */

/**
 * Returns UTC midnight of the date written at the start of `value`, which must already have passed `IsIsoDate`.
 * Any time and offset after the date are ignored: `2021-04-10T23:30:00-03:00` is 10 April, as written.
 * The ISO string form is used on purpose: `Date.UTC()` would read years 0001 to 0099 as 1901 to 1999.
 */
export function parseCalendarDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

/** Returns the `YYYY-MM-DD` form of a calendar date carried as UTC midnight. */
export function formatCalendarDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
