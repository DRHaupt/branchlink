import { buildCrm } from './seedCrm';
import { buildDispatch } from './seedDispatch';
import type {
  Flag,
  ActivityEntry,
  Asset,
  Branch,
  Category,
  Customer,
  DataState,
  Inspection,
  OpsException,
  Readiness,
  RentalStatus,
  Reservation,
  ServiceRecord,
  User,
} from './types';

export const DATA_VERSION = 13;

// Deterministic PRNG so every install starts from the same fleet.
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

const DAY = 86_400_000;

export const branches: Branch[] = [
  { id: 'b-cgy', code: 'CGY', name: 'Calgary', region: 'South', phone: '403-555-0140' },
  { id: 'b-cgn', code: 'CGN', name: 'Calgary North', region: 'South', phone: '403-555-0177' },
  { id: 'b-edm', code: 'EDM', name: 'Edmonton', region: 'North', phone: '780-555-0112' },
  { id: 'b-nsk', code: 'NSK', name: 'Nisku', region: 'North', phone: '780-555-0165' },
  { id: 'b-rdr', code: 'RDR', name: 'Red Deer', region: 'Central', phone: '403-555-0191' },
  { id: 'b-lth', code: 'LTH', name: 'Lethbridge', region: 'South', phone: '403-555-0123' },
  { id: 'b-gpr', code: 'GPR', name: 'Grande Prairie', region: 'North', phone: '780-555-0158' },
  { id: 'b-fmm', code: 'FMM', name: 'Fort McMurray', region: 'North', phone: '780-555-0186' },
];

export const users: User[] = [
  { id: 'u-1', name: 'Dana Whitfield', initials: 'DW', role: 'Operations', branchId: 'b-cgy' },
  { id: 'u-2', name: 'Marcus Leduc', initials: 'ML', role: 'Maintenance', branchId: 'b-edm' },
  { id: 'u-3', name: 'Priya Nair', initials: 'PN', role: 'Dispatch', branchId: 'b-cgy' },
  { id: 'u-4', name: 'Tom Brekke', initials: 'TB', role: 'Branch', branchId: 'b-rdr' },
  { id: 'u-5', name: 'Alicia Romero', initials: 'AR', role: 'Branch', branchId: 'b-edm' },
  { id: 'u-6', name: 'Kevin Osei', initials: 'KO', role: 'Maintenance', branchId: 'b-cgy' },
  { id: 'u-7', name: 'Jenna Clarke', initials: 'JC', role: 'Dispatch', branchId: 'b-edm' },
  { id: 'u-8', name: 'Sam Kowalczyk', initials: 'SK', role: 'Administrator', branchId: 'b-cgy' },
  { id: 'u-9', name: 'Rob Delaney', initials: 'RD', role: 'Maintenance', branchId: 'b-gpr' },
  { id: 'u-10', name: 'Hannah Pruitt', initials: 'HP', role: 'Branch', branchId: 'b-lth' },
];

export const categories: Category[] = [
  { id: 'c-exc', name: 'Excavators', types: ['Mini Excavator 3–5t', 'Excavator 13–15t', 'Excavator 20–25t', 'Excavator 30t+'] },
  { id: 'c-ldr', name: 'Loaders', types: ['Skid Steer', 'Compact Track Loader', 'Wheel Loader', 'Backhoe Loader'] },
  { id: 'c-tel', name: 'Telehandlers', types: ['Telehandler 6,000 lb', 'Telehandler 10,000 lb', 'Telehandler 12,000 lb'] },
  { id: 'c-aer', name: 'Aerial Work Platforms', types: ['Scissor Lift 19 ft', 'Scissor Lift 32 ft', 'Boom Lift 45 ft', 'Boom Lift 60 ft', 'Boom Lift 80 ft'] },
  { id: 'c-cmp', name: 'Compaction', types: ['Plate Compactor', 'Smooth Drum Roller', 'Padfoot Roller'] },
  { id: 'c-pwr', name: 'Power & Heat', types: ['Generator 25 kVA', 'Generator 70 kVA', 'Light Tower', 'Ground Heater', 'Indirect Fired Heater'] },
];

