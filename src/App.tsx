import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  KeyRound,
  ListOrdered,
  Lock,
  Menu,
  Moon,
  Plus,
  Settings2,
  Sun,
  Users,
} from 'lucide-react';
import { api } from './api';
import { AuthScreen } from './components/AuthScreen';
import { DiaryIndexView } from './components/DiaryIndexView';
import { DiaryPageView, type SaveState } from './components/DiaryPageView';
import { DiarySidebar } from './components/DiarySidebar';
import {
  DiarySettingsModal,
  JoinDiaryModal,
  NewDiaryModal,
} from './components/Modals';
import { TrashView } from './components/TrashView';
import {
  decryptString,
  encryptString,
  generateInviteSecret,
  generateRawKey,
  importRawKey,
  isEncryptedEnvelope,
  unlockMasterKeyWithPassword,
  unwrapDiaryKeyForOwner,
  unwrapDiaryKeyWithInviteSecret,
  wrapDiaryKeyForOwner,
  wrapDiaryKeyWithInviteSecret,
} from './crypto';
import type {
  CoverStyle,
  Diary,
  DiaryPage,
  RecoverableItem,
  ThemeMode,
  User,
} from './types';

// Auto-save every 2 minutes without refreshing or replacing active page content
const AUTO_SAVE_INTERVAL_MS = 2 * 60 * 1000;

