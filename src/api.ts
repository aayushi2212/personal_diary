import type {
  CoverStyle,
  Diary,
  DiaryPage,
  FontId,
  InkId,
  RecoverableItem,
  ThemeMode,
  User,
} from './types';

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Auth
  me: () => request<{ user: User }>('/api/auth/me'),
  register: (payload: {
    name: string;
    email: string;
    password: string;
    kdfSalt?: string;
    encryptedMasterKeyPw?: string;
    encryptedMasterKeyRecovery?: string;
  }) =>
    request<{ user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveEncryptionKeys: (payload: {
    kdfSalt: string;
    encryptedMasterKeyPw: string;
    encryptedMasterKeyRecovery: string;
  }) =>
    request<{ user: User }>('/api/auth/encryption-keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  requestPasswordReset: (email: string) =>
    request<{ ok: boolean; message: string; deliveryMode?: string }>(
      '/api/auth/forgot-password/request',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),
  verifyPasswordResetOtp: (email: string, otp: string) =>
    request<{
      ok: boolean;
      resetToken: string;
      kdfSalt: string | null;
      encryptedMasterKeyRecovery: string | null;
    }>('/api/auth/forgot-password/verify', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),
  resetPasswordWithOtp: (payload: {
    resetToken: string;
    email: string;
    newPassword: string;
    kdfSalt?: string;
    encryptedMasterKeyPw?: string;
  }) =>
    request<{ user: User }>('/api/auth/forgot-password/reset', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updatePreferences: (payload: {
    preferredTheme?: ThemeMode;
    preferredFont?: FontId;
    preferredColor?: InkId;
    name?: string;
  }) =>
    request<{ user: User }>('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Diaries
  listDiaries: () => request<{ diaries: Diary[] }>('/api/diaries'),
  createDiary: (payload: {
    title: string;
    description?: string;
    diaryType: 'personal' | 'group';
    coverStyle?: CoverStyle;
    encryptedDiaryKey?: string;
    encryptedDiaryKeyInvite?: string;
    initialHeading?: string;
    initialContent?: string;
  }) =>
    request<{ diary: Diary }>('/api/diaries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveDiaryOwnerKey: (
    diaryId: string,
    payload: { encryptedDiaryKey: string; encryptedDiaryKeyInvite?: string }
  ) =>
    request<{ ok: boolean }>(`/api/diaries/${diaryId}/owner-key`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  joinDiary: (key: string) =>
    request<{ diary: Diary; alreadyOwner: boolean }>('/api/diaries/join', {
      method: 'POST',
      body: JSON.stringify({ key }),
    }),
  updateDiary: (
    diaryId: string,
    payload: { title?: string; description?: string; coverStyle?: CoverStyle }
  ) =>
    request<{ diary: Diary }>(`/api/diaries/${diaryId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  regenerateKey: (diaryId: string) =>
    request<{ diary: Diary }>(`/api/diaries/${diaryId}/regenerate-key`, {
      method: 'POST',
    }),
  deleteDiary: (diaryId: string) =>
    request<{ ok: boolean }>(`/api/diaries/${diaryId}`, {
      method: 'DELETE',
    }),

  // Pages
  listPages: (diaryId: string) =>
    request<{ diary: Diary; pages: DiaryPage[] }>(`/api/diaries/${diaryId}/pages`),
  createPage: (
    diaryId: string,
    payload?: {
      entryDate?: string;
      heading?: string;
      content?: string;
      fontFamily?: FontId;
      inkColor?: InkId;
    }
  ) =>
    request<{ page: DiaryPage }>(`/api/diaries/${diaryId}/pages`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  savePage: (
    diaryId: string,
    pageId: string,
    payload: Partial<
      Pick<
        DiaryPage,
        'entryDate' | 'heading' | 'content' | 'fontFamily' | 'inkColor'
      >
    >,
    keepalive = false
  ) =>
    request<{ page: DiaryPage }>(`/api/diaries/${diaryId}/pages/${pageId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
      keepalive,
    }),
  deletePage: (diaryId: string, pageId: string) =>
    request<{ ok: boolean; pages: DiaryPage[] }>(
      `/api/diaries/${diaryId}/pages/${pageId}`,
      { method: 'DELETE' }
    ),

  // 24h Personal Deletion Recovery
  listRecoverable: () => request<{ items: RecoverableItem[] }>('/api/trash'),
  restoreItem: (logId: string) =>
    request<{
      ok: boolean;
      restoredType: 'page' | 'diary';
      diaryId: string;
      pageId?: string;
      pageNumber?: number;
    }>(`/api/trash/${logId}/restore`, { method: 'POST' }),
};
