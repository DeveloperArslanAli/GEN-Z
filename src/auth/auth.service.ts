import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { sanitizeNextPath } from '../common/helpers/url.helper';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async validateUser(
    email: string,
    password: string,
  ): Promise<AuthenticatedUser> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: {
        tutorProfile: {
          select: { id: true, isActive: true },
        },
      },
    });

    if (
      !user ||
      !user.isActive ||
      (user.role === Role.TUTOR &&
        user.tutorProfile &&
        !user.tutorProfile.isActive)
    ) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tutorProfileId: user.tutorProfile?.id ?? null,
    };
  }

  async login(
    user: AuthenticatedUser,
    rawNext?: string,
  ): Promise<{
    accessToken: string;
    user: AuthenticatedUser;
    redirectTo: string;
  }> {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tutorProfileId: user.tutorProfileId,
    };

    const accessToken = await this.jwtService.signAsync(payload);
    const defaultRedirect = user.role === Role.ADMIN ? '/admin' : '/tutor';
    const redirectTo = sanitizeNextPath(rawNext, defaultRedirect);

    return {
      accessToken,
      user,
      redirectTo,
    };
  }
}
