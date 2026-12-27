import { Profile } from 'passport-google-oauth20';

/**
 * The account details the API keeps from a Google profile. Google may leave out the name parts, the picture or
 * (in theory) the email, so each field is built from what the profile actually has.
 */
export interface GoogleUser {
  /** Google's account id, which never changes. */
  sub: string;
  email: string;
  /** Never empty, and never built from a missing name part. */
  name: string;
  /** The Google picture URL, or null when the account has none. */
  picture: string | null;
}

/** A Google profile the API can't sign in with. GoogleCallbackGuard answers it with 401. */
export class GoogleProfileError extends Error {
  override readonly name = 'GoogleProfileError';
}

/** A trimmed string, or '' for anything that isn't one. */
function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Builds the account details from a Google profile:
 * - email: the first email address. A profile without one throws GoogleProfileError.
 * - name: the given and family names that are present, joined by one space; otherwise Google's display name;
 *   otherwise the part of the email before `@`, or the whole email when that part is empty.
 * - picture: the first photo URL, or null when there is none.
 */
export function googleUserFromProfile(profile: Profile): GoogleUser {
  const email = clean(profile.emails?.[0]?.value);
  if (!email) {
    // Logged by GoogleCallbackGuard, so the message carries no personal data.
    throw new GoogleProfileError('Google profile has no email address');
  }
  const name =
    [clean(profile.name?.givenName), clean(profile.name?.familyName)].filter(Boolean).join(' ') || clean(profile.displayName) || email.split('@')[0] || email;
  const picture = clean(profile.photos?.[0]?.value) || null;
  return { sub: profile.id, email, name, picture };
}
