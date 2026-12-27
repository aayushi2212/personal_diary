import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { get } from './db.js';

const COOKIE_NAME = 'hearthbound_session';

function resolveJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }

  const secretPath = path.resolve(process.cwd(), 'data', '.jwt_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

const JWT_SECRET = resolveJwtSecret();

export function signToken(userId) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '30d' });
}

export function signResetToken(userId, email, otpId) {
  return jwt.sign(
    { sub: userId, email, otpId, purpose: 'password_reset' },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
}

export function verifyResetToken(token) {
  const payload = jwt.verify(token, JWT_SECRET);
  if (payload.purpose !== 'password_reset') {
    throw new Error('Invalid reset token purpose.');
  }
  return payload;
}

export function setAuthCookie(res, req, token) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.FORCE_HTTPS_COOKIES === 'true';

  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res, req) {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.FORCE_HTTPS_COOKIES === 'true';

  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    path: '/',
  });
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    preferredTheme: row.preferred_theme || 'light',
    preferredFont: row.preferred_font || 'lora',
    preferredColor: row.preferred_color || 'espresso',
    kdfSalt: row.kdf_salt || null,
    encryptedMasterKeyPw: row.encrypted_master_key_pw || null,
    encryptedMasterKeyRecovery: row.encrypted_master_key_recovery || null,
    createdAt: row.created_at,
  };
}

export async function requireAuth(req, res, next) {
  try {
    let token = req.cookies?.[COOKIE_NAME];
    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.slice(7).trim();
    }

    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const payload = jwt.verify(token, JWT_SECRET);
    const user = await get(
      `SELECT id, name, email, preferred_theme, preferred_font, preferred_color,
              kdf_salt, encrypted_master_key_pw, encrypted_master_key_recovery, created_at
       FROM users WHERE id = ?`,
      [payload.sub]
    );

    if (!user) {
      return res.status(401).json({ error: 'Session is no longer valid.' });
    }

    req.user = sanitizeUser(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
}
