import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanRr,
  hrv,
  rollingBaseline,
  rrFromBeats,
  HRV_SEGMENT_S,
} from './hrv.ts';

const input = (rrMs: number[]) => ({ rrMs, recordingId: 'r1' });

/** RR (ms) modulated by a sinusoid at `hz` with amplitude `amp` ms. */
function modulated(hz: number, amp: number, seconds = 300, mean = 1000) {
  const rr: number[] = [];
  let t = 0;
  while (t < seconds * 1000) {
    const v = mean + amp * Math.sin((2 * Math.PI * hz * t) / 1000);
    rr.push(v);
    t += v;
  }
  return rr;
}

test('RR intervals from beat sample positions', () => {
  assert.deepEqual(rrFromBeats([0, 250, 500, 800], 250), [1000, 1000, 1200]);
});

test('time domain: RMSSD, SDNN and pNN50 by their Task Force definitions', () => {
  // 300 beats alternating 950 and 1010 ms: every difference is 60 ms.
  const rr = Array.from({ length: 316 }, (_, i) => (i % 2 ? 1010 : 950));
  const r = hrv(input(rr));
  assert.equal(r.rmssd.value, 60);
  assert.equal(r.pnn50.value, 100);
  // SDNN of ±30 around 980, sample SD.
  assert.ok(Math.abs(r.sdnn.value! - 30.05) < 0.1);
  assert.equal(r.meanHr.value, 61.2);
  assert.deepEqual(r.rmssd.citations, ['TaskForce1996']);
  assert.equal(r.rmssd.quality, 1);
});

test('frequency domain puts a 0.25 Hz modulation in HF and 0.1 Hz in LF', () => {
  // A sinusoid of amplitude A has power A²/2: 40 ms → 800 ms².
  const hf = hrv(input(modulated(0.25, 40)));
  assert.ok(Math.abs(hf.hf.value! - 800) / 800 < 0.1, `HF ${hf.hf.value}`);
  assert.ok(hf.lf.value! < 40, `LF ${hf.lf.value}`);
  const lf = hrv(input(modulated(0.1, 40)));
  assert.ok(Math.abs(lf.lf.value! - 800) / 800 < 0.1, `LF ${lf.lf.value}`);
  assert.ok(lf.hf.value! < 40, `HF ${lf.hf.value}`);
  assert.ok(lf.lfHf.value! > 10);
});

test('a segment shorter than 5 minutes gives no HRV (MS-5)', () => {
  assert.equal(HRV_SEGMENT_S, 300);
  const r = hrv(input(Array(200).fill(1000)));
  for (const m of [r.rmssd, r.sdnn, r.pnn50, r.lf, r.hf, r.lfHf]) {
    assert.equal(m.value, null);
    assert.match(m.unavailable!, /5 minutes/);
  }
});

test('an ectopic beat (short then long interval) is removed, not interpolated', () => {
  const rr = modulated(0.25, 20);
  const clean = hrv(input(rr));
  const withEctopic = [...rr];
  withEctopic.splice(100, 2, rr[100] * 0.6, rr[101] * 1.4);
  const cleaned = cleanRr(withEctopic);
  assert.deepEqual(cleaned.removed, [100, 101]);
  assert.equal(cleaned.nn.length, rr.length - 2);
  const r = hrv(input(withEctopic));
  assert.ok(Math.abs(r.rmssd.value! - clean.rmssd.value!) < 1.5);
  assert.match(r.rmssd.notes.join(' '), /2 of \d+ intervals removed/);
  assert.equal(r.rmssd.quality, 1);
});

test('too many artefacts make the segment unusable', () => {
  const rr = Array(330).fill(1000);
  for (let i = 10; i < 330; i += 15) rr[i] = 400; // about 7% of intervals
  const r = hrv(input(rr));
  assert.equal(r.rmssd.quality, 0);
  assert.match(r.rmssd.notes.join(' '), /more than 5%/);
});

test('rolling baseline: mean and SD of ln RMSSD over the previous 7 days', () => {
  const days = [40, 42, 38, 41, 39, 43, 37, 20].map((rmssd, i) => ({
    day: `2026-12-0${i + 1}`,
    rmssd,
  }));
  const b = rollingBaseline(days, '2026-12-08');
  assert.equal(b.n, 7);
  const ln = [40, 42, 38, 41, 39, 43, 37].map(Math.log);
  const mean = ln.reduce((a, x) => a + x, 0) / 7;
  assert.ok(Math.abs(b.meanLnRmssd! - mean) < 1e-9);
  assert.ok(b.todayLnRmssd! < b.meanLnRmssd! - 2 * b.sdLnRmssd!);
  assert.deepEqual(b.citations, ['Plews2013']);
});

test('a rolling baseline needs at least 3 of the previous 7 days', () => {
  const b = rollingBaseline(
    [
      { day: '2026-12-01', rmssd: 40 },
      { day: '2026-12-07', rmssd: 41 },
      { day: '2026-12-08', rmssd: 39 },
    ],
    '2026-12-08'
  );
  assert.equal(b.meanLnRmssd, null);
  assert.match(b.unavailable!, /3 of the previous 7 days/);
});
