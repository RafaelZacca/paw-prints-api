import { validateSync } from 'class-validator';
import { IsEnumIgnoringCase } from './is-enum-ignoring-case.decorator';

const Animal = { DOG: 'DOG', CAT: 'CAT' } as const;

class Sample {
  @IsEnumIgnoringCase(Animal)
  type: unknown;
}

function validate(value: unknown) {
  const sample = new Sample();
  sample.type = value;
  return validateSync(sample);
}

describe('IsEnumIgnoringCase', () => {
  it.each(['DOG', 'dog', 'Dog', 'cAt'])('should accept %p', (value) => {
    expect(validate(value)).toHaveLength(0);
  });

  it.each(['LIZARD', '', 'DOGS', 123, null, undefined, {}, []])('should reject %p with the list of allowed values', (value) => {
    const errors = validate(value);

    expect(errors).toHaveLength(1);
    expect(errors[0].constraints).toEqual({ isEnumIgnoringCase: 'type must be one of: DOG, CAT' });
  });
});
