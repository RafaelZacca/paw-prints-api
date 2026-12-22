import { validateSync } from 'class-validator';
import { IsStorableText } from './is-storable-text.decorator';

class Sample {
  @IsStorableText()
  text: unknown;
}

function validate(value: unknown) {
  const sample = new Sample();
  sample.text = value;
  return validateSync(sample);
}

describe('IsStorableText', () => {
  it.each(['Rex', '', 'Ñandú', '日本', '\ud83d\udc36', 'a\ud83d\udc36b', 'tab\tand\nnewline', 'data:image/png;base64,AAA'])('should accept %p', (value) => {
    expect(validate(value)).toHaveLength(0);
  });

  it.each(['\u0000', 'a\u0000b', 'abc\u0000', '\ud800', 'a\ud800b', '\udc00', 'x\udc00', '\udc00\ud800', '\ud83d\udc36\ud83d'])('should reject %p', (value) => {
    const errors = validate(value);

    expect(errors).toHaveLength(1);
    expect(errors[0].constraints).toEqual({ isStorableText: 'text contains invalid characters' });
  });

  it.each([123, null, undefined, {}, []])('should reject the non-string %p', (value) => {
    expect(validate(value)).toHaveLength(1);
  });
});
