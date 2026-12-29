import crypto from 'node:crypto';
import express from 'express';
import { requireAuth } from '../auth.js';
import { VALID_FONT_IDS, VALID_INK_IDS } from '../constants.js';
import { all, get, run, transaction } from '../db.js';
import {
  formatDiary,
  formatPage,
  getDiaryOwners,
  getOwnedDiary,
  todayIsoDate,
} from '../helpers.js';

const router = express.Router({ mergeParams: true });

router.use(requireAuth);

async function fetchDiaryPages(diaryId, db = { all, run }) {
  const rows = await db.all(
    `SELECT p.*,
            cu.name AS created_by_name,
            uu.name AS updated_by_name
     FROM pages p
     LEFT JOIN users cu ON cu.id = p.created_by
     LEFT JOIN users uu ON uu.id = p.updated_by
     WHERE p.diary_id = ? AND p.deleted_at IS NULL
     ORDER BY p.page_number ASC, p.created_at ASC`,
    [diaryId]
  );

  // Self-heal any non-sequential page numbers (e.g. "Page 35 of 31")
  let needsRenumber = false;
  for (let i = 0; i < rows.length; i += 1) {
    if (Number(rows[i].page_number) !== i + 1) {
      needsRenumber = true;
      break;
    }
  }
  if (needsRenumber && typeof db.run === 'function') {
    for (let i = 0; i < rows.length; i += 1) {
      const expected = i + 1;
      if (Number(rows[i].page_number) !== expected) {
        await db.run(`UPDATE pages SET page_number = ? WHERE id = ?`, [
          expected,
          rows[i].id,
        ]);
        rows[i].page_number = expected;
      }
    }
  }

  return rows.map(formatPage);
}

