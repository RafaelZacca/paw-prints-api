import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { AppService } from './app.service';
import { PetsModule } from './pets/pets.module';
import { MedicalRecordsModule } from './medical-records/medical-records.module';
import { PetImagesModule } from './pet-images/pet-images.module';
import { AppConfigModule } from './shared/config/app-config.module';
import { PrismaModule } from './shared/prisma/prisma.module';

@Module({
  imports: [AppConfigModule, PrismaModule, UsersModule, AuthModule, PetsModule, MedicalRecordsModule, PetImagesModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
