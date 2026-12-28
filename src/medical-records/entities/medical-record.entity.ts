import { MedicalRecord as MedicalRecordRow, MedicalRecordTypes } from '../../generated/prisma/client';
import { formatCalendarDate } from '../../shared/dates/calendar-date';

export class MedicalRecord {
  id: number;
  title: string;
  type: MedicalRecordTypes;
  description: string;
  /** Calendar date, `YYYY-MM-DD`. */
  date: string;
  /** Calendar date, `YYYY-MM-DD`, or `null` when not set. */
  nextDueDate: string | null;
  imageBase64: string | null;
}

/** The record as the API returns it: every column as stored, with `date` and `nextDueDate` as `YYYY-MM-DD`. */
export function toMedicalRecord(row: MedicalRecordRow): MedicalRecord {
  return { ...row, date: formatCalendarDate(row.date), nextDueDate: row.nextDueDate ? formatCalendarDate(row.nextDueDate) : null };
}