const makes: Record<string, [string, string][]> = {
  'c-exc': [['Caterpillar', '305 CR'], ['Kubota', 'KX040-4'], ['John Deere', '135G'], ['Caterpillar', '320'], ['Komatsu', 'PC360LC']],
  'c-ldr': [['Bobcat', 'S650'], ['Caterpillar', '259D3'], ['John Deere', '544P'], ['Case', '580SN']],
  'c-tel': [['JLG', '642'], ['Genie', 'GTH-1056'], ['SkyTrak', '10054']],
  'c-aer': [['Genie', 'GS-1930'], ['Skyjack', 'SJ4632'], ['JLG', '450AJ'], ['Genie', 'S-60'], ['JLG', '800S']],
  'c-cmp': [['Wacker Neuson', 'WP1550'], ['BOMAG', 'BW 177'], ['Caterpillar', 'CP56B']],
  'c-pwr': [['Doosan', 'G25'], ['Atlas Copco', 'QAS 70'], ['Generac', 'MLT6'], ['Wacker Neuson', 'E3000'], ['Frost Fighter', 'IDF500']],
};

const customerSeeds: [string, string][] = [
  ['Bowridge Civil Ltd.', 'Greg Haynes'],
  ['Northline Pipeline Services', 'Ava Thompson'],
  ['Prairie Ridge Homes', 'Luis Moreno'],
  ['Summit Electrical Contractors', 'Karen Bell'],
  ['Westvale Developments', 'Ian Fraser'],
  ['Athabasca Industrial', 'Mei Chen'],
  ['Foothills Paving Co.', 'Dale Burke'],
  ['City of Red Deer – Public Works', 'Rachel Ng'],
  ['Kestrel Mechanical', 'Owen Price'],
  ['Granite Peak Landscaping', 'Sofia Rossi'],
  ['Longview Energy Services', 'Brent Walsh'],
  ['Aurora Commercial Builders', 'Nadia Hussain'],
  ['Bighorn Excavating', 'Cody Martel'],
  ['Silverline Steel Erectors', 'Jasmine Patel'],
  ['Peace Country Ag Supply', 'Wade Lindgren'],
];

const jobsites = [
  'Seton Phase 4, SE Calgary',
  'Hwy 2 / 32 Ave Interchange',
  'Windermere Lot 17, Edmonton',
  'Nisku Industrial Park, Bay 6',
  'Gasoline Alley Expansion, Red Deer',
  'Sherwood Park Water Main',
  'Suncor Base Plant – Gate 3',
  'Clareview LRT Station Upgrade',
  'Westgate Mall Renovation',
  'Coaldale Grain Terminal',
  'GP Regional Hospital – East Wing',
  'Airdrie Logistics Centre',
  'Stoney Trail NW Widening',
  'Leduc Business Park Lot 9',
];

const techNames = ['M. Leduc', 'K. Osei', 'R. Delaney', 'S. Brar', 'J. Fontaine', 'T. Akande'];

const serviceDescriptions = [
  '250 hr service – engine oil, filters',
  '500 hr service – hydraulic filters, fuel filters',
  'Replace hydraulic hose, boom cylinder',
  'Track tension adjust, idler inspection',
  'Battery replacement',
  'Tire replacement – LF',
  'Platform control box repair',
  'Coolant system flush',
  'Replace bucket teeth and cutting edge',
  'Diagnose and repair DEF fault code',
];

function iso(t: number) {
  return new Date(t).toISOString();
}

