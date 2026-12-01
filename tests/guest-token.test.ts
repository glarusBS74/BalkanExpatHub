import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signGuestToken, verifyGuestToken } from '../src/lib/guest-token.ts';

const SECRET = 'test-secret-test-secret-test-secret-123';
const GUEST = '0b6f3c1e-2a4d-4c8e-9f10-1234567890ab';
const NOW = new Date('2026-12-01T12:00:00Z');

test('valid token returns guest id', () => {
  const t = signGuestToken(GUEST, SECRET, 3600, NOW);
  assert.equal(verifyGuestToken(t, SECRET, NOW), GUEST);
});

test('expired token is rejected', () => {
  const t = signGuestToken(GUEST, SECRET, 60, NOW);
  assert.equal(verifyGuestToken(t, SECRET, new Date(NOW.getTime() + 61_000)), null);
});

test('wrong secret is rejected', () => {
  const t = signGuestToken(GUEST, SECRET, 3600, NOW);
  assert.equal(verifyGuestToken(t, SECRET + 'x', NOW), null);
});

test('tampered guest id is rejected', () => {
  const t = signGuestToken(GUEST, SECRET, 3600, NOW);
  const [, sig] = t.split('.');
  const forged = Buffer.from(`11111111-1111-1111-1111-111111111111.${Math.floor(NOW.getTime() / 1000) + 3600}`).toString('base64url');
  assert.equal(verifyGuestToken(`${forged}.${sig}`, SECRET, NOW), null);
});

test('garbage input is rejected', () => {
  for (const bad of [null, undefined, '', 'abc', 'a.b.c', '..']) {
    assert.equal(verifyGuestToken(bad, SECRET, NOW), null);
  }
});
