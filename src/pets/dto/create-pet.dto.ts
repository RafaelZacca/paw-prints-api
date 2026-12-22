import { PetGender, PetTypes } from '@prisma/client';
import { IsString, IsDateString, IsNotEmpty } from 'class-validator';

export class CreatePetDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsString()
  @IsNotEmpty()
  type: PetTypes;

  @IsString()
  @IsNotEmpty()
  breed: string;

  @IsDateString()
  @IsNotEmpty()
  birthDate: string;

  @IsString()
  @IsNotEmpty()
  gender: PetGender;

  @IsString()
  @IsNotEmpty()
  location: string;
}
