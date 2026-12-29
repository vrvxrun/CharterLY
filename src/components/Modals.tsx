import { useEffect, useState } from 'react';
import { X, AlertTriangle, CheckCircle2, Info, Smartphone } from 'lucide-react';
import { ConfirmState, ToastItem } from '../types';
import { isAndroidWebView } from '../lib/api';

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-5 right-4 sm:right-5 left-4 sm:left-auto z-50 flex flex-col gap-2 max-w-xs sm:w-full ml-auto pointer-events-none">
      {toasts.map((t) => {
        const tone =
          t.variant === 'success'
            ? 'bg-emerald-600/95 text-white'
            : t.variant === 'warn'
              ? 'bg-amber-500/95 text-white'
              : t.variant === 'error'
                ? 'bg-rose-600/95 text-white'
                : 'surface-modal border text-primary';
        const Icon =
          t.variant === 'success'
            ? CheckCircle2
            : t.variant === 'warn' || t.variant === 'error'
              ? AlertTriangle
              : Info;
        return (
          <div
            key={t.id}
            className={`toast-enter pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-2xl text-xs font-medium shadow-xl backdrop-blur-xl ${tone}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="opacity-70 hover:opacity-100 shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function ConfirmModal({
  state,
  onClose,
}: {
  state: ConfirmState;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!state.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state.open, onClose]);

  if (!state.open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-sm surface-modal border rounded-t-3xl sm:rounded-3xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">
        <h3 className="font-bold text-base tracking-tight mb-1.5">{state.title}</h3>
        <p className="text-xs text-muted leading-relaxed mb-5">{state.body}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-xs font-semibold surface-elevated border border-theme hover:opacity-90 transition whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              state.onConfirm();
              onClose();
            }}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition whitespace-nowrap ${
              state.danger ? 'btn-danger' : 'bg-accent'
            }`}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthModal({
  open,
  onClose,
  onGoogleSignIn,
  onEmailAuth,
  loading,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onGoogleSignIn: () => void;
  onEmailAuth: (email: string, password: string, mode: 'signin' | 'signup') => void;
  loading: boolean;
  error: string;
}) {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const inWebView = isAndroidWebView();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) return;
    onEmailAuth(email.trim(), password, authMode);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md surface-modal border rounded-t-3xl sm:rounded-3xl p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 flex flex-col gap-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-lg tracking-tight">
              Sign in to Chapter<span className="text-accent">ly</span>
            </h3>
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Sync your courses, playback positions, notes, objectives, notifications, and settings across devices.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full surface-elevated text-muted hover:opacity-80 shrink-0"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {inWebView && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <Smartphone className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Android WebView detected: Google sign-in pop-ups can be restricted inside mobile apps. Email &amp; password works reliably everywhere.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 p-0.5 rounded-xl surface-elevated border border-theme text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setAuthMode('signin')}
              className={`py-1.5 rounded-lg transition ${authMode === 'signin' ? 'bg-accent text-white' : 'text-muted'}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className={`py-1.5 rounded-lg transition ${authMode === 'signup' ? 'bg-accent text-white' : 'text-muted'}`}
            >
              Create Account
            </button>
          </div>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full px-3.5 py-2.5 rounded-xl surface-elevated border border-theme text-sm focus-accent"
          />
          <input
            type="password"
            required
            minLength={6}
            autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min. 6 characters)"
            className="w-full px-3.5 py-2.5 rounded-xl surface-elevated border border-theme text-sm focus-accent"
          />
          <button
            type="submit"
            disabled={loading || !email.trim() || password.length < 6}
            className="w-full py-2.5 px-4 rounded-2xl bg-accent text-xs font-semibold disabled:opacity-55 transition"
          >
            {loading ? 'Please wait...' : authMode === 'signin' ? 'Sign In with Email' : 'Create Account'}
          </button>
        </form>

        <div className="flex items-center gap-2 text-[10px] text-muted uppercase tracking-wider">
          <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
          <span>or</span>
          <div className="flex-1 h-px bg-black/10 dark:bg-white/10" />
        </div>

        <button
          type="button"
          onClick={onGoogleSignIn}
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-2xl surface-elevated border border-theme text-xs font-semibold flex items-center justify-center gap-2.5 hover:opacity-90 disabled:opacity-60 transition"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
            <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
            <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z" />
            <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
          </svg>
          <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
        </button>

        {error && (
          <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-muted hover:text-accent transition text-center"
        >
          Continue locally in Guest Mode
        </button>
      </div>
    </div>
  );
}
