import { PetGender, PetTypes } from '../../generated/prisma/client';
import { IsString, IsNotEmpty } from 'class-validator';
import { IS_REQUIRED, MUST_BE_STRING } from '../../shared/validation/validation-messages';
import { IsStorableText } from '../../shared/validation/is-storable-text.decorator';
import { IsEnumIgnoringCase } from '../../shared/validation/is-enum-ignoring-case.decorator';
import { IsIsoDate } from '../../shared/validation/is-iso-date.decorator';

// Violations are reported in the order the fields are declared here.
export class CreatePetDto {
  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  name: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  description: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsEnumIgnoringCase(PetTypes)
  type: PetTypes;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  breed: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsIsoDate()
  birthDate: string;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  @IsEnumIgnoringCase(PetGender)
  gender: PetGender;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  location: string;
}
