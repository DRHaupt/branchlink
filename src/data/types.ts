export type Readiness = 'ready' | 'advisory' | 'review' | 'oos';

export type RentalStatus = 'available' | 'reserved' | 'on_rent' | 'in_transit' | 'in_shop';

export type ExceptionType =
  | 'location_conflict'
  | 'status_conflict'
  | 'hour_meter'
  | 'inspection_overdue'
  | 'missing_return';

export type ExceptionStatus = 'open' | 'investigating' | 'resolved';

export type Priority = 'high' | 'medium' | 'low';

export type Role = 'Operations' | 'Branch' | 'Maintenance' | 'Dispatch' | 'Administrator';

export interface Branch {
  id: string;
  code: string;
  name: string;
  region: 'North' | 'Central' | 'South';
  phone: string;
}

export interface User {
  id: string;
  name: string;
  initials: string;
  role: Role;
  branchId: string;
}

export type CreditStatus = 'good' | 'review' | 'hold';

export interface Contact {
  id: string;
  name: string;
  title: string;
  phone: string;
  email: string;
  primary: boolean;
}

export interface Customer {
  id: string;
  accountNo: string;
  name: string;
  /** Primary contact name, kept for quick display. */
  contact: string;
  phone: string;
  industry?: string;
  city?: string;
  homeBranchId?: string;
  accountManagerId?: string;
  creditStatus?: CreditStatus;
  creditLimit?: number;
  balance?: number;
  since?: string;
  contacts?: Contact[];
}

export type RentalStatus2 = 'reserved' | 'active' | 'returned' | 'cancelled';

export interface Rental {
  id: string;
  rentalNo: string;
  customerId: string;
  assetId: string;
  branchId: string;
  jobsite: string;
  poNumber?: string;
  createdAt: string;
  start: string;
  end: string; // expected return
  returnedAt?: string;
  status: RentalStatus2;
  dailyRate: number;
  /** Post-rental inspection, once the unit is back. */
  inspection?: { date: string; result: 'pass' | 'pass_notes' | 'fail'; by: string; notes?: string };
  /** Work order raised from the post-rental inspection, if any. */
  workOrder?: { number: string; description: string; closedAt?: string };
  releasedAt?: string; // back to rental-ready
}

export type IncidentType = 'breakdown' | 'damage' | 'late_return' | 'delivery' | 'billing';

export interface Incident {
  id: string;
  ref: string;
  customerId: string;
  assetId?: string;
  rentalId?: string;
  type: IncidentType;
  summary: string;
  openedAt: string;
  closedAt?: string;
  status: 'open' | 'closed';
  ownerId: string | null;
  resolution?: string;
}

export type Channel = 'call' | 'email' | 'visit' | 'teams';

export interface Interaction {
  id: string;
  customerId: string;
  contactId?: string;
  branchId: string;
  userId: string;
  at: string;
  channel: Channel;
  summary: string;
}

export type OppStage = 'lead' | 'quoted' | 'negotiating' | 'won' | 'lost';

export interface Opportunity {
  id: string;
  customerId: string;
  title: string;
  categoryId?: string;
  units: number;
  value: number;
  stage: OppStage;
  expectedClose: string;
  ownerId: string;
  branchId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  types: string[];
}

export interface Inspection {
  id: string;
  date: string;
  kind: 'Pre-rental' | 'Post-rental' | 'Annual' | 'CVIP';
  result: 'pass' | 'pass_notes' | 'fail';
  by: string;
  notes?: string;
}

export interface ServiceRecord {
  id: string;
  date: string;
  workOrder: string;
  description: string;
  hours: number;
  by: string;
}

export interface Reservation {
  id: string;
  customerId: string;
  start: string;
  end: string;
  jobsite: string;
}

export interface ActivityEntry {
  id: string;
  at: string;
  userId: string;
  action: string;
  detail?: string;
}

