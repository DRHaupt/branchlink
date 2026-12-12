import type { Action } from './reducer';
import { DEFAULT_SLA } from '../lib/sla';
import type { Contact, DataState } from './types';

const DAY = 86_400_000;

/** Another booking or rental on the same unit that overlaps [start, end). */
function clash(s: DataState, assetId: string, start: string, end: string, exceptId?: string) {
  return s.rentals.find(
    (r) => r.assetId === assetId && r.id !== exceptId && (r.status === 'reserved' || r.status === 'active') && start < r.end && end > r.start,
  );
}

function flagTargetExists(s: DataState, type: string, id: string) {
  switch (type) {
    case 'customer':
      return s.customers.some((x) => x.id === id);
    case 'rental':
      return s.rentals.some((x) => x.id === id);
    case 'transfer':
      return s.transfers.some((x) => x.id === id);
    case 'delivery':
      return s.deliveries.some((x) => x.id === id);
    case 'opportunity':
      return s.opportunities.some((x) => x.id === id);
    case 'asset':
      return s.assets.some((x) => x.id === id);
    default:
      return false;
  }
}

const digits = (v: string) => v.replace(/\D/g, '').length;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function contactProblem(ct: Contact): string | null {
  if (!ct.name?.trim() || ct.name.trim().length < 2) return 'Enter the contact name.';
  if (!ct.phone?.trim() && !ct.email?.trim()) return 'Enter a phone number or an email for the contact.';
  if (ct.phone?.trim() && digits(ct.phone) < 10) return 'Enter the contact phone number with area code.';
  if (ct.email?.trim() && !EMAIL.test(ct.email.trim())) return 'Enter a valid email address.';
  return null;
}

/**
 * Business rules checked before an action is applied, on the server (which
 * rejects with 400) and in the browser (to explain why a button is disabled).
 * Returns a sentence for the person, or null when the action is allowed.
 */
