import { Profile } from 'passport-google-oauth20';
import { AppConfig } from '../../shared/config/app-config';
import { GoogleProfileError } from '../google-user';
import { GoogleStrategy } from './google.strategy';

describe('GoogleStrategy', () => {
  const config: AppConfig = {
    port: '3000',
    jwtSecret: 'unit-secret',
    google: { clientId: 'unit-client-id', clientSecret: 'unit-client-secret', callbackUrl: 'http://api.test/auth/google/callback' },
    platform: 'web',
    loginRedirectUrls: { web: 'http://localhost:4200', mobile: 'pawprints' },
  };
  const strategy = new GoogleStrategy(config);

  it('should return the user built from the profile', () => {
    const profile = {
      id: 'google-sub-1',
      displayName: 'Ana Souza',
      name: { givenName: 'Ana', familyName: undefined },
      emails: [{ value: 'ana@example.test', verified: true }],
    } as unknown as Profile;

    expect(strategy.validate('access-token', 'refresh-token', profile)).toEqual({ sub: 'google-sub-1', email: 'ana@example.test', name: 'Ana', picture: null });
  });

  it('should throw a GoogleProfileError for a profile without an email', () => {
    const profile = { id: 'google-sub-1', name: { givenName: 'Ana', familyName: 'Souza' } } as Profile;

    expect(() => strategy.validate('access-token', 'refresh-token', profile)).toThrow(GoogleProfileError);
  });
});
