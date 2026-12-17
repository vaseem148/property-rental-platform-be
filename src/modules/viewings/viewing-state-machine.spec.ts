import { availableActions, transitionViewing } from './viewing-state-machine';

describe('viewing state machine', () => {
  it('walks the happy path: request -> propose -> accept', () => {
    expect(transitionViewing('requested', 'propose', 'agent')).toEqual({
      ok: true,
      to: 'reschedule_proposed',
    });
    expect(transitionViewing('reschedule_proposed', 'accept', 'tenant')).toEqual({
      ok: true,
      to: 'approved',
    });
  });

  it('only lets the agent approve', () => {
    expect(transitionViewing('requested', 'approve', 'tenant')).toEqual({
      ok: false,
      reason: 'Only the agent can approve',
    });
  });

  it('rejects transitions out of closed states', () => {
    expect(transitionViewing('declined', 'approve', 'agent').ok).toBe(false);
    expect(transitionViewing('cancelled', 'cancel', 'tenant').ok).toBe(false);
  });

  it('lists the buttons each side should see', () => {
    expect(availableActions('requested', 'agent')).toEqual([
      'approve',
      'decline',
      'propose',
      'cancel',
    ]);
    expect(availableActions('requested', 'tenant')).toEqual(['cancel']);
    expect(availableActions('reschedule_proposed', 'tenant')).toEqual(['accept', 'cancel']);
    expect(availableActions('approved', 'agent')).toEqual(['propose', 'cancel']);
    expect(availableActions('declined', 'tenant')).toEqual([]);
  });
});
