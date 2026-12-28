import { ValidateBy, ValidationArguments, ValidationOptions } from 'class-validator';
import { parseCalendarDate } from '../dates/calendar-date';
import { isIsoDate } from './is-iso-date.decorator';

export const IS_NOT_BEFORE = 'isNotBefore';

/**
 * Checks that the value's calendar date is not before the one in `property` of the same object. Both are compared as
 * written, with any time and offset ignored, as `IsIsoDate` stores them, so the same day passes. The check is skipped
 * when either value is not a valid calendar date: that field already reports its own violation.
 */
export function IsNotBefore(property: string, validationOptions?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: IS_NOT_BEFORE,
      constraints: [property],
      validator: {
        validate: (value: unknown, args: ValidationArguments) => {
          const other = (args.object as Record<string, unknown>)[property];
          if (!isIsoDate(value) || !isIsoDate(other)) {
            return true;
          }
          return parseCalendarDate(value).getTime() >= parseCalendarDate(other).getTime();
        },
        defaultMessage: () => `$property must not be before ${property}`,
      },
    },
    validationOptions,
  );
}
