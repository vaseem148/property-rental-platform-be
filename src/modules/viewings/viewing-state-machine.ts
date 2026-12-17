import type { ViewingStatus } from '../../common/constants/domain';

export const VIEWING_ACTIONS = ['approve', 'decline', 'propose', 'accept', 'cancel'] as const;
export type ViewingAction = (typeof VIEWING_ACTIONS)[number];
export type ViewingParty = 'tenant' | 'agent';

interface Transition {
  from: readonly ViewingStatus[];
  to: ViewingStatus;
  by: readonly ViewingParty[];
}

/**
 * The whole viewing workflow in one table:
 * tenant requests -> agent approves, declines or proposes another time ->
 * tenant accepts the proposal; either side can cancel while it is still open.
 */
export const VIEWING_TRANSITIONS: Record<ViewingAction, Transition> = {
  approve: { from: ['requested'], to: 'approved', by: ['agent'] },
  decline: { from: ['requested', 'reschedule_proposed'], to: 'declined', by: ['agent'] },
  propose: {
    from: ['requested', 'approved', 'reschedule_proposed'],
    to: 'reschedule_proposed',
    by: ['agent'],
  },
  accept: { from: ['reschedule_proposed'], to: 'approved', by: ['tenant'] },
  cancel: {
    from: ['requested', 'approved', 'reschedule_proposed'],
    to: 'cancelled',
    by: ['tenant', 'agent'],
  },
};

export type TransitionResult = { ok: true; to: ViewingStatus } | { ok: false; reason: string };

export function transitionViewing(
  current: ViewingStatus,
  action: ViewingAction,
  party: ViewingParty,
): TransitionResult {
  const rule = VIEWING_TRANSITIONS[action];
  if (!rule.by.includes(party))
    return { ok: false, reason: `Only the ${rule.by.join(' or ')} can ${action}` };
  if (!rule.from.includes(current)) {
    return { ok: false, reason: `Cannot ${action} a viewing that is ${current.replace('_', ' ')}` };
  }
  return { ok: true, to: rule.to };
}

/** Actions the given party may take right now; drives which buttons the UI shows. */
export const availableActions = (current: ViewingStatus, party: ViewingParty): ViewingAction[] =>
  VIEWING_ACTIONS.filter((action) => transitionViewing(current, action, party).ok);
