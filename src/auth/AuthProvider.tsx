import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import { SignIn, ChangePasswordScreen, ServerUnavailable } from './screens';

export interface Me {
  userId: string;
  email: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
}

type Status = 'checking' | 'signedOut' | 'mustChange' | 'ready' | 'unavailable';

interface AuthValue {
  /** 'server' with sign-in, or 'local' browser-only demo when no API exists. */
  mode: 'server' | 'local';
  me: Me | null;
  signOut: () => Promise<void>;
  /** Called when the server says the session is gone. */
  expire: () => void;
}

const Ctx = createContext<AuthValue | null>(null);

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}

export function AuthProvider({ children }: { children: (mode: 'server' | 'local', expire: () => void) => ReactNode }) {
  const [status, setStatus] = useState<Status>('checking');
  const [mode, setMode] = useState<'server' | 'local'>('server');
  const [me, setMe] = useState<Me | null>(null);
  const [expired, setExpired] = useState(false);

  const check = useCallback(async () => {
    setStatus('checking');
    try {
      const r = await api<{ me: Me }>('/api/auth/me');
      setMe(r.me);
      setMode('server');
      setStatus(r.me.mustChangePassword ? 'mustChange' : 'ready');
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401) {
        setMode('server');
        setStatus('signedOut');
      } else if (status === -1 || (import.meta.env.DEV && status !== 0 && status < 600)) {
        // No API behind this page (static hosting or `npm run dev` alone): browser-only demo.
        setMode('local');
        setMe(null);
        setStatus('ready');
      } else {
        setStatus('unavailable');
      }
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const signOut = useCallback(async () => {
    await api('/api/auth/logout', { body: {} }).catch(() => undefined);
    setMe(null);
    setExpired(false);
    setStatus('signedOut');
  }, []);

  const expire = useCallback(() => {
    setMe(null);
    setExpired(true);
    setStatus('signedOut');
  }, []);

  if (status === 'checking')
    return (
      <div className="boot">
        <span className="boot-mark" />
        Loading BranchLink
      </div>
    );
  if (status === 'unavailable') return <ServerUnavailable onRetry={check} />;
  if (status === 'signedOut')
    return (
      <SignIn
        notice={expired ? 'Your session ended. Sign in again to continue.' : undefined}
        onSignedIn={(m) => {
          setMe(m);
          setExpired(false);
          setStatus(m.mustChangePassword ? 'mustChange' : 'ready');
        }}
      />
    );
  if (status === 'mustChange' && me)
    return (
      <ChangePasswordScreen
        email={me.email}
        onDone={() => {
          setMe({ ...me, mustChangePassword: false });
          setStatus('ready');
        }}
        onSignOut={signOut}
      />
    );

  return <Ctx.Provider value={{ mode, me, signOut, expire }}>{children(mode, expire)}</Ctx.Provider>;
}
