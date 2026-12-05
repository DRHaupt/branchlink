import type { Action } from './reducer';
import type { Contact, DataState } from './types';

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
