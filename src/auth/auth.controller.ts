import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Render,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { sanitizeNextPath } from '../common/helpers/url.helper';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';

export const AUTH_COOKIE_NAME = 'genz_token';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Get('login')
  @Render('auth/login')
  getLoginPage(
    @Query('next') next?: string,
    @CurrentUser() currentUser?: AuthenticatedUser,
  ) {
    const safeNext = sanitizeNextPath(next, '');
    return {
      pageTitle: 'Portal Sign In',
      activeNav: 'login',
      nextPath: safeNext,
      currentUser: currentUser ?? null,
    };
  }

  @Public()
  @Post('api/auth/login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.authService.validateUser(dto.email, dto.password);
    const { accessToken, redirectTo } = await this.authService.login(
      user,
      dto.next,
    );

    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    res.cookie(AUTH_COOKIE_NAME, accessToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: isProd,
      maxAge: 8 * 60 * 60 * 1000,
    });

    return {
      user,
      redirectTo,
    };
  }

  @Public()
  @Post('api/auth/logout')
  @HttpCode(HttpStatus.OK)
  logout(@Res({ passthrough: true }) res: Response) {
    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: isProd,
    });
    return { ok: true };
  }

  @Get('api/auth/me')
  getMe(@CurrentUser() currentUser: AuthenticatedUser) {
    return { user: currentUser };
  }
}
