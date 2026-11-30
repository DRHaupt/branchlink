import { useEffect, useRef, useState } from 'react';

/**
 * Arrow-key / j-k row navigation for list pages. Ignores keys while typing,
 * inside dialogs, or while the command palette is open.
 */
export function useRowNav(count: number, onOpen: (index: number) => void, opts: { onEscape?: () => void; onMove?: (index: number) => void } = {}) {
  const [cursor, setCursor] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef({ count, onOpen, ...opts, cursor });
  latest.current = { count, onOpen, ...opts, cursor };

  useEffect(() => {
    if (cursor > count - 1) setCursor(Math.max(count - 1, 0));
  }, [count, cursor]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-row="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.modal-backdrop, .palette-backdrop')) return;
      const L = latest.current;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        const n = Math.min(L.cursor + 1, L.count - 1);
        setCursor(n);
        L.onMove?.(n);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        const n = Math.max(L.cursor - 1, 0);
        setCursor(n);
        L.onMove?.(n);
      } else if (e.key === 'Enter' && !t.closest('button, a')) {
        e.preventDefault();
        L.onOpen(L.cursor);
      } else if (e.key === 'Escape') {
        L.onEscape?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return { cursor, setCursor, ref };
}
