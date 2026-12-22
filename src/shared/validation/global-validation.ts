import { INestApplication, ValidationPipe } from '@nestjs/common';
import { validationExceptionFactory } from './validation-exception.factory';

/**
 * Validates every request body against its DTO.
 * - Unknown keys are stripped, not rejected: the mobile app still sends `userId` on `POST /pets`, and the owner
 *   always comes from the token. A DTO field without a validation decorator is stripped too.
 * - Nothing is transformed, so body values are checked as sent and route params such as `:id` keep their own pipes.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: false,
    forbidUnknownValues: true,
    transform: false,
    exceptionFactory: validationExceptionFactory,
  });
}

/** Registers the validation pipe on the app. Used by `main.ts` and the e2e specs, so both run the same setup. */
export function applyGlobalValidation(app: INestApplication): void {
  app.useGlobalPipes(createValidationPipe());
}
