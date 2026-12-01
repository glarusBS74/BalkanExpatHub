import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTrialState, type TrialProfile } from '../src/lib/trial.ts';

const NOW = new Date('2026-12-01T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

const guest = (overrides: Partial<TrialProfile> = {}): TrialProfile => ({
  is_guest: true,
  trial_expires_at: new Date(NOW.getTime() + 14 * DAY).toISOString(),
  ai_guest_used_count: 0,
  ai_guest_limit: 3,
  guest_manual_entry_limit: 10,
  ...overrides,
});

test('fresh guest → active_trial, 14 days, 3 AI, 10 entries', () => {
  const s = computeTrialState(guest(), 0, NOW);
  assert.equal(s.status, 'active_trial');
  assert.equal(s.daysLeft, 14);
  assert.equal(s.aiRemaining, 3);
  assert.equal(s.manualRemaining, 10);
  assert.equal(s.showExpiryWarning, false);
});

test('3 AI analyses used → ai_limit_reached', () => {
  const s = computeTrialState(guest({ ai_guest_used_count: 3 }), 2, NOW);
  assert.equal(s.status, 'ai_limit_reached');
  assert.equal(s.aiRemaining, 0);
  assert.equal(s.manualRemaining, 8);
});

test('expired trial wins over AI limit (whichever comes first)', () => {
  const s = computeTrialState(
    guest({ ai_guest_used_count: 3, trial_expires_at: new Date(NOW.getTime() - 1000).toISOString() }),
    0,
    NOW,
  );
  assert.equal(s.status, 'trial_expired');
  assert.equal(s.daysLeft, 0);
  assert.equal(s.showExpiryWarning, false);
});

test('expiry warning in the last 3 days, not before', () => {
  const at = (days: number) =>
    computeTrialState(guest({ trial_expires_at: new Date(NOW.getTime() + days * DAY).toISOString() }), 0, NOW);
  assert.equal(at(4).showExpiryWarning, false);
  assert.equal(at(3).showExpiryWarning, true);
  assert.equal(at(0.5).daysLeft, 1);
  assert.equal(at(0.5).showExpiryWarning, true);
});

test('registered user → member, no limits', () => {
  const s = computeTrialState(guest({ is_guest: false }), 50, NOW);
  assert.equal(s.status, 'member');
  assert.equal(s.isGuest, false);
  assert.equal(s.showExpiryWarning, false);
});
