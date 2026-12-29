/**
 * Client-side Zero-Knowledge End-to-End Encryption (Web Crypto API)
 *
 * - Algorithm: AES-256-GCM (authenticated encryption)
 * - Key derivation: PBKDF2-SHA256 (150,000 iterations)
 * - Format: "ENC1:" + JSON({ iv, ct })
 *
 * Keys live ONLY in browser memory. The server & database only ever see ciphertext.
 */

const ENC_PREFIX = 'ENC1:';
const PBKDF2_ITERATIONS = 150_000;
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomBase64(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

export function isEncryptedEnvelope(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(ENC_PREFIX);
}

export function generateSalt(): string {
  return randomBase64(16);
}

export function generateRawKey(): string {
  return randomBase64(32);
}

export function generateRecoveryKey(): string {
  const segment = (len: number) => {
    const bytes = new Uint8Array(len);
    crypto.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
    }
    return out;
  };
  return `HBRK-${segment(4)}-${segment(4)}-${segment(4)}-${segment(4)}`;
}

export function generateInviteSecret(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  return out;
}

export function normalizeRecoveryKey(key: string): string {
  return key.trim().toUpperCase();
}

export async function importRawKey(rawBase64: string): Promise<CryptoKey> {
  const rawBytes = base64ToBytes(rawBase64);
  return crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, true, [
    'encrypt',
    'decrypt',
  ]);
}

export async function deriveKeyFromSecret(
  secret: string,
  saltBase64: string
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(saltBase64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptString(
  plaintext: string,
  key: CryptoKey
): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoder = new TextEncoder();
  const ctBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(plaintext)
  );
  const envelope = {
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuffer)),
  };
  return `${ENC_PREFIX}${JSON.stringify(envelope)}`;
}

export async function decryptString(
  value: string,
  key: CryptoKey | null
): Promise<string> {
  if (!isEncryptedEnvelope(value)) {
    return value;
  }
  if (!key) {
    return '[Locked — sign in with your password or enter the shared invite key]';
  }
  try {
    const jsonText = value.slice(ENC_PREFIX.length);
    const parsed = JSON.parse(jsonText) as { iv: string; ct: string };
    const iv = base64ToBytes(parsed.iv);
    const ct = base64ToBytes(parsed.ct);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ct
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    return '[Encrypted with another key — join again using the full invite key with #secret]';
  }
}

export async function createUserKeyBundle(password: string) {
  const kdfSalt = generateSalt();
  const masterKeyRaw = generateRawKey();
  const recoveryKey = generateRecoveryKey();

  const pwKey = await deriveKeyFromSecret(password, kdfSalt);
  const recKey = await deriveKeyFromSecret(
    normalizeRecoveryKey(recoveryKey),
    kdfSalt
  );

  const encryptedMasterKeyPw = await encryptString(masterKeyRaw, pwKey);
  const encryptedMasterKeyRecovery = await encryptString(masterKeyRaw, recKey);
  const masterCryptoKey = await importRawKey(masterKeyRaw);

  return {
    kdfSalt,
    masterKeyRaw,
    masterCryptoKey,
    recoveryKey,
    encryptedMasterKeyPw,
    encryptedMasterKeyRecovery,
  };
}

export async function unlockMasterKeyWithPassword(
  password: string,
  kdfSalt: string,
  encryptedMasterKeyPw: string
): Promise<{ masterKeyRaw: string; masterCryptoKey: CryptoKey }> {
  const pwKey = await deriveKeyFromSecret(password, kdfSalt);
  const masterKeyRaw = await decryptString(encryptedMasterKeyPw, pwKey);
  const masterCryptoKey = await importRawKey(masterKeyRaw);
  return { masterKeyRaw, masterCryptoKey };
}

export async function rewrapMasterKeyWithRecovery(
  recoveryKey: string,
  kdfSalt: string,
  encryptedMasterKeyRecovery: string,
  newPassword: string
): Promise<{
  kdfSalt: string;
  encryptedMasterKeyPw: string;
  masterKeyRaw: string;
  masterCryptoKey: CryptoKey;
}> {
  const recKey = await deriveKeyFromSecret(
    normalizeRecoveryKey(recoveryKey),
    kdfSalt
  );
  let masterKeyRaw: string;
  try {
    masterKeyRaw = await decryptString(encryptedMasterKeyRecovery, recKey);
  } catch {
    throw new Error('Recovery Key is invalid. Please check it and try again.');
  }
  const newPwKey = await deriveKeyFromSecret(newPassword, kdfSalt);
  const encryptedMasterKeyPw = await encryptString(masterKeyRaw, newPwKey);
  const masterCryptoKey = await importRawKey(masterKeyRaw);
  return {
    kdfSalt,
    encryptedMasterKeyPw,
    masterKeyRaw,
    masterCryptoKey,
  };
}

export async function wrapDiaryKeyForOwner(
  diaryKeyRaw: string,
  masterCryptoKey: CryptoKey
): Promise<string> {
  return encryptString(diaryKeyRaw, masterCryptoKey);
}

export async function unwrapDiaryKeyForOwner(
  encryptedDiaryKey: string,
  masterCryptoKey: CryptoKey
): Promise<CryptoKey> {
  const raw = await decryptString(encryptedDiaryKey, masterCryptoKey);
  return importRawKey(raw);
}

export async function wrapDiaryKeyWithInviteSecret(
  diaryKeyRaw: string,
  inviteSecret: string
): Promise<string> {
  const salt = generateSalt();
  const key = await deriveKeyFromSecret(inviteSecret, salt);
  const enc = await encryptString(diaryKeyRaw, key);
  return `${salt}|${enc}`;
}

export async function unwrapDiaryKeyWithInviteSecret(
  wrapped: string,
  inviteSecret: string
): Promise<string> {
  const idx = wrapped.indexOf('|');
  if (idx < 0) {
    throw new Error('Invalid invite encryption bundle.');
  }
  const salt = wrapped.slice(0, idx);
  const enc = wrapped.slice(idx + 1);
  const key = await deriveKeyFromSecret(inviteSecret, salt);
  return decryptString(enc, key);
}
