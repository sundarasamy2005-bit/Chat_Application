import type { NextFunction, Request, Response } from 'express';
import { verifyFirebaseToken, type VerifiedFirebaseProfile } from '../config/supabase.js';

export interface AuthenticatedRequest extends Request {
  user?: VerifiedFirebaseProfile;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty access token' });
    return;
  }

  const user = await verifyFirebaseToken(token);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired Firebase access token' });
    return;
  }

  req.user = user;
  next();
}
