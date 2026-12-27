import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hearthbound-test-'));
process.env.SQLITE_PATH = path.join(tempDir, 'test-diary.db');
process.env.JWT_SECRET = 'test-secret-key-for-automated-suite-123456';

const { initDb, closeDb, get, run } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');

let server;
let baseUrl;

async function apiFetch(route, { method = 'GET', body, cookie } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const setCookie = res.headers.get('set-cookie');
  const nextCookie = setCookie ? setCookie.split(';')[0] : cookie;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, cookie: nextCookie };
}

test.before(async () => {
  await initDb();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('personal & group diary lifecycle, auto-save, index order, deletion logs, and 24h recovery', async () => {
  // 1. Register two users: Alice and Bob
  const aliceReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Alice', email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(aliceReg.status, 201);
  const aliceCookie = aliceReg.cookie;

  const bobReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: { name: 'Bob', email: 'bob@example.com', password: 'password123' },
  });
  assert.equal(bobReg.status, 201);
  const bobCookie = bobReg.cookie;

  // 2. Alice creates a personal diary and a group diary
  const personalRes = await apiFetch('/api/diaries', {
    method: 'POST',
    cookie: aliceCookie,
    body: { title: 'Alice Personal', diaryType: 'personal', coverStyle: 'walnut' },
  });
  assert.equal(personalRes.status, 201);
  assert.equal(personalRes.data.diary.inviteKey, null);

  const groupRes = await apiFetch('/api/diaries', {
    method: 'POST',
    cookie: aliceCookie,
    body: { title: 'Shared Journal', diaryType: 'group', coverStyle: 'mahogany' },
  });
  assert.equal(groupRes.status, 201);
  const groupDiary = groupRes.data.diary;
  assert.match(groupDiary.inviteKey, /^HB-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  // 3. Bob joins the group diary via key -> diary now has 2 owners
  const joinRes = await apiFetch('/api/diaries/join', {
    method: 'POST',
    cookie: bobCookie,
    body: { key: groupDiary.inviteKey.toLowerCase() },
  });
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.data.alreadyOwner, false);
  assert.equal(joinRes.data.diary.owners.length, 2);

  // 4. Bob creates Page 2 and auto-saves custom font, ink color, daily heading & content
  const p2Res = await apiFetch(`/api/diaries/${groupDiary.id}/pages`, {
    method: 'POST',
    cookie: bobCookie,
    body: { heading: 'Evening Walk' },
  });
  assert.equal(p2Res.status, 201);
  assert.equal(p2Res.data.page.pageNumber, 2);

  const saveRes = await apiFetch(
    `/api/diaries/${groupDiary.id}/pages/${p2Res.data.page.id}`,
    {
      method: 'PUT',
      cookie: bobCookie,
      body: {
        heading: 'Evening Walk by the River',
        content: 'Golden light across the water.',
        fontFamily: 'caveat',
        inkColor: 'sepia',
      },
    }
  );
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.data.page.fontFamily, 'caveat');
  assert.equal(saveRes.data.page.inkColor, 'sepia');

  // 5. Add Page 3, then delete Page 2 as Bob -> Page 3 renumbers to 2
  const p3Res = await apiFetch(`/api/diaries/${groupDiary.id}/pages`, {
    method: 'POST',
    cookie: bobCookie,
    body: { heading: 'Morning Coffee' },
  });
  assert.equal(p3Res.data.page.pageNumber, 3);

  const delRes = await apiFetch(
    `/api/diaries/${groupDiary.id}/pages/${p2Res.data.page.id}`,
    { method: 'DELETE', cookie: bobCookie }
  );
  assert.equal(delRes.status, 200);
  assert.equal(delRes.data.pages.length, 2);
  assert.equal(delRes.data.pages[1].pageNumber, 2);

  // 6. Verify DB-side deletion_logs recorded the deletion
  const dbLog = await get(
    `SELECT * FROM deletion_logs WHERE item_id = ?`,
    [p2Res.data.page.id]
  );
  assert.ok(dbLog);
  assert.equal(dbLog.deleted_by, bobReg.data.user.id);
  assert.equal(dbLog.heading, 'Evening Walk by the River');

  // 7. Only Bob (who deleted it) can see & retrieve it in /api/trash, NOT Alice
  const aliceTrash = await apiFetch('/api/trash', { cookie: aliceCookie });
  assert.equal(aliceTrash.data.items.length, 0);

  const bobTrash = await apiFetch('/api/trash', { cookie: bobCookie });
  assert.equal(bobTrash.data.items.length, 1);
  assert.equal(bobTrash.data.items[0].heading, 'Evening Walk by the River');

  // 8. Bob restores Page 2 within 24h -> restored back at Page 2, total 3 pages
  const restoreRes = await apiFetch(`/api/trash/${bobTrash.data.items[0].logId}/restore`, {
    method: 'POST',
    cookie: bobCookie,
  });
  assert.equal(restoreRes.status, 200);
  assert.equal(restoreRes.data.pageNumber, 2);

  const pagesAfter = await apiFetch(`/api/diaries/${groupDiary.id}/pages`, {
    cookie: aliceCookie,
  });
  assert.equal(pagesAfter.data.pages.length, 3);
  assert.equal(pagesAfter.data.pages[1].heading, 'Evening Walk by the River');
  assert.equal(pagesAfter.data.pages[2].pageNumber, 3);

  // 9. Verify 24h expiry blocks restoration while DB log remains
  const p4Res = await apiFetch(`/api/diaries/${groupDiary.id}/pages`, {
    method: 'POST',
    cookie: aliceCookie,
    body: { heading: 'Expired Note' },
  });
  await apiFetch(`/api/diaries/${groupDiary.id}/pages/${p4Res.data.page.id}`, {
    method: 'DELETE',
    cookie: aliceCookie,
  });

  const oldTimestamp = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
  await run(`UPDATE deletion_logs SET deleted_at = ? WHERE item_id = ?`, [
    oldTimestamp,
    p4Res.data.page.id,
  ]);

  const aliceTrashExpired = await apiFetch('/api/trash', { cookie: aliceCookie });
  assert.equal(aliceTrashExpired.data.items.length, 0);

  const expiredLog = await get(`SELECT id FROM deletion_logs WHERE item_id = ?`, [
    p4Res.data.page.id,
  ]);
  assert.ok(expiredLog);
  const expiredRestore = await apiFetch(`/api/trash/${expiredLog.id}/restore`, {
    method: 'POST',
    cookie: aliceCookie,
  });
  assert.equal(expiredRestore.status, 410);
});

