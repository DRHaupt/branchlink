import type { Asset, Branch, Delivery, Rental, Transfer, Truck, User } from './types';
import { haulDays } from '../lib/geo';

const DAY = 86_400_000;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (t: number) => new Date(t).toISOString();
export const dayKey = (t: number | Date) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const drivers = ['B. Halvorsen', 'D. Mercier', 'J. Tran', 'K. Singh', 'L. Fortier', 'M. Okonkwo', 'P. Zielinski', 'R. Castillo', 'S. MacLeod', 'T. Wiebe', 'A. Kaur', 'C. Bergeron', 'G. Lund', 'N. Haddad', 'W. Friesen', 'E. Paquette', 'F. Ahmed', 'H. Nilsson', 'I. Romanov', 'O. Chartrand', 'V. Dhillon', 'Y. Benoit'];

const fleetPlan: Record<string, Truck['kind'][]> = {
  'b-cgy': ['Lowbed', 'Tilt deck', 'Flatdeck'],
  'b-cgn': ['Lowbed', 'Tilt deck'],
  'b-edm': ['Lowbed', 'Tilt deck', 'Flatdeck'],
  'b-nsk': ['Lowbed', 'Tilt deck'],
  'b-rdr': ['Lowbed', 'Tilt deck'],
  'b-lth': ['Lowbed'],
  'b-gpr': ['Lowbed'],
  'b-fmm': ['Tilt deck'],
};

export const windows: [number, number][] = [
  [7, 10],
  [8, 11],
  [10, 13],
  [11, 14],
  [13, 16],
  [14, 17],
];

