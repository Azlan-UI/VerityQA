import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { SignInRateLimit } from '../common/http/rate-limit.guard';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ConfirmRegistrationDto } from './dto/confirm-registration.dto';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import type {
  AuthMessageResponse,
  AuthResponse,
  PendingRegistrationResponse,
  SignInOptions,
} from './auth.types';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from './session-cookie';
import { Public } from './decorators/public.decorator';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('options')
  options(): SignInOptions {
    return this.authService.options();
  }

  /** 201 with a session, or 202 if the address must be confirmed first. */
  @Public()
  @SignInRateLimit()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse | PendingRegistrationResponse> {
    const result = await this.authService.register(dto);
    if ('accessToken' in result) setSessionCookie(res, result.accessToken);
    else res.status(HttpStatus.ACCEPTED);
    return result;
  }

  @Public()
  @SignInRateLimit()
  @Post('register/confirm')
  async confirmRegistration(
    @Body() dto: ConfirmRegistrationDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.authService.confirmRegistration(dto);
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Public()
  @SignInRateLimit()
  @HttpCode(HttpStatus.OK)
  @Post('google')
  async signInWithGoogle(
    @Body() dto: GoogleSignInDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.authService.signInWithGoogle(dto);
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Public()
  @SignInRateLimit()
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const result = await this.authService.login(dto);
    setSessionCookie(res, result.accessToken);
    return result;
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessageResponse> {
    clearSessionCookie(res);
    return this.authService.logout(readSessionToken(req));
  }
}
