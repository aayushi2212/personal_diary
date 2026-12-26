import express from 'express';
import { requireAuth } from '../auth.js';
import { RECOVERY_WINDOW_MS } from '../constants.js';
import { all, transaction } from '../db.js';
import { getOwnedDiary } from '../helpers.js';

const router = express.Router();

router.use(requireAuth);

// Only the person who deleted an item can see and restore it, and only within 24 hours.
router.get('/', async (req, res) => {
  try {
    const cutoffIso = new Date(Date.now() - RECOVERY_WINDOW_MS).toISOString();
    const rows = await all(
      `SELECT id, item_type, item_id, diary_id, diary_title, page_number,
              entry_date, heading, content_snapshot, font_family, ink_color,
              deleted_at
       FROM deletion_logs
       WHERE deleted_by = ?
         AND restored_at IS NULL
         AND deleted_at >= ?
       ORDER BY deleted_at DESC`,
      [req.user.id, cutoffIso]
    );

    const nowMs = Date.now();
    const items = rows.map((r) => {
      const deletedMs = Date.parse(r.deleted_at);
      const expiresAtMs = deletedMs + RECOVERY_WINDOW_MS;
      return {
        logId: r.id,
        itemType: r.item_type,
        itemId: r.item_id,
        diaryId: r.diary_id,
        diaryTitle: r.diary_title,
        pageNumber: r.page_number,
        entryDate: r.entry_date,
        heading: r.heading || '',
        preview:
          r.item_type === 'page'
            ? String(r.content_snapshot || '').slice(0, 140)
            : '',
        fontFamily: r.font_family || 'lora',
        inkColor: r.ink_color || 'espresso',
        deletedAt: r.deleted_at,
        expiresAt: new Date(expiresAtMs).toISOString(),
        remainingMs: Math.max(0, expiresAtMs - nowMs),
      };
    });

    return res.json({ items });
  } catch (err) {
    console.error('Fetch recoverable trash error:', err);
    return res
      .status(500)
      .json({ error: 'Could not load recently deleted items.' });
  }
});

router.post('/:logId/restore', async (req, res) => {
  try {
    const outcome = await transaction(async (tx) => {
      const log = await tx.get(
        `SELECT * FROM deletion_logs
         WHERE id = ? AND deleted_by = ? AND restored_at IS NULL`,
        [req.params.logId, req.user.id]
      );

      if (!log) {
        return {
          status: 404,
          error: 'Deleted item not found or already restored.',
        };
      }

      const deletedMs = Date.parse(log.deleted_at);
      if (Date.now() - deletedMs > RECOVERY_WINDOW_MS) {
        return {
          status: 410,
          error: 'The 24-hour recovery window for this item has expired.',
        };
      }

      const now = new Date().toISOString();

      if (log.item_type === 'diary') {
        const diary = await tx.get(`SELECT * FROM diaries WHERE id = ?`, [
          log.item_id,
        ]);
        if (!diary) {
          return { status: 404, error: 'Diary record no longer exists.' };
        }

        await tx.run(
          `UPDATE diaries SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?`,
          [now, diary.id]
        );
        await tx.run(`UPDATE deletion_logs SET restored_at = ? WHERE id = ?`, [
          now,
          log.id,
        ]);

        return { status: 200, restoredType: 'diary', diaryId: diary.id };
      }

      if (log.item_type === 'page') {
        const diary = await getOwnedDiary(log.diary_id, req.user.id, tx);
        if (!diary) {
          return {
            status: 409,
            error:
              'Restore the parent diary first (or ensure you are still an owner) before restoring this page.',
          };
        }

        const page = await tx.get(`SELECT * FROM pages WHERE id = ?`, [
          log.item_id,
        ]);
        if (!page) {
          return { status: 404, error: 'Page record no longer exists.' };
        }

        // Load current active pages to insert the restored page cleanly in sequence
        const activePages = await tx.all(
          `SELECT id, page_number FROM pages
           WHERE diary_id = ? AND deleted_at IS NULL
           ORDER BY page_number ASC, created_at ASC`,
          [diary.id]
        );

        const targetIndex = Math.max(
          0,
          Math.min(
            activePages.length,
            Number(log.page_number || activePages.length + 1) - 1
          )
        );

        await tx.run(
          `UPDATE pages SET deleted_at = NULL, deleted_by = NULL, updated_at = ? WHERE id = ?`,
          [now, page.id]
        );

        const reordered = [...activePages];
        reordered.splice(targetIndex, 0, { id: page.id });

        for (let i = 0; i < reordered.length; i += 1) {
          await tx.run(`UPDATE pages SET page_number = ? WHERE id = ?`, [
            i + 1,
            reordered[i].id,
          ]);
        }

        await tx.run(`UPDATE diaries SET updated_at = ? WHERE id = ?`, [
          now,
          diary.id,
        ]);
        await tx.run(`UPDATE deletion_logs SET restored_at = ? WHERE id = ?`, [
          now,
          log.id,
        ]);

        return {
          status: 200,
          restoredType: 'page',
          diaryId: diary.id,
          pageId: page.id,
          pageNumber: targetIndex + 1,
        };
      }

      return { status: 400, error: 'Unsupported item type.' };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json({ error: outcome.error });
    }

    return res.json({ ok: true, ...outcome });
  } catch (err) {
    console.error('Restore deleted item error:', err);
    return res.status(500).json({ error: 'Could not restore item.' });
  }
});

export default router;
