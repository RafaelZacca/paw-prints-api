/**
 * The body of GET /users/me: the caller's own profile, built field by field from the user row.
 * It is an allow-list, so the Google account id (`sub`), the pet rows and any column added to User later are never sent.
 */
export class UserProfileDto {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
  readonly createdAt: Date;
  readonly petQuantity: number;

  // Each field is assigned by name, so an object with extra keys passed here can't add them to the response.
  constructor(profile: { id: number; name: string; email: string; image: string | null; createdAt: Date; petQuantity: number }) {
    this.id = profile.id;
    this.name = profile.name;
    this.email = profile.email;
    this.image = profile.image;
    this.createdAt = profile.createdAt;
    this.petQuantity = profile.petQuantity;
  }
}
