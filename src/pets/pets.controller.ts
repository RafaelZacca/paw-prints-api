import { Controller, Get, Post, Body, Param, UseGuards, Request } from '@nestjs/common';
import { PetsService } from './pets.service';
import { CreatePetDto } from './dto/create-pet.dto';
import { AuthGuard } from '@nestjs/passport';
import { ParsePetIdPipe } from './pipes/parse-pet-id.pipe';

@Controller('pets')
export class PetsController {
  constructor(private readonly petsService: PetsService) {}

  @UseGuards(AuthGuard('jwt'))
  @Post()
  create(@Body() createPetDto: CreatePetDto, @Request() req: any) {
    return this.petsService.create(createPetDto, req.user.userId as number);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get()
  findAll(@Request() req: any) {
    return this.petsService.findAll(req.user.userId as number);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get(':id')
  findOne(@Param('id', ParsePetIdPipe) id: number, @Request() req: any) {
    return this.petsService.findOne(id, req.user.userId as number);
  }
}
