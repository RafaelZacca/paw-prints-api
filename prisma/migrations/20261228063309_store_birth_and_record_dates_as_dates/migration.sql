-- Pet birth dates and medical record dates are calendar dates. The columns are converted in place,
-- so every row and every other column is kept. The cast is written out with USING so the conversion
-- is explicit instead of relying on the default assignment cast that Postgres applies when USING is omitted.
--
-- Each value keeps its date part. The columns are "timestamp without time zone", so the cast uses the
-- stored value as it is and does not depend on the session's time zone.
--
-- This drops the time of day and cannot be reversed.

-- AlterTable
ALTER TABLE "Pet" ALTER COLUMN "birthDate" SET DATA TYPE DATE USING "birthDate"::date;

-- AlterTable
ALTER TABLE "MedicalRecord" ALTER COLUMN "date" SET DATA TYPE DATE USING "date"::date;
