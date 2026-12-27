import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

// One database client, and so one connection pool, for the whole app. It is global, so feature modules inject
// PrismaService without listing it. A module that lists it in its own providers gets a second client with its own pool.
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