export function validateAction(s: DataState, action: Action): string | null {
  switch (action.type) {
    case 'saveSlaPolicy': {
      const d = DEFAULT_SLA.find((x) => x.id === action.policy.id);
      if (!d || d.kind !== action.policy.kind || d.key !== action.policy.key) return 'Unknown SLA target.';
      const h = action.policy.targetHours;
      if (!Number.isFinite(h) || h < 0.5 || h > 2000) return 'Enter a target between half an hour and 2000 hours.';
      if (!action.policy.label?.trim()) return 'Enter a name for the target.';
      return null;
    }
    case 'setFlag':
    case 'clearFlag': {
      if (!flagTargetExists(s, action.targetType, action.targetId)) return 'That record no longer exists.';
      if (!action.reason?.trim() || action.reason.trim().length < 3) return action.type === 'setFlag' ? 'Say why this is important.' : 'Say why the flag is being cleared.';
      if (action.reason.length > 500) return 'Keep the reason under 500 characters.';
      const current = (s.flags ?? []).find((f) => f.targetType === action.targetType && f.targetId === action.targetId);
      if (action.type === 'clearFlag' && !current?.active) return 'This is not flagged.';
      if (action.type === 'setFlag' && action.reviewBy && !/^\d{4}-\d{2}-\d{2}$/.test(action.reviewBy)) return 'Enter the review date as a date.';
      return null;
    }
    case 'addAsset': {
      const a = action.asset;
      if (!a.assetNo?.trim()) return 'Enter an asset number.';
      if (!a.serial?.trim()) return 'Enter the serial number.';
      if (!s.categories.some((c) => c.id === a.categoryId)) return 'Choose a category.';
      if (!s.branches.some((b) => b.id === a.homeBranchId)) return 'Choose a home branch.';
      if (s.assets.some((x) => x.assetNo.toLowerCase() === a.assetNo.trim().toLowerCase())) return `Asset number ${a.assetNo} is already in use.`;
      if (s.assets.some((x) => x.serial.toLowerCase() === a.serial.trim().toLowerCase())) return `Serial ${a.serial} is already registered.`;
      if (!Number.isFinite(a.hours) || a.hours < 0) return 'Hour meter must be zero or more.';
      return null;
    }
    case 'checkOut': {
      const a = s.assets.find((x) => x.id === action.assetId);
      if (!a) return 'Asset not found.';
      if (a.rentalStatus !== 'available' && a.rentalStatus !== 'reserved') return `${a.assetNo} is not on the yard (status: ${a.rentalStatus.replace('_', ' ')}).`;
      if (a.readiness === 'oos') return `${a.assetNo} is out of service and can't be rented.`;
      if (a.readiness === 'review') return `${a.assetNo} needs a maintenance decision before it can go out.`;
      const c = s.customers.find((x) => x.id === action.rental.customerId);
      if (!c) return 'Choose a customer.';
      if (c.creditStatus === 'hold') return `${c.name} is on credit hold. No new contracts until the balance is paid down.`;
      if (!action.rental.jobsite?.trim()) return 'Enter the jobsite.';
      if (!(action.rental.end > action.rental.start)) return 'Expected return must be after the start.';
      if (!(action.rental.dailyRate > 0)) return 'Enter a daily rate above zero.';
      if (s.rentals.some((r) => r.rentalNo === action.rental.rentalNo && r.id !== action.replacesReservationId)) return `Contract ${action.rental.rentalNo} already exists.`;
      const other = clash(s, a.id, action.rental.start, action.rental.end, action.replacesReservationId);
      if (other) return `${a.assetNo} is booked ${other.start.slice(0, 10)} to ${other.end.slice(0, 10)} (${other.rentalNo}). Pick an earlier return date or another unit.`;
      return null;
    }
    case 'checkIn': {
      const a = s.assets.find((x) => x.id === action.assetId);
      const r = s.rentals.find((x) => x.id === action.rentalId);
      if (!a || !r) return 'Asset or contract not found.';
      if (a.rentalStatus !== 'on_rent' || r.status !== 'active' || r.assetId !== a.id) return `${a.assetNo} isn't out on that contract.`;
      if (action.result !== 'pass' && !action.notes?.trim()) return 'Describe what the inspection found.';
      if (!Number.isFinite(action.hours) || action.hours < a.hours) return `Hour meter can't go below ${a.hours}.`;
      return null;
    }
    case 'setCredit': {
      if (!s.customers.some((x) => x.id === action.id)) return 'Customer not found.';
      if (!['good', 'review', 'hold'].includes(action.creditStatus)) return 'Choose a credit status.';
      if (!Number.isFinite(action.creditLimit) || action.creditLimit < 0) return 'Credit limit must be zero or more.';
      return null;
    }
    case 'updateOpportunity': {
      if (!s.opportunities.some((o) => o.id === action.id)) return 'Opportunity not found.';
      const p = action.patch;
      if (p.title !== undefined && !p.title.trim()) return 'Enter a title.';
      if (p.value !== undefined && !(p.value > 0)) return 'Value must be more than zero.';
      if (p.units !== undefined && !(p.units >= 1)) return 'Units must be at least 1.';
      return null;
    }
    case 'setExceptionPriority':
      if (!s.exceptions.some((e) => e.id === action.id)) return 'Exception not found.';
      return ['high', 'medium', 'low'].includes(action.priority) ? null : 'Choose a priority.';
    case 'updateAsset': {
      const a = s.assets.find((x) => x.id === action.id);
      if (!a) return 'Asset not found.';
      const p = action.patch;
      if (p.assetNo !== undefined) {
        if (!p.assetNo.trim()) return 'Enter an asset number.';
        if (s.assets.some((x) => x.id !== a.id && x.assetNo.toLowerCase() === p.assetNo!.trim().toLowerCase())) return `Asset number ${p.assetNo} is already in use.`;
      }
      if (p.serial !== undefined) {
        if (!p.serial.trim()) return 'Enter the serial number.';
        if (s.assets.some((x) => x.id !== a.id && x.serial.toLowerCase() === p.serial!.trim().toLowerCase())) return `Serial ${p.serial} is already registered.`;
      }
      if (p.make !== undefined && !p.make.trim()) return 'Enter the make.';
      if (p.model !== undefined && !p.model.trim()) return 'Enter the model.';
      if (p.year !== undefined && !(p.year >= 1980 && p.year <= new Date().getFullYear() + 1)) return 'Enter a valid model year.';
      if (p.categoryId !== undefined && !s.categories.some((c) => c.id === p.categoryId)) return 'Choose a category.';
      if (p.type !== undefined && !s.categories.find((c) => c.id === (p.categoryId ?? a.categoryId))?.types.includes(p.type)) return 'Choose an equipment type from that category.';
      if (p.homeBranchId !== undefined && !s.branches.some((b) => b.id === p.homeBranchId)) return 'Choose a home branch.';
      if (p.hours !== undefined && !(p.hours >= 0)) return 'Hour meter must be zero or more.';
      if (p.nextServiceHours !== undefined && !(p.nextServiceHours >= 0)) return 'Next service hours must be zero or more.';
      return null;
    }
    case 'recordInspection': {
      if (!s.assets.some((x) => x.id === action.assetId)) return 'Asset not found.';
      if (!(new Date(action.date).getTime() <= Date.now() + DAY)) return "Inspection date can't be in the future.";
      if (action.result !== 'pass' && !action.notes?.trim()) return 'Describe what the inspection found.';
      return null;
    }
    case 'recordService': {
      const a = s.assets.find((x) => x.id === action.assetId);
      if (!a) return 'Asset not found.';
      if (!action.workOrder.trim()) return 'Enter the work order number.';
      if (!action.description.trim()) return 'Describe the work done.';
      if (!(action.hours >= 0)) return 'Enter the hour meter reading.';
      if (!(new Date(action.date).getTime() <= Date.now() + DAY)) return "Service date can't be in the future.";
      return null;
    }
    case 'reserve': {
      const r = action.rental;
      const a = s.assets.find((x) => x.id === r.assetId);
      if (!a) return 'Asset not found.';
      if (a.readiness === 'oos') return `${a.assetNo} is out of service. Book another unit or wait until it's repaired.`;
      const c = s.customers.find((x) => x.id === r.customerId);
      if (!c) return 'Choose a customer.';
      if (c.creditStatus === 'hold') return `${c.name} is on credit hold. No new bookings until the balance is paid down.`;
      if (!r.jobsite?.trim()) return 'Enter the jobsite.';
      if (!(r.end > r.start)) return 'The return date must be after the start date.';
      if (new Date(r.start).getTime() < Date.now() - DAY) return 'The start date is in the past. Use Check out for a unit leaving today.';
      if (!(r.dailyRate > 0)) return 'Enter a daily rate above zero.';
      if (s.rentals.some((x) => x.rentalNo === r.rentalNo)) return `Contract ${r.rentalNo} already exists.`;
      const other = clash(s, a.id, r.start, r.end);
      if (other) return `${a.assetNo} is already ${other.status === 'active' ? 'on rent' : 'booked'} ${other.start.slice(0, 10)} to ${other.end.slice(0, 10)} (${other.rentalNo}).`;
      return null;
    }
    case 'changeRentalDates': {
      const r = s.rentals.find((x) => x.id === action.rentalId);
      if (!r) return 'Contract not found.';
      if (r.status !== 'reserved' && r.status !== 'active') return 'Only bookings and rentals that are out can have their dates changed.';
      const start = r.status === 'reserved' && action.start ? action.start : r.start;
      if (!(action.end > start)) return 'The return date must be after the start date.';
      const other = clash(s, r.assetId, start, action.end, r.id);
      if (other) return `That overlaps ${other.rentalNo} (${other.start.slice(0, 10)} to ${other.end.slice(0, 10)}) on the same unit.`;
      return null;
    }
    case 'cancelReservation': {
      const r = s.rentals.find((x) => x.id === action.rentalId);
      if (!r || r.status !== 'reserved') return 'Only upcoming bookings can be cancelled.';
      if (!action.reason.trim()) return 'Give a reason for cancelling.';
      return null;
    }
    case 'saveTruck': {
      const t = action.truck;
      if (!t.unit.trim()) return 'Enter the truck unit number.';
      if (s.trucks.some((x) => x.id !== t.id && x.unit.toLowerCase() === t.unit.trim().toLowerCase())) return `Truck ${t.unit} already exists.`;
      if (!s.branches.some((b) => b.id === t.branchId)) return 'Choose a branch.';
      if (!t.driver.trim()) return 'Enter the driver.';
      if (!(t.slots >= 1 && t.slots <= 12)) return 'Jobs per day must be between 1 and 12.';
      return null;
    }
    case 'removeTruck': {
      const today = new Date().toISOString().slice(0, 10);
      const jobs = s.deliveries.filter((d) => d.truckId === action.id && d.date >= today && d.status !== 'completed' && d.status !== 'failed');
      if (jobs.length) return `This truck has ${jobs.length} job${jobs.length === 1 ? '' : 's'} booked. Move or cancel them first.`;
      return null;
    }
    case 'addCustomer': {
      const c = action.customer;
      if (!c.name?.trim() || c.name.trim().length < 2) return 'Enter the customer name.';
      if (s.customers.some((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase())) return `${c.name.trim()} is already a customer.`;
      if (s.customers.some((x) => x.accountNo === c.accountNo)) return `Account ${c.accountNo} already exists.`;
      if (c.phone && digits(c.phone) < 10) return 'Enter the main phone number with area code.';
      if (c.homeBranchId && !s.branches.some((b) => b.id === c.homeBranchId)) return 'Choose a home branch.';
      for (const ct of c.contacts ?? []) {
        const p = contactProblem(ct);
        if (p) return p;
      }
      return null;
    }
    case 'updateCustomer': {
      const c = s.customers.find((x) => x.id === action.id);
      if (!c) return 'Customer not found.';
      const { name, phone, homeBranchId, accountManagerId } = action.patch;
      if (name !== undefined) {
        if (name.trim().length < 2) return 'Enter the customer name.';
        if (s.customers.some((x) => x.id !== c.id && x.name.trim().toLowerCase() === name.trim().toLowerCase())) return `${name.trim()} is already a customer.`;
      }
      if (phone !== undefined && phone && digits(phone) < 10) return 'Enter the main phone number with area code.';
      if (homeBranchId !== undefined && !s.branches.some((b) => b.id === homeBranchId)) return 'Choose a home branch.';
      if (accountManagerId && !s.users.some((u) => u.id === accountManagerId)) return 'Choose an account manager.';
      return null;
    }
    case 'saveContact': {
      if (!s.customers.some((x) => x.id === action.customerId)) return 'Customer not found.';
      return contactProblem(action.contact);
    }
    case 'removeContact': {
      const c = s.customers.find((x) => x.id === action.customerId);
      if (!c || !c.contacts?.some((x) => x.id === action.contactId)) return 'Contact not found.';
      return null;
    }
    default:
      return null;
  }
}
