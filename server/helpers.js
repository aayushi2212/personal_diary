import crypto from 'node:crypto';
import { all, get } from './db.js';

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteKey() {
  const part = (len) => {
    let out = '';
    const bytes = crypto.randomBytes(len);
    for (let i = 0; i < len; i += 1) {
      out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
    }
    return out;
  };
  return `HB-${part(4)}-${part(4)}`;
}

export function todayIsoDate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export async function getOwnedDiary(diaryId, userId, db = { get, all }) {
  const diary = await db.get(
    `SELECT d.*, o.encrypted_diary_key AS owner_encrypted_diary_key
     FROM diaries d
     INNER JOIN diary_owners o ON o.diary_id = d.id
     WHERE d.id = ? AND o.user_id = ? AND d.deleted_at IS NULL`,
    [diaryId, userId]
  );
  return diary;
}

export async function getDiaryOwners(diaryId, db = { all }) {
  return db.all(
    `SELECT u.id, u.name, u.email, o.role, o.joined_at
     FROM diary_owners o
     INNER JOIN users u ON u.id = o.user_id
     WHERE o.diary_id = ?
     ORDER BY o.joined_at ASC`,
    [diaryId]
  );
}

export function formatDiary(row, owners = [], pageCount = 0) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    diaryType: row.diary_type,
    inviteKey: row.diary_type === 'group' ? row.invite_key : null,
    encryptedDiaryKeyInvite:
      row.diary_type === 'group' ? row.encrypted_diary_key_invite || null : null,
    encryptedDiaryKey: row.owner_encrypted_diary_key || null,
    coverStyle: row.cover_style || 'walnut',
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    pageCount: Number(pageCount || 0),
    owners: owners.map((o) => ({
      id: o.id,
      name: o.name,
      email: o.email,
      role: o.role,
      joinedAt: o.joined_at,
    })),
  };
}

export function formatPage(row) {
  return {
    id: row.id,
    diaryId: row.diary_id,
    pageNumber: Number(row.page_number),
    entryDate: row.entry_date,
    heading: row.heading || '',
    content: row.content || '',
    fontFamily: row.font_family || 'lora',
    inkColor: row.ink_color || 'espresso',
    createdBy: row.created_by,
    createdByName: row.created_by_name || '',
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
