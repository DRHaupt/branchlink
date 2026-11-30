import type { Asset, Category, Contact, Customer, Incident, Interaction, Opportunity, Rental, User } from './types';

// Phase 2 seed: customer accounts, rental contracts, incidents, interactions and pipeline,
// all derived from the Phase 1 fleet so the records line up.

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

/** Daily rate (CAD) by category and type index. */
const rates: Record<string, number[]> = {
  'c-exc': [195, 420, 610, 890],
  'c-ldr': [260, 295, 520, 335],
  'c-tel': [380, 460, 545],
  'c-aer': [120, 165, 310, 425, 640],
  'c-cmp': [85, 285, 310],
  'c-pwr': [115, 225, 75, 95, 185],
};

const accountMeta: { industry: string; city: string; branch: string; credit: Customer['creditStatus']; limit: number; since: number }[] = [
  { industry: 'Civil construction', city: 'Calgary', branch: 'b-cgy', credit: 'good', limit: 250_000, since: 2011 },
  { industry: 'Pipeline', city: 'Nisku', branch: 'b-nsk', credit: 'good', limit: 400_000, since: 2014 },
  { industry: 'Residential builder', city: 'Airdrie', branch: 'b-cgn', credit: 'review', limit: 80_000, since: 2019 },
  { industry: 'Electrical contractor', city: 'Edmonton', branch: 'b-edm', credit: 'good', limit: 120_000, since: 2016 },
  { industry: 'Land development', city: 'Calgary', branch: 'b-cgy', credit: 'good', limit: 300_000, since: 2009 },
  { industry: 'Industrial services', city: 'Fort McMurray', branch: 'b-fmm', credit: 'good', limit: 350_000, since: 2013 },
  { industry: 'Paving', city: 'Okotoks', branch: 'b-cgy', credit: 'hold', limit: 90_000, since: 2017 },
  { industry: 'Municipal', city: 'Red Deer', branch: 'b-rdr', credit: 'good', limit: 200_000, since: 2008 },
  { industry: 'Mechanical contractor', city: 'Edmonton', branch: 'b-edm', credit: 'good', limit: 110_000, since: 2018 },
  { industry: 'Landscaping', city: 'Grande Prairie', branch: 'b-gpr', credit: 'review', limit: 45_000, since: 2021 },
  { industry: 'Oil and gas services', city: 'Lloydminster', branch: 'b-edm', credit: 'good', limit: 280_000, since: 2012 },
  { industry: 'Commercial construction', city: 'Calgary', branch: 'b-cgn', credit: 'good', limit: 220_000, since: 2015 },
  { industry: 'Excavation', city: 'Lethbridge', branch: 'b-lth', credit: 'good', limit: 150_000, since: 2010 },
  { industry: 'Structural steel', city: 'Edmonton', branch: 'b-nsk', credit: 'good', limit: 175_000, since: 2016 },
  { industry: 'Agriculture', city: 'Grande Prairie', branch: 'b-gpr', credit: 'good', limit: 60_000, since: 2020 },
];

const firstNames = ['Jordan', 'Megan', 'Tyler', 'Priya', 'Colin', 'Erin', 'Marco', 'Holly', 'Derek', 'Anika', 'Shane', 'Laura', 'Victor', 'Tess', 'Ravi', 'Chelsea', 'Grant', 'Lena'];
const lastNames = ['McAllister', 'Dubois', 'Sandhu', 'Kowalski', 'Ferreira', 'Olsen', 'Grant', 'Yamamoto', 'Pelletier', 'Brooks', 'Nguyen', 'Hart', 'Rasmussen', 'Bauer', 'Okafor', 'Lindqvist'];
const titles = ['Site superintendent', 'Project manager', 'Equipment coordinator', 'Accounts payable', 'Operations manager', 'Purchasing lead', 'Foreman'];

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

const techs = ['M. Leduc', 'K. Osei', 'R. Delaney', 'S. Brar', 'J. Fontaine', 'T. Akande'];

function domainFor(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/–.*$/, '')
      .replace(/\b(ltd|inc|co|services|contractors)\b\.?/g, '')
      .replace(/[^a-z]/g, '')
      .slice(0, 18) + '.ca'
  );
}

