import React, { useEffect, useState } from 'react';
import { BookOpen, Clock, FileText, RotateCcw } from 'lucide-react';
import type { RecoverableItem } from '../types';

interface TrashViewProps {
  items: RecoverableItem[];
  loading: boolean;
  onRestore: (logId: string) => Promise<void>;
}

function formatRemaining(ms: number) {
  if (ms <= 0) return 'Expired';
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function TrashView({ items, loading, onRestore }: TrashViewProps) {
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleRestore = async (logId: string) => {
    setError('');
    setRestoringId(logId);
    try {
      await onRestore(logId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="trash-container">
      <div>
        <h2 className="index-title">Recently Deleted (24-Hour Recovery)</h2>
        <p className="index-subtitle">
          Only items you deleted within the last 24 hours appear here for recovery.
        </p>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {loading ? (
        <div className="empty-state">Checking your recent deletions...</div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <RotateCcw size={34} />
          <div>No deleted pages or diaries within your 24-hour window.</div>
        </div>
      ) : (
        <div className="index-list">
          {items.map((item) => {
            const remaining = Math.max(0, Date.parse(item.expiresAt) - nowTick);
            return (
              <div key={item.logId} className="trash-item-card">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                      marginBottom: 4,
                    }}
                  >
                    <span className="pill pill-personal">
                      {item.itemType === 'diary' ? (
                        <>
                          <BookOpen size={12} /> Diary
                        </>
                      ) : (
                        <>
                          <FileText size={12} /> Page {item.pageNumber ?? ''}
                        </>
                      )}
                    </span>
                    <span className="countdown-pill">
                      <Clock size={12} /> {formatRemaining(remaining)}
                    </span>
                  </div>

                  <div style={{ fontWeight: 700, fontSize: '1.02rem' }}>
                    {item.itemType === 'diary'
                      ? item.diaryTitle
                      : item.heading || 'Untitled Daily Page'}
                  </div>

                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {item.itemType === 'page'
                      ? `From "${item.diaryTitle}"${item.entryDate ? ` • ${item.entryDate}` : ''}`
                      : 'Entire diary'}
                  </div>

                  {item.preview && (
                    <div className="index-entry-excerpt" style={{ marginTop: 6 }}>
                      {item.preview}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={restoringId === item.logId || remaining <= 0}
                  onClick={() => handleRestore(item.logId)}
                >
                  <RotateCcw size={15} />
                  {restoringId === item.logId ? 'Restoring...' : 'Restore'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