export interface Asset {
  id: string;
  assetNo: string;
  serial: string;
  make: string;
  model: string;
  year: number;
  categoryId: string;
  type: string;
  homeBranchId: string;
  branchId: string; // branch currently responsible
  location: string; // yard / jobsite description
  bay?: string; // yard bay or shop stall when on a branch lot
  rentalStatus: RentalStatus;
  readiness: Readiness;
  readinessNote?: string;
  hours: number;
  nextServiceHours: number;
  lastInspection: string;
  inspectionDue: string;
  customerId?: string;
  rentalNo?: string;
  expectedReturn?: string;
  transferEligible: boolean;
  dataUpdatedAt: string;
  reservations: Reservation[];
  inspections: Inspection[];
  services: ServiceRecord[];
  activity: ActivityEntry[];
}

export interface ExceptionSource {
  system: string;
  value: string;
  observedAt: string;
}

export interface ExceptionEvent {
  id: string;
  at: string;
  userId: string | null;
  kind: 'created' | 'assigned' | 'status' | 'comment';
  text: string;
}

export interface OpsException {
  id: string;
  ref: string;
  type: ExceptionType;
  assetId: string;
  branchId: string;
  priority: Priority;
  status: ExceptionStatus;
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
  sources: ExceptionSource[];
  resolution?: string;
  events: ExceptionEvent[];
}

export type TruckKind = 'Lowbed' | 'Flatdeck' | 'Tilt deck' | 'Service truck';

export interface Truck {
  id: string;
  unit: string; // e.g. T-14
  kind: TruckKind;
  branchId: string;
  driver: string;
  /** Delivery or pickup jobs it can run in a day. */
  slots: number;
}

export type DeliveryKind = 'delivery' | 'pickup';
export type DeliveryStatus = 'scheduled' | 'en_route' | 'completed' | 'failed';

export interface Delivery {
  id: string;
  ref: string;
  kind: DeliveryKind;
  rentalId: string;
  assetId: string;
  customerId: string;
  branchId: string;
  jobsite: string;
  date: string; // YYYY-MM-DD
  startHour: number;
  endHour: number;
  truckId: string;
  status: DeliveryStatus;
  note?: string;
  scheduledBy: string;
  scheduledAt: string;
}

export type TransferStatus = 'requested' | 'approved' | 'rejected' | 'in_transit' | 'received' | 'cancelled';

export interface TransferEvent {
  id: string;
  at: string;
  userId: string | null;
  text: string;
}

export interface Transfer {
  id: string;
  ref: string;
  assetId: string;
  fromBranchId: string;
  toBranchId: string;
  rentalId?: string;
  reason: string;
  neededBy: string;
  requestedBy: string;
  requestedAt: string;
  status: TransferStatus;
  approvedBy?: string;
  driver?: string;
  departedAt?: string;
  eta?: string;
  receivedAt?: string;
  events: TransferEvent[];
}

/** What can be flagged as important: an account, one of its requests, or a piece of equipment. */
export type FlagTarget = 'customer' | 'rental' | 'transfer' | 'delivery' | 'opportunity' | 'asset';

export interface FlagEvent {
  id: string;
  at: string;
  userId: string;
  kind: 'flagged' | 'updated' | 'cleared';
  reason: string;
}

/** One record per flagged item. The current reason is the latest event; events keep the full history. */
export interface Flag {
  id: string;
  targetType: FlagTarget;
  targetId: string;
  active: boolean;
  reason: string;
  /** Optional date the flag should be looked at again. */
  reviewBy?: string;
  updatedAt: string;
  updatedBy: string;
  events: FlagEvent[];
}

/** What an SLA measures. */
export type SlaKind = 'exception' | 'incident' | 'transfer' | 'turnaround';

/**
 * A service-level target. `key` narrows it within its kind: the priority for
 * exceptions, the incident type for incidents, 'all' for the others.
 */
export interface SlaPolicy {
  id: string;
  kind: SlaKind;
  key: string;
  label: string;
  targetHours: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AlertAck {
  by: string;
  at: string;
}

export interface DataState {
  version: number;
  currentUserId: string;
  branches: Branch[];
  users: User[];
  customers: Customer[];
  categories: Category[];
  assets: Asset[];
  exceptions: OpsException[];
  rentals: Rental[];
  incidents: Incident[];
  interactions: Interaction[];
  opportunities: Opportunity[];
  trucks: Truck[];
  deliveries: Delivery[];
  transfers: Transfer[];
  flags: Flag[];
  slaPolicies: SlaPolicy[];
  alertAcks: Record<string, AlertAck>;
}
