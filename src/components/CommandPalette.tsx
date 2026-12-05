import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeftRight, Bell, BookOpen, Truck, Boxes, CornerDownLeft, FileText, LayoutGrid, Network, ScanLine, Search, Users } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { ReadinessPill } from './ui';
import { exceptionTypeMeta } from '../lib/meta';

type Item =
  | { kind: 'page'; id: string; label: string; to: string; icon: typeof Boxes }
  | { kind: 'asset'; id: string; to: string; primary: string; secondary: string; meta: string; readiness: import('../data/types').Readiness }
  | { kind: 'exception'; id: string; to: string; primary: string; secondary: string }
  | { kind: 'customer'; id: string; to: string; primary: string; secondary: string }
  | { kind: 'contract'; id: string; to: string; primary: string; secondary: string };

const pages: Extract<Item, { kind: 'page' }>[] = [
  { kind: 'page', id: 'p-overview', label: 'Dashboard', to: '/', icon: LayoutGrid },
  { kind: 'page', id: 'p-assets', label: 'Assets', to: '/assets', icon: Boxes },
  { kind: 'page', id: 'p-avail', label: 'Availability', to: '/availability', icon: Network },
  { kind: 'page', id: 'p-ex', label: 'Exceptions', to: '/exceptions', icon: AlertTriangle },
  { kind: 'page', id: 'p-field', label: 'Field check', to: '/field', icon: ScanLine },
  { kind: 'page', id: 'p-cust', label: 'Customers', to: '/customers', icon: Users },
  { kind: 'page', id: 'p-rent', label: 'Rentals', to: '/rentals', icon: FileText },
  { kind: 'page', id: 'p-disp', label: 'Dispatch', to: '/dispatch', icon: Truck },
  { kind: 'page', id: 'p-tr', label: 'Transfers', to: '/transfers', icon: ArrowLeftRight },
  { kind: 'page', id: 'p-al', label: 'Alerts', to: '/alerts', icon: Bell },
  { kind: 'page', id: 'p-std', label: 'Data standards', to: '/standards', icon: BookOpen },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <Palette onClose={onClose} />;
}

function Palette({ onClose }: { onClose: () => void }) {
  const { state } = useStore();
  const { branch, customer, asset } = useLookups();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase();
    const pageHits = pages.filter((p) => !s || p.label.toLowerCase().includes(s));
    if (!s) return pageHits;
    const assetHits: Item[] = [];
    for (const a of state.assets) {
      const c = a.customerId ? customer.get(a.customerId)?.name ?? '' : '';
      const hay = `${a.assetNo} ${a.serial} ${a.make} ${a.model} ${a.type} ${a.bay ?? ''} ${c} ${a.rentalNo ?? ''}`.toLowerCase();
      if (hay.includes(s)) {
        assetHits.push({
          kind: 'asset',
          id: a.id,
          to: `/assets?asset=${a.id}`,
          primary: a.assetNo,
          secondary: `${a.type}, ${a.make} ${a.model}`,
          meta: branch.get(a.branchId)?.code ?? '',
          readiness: a.readiness,
        });
        if (assetHits.length >= 7) break;
      }
    }
    const exHits: Item[] = state.exceptions
      .filter((e) => `${e.ref} ${exceptionTypeMeta[e.type].label} ${asset.get(e.assetId)?.assetNo ?? ''}`.toLowerCase().includes(s))
      .slice(0, 4)
      .map((e) => ({
        kind: 'exception',
        id: e.id,
        to: `/exceptions/${e.id}`,
        primary: e.ref,
        secondary: `${exceptionTypeMeta[e.type].label} on ${asset.get(e.assetId)?.assetNo ?? ''}`,
      }));
    const custHits: Item[] = state.customers
      .filter((c) => `${c.name} ${c.accountNo} ${c.contacts?.map((x) => x.name).join(' ') ?? ''}`.toLowerCase().includes(s))
      .slice(0, 5)
      .map((c) => ({ kind: 'customer', id: c.id, to: `/customers/${c.id}`, primary: c.accountNo, secondary: `${c.name}${c.city ? `, ${c.city}` : ''}` }));
    const contractHits: Item[] = state.rentals
      .filter((r) => `${r.rentalNo} ${r.poNumber ?? ''}`.toLowerCase().includes(s))
      .slice(0, 4)
      .map((r) => ({
        kind: 'contract',
        id: r.id,
        to: `/rentals?view=all&contract=${r.id}`,
        primary: r.rentalNo,
        secondary: `${customer.get(r.customerId)?.name ?? ''}, ${asset.get(r.assetId)?.assetNo ?? ''}`,
      }));
    const trHits: Item[] = state.transfers
      .filter((t) => t.ref.toLowerCase().includes(s))
      .slice(0, 4)
      .map((t) => ({ kind: 'contract', id: t.id, to: `/transfers?view=all&transfer=${t.id}`, primary: t.ref, secondary: `Transfer of ${asset.get(t.assetId)?.assetNo ?? ''}` }));
    return [...custHits, ...assetHits, ...contractHits, ...trHits, ...exHits, ...pageHits];
  }, [q, state.assets, state.exceptions, state.customers, state.rentals, state.transfers, customer, branch, asset]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (it: Item) => {
    onClose();
    nav(it.to);
  };

  let lastKind = '';
  const groupLabel = { page: 'Go to', asset: 'Assets', exception: 'Exceptions', customer: 'Customers', contract: 'Contracts' };

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-input">
          <Search size={16} />
          <input
            autoFocus
            value={q}
            placeholder="Search assets, serials, customers, contracts, exceptions"
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, items.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && items[active]) {
                go(items[active]);
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={listRef} role="listbox">
          {items.length === 0 && <div className="palette-empty">No matches for “{q}”. Try an asset number, serial or customer.</div>}
          {items.map((it, i) => {
            const header = it.kind !== lastKind ? groupLabel[it.kind] : null;
            lastKind = it.kind;
            return (
              <div key={it.id}>
                {header && <div className="palette-group">{header}</div>}
                <button
                  className="palette-item"
                  data-active={i === active}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(it)}
                >
                  {it.kind === 'page' && (
                    <>
                      <it.icon size={15} strokeWidth={1.75} className="muted" />
                      <span>{it.label}</span>
                    </>
                  )}
                  {it.kind === 'asset' && (
                    <>
                      <span className="mono strong palette-code">{it.primary}</span>
                      <span className="palette-sec">{it.secondary}</span>
                      <span className="mono muted">{it.meta}</span>
                      <ReadinessPill value={it.readiness} short />
                    </>
                  )}
                  {(it.kind === 'exception' || it.kind === 'customer' || it.kind === 'contract') && (
                    <>
                      <span className="mono strong palette-code">{it.primary}</span>
                      <span className="palette-sec">{it.secondary}</span>
                    </>
                  )}
                  {i === active && <CornerDownLeft size={13} className="palette-enter" />}
                </button>
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>↵</kbd> to open
          </span>
        </div>
      </div>
    </div>
  );
}