export function buildSeed(now = Date.now()): DataState {
  const rand = mulberry32(20241130);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));
  const today = new Date(now);
  today.setHours(8, 0, 0, 0);
  const t0 = today.getTime();

  const customers: Customer[] = customerSeeds.map(([name, contact], i) => ({
    id: `cu-${i + 1}`,
    accountNo: `C${(10420 + i * 37).toString()}`,
    name,
    contact,
    phone: `${i % 2 ? '780' : '403'}-555-${(2100 + i * 13).toString().slice(-4)}`,
  }));

  const branchWeights = ['b-cgy', 'b-cgy', 'b-cgy', 'b-cgn', 'b-cgn', 'b-edm', 'b-edm', 'b-edm', 'b-nsk', 'b-nsk', 'b-rdr', 'b-rdr', 'b-lth', 'b-gpr', 'b-fmm'];
  const assets: Asset[] = [];
  const total = 148;

  for (let i = 0; i < total; i++) {
    const cat = categories[i % categories.length];
    const typeIdx = between(0, cat.types.length - 1);
    const type = cat.types[typeIdx];
    const [make, model] = makes[cat.id][Math.min(typeIdx, makes[cat.id].length - 1)];
    const homeBranchId = pick(branchWeights);
    const year = between(2017, 2025);
    const hours = between(180, 6200);
    const sinceService = between(10, 245);
    const nextServiceHours = hours - sinceService + 250;

    // Rental status distribution
    const r = rand();
    const rentalStatus0: RentalStatus =
      r < 0.42 ? 'on_rent' : r < 0.72 ? 'available' : r < 0.82 ? 'reserved' : r < 0.9 ? 'in_shop' : 'in_transit';

    let rentalStatus = rentalStatus0;
    // Readiness distribution, constrained by rental status
    let readiness: Readiness;
    const rr = rand();
    if (rentalStatus === 'in_shop') readiness = rr < 0.6 ? 'oos' : 'review';
    else if (rentalStatus === 'on_rent') readiness = rr < 0.88 ? 'ready' : 'advisory';
    else readiness = rr < 0.66 ? 'ready' : rr < 0.84 ? 'advisory' : rr < 0.94 ? 'review' : 'oos';
    if (rentalStatus === 'reserved' && readiness === 'oos') readiness = 'review';
    if (rentalStatus === 'available' && readiness === 'oos') rentalStatus = 'in_shop';

    const lastInspectionDaysAgo = between(4, 330);
    const lastInspection = t0 - lastInspectionDaysAgo * DAY;
    let inspectionDue = lastInspection + 365 * DAY;
    if (readiness === 'advisory') inspectionDue = t0 + between(2, 13) * DAY;

    let readinessNote: string | undefined;
    if (readiness === 'advisory')
      readinessNote = rand() < 0.5 ? 'Annual inspection due within 14 days' : `Service due in ${nextServiceHours - hours} hrs`;
    if (readiness === 'review')
      readinessNote = pick([
        'Hydraulic seep reported on return – tech to confirm',
        'Customer reported intermittent start',
        'Post-rental inspection noted cracked step',
        'Fault code logged by telematics',
      ]);
    if (readiness === 'oos')
      readinessNote = pick([
        'Awaiting parts – boom cylinder seal kit (ETA 4 days)',
        'Failed annual inspection – brake system',
        'Engine overheating – diagnosis in progress',
        'Damaged on rent – insurance claim open',
      ]);

    let branchId = rentalStatus === 'in_transit' ? pick(branchWeights) : homeBranchId;
    // A unit in transit is always heading to a different branch.
    if (rentalStatus === 'in_transit' && branchId === homeBranchId) branchId = branches[(branches.findIndex((b) => b.id === homeBranchId) + 1) % branches.length].id;
    const homeBranch = branches.find((b) => b.id === homeBranchId)!;
    const curBranch = branches.find((b) => b.id === branchId)!;

    let customerId: string | undefined;
    let rentalNo: string | undefined;
    let expectedReturn: string | undefined;
    let location = `${curBranch.name} yard`;
    if (rentalStatus === 'in_shop') location = `${curBranch.name} shop`;
    if (rentalStatus === 'on_rent') {
      customerId = pick(customers).id;
      rentalNo = `R-${between(240000, 259999)}`;
      expectedReturn = iso(t0 + (rand() < 0.07 ? between(-4, -1) : between(1, 28)) * DAY + 16 * 3600_000);
      location = pick(jobsites);
    }
    let bay: string | undefined;
    if (rentalStatus === 'in_shop') bay = `SHOP-${(i % 6) + 1}`;
    else if (rentalStatus !== 'on_rent' && rentalStatus !== 'in_transit')
      bay = `Y${(i % 3) + 1}-${'ABCDEF'[(i * 7) % 6]}${String(((i * 13) % 24) + 1).padStart(2, '0')}`;
    if (rentalStatus === 'in_transit') {
      location = `En route to ${curBranch.name} from ${homeBranch.name}`;
    }

    const reservations: Reservation[] = [];
    const resCount = rentalStatus === 'reserved' ? between(1, 2) : rand() < 0.3 ? 1 : 0;
    let cursor = expectedReturn ? new Date(expectedReturn).getTime() + DAY : t0 + between(1, 5) * DAY;
    for (let k = 0; k < resCount; k++) {
      const start = cursor + between(0, 6) * DAY;
      const end = start + between(3, 21) * DAY;
      reservations.push({
        id: `res-${i}-${k}`,
        customerId: pick(customers).id,
        start: iso(start),
        end: iso(end),
        jobsite: pick(jobsites),
      });
      cursor = end + DAY;
    }

    const inspections: Inspection[] = [];
    let it = t0 - between(1, 20) * DAY;
    for (let k = 0; k < between(3, 6); k++) {
      const kind: Inspection['kind'] = k === 0 && lastInspectionDaysAgo < 30 ? 'Annual' : pick(['Pre-rental', 'Post-rental', 'Post-rental', 'Pre-rental']);
      const res = readiness === 'oos' && k === 0 ? 'fail' : rand() < 0.15 ? 'pass_notes' : 'pass';
      inspections.push({
        id: `in-${i}-${k}`,
        date: iso(k === 0 ? Math.min(it, lastInspection + 365 * DAY) : it),
        kind,
        result: res,
        by: pick(techNames),
        notes: res === 'fail' ? readinessNote : res === 'pass_notes' ? pick(['Minor paint damage', 'Decal replacement needed', 'Low tire pressure corrected', 'Grease points serviced']) : undefined,
      });
      it -= between(10, 45) * DAY;
    }

    const services: ServiceRecord[] = [];
    let st = t0 - between(5, 60) * DAY;
    let sh = hours - sinceService;
    for (let k = 0; k < between(2, 5); k++) {
      services.push({
        id: `sv-${i}-${k}`,
        date: iso(st),
        workOrder: `WO-${between(81000, 89999)}`,
        description: pick(serviceDescriptions),
        hours: Math.max(0, sh),
        by: pick(techNames),
      });
      st -= between(30, 120) * DAY;
      sh -= between(120, 400);
    }

    const activity: ActivityEntry[] = [
      {
        id: `ac-${i}-0`,
        at: iso(t0 - between(1, 72) * 3600_000),
        userId: pick(users).id,
        action: 'Readiness confirmed',
        detail: readinessLabelPlain(readiness),
      },
      {
        id: `ac-${i}-1`,
        at: iso(t0 - between(80, 400) * 3600_000),
        userId: pick(users).id,
        action: rentalStatus === 'on_rent' ? 'Checked out on rental' : 'Returned to yard',
        detail: rentalNo,
      },
    ];

    const catCode = cat.id.slice(2).toUpperCase();
    assets.push({
      id: `a-${i + 1}`,
      assetNo: `${catCode}-${(1000 + i * 7 + between(0, 6)).toString()}`,
      serial: `${make.slice(0, 3).toUpperCase()}${between(100000, 999999)}${String.fromCharCode(65 + between(0, 25))}`,
      make,
      model,
      year,
      categoryId: cat.id,
      type,
      homeBranchId,
      branchId,
      location,
      bay,
      rentalStatus,
      readiness,
      readinessNote,
      hours,
      nextServiceHours,
      lastInspection: iso(lastInspection),
      inspectionDue: iso(inspectionDue),
      customerId,
      rentalNo,
      expectedReturn,
      transferEligible: readiness !== 'oos' && rentalStatus === 'available' && rand() < 0.8,
      dataUpdatedAt: iso(Date.now() - (rand() < 0.85 ? between(3, 600) : between(800, 3600)) * 60_000),
      reservations,
      inspections,
      services,
      activity,
    });
  }

  // Exceptions
  const exceptions: OpsException[] = [];
  const systems = { rental: 'Rental system', telematics: 'Telematics', maint: 'Maintenance system', yard: 'Yard count' };
  const make = (
    n: number,
    asset: Asset,
    type: OpsException['type'],
    priority: OpsException['priority'],
    status: OpsException['status'],
    sources: [string, string][],
    ownerId: string | null,
    ageHours: number,
  ): OpsException => {
    const createdAt = t0 - ageHours * 3600_000;
    const events: OpsException['events'] = [
      { id: `ev-${n}-0`, at: iso(createdAt), userId: null, kind: 'created', text: 'Detected during nightly reconciliation' },
    ];
    if (ownerId) {
      events.push({ id: `ev-${n}-1`, at: iso(createdAt + 40 * 60_000), userId: 'u-1', kind: 'assigned', text: `Assigned to ${users.find((u) => u.id === ownerId)!.name}` });
    }
    if (status !== 'open') {
      events.push({ id: `ev-${n}-2`, at: iso(createdAt + 3 * 3600_000), userId: ownerId, kind: 'status', text: 'Status changed to Investigating' });
    }
    if (status === 'resolved') {
      events.push({ id: `ev-${n}-3`, at: iso(createdAt + 6 * 3600_000), userId: ownerId, kind: 'status', text: 'Resolved – physical count confirmed' });
    }
    return {
      id: `ex-${n}`,
      ref: `EX-${(2310 + n).toString()}`,
      type,
      assetId: asset.id,
      branchId: asset.branchId,
      priority,
      status,
      ownerId,
      createdAt: iso(createdAt),
      updatedAt: events[events.length - 1].at,
      sources: sources.map(([system, value], k) => ({ system, value, observedAt: iso(createdAt - (k + 1) * 47 * 60_000) })),
      resolution: status === 'resolved' ? 'Physical count confirmed; rental system corrected.' : undefined,
      events,
    };
  };

  const byStatus = (s: RentalStatus) => assets.filter((a) => a.rentalStatus === s);
  const avail = byStatus('available');
  const onRent = byStatus('on_rent');
  const shop = byStatus('in_shop');
  const transit = byStatus('in_transit');

  const bn = (id: string) => branches.find((b) => b.id === id)!.name;
  let n = 1;
  const plan: OpsException[] = [];
  plan.push(make(n++, avail[0], 'location_conflict', 'high', 'open', [[systems.rental, `${bn(avail[0].branchId)} yard`], [systems.telematics, bn(avail[0].branchId) === 'Calgary North' ? 'Calgary yard' : 'Calgary North yard']], null, 3));
  plan.push(make(n++, onRent[2], 'missing_return', 'high', 'investigating', [[systems.rental, 'Due back 3 days ago'], [systems.telematics, `Last ping: ${onRent[2].location}`]], 'u-5', 26));
  plan.push(make(n++, shop[0], 'status_conflict', 'medium', 'open', [[systems.rental, 'Available'], [systems.maint, 'Open work order – out of service']], 'u-2', 9));
  plan.push(make(n++, avail[3], 'hour_meter', 'low', 'open', [[systems.rental, `${(avail[3].hours - 412).toLocaleString('en-CA')} h`], [systems.telematics, `${avail[3].hours.toLocaleString('en-CA')} h`]], null, 30));
  plan.push(make(n++, transit[0], 'location_conflict', 'medium', 'investigating', [[systems.rental, bn(transit[0].homeBranchId)], [systems.yard, `${bn(transit[0].branchId)} – counted on lot`]], 'u-7', 14));
  plan.push(make(n++, avail[6], 'inspection_overdue', 'high', 'open', [[systems.maint, 'Annual inspection expired'], [systems.rental, 'Marked rental ready']], 'u-6', 5));
  plan.push(make(n++, onRent[7], 'status_conflict', 'low', 'resolved', [[systems.rental, 'On rent'], [systems.yard, 'Counted on lot']], 'u-4', 70));
  plan.push(make(n++, avail[9], 'location_conflict', 'medium', 'open', [[systems.rental, `${bn(avail[9].branchId)} yard`], [systems.yard, 'Not found on lot']], null, 50));
  plan.push(make(n++, shop[1] ?? avail[11], 'status_conflict', 'medium', 'investigating', [[systems.maint, 'Repair complete'], [systems.rental, 'In shop']], 'u-9', 20));
  plan.push(make(n++, onRent[11], 'hour_meter', 'low', 'resolved', [[systems.rental, `${(onRent[11].hours - 96).toLocaleString('en-CA')} h`], [systems.telematics, `${onRent[11].hours.toLocaleString('en-CA')} h`]], 'u-10', 120));
  exceptions.push(...plan);

  const crm = buildCrm({ customers, assets, users, categories }, t0);
  const dispatch = buildDispatch({ branches, assets, rentals: crm.rentals, users }, t0);

  // A few items already flagged as important, with history.
  const flags: Flag[] = [];
  const flagOn = (targetType: Flag['targetType'], targetId: string | undefined, events: [Flag['events'][number]['kind'], string, string, number][], reviewInDays?: number) => {
    if (!targetId) return;
    const evs = events.map(([kind, userId, reason, hoursAgo], i) => ({ id: `fe-seed-${flags.length}-${i}`, at: iso(t0 - hoursAgo * 3600_000), userId, kind, reason }));
    const last = evs[evs.length - 1];
    flags.push({
      id: `fl-seed-${flags.length}`,
      targetType,
      targetId,
      active: last.kind !== 'cleared',
      reason: evs.filter((e) => e.kind !== 'cleared').pop()!.reason,
      reviewBy: reviewInDays !== undefined && last.kind !== 'cleared' ? iso(t0 + reviewInDays * DAY).slice(0, 10) : undefined,
      updatedAt: last.at,
      updatedBy: last.userId,
      events: evs,
    });
  };
  const bigCustomer = [...crm.customers].sort((x, y) => (y.creditLimit ?? 0) - (x.creditLimit ?? 0))[0];
  flagOn('customer', bigCustomer?.id, [
    ['flagged', 'u-1', 'Largest account in the region. Contract renewal under discussion, so every job needs to go smoothly.', 24 * 20],
    ['updated', 'u-4', 'Renewal meeting set for next month. Confirm delivery windows with the site supervisor before booking.', 30],
  ], 25);
  const activeRental = crm.rentals.find((r) => r.status === 'active' && r.customerId !== bigCustomer?.id);
  flagOn('rental', activeRental?.id, [['flagged', 'u-4', 'Unit is on a critical-path job. Customer asked for a swap within 4 hours if it goes down.', 50]]);
  const pendingTransfer = dispatch.transfers.find((t) => t.status === 'requested');
  flagOn('transfer', pendingTransfer?.id, [['flagged', 'u-4', 'Needed for a booking that can\u2019t move. Approve today if possible.', 5]], 1);
  const oldCustomer = crm.customers.find((c) => c.id !== bigCustomer?.id && c.creditStatus === 'good');
  flagOn('customer', oldCustomer?.id, [
    ['flagged', 'u-1', 'Complaint about a late delivery. Manager follow-up on their next order.', 24 * 40],
    ['cleared', 'u-1', 'Spoke with the owner, issue resolved and next order delivered on time.', 24 * 12],
  ]);

  return {
    version: DATA_VERSION,
    currentUserId: 'u-1',
    branches,
    users,
    customers: crm.customers,
    categories,
    assets,
    exceptions,
    rentals: crm.rentals,
    incidents: crm.incidents,
    interactions: crm.interactions,
    opportunities: crm.opportunities,
    trucks: dispatch.trucks,
    deliveries: dispatch.deliveries,
    transfers: dispatch.transfers,
    flags,
    slaPolicies: [],
    alertAcks: {},
  };
}

function readinessLabelPlain(r: Readiness) {
  return { ready: 'Rental Ready', advisory: 'Rental Ready – Advisory', review: 'Maintenance Review Required', oos: 'Out of Service' }[r];
}
