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

export interface Customer {
  id: string;
  accountNo: string;
  name: string;
  contact: string;
  phone: string;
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

export interface DataState {
  version: number;
  currentUserId: string;
  branches: Branch[];
  users: User[];
  customers: Customer[];
  categories: Category[];
  assets: Asset[];
  exceptions: OpsException[];
}
