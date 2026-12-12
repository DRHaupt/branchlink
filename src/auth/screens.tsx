import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import type { Me } from './AuthProvider';

function Brand() {
  return (
    <div className="auth-brand">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="7" fill="var(--logo)" />
        <path d="M10 9h7a4 4 0 0 1 0 8h-7zM10 17h8a4 4 0 0 1 0 8h-8z" fill="none" stroke="#fff" strokeWidth="2.6" />
      </svg>
      <span>BranchLink</span>
    </div>
  );
}

export function SignIn({ onSignedIn, notice }: { onSignedIn: (me: Me) => void; notice?: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ me: Me }>('/api/auth/login', { body: { email, password } });
      onSignedIn(r.me);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="auth-card" onSubmit={submit} noValidate>
        <Brand />
        <h1>Sign in</h1>
        {notice && !error && <p className="auth-notice">{notice}</p>}
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <label className="field">
          <span className="field-label">Work email</span>
          <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus required />
        </label>
        <label className="field">
          <span className="field-label">Password</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn primary block" type="submit" disabled={busy || !email || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="auth-foot">
          Accounts are set up by your BranchLink administrator. Forgotten your password or can't sign in?{' '}
          <a href={helpLink('Can’t sign in to BranchLink')} target="_blank" rel="noreferrer">
            Get help
          </a>
        </p>
      </form>
    </main>
  );
}

export function PasswordFields({
  onSubmit,
  submitLabel,
  currentLabel = 'Current password',
}: {
  onSubmit: (current: string, next: string) => Promise<void>;
  submitLabel: string;
  currentLabel?: string;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== next;
  const short = next.length > 0 && next.length < 10;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(current, next);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not change the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <label className="field">
        <span className="field-label">{currentLabel}</span>
        <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />
      </label>
      <label className="field">
        <span className="field-label">New password</span>
        <input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <span className={short ? 'field-hint t-red' : 'field-hint'}>At least 10 characters. A short phrase is easier to remember.</span>
      </label>
      <label className="field">
        <span className="field-label">Confirm new password</span>
        <input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        {mismatch && <span className="field-hint t-red">Passwords don't match.</span>}
      </label>
      <button className="btn primary block" type="submit" disabled={busy || !current || next.length < 10 || next !== confirm}>
        {busy ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}

export function ChangePasswordScreen({ email, onDone, onSignOut }: { email: string; onDone: () => void; onSignOut: () => void }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <Brand />
        <h1>Choose a new password</h1>
        <p className="auth-sub">
          You signed in as <span className="strong-name">{email}</span> with a temporary password. Choose your own to continue.
        </p>
        <PasswordFields
          currentLabel="Temporary password"
          submitLabel="Save and continue"
          onSubmit={async (current, next) => {
            await api('/api/auth/password', { body: { current, next } });
            onDone();
          }}
        />
        <button className="link-btn auth-alt" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </main>
  );
}

/** The help desk's ticket form. The API is unreachable here, so details are copied for pasting. */
function helpLink(_topic: string) {
  return 'https://helpdesk.drhaupt.ca/portal/new?type=incident';
}

function copyDetails(problem: string) {
  const text = [problem, '', `Address: ${window.location.href}`, `Time: ${new Date().toLocaleString('en-CA')}`, `Browser: ${navigator.userAgent}`].join('\n');
  navigator.clipboard?.writeText(text).catch(() => {});
}

export function ServerUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="auth">
      <div className="auth-card">
        <Brand />
        <h1>Can't reach the server</h1>
        <p className="auth-sub">BranchLink is running but its data service isn't answering. It usually comes back within a minute. If it doesn't, contact IT.</p>
        <button className="btn primary block" onClick={onRetry}>
          Try again
        </button>
        <a className="btn block auth-help" href={helpLink('BranchLink data service not answering')} target="_blank" rel="noreferrer" onClick={() => copyDetails('BranchLink shows "Can\'t reach the server": the data service isn\'t answering.')}>
          Get help from IT
        </a>
      </div>
    </main>
  );
}
