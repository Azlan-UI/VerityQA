import { ForbiddenException } from '@nestjs/common';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { getAllowedOrigins } from '../common/http/allowed-origins';

const NAME = 'verityqa_session';
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/** Scripts cannot read the cookie, and other sites cannot make it be sent. */
const options = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'strict',
  path: '/api',
  secure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production',
});

/** The cookie ends together with the token. */
export function setSessionCookie(res: Response, token: string): void {
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString(),
  ) as { exp: number };
  res.cookie(NAME, token, {
    ...options(),
    expires: new Date(payload.exp * 1000),
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(NAME, options());
}

export function readSessionCookie(req: Request): string | null {
  const found = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${NAME}=`));
  return found?.slice(NAME.length + 1) || null;
}

/** The token of a request, in the order in which the JWT strategy looks for it. */
export function readSessionToken(req: Request): string | null {
  const bearer = /^bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
  return bearer?.[1] ?? readSessionCookie(req);
}

/**
 * SameSite treats every port of a host as one site, so a change that relies on
 * the cookie must also come from the client's own address.
 */
export function checkCookieOrigin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const { origin, authorization, host } = req.headers;
  const isForeign =
    origin !== undefined &&
    !getAllowedOrigins().includes(origin) &&
    origin.replace(/^https?:\/\//, '') !== host;
  if (
    isForeign &&
    !authorization &&
    !SAFE_METHODS.includes(req.method) &&
    readSessionCookie(req)
  ) {
    next(new ForbiddenException('This address may not use your session'));
    return;
  }
  next();
}
