import { ValidateBy, ValidationOptions } from 'class-validator';

export const IS_STORABLE_TEXT = 'isStorableText';

/** A high surrogate not followed by a low one, or a low surrogate not preceded by a high one. */
const UNPAIRED_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/**
 * Checks that the value is a string the database can store. JSON allows `\u0000` and unpaired UTF-16 surrogates
 * (`\ud800`), but Postgres rejects NUL in text columns and Prisma can't encode a lone surrogate, so both would
 * otherwise fail on the write. Characters outside the Basic Multilingual Plane (emoji) are valid surrogate pairs.
 */
export function IsStorableText(validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_STORABLE_TEXT,
      validator: {
        validate: (value: unknown) => typeof value === 'string' && !value.includes('\u0000') && !UNPAIRED_SURROGATE.test(value),
        defaultMessage: () => '$property contains invalid characters',
      },
    },
    validationOptions,
  );
}
