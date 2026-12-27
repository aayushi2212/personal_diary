import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Mail,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import {
  createUserKeyBundle,
  rewrapMasterKeyWithRecovery,
  unlockMasterKeyWithPassword,
} from '../crypto';
import type { User } from '../types';

interface AuthScreenProps {
  onAuthenticated: (user: User, masterKey: CryptoKey | null) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';
type ForgotStep = 'email' | 'otp' | 'reset';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // One-time recovery key screen after registration
  const [pendingUser, setPendingUser] = useState<{
    user: User;
    masterKey: CryptoKey;
    recoveryKey: string;
  } | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Forgot Password OTP flow state
  const [forgotStep, setForgotStep] = useState<ForgotStep>('email');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetKdfSalt, setResetKdfSalt] = useState<string | null>(null);
  const [resetEncryptedRecovery, setResetEncryptedRecovery] = useState<string | null>(
    null
  );
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const handleLoginOrRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      if (mode === 'register') {
        const bundle = await createUserKeyBundle(password);
        const res = await api.register({
          name,
          email,
          password,
          kdfSalt: bundle.kdfSalt,
          encryptedMasterKeyPw: bundle.encryptedMasterKeyPw,
          encryptedMasterKeyRecovery: bundle.encryptedMasterKeyRecovery,
        });
        setPendingUser({
          user: res.user,
          masterKey: bundle.masterCryptoKey,
          recoveryKey: bundle.recoveryKey,
        });
      } else {
        const res = await api.login({ email, password });
        let masterKey: CryptoKey | null = null;
        if (res.user.kdfSalt && res.user.encryptedMasterKeyPw) {
          const unlocked = await unlockMasterKeyWithPassword(
            password,
            res.user.kdfSalt,
            res.user.encryptedMasterKeyPw
          );
          masterKey = unlocked.masterCryptoKey;
        } else {
          // Enroll pre-E2EE account automatically on first sign-in after upgrade
          const bundle = await createUserKeyBundle(password);
          const updated = await api.saveEncryptionKeys({
            kdfSalt: bundle.kdfSalt,
            encryptedMasterKeyPw: bundle.encryptedMasterKeyPw,
            encryptedMasterKeyRecovery: bundle.encryptedMasterKeyRecovery,
          });
          setPendingUser({
            user: updated.user,
            masterKey: bundle.masterCryptoKey,
            recoveryKey: bundle.recoveryKey,
          });
          return;
        }
        onAuthenticated(res.user, masterKey);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await api.requestPasswordReset(email);
      setInfo(res.message);
      setForgotStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const res = await api.verifyPasswordResetOtp(email, otp);
      setResetToken(res.resetToken);
      setResetKdfSalt(res.kdfSalt);
      setResetEncryptedRecovery(res.encryptedMasterKeyRecovery);
      setInfo('OTP verified for your email. Set a new password below.');
      setForgotStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      let masterKey: CryptoKey | null = null;
      let kdfSaltPayload: string | undefined;
      let encryptedPwPayload: string | undefined;

      if (resetKdfSalt && resetEncryptedRecovery) {
        if (!recoveryKeyInput.trim()) {
          throw new Error(
            'Enter your saved Recovery Key to unlock and recover your encrypted diary pages.'
          );
        }
        const rewrapped = await rewrapMasterKeyWithRecovery(
          recoveryKeyInput,
          resetKdfSalt,
          resetEncryptedRecovery,
          newPassword
        );
        masterKey = rewrapped.masterCryptoKey;
        kdfSaltPayload = rewrapped.kdfSalt;
        encryptedPwPayload = rewrapped.encryptedMasterKeyPw;
      }

      const res = await api.resetPasswordWithOtp({
        resetToken,
        email,
        newPassword,
        kdfSalt: kdfSaltPayload,
        encryptedMasterKeyPw: encryptedPwPayload,
      });

      onAuthenticated(res.user, masterKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyRecoveryKey = async () => {
    if (!pendingUser) return;
    await navigator.clipboard.writeText(pendingUser.recoveryKey);
    setCopiedRecovery(true);
    setTimeout(() => setCopiedRecovery(false), 1800);
  };

  const downloadRecoveryKey = () => {
    if (!pendingUser) return;
    const content = [
      'Hearthbound Diary — One-Time Recovery Key',
      `Account: ${pendingUser.user.email}`,
      '',
      `Recovery Key: ${pendingUser.recoveryKey}`,
      '',
      'Keep this key somewhere safe. Your diary entries are encrypted on your',
      'device so not even the database admin can read them. You will need this',
      'key if you ever reset a forgotten password via email OTP.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hearthbound-recovery-key.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (pendingUser) {
    return (
      <div className="auth-shell">
        <div
          className="modal-card"
          style={{ maxWidth: 520, margin: 'auto' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-crest" style={{ width: 38, height: 38 }}>
              <ShieldCheck size={20} />
            </div>
            <div>
              <h2 className="modal-title">Save Your Recovery Key</h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Zero-knowledge end-to-end encryption is active
              </div>
            </div>
          </div>

          <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Your diary pages are encrypted inside your browser before saving, so
            even the database admin cannot read what you write. If you ever forget
            your password, you will verify an email OTP <strong>and</strong> enter
            this key to recover your diary data.
          </p>

          <div className="key-box">
            <span style={{ fontSize: '0.94rem', wordBreak: 'break-all' }}>
              {pendingUser.recoveryKey}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={copyRecoveryKey}
            >
              {copiedRecovery ? <Check size={15} /> : <Copy size={15} />}
              {copiedRecovery ? 'Copied' : 'Copy Key'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={downloadRecoveryKey}
            >
              <Download size={15} /> Download .txt
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onAuthenticated(pendingUser.user, pendingUser.masterKey)
            }
          >
            I Saved My Key — Open My Diaries
          </button>
        </div>
      </div>
    );
  }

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
              Your quiet pages, encrypted so only you can read them.
            </h1>
            <p>
              Keep personal diaries and shared group volumes with daily headings,
              numbered pages, instant index navigation, and zero-knowledge
              encryption on both mobile and laptop.
            </p>
          </div>

          <ul className="auth-highlights">
            <li>
              <Lock size={16} /> End-to-end encrypted (`AES-256-GCM`) before saving
            </li>
            <li>
              <KeyRound size={16} /> Create group diaries &amp; join via invite key
            </li>
            <li>
              <Palette size={16} /> Light &amp; dark brown themes, 5 fonts &amp; custom inks
            </li>
            <li>
              <Sparkles size={16} /> Silent auto-save every 2 minutes
            </li>
            <li>
              <RotateCcw size={16} /> 24-hour personal recovery for deleted items
            </li>
          </ul>
        </div>

        <div className="auth-form-pane">
          {mode !== 'forgot' && (
            <div className="auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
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
                  setInfo('');
                }}
              >
                Create Account
              </button>
            </div>
          )}

          {mode === 'forgot' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h2 style={{ fontFamily: 'var(--font-display)', margin: '0 0 4px' }}>
                  Recover Account
                </h2>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  Verify your email with a 6-digit OTP and recover your encrypted
                  diary with your Recovery Key.
                </p>
              </div>

              {forgotStep === 'email' && (
                <form className="auth-form" onSubmit={handleRequestOtp}>
                  <label className="field">
                    <span className="field-label">Account Email</span>
                    <input
                      className="input"
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  {info && <div className="success-banner">{info}</div>}
                  {error && <div className="error-banner">{error}</div>}
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    <Mail size={16} />
                    {submitting ? 'Sending OTP...' : 'Send OTP to Email'}
                  </button>
                </form>
              )}

              {forgotStep === 'otp' && (
                <form className="auth-form" onSubmit={handleVerifyOtp}>
                  <label className="field">
                    <span className="field-label">
                      Enter 6-Digit OTP sent to {email}
                    </span>
                    <input
                      className="input"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      placeholder="123456"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        letterSpacing: '0.2em',
                        fontSize: '1.1rem',
                      }}
                    />
                  </label>
                  {info && <div className="success-banner">{info}</div>}
                  {error && <div className="error-banner">{error}</div>}
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    {submitting ? 'Verifying...' : 'Verify OTP'}
                  </button>
                </form>
              )}

              {forgotStep === 'reset' && (
                <form className="auth-form" onSubmit={handleResetPassword}>
                  {resetEncryptedRecovery && (
                    <label className="field">
                      <span className="field-label">Saved Recovery Key</span>
                      <input
                        className="input"
                        type="text"
                        required
                        placeholder="HBRK-XXXX-XXXX-XXXX-XXXX"
                        value={recoveryKeyInput}
                        onChange={(e) =>
                          setRecoveryKeyInput(e.target.value.toUpperCase())
                        }
                        style={{
                          fontFamily: "'JetBrains Mono', monospace",
                          letterSpacing: '0.05em',
                        }}
                      />
                    </label>
                  )}
                  <label className="field">
                    <span className="field-label">New Password</span>
                    <input
                      className="input"
                      type="password"
                      required
                      minLength={6}
                      placeholder="At least 6 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </label>
                  {info && <div className="success-banner">{info}</div>}
                  {error && <div className="error-banner">{error}</div>}
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                  >
                    {submitting
                      ? 'Recovering your diary...'
                      : 'Reset Password & Recover Data'}
                  </button>
                </form>
              )}

              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setMode('login');
                  setForgotStep('email');
                  setError('');
                  setInfo('');
                  setOtp('');
                }}
              >
                Back to Sign In
              </button>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleLoginOrRegister}>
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
                  ? 'Unlocking your desk...'
                  : mode === 'register'
                    ? 'Create Encrypted Account'
                    : 'Sign In & Unlock Diaries'}
              </button>

              {mode === 'login' && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setMode('forgot');
                    setForgotStep('email');
                    setError('');
                    setInfo('');
                  }}
                >
                  Forgot password? Recover with Email OTP
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
