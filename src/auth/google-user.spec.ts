import { Profile } from 'passport-google-oauth20';
import { GoogleProfileError, googleUserFromProfile } from './google-user';

describe('googleUserFromProfile', () => {
  const PHOTO = 'https://photos.example.test/ana.png';

  /** Shaped the way passport-google-oauth20 builds it: keys Google didn't send are absent. */
  const profile = (fields: Partial<Profile>): Profile =>
    ({ id: 'google-sub-1', emails: [{ value: 'ana.souza@example.com', verified: true }], ...fields }) as Profile;
  const names = (givenName?: string, familyName?: string) => ({ name: { givenName, familyName } as Profile['name'] });

  it('should keep a full profile as it is', () => {
    expect(googleUserFromProfile(profile({ ...names('Ada', 'Lovelace'), displayName: 'Ada Lovelace', photos: [{ value: PHOTO }] }))).toEqual({
      sub: 'google-sub-1',
      email: 'ana.souza@example.com',
      name: 'Ada Lovelace',
      picture: PHOTO,
    });
  });

  it.each([
    ['only a given name', names('Ana'), 'Ana'],
    ['only a family name', names(undefined, 'Souza'), 'Souza'],
    ['names with extra spaces', names('  Ana ', ' Souza '), 'Ana Souza'],
    ['a blank family name', names('Ana', '   '), 'Ana'],
    ['blank name parts and a display name', { ...names(' ', ''), displayName: 'Ana Souza' }, 'Ana Souza'],
    ['no name parts and a display name', { displayName: ' Ana Souza ' }, 'Ana Souza'],
    ['name parts and a different display name', { ...names('Ana', 'Souza'), displayName: 'Nickname' }, 'Ana Souza'],
    ['no name parts and no display name', {}, 'ana.souza'],
    ['no name parts and a blank display name', { displayName: '  ' }, 'ana.souza'],
  ])('should build the name from %s', (_label, fields: Partial<Profile>, expected) => {
    const { name } = googleUserFromProfile(profile(fields));

    expect(name).toBe(expected);
    expect(name).not.toBe('');
    expect(name).not.toContain('undefined');
  });

  it('should use the whole email when nothing comes before the @', () => {
    expect(googleUserFromProfile(profile({ emails: [{ value: '@example.com', verified: true }] })).name).toBe('@example.com');
  });

  it('should keep the spaces inside a name part', () => {
    expect(googleUserFromProfile(profile(names('Ana Maria', 'da Souza'))).name).toBe('Ana Maria da Souza');
  });

  it.each([
    ['no photos', {}],
    ['an empty photo list', { photos: [] }],
    ['a blank photo URL', { photos: [{ value: ' ' }] }],
  ])('should give a null picture for %s', (_label, fields: Partial<Profile>) => {
    expect(googleUserFromProfile(profile({ ...names('Ana', 'Souza'), ...fields })).picture).toBeNull();
  });

  it('should trim the email and the picture URL', () => {
    const user = googleUserFromProfile(profile({ emails: [{ value: ' ana@example.com ', verified: true }], photos: [{ value: ` ${PHOTO} ` }] }));

    expect(user).toMatchObject({ email: 'ana@example.com', picture: PHOTO, name: 'ana' });
  });

  it.each([
    ['no emails', { emails: undefined }],
    ['an empty email list', { emails: [] }],
    ['a blank email', { emails: [{ value: '  ', verified: true }] }],
  ])('should throw a GoogleProfileError for a profile with %s', (_label, fields: Partial<Profile>) => {
    const call = () => googleUserFromProfile(profile({ ...names('Ana', 'Souza'), ...fields }));

    expect(call).toThrow(GoogleProfileError);
    expect(call).toThrow('Google profile has no email address');
  });

  it('should name the error so the callback guard can recognise it', () => {
    expect(new GoogleProfileError('x').name).toBe('GoogleProfileError');
  });
});
