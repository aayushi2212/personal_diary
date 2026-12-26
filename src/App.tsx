import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  KeyRound,
  ListOrdered,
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
import type {
  CoverStyle,
  Diary,
  DiaryPage,
  RecoverableItem,
  ThemeMode,
  User,
} from './types';

function formatSaveClock() {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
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

  // Refs for reliable debounced auto-save & flush without stale closures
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
      const res = await api.savePage(
        pending.diaryId,
        pending.pageId,
        pending.patch,
        keepalive
      );
      isDirtyRef.current = false;
      setSaveState('saved');
      setLastSavedAt(formatSaveClock());
      setPages((prev) =>
        prev.map((p) => (p.id === res.page.id ? res.page : p))
      );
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

  const refreshTrash = useCallback(async () => {
    setTrashLoading(true);
    try {
      const res = await api.listRecoverable();
      setTrashItems(res.items);
    } finally {
      setTrashLoading(false);
    }
  }, []);

  const loadDiaryPages = useCallback(
    async (diaryId: string, preferredPageId?: string | null) => {
      const res = await api.listPages(diaryId);
      setDiaries((prev) =>
        prev.map((d) => (d.id === res.diary.id ? res.diary : d))
      );
      setPages(res.pages);
      if (res.pages.length === 0) {
        setActivePageId(null);
        setDiaryView('index');
      } else if (
        preferredPageId &&
        res.pages.some((p) => p.id === preferredPageId)
      ) {
        setActivePageId(preferredPageId);
      } else {
        setActivePageId(res.pages[res.pages.length - 1].id);
      }
    },
    []
  );

  const loadUserWorkspace = useCallback(
    async (authenticatedUser: User) => {
      setUser(authenticatedUser);
      setTheme(authenticatedUser.preferredTheme);
      const [diaryRes, trashRes] = await Promise.all([
        api.listDiaries(),
        api.listRecoverable(),
      ]);
      setDiaries(diaryRes.diaries);
      setTrashItems(trashRes.items);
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
    [loadDiaryPages]
  );

  useEffect(() => {
    api
      .me()
      .then((res) => loadUserWorkspace(res.user))
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [loadUserWorkspace]);

  const activeDiary = useMemo(
    () => diaries.find((d) => d.id === activeDiaryId) ?? null,
    [diaries, activeDiaryId]
  );

  const activePageIndex = useMemo(
    () => pages.findIndex((p) => p.id === activePageId),
    [pages, activePageId]
  );

  const activePage = activePageIndex >= 0 ? pages[activePageIndex] : null;

  // Gentle live sync for collaborative group diaries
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
        setPages((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(res.pages)) return prev;
          return res.pages;
        });
      } catch {
        // Ignore transient background sync errors
      }
    }, 5000);
    return () => window.clearInterval(interval);
  }, [user, activeDiary, showingTrash]);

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
    const res = await api.createDiary(payload);
    setDiaries((prev) => [res.diary, ...prev]);
    setShowingTrash(false);
    setActiveDiaryId(res.diary.id);
    setDiaryView('page');
    await loadDiaryPages(res.diary.id);
    return res.diary;
  };

  const handleJoinDiary = async (key: string) => {
    await flushPendingSave();
    const res = await api.joinDiary(key);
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
    const res = await api.createPage(activeDiary.id, {
      fontFamily: user?.preferredFont,
      inkColor: user?.preferredColor,
    });
    setPages((prev) => [...prev, res.page]);
    setDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? { ...d, pageCount: d.pageCount + 1 } : d
      )
    );
    setActivePageId(res.page.id);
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
    setPages(res.pages);
    setDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? { ...d, pageCount: res.pages.length } : d
      )
    );
    if (res.pages.length === 0) {
      setActivePageId(null);
      setDiaryView('index');
    } else {
      const nextIdx = Math.min(currentIdx, res.pages.length - 1);
      setActivePageId(res.pages[nextIdx].id);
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
    setSaveState('saving');

    // Update local page immediately for zero-lag typing
    setPages((prev) =>
      prev.map((p) => (p.id === activePage.id ? { ...p, ...updates } : p))
    );

    // Remember user's chosen font/ink default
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

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void flushPendingSave();
    }, 600);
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
    setUser(null);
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
