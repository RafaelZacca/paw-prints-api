-- Optional next due date for a record. Existing rows get NULL; nothing is backfilled.

-- AlterTable
ALTER TABLE "MedicalRecord" ADD COLUMN     "nextDueDate" DATE;
