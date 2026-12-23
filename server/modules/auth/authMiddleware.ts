import type { NextFunction, Request, Response } from 'express';

export interface AuthenticatedContext {
  uid: string | null;
  email: string | null;
  bearerPresent: boolean;
  verified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedContext;
    }
  }
}

/**
 * Extracts bearer token context without forging authentication.
 * Full cryptographic Firebase ID token verification hooks in once Firebase project is provisioned.
 */
export function attachAuthContext(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ') && header.length > 10) {
    req.authContext = {
      uid: null,
      email: null,
      bearerPresent: true,
      verified: false,
    };
  } else {
    req.authContext = {
      uid: null,
      email: null,
      bearerPresent: false,
      verified: false,
    };
  }
  next();
}
