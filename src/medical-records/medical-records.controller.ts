import { Controller, Post, Body, UseGuards, Request } from '@nestjs/common';
import { MedicalRecordsService } from './medical-records.service';
import { CreateMedicalRecordDto } from './dto/create-medical-record.dto';
import { AuthGuard } from '@nestjs/passport';

@Controller('medical-records')
export class MedicalRecordsController {
  constructor(private readonly medicalRecordsService: MedicalRecordsService) {}

  @UseGuards(AuthGuard('jwt'))
  @Post()
  create(@Body() createMedicalRecordDto: CreateMedicalRecordDto, @Request() req: any) {
    return this.medicalRecordsService.create(createMedicalRecordDto, createMedicalRecordDto.petId, req.user.userId as number);
  }
}
