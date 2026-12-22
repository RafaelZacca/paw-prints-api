import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { readJwtSecret } from '../../shared/config/app-config';
import { PrismaService } from '../../shared/prisma/prisma.service';

// Largest value of the User.id column (Postgres integer, Prisma Int). A larger id can't name an account, and querying
// with it would fail in the database instead of answering 401.
const MAX_USER_ID = 2147483647;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  // Reads the secret straight from the environment (same rule as the validated config), so providing the strategy
  // only needs PrismaService.
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: readJwtSecret(process.env),
    });
  }

  async validate(payload: any) {
    // Services filter data by userId: a signed token without a positive integer userId in the id column's range must
    // never reach them.
    if (!Number.isInteger(payload?.userId) || payload.userId < 1 || payload.userId > MAX_USER_ID || typeof payload.email !== 'string') {
      throw new UnauthorizedException();
    }
    // The account must still exist. The email check catches an id reused after a database reset.
    // A failed lookup is not caught here, so it surfaces as a 5xx instead of signing the client out.
    const user = await this.prisma.user.findUnique({ where: { id: payload.userId }, select: { id: true, email: true } });
    if (!user || user.email !== payload.email) {
      throw new UnauthorizedException();
    }
    return { userId: payload.userId, email: payload.email };
  }
}
