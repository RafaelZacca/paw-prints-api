import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { validationExceptionFactory } from './validation-exception.factory';

function fieldError(property: string, constraints?: Record<string, string>): ValidationError {
  const error = new ValidationError();
  error.property = property;
  error.constraints = constraints;
  error.children = [];
  return error;
}

describe('validationExceptionFactory', () => {
  it('should report a single invalid field', () => {
    const exception = validationExceptionFactory([fieldError('name', { isNotEmpty: 'name is required' })]);

    expect(exception).toBeInstanceOf(BadRequestException);
    expect(exception.message).toBe('Validation failed (name is required)');
  });

  it('should join several fields with "; " in the order they are given', () => {
    const exception = validationExceptionFactory([
      fieldError('description', { isNotEmpty: 'description is required' }),
      fieldError('type', { isEnumIgnoringCase: 'type must be one of: DOG, CAT' }),
      fieldError('birthDate', { isIsoDate: 'birthDate must be an ISO 8601 date' }),
    ]);

    expect(exception.message).toBe('Validation failed (description is required; type must be one of: DOG, CAT; birthDate must be an ISO 8601 date)');
  });

  it('should report only "is required" for a missing field that also fails the type and value rules', () => {
    const exception = validationExceptionFactory([
      fieldError('type', {
        isEnumIgnoringCase: 'type must be one of: DOG, CAT',
        isString: 'type must be a string',
        isNotEmpty: 'type is required',
      }),
    ]);

    expect(exception.message).toBe('Validation failed (type is required)');
  });

  it('should report "is required" for a missing petId rather than its integer and range rules', () => {
    const exception = validationExceptionFactory([
      fieldError('petId', {
        max: 'petId must be between 1 and 2147483647',
        min: 'petId must be between 1 and 2147483647',
        isInt: 'petId must be an integer',
        isDefined: 'petId is required',
      }),
    ]);

    expect(exception.message).toBe('Validation failed (petId is required)');
  });

  it('should report "must be an integer" for a petId that also fails the range rule', () => {
    const exception = validationExceptionFactory([fieldError('petId', { min: 'petId must be between 1 and 2147483647', isInt: 'petId must be an integer' })]);

    expect(exception.message).toBe('Validation failed (petId must be an integer)');
  });

  it('should report the string rule before the value rule', () => {
    const exception = validationExceptionFactory([fieldError('date', { isIsoDate: 'date must be an ISO 8601 date', isString: 'date must be a string' })]);

    expect(exception.message).toBe('Validation failed (date must be a string)');
  });

  it('should report the string rule before the character rule, and the character rule before the value rule', () => {
    const notString = fieldError('name', { isStorableText: 'name contains invalid characters', isString: 'name must be a string' });
    const badCharacters = fieldError('type', { isEnumIgnoringCase: 'type must be one of: DOG, CAT', isStorableText: 'type contains invalid characters' });

    expect(validationExceptionFactory([notString]).message).toBe('Validation failed (name must be a string)');
    expect(validationExceptionFactory([badCharacters]).message).toBe('Validation failed (type contains invalid characters)');
  });

  it('should fall back to "<field> is invalid" when an error has no constraints', () => {
    const exception = validationExceptionFactory([fieldError('pet', undefined)]);

    expect(exception.message).toBe('Validation failed (pet is invalid)');
  });

  it('should report the constraint of an error that has no property', () => {
    const error = new ValidationError();
    error.constraints = { unknownValue: 'an unknown value was passed to the validate function' };

    expect(validationExceptionFactory([error]).message).toBe('Validation failed (an unknown value was passed to the validate function)');
  });

  it('should fall back to "body is invalid" when an error has no property and no constraints', () => {
    expect(validationExceptionFactory([new ValidationError()]).message).toBe('Validation failed (body is invalid)');
  });

  it('should produce the same response body as the other 400s of the API', () => {
    const exception = validationExceptionFactory([fieldError('name', { isNotEmpty: 'name is required' })]);

    expect(exception.getStatus()).toBe(400);
    expect(exception.getResponse()).toEqual({ message: 'Validation failed (name is required)', error: 'Bad Request', statusCode: 400 });
  });
});