export function buildDispatch(base: { branches: Branch[]; assets: Asset[]; rentals: Rental[]; users: User[] }, t0: number) {
  const rand = mulberry32(91127);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));
  const dispatchers = base.users.filter((u) => u.role === 'Dispatch');

  // ---- Trucks ----
  const trucks: Truck[] = [];
  let unit = 11;
  let d = 0;
  for (const b of base.branches) {
    for (const kind of fleetPlan[b.id] ?? ['Lowbed']) {
      trucks.push({ id: `tk-${unit}`, unit: `T-${unit}`, kind, branchId: b.id, driver: drivers[d++ % drivers.length], slots: 3 });
      unit++;
    }
  }
  const trucksAt = (branchId: string) => trucks.filter((t) => t.branchId === branchId);

  // ---- Deliveries and pickups, next 7 days plus today's in-progress work ----
  const deliveries: Delivery[] = [];
  const load = new Map<string, number>(); // truckId|day -> jobs
  let ref = 51200;
  const today = dayKey(t0);
  const assetById = new Map(base.assets.map((a) => [a.id, a]));

  const book = (r: Rental, kind: Delivery['kind'], when: number, prob: number) => {
    if (rand() > prob) return;
    const day = dayKey(when);
    const options = trucksAt(r.branchId).filter((t) => (load.get(`${t.id}|${day}`) ?? 0) < t.slots);
    if (options.length === 0) return;
    const truck = pick(options);
    const n = load.get(`${truck.id}|${day}`) ?? 0;
    load.set(`${truck.id}|${day}`, n + 1);
    const [s, e] = windows[Math.min(n * 2 + between(0, 1), windows.length - 1)];
    let status: Delivery['status'] = 'scheduled';
    if (day === today) status = s < 9 ? 'completed' : s < 12 ? 'en_route' : 'scheduled';
    deliveries.push({
      id: `dl-${ref}`,
      ref: `DL-${ref++}`,
      kind,
      rentalId: r.id,
      assetId: r.assetId,
      customerId: r.customerId,
      branchId: r.branchId,
      jobsite: r.jobsite,
      date: day,
      startHour: s,
      endHour: e,
      truckId: truck.id,
      status,
      scheduledBy: dispatchers.length ? pick(dispatchers).id : base.users[0].id,
      scheduledAt: iso(t0 - between(1, 4) * DAY),
    });
  };

  for (const r of base.rentals) {
    const start = new Date(r.start).getTime();
    const end = new Date(r.end).getTime();
    if (r.status === 'reserved' && start >= t0 - DAY && start < t0 + 7 * DAY) book(r, 'delivery', start, start < t0 + 3 * DAY ? 0.95 : 0.7);
    if (r.status === 'active' && end >= t0 && end < t0 + 7 * DAY) book(r, 'pickup', end, end < t0 + 3 * DAY ? 0.9 : 0.6);
    if (r.status === 'active' && dayKey(start) === today) book(r, 'delivery', start, 1);
  }
  // One failed delivery today for realism.
  const failCandidate = deliveries.find((x) => x.date === today && x.status === 'completed');
  if (failCandidate) {
    failCandidate.status = 'failed';
    failCandidate.note = 'Site gate locked on arrival; no contact answering. Rebook required.';
  }

  // ---- Transfers ----
  const transfers: Transfer[] = [];
  let tr = 7301;
  const reasons = [
    'Customer booking at destination, no local unit available',
    'Rebalance fleet ahead of winter season',
    'Replace unit going out of service',
    'Large project needs extra units',
  ];
  const ev = (n: number, at: number, userId: string | null, text: string) => ({ id: `tev-${tr}-${n}`, at: iso(at), userId, text });
  const userOf = (role: string) => base.users.find((u) => u.role === role)?.id ?? base.users[0].id;

  // In-transit assets from Phase 1.
  base.assets
    .filter((a) => a.rentalStatus === 'in_transit')
    .forEach((a, i) => {
      const requested = t0 - between(2, 5) * DAY;
      const departed = t0 - between(4, 30) * 3600_000;
      const travel = Math.max(haulDays(a.homeBranchId, a.branchId), 1);
      const eta = i === 0 ? Date.now() - 5 * 3600_000 : Math.max(departed + travel * DAY, Date.now() + between(3, 30) * 3600_000); // first one is late
      transfers.push({
        id: `tr-${tr}`,
        ref: `TR-${tr}`,
        assetId: a.id,
        fromBranchId: a.homeBranchId,
        toBranchId: a.branchId,
        reason: pick(reasons),
        neededBy: iso(eta + DAY),
        requestedBy: userOf('Branch'),
        requestedAt: iso(requested),
        status: 'in_transit',
        approvedBy: userOf('Operations'),
        driver: pick(drivers),
        departedAt: iso(departed),
        eta: iso(eta),
        events: [
          ev(0, requested, userOf('Branch'), 'Requested'),
          ev(1, requested + 3 * 3600_000, userOf('Operations'), 'Approved'),
          ev(2, departed, userOf('Dispatch'), 'Departed'),
        ],
      });
      tr++;
    });

  // Requests and approvals waiting on available, transfer-eligible units.
  const candidates = base.assets.filter((a) => a.rentalStatus === 'available' && a.transferEligible);
  const destinations = base.branches.map((b) => b.id);
  const mk = (a: Asset, status: Transfer['status'], ageH: number) => {
    let to = pick(destinations);
    if (to === a.branchId) to = destinations[(destinations.indexOf(to) + 1) % destinations.length];
    const requested = t0 - ageH * 3600_000;
    const t: Transfer = {
      id: `tr-${tr}`,
      ref: `TR-${tr}`,
      assetId: a.id,
      fromBranchId: a.branchId,
      toBranchId: to,
      reason: pick(reasons),
      neededBy: iso(t0 + between(1, 6) * DAY),
      requestedBy: userOf('Branch'),
      requestedAt: iso(requested),
      status,
      events: [ev(0, requested, pick(base.users).id, 'Requested')],
    };
    if (status === 'approved' || status === 'received' || status === 'rejected') {
      t.approvedBy = status === 'rejected' ? undefined : userOf('Operations');
      t.events.push(ev(1, requested + 2 * 3600_000, userOf('Operations'), status === 'rejected' ? 'Rejected – unit committed locally next week' : 'Approved'));
    }
    if (status === 'received') {
      t.departedAt = iso(requested + 20 * 3600_000);
      t.receivedAt = iso(requested + 44 * 3600_000);
      t.driver = pick(drivers);
      t.events.push(ev(2, requested + 20 * 3600_000, userOf('Dispatch'), 'Departed'), ev(3, requested + 44 * 3600_000, pick(base.users).id, 'Received'));
    }
    transfers.push(t);
    tr++;
  };
  candidates.slice(0, 4).forEach((a, i) => mk(a, 'requested', 3 + i * 5));
  candidates.slice(4, 7).forEach((a, i) => mk(a, 'approved', 20 + i * 6));
  candidates.slice(7, 8).forEach((a) => mk(a, 'rejected', 60));
  // Historical receipts (unit already at its new home).
  base.assets
    .filter((a) => a.rentalStatus === 'on_rent')
    .slice(0, 5)
    .forEach((a, i) => mk(a, 'received', 120 + i * 40));
  // Received ones should point at the asset's current branch.
  for (const t of transfers) {
    if (t.status === 'received') {
      const a = assetById.get(t.assetId)!;
      t.toBranchId = a.branchId;
      t.fromBranchId = base.branches.find((b) => b.id !== a.branchId && b.region === base.branches.find((x) => x.id === a.branchId)?.region)?.id ?? 'b-cgy';
    }
  }

  return { trucks, deliveries, transfers };
}
