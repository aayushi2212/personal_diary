import React, { useState } from 'react';
import { Check, Copy, RefreshCw, Trash2, Users, X } from 'lucide-react';
import { COVER_OPTIONS } from '../constants';
import type { CoverStyle, Diary } from '../types';

interface CreatedDiaryResult {
  diary: Diary;
  shareKey?: string | null;
}

interface NewDiaryModalProps {
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    description: string;
    diaryType: 'personal' | 'group';
    coverStyle: CoverStyle;
  }) => Promise<CreatedDiaryResult>;
}

export function NewDiaryModal({ onClose, onCreate }: NewDiaryModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [diaryType, setDiaryType] = useState<'personal' | 'group'>('personal');
  const [coverStyle, setCoverStyle] = useState<CoverStyle>('walnut');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdGroupDiary, setCreatedGroupDiary] =
    useState<CreatedDiaryResult | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await onCreate({
        title,
        description,
        diaryType,
        coverStyle,
      });
      if (result.diary.diaryType === 'group' && result.diary.inviteKey) {
        setCreatedGroupDiary(result);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create diary.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyKey = async (key: string) => {
    await navigator.clipboard.writeText(key);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {createdGroupDiary ? 'Group Diary Created' : 'Create a New Diary'}
          </h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {createdGroupDiary ? (
          <>
            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
              Share this encrypted invite key so others can join{' '}
              <strong>{createdGroupDiary.diary.title}</strong> as co-owners:
            </p>
            <div className="key-box" style={{ flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.84rem', wordBreak: 'break-all' }}>
                {createdGroupDiary.shareKey || createdGroupDiary.diary.inviteKey}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() =>
                  copyKey(
                    createdGroupDiary.shareKey ||
                      createdGroupDiary.diary.inviteKey!
                  )
                }
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              The part after <code>#</code> stays on devices and lets collaborators
              decrypt shared pages without exposing the key to the server.
            </p>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              Start Writing
            </button>
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div className="choice-grid">
              <button
                type="button"
                className={`choice-card ${diaryType === 'personal' ? 'active' : ''}`}
                onClick={() => setDiaryType('personal')}
              >
                <strong>Personal Diary</strong>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Single owner, private keepsake
                </span>
              </button>
              <button
                type="button"
                className={`choice-card ${diaryType === 'group' ? 'active' : ''}`}
                onClick={() => setDiaryType('group')}
              >
                <strong>Group Diary</strong>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Multiple owners via invite key
                </span>
              </button>
            </div>

            <label className="field">
              <span className="field-label">Diary Title</span>
              <input
                className="input"
                required
                maxLength={80}
                placeholder="e.g. Autumn Reflections or Family Travel Log"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Subtitle / Note (optional)</span>
              <input
                className="input"
                maxLength={240}
                placeholder="A short note about this volume"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>

            <div className="field">
              <span className="field-label">Leather Spine Color</span>
              <div className="cover-row">
                {COVER_OPTIONS.map((cover) => (
                  <button
                    key={cover.id}
                    type="button"
                    title={cover.name}
                    aria-label={cover.name}
                    className={`cover-chip ${coverStyle === cover.id ? 'active' : ''}`}
                    style={{ backgroundColor: cover.swatch }}
                    onClick={() => setCoverStyle(cover.id)}
                  />
                ))}
              </div>
            </div>

            {error && <div className="error-banner">{error}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Binding...' : 'Create Diary'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface JoinDiaryModalProps {
  onClose: () => void;
  onJoin: (key: string) => Promise<void>;
}

export function JoinDiaryModal({ onClose, onJoin }: JoinDiaryModalProps) {
  const [key, setKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onJoin(key);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join diary.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Join a Group Diary</h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <label className="field">
            <span className="field-label">Enter Invite Key</span>
            <input
              className="input"
              required
              placeholder="HB-XXXX-XXXX#secret..."
              value={key}
              onChange={(e) => setKey(e.target.value)}
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                letterSpacing: '0.04em',
              }}
            />
          </label>

          {error && <div className="error-banner">{error}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Joining...' : 'Join Diary'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DiarySettingsModalProps {
  diary: Diary;
  onClose: () => void;
  onRegenerateKey: (diaryId: string) => Promise<void>;
  onDeleteDiary: (diaryId: string) => Promise<void>;
}

export function DiarySettingsModal({
  diary,
  onClose,
  onRegenerateKey,
  onDeleteDiary,
}: DiarySettingsModalProps) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const copyKey = async () => {
    if (!diary.inviteKey) return;
    await navigator.clipboard.writeText(diary.inviteKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleRegen = async () => {
    setBusy(true);
    try {
      await onRegenerateKey(diary.id);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await onDeleteDiary(diary.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">{diary.title}</h3>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {diary.description && (
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {diary.description}
          </p>
        )}

        {diary.diaryType === 'group' && diary.inviteKey && (
          <div className="field">
            <span className="field-label">Collaboration Invite Key</span>
            <div className="key-box">
              <span>{diary.inviteKey}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={copyKey}>
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-icon"
                  title="Generate a new invite key"
                  disabled={busy}
                  onClick={handleRegen}
                >
                  <RefreshCw size={15} />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="field">
          <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Users size={14} /> Owners ({diary.owners.length})
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {diary.owners.map((owner) => (
              <div
                key={owner.id}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: 'var(--bg-paper-alt)',
                  border: '1px solid var(--border-paper)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.88rem',
                }}
              >
                <span>
                  <strong>{owner.name}</strong>{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({owner.email})</span>
                </span>
                <span className="pill pill-personal">Owner</span>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border-paper)',
            paddingTop: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          {!confirmDelete ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={15} /> Delete Diary
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--danger)' }}>
                Recoverable for 24h. Confirm?
              </span>
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy}
                onClick={handleDelete}
              >
                Yes, Delete
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          )}

          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
