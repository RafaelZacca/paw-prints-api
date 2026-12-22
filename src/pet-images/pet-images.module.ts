import { Module } from '@nestjs/common';
import { PetImagesService } from './pet-images.service';
import { PetImagesController } from './pet-images.controller';

@Module({
  controllers: [PetImagesController],
  providers: [PetImagesService],
})
export class PetImagesModule {}
