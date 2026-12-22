import { Module } from '@nestjs/common';
import { PetImagesService } from './pet-images.service';
import { PetImagesController } from './pet-images.controller';
import { PetsModule } from '../pets/pets.module';

@Module({
  imports: [PetsModule],
  controllers: [PetImagesController],
  providers: [PetImagesService],
})
export class PetImagesModule {}
