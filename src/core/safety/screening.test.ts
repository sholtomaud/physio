import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  screeningStatus,
  sessionCheck,
  SESSION_QUESTIONS,
  type ScreeningRecord,
} from './screening.ts';

const DAY = 86_400_000;
const jan1 = Date.UTC(2026, 0, 1);

const record = (overrides: Partial<ScreeningRecord> = {}): ScreeningRecord => ({
  completedAt: jan1,
  outcome: 'all-no',
  formVersion: '01-11-2024',
  ...overrides,
});

test('no PAR-Q+ on record blocks exertion tests (SF-4)', () => {
  const s = screeningStatus(undefined, jan1);
  assert.equal(s.allowed, false);
  assert.match(s.message, /Complete the PAR-Q\+/);
});

test('all NO, or cleared after follow-up, allows tests for 12 months (PAR-Q+)', () => {
  assert.equal(screeningStatus(record(), jan1 + 10 * DAY).allowed, true);
  const followUp = record({
    outcome: 'cleared-after-follow-up',
    clearedBy: 'eparmedx',
  });
  assert.equal(screeningStatus(followUp, jan1).allowed, true);
  // Valid to the same date 12 months later, then expired.
  assert.equal(screeningStatus(record(), Date.UTC(2026, 11, 31)).allowed, true);
  const expired = screeningStatus(record(), Date.UTC(2027, 0, 1));
  assert.equal(expired.allowed, false);
  assert.match(expired.message, /more than 12 months ago/);
});

test('YES without clearance blocks tests and points to follow-up', () => {
  const s = screeningStatus(record({ outcome: 'not-cleared' }), jan1);
  assert.equal(s.allowed, false);
  assert.match(s.message, /ePARmed-X\+/);
  assert.match(s.message, /qualified exercise professional/);
});

test('the session check has fixed questions', () => {
  assert.deepEqual(
    SESSION_QUESTIONS.map((q) => q.id),
    ['red-flag', 'illness', 'health-changed']
  );
});

test('a red-flag symptom stops the session with emergency advice (safety §5)', () => {
  const r = sessionCheck({
    'red-flag': true,
    illness: false,
    'health-changed': false,
  });
  assert.equal(r.allowed, false);
  assert.equal(r.severity, 'emergency');
  assert.match(r.message, /emergency number/);
});

test('illness delays the test; a health change means redoing the PAR-Q+', () => {
  const ill = sessionCheck({
    'red-flag': false,
    illness: true,
    'health-changed': false,
  });
  assert.deepEqual([ill.allowed, ill.severity], [false, 'delay']);
  assert.match(ill.message, /wait until you feel better/);
  const changed = sessionCheck({
    'red-flag': false,
    illness: false,
    'health-changed': true,
  });
  assert.deepEqual([changed.allowed, changed.severity], [false, 'rescreen']);
  assert.match(changed.message, /PAR-Q\+ again/);
});

test('all NO lets the session go ahead, and an unanswered question does not', () => {
  assert.deepEqual(
    sessionCheck({
      'red-flag': false,
      illness: false,
      'health-changed': false,
    }),
    { allowed: true, severity: 'ok', message: 'Cleared for this session.' }
  );
  assert.equal(sessionCheck({ 'red-flag': false }).allowed, false);
});
