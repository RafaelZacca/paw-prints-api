import { ValidateBy, ValidationOptions } from 'class-validator';

export const IS_ENUM_IGNORING_CASE = 'isEnumIgnoringCase';

/**
 * Checks that the value is a string matching one of the enum's values in any letter case ("dog", "Dog" and "DOG"
 * all match `DOG`). The services upper-case these values before saving them.
 */
export function IsEnumIgnoringCase(enumObject: Record<string, string>, validationOptions?: ValidationOptions): PropertyDecorator {
  const allowed = Object.values(enumObject);
  return ValidateBy(
    {
      name: IS_ENUM_IGNORING_CASE,
      constraints: [allowed],
      validator: {
        validate: (value: unknown) => typeof value === 'string' && allowed.includes(value.toUpperCase()),
        defaultMessage: () => `$property must be one of: ${allowed.join(', ')}`,
      },
    },
    validationOptions,
  );
}
