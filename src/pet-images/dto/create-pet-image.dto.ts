import { IsString, IsInt, IsNotEmpty, IsDefined, Min, Max } from 'class-validator';
import { MAX_PET_ID } from '../../pets/pipes/parse-pet-id.pipe';
import { ID_IN_RANGE, IS_REQUIRED, MUST_BE_INTEGER, MUST_BE_STRING } from '../../shared/validation/validation-messages';
import { IsStorableText } from '../../shared/validation/is-storable-text.decorator';

export class CreatePetImageDto {
  @IsDefined(IS_REQUIRED)
  @IsInt(MUST_BE_INTEGER)
  @Min(1, ID_IN_RANGE)
  @Max(MAX_PET_ID, ID_IN_RANGE)
  petId: number;

  @IsNotEmpty(IS_REQUIRED)
  @IsString(MUST_BE_STRING)
  @IsStorableText()
  imageBase64: string;
}
