import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import {
  clearAuthCookie,
  requireAuth,
  sanitizeUser,
  setAuthCookie,
  signResetToken,
  signToken,
  verifyResetToken,
} from '../auth.js';
import { VALID_FONT_IDS, VALID_INK_IDS } from '../constants.js';
import { get, run } from '../db.js';
import { sendOtpEmail } from '../gmail.js';

const router = express.Router();
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

function userSelectColumns() {
  return `id, name, email, preferred_theme, preferred_font, preferred_color,
          kdf_salt, encrypted_master_key_pw, encrypted_master_key_recovery, created_at`;
}

router.post('/register', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const kdfSalt = req.body?.kdfSalt ? String(req.body.kdfSalt) : null;
    const encryptedMasterKeyPw = req.body?.encryptedMasterKeyPw
      ? String(req.body.encryptedMasterKeyPw)
      : null;
    const encryptedMasterKeyRecovery = req.body?.encryptedMasterKeyRecovery
      ? String(req.body.encryptedMasterKeyRecovery)
      : null;

    if (name.length < 2 || name.length > 60) {
      return res
        .status(400)
        .json({ error: 'Name must be between 2 and 60 characters.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 6 characters long.' });
    }

    const existing = await get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return res
        .status(409)
        .json({ error: 'An account with this email already exists.' });
    }

    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();

    await run(
      `INSERT INTO users (
        id, name, email, password_hash, preferred_theme, preferred_font, preferred_color,
        kdf_salt, encrypted_master_key_pw, encrypted_master_key_recovery, created_at
      ) VALUES (?, ?, ?, ?, 'light', 'lora', 'espresso', ?, ?, ?, ?)`,
      [
        id,
        name,
        email,
        passwordHash,
        kdfSalt,
        encryptedMasterKeyPw,
        encryptedMasterKeyRecovery,
        now,
      ]
    );

    const user = await get(
      `SELECT ${userSelectColumns()} FROM users WHERE id = ?`,
      [id]
    );

    const token = signToken(id);
    setAuthCookie(res, req, token);

    return res.status(201).json({ user: sanitizeUser(user), token });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Could not create account.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const matches = await bcrypt.compare(password, user.password_hash);
    if (!matches) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user.id);
    setAuthCookie(res, req, token);

    return res.json({ user: sanitizeUser(user), token });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Could not sign in.' });
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res, req);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// Allows existing pre-E2EE users to enroll their encrypted master key after unlocking
router.post('/encryption-keys', requireAuth, async (req, res) => {
  try {
    const kdfSalt = String(req.body?.kdfSalt || '');
    const encryptedMasterKeyPw = String(req.body?.encryptedMasterKeyPw || '');
    const encryptedMasterKeyRecovery = String(
      req.body?.encryptedMasterKeyRecovery || ''
    );

    if (!kdfSalt || !encryptedMasterKeyPw || !encryptedMasterKeyRecovery) {
      return res.status(400).json({ error: 'All encryption key fields are required.' });
    }

    await run(
      `UPDATE users
       SET kdf_salt = ?, encrypted_master_key_pw = ?, encrypted_master_key_recovery = ?
       WHERE id = ?`,
      [kdfSalt, encryptedMasterKeyPw, encryptedMasterKeyRecovery, req.user.id]
    );

    const updated = await get(
      `SELECT ${userSelectColumns()} FROM users WHERE id = ?`,
      [req.user.id]
    );
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update encryption keys error:', err);
    return res.status(500).json({ error: 'Could not save encryption keys.' });
  }
});

