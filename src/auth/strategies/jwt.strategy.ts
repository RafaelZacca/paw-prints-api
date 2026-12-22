import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { readJwtSecret } from '../../shared/config/app-config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  // Reads the environment directly (same rule as the validated config) so the strategy can be provided on its own.
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: readJwtSecret(process.env),
    });
  }

  validate(payload: any) {
    // Services filter data by userId: a signed token without a positive integer userId must never reach them.
    if (!Number.isInteger(payload?.userId) || payload.userId < 1) {
      throw new UnauthorizedException();
    }
    return { userId: payload.userId, email: payload.email };
  }
}
