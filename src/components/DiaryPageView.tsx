import React from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  ListOrdered,
  Loader2,
  Plus,
  Save,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  FONT_OPTIONS,
  INK_OPTIONS,
  getFontFamily,
  getInkHex,
} from '../constants';
import type { DiaryPage, FontId, InkId, ThemeMode } from '../types';

export type SaveState = 'saved' | 'saving' | 'pending' | 'error';

interface DiaryPageViewProps {
  page: DiaryPage;
  totalPages: number;
  theme: ThemeMode;
  saveState: SaveState;
  lastSavedAt: string | null;
  hasPrev: boolean;
  hasNext: boolean;
  onChangeField: (
    updates: Partial<
      Pick<DiaryPage, 'entryDate' | 'heading' | 'content' | 'fontFamily' | 'inkColor'>
    >
  ) => void;
  onSaveNow: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onOpenIndex: () => void;
  onCreatePage: () => void;
  onDeletePage: () => void;
}

function formatLongDate(isoDate: string) {
  if (!isoDate) return '';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function DiaryPageView({
  page,
  totalPages,
  theme,
  saveState,
  lastSavedAt,
  hasPrev,
  hasNext,
  onChangeField,
  onSaveNow,
  onPrevPage,
  onNextPage,
  onOpenIndex,
  onCreatePage,
  onDeletePage,
}: DiaryPageViewProps) {
  const fontCss = getFontFamily(page.fontFamily);
  const inkHex = getInkHex(page.inkColor, theme);

  return (
    <>
      <div className="book-sheet">
        <div className="editor-toolbar">
          <div className="toolbar-group">
            <select
              aria-label="Choose writing font"
              className="font-select"
              value={page.fontFamily}
              onChange={(e) =>
                onChangeField({ fontFamily: e.target.value as FontId })
              }
              style={{ fontFamily: fontCss }}
            >
              {FONT_OPTIONS.map((font) => (
                <option
                  key={font.id}
                  value={font.id}
                  style={{ fontFamily: font.family }}
                >
                  {font.name}
                </option>
              ))}
            </select>

            <div className="ink-palette" role="group" aria-label="Choose ink color">
              {INK_OPTIONS.map((ink) => {
                const swatchHex = theme === 'dark' ? ink.dark : ink.light;
                return (
                  <button
                    key={ink.id}
                    type="button"
                    title={ink.name}
                    aria-label={ink.name}
                    className={`ink-swatch ${page.inkColor === ink.id ? 'active' : ''}`}
                    style={{ backgroundColor: swatchHex }}
                    onClick={() => onChangeField({ inkColor: ink.id as InkId })}
                  />
                );
              })}
            </div>
          </div>

          <div className="toolbar-group">
            <span className={`save-status ${saveState}`}>
              {saveState === 'saving' && (
                <>
                  <Loader2 size={14} className="spin" /> Saving...
                </>
              )}
              {saveState === 'pending' && (
                <>Auto-saves every 2 min</>
              )}
              {saveState === 'saved' && (
                <>
                  <CheckCircle2 size={14} />{' '}
                  {lastSavedAt ? `Saved ${lastSavedAt}` : 'Encrypted & saved'}
                </>
              )}
              {saveState === 'error' && (
                <>
                  <AlertCircle size={14} /> Save issue — retrying
                </>
              )}
            </span>

            {saveState === 'pending' && (
              <button
                type="button"
                className="btn-mini-symbol"
                title="Save immediately"
                onClick={onSaveNow}
              >
                <Save size={13} />
                <span>Save</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-danger btn-icon"
              title="Delete this page (recoverable for 24h)"
              aria-label="Delete page"
              onClick={onDeletePage}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        <div className="page-canvas">
          <div className="page-meta-row">
            <div className="date-picker-wrap">
              <input
                type="date"
                aria-label="Entry date"
                className="date-input"
                value={page.entryDate}
                onChange={(e) => onChangeField({ entryDate: e.target.value })}
              />
              <span className="date-pretty">{formatLongDate(page.entryDate)}</span>
            </div>

            <div className="page-meta-right">
              <div className="page-mini-actions">
                <button
                  type="button"
                  className="btn-mini-symbol"
                  title="Create a new page"
                  onClick={onCreatePage}
                >
                  <FilePlus2 size={13} />
                  <span>New Page</span>
                </button>
                <button
                  type="button"
                  className="btn-mini-symbol btn-mini-arrow"
                  disabled={!hasPrev}
                  aria-label="Previous page"
                  title={hasPrev ? 'Previous page' : 'Already on the first page'}
                  onClick={onPrevPage}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="btn-mini-symbol btn-mini-arrow"
                  disabled={!hasNext}
                  aria-label="Next page"
                  title={hasNext ? 'Next page' : 'No next page yet'}
                  onClick={onNextPage}
                >
                  <ChevronRight size={15} />
                </button>
              </div>

              <div className="page-number-badge">
                Page {String(page.pageNumber).padStart(2, '0')} of{' '}
                {String(totalPages).padStart(2, '0')}
              </div>
            </div>
          </div>

          <input
            type="text"
            className="page-heading-input"
            aria-label="Daily heading"
            placeholder="Daily Heading..."
            value={page.heading}
            maxLength={140}
            onChange={(e) => onChangeField({ heading: e.target.value })}
            style={{ fontFamily: fontCss, color: inkHex }}
          />

          <textarea
            className="page-content-textarea"
            aria-label="Diary page content"
            placeholder="Begin writing today's page... Everything saves automatically."
            value={page.content}
            onChange={(e) => onChangeField({ content: e.target.value })}
            style={{ fontFamily: fontCss, color: inkHex }}
          />
        </div>

        <div className="page-footer-bar desktop-page-footer">
          <div className="page-author-note">
            {page.updatedByName
              ? `Last edited by ${page.updatedByName}`
              : page.createdByName
                ? `Created by ${page.createdByName}`
                : ''}
          </div>

          <div className="page-nav-controls">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onOpenIndex}
            >
              <ListOrdered size={16} /> Index
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              disabled={!hasPrev}
              aria-label="Previous page"
              title="Previous page"
              onClick={onPrevPage}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              disabled={!hasNext}
              aria-label="Next page"
              title="Next page"
              onClick={onNextPage}
            >
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onCreatePage}
            >
              <Plus size={16} /> New Page
            </button>
          </div>
        </div>
      </div>

      {/* Mobile bottom navigation bar */}
      <div className="mobile-bottom-bar">
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          aria-label="Open Index"
          onClick={onOpenIndex}
        >
          <ListOrdered size={18} />
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          disabled={!hasPrev}
          aria-label="Previous page"
          title="Previous page"
          onClick={onPrevPage}
        >
          <ChevronLeft size={18} />
        </button>

        <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
          Pg {page.pageNumber}/{totalPages}
        </span>

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          disabled={!hasNext}
          aria-label="Next page"
          title="Next page"
          onClick={onNextPage}
        >
          <ChevronRight size={18} />
        </button>

        <button
          type="button"
          className="btn btn-primary btn-mobile-compact"
          aria-label="Add new page"
          onClick={onCreatePage}
        >
          <FilePlus2 size={14} /> New Page
        </button>
      </div>
    </>
  );
}
