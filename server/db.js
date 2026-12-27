import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

const usePostgres = Boolean(process.env.DATABASE_URL);
let sqliteDb = null;
let pgPool = null;

function convertPlaceholders(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createSqliteWrapper(db) {
  return {
    async get(sql, params = []) {
      const stmt = db.prepare(sql);
      const row = stmt.get(...params);
      return row ?? null;
    },
    async all(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.all(...params);
    },
    async run(sql, params = []) {
      const stmt = db.prepare(sql);
      return stmt.run(...params);
    },
  };
}

function createPgWrapper(client) {
  return {
    async get(sql, params = []) {
      const res = await client.query(convertPlaceholders(sql), params);
      return res.rows[0] ?? null;
    },
    async all(sql, params = []) {
      const res = await client.query(convertPlaceholders(sql), params);
      return res.rows;
    },
    async run(sql, params = []) {
      const res = await client.query(convertPlaceholders(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
  };
}

export async function initDb() {
  if (usePostgres) {
    const isLocal =
      process.env.DATABASE_URL.includes('localhost') ||
      process.env.DATABASE_URL.includes('127.0.0.1') ||
      process.env.PGSSLMODE === 'disable';

    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: isLocal ? false : { rejectUnauthorized: false },
    });
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    const sqlitePath =
      process.env.SQLITE_PATH ||
      path.resolve(process.cwd(), 'data', 'diary.db');
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    sqliteDb = new DatabaseSync(sqlitePath);
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
  }

  const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      preferred_theme TEXT NOT NULL DEFAULT 'light',
      preferred_font TEXT NOT NULL DEFAULT 'lora',
      preferred_color TEXT NOT NULL DEFAULT 'espresso',
      kdf_salt TEXT,
      encrypted_master_key_pw TEXT,
      encrypted_master_key_recovery TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS diaries (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      diary_type TEXT NOT NULL DEFAULT 'personal',
      invite_key TEXT UNIQUE,
      encrypted_diary_key_invite TEXT,
      cover_style TEXT NOT NULL DEFAULT 'walnut',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      deleted_by TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS diary_owners (
      diary_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      encrypted_diary_key TEXT,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (diary_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS password_reset_otps (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      sent_to_email TEXT NOT NULL,
      gmail_message_id TEXT,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      diary_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      entry_date TEXT NOT NULL,
      heading TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      font_family TEXT NOT NULL DEFAULT 'lora',
      ink_color TEXT NOT NULL DEFAULT 'espresso',
      created_by TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      deleted_by TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS deletion_logs (
      id TEXT PRIMARY KEY,
      item_type TEXT NOT NULL,
      item_id TEXT NOT NULL,
      diary_id TEXT NOT NULL,
      diary_title TEXT NOT NULL,
      page_number INTEGER,
      entry_date TEXT,
      heading TEXT,
      content_snapshot TEXT,
      font_family TEXT,
      ink_color TEXT,
      deleted_by TEXT NOT NULL,
      deleted_by_name TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      restored_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_diary_owners_user ON diary_owners(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_pages_diary_active ON pages(diary_id, deleted_at, page_number)`,
    `CREATE INDEX IF NOT EXISTS idx_deletion_logs_user_time ON deletion_logs(deleted_by, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS idx_password_reset_otps_email ON password_reset_otps(email, created_at)`,
  ];

  for (const stmt of schemaStatements) {
    await run(stmt);
  }

  // Safe additive migrations for existing SQLite / PostgreSQL databases
  const migrations = [
    `ALTER TABLE users ADD COLUMN kdf_salt TEXT`,
    `ALTER TABLE users ADD COLUMN encrypted_master_key_pw TEXT`,
    `ALTER TABLE users ADD COLUMN encrypted_master_key_recovery TEXT`,
    `ALTER TABLE diaries ADD COLUMN encrypted_diary_key_invite TEXT`,
    `ALTER TABLE diary_owners ADD COLUMN encrypted_diary_key TEXT`,
  ];

  for (const stmt of migrations) {
    try {
      await run(stmt);
    } catch {
      // Column already exists
    }
  }
}

export function getDbEngine() {
  return usePostgres ? 'postgres' : 'sqlite';
}

export async function get(sql, params = []) {
  if (usePostgres) {
    return createPgWrapper(pgPool).get(sql, params);
  }
  return createSqliteWrapper(sqliteDb).get(sql, params);
}

export async function all(sql, params = []) {
  if (usePostgres) {
    return createPgWrapper(pgPool).all(sql, params);
  }
  return createSqliteWrapper(sqliteDb).all(sql, params);
}

export async function run(sql, params = []) {
  if (usePostgres) {
    return createPgWrapper(pgPool).run(sql, params);
  }
  return createSqliteWrapper(sqliteDb).run(sql, params);
}

export async function transaction(fn) {
  if (usePostgres) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(createPgWrapper(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    sqliteDb.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(createSqliteWrapper(sqliteDb));
      sqliteDb.exec('COMMIT');
      return result;
    } catch (err) {
      sqliteDb.exec('ROLLBACK');
      throw err;
    }
  }
}

export async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}
