/**
 * Enterprise Authentication & Role-Based Access Control (server/auth.ts)
 * Enforces:
 * - ACSC ISM-1559 minimum 12-character passcode complexity + salted scrypt (N=16384)
 * - First-Run Admin Claim bootstrap (atomically locks once claimed or if ADMIN_PASSCODE is set)
 * - Persistent brute-force auth_lockout (5 failures -> 15 min lockout)
 * - HMAC-SHA256 signed Bearer tokens with jti revocation in SQLite revoked_tokens
 * - Role checks: Admin | Operator | Auditor
 */

import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, type UserRow } from './db';
import {
  getTokenSigningKey,
  hashPasswordScrypt,
  validatePasscodeComplexity,
  verifyPasswordScrypt,
} from './security';

export type UserRole = 'Admin' | 'Operator' | 'Auditor';

export interface AuthSession {
  readonly userId: number;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly jti: string;
  readonly exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export function isAdminClaimRequired(): boolean {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode && envPasscode.length > 0) {
    return false;
  }
  const row = db
    .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'Admin'")
    .get() as { c: number };
  return row.c === 0;
}

export function issueBearerToken(user: Pick<UserRow, 'id' | 'email' | 'display_name' | 'role'>): {
  token: string;
  session: AuthSession;
} {
  const session: AuthSession = {
    userId: user.id,
    email: user.email,
    displayName: user.display_name,
    role: user.role,
    jti: crypto.randomUUID(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    session,
  };
}

export function verifyBearerToken(token: string): AuthSession | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getTokenSigningKey())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as AuthSession;
    if (!parsed.jti || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    const revoked = db
      .prepare('SELECT jti FROM revoked_tokens WHERE jti = ?')
      .get(parsed.jti) as { jti: string } | undefined;
    if (revoked) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeBearerToken(session: AuthSession): void {
  db.prepare('INSERT OR REPLACE INTO revoked_tokens (jti, revoked_at, expires_at) VALUES (?, ?, ?)').run(
    session.jti,
    Date.now(),
    session.exp
  );
  // Clean expired revocations
  db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(Date.now());
}

export function checkLockout(email: string): { locked: boolean; retryAfterSec: number } {
  const row = db
    .prepare('SELECT failed_attempts, locked_until FROM auth_lockout WHERE email = ?')
    .get(email.toLowerCase()) as { failed_attempts: number; locked_until: number } | undefined;

  if (!row) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (row.locked_until > now) {
    return { locked: true, retryAfterSec: Math.ceil((row.locked_until - now) / 1000) };
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordFailedLogin(email: string): { locked: boolean; attemptsRemaining: number } {
  const norm = email.toLowerCase();
  const row = db
    .prepare('SELECT failed_attempts FROM auth_lockout WHERE email = ?')
    .get(norm) as { failed_attempts: number } | undefined;
  const nextAttempts = (row?.failed_attempts ?? 0) + 1;
  const lockedUntil = nextAttempts >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_DURATION_MS : 0;

  db.prepare(
    'INSERT OR REPLACE INTO auth_lockout (email, failed_attempts, locked_until) VALUES (?, ?, ?)'
  ).run(norm, nextAttempts, lockedUntil);

  return {
    locked: lockedUntil > 0,
    attemptsRemaining: Math.max(0, MAX_FAILED_ATTEMPTS - nextAttempts),
  };
}

export function clearLockout(email: string): void {
  db.prepare('DELETE FROM auth_lockout WHERE email = ?').run(email.toLowerCase());
}

export function claimInitialAdmin(email: string, displayName: string, passcode: string): UserRow {
  if (!isAdminClaimRequired()) {
    throw new Error('Initial admin has already been claimed or is managed by ADMIN_PASSCODE.');
  }
  const complexity = validatePasscodeComplexity(passcode);
  if (!complexity.valid) {
    throw new Error(complexity.reason);
  }
  const normEmail = email.trim().toLowerCase();
  const hash = hashPasswordScrypt(passcode);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const existingAdmin = db
      .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'Admin'")
      .get() as { c: number };
    if (existingAdmin.c > 0) {
      throw new Error('Initial admin already claimed.');
    }
    const info = db
      .prepare(
        'INSERT INTO users (email, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(normEmail, displayName.trim() || 'Primary Admin', 'Admin', hash, now);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
  });

  return tx();
}

export function authenticateUser(email: string, passcode: string): UserRow | null {
  const normEmail = email.trim().toLowerCase();
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();

  // Configured ADMIN_PASSCODE always overrides fallback for env-managed admin sign-in
  if (envPasscode && envPasscode.length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPasscode);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(normEmail) as
        | UserRow
        | undefined;
      if (existing) {
        return existing;
      }
      const now = new Date().toISOString();
      const info = db
        .prepare(
          'INSERT INTO users (email, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(normEmail, 'Environment Admin', 'Admin', hashPasswordScrypt(envPasscode), now);
      return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
    }
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normEmail) as
    | UserRow
    | undefined;
  if (!user) return null;
  if (!verifyPasswordScrypt(passcode, user.password_hash)) return null;
  return user;
}

export function createManagedUser(
  email: string,
  displayName: string,
  role: UserRole,
  passcode: string
): UserRow {
  const complexity = validatePasscodeComplexity(passcode);
  if (!complexity.valid) {
    throw new Error(complexity.reason);
  }
  const normEmail = email.trim().toLowerCase();
  const hash = hashPasswordScrypt(passcode);
  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO users (email, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(normEmail, displayName.trim() || normEmail.split('@')[0], role, hash, now);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid) as UserRow;
}

export function attachOptionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    const session = verifyBearerToken(token);
    if (session) {
      req.auth = session;
    }
  }
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        error: 'Authentication required. Sign in or complete First-Run Admin Claim to perform this operation.',
      });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Insufficient role permissions. Required: ${allowedRoles.join(' or ')}; active role: ${req.auth.role}.`,
      });
      return;
    }
    next();
  };
}
