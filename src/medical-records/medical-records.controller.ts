import { Controller, Post, Body, UseGuards, Request } from '@nestjs/common';
import { MedicalRecordsService } from './medical-records.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { AuthGuard } from '@nestjs/passport';
import { ParseBodyPetIdPipe } from '../pets/pipes/parse-body-pet-id.pipe';

@Controller('medical-records')
export class MedicalRecordsController {
  constructor(private readonly medicalRecordsService: MedicalRecordsService) {}

  @UseGuards(AuthGuard('jwt'))
  @Post()
  create(@Body() createMedicalRecordDto: CreateMedicalRecordDto, @Body('petId', ParseBodyPetIdPipe) petId: number, @Request() req: any) {
    return this.medicalRecordsService.create(createMedicalRecordDto, petId, req.user.userId as number);
  }
}
