import crypto from 'node:crypto';
import express from 'express';
import { requireAuth } from '../auth.js';
import { all, get, run, transaction } from '../db.js';
import {
  formatDiary,
  generateInviteKey,
  getDiaryOwners,
  getOwnedDiary,
  todayIsoDate,
} from '../helpers.js';

const router = express.Router();
const VALID_COVERS = new Set(['walnut', 'tan', 'mahogany', 'sand', 'espresso']);

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const rows = await all(
      `SELECT d.*, o.encrypted_diary_key AS owner_encrypted_diary_key
       FROM diaries d
       INNER JOIN diary_owners o ON o.diary_id = d.id
       WHERE o.user_id = ? AND d.deleted_at IS NULL
       ORDER BY d.updated_at DESC`,
      [req.user.id]
    );

    const diaries = await Promise.all(
      rows.map(async (row) => {
        const owners = await getDiaryOwners(row.id);
        const countRow = await get(
          `SELECT COUNT(*) AS cnt FROM pages WHERE diary_id = ? AND deleted_at IS NULL`,
          [row.id]
        );
        return formatDiary(row, owners, countRow?.cnt ?? 0);
      })
    );

    return res.json({ diaries });
  } catch (err) {
    console.error('List diaries error:', err);
    return res.status(500).json({ error: 'Could not load diaries.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const description = String(req.body?.description || '').trim();
    const diaryType = req.body?.diaryType === 'group' ? 'group' : 'personal';
    const coverStyle = VALID_COVERS.has(req.body?.coverStyle)
      ? req.body.coverStyle
      : diaryType === 'group'
        ? 'mahogany'
        : 'walnut';

    if (title.length < 1 || title.length > 80) {
      return res
        .status(400)
        .json({ error: 'Diary title must be between 1 and 80 characters.' });
    }

    const diaryId = crypto.randomUUID();
    const pageId = crypto.randomUUID();
    const now = new Date().toISOString();
    const inviteKey = diaryType === 'group' ? generateInviteKey() : null;
    const entryDate = todayIsoDate();
    const encryptedDiaryKey = req.body?.encryptedDiaryKey
      ? String(req.body.encryptedDiaryKey)
      : null;
    const encryptedDiaryKeyInvite =
      diaryType === 'group' && req.body?.encryptedDiaryKeyInvite
        ? String(req.body.encryptedDiaryKeyInvite)
        : null;
    const initialHeading = req.body?.initialHeading
      ? String(req.body.initialHeading).slice(0, 2000)
      : 'First Page';
    const initialContent = req.body?.initialContent
      ? String(req.body.initialContent)
      : '';

    const createdDiary = await transaction(async (tx) => {
      await tx.run(
        `INSERT INTO diaries (
          id, title, description, diary_type, invite_key, encrypted_diary_key_invite,
          cover_style, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          diaryId,
          title,
          description.slice(0, 240),
          diaryType,
          inviteKey,
          encryptedDiaryKeyInvite,
          coverStyle,
          req.user.id,
          now,
          now,
        ]
      );

      await tx.run(
        `INSERT INTO diary_owners (diary_id, user_id, role, encrypted_diary_key, joined_at)
         VALUES (?, ?, 'owner', ?, ?)`,
        [diaryId, req.user.id, encryptedDiaryKey, now]
      );

      await tx.run(
        `INSERT INTO pages (id, diary_id, page_number, entry_date, heading, content, font_family, ink_color, created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pageId,
          diaryId,
          entryDate,
          initialHeading,
          initialContent,
          req.user.preferredFont || 'lora',
          req.user.preferredColor || 'espresso',
          req.user.id,
          req.user.id,
          now,
          now,
        ]
      );

      const row = await tx.get(
        `SELECT d.*, o.encrypted_diary_key AS owner_encrypted_diary_key
         FROM diaries d
         INNER JOIN diary_owners o ON o.diary_id = d.id AND o.user_id = ?
         WHERE d.id = ?`,
        [req.user.id, diaryId]
      );
      const owners = await getDiaryOwners(diaryId, tx);
      return formatDiary(row, owners, 1);
    });

    return res.status(201).json({ diary: createdDiary });
  } catch (err) {
    console.error('Create diary error:', err);
    return res.status(500).json({ error: 'Could not create diary.' });
  }
});

router.post('/join', async (req, res) => {
  try {
    const key = String(req.body?.key || '')
      .trim()
      .split('#')[0]
      .toUpperCase();

    if (!key) {
      return res.status(400).json({ error: 'Please enter a diary invite key.' });
    }

    const diary = await get(
      `SELECT * FROM diaries WHERE invite_key = ? AND diary_type = 'group' AND deleted_at IS NULL`,
      [key]
    );

    if (!diary) {
      return res
        .status(404)
        .json({ error: 'No active group diary found with that key.' });
    }

    const existingOwner = await get(
      `SELECT * FROM diary_owners WHERE diary_id = ? AND user_id = ?`,
      [diary.id, req.user.id]
    );

    let alreadyOwner = true;
    if (!existingOwner) {
      alreadyOwner = false;
      const now = new Date().toISOString();
      await run(
        `INSERT INTO diary_owners (diary_id, user_id, role, encrypted_diary_key, joined_at)
         VALUES (?, ?, 'owner', NULL, ?)`,
        [diary.id, req.user.id, now]
      );
    }

    const row = await get(
      `SELECT d.*, o.encrypted_diary_key AS owner_encrypted_diary_key
       FROM diaries d
       INNER JOIN diary_owners o ON o.diary_id = d.id AND o.user_id = ?
       WHERE d.id = ?`,
      [req.user.id, diary.id]
    );
    const owners = await getDiaryOwners(diary.id);
    const countRow = await get(
      `SELECT COUNT(*) AS cnt FROM pages WHERE diary_id = ? AND deleted_at IS NULL`,
      [diary.id]
    );

    return res.json({
      diary: formatDiary(row, owners, countRow?.cnt ?? 0),
      alreadyOwner,
    });
  } catch (err) {
    console.error('Join diary error:', err);
    return res.status(500).json({ error: 'Could not join diary.' });
  }
});

