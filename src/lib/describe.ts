import type { Action } from '../data/reducer';
import type { DataState, FlagTarget } from '../data/types';
import { channelMeta, creditMeta, exceptionStatusMeta, oppStageMeta, readinessMeta } from './meta';

export interface ChangeText {
  text: string;
  link?: string;
}

/** One line in plain words for a change, using the state as it was when the change happened. */
/** `at` is given when describing a past change against today's data. */
export function describeAction(s: DataState, action: Action, at?: string): ChangeText {
  const asset = (id: string) => s.assets.find((a) => a.id === id);
  const assetNo = (id: string) => asset(id)?.assetNo ?? 'a unit';
  const assetLink = (id: string) => `/assets?asset=${id}`;
  const cust = (id: string) => s.customers.find((c) => c.id === id);
  const custName = (id: string) => cust(id)?.name ?? 'a customer';
  const userName = (id: string | null) => (id ? s.users.find((u) => u.id === id)?.name ?? 'someone' : 'nobody');
  const ex = (id: string) => s.exceptions.find((e) => e.id === id);
  const inc = (id: string) => s.incidents.find((i) => i.id === id);
  const rental = (id: string) => s.rentals.find((r) => r.id === id);
  const opp = (id: string) => s.opportunities.find((o) => o.id === id);
  const tr = (id: string) => s.transfers.find((t) => t.id === id);
  const job = (id: string) => s.deliveries.find((d) => d.id === id);
  const flagLabel = (t: FlagTarget, id: string): ChangeText => {
    switch (t) {
      case 'customer':
        return { text: custName(id), link: `/customers/${id}` };
      case 'rental':
        return { text: rental(id)?.rentalNo ?? 'a rental', link: `/rentals?view=all&contract=${id}` };
      case 'transfer':
        return { text: tr(id)?.ref ?? 'a transfer', link: `/transfers?view=all&transfer=${id}` };
      case 'delivery': {
        const d = job(id);
        return { text: d?.ref ?? 'a dispatch job', link: d ? `/dispatch?date=${d.date}&branch=${d.branchId}&job=${d.id}` : undefined };
      }
      case 'opportunity': {
        const o = opp(id);
        return { text: o ? `"${o.title}"` : 'an opportunity', link: o ? `/customers/${o.customerId}` : undefined };
      }
      case 'asset':
        return { text: assetNo(id), link: assetLink(id) };
    }
  };

  switch (action.type) {
    case 'setReadiness':
      return { text: `Set ${assetNo(action.assetId)} to ${readinessMeta[action.readiness].label}`, link: assetLink(action.assetId) };
    case 'setTransferEligible':
      return { text: `${action.value ? 'Allowed' : 'Stopped'} transfers of ${assetNo(action.assetId)}`, link: assetLink(action.assetId) };
    case 'addAssetNote':
      return { text: `Added a note to ${assetNo(action.assetId)}`, link: assetLink(action.assetId) };
    case 'createException':
      return { text: `Reported exception ${action.exception.ref} on ${assetNo(action.exception.assetId)}`, link: `/exceptions/${action.exception.id}` };
    case 'assignException':
      return { text: `Assigned ${ex(action.id)?.ref ?? 'an exception'} to ${userName(action.ownerId)}`, link: `/exceptions/${action.id}` };
    case 'setExceptionStatus':
      return { text: `Marked ${ex(action.id)?.ref ?? 'an exception'} ${exceptionStatusMeta[action.status].label.toLowerCase()}`, link: `/exceptions/${action.id}` };
    case 'commentException':
      return { text: `Commented on ${ex(action.id)?.ref ?? 'an exception'}`, link: `/exceptions/${action.id}` };
    case 'setExceptionPriority':
      return { text: `Set ${ex(action.id)?.ref ?? 'an exception'} to ${action.priority} priority`, link: `/exceptions/${action.id}` };
    case 'logInteraction':
      return { text: `Logged ${channelMeta[action.interaction.channel].label.toLowerCase()} with ${custName(action.interaction.customerId)}`, link: `/customers/${action.interaction.customerId}` };
    case 'addCustomer':
      return { text: `Added customer ${action.customer.name}`, link: `/customers/${action.customer.id}` };
    case 'updateCustomer':
      return { text: `Edited ${custName(action.id)}`, link: `/customers/${action.id}` };
    case 'setCredit':
      return { text: `Set ${custName(action.id)} to ${creditMeta[action.creditStatus].label}`, link: `/customers/${action.id}` };
    case 'saveContact':
      return { text: `Saved contact ${action.contact.name} at ${custName(action.customerId)}`, link: `/customers/${action.customerId}` };
    case 'removeContact':
      return { text: `Removed a contact from ${custName(action.customerId)}`, link: `/customers/${action.customerId}` };
    case 'addOpportunity':
      return { text: `New opportunity "${action.opportunity.title}" for ${custName(action.opportunity.customerId)}`, link: `/customers/${action.opportunity.customerId}` };
    case 'updateOpportunity': {
      const o = opp(action.id);
      return { text: `Edited opportunity "${o?.title ?? ''}"`, link: o ? `/customers/${o.customerId}` : undefined };
    }
    case 'setOppStage': {
      const o = opp(action.id);
      return { text: `Moved "${o?.title ?? 'opportunity'}" to ${oppStageMeta[action.stage].label}`, link: o ? `/customers/${o.customerId}` : undefined };
    }
    case 'addIncident':
      return { text: `Reported incident ${action.incident.ref} for ${custName(action.incident.customerId)}`, link: `/customers/${action.incident.customerId}` };
    case 'closeIncident':
    case 'reopenIncident':
    case 'assignIncident': {
      const i = inc(action.id);
      const verb = action.type === 'closeIncident' ? 'Closed' : action.type === 'reopenIncident' ? 'Reopened' : `Assigned to ${userName(action.ownerId)}:`;
      return { text: `${verb} incident ${i?.ref ?? ''}`.trim(), link: i ? `/customers/${i.customerId}` : undefined };
    }
    case 'updateAsset':
      return { text: `Edited ${assetNo(action.id)}`, link: assetLink(action.id) };
    case 'recordInspection':
      return { text: `Recorded ${action.kind} inspection on ${assetNo(action.assetId)}: ${action.result === 'pass' ? 'pass' : 'fail'}`, link: assetLink(action.assetId) };
    case 'recordService':
      return { text: `Recorded service ${action.workOrder} on ${assetNo(action.assetId)}`, link: assetLink(action.assetId) };
    case 'addAsset':
      return { text: `Added ${action.asset.assetNo} ${action.asset.type}`, link: assetLink(action.asset.id) };
    case 'reserve':
      return { text: `Booked ${assetNo(action.rental.assetId)} for ${custName(action.rental.customerId)}`, link: `/rentals?view=all&contract=${action.rental.id}` };
    case 'changeRentalDates':
      return { text: `Changed dates on ${rental(action.rentalId)?.rentalNo ?? 'a rental'}`, link: `/rentals?view=all&contract=${action.rentalId}` };
    case 'cancelReservation':
      return { text: `Cancelled booking ${rental(action.rentalId)?.rentalNo ?? ''}`.trim(), link: `/rentals?view=all&contract=${action.rentalId}` };
    case 'checkOut':
      return { text: `Checked out ${assetNo(action.assetId)} to ${custName(action.rental.customerId)}`, link: `/rentals?view=all&contract=${action.rental.id}` };
    case 'checkIn': {
      const r = rental(action.rentalId);
      return { text: `Checked in ${assetNo(action.assetId)}${r ? ` from ${custName(r.customerId)}` : ''}`, link: `/rentals?view=all&contract=${action.rentalId}` };
    }
    case 'saveTruck':
      return { text: `Saved truck ${action.truck.unit}`, link: '/dispatch' };
    case 'removeTruck':
      return { text: `Removed truck ${s.trucks.find((t) => t.id === action.id)?.unit ?? ''}`.trim(), link: '/dispatch' };
    case 'requestTransfer':
      return { text: `Requested transfer ${action.transfer.ref} of ${assetNo(action.transfer.assetId)}`, link: `/transfers?view=all&transfer=${action.transfer.id}` };
    case 'transferAction': {
      const verb = { approve: 'Approved', reject: 'Rejected', depart: 'Marked departed:', receive: 'Received', cancel: 'Cancelled' }[action.action];
      return { text: `${verb} transfer ${tr(action.id)?.ref ?? ''}`.trim(), link: `/transfers?view=all&transfer=${action.id}` };
    }
    case 'scheduleDelivery': {
      const d = action.delivery;
      return { text: `Scheduled ${d.kind} ${d.ref} for ${custName(d.customerId)}`, link: `/dispatch?date=${d.date}&branch=${d.branchId}&job=${d.id}` };
    }
    case 'updateDelivery': {
      const d = job(action.id);
      const st = action.patch.status;
      const what = st ? { scheduled: 'Rescheduled', en_route: 'Sent out', completed: 'Completed', failed: 'Marked failed:' }[st] : 'Updated';
      return { text: `${what} ${d?.kind ?? 'job'} ${d?.ref ?? ''}`.trim(), link: d ? `/dispatch?date=${action.patch.date ?? d.date}&branch=${d.branchId}&job=${d.id}` : '/dispatch' };
    }
    case 'removeDelivery':
      return { text: `Cancelled dispatch job ${job(action.id)?.ref ?? ''}`.trim(), link: '/dispatch' };
    case 'ackAlert':
      return { text: 'Acknowledged an alert', link: '/alerts' };
    case 'unackAlert':
      return { text: 'Reopened an alert', link: '/alerts' };
    case 'setFlag': {
      const l = flagLabel(action.targetType, action.targetId);
      const flag = (s.flags ?? []).find((f) => f.targetType === action.targetType && f.targetId === action.targetId);
      const ev = at ? flag?.events.find((e) => e.at === at) : undefined;
      const was = ev ? ev.kind === 'updated' : !at && flag?.active;
      return { text: `${was ? 'Updated flag on' : 'Flagged'} ${l.text}${was ? '' : ' as important'}`, link: l.link };
    }
    case 'clearFlag': {
      const l = flagLabel(action.targetType, action.targetId);
      return { text: `Cleared flag on ${l.text}`, link: l.link };
    }
    case 'saveSlaPolicy':
      return { text: `Changed SLA target: ${action.policy.label}`, link: '/sla' };
    case 'upsertUser':
      return { text: `Updated user ${action.user.name}`, link: '/admin/users' };
    case 'switchUser':
      return { text: 'Switched user' };
    case 'reset':
      return { text: 'Reset demo data' };
  }
}

