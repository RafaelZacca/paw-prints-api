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
}
