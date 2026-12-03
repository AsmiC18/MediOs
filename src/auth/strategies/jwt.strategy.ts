import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { resolveJwtSecret } from '../../common/config/jwt.config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StaffJwtPayload, StaffJwtUser } from '../staff-jwt-payload.util';
import { loadStaffJwtUserFromDatabase } from '../staff-jwt-validation.util';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: resolveJwtSecret(),
    });
  }

  async validate(payload: StaffJwtPayload): Promise<StaffJwtUser> {
    return loadStaffJwtUserFromDatabase(this.prisma, payload);
  }
}