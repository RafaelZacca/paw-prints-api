import { ValidationOptions } from 'class-validator';
import { MAX_PET_ID } from '../../pets/pipes/parse-pet-id.pipe';

/** Violation messages shared by the request DTOs. `$property` is replaced by class-validator with the field name. */
export const IS_REQUIRED: ValidationOptions = { message: '$property is required' };
export const MUST_BE_STRING: ValidationOptions = { message: '$property must be a string' };
export const MUST_BE_INTEGER: ValidationOptions = { message: '$property must be an integer' };
export const ID_IN_RANGE: ValidationOptions = { message: `$property must be between 1 and ${MAX_PET_ID}` };
