import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  verticalKg,
  centreOfMass,
  segmentMass,
  passiveStiffness,
  type Support,
} from './statics.ts';

const close = (a: number, b: number, tol = 1e-9) =>
  assert.ok(Math.abs(a - b) < tol, `${a} ≈ ${b}`);

test('a strap at an angle carries load along its length (#46)', () => {
  close(verticalKg({ x: 0, kg: 10, angleDeg: 0 }), 10);
  close(verticalKg({ x: 0, kg: 10, angleDeg: 60 }), 5);
  assert.throws(() => verticalKg({ x: 0, kg: 10, angleDeg: 90 }), /angle/);
});

test('whole-body centre of mass from N supports, less the board (reaction-board principle)', () => {
  // 70 kg person with CoM at 0.95 m on a 10 kg board with its CoM at 1.0 m,
  // resting on straps at 0, 1.0 and 2.0 m.
  const supports: Support[] = [
    { x: 0, kg: 0, angleDeg: 0, sdKg: 0.05, sdX: 0.002 },
    { x: 2, kg: 0, angleDeg: 0, sdKg: 0.05, sdX: 0.002 },
  ];
  // Two supports are statically determinate: solve for the reactions.
  const W = 80;
  const momentAt0 = 70 * 0.95 + 10 * 1.0;
  supports[1].kg = momentAt0 / 2;
  supports[0].kg = W - supports[1].kg;
  const r = centreOfMass(supports, { massKg: 10, comX: 1.0 });
  close(r.massKg, 70);
  close(r.comX, 0.95);
  assert.ok(r.sdComX > 0 && r.sdComX < 0.01, `sd ${r.sdComX}`);
  assert.ok(r.sdMassKg > 0);
});

test('more than two supports and angled straps', () => {
  const supports: Support[] = [
    { x: 0, kg: 20 / Math.cos(Math.PI / 6), angleDeg: 30, sdKg: 0, sdX: 0 },
    { x: 1, kg: 30, angleDeg: 0, sdKg: 0, sdX: 0 },
    { x: 2, kg: 30, angleDeg: 0, sdKg: 0, sdX: 0 },
  ];
  const r = centreOfMass(supports);
  close(r.massKg, 80);
  close(r.comX, (30 * 1 + 30 * 2) / 80); // the strap at x = 0 adds no moment
  assert.equal(r.sdComX, 0);
});

test('a segment mass from the shift in centre of mass when it moves (Pataky 2003)', () => {
  // Raising a 3.5 kg forearm-and-hand whose own CoM moves 0.30 m along the
  // body axis shifts a 70 kg body's CoM by 3.5 × 0.30 / 70 = 0.015 m.
  const r = segmentMass({
    bodyKg: 70,
    comBefore: 0.95,
    comAfter: 0.965,
    segmentShiftX: 0.3,
    sdCom: 0.001,
    sdShift: 0.01,
  });
  close(r.massKg, 3.5, 1e-9);
  assert.ok(r.sdMassKg > 0.2 && r.sdMassKg < 0.4, `sd ${r.sdMassKg}`);
  assert.throws(
    () =>
      segmentMass({
        bodyKg: 70,
        comBefore: 1,
        comAfter: 1,
        segmentShiftX: 0,
        sdCom: 0,
        sdShift: 0,
      }),
    /segment must move/
  );
});

test('passive stiffness is the slope of torque against joint angle', () => {
  // Lever 0.3 m; force rises 2 kg per 10° from 20° to 60°.
  const points = [20, 30, 40, 50, 60].map((deg, i) => ({
    angleDeg: deg,
    kg: 1 + 2 * i,
  }));
  const r = passiveStiffness(points, 0.3);
  const g = 9.80665;
  close(r.nmPerRad, (2 * g * 0.3) / ((10 * Math.PI) / 180), 1e-6);
  close(r.r2, 1, 1e-12);
  assert.equal(r.maxAngleDeg, 60);
  assert.throws(() => passiveStiffness(points.slice(0, 2), 0.3), /at least 3/);
});
