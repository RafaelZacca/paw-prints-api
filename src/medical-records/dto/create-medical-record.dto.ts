import { MedicalRecordTypes } from '../../generated/prisma/client';
import { IsString, IsInt, IsNotEmpty, IsDefined, IsOptional, Min, Max } from 'class-validator';
import { MAX_PET_ID } from '../../pets/pipes/parse-pet-id.pipe';
import { ID_IN_RANGE, IS_REQUIRED, MUST_BE_INTEGER, MUST_BE_STRING } from '../../shared/validation/validation-messages';
import { IsStorableText } from '../../shared/validation/is-storable-text.decorator';
import { IsEnumIgnoringCase } from '../../shared/validation/is-enum-ignoring-case.decorator';
import { IsIsoDate } from '../../shared/validation/is-iso-date.decorator';
import { IsNotBefore } from '../../shared/validation/is-not-before.decorator';

// Violations are reported in the order the fields are declared here.
export class CreateMedicalRecordDto {
  @IsDefined(IS_REQUIRED)
  @IsInt(MUST_BE_INTEGER)
  @Min(1, ID_IN_RANGE)
  @Max(MAX_PET_ID, ID_IN_RANGE)
  petId: number;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  title: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsEnumIgnoringCase(MedicalRecordTypes)
  type: MedicalRecordTypes;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  description: string;

  // Optional: the mobile app sends "" when no photo was added.
  @IsOptional()
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  imageBase64?: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsIsoDate()
  date: string;

  // Optional: omitted or null when no next date is due. An empty string is rejected, unlike imageBase64.
  @IsOptional()
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsIsoDate()
  @IsNotBefore('date')
  nextDueDate?: string | null;
}
