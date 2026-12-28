import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

/** When a field breaks several rules, the first of these that failed is reported: presence, then type, then characters, then the value rule (range, enum or date). */
const CONSTRAINT_PRIORITY = ['isDefined', 'isNotEmpty', 'isString', 'isInt', 'isStorableText'];

function violationOf(error: ValidationError): string {
  const constraints = error.constraints ?? {};
  const key = CONSTRAINT_PRIORITY.find((name) => name in constraints) ?? Object.keys(constraints)[0];
  return key ? constraints[key] : `${error.property ?? 'body'} is invalid`;
}

/**
 * Turns class-validator errors into a single 400 with one violation per field, in DTO declaration order:
 * `Validation failed (name is required; type must be one of: ...)`.
 * The format matches the one `ParsePetIdPipe` uses for the route `:id`, so every 400 from the API looks the same.
 */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  const violations = errors.map(violationOf);
  return new BadRequestException(`Validation failed (${violations.join('; ')})`);
}