// Store this owner's wrapped copy of the diary encryption key (ciphertext only)
router.put('/:diaryId/owner-key', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    const encryptedDiaryKey = String(req.body?.encryptedDiaryKey || '');
    if (!encryptedDiaryKey) {
      return res.status(400).json({ error: 'encryptedDiaryKey is required.' });
    }

    await run(
      `UPDATE diary_owners SET encrypted_diary_key = ? WHERE diary_id = ? AND user_id = ?`,
      [encryptedDiaryKey, diary.id, req.user.id]
    );

    if (req.body?.encryptedDiaryKeyInvite && diary.diary_type === 'group') {
      await run(
        `UPDATE diaries SET encrypted_diary_key_invite = ? WHERE id = ?`,
        [String(req.body.encryptedDiaryKeyInvite), diary.id]
      );
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('Save owner key error:', err);
    return res.status(500).json({ error: 'Could not save diary key.' });
  }
});

router.patch('/:diaryId', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    const title =
      req.body?.title !== undefined
        ? String(req.body.title).trim()
        : diary.title;
    const description =
      req.body?.description !== undefined
        ? String(req.body.description).trim().slice(0, 240)
        : diary.description;
    const coverStyle = VALID_COVERS.has(req.body?.coverStyle)
      ? req.body.coverStyle
      : diary.cover_style;

    if (title.length < 1 || title.length > 80) {
      return res
        .status(400)
        .json({ error: 'Diary title must be between 1 and 80 characters.' });
    }

    const now = new Date().toISOString();
    await run(
      `UPDATE diaries SET title = ?, description = ?, cover_style = ?, updated_at = ? WHERE id = ?`,
      [title, description, coverStyle, now, diary.id]
    );

    const updated = await get('SELECT * FROM diaries WHERE id = ?', [diary.id]);
    const owners = await getDiaryOwners(diary.id);
    const countRow = await get(
      `SELECT COUNT(*) AS cnt FROM pages WHERE diary_id = ? AND deleted_at IS NULL`,
      [diary.id]
    );

    return res.json({ diary: formatDiary(updated, owners, countRow?.cnt ?? 0) });
  } catch (err) {
    console.error('Update diary error:', err);
    return res.status(500).json({ error: 'Could not update diary.' });
  }
});

router.post('/:diaryId/regenerate-key', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }
    if (diary.diary_type !== 'group') {
      return res
        .status(400)
        .json({ error: 'Only group diaries use collaboration keys.' });
    }

    const newKey = generateInviteKey();
    const now = new Date().toISOString();
    await run(`UPDATE diaries SET invite_key = ?, updated_at = ? WHERE id = ?`, [
      newKey,
      now,
      diary.id,
    ]);

    const updated = await get('SELECT * FROM diaries WHERE id = ?', [diary.id]);
    const owners = await getDiaryOwners(diary.id);
    const countRow = await get(
      `SELECT COUNT(*) AS cnt FROM pages WHERE diary_id = ? AND deleted_at IS NULL`,
      [diary.id]
    );

    return res.json({ diary: formatDiary(updated, owners, countRow?.cnt ?? 0) });
  } catch (err) {
    console.error('Regenerate key error:', err);
    return res.status(500).json({ error: 'Could not regenerate diary key.' });
  }
});

router.delete('/:diaryId', async (req, res) => {
  try {
    const result = await transaction(async (tx) => {
      const diary = await getOwnedDiary(req.params.diaryId, req.user.id, tx);
      if (!diary) return null;

      const countRow = await tx.get(
        `SELECT COUNT(*) AS cnt FROM pages WHERE diary_id = ? AND deleted_at IS NULL`,
        [diary.id]
      );

      const now = new Date().toISOString();
      await tx.run(
        `UPDATE diaries SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`,
        [now, req.user.id, now, diary.id]
      );

      await tx.run(
        `INSERT INTO deletion_logs (
          id, item_type, item_id, diary_id, diary_title, page_number,
          entry_date, heading, content_snapshot, font_family, ink_color,
          deleted_by, deleted_by_name, deleted_at, restored_at
        ) VALUES (?, 'diary', ?, ?, ?, NULL, NULL, ?, ?, NULL, NULL, ?, ?, ?, NULL)`,
        [
          crypto.randomUUID(),
          diary.id,
          diary.id,
          diary.title,
          diary.title,
          JSON.stringify({
            description: diary.description || '',
            diaryType: diary.diary_type,
            pageCount: Number(countRow?.cnt ?? 0),
          }),
          req.user.id,
          req.user.name,
          now,
        ]
      );

      return { id: diary.id, deletedAt: now };
    });

    if (!result) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Delete diary error:', err);
    return res.status(500).json({ error: 'Could not delete diary.' });
  }
});

export default router;
