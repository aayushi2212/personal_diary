import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import {
  clearAuthCookie,
  requireAuth,
  sanitizeUser,
  setAuthCookie,
  signToken,
} from '../auth.js';
import { VALID_FONT_IDS, VALID_INK_IDS } from '../constants.js';
import { get, run } from '../db.js';

const router = express.Router();

router.post('/register', async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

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
      `INSERT INTO users (id, name, email, password_hash, preferred_theme, preferred_font, preferred_color, created_at)
       VALUES (?, ?, ?, ?, 'light', 'lora', 'espresso', ?)`,
      [id, name, email, passwordHash, now]
    );

    const user = await get(
      `SELECT id, name, email, preferred_theme, preferred_font, preferred_color, created_at
       FROM users WHERE id = ?`,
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
      `SELECT id, name, email, preferred_theme, preferred_font, preferred_color, created_at
       FROM users WHERE id = ?`,
      [req.user.id]
    );

    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('Update preferences error:', err);
    return res.status(500).json({ error: 'Could not update preferences.' });
  }
});

export default router;
