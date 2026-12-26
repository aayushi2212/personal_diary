import React, { useState } from 'react';
import { BookOpen, KeyRound, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: User) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({ name, email, password })
          : await api.login({ email, password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-hero">
          <div>
            <div className="auth-hero-brand">
              <div className="brand-crest">
                <BookOpen size={22} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                  Hearthbound Diary
                </div>
                <div style={{ fontSize: '0.78rem', color: '#cfb596' }}>
                  Personal &amp; Shared Keepsakes
                </div>
              </div>
            </div>

            <h1 style={{ marginTop: 26 }}>
              Your quiet pages, kept alone or written together.
            </h1>
            <p>
              Keep personal diaries and shared group volumes with daily headings,
              numbered pages, instant index navigation, and warm paper aesthetics
              on both mobile and laptop.
            </p>
          </div>

          <ul className="auth-highlights">
            <li>
              <KeyRound size={16} /> Create group diaries &amp; join via invite key
            </li>
            <li>
              <Palette size={16} /> Light &amp; dark brown themes, 5 fonts &amp; custom inks
            </li>
            <li>
              <Sparkles size={16} /> Real-time auto-save with index navigation
            </li>
            <li>
              <RotateCcw size={16} /> 24-hour personal recovery for deleted items
            </li>
          </ul>
        </div>

        <div className="auth-form-pane">
          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              Create Account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <label className="field">
                <span className="field-label">Your Name</span>
                <input
                  className="input"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  placeholder="e.g. Ayushi Shah"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}

            <label className="field">
              <span className="field-label">Email Address</span>
              <input
                className="input"
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Password</span>
              <input
                className="input"
                type="password"
                required
                minLength={6}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {error && <div className="error-banner">{error}</div>}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ marginTop: 4 }}
            >
              {submitting
                ? 'Opening your desk...'
                : mode === 'register'
                  ? 'Open My Diary Desk'
                  : 'Sign In to Diaries'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
