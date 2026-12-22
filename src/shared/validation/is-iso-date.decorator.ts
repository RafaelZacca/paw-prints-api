import { isISO8601, ValidateBy, ValidationOptions } from 'class-validator';

export const IS_ISO_DATE = 'isIsoDate';

/**
 * Checks that the value is an ISO 8601 date or date-time string that `new Date()` can also parse.
 * `isISO8601` alone accepts forms such as `2023-W01` or `20230101`, which `new Date()` turns into an invalid date.
 */
export function IsIsoDate(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_ISO_DATE,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && isISO8601(value, { strict: true }) && !Number.isNaN(new Date(value).getTime()),
        defaultMessage: () => '$property must be an ISO 8601 date',
      },
    },
    validationOptions,
  );
}
