export type ThemeMode = 'light' | 'dark';
export type FontId = 'lora' | 'playfair' | 'caveat' | 'merriweather' | 'jetbrains';
export type InkId =
  | 'espresso'
  | 'sepia'
  | 'mahogany'
  | 'forest'
  | 'indigo'
  | 'plum'
  | 'ochre';

export type CoverStyle = 'walnut' | 'tan' | 'mahogany' | 'sand' | 'espresso';

export interface User {
  id: string;
  name: string;
  email: string;
  preferredTheme: ThemeMode;
  preferredFont: FontId;
  preferredColor: InkId;
  kdfSalt?: string | null;
  encryptedMasterKeyPw?: string | null;
  encryptedMasterKeyRecovery?: string | null;
  createdAt: string;
}

export interface DiaryOwner {
  id: string;
  name: string;
  email: string;
  role: string;
  joinedAt: string;
}

export interface Diary {
  id: string;
  title: string;
  description: string;
  diaryType: 'personal' | 'group';
  inviteKey: string | null;
  encryptedDiaryKeyInvite?: string | null;
  encryptedDiaryKey?: string | null;
  coverStyle: CoverStyle;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  pageCount: number;
  owners: DiaryOwner[];
}

export interface DiaryPage {
  id: string;
  diaryId: string;
  pageNumber: number;
  entryDate: string;
  heading: string;
  content: string;
  fontFamily: FontId;
  inkColor: InkId;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecoverableItem {
  logId: string;
  itemType: 'page' | 'diary';
  itemId: string;
  diaryId: string;
  diaryTitle: string;
  pageNumber: number | null;
  entryDate: string | null;
  heading: string;
  preview: string;
  fontFamily: FontId;
  inkColor: InkId;
  deletedAt: string;
  expiresAt: string;
  remainingMs: number;
}
