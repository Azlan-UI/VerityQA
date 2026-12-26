import type { NextFunction, Request, Response } from 'express';

/**
 * For the API's answers, which are data and never pages: a browser must not
 * run, frame, guess the type of or reuse them for somebody else.
 * The headers of the website itself are in client/Caddyfile.
 */
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-site',
  // A stored answer must be checked again, so none is shown after signing out.
  'Cache-Control': 'private, no-cache',
};

export function setSecurityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.set(HEADERS);
  next();
}
