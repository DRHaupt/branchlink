import { useCallback } from 'react';
import { useLookups } from '../data/store';

export interface WhoInfo {
  name: string;
  initials: string;
  role: string;
  branch: string;
  branchCode: string;
  branchId: string;
}

/** Who made a change and which branch they work from. */
export function useWho() {
  const { user, branch } = useLookups();
  return useCallback(
    (id: string | null | undefined): WhoInfo => {
      const u = id ? user.get(id) : undefined;
      const b = u ? branch.get(u.branchId) : undefined;
      return {
        name: u?.name ?? (id ? 'Someone' : 'System'),
        initials: u?.initials ?? '–',
        role: u?.role ?? '',
        branch: b?.name ?? '',
        branchCode: b?.code ?? '',
        branchId: u?.branchId ?? '',
      };
    },
    [user, branch],
  );
}

/** "Dana Whitfield · Calgary" */
export function Who({ id }: { id: string | null | undefined }) {
  const w = useWho()(id);
  return (
    <span className="who">
      {w.name}
      {w.branch && <span className="who-branch"> · {w.branch}</span>}
    </span>
  );
}

/** Plain-text version for titles and tooltips. */
export function whoText(w: WhoInfo) {
  return w.branch ? `${w.name} · ${w.branch}` : w.name;
}
