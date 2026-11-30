import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, KeyRound, Plus, Search } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { useAuth } from '../auth/AuthProvider';
import { api } from '../lib/api';
import { Avatar, Empty, Field, Modal, PageHeader, Pill } from '../components/ui';
import { timeAgo } from '../lib/format';
import type { Role, User } from '../data/types';

interface Account {
  userId: string;
  email: string;
  isAdmin: boolean;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const ROLES: Role[] = ['Operations', 'Branch', 'Maintenance', 'Dispatch', 'Administrator'];

type Dialog =
  | { kind: 'add' }
  | { kind: 'grant'; user: User }
  | { kind: 'edit'; user: User; account: Account }
  | { kind: 'temp'; user: string; email: string; password: string; reason: 'created' | 'reset' };

export function Users() {
  const auth = useAuth();
  const { state } = useStore();
  const { branch } = useLookups();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);

  const load = useCallback(() => {
    api<{ accounts: Account[] }>('/api/admin/accounts')
      .then((r) => setAccounts(r.accounts))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (auth.mode === 'server' && auth.me?.isAdmin) load();
  }, [auth.mode, auth.me, load]);

  const rows = useMemo(() => {
    const byUser = new Map((accounts ?? []).map((a) => [a.userId, a]));
    const s = q.trim().toLowerCase();
    return state.users
      .map((u) => ({ u, a: byUser.get(u.id) }))
      .filter(({ u, a }) => !s || `${u.name} ${a?.email ?? ''} ${u.role}`.toLowerCase().includes(s))
      .sort((x, y) => Number(!!y.a) - Number(!!x.a) || x.u.name.localeCompare(y.u.name));
  }, [state.users, accounts, q]);

  if (auth.mode !== 'server') {
    return (
      <>
        <PageHeader title="Users and access" />
        <Empty>Sign-in and user management are available when BranchLink runs on its server. This copy is using demo data in your browser.</Empty>
      </>
    );
  }
  if (!auth.me?.isAdmin) {
    return (
      <>
        <PageHeader title="Users and access" />
        <Empty>Only administrators can manage users.</Empty>
      </>
    );
  }

  const withSignIn = rows.filter((r) => r.a).length;

