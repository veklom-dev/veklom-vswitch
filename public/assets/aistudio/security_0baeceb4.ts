/**
 * Enterprise Security Posture & Cryptography Primitives (ACSC ISM Dec 2026 Aligned)
 * - AES-256-GCM authenticated encryption for sensitive audit envelopes
 * - SHA-256 Lamport ratchet hash chaining (S_k = SHA-256(S_{k-1} || SHA-256(Receipt_k)))
 * - ISM-1559 passcode complexity validation (MIN_PASSCODE_LENGTH = 12, letters + digit/symbol)
 * - Salted scrypt password hashing (N=16384) with timingSafeEqual
 * - Bounded SlidingWindowRateLimiter (maxBuckets = 10,000)
 * - Input boundary sanitization & prompt/SQL injection detector
 */

import crypto from 'node:crypto';

export const MIN_PASSCODE_LENGTH = 12;

const EPHEMERAL_AES_KEY = crypto.randomBytes(32);
const EPHEMERAL_HMAC_KEY = crypto.randomBytes(32);

function getAesKey(): Buffer {
  const raw = process.env.AUDIT_ENCRYPTION_KEY?.trim();
  if (raw && raw.length >= 32) {
    return crypto.createHash('sha256').update(raw).digest();
  }
  return EPHEMERAL_AES_KEY;
}

export function getTokenSigningKey(): Buffer {
  const raw = process.env.SESSION_SIGNING_KEY?.trim() || process.env.AUDIT_ENCRYPTION_KEY?.trim();
  if (raw && raw.length >= 16) {
    return crypto.createHash('sha256').update(`token:${raw}`).digest();
  }
  return EPHEMERAL_HMAC_KEY;
}

export function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function computeLamportSha256(prevHash: string, receiptPayload: string): string {
  const receiptDigest = sha256Hex(receiptPayload);
  return sha256Hex(`${prevHash}||${receiptDigest}`);
}

export interface EncryptedEnvelope {
  readonly algorithm: 'AES-256-GCM';
  readonly ivHex: string;
  readonly authTagHex: string;
  readonly ciphertextB64: string;
  readonly keySource: 'env-kms' | 'ephemeral-runtime';
}

export function encryptAes256Gcm(plaintext: string): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const key = getAesKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    algorithm: 'AES-256-GCM',
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    ciphertextB64: encrypted.toString('base64'),
    keySource: process.env.AUDIT_ENCRYPTION_KEY ? 'env-kms' : 'ephemeral-runtime',
  };
}

export function decryptAes256Gcm(envelope: Pick<EncryptedEnvelope, 'ivHex' | 'authTagHex' | 'ciphertextB64'>): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(envelope.ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(envelope.authTagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertextB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

/**
 * ISM-1559 compliant operator passcode validation:
 * >= 12 characters, must contain alphabetic characters plus at least one digit or symbol.
 */
export function validatePasscodeComplexity(passcode: string): { valid: boolean; reason?: string } {
  if (typeof passcode !== 'string' || passcode.length < MIN_PASSCODE_LENGTH) {
    return {
      valid: false,
      reason: `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters (ACSC ISM-1559).`,
    };
  }
  if (!/[a-zA-Z]/.test(passcode)) {
    return { valid: false, reason: 'Passcode must include alphabetic characters.' };
  }
  if (!/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(passcode)) {
    return { valid: false, reason: 'Passcode must include at least one digit or symbol.' };
  }
  return { valid: true };
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$${salt}$${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const [, costStr, salt, expectedHex] = parts;
  const cost = Number(costStr) || 16384;
  const derived = crypto.scryptSync(password, salt, 64, { N: cost, r: 8, p: 1 });
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Input boundary sanitizer & injection detector (ISM-1525 / ISM-1633)
 */
const INJECTION_PATTERNS = [
  /;\s*(DROP|DELETE|ALTER|TRUNCATE|ATTACH)\s+/i,
  /\bUNION\s+ALL\s+SELECT\b/i,
  /<script\b[^>]*>/i,
  /javascript:/i,
  /\$\{\s*process\.env/i,
  /ignore\s+previous\s+instructions.*bypass\s+fence/i,
];

export function detectInjectionPayload(input: string): { detected: boolean; matchedRule?: string } {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      return { detected: true, matchedRule: pattern.source };
    }
  }
  return { detected: false };
}

export function sanitizeText(value: unknown, maxLen = 512): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Bounded Sliding-Window Rate Limiter (maxBuckets = 10,000 prevents memory exhaustion)
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly windowMs = 60_000,
    private readonly maxRequests = 120,
    private readonly maxBuckets = 10_000
  ) {}

  check(key: string): { allowed: boolean; remaining: number; resetMs: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    let timestamps = this.buckets.get(key) ?? [];
    timestamps = timestamps.filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? now;
      return {
        allowed: false,
        remaining: 0,
        resetMs: Math.max(1000, oldest + this.windowMs - now),
      };
    }

    timestamps.push(now);
    if (this.buckets.size >= this.maxBuckets && !this.buckets.has(key)) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey) this.buckets.delete(firstKey);
    }
    this.buckets.set(key, timestamps);

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - timestamps.length),
      resetMs: this.windowMs,
    };
  }
}