function formatSaveClock() {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [lockedSessionUser, setLockedSessionUser] = useState<User | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('hearthbound_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [diaries, setDiaries] = useState<Diary[]>([]);
  const [activeDiaryId, setActiveDiaryId] = useState<string | null>(null);
  const [pages, setPages] = useState<DiaryPage[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [diaryView, setDiaryView] = useState<'index' | 'page'>('page');
  const [showingTrash, setShowingTrash] = useState(false);

  const [trashItems, setTrashItems] = useState<RecoverableItem[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // In-memory zero-knowledge encryption keys (never persisted on server)
  const masterKeyRef = useRef<CryptoKey | null>(null);
  const diaryKeysRef = useRef<Map<string, CryptoKey>>(new Map());

  // Refs for silent 2-minute auto-save without overwriting editor state
  const pendingSaveRef = useRef<{
    diaryId: string;
    pageId: string;
    patch: Partial<
      Pick<DiaryPage, 'entryDate' | 'heading' | 'content' | 'fontFamily' | 'inkColor'>
    >;
  } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('hearthbound_theme', theme);
  }, [theme]);

  const getOrCreateDiaryKey = useCallback(async (diary: Diary): Promise<CryptoKey | null> => {
    const cached = diaryKeysRef.current.get(diary.id);
    if (cached) return cached;

    const masterKey = masterKeyRef.current;
    if (!masterKey) return null;

    if (diary.encryptedDiaryKey) {
      const key = await unwrapDiaryKeyForOwner(diary.encryptedDiaryKey, masterKey);
      diaryKeysRef.current.set(diary.id, key);
      return key;
    }

    // Legacy diary without a key yet: generate & store owner-wrapped key
    const rawKey = generateRawKey();
    const wrappedOwner = await wrapDiaryKeyForOwner(rawKey, masterKey);
    await api.saveDiaryOwnerKey(diary.id, { encryptedDiaryKey: wrappedOwner });
    const cryptoKey = await importRawKey(rawKey);
    diaryKeysRef.current.set(diary.id, cryptoKey);
    return cryptoKey;
  }, []);

  const decryptPage = useCallback(async (page: DiaryPage, diaryKey: CryptoKey | null): Promise<DiaryPage> => {
    const [heading, content] = await Promise.all([
      decryptString(page.heading, diaryKey),
      decryptString(page.content, diaryKey),
    ]);
    return { ...page, heading, content };
  }, []);

  const flushPendingSave = useCallback(async (keepalive = false) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    if (!pending) return;

    pendingSaveRef.current = null;
    setSaveState('saving');
    try {
      const diaryKey = diaryKeysRef.current.get(pending.diaryId) ?? null;
      const encryptedPatch: Partial<
        Pick<DiaryPage, 'entryDate' | 'heading' | 'content' | 'fontFamily' | 'inkColor'>
      > = { ...pending.patch };

      if (diaryKey) {
        if (encryptedPatch.heading !== undefined) {
          encryptedPatch.heading = await encryptString(
            encryptedPatch.heading,
            diaryKey
          );
        }
        if (encryptedPatch.content !== undefined) {
          encryptedPatch.content = await encryptString(
            encryptedPatch.content,
            diaryKey
          );
        }
      }

      await api.savePage(
        pending.diaryId,
        pending.pageId,
        encryptedPatch,
        keepalive
      );

      // Do NOT replace `pages` or active page text here so auto-save never refreshes user input
      isDirtyRef.current = false;
      setSaveState('saved');
      setLastSavedAt(formatSaveClock());
    } catch {
      pendingSaveRef.current = pending;
      setSaveState('error');
    }
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingSaveRef.current) {
        void flushPendingSave(true);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [flushPendingSave]);

  const decryptTrashItems = useCallback(
    async (items: RecoverableItem[]): Promise<RecoverableItem[]> => {
      return Promise.all(
        items.map(async (item) => {
          if (item.itemType !== 'page') return item;
          const diaryKey = diaryKeysRef.current.get(item.diaryId) ?? null;
          const heading = isEncryptedEnvelope(item.heading)
            ? await decryptString(item.heading, diaryKey)
            : item.heading;
          const preview = isEncryptedEnvelope(item.preview)
            ? 'Encrypted page content (restore to view)'
            : item.preview;
          return { ...item, heading, preview };
        })
      );
    },
    []
  );

  const refreshTrash = useCallback(async () => {
    setTrashLoading(true);
    try {
      const res = await api.listRecoverable();
      const decrypted = await decryptTrashItems(res.items);
      setTrashItems(decrypted);
    } finally {
      setTrashLoading(false);
    }
  }, [decryptTrashItems]);

  const loadDiaryPages = useCallback(
    async (diaryId: string, preferredPageId?: string | null) => {
      const res = await api.listPages(diaryId);
      setDiaries((prev) =>
        prev.map((d) => (d.id === res.diary.id ? res.diary : d))
      );
      let diaryKey: CryptoKey | null = null;
      try {
        diaryKey = await getOrCreateDiaryKey(res.diary);
      } catch {
        diaryKey = null;
      }
      const decryptedPages = await Promise.all(
        res.pages.map((p) => decryptPage(p, diaryKey))
      );
      setPages(decryptedPages);
      if (decryptedPages.length === 0) {
        setActivePageId(null);
        setDiaryView('index');
      } else if (
        preferredPageId &&
        decryptedPages.some((p) => p.id === preferredPageId)
      ) {
        setActivePageId(preferredPageId);
      } else {
        setActivePageId(decryptedPages[decryptedPages.length - 1].id);
      }
    },
    [decryptPage, getOrCreateDiaryKey]
  );

  const loadUserWorkspace = useCallback(
    async (authenticatedUser: User, masterKey: CryptoKey | null) => {
      masterKeyRef.current = masterKey;
      diaryKeysRef.current.clear();
      setLockedSessionUser(null);
      setUser(authenticatedUser);
      setTheme(authenticatedUser.preferredTheme);

      const diaryRes = await api.listDiaries();
      setDiaries(diaryRes.diaries);

      // Warm diary key cache for decrypting trash headings cleanly
      await Promise.all(
        diaryRes.diaries.map((d) => getOrCreateDiaryKey(d).catch(() => null))
      );

      const trashRes = await api.listRecoverable();
      setTrashItems(await decryptTrashItems(trashRes.items));

      if (diaryRes.diaries.length > 0) {
        const firstId = diaryRes.diaries[0].id;
        setActiveDiaryId(firstId);
        await loadDiaryPages(firstId);
      } else {
        setActiveDiaryId(null);
        setPages([]);
        setActivePageId(null);
      }
    },
    [decryptTrashItems, getOrCreateDiaryKey, loadDiaryPages]
  );

  useEffect(() => {
    api
      .me()
      .then((res) => {
        if (res.user.kdfSalt && res.user.encryptedMasterKeyPw) {
          // Session cookie is valid, but zero-knowledge Master Key is not in memory after reload
          setTheme(res.user.preferredTheme);
          setLockedSessionUser(res.user);
        } else {
          return loadUserWorkspace(res.user, null);
        }
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [loadUserWorkspace]);

  const handleUnlockSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockedSessionUser?.kdfSalt || !lockedSessionUser.encryptedMasterKeyPw) {
      return;
    }
    setUnlockError('');
    setUnlocking(true);
    try {
      const unlocked = await unlockMasterKeyWithPassword(
        unlockPassword,
        lockedSessionUser.kdfSalt,
        lockedSessionUser.encryptedMasterKeyPw
      );
      setUnlockPassword('');
      await loadUserWorkspace(lockedSessionUser, unlocked.masterCryptoKey);
    } catch {
      setUnlockError('Incorrect password — could not unlock your encrypted diary.');
    } finally {
      setUnlocking(false);
    }
  };

  const activeDiary = useMemo(
    () => diaries.find((d) => d.id === activeDiaryId) ?? null,
    [diaries, activeDiaryId]
  );

  const activePageIndex = useMemo(
    () => pages.findIndex((p) => p.id === activePageId),
    [pages, activePageId]
  );

  const activePage = activePageIndex >= 0 ? pages[activePageIndex] : null;

  // Group diary sync only refreshes when there are NO unsaved edits
  useEffect(() => {
    if (!user || !activeDiary || activeDiary.diaryType !== 'group' || showingTrash) {
      return;
    }
    const interval = window.setInterval(async () => {
      if (isDirtyRef.current || pendingSaveRef.current) return;
      try {
        const res = await api.listPages(activeDiary.id);
        setDiaries((prev) =>
          prev.map((d) => (d.id === res.diary.id ? res.diary : d))
        );
        const diaryKey = await getOrCreateDiaryKey(res.diary);
        const decrypted = await Promise.all(
          res.pages.map((p) => decryptPage(p, diaryKey))
        );
        setPages((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(decrypted)) return prev;
          return decrypted;
        });
      } catch {
        // Ignore transient sync errors
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [user, activeDiary, showingTrash, decryptPage, getOrCreateDiaryKey]);

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (user) {
      try {
        const res = await api.updatePreferences({ preferredTheme: next });
        setUser(res.user);
      } catch {
        // Theme still applies locally
      }
    }
  };

  const handleSelectDiary = async (diaryId: string) => {
    await flushPendingSave();
    setShowingTrash(false);
    setActiveDiaryId(diaryId);
    setDiaryView('page');
    await loadDiaryPages(diaryId);
  };

  const handleCreateDiary = async (payload: {
    title: string;
    description: string;
    diaryType: 'personal' | 'group';
    coverStyle: CoverStyle;
  }) => {
    await flushPendingSave();
    const masterKey = masterKeyRef.current;

    let encryptedDiaryKey: string | undefined;
    let encryptedDiaryKeyInvite: string | undefined;
    let initialHeading = '1';
    let initialContent = '';
    let inviteSecret: string | null = null;
    let newDiaryCryptoKey: CryptoKey | null = null;

    if (masterKey) {
      const rawDiaryKey = generateRawKey();
      encryptedDiaryKey = await wrapDiaryKeyForOwner(rawDiaryKey, masterKey);
      newDiaryCryptoKey = await importRawKey(rawDiaryKey);
      initialHeading = await encryptString('1', newDiaryCryptoKey);
      initialContent = await encryptString('', newDiaryCryptoKey);

      if (payload.diaryType === 'group') {
        inviteSecret = generateInviteSecret();
        encryptedDiaryKeyInvite = await wrapDiaryKeyWithInviteSecret(
          rawDiaryKey,
          inviteSecret
        );
      }
    }

    const res = await api.createDiary({
      ...payload,
      encryptedDiaryKey,
      encryptedDiaryKeyInvite,
      initialHeading,
      initialContent,
    });

    if (newDiaryCryptoKey) {
      diaryKeysRef.current.set(res.diary.id, newDiaryCryptoKey);
    }

    setDiaries((prev) => [res.diary, ...prev]);
    setShowingTrash(false);
    setActiveDiaryId(res.diary.id);
    setDiaryView('page');
    await loadDiaryPages(res.diary.id);

    const shareKey =
      res.diary.inviteKey && inviteSecret
        ? `${res.diary.inviteKey}#${inviteSecret}`
        : res.diary.inviteKey;

    return { diary: res.diary, shareKey };
  };

  const handleJoinDiary = async (fullKey: string) => {
    await flushPendingSave();
    const [lookupPart, inviteSecret] = fullKey.trim().split('#');
    const res = await api.joinDiary(lookupPart);

    // If invite secret was provided, unwrap shared DEK locally and wrap under user's Master Key
    if (
      inviteSecret &&
      res.diary.encryptedDiaryKeyInvite &&
      masterKeyRef.current
    ) {
      try {
        const rawDiaryKey = await unwrapDiaryKeyWithInviteSecret(
          res.diary.encryptedDiaryKeyInvite,
          inviteSecret
        );
        const ownerWrapped = await wrapDiaryKeyForOwner(
          rawDiaryKey,
          masterKeyRef.current
        );
        await api.saveDiaryOwnerKey(res.diary.id, {
          encryptedDiaryKey: ownerWrapped,
        });
        diaryKeysRef.current.set(res.diary.id, await importRawKey(rawDiaryKey));
      } catch {
        notify('Joined diary, but the decryption secret after # did not match.');
      }
    }

    setDiaries((prev) => {
      const exists = prev.some((d) => d.id === res.diary.id);
      return exists
        ? prev.map((d) => (d.id === res.diary.id ? res.diary : d))
        : [res.diary, ...prev];
    });
    setShowingTrash(false);
    setActiveDiaryId(res.diary.id);
    setDiaryView('index');
    await loadDiaryPages(res.diary.id);
    notify(
      res.alreadyOwner
        ? `Opened "${res.diary.title}".`
        : `Joined "${res.diary.title}" as co-owner!`
    );
  };

  const handleRegenerateKey = async (diaryId: string) => {
    const res = await api.regenerateKey(diaryId);
    setDiaries((prev) => prev.map((d) => (d.id === diaryId ? res.diary : d)));
    notify('Generated a new invite key.');
  };

  const handleDeleteDiary = async (diaryId: string) => {
    await flushPendingSave();
    await api.deleteDiary(diaryId);
    const remaining = diaries.filter((d) => d.id !== diaryId);
    setDiaries(remaining);
    await refreshTrash();
    if (remaining.length > 0) {
      setActiveDiaryId(remaining[0].id);
      await loadDiaryPages(remaining[0].id);
    } else {
      setActiveDiaryId(null);
      setPages([]);
      setActivePageId(null);
    }
    notify('Diary moved to Recently Deleted (24h recovery).');
  };

  const handleCreatePage = async () => {
    if (!activeDiary) return;
    await flushPendingSave();
    const diaryKey = await getOrCreateDiaryKey(activeDiary);
    const nextPageNumber = pages.length + 1;
    const defaultHeading = String(nextPageNumber);
    const res = await api.createPage(activeDiary.id, {
      heading: diaryKey
        ? await encryptString(defaultHeading, diaryKey)
        : defaultHeading,
      content: diaryKey ? await encryptString('', diaryKey) : '',
      fontFamily: user?.preferredFont,
      inkColor: user?.preferredColor,
    });
    const decryptedPage = await decryptPage(res.page, diaryKey);
    setPages((prev) => [...prev, decryptedPage]);
    setDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? { ...d, pageCount: d.pageCount + 1 } : d
      )
    );
    setActivePageId(decryptedPage.id);
    setDiaryView('page');
    setSaveState('saved');
  };

  const handleDeleteCurrentPage = async () => {
    if (!activeDiary || !activePage) return;
    const confirmed = window.confirm(
      `Delete Page ${activePage.pageNumber} ("${activePage.heading || 'Untitled'}")? You can restore it within 24 hours.`
    );
    if (!confirmed) return;

    pendingSaveRef.current = null;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    isDirtyRef.current = false;

    const currentIdx = activePageIndex;
    const res = await api.deletePage(activeDiary.id, activePage.id);
    const diaryKey = diaryKeysRef.current.get(activeDiary.id) ?? null;
    const decrypted = await Promise.all(
      res.pages.map((p) => decryptPage(p, diaryKey))
    );
    setPages(decrypted);
    setDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? { ...d, pageCount: decrypted.length } : d
      )
    );
    if (decrypted.length === 0) {
      setActivePageId(null);
      setDiaryView('index');
    } else {
      const nextIdx = Math.min(currentIdx, decrypted.length - 1);
      setActivePageId(decrypted[nextIdx].id);
    }
    await refreshTrash();
    notify('Page deleted. Recoverable for 24 hours.');
  };

  const handlePageFieldChange = (
    updates: Partial<
      Pick<DiaryPage, 'entryDate' | 'heading' | 'content' | 'fontFamily' | 'inkColor'>
    >
  ) => {
    if (!activeDiary || !activePage) return;

    isDirtyRef.current = true;
    setSaveState('pending');

    // Update local state immediately so typing is instant and never disrupted
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? { ...p, ...updates } : p))
    );

    if (updates.fontFamily || updates.inkColor) {
      void api
        .updatePreferences({
          preferredFont: updates.fontFamily,
          preferredColor: updates.inkColor,
        })
        .then((res) => setUser(res.user))
        .catch(() => {});
    }

    const prevPending =
      pendingSaveRef.current &&
      pendingSaveRef.current.diaryId === activeDiary.id &&
      pendingSaveRef.current.pageId === activePage.id
        ? pendingSaveRef.current.patch
        : {};

    pendingSaveRef.current = {
      diaryId: activeDiary.id,
      pageId: activePage.id,
      patch: { ...prevPending, ...updates },
    };

    // Start the 2-minute auto-save timer if not already scheduled (does NOT reset/refresh data)
    if (saveTimerRef.current === null) {
      saveTimerRef.current = window.setTimeout(() => {
        void flushPendingSave();
      }, AUTO_SAVE_INTERVAL_MS);
    }
  };

  const handleNavigateToPage = async (pageId: string) => {
    await flushPendingSave();
    setActivePageId(pageId);
    setDiaryView('page');
  };

  const handleRestoreItem = async (logId: string) => {
    const res = await api.restoreItem(logId);
    const diaryList = await api.listDiaries();
    setDiaries(diaryList.diaries);
    await refreshTrash();
    setShowingTrash(false);
    setActiveDiaryId(res.diaryId);
    await loadDiaryPages(res.diaryId, res.pageId ?? null);
    setDiaryView(res.pageId ? 'page' : 'index');
    notify('Restored successfully!');
  };

  const handleLogout = async () => {
    await flushPendingSave();
    await api.logout();
    masterKeyRef.current = null;
    diaryKeysRef.current.clear();
    setUser(null);
    setLockedSessionUser(null);
    setDiaries([]);
    setPages([]);
    setActiveDiaryId(null);
    setActivePageId(null);
    setTrashItems([]);
  };

  if (booting) {
    return (
      <div className="auth-shell">
        <div style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
          Opening Hearthbound Diary...
        </div>
      </div>
    );
  }

  if (lockedSessionUser) {
    return (
      <div className="auth-shell">
        <div className="modal-card" style={{ maxWidth: 440, margin: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-crest" style={{ width: 38, height: 38 }}>
              <Lock size={19} />
            </div>
            <div>
              <h2 className="modal-title">Unlock Encrypted Diary</h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Signed in as {lockedSessionUser.email}
              </div>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Enter your password to decrypt your diary locally in your browser.
            Your key never leaves your device.
          </p>
          <form onSubmit={handleUnlockSession} className="auth-form">
            <input
              className="input"
              type="password"
              required
              autoFocus
              placeholder="Your password"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
            />
            {unlockError && <div className="error-banner">{unlockError}</div>}
            <button type="submit" className="btn btn-primary" disabled={unlocking}>
              {unlocking ? 'Decrypting...' : 'Unlock Diary'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleLogout}>
              Sign Out
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={loadUserWorkspace} />;
  }

  return (
    <div className="app-shell">
      <DiarySidebar
        user={user}
        diaries={diaries}
        activeDiaryId={activeDiaryId}
        showingTrash={showingTrash}
        trashCount={trashItems.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectDiary={handleSelectDiary}
        onOpenNewDiary={() => setShowNewModal(true)}
        onOpenJoinDiary={() => setShowJoinModal(true)}
        onOpenTrash={async () => {
          await flushPendingSave();
          setShowingTrash(true);
          await refreshTrash();
        }}
        onLogout={handleLogout}
      />

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-secondary btn-icon mobile-menu-btn"
              aria-label="Open bookshelf menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={19} />
            </button>

            {showingTrash ? (
              <div className="diary-header-info">
                <h1 className="diary-header-title">Recently Deleted</h1>
              </div>
            ) : activeDiary ? (
              <div className="diary-header-info">
                <div className="diary-header-title-row">
                  <h1 className="diary-header-title">{activeDiary.title}</h1>
                  <span
                    className={`pill ${
                      activeDiary.diaryType === 'group'
                        ? 'pill-group'
                        : 'pill-personal'
                    }`}
                  >
                    {activeDiary.diaryType === 'group' ? (
                      <>
                        <Users size={12} /> Group ({activeDiary.owners.length})
                      </>
                    ) : (
                      'Personal'
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <h1 className="diary-header-title">My Desk</h1>
            )}
          </div>

          <div className="topbar-right">
            {!showingTrash && activeDiary && (
              <>
                <div className="view-switcher">
                  <button
                    type="button"
                    className={`view-switch-btn ${diaryView === 'index' ? 'active' : ''}`}
                    onClick={async () => {
                      await flushPendingSave();
                      setDiaryView('index');
                    }}
                  >
                    <ListOrdered size={15} /> Index
                  </button>
                  <button
                    type="button"
                    className={`view-switch-btn ${diaryView === 'page' ? 'active' : ''}`}
                    disabled={pages.length === 0}
                    onClick={() => setDiaryView('page')}
                  >
                    <FileText size={15} /> Page
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  title="Diary details, owners & invite key"
                  aria-label="Diary settings"
                  onClick={() => setShowSettingsModal(true)}
                >
                  <Settings2 size={17} />
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              title={
                theme === 'light'
                  ? 'Switch to Dark Brown theme'
                  : 'Switch to Light Brown theme'
              }
              aria-label="Toggle light or dark brown theme"
              onClick={handleToggleTheme}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>

        <div className="desk-body">
          {showingTrash ? (
            <TrashView
              items={trashItems}
              loading={trashLoading}
              onRestore={handleRestoreItem}
            />
          ) : !activeDiary ? (
            <div className="book-sheet">
              <div className="empty-state" style={{ margin: 'auto' }}>
                <BookOpen size={42} />
                <h2 style={{ fontFamily: 'var(--font-display)', margin: 0 }}>
                  Your bookshelf is ready
                </h2>
                <p style={{ maxWidth: 420, margin: 0 }}>
                  Start a personal diary for yourself, create a shared group diary
                  with an invite key, or join an existing diary.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowNewModal(true)}
                  >
                    <Plus size={16} /> Create a Diary
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowJoinModal(true)}
                  >
                    <KeyRound size={16} /> Join via Key
                  </button>
                </div>
              </div>
            </div>
          ) : diaryView === 'index' || !activePage ? (
            <DiaryIndexView
              diary={activeDiary}
              pages={pages}
              onNavigateToPage={handleNavigateToPage}
              onCreatePage={handleCreatePage}
            />
          ) : (
            <DiaryPageView
              page={activePage}
              totalPages={pages.length}
              theme={theme}
              saveState={saveState}
              lastSavedAt={lastSavedAt}
              hasPrev={activePageIndex > 0}
              hasNext={activePageIndex < pages.length - 1}
              onChangeField={handlePageFieldChange}
              onSaveNow={() => void flushPendingSave()}
              onPrevPage={() => {
                if (activePageIndex > 0) {
                  void handleNavigateToPage(pages[activePageIndex - 1].id);
                }
              }}
              onNextPage={() => {
                if (activePageIndex < pages.length - 1) {
                  void handleNavigateToPage(pages[activePageIndex + 1].id);
                }
              }}
              onOpenIndex={async () => {
                await flushPendingSave();
                setDiaryView('index');
              }}
              onCreatePage={handleCreatePage}
              onDeletePage={handleDeleteCurrentPage}
            />
          )}
        </div>
      </main>

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 72,
            right: 20,
            zIndex: 90,
            backgroundColor: 'var(--bg-sidebar)',
            color: 'var(--text-sidebar)',
            padding: '10px 16px',
            borderRadius: 10,
            boxShadow: 'var(--shadow-book)',
            fontSize: '0.88rem',
            fontWeight: 500,
          }}
        >
          {toast}
        </div>
      )}

      {showNewModal && (
        <NewDiaryModal
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreateDiary}
        />
      )}

      {showJoinModal && (
        <JoinDiaryModal
          onClose={() => setShowJoinModal(false)}
          onJoin={handleJoinDiary}
        />
      )}

      {showSettingsModal && activeDiary && (
        <DiarySettingsModal
          diary={activeDiary}
          onClose={() => setShowSettingsModal(false)}
          onRegenerateKey={handleRegenerateKey}
          onDeleteDiary={handleDeleteDiary}
        />
      )}
    </div>
  );
}
