import { Controller, Post, Body, UseGuards, Request } from '@nestjs/common';
import { PetImagesService } from './pet-images.service';
import { CreatePetImageDto } from './dto/create-pet-image.dto';
import { AuthGuard } from '@nestjs/passport';
import { ParseBodyPetIdPipe } from '../pets/pipes/parse-body-pet-id.pipe';

@Controller('pet-images')
export class PetImagesController {
  constructor(private readonly petImagesService: PetImagesService) {}

  @UseGuards(AuthGuard('jwt'))
  @Post()
  create(@Body() createPetImageDto: CreatePetImageDto, @Body('petId', ParseBodyPetIdPipe) petId: number, @Request() req: any) {
    return this.petImagesService.create(createPetImageDto, petId, req.user.userId as number);
  }
}
