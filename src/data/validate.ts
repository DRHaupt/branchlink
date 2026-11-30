import type { Action } from './reducer';
import type { DataState } from './types';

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
    default:
      return null;
  }
}
