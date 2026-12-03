import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, seedDefaultCategoriesForUser } from './db.ts';

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

const SESSION_DAYS = 14;

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(storedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: number): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  );
  return rawToken;
}

export function deleteSession(rawToken: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
}

export function registerUser(fullName: string, email: string, password: string): { user: AuthUser; token: string } {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existing) {
    throw new Error('EMAIL_EXISTS');
  }

  const { hash, salt } = hashPassword(password);
  const info = db
    .prepare('INSERT INTO users (full_name, email, password_hash, password_salt) VALUES (?, ?, ?, ?)')
    .run(cleanName, cleanEmail, hash, salt);

  const userId = Number(info.lastInsertRowid);
  db.prepare('INSERT INTO user_settings (user_id) VALUES (?)').run(userId);
  seedDefaultCategoriesForUser(userId);

  const token = createSession(userId);
  return {
    user: { id: userId, fullName: cleanName, email: cleanEmail },
    token,
  };
}

export function loginUser(email: string, password: string): { user: AuthUser; token: string } | null {
  const cleanEmail = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, full_name, email, password_hash, password_salt FROM users WHERE email = ?')
    .get(cleanEmail) as
    | { id: number; full_name: string; email: string; password_hash: string; password_salt: string }
    | undefined;

  if (!row) return null;
  if (!verifyPassword(password, row.password_hash, row.password_salt)) return null;

  const token = createSession(row.id);
  return {
    user: { id: row.id, fullName: row.full_name, email: row.email },
    token,
  };
}

export function createPasswordResetToken(email: string): string | null {
  const cleanEmail = email.trim().toLowerCase();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: number } | undefined;
  if (!user) return null;

  const rawReset = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.prepare('UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ? WHERE id = ?').run(
    hashToken(rawReset),
    expiresAt,
    user.id
  );
  return rawReset;
}

export function resetPasswordWithToken(email: string, resetToken: string, newPassword: string): boolean {
  const cleanEmail = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT id, reset_token_hash, reset_token_expires_at FROM users WHERE email = ?')
    .get(cleanEmail) as
    | { id: number; reset_token_hash: string | null; reset_token_expires_at: string | null }
    | undefined;

  if (!row || !row.reset_token_hash || !row.reset_token_expires_at) return false;
  if (new Date(row.reset_token_expires_at).getTime() < Date.now()) return false;

  const expectedHash = Buffer.from(row.reset_token_hash, 'hex');
  const incomingHash = Buffer.from(hashToken(resetToken.trim()), 'hex');
  if (expectedHash.length !== incomingHash.length || !crypto.timingSafeEqual(expectedHash, incomingHash)) {
    return false;
  }

  const { hash, salt } = hashPassword(newPassword);
  db.prepare(
    'UPDATE users SET password_hash = ?, password_salt = ?, reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = ?'
  ).run(hash, salt, row.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
  return true;
}

export function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  return queryToken || null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const rawToken = getBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: number; full_name: string; email: string; expires_at: string } | undefined;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  req.user = {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
  };
  next();
}
