import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  tutorProfileId: string | null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(request);

    if (isPublic) {
      if (token) {
        try {
          const user = await this.verifyAndLoadUser(token);
          if (user) {
            request.user = user;
          }
        } catch {
          // Public routes stay accessible if optional cookie/token is invalid or expired
        }
      }
      return true;
    }

    if (!token) {
      throw new UnauthorizedException('Authentication required.');
    }

    const user = await this.verifyAndLoadUser(token);
    if (!user) {
      throw new UnauthorizedException('Invalid or inactive user account.');
    }

    request.user = user;
    return true;
  }

  private extractToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
      const [scheme, value] = authHeader.trim().split(/\s+/);
      if (scheme?.toLowerCase() === 'bearer' && value) {
        return value;
      }
    }

    const cookieToken = (request.cookies as Record<string, unknown> | undefined)
      ?.genz_token;
    if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
      return cookieToken.trim();
    }

    return null;
  }

  private async verifyAndLoadUser(
    token: string,
  ): Promise<AuthenticatedUser | null> {
    const secret = this.configService.get<string>('JWT_SECRET');
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token.');
    }

    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid authentication token payload.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        tutorProfile: {
          select: {
            id: true,
            isActive: true,
          },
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
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tutorProfileId: user.tutorProfile?.id ?? null,
    };
  }
}
