import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { json, urlencoded } from 'express';
import { AppConfig, ConfigValidationError, loadAppConfig } from './shared/config/app-config';
import { loadEnvFile } from './shared/config/load-env-file';
import { applyGlobalValidation } from './shared/validation/global-validation';

async function bootstrap() {
  // Validate before building the app, so a bad configuration stops here with one clear message.
  let config: AppConfig;
  try {
    loadEnvFile();
    config = loadAppConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      new Logger('Config').error(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const app = await NestFactory.create(AppModule);

  app.enableCors();
  applyGlobalValidation(app);

  // Increase payload size limits since it is handling images
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));

  await app.listen(config.port);
}
void bootstrap();