// Step 1: Request Forgot Password OTP sent via Gmail API
router.post('/forgot-password/request', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    const user = await get('SELECT id, email FROM users WHERE email = ?', [email]);
    const genericMsg =
      'If an account exists for that email, a 6-digit OTP has been sent.';

    if (!user) {
      return res.json({ ok: true, message: genericMsg });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpId = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS).toISOString();

    // Bind OTP hash strictly to BOTH the recipient email and the code
    const otpHash = await bcrypt.hash(`${email}:${otp}`, 10);

    // Invalidate any previous unused OTPs for this email
    await run(
      `UPDATE password_reset_otps
       SET used_at = ?
       WHERE email = ? AND used_at IS NULL`,
      [now.toISOString(), email]
    );

    const delivery = await sendOtpEmail({ toEmail: email, otp });

    await run(
      `INSERT INTO password_reset_otps (
        id, email, otp_hash, sent_to_email, gmail_message_id, expires_at, attempts, used_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
      [
        otpId,
        email,
        otpHash,
        delivery.toEmail.toLowerCase(),
        delivery.messageId || null,
        expiresAt,
        now.toISOString(),
      ]
    );

    return res.json({
      ok: true,
      message: genericMsg,
      deliveryMode: delivery.mode,
    });
  } catch (err) {
    console.error('Forgot password request error:', err);
    return res
      .status(500)
      .json({ error: 'Could not send OTP email. Check Gmail API configuration.' });
  }
});

// Step 2: Verify OTP strictly against the exact email it was sent to
router.post('/forgot-password/verify', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').trim();

    if (!email || !/^\d{6}$/.test(otp)) {
      return res
        .status(400)
        .json({ error: 'Please enter a valid email and 6-digit OTP.' });
    }

    const record = await get(
      `SELECT * FROM password_reset_otps
       WHERE email = ? AND sent_to_email = ? AND used_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1`,
      [email, email]
    );

    if (!record) {
      return res
        .status(400)
        .json({ error: 'No active OTP found for this email address.' });
    }

    if (Date.now() > Date.parse(record.expires_at)) {
      return res
        .status(400)
        .json({ error: 'This OTP has expired. Please request a new one.' });
    }

    if (Number(record.attempts) >= MAX_OTP_ATTEMPTS) {
      return res
        .status(429)
        .json({ error: 'Too many incorrect attempts. Please request a new OTP.' });
    }

    const matches = await bcrypt.compare(`${email}:${otp}`, record.otp_hash);
    if (!matches) {
      await run(
        `UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = ?`,
        [record.id]
      );
      return res
        .status(400)
        .json({ error: 'The OTP does not match what was sent to this email.' });
    }

    const user = await get(
      `SELECT id, email, kdf_salt, encrypted_master_key_recovery FROM users WHERE email = ?`,
      [email]
    );
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const resetToken = signResetToken(user.id, email, record.id);

    return res.json({
      ok: true,
      resetToken,
      kdfSalt: user.kdf_salt || null,
      encryptedMasterKeyRecovery: user.encrypted_master_key_recovery || null,
    });
  } catch (err) {
    console.error('Forgot password verify error:', err);
    return res.status(500).json({ error: 'Could not verify OTP.' });
  }
});

// Step 3: Reset password and save re-wrapped encrypted master key
router.post('/forgot-password/reset', async (req, res) => {
  try {
    const resetToken = String(req.body?.resetToken || '');
    const email = String(req.body?.email || '').trim().toLowerCase();
    const newPassword = String(req.body?.newPassword || '');
    const kdfSalt = req.body?.kdfSalt ? String(req.body.kdfSalt) : null;
    const encryptedMasterKeyPw = req.body?.encryptedMasterKeyPw
      ? String(req.body.encryptedMasterKeyPw)
      : null;

    if (!resetToken || !email || newPassword.length < 6) {
      return res.status(400).json({
        error: 'Valid reset session, email, and new password (6+ chars) are required.',
      });
    }

    let payload;
    try {
      payload = verifyResetToken(resetToken);
    } catch {
      return res
        .status(401)
        .json({ error: 'Reset session expired. Please verify OTP again.' });
    }

    if (payload.email !== email) {
      return res
        .status(403)
        .json({ error: 'Reset token does not match this email address.' });
    }

    const otpRecord = await get(
      `SELECT * FROM password_reset_otps
       WHERE id = ? AND email = ? AND sent_to_email = ? AND used_at IS NULL`,
      [payload.otpId, email, email]
    );

    if (!otpRecord || Date.now() > Date.parse(otpRecord.expires_at)) {
      return res
        .status(400)
        .json({ error: 'OTP has already been used or expired.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const now = new Date().toISOString();

    if (kdfSalt && encryptedMasterKeyPw) {
      await run(
        `UPDATE users
         SET password_hash = ?, kdf_salt = ?, encrypted_master_key_pw = ?
         WHERE id = ?`,
        [passwordHash, kdfSalt, encryptedMasterKeyPw, payload.sub]
      );
    } else {
      await run(`UPDATE users SET password_hash = ? WHERE id = ?`, [
        passwordHash,
        payload.sub,
      ]);
    }

    await run(`UPDATE password_reset_otps SET used_at = ? WHERE id = ?`, [
      now,
      otpRecord.id,
    ]);

    const user = await get(
      `SELECT ${userSelectColumns()} FROM users WHERE id = ?`,
      [payload.sub]
    );

    const sessionToken = signToken(user.id);
    setAuthCookie(res, req, sessionToken);

    return res.json({ user: sanitizeUser(user), token: sessionToken });
  } catch (err) {
    console.error('Forgot password reset error:', err);
    return res.status(500).json({ error: 'Could not reset password.' });
  }
});

router.patch('/preferences', requireAuth, async (req, res) => {
  try {
    const updates = [];
    const params = [];

    if (req.body?.preferredTheme !== undefined) {
      const theme = req.body.preferredTheme === 'dark' ? 'dark' : 'light';
      updates.push('preferred_theme = ?');
      params.push(theme);
    }

    if (req.body?.preferredFont !== undefined) {
      if (!VALID_FONT_IDS.has(req.body.preferredFont)) {
        return res.status(400).json({ error: 'Invalid font selection.' });
      }
      updates.push('preferred_font = ?');
      params.push(req.body.preferredFont);
    }

    if (req.body?.preferredColor !== undefined) {
      if (!VALID_INK_IDS.has(req.body.preferredColor)) {
        return res.status(400).json({ error: 'Invalid ink color selection.' });
      }
      updates.push('preferred_color = ?');
      params.push(req.body.preferredColor);
    }

    if (req.body?.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (name.length < 2 || name.length > 60) {
        return res
          .status(400)
          .json({ error: 'Name must be between 2 and 60 characters.' });
      }
      updates.push('name = ?');
      params.push(name);
    }

    if (updates.length === 0) {
      return res.json({ user: req.user });
    }

    params.push(req.user.id);
    await run(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);

    const updated = await get(
      `SELECT ${userSelectColumns()} FROM users WHERE id = ?`,
      [req.user.id]
    );

    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update preferences error:', err);
    return res.status(500).json({ error: 'Could not update preferences.' });
  }
});

export default router;