  return (
    <>
      <PageHeader
        title="Users and access"
        meta={accounts ? `${withSignIn} people can sign in. ${state.users.length - withSignIn} have no sign-in yet.` : undefined}
        actions={
          <button className="btn primary" onClick={() => setDialog({ kind: 'add' })}>
            <Plus size={14} /> Add person
          </button>
        }
      />
      {error && <div className="banner banner-red">{error}</div>}

      <div className="toolbar">
        <div className="input-icon">
          <Search size={14} />
          <input className="input" placeholder="Filter by name, email, role" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Branch</th>
                <th>Access</th>
                <th>Status</th>
                <th>Last sign-in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ u, a }) => (
                <tr key={u.id}>
                  <td>
                    <span className="owner">
                      <Avatar initials={u.initials} size={26} />
                      <span className="cell-2">
                        <span className="strong-name">
                          {u.name}
                          {u.id === auth.me?.userId && <span className="tag">You</span>}
                        </span>
                        <span className="muted">{a?.email ?? 'No sign-in'}</span>
                      </span>
                    </span>
                  </td>
                  <td>{u.role}</td>
                  <td>{branch.get(u.branchId)?.name}</td>
                  <td>{a ? a.isAdmin ? <Pill tone="slate" dot={false}>Administrator</Pill> : <span className="muted">Standard</span> : <span className="faint">–</span>}</td>
                  <td>
                    {!a ? (
                      <span className="faint">No sign-in</span>
                    ) : !a.active ? (
                      <Pill tone="red">Disabled</Pill>
                    ) : a.mustChangePassword ? (
                      <Pill tone="amber">Temporary password</Pill>
                    ) : (
                      <Pill tone="green">Active</Pill>
                    )}
                  </td>
                  <td className="muted nowrap">{a?.lastLoginAt ? timeAgo(a.lastLoginAt) : a ? 'Never' : ''}</td>
                  <td className="num nowrap">
                    {a ? (
                      <button className="btn" onClick={() => setDialog({ kind: 'edit', user: u, account: a })}>
                        Edit
                      </button>
                    ) : (
                      <button className="btn" onClick={() => setDialog({ kind: 'grant', user: u })} disabled={!accounts}>
                        Create sign-in
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {dialog?.kind === 'add' && (
        <PersonDialog
          onClose={() => setDialog(null)}
          onCreated={(name, email, password) => {
            load();
            setDialog({ kind: 'temp', user: name, email, password, reason: 'created' });
          }}
        />
      )}
      {dialog?.kind === 'grant' && (
        <PersonDialog
          user={dialog.user}
          onClose={() => setDialog(null)}
          onCreated={(name, email, password) => {
            load();
            setDialog({ kind: 'temp', user: name, email, password, reason: 'created' });
          }}
        />
      )}
      {dialog?.kind === 'edit' && (
        <EditDialog
          user={dialog.user}
          account={dialog.account}
          isSelf={dialog.user.id === auth.me?.userId}
          onClose={() => setDialog(null)}
          onSaved={() => {
            load();
            setDialog(null);
          }}
          onReset={(password) => {
            load();
            setDialog({ kind: 'temp', user: dialog.user.name, email: dialog.account.email, password, reason: 'reset' });
          }}
        />
      )}
      {dialog?.kind === 'temp' && <TempPasswordDialog {...dialog} onClose={() => setDialog(null)} />}
    </>
  );
}

function PersonDialog({ user, onClose, onCreated }: { user?: User; onClose: () => void; onCreated: (name: string, email: string, password: string) => void }) {
  const { state } = useStore();
  const { me } = useLookups();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>(user?.role ?? 'Branch');
  const [branchId, setBranchId] = useState(user?.branchId ?? me?.branchId ?? state.branches[0].id);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ temporaryPassword: string }>('/api/admin/accounts', {
        body: user ? { userId: user.id, email, isAdmin } : { name, email, role, branchId, isAdmin },
      });
      onCreated(user?.name ?? name, email.trim().toLowerCase(), r.temporaryPassword);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={user ? `Create sign-in · ${user.name}` : 'Add person'}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !email.trim() || (!user && name.trim().length < 2)} onClick={save}>
            {user ? 'Create sign-in' : 'Add person'}
          </button>
        </>
      }
    >
      {error && <p className="auth-error">{error}</p>}
      {!user && (
        <Field label="Full name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
      )}
      <Field label="Work email" hint="They sign in with this.">
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!!user} />
      </Field>
      {!user && (
        <div className="form-grid">
          <Field label="Role">
            <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {ROLES.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
          <Field label="Branch">
            <select className="select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              {state.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
      <label className="switch-row">
        <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />
        <span>
          <span className="strong-name">Administrator</span>
          <span className="muted block">Can manage users and reset demo data.</span>
        </span>
      </label>
      <p className="note" style={{ marginTop: 14 }}>
        A temporary password is generated and shown once. They choose their own the first time they sign in.
      </p>
    </Modal>
  );
}

function EditDialog({
  user,
  account,
  isSelf,
  onClose,
  onSaved,
  onReset,
}: {
  user: User;
  account: Account;
  isSelf: boolean;
  onClose: () => void;
  onSaved: () => void;
  onReset: (password: string) => void;
}) {
  const { state } = useStore();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(account.email);
  const [role, setRole] = useState<Role>(user.role);
  const [branchId, setBranchId] = useState(user.branchId);
  const [isAdmin, setIsAdmin] = useState(account.isAdmin);
  const [active, setActive] = useState(account.active);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/accounts/${user.id}`, { method: 'PATCH', body: { name, email, role, branchId, isAdmin, active } });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    if (!confirm(`Reset the password for ${user.name}? They'll be signed out everywhere and need the new temporary password.`)) return;
    setBusy(true);
    try {
      const r = await api<{ temporaryPassword: string }>(`/api/admin/accounts/${user.id}/reset-password`, { body: {} });
      onReset(r.temporaryPassword);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Edit · ${user.name}`}
      onClose={onClose}
      width={520}
      footer={
        <>
          <button className="btn ghost" onClick={reset} disabled={busy} style={{ marginRight: 'auto' }}>
            <KeyRound size={14} /> Reset password
          </button>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy} onClick={save}>
            Save changes
          </button>
        </>
      }
    >
      {error && <p className="auth-error">{error}</p>}
      <div className="form-grid">
        <Field label="Full name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Work email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Role">
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="Branch">
          <select className="select" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {state.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="switch-row">
        <input type="checkbox" checked={isAdmin} onChange={(e) => setIsAdmin(e.target.checked)} />
        <span>
          <span className="strong-name">Administrator</span>
          <span className="muted block">Can manage users and reset demo data.</span>
        </span>
      </label>
      <label className="switch-row" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={active} disabled={isSelf} onChange={(e) => setActive(e.target.checked)} />
        <span>
          <span className="strong-name">Can sign in</span>
          <span className="muted block">{isSelf ? "You can't disable your own account." : 'Turning this off signs them out immediately.'}</span>
        </span>
      </label>
      <p className="muted small" style={{ marginTop: 14 }}>
        Sign-in created {timeAgo(account.createdAt)}. Last signed in {account.lastLoginAt ? timeAgo(account.lastLoginAt) : 'never'}.
      </p>
    </Modal>
  );
}

function TempPasswordDialog({ user, email, password, reason, onClose }: { user: string; email: string; password: string; reason: 'created' | 'reset'; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal
      title={reason === 'created' ? 'Sign-in created' : 'Password reset'}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <p style={{ marginTop: 0 }}>
        Give {user} these details. The password is shown only now; they'll choose their own when they sign in.
      </p>
      <dl className="props temp-creds">
        <dt>Email</dt>
        <dd className="mono">{email}</dd>
        <dt>Temporary password</dt>
        <dd>
          <span className="mono temp-pass">{password}</span>
          <button
            className="icon-btn"
            title="Copy"
            aria-label="Copy password"
            onClick={() => {
              navigator.clipboard?.writeText(password).then(() => setCopied(true));
            }}
          >
            <Copy size={14} />
          </button>
          {copied && <span className="muted small">Copied</span>}
        </dd>
      </dl>
    </Modal>
  );
}
