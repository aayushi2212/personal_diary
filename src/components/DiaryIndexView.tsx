import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Calendar, Plus, Search, User as UserIcon } from 'lucide-react';
import type { Diary, DiaryPage } from '../types';

interface DiaryIndexViewProps {
  diary: Diary;
  pages: DiaryPage[];
  onNavigateToPage: (pageId: string) => void;
  onCreatePage: () => void;
}

function formatPrettyDate(isoDate: string) {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DiaryIndexView({
  diary,
  pages,
  onNavigateToPage,
  onCreatePage,
}: DiaryIndexViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter(
      (p) =>
        p.heading.toLowerCase().includes(q) ||
        p.entryDate.includes(q) ||
        String(p.pageNumber).includes(q) ||
        p.createdByName.toLowerCase().includes(q)
    );
  }, [pages, query]);

  return (
    <div className="book-sheet">
      <div className="index-container">
        <div className="index-header">
          <div>
            <h2 className="index-title">Index — {diary.title}</h2>
            <p className="index-subtitle">
              Select any heading or page number to jump directly to that page.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onCreatePage}>
            <Plus size={16} /> New Page
          </button>
        </div>

        <div className="index-search-row">
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 36 }}
              placeholder="Search headings, dates, page numbers..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <BookOpen size={34} />
            <div>
              {pages.length === 0
                ? 'This diary has no pages yet. Add your first page to begin.'
                : 'No index entries matched your search.'}
            </div>
            {pages.length === 0 && (
              <button type="button" className="btn btn-primary" onClick={onCreatePage}>
                <Plus size={16} /> Create Page 1
              </button>
            )}
          </div>
        ) : (
          <div className="index-list">
            {filtered.map((page) => (
              <button
                key={page.id}
                type="button"
                className="index-row"
                onClick={() => onNavigateToPage(page.id)}
              >
                <div className="index-page-num">
                  Page {String(page.pageNumber).padStart(2, '0')}
                </div>
                <div className="index-entry-main">
                  <div className="index-entry-heading">
                    {page.heading.trim() || 'Untitled Daily Page'}
                  </div>
                  <div className="index-entry-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={12} /> {formatPrettyDate(page.entryDate)}
                    </span>
                    {diary.diaryType === 'group' && page.createdByName && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <UserIcon size={12} /> {page.createdByName}
                      </span>
                    )}
                  </div>
                  {page.content.trim() && (
                    <div className="index-entry-excerpt">
                      {page.content.trim().replace(/\s+/g, ' ')}
                    </div>
                  )}
                </div>
                <ArrowRight
                  size={18}
                  className="index-row-arrow"
                  style={{ color: 'var(--text-muted)' }}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