export function rateFor(asset: Asset, categories: Category[]) {
  const cat = categories.find((c) => c.id === asset.categoryId);
  const idx = cat ? cat.types.indexOf(asset.type) : 0;
  return rates[asset.categoryId]?.[Math.max(idx, 0)] ?? 150;
}

export function buildCrm(
  base: { customers: Customer[]; assets: Asset[]; users: User[]; categories: Category[] },
  t0: number,
) {
  const rand = mulberry32(77031);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));
  const branchUsers = base.users.filter((u) => u.role === 'Branch' || u.role === 'Operations');

  // ---- Customers ----
  const customers: Customer[] = base.customers.map((c, i) => {
    const m = accountMeta[i % accountMeta.length];
    const domain = domainFor(c.name);
    const primaryFirst = c.contact.split(' ')[0].toLowerCase();
    const contacts: Contact[] = [
      { id: `ct-${i}-0`, name: c.contact, title: 'Project manager', phone: c.phone, email: `${primaryFirst}@${domain}`, primary: true },
    ];
    for (let k = 1; k < between(2, 4); k++) {
      const fn = pick(firstNames);
      const ln = pick(lastNames);
      contacts.push({
        id: `ct-${i}-${k}`,
        name: `${fn} ${ln}`,
        title: pick(titles),
        phone: `${c.phone.slice(0, 3)}-555-${String(between(1000, 9999))}`,
        email: `${fn[0].toLowerCase()}${ln.toLowerCase()}@${domain}`,
        primary: false,
      });
    }
    const balance = Math.round((m.limit * (m.credit === 'hold' ? 1.04 : m.credit === 'review' ? 0.86 : between(15, 60) / 100)) / 10) * 10;
    return {
      ...c,
      industry: m.industry,
      city: m.city,
      homeBranchId: m.branch,
      accountManagerId: branchUsers[i % branchUsers.length].id,
      creditStatus: m.credit,
      creditLimit: m.limit,
      balance,
      since: iso(new Date(m.since, between(0, 11), between(1, 27)).getTime()),
      contacts,
    };
  });

  // Extra near-term bookings so the next week has realistic dispatch demand.
  for (const a of base.assets) {
    if (a.rentalStatus !== 'available' || a.reservations.length || (a.readiness !== 'ready' && a.readiness !== 'advisory')) continue;
    if (rand() > 0.5) continue;
    const start = t0 + between(0, 6) * DAY + between(0, 2) * 3600_000;
    a.reservations.push({
      id: `res-x-${a.id}`,
      customerId: pick(customers).id,
      start: iso(start),
      end: iso(start + between(3, 21) * DAY),
      jobsite: pick(jobsites),
    });
    if (start < t0 + 3 * DAY) a.rentalStatus = 'reserved';
  }

  // ---- Rentals ----
  const rentals: Rental[] = [];
  let contract = 238400;
  const nextNo = () => `R-${contract++ + between(0, 9)}`;

  for (const a of base.assets) {
    const rate = rateFor(a, base.categories);
    let historyEnd = t0 - between(4, 20) * DAY;

    if (a.rentalStatus === 'on_rent' && a.customerId && a.expectedReturn) {
      const start = t0 - between(2, 45) * DAY + between(0, 3) * 3600_000;
      rentals.push({
        id: `rt-${a.id}-active`,
        rentalNo: a.rentalNo ?? nextNo(),
        customerId: a.customerId,
        assetId: a.id,
        branchId: a.branchId,
        jobsite: a.location,
        poNumber: rand() < 0.7 ? `PO-${between(40000, 99999)}` : undefined,
        createdAt: iso(start - between(1, 10) * DAY),
        start: iso(start),
        end: a.expectedReturn,
        status: 'active',
        dailyRate: rate,
      });
      historyEnd = start - between(2, 14) * DAY;
    }

    for (const r of a.reservations) {
      rentals.push({
        id: r.id,
        rentalNo: nextNo(),
        customerId: r.customerId,
        assetId: a.id,
        branchId: a.branchId,
        jobsite: r.jobsite,
        poNumber: rand() < 0.5 ? `PO-${between(40000, 99999)}` : undefined,
        createdAt: iso(t0 - between(1, 12) * DAY),
        start: r.start,
        end: r.end,
        status: 'reserved',
        dailyRate: rate,
      });
    }

    // Returned history, walking backwards in time.
    const count = between(1, 4);
    for (let k = 0; k < count; k++) {
      const returned = historyEnd + between(1, 9) * 3600_000;
      const days = between(3, 42);
      const start = returned - days * DAY - between(0, 6) * 3600_000;
      if (start < t0 - 540 * DAY) break;
      const late = rand() < 0.12;
      const end = late ? returned - between(1, 4) * DAY : returned;
      const r = rand();
      const result: 'pass' | 'pass_notes' | 'fail' = r < 0.72 ? 'pass' : r < 0.9 ? 'pass_notes' : 'fail';
      const inspDate = returned + between(2, 30) * 3600_000;
      const wo =
        result === 'pass'
          ? undefined
          : {
              number: `WO-${between(81000, 89999)}`,
              description:
                result === 'fail'
                  ? pick(['Replace damaged hydraulic hose', 'Repair platform rail – customer damage', 'Replace cracked track pad', 'Electrical fault, starter relay'])
                  : pick(['Clean and grease', 'Replace missing decals', 'Top up hydraulic fluid', 'Tire pressure, minor touch-up']),
              closedAt: iso(inspDate + (result === 'fail' ? between(2, 9) : between(0, 1)) * DAY + 5 * 3600_000),
            };
      rentals.push({
        id: `rt-${a.id}-h${k}`,
        rentalNo: nextNo(),
        customerId: pick(customers).id,
        assetId: a.id,
        branchId: a.homeBranchId,
        jobsite: pick(jobsites),
        poNumber: rand() < 0.6 ? `PO-${between(40000, 99999)}` : undefined,
        createdAt: iso(start - between(1, 14) * DAY),
        start: iso(start),
        end: iso(end),
        returnedAt: iso(returned),
        status: 'returned',
        dailyRate: rate,
        inspection: {
          date: iso(inspDate),
          result,
          by: pick(techs),
          notes: result === 'pass' ? undefined : wo?.description,
        },
        workOrder: wo,
        releasedAt: wo ? wo.closedAt : iso(inspDate + 2 * 3600_000),
      });
      historyEnd = start - between(3, 40) * DAY;
    }
  }

  // ---- Incidents ----
  const incidents: Incident[] = [];
  const returned = rentals.filter((r) => r.status === 'returned');
  const active = rentals.filter((r) => r.status === 'active');
  const incidentPlan: [Rental | undefined, Incident['type'], string, boolean][] = [
    [active[1], 'breakdown', 'Unit will not start after cold soak overnight; operator on standby', true],
    [active[4], 'delivery', 'Delivery arrived 3 hours after the booked window; crew idle', true],
    [active[9], 'breakdown', 'Hydraulic leak at boom cylinder reported by site foreman', true],
    [returned.find((r) => r.inspection?.result === 'fail'), 'damage', 'Damage found at post-rental inspection; photos sent to customer', true],
    [returned.find((r) => r.end !== r.returnedAt), 'late_return', 'Returned after contract end without extension', false],
    [active[13], 'billing', 'Customer disputes fuel charge on last invoice', true],
    [returned[7], 'breakdown', 'Battery failure on site; replacement unit swapped same day', false],
    [returned[21], 'damage', 'Cracked windshield on return', false],
    [returned[33], 'delivery', 'Wrong attachment delivered; corrected next morning', false],
    [returned[48], 'billing', 'Duplicate invoice issued; credit note applied', false],
    [active[17], 'late_return', 'Contract past due date, customer requested extension by phone', true],
    [returned[60], 'breakdown', 'Generator shut down on low coolant; site restarted by tech', false],
  ];
  incidentPlan.forEach(([r, type, summary, open], i) => {
    if (!r) return;
    const opened = r.status === 'returned' ? new Date(r.returnedAt!).getTime() + 6 * 3600_000 : t0 - between(1, 6) * DAY + between(1, 9) * 3600_000;
    incidents.push({
      id: `in-${i + 1}`,
      ref: `INC-${4180 + i}`,
      customerId: r.customerId,
      assetId: r.assetId,
      rentalId: r.id,
      type,
      summary,
      openedAt: iso(opened),
      closedAt: open ? undefined : iso(opened + between(1, 5) * DAY),
      status: open ? 'open' : 'closed',
      ownerId: open && i % 4 === 0 ? null : pick(base.users).id,
      resolution: open ? undefined : 'Resolved with customer; noted on account.',
    });
  });

  // ---- Interactions ----
  const interactions: Interaction[] = [];
  const summaries: Record<Interaction['channel'], string[]> = {
    call: [
      'Asked about availability of 60 ft booms for January',
      'Requested extension on current excavator contract by one week',
      'Called to confirm Thursday delivery window',
      'Wants a quote for heaters for winter concrete pour',
      'Followed up on the open billing question',
    ],
    email: [
      'Sent updated rate sheet for 2027 season',
      'Shared post-rental inspection photos',
      'Confirmed PO for upcoming telehandler rental',
      'Sent certificate of insurance renewal',
    ],
    visit: ['Site visit at the jobsite; walked through equipment plan for phase 2', 'Branch counter pickup; reviewed upcoming needs', 'Quarterly account review at customer office'],
    teams: ['Coordinated transfer of a unit from another branch', 'Quick check-in on the site schedule'],
  };
  customers.forEach((c, ci) => {
    const n = between(3, 7);
    for (let k = 0; k < n; k++) {
      const channel = pick(['call', 'call', 'call', 'email', 'email', 'visit', 'teams'] as const);
      const contact = pick(c.contacts!);
      interactions.push({
        id: `ix-${ci}-${k}`,
        customerId: c.id,
        contactId: contact.id,
        branchId: rand() < 0.75 ? c.homeBranchId! : pick(['b-cgy', 'b-edm', 'b-rdr', 'b-nsk']),
        userId: rand() < 0.6 ? c.accountManagerId! : pick(base.users).id,
        at: iso(t0 - between(0, 75) * DAY + between(8, 17) * 3600_000 - 8 * 3600_000),
        channel,
        summary: pick(summaries[channel]),
      });
    }
  });
  interactions.sort((x, y) => y.at.localeCompare(x.at));

  // ---- Opportunities ----
  const opportunities: Opportunity[] = [];
  const oppTitles: [string, string, number][] = [
    ['Winter heat package', 'c-pwr', 6],
    ['Phase 2 earthworks fleet', 'c-exc', 4],
    ['Boom lifts for steel erection', 'c-aer', 3],
    ['Telehandlers for framing season', 'c-tel', 2],
    ['Compaction for paving season', 'c-cmp', 5],
    ['Skid steers for snow clearing', 'c-ldr', 4],
    ['Light towers for night shift', 'c-pwr', 8],
    ['Scissor lifts for interior fit-out', 'c-aer', 10],
    ['Turnaround support package', 'c-pwr', 12],
    ['Excavator for water main replacement', 'c-exc', 1],
  ];
  const stages: Opportunity['stage'][] = ['lead', 'lead', 'quoted', 'quoted', 'quoted', 'negotiating', 'negotiating', 'won', 'lost'];
  for (let i = 0; i < 24; i++) {
    const c = customers[i % customers.length];
    const [title, cat, units] = oppTitles[(i * 3) % oppTitles.length];
    const u = Math.max(1, units + between(-1, 2));
    const days = between(14, 120);
    const avgRate = rates[cat].reduce((s, x) => s + x, 0) / rates[cat].length;
    const created = t0 - between(5, 70) * DAY;
    const stage = stages[(i * 5) % stages.length];
    opportunities.push({
      id: `op-${i + 1}`,
      customerId: c.id,
      title,
      categoryId: cat,
      units: u,
      value: Math.round((u * days * avgRate * 0.8) / 100) * 100,
      stage,
      expectedClose: iso(t0 + (stage === 'won' || stage === 'lost' ? -between(2, 20) : between(5, 75)) * DAY),
      ownerId: c.accountManagerId!,
      branchId: c.homeBranchId!,
      createdAt: iso(created),
      updatedAt: iso(created + between(1, 4) * DAY),
    });
  }

  return { customers, rentals, incidents, interactions, opportunities };
}