router.get('/', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    const pages = await fetchDiaryPages(diary.id);
    const owners = await getDiaryOwners(diary.id);

    return res.json({
      diary: formatDiary(diary, owners, pages.length),
      pages,
    });
  } catch (err) {
    console.error('Fetch pages error:', err);
    return res.status(500).json({ error: 'Could not load diary pages.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    const entryDate = String(req.body?.entryDate || todayIsoDate()).slice(0, 20);
    const heading = String(req.body?.heading ?? '').slice(0, 2000);
    const content = String(req.body?.content ?? '');
    const fontFamily = VALID_FONT_IDS.has(req.body?.fontFamily)
      ? req.body.fontFamily
      : req.user.preferredFont || 'lora';
    const inkColor = VALID_INK_IDS.has(req.body?.inkColor)
      ? req.body.inkColor
      : req.user.preferredColor || 'espresso';

    const pageId = crypto.randomUUID();
    const now = new Date().toISOString();

    const createdPage = await transaction(async (tx) => {
      const activeRows = await tx.all(
        `SELECT id, page_number FROM pages
         WHERE diary_id = ? AND deleted_at IS NULL
         ORDER BY page_number ASC, created_at ASC`,
        [diary.id]
      );
      for (let i = 0; i < activeRows.length; i += 1) {
        if (Number(activeRows[i].page_number) !== i + 1) {
          await tx.run(`UPDATE pages SET page_number = ? WHERE id = ?`, [
            i + 1,
            activeRows[i].id,
          ]);
        }
      }
      const nextNum = activeRows.length + 1;

      await tx.run(
        `INSERT INTO pages (
          id, diary_id, page_number, entry_date, heading, content,
          font_family, ink_color, created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          pageId,
          diary.id,
          nextNum,
          entryDate,
          heading || `Day ${nextNum}`,
          content,
          fontFamily,
          inkColor,
          req.user.id,
          req.user.id,
          now,
          now,
        ]
      );

      await tx.run(`UPDATE diaries SET updated_at = ? WHERE id = ?`, [
        now,
        diary.id,
      ]);

      const row = await tx.get(
        `SELECT p.*, cu.name AS created_by_name, uu.name AS updated_by_name
         FROM pages p
         LEFT JOIN users cu ON cu.id = p.created_by
         LEFT JOIN users uu ON uu.id = p.updated_by
         WHERE p.id = ?`,
        [pageId]
      );
      return formatPage(row);
    });

    return res.status(201).json({ page: createdPage });
  } catch (err) {
    console.error('Create page error:', err);
    return res.status(500).json({ error: 'Could not create page.' });
  }
});

router.put('/:pageId', async (req, res) => {
  try {
    const diary = await getOwnedDiary(req.params.diaryId, req.user.id);
    if (!diary) {
      return res.status(404).json({ error: 'Diary not found.' });
    }

    const existing = await get(
      `SELECT * FROM pages WHERE id = ? AND diary_id = ? AND deleted_at IS NULL`,
      [req.params.pageId, diary.id]
    );
    if (!existing) {
      return res.status(404).json({ error: 'Page not found.' });
    }

    const entryDate =
      req.body?.entryDate !== undefined
        ? String(req.body.entryDate).slice(0, 20)
        : existing.entry_date;
    const heading =
      req.body?.heading !== undefined
        ? String(req.body.heading).slice(0, 2000)
        : existing.heading;
    const content =
      req.body?.content !== undefined ? String(req.body.content) : existing.content;
    const fontFamily = VALID_FONT_IDS.has(req.body?.fontFamily)
      ? req.body.fontFamily
      : existing.font_family;
    const inkColor = VALID_INK_IDS.has(req.body?.inkColor)
      ? req.body.inkColor
      : existing.ink_color;

    const now = new Date().toISOString();

    await run(
      `UPDATE pages
       SET entry_date = ?, heading = ?, content = ?, font_family = ?, ink_color = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        entryDate,
        heading,
        content,
        fontFamily,
        inkColor,
        req.user.id,
        now,
        existing.id,
      ]
    );

    await run(`UPDATE diaries SET updated_at = ? WHERE id = ?`, [now, diary.id]);

    const updated = await get(
      `SELECT p.*, cu.name AS created_by_name, uu.name AS updated_by_name
       FROM pages p
       LEFT JOIN users cu ON cu.id = p.created_by
       LEFT JOIN users uu ON uu.id = p.updated_by
       WHERE p.id = ?`,
      [existing.id]
    );

    return res.json({ page: formatPage(updated) });
  } catch (err) {
    console.error('Update page error:', err);
    return res.status(500).json({ error: 'Could not save page.' });
  }
});

router.delete('/:pageId', async (req, res) => {
  try {
    const result = await transaction(async (tx) => {
      const diary = await getOwnedDiary(req.params.diaryId, req.user.id, tx);
      if (!diary) return { status: 404, error: 'Diary not found.' };

      const page = await tx.get(
        `SELECT * FROM pages WHERE id = ? AND diary_id = ? AND deleted_at IS NULL`,
        [req.params.pageId, diary.id]
      );
      if (!page) return { status: 404, error: 'Page not found.' };

      const now = new Date().toISOString();

      await tx.run(
        `UPDATE pages SET deleted_at = ?, deleted_by = ?, updated_at = ? WHERE id = ?`,
        [now, req.user.id, now, page.id]
      );

      // Permanent database-side deletion log (never exposed via any admin UI)
      await tx.run(
        `INSERT INTO deletion_logs (
          id, item_type, item_id, diary_id, diary_title, page_number,
          entry_date, heading, content_snapshot, font_family, ink_color,
          deleted_by, deleted_by_name, deleted_at, restored_at
        ) VALUES (?, 'page', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          crypto.randomUUID(),
          page.id,
          diary.id,
          diary.title,
          page.page_number,
          page.entry_date,
          page.heading,
          page.content,
          page.font_family,
          page.ink_color,
          req.user.id,
          req.user.name,
          now,
        ]
      );

      // Re-number remaining active pages sequentially so page numbers & index stay clean
      const remaining = await tx.all(
        `SELECT id FROM pages
         WHERE diary_id = ? AND deleted_at IS NULL
         ORDER BY page_number ASC, created_at ASC`,
        [diary.id]
      );

      for (let i = 0; i < remaining.length; i += 1) {
        await tx.run(`UPDATE pages SET page_number = ? WHERE id = ?`, [
          i + 1,
          remaining[i].id,
        ]);
      }

      await tx.run(`UPDATE diaries SET updated_at = ? WHERE id = ?`, [
        now,
        diary.id,
      ]);

      const pages = await fetchDiaryPages(diary.id, tx);
      return { status: 200, pages };
    });

    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error });
    }

    return res.json({ ok: true, pages: result.pages });
  } catch (err) {
    console.error('Delete page error:', err);
    return res.status(500).json({ error: 'Could not delete page.' });
  }
});

export default router;
