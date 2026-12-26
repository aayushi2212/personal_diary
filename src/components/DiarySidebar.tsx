import React from 'react';
import {
  BookHeart,
  BookOpen,
  KeyRound,
  LogOut,
  Plus,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { COVER_OPTIONS } from '../constants';
import type { Diary, User } from '../types';

interface DiarySidebarProps {
  user: User;
  diaries: Diary[];
  activeDiaryId: string | null;
  showingTrash: boolean;
  trashCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectDiary: (diaryId: string) => void;
  onOpenNewDiary: () => void;
  onOpenJoinDiary: () => void;
  onOpenTrash: () => void;
  onLogout: () => void;
}

function coverColor(style: Diary['coverStyle']) {
  return COVER_OPTIONS.find((c) => c.id === style)?.swatch ?? '#6B4226';
}

export function DiarySidebar({
  user,
  diaries,
  activeDiaryId,
  showingTrash,
  trashCount,
  mobileOpen,
  onCloseMobile,
  onSelectDiary,
  onOpenNewDiary,
  onOpenJoinDiary,
  onOpenTrash,
  onLogout,
}: DiarySidebarProps) {
  const personalDiaries = diaries.filter((d) => d.diaryType === 'personal');
  const groupDiaries = diaries.filter((d) => d.diaryType === 'group');

  const renderDiaryItem = (diary: Diary) => {
    const isActive = !showingTrash && activeDiaryId === diary.id;
    return (
      <button
        key={diary.id}
        type="button"
        className={`diary-nav-item ${isActive ? 'active' : ''}`}
        onClick={() => {
          onSelectDiary(diary.id);
          onCloseMobile();
        }}
      >
        <span
          className="diary-spine-swatch"
          style={{ backgroundColor: coverColor(diary.coverStyle) }}
        />
        <div className="diary-nav-meta">
          <div className="diary-nav-title">{diary.title}</div>
          <div className="diary-nav-sub">
            <span>
              {diary.pageCount} {diary.pageCount === 1 ? 'page' : 'pages'}
            </span>
            {diary.diaryType === 'group' && (
              <>
                <span>•</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Users size={11} /> {diary.owners.length}
                </span>
              </>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <>
      <div
        className={`sidebar-scrim ${mobileOpen ? 'open' : ''}`}
        onClick={onCloseMobile}
      />
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <div className="brand-crest" style={{ width: 34, height: 34 }}>
              <BookOpen size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 className="sidebar-brand-title">Hearthbound</h2>
              <div className="sidebar-brand-sub">Personal &amp; Shared Diaries</div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon mobile-menu-btn"
            aria-label="Close menu"
            style={{ color: 'var(--text-sidebar)' }}
            onClick={onCloseMobile}
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-actions">
          <button
            type="button"
            className="sidebar-action-btn primary"
            onClick={() => {
              onOpenNewDiary();
              onCloseMobile();
            }}
          >
            <Plus size={15} /> New Diary
          </button>
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => {
              onOpenJoinDiary();
              onCloseMobile();
            }}
          >
            <KeyRound size={15} /> Join Key
          </button>
        </div>

        <div className="sidebar-scroll">
          <div className="sidebar-section-label">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <BookHeart size={13} /> Personal Diaries
            </span>
            <span>{personalDiaries.length}</span>
          </div>
          <div className="diary-list">
            {personalDiaries.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-sidebar-muted)', padding: '4px 8px' }}>
                No personal diaries yet.
              </div>
            ) : (
              personalDiaries.map(renderDiaryItem)
            )}
          </div>

          <div className="sidebar-section-label" style={{ marginTop: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Users size={13} /> Group Diaries
            </span>
            <span>{groupDiaries.length}</span>
          </div>
          <div className="diary-list">
            {groupDiaries.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-sidebar-muted)', padding: '4px 8px' }}>
                Create one or join via key.
              </div>
            ) : (
              groupDiaries.map(renderDiaryItem)
            )}
          </div>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className={`trash-nav-btn ${showingTrash ? 'active' : ''}`}
            onClick={() => {
              onOpenTrash();
              onCloseMobile();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <RotateCcw size={15} />
              Recently Deleted (24h)
            </span>
            {trashCount > 0 && <span className="trash-count-pill">{trashCount}</span>}
          </button>

          <div className="user-strip">
            <div className="user-badge">
              <div className="user-avatar">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="user-name">{user.name}</div>
                <div className="user-email">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title="Sign out"
              aria-label="Sign out"
              style={{ color: 'var(--text-sidebar-muted)' }}
              onClick={onLogout}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
