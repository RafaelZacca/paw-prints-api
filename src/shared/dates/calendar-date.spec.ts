import { formatCalendarDate, parseCalendarDate } from './calendar-date';

describe('calendar dates', () => {
  describe('parseCalendarDate', () => {
    it.each([
      '2021-04-10',
      // Without an offset, as the mobile app sends it: never read in the server's time zone.
      '2021-04-10T01:00:00',
      '2021-04-10T23:30:00',
      // With an offset or Z: the date as written, never converted to UTC.
      '2021-04-10T23:30:00-03:00',
      '2021-04-10T00:00:00Z',
      '2021-04-10T00:30:00+14:00',
    ])('should return UTC midnight of 10 April 2021 for %p', (value) => {
      expect(parseCalendarDate(value).toISOString()).toBe('2021-04-10T00:00:00.000Z');
    });

    it.each(['0001-01-01', '0099-12-31', '9999-12-31'])('should keep the year of %p as written', (value) => {
      expect(parseCalendarDate(value).toISOString()).toBe(`${value}T00:00:00.000Z`);
    });
  });

  describe('formatCalendarDate', () => {
    it.each(['2021-04-10', '0001-01-01', '0099-12-31', '9999-12-31'])('should return %p for the date it was parsed from', (value) => {
      expect(formatCalendarDate(parseCalendarDate(value))).toBe(value);
    });

    it('should return the date part of UTC midnight', () => {
      expect(formatCalendarDate(new Date('2026-01-10T00:00:00.000Z'))).toBe('2026-01-10');
    });
  });
});