test('E2EE key storage and Gmail OTP forgot-password strict email binding', async () => {
  // 1. Register user with client-side E2EE key bundle
  const reg = await apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Clara',
      email: 'clara@example.com',
      password: 'oldpassword123',
      kdfSalt: 'c2FsdDEyMzQ1Njc4',
      encryptedMasterKeyPw: 'ENC1:{"iv":"iv1","ct":"wrappedPwKey"}',
      encryptedMasterKeyRecovery: 'ENC1:{"iv":"iv2","ct":"wrappedRecoveryKey"}',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.kdfSalt, 'c2FsdDEyMzQ1Njc4');
  assert.equal(
    reg.data.user.encryptedMasterKeyRecovery,
    'ENC1:{"iv":"iv2","ct":"wrappedRecoveryKey"}'
  );

  // 2. Request OTP for Clara (console mode in tests)
  const reqOtp = await apiFetch('/api/auth/forgot-password/request', {
    method: 'POST',
    body: { email: 'clara@example.com' },
  });
  assert.equal(reqOtp.status, 200);

  const otpRow = await get(
    `SELECT * FROM password_reset_otps WHERE email = ? ORDER BY created_at DESC LIMIT 1`,
    ['clara@example.com']
  );
  assert.ok(otpRow);
  assert.equal(otpRow.sent_to_email, 'clara@example.com');

  // 3. Replace otp_hash with a known OTP hash to test strict email matching
  const bcrypt = (await import('bcryptjs')).default;
  const knownOtp = '482913';
  await run(`UPDATE password_reset_otps SET otp_hash = ? WHERE id = ?`, [
    await bcrypt.hash(`clara@example.com:${knownOtp}`, 4),
    otpRow.id,
  ]);

  // Wrong email must fail even with the exact same OTP
  const wrongEmail = await apiFetch('/api/auth/forgot-password/verify', {
    method: 'POST',
    body: { email: 'alice@example.com', otp: knownOtp },
  });
  assert.equal(wrongEmail.status, 400);

  // Wrong OTP for Clara must fail
  const wrongOtp = await apiFetch('/api/auth/forgot-password/verify', {
    method: 'POST',
    body: { email: 'clara@example.com', otp: '000000' },
  });
  assert.equal(wrongOtp.status, 400);

  // Correct email + OTP succeeds and returns encrypted recovery bundle
  const verified = await apiFetch('/api/auth/forgot-password/verify', {
    method: 'POST',
    body: { email: 'clara@example.com', otp: knownOtp },
  });
  assert.equal(verified.status, 200);
  assert.ok(verified.data.resetToken);
  assert.equal(
    verified.data.encryptedMasterKeyRecovery,
    'ENC1:{"iv":"iv2","ct":"wrappedRecoveryKey"}'
  );

  // Reset password with re-wrapped master key (token bound to clara@example.com)
  const badEmailReset = await apiFetch('/api/auth/forgot-password/reset', {
    method: 'POST',
    body: {
      resetToken: verified.data.resetToken,
      email: 'alice@example.com',
      newPassword: 'newpassword123',
    },
  });
  assert.equal(badEmailReset.status, 403);

  const resetOk = await apiFetch('/api/auth/forgot-password/reset', {
    method: 'POST',
    body: {
      resetToken: verified.data.resetToken,
      email: 'clara@example.com',
      newPassword: 'newpassword123',
      kdfSalt: 'c2FsdDEyMzQ1Njc4',
      encryptedMasterKeyPw: 'ENC1:{"iv":"iv3","ct":"rewrappedWithNewPw"}',
    },
  });
  assert.equal(resetOk.status, 200);
  assert.equal(
    resetOk.data.user.encryptedMasterKeyPw,
    'ENC1:{"iv":"iv3","ct":"rewrappedWithNewPw"}'
  );

  // OTP is single-use: reusing it fails
  const reuse = await apiFetch('/api/auth/forgot-password/verify', {
    method: 'POST',
    body: { email: 'clara@example.com', otp: knownOtp },
  });
  assert.equal(reuse.status, 400);
});
