# Strap rig: centre of mass, segment mass and passive stiffness

Status: the statics are written and tested (`src/core/rig/statics.ts`). The
rig page needs segment positions from IMUs (#35) or a camera, so it is not
built yet. Track progress in
[#46](https://github.com/sholtomaud/physio/issues/46).

## What it measures

You lie on a rigid board hung from two or more straps. Each strap has its own
calibrated S-type load cell (see the
[load-cell hub guide](../load-cell-hub/README.md)).

- **Whole-body centre of mass and mass** from the vertical reactions at the
  straps, less the board's own mass and centre of mass.
- **Segment mass**: raise one segment (for example the forearm and hand) and
  measure how far the whole-body centre of mass shifts. The segment's mass is
  the body mass × that shift ÷ how far the segment's own centre of mass
  moved. This is the reaction-board method [Pataky2003], which found it
  reproducible (average reliability coefficient 0.83) using a board on a
  force plate. The segment's own movement must come from an IMU or a camera:
  force alone cannot separate segments.
- **Passive stiffness and range of motion**: a strap around a limb shortens
  in small steps while the limb relaxes. The slope of torque (strap force ×
  lever arm) against joint angle is the stiffness. The largest angle reached
  is the passive range.

Every value carries an uncertainty propagated from the load cells'
calibration and the position measurements. That is this rig's own error
budget, not a published accuracy.

## Safety

- **Lie on a board; never hang in a harness.** Hanging upright in a harness
  can cause suspension syndrome (to cite: ICAR MEDCOM scoping review, 2023,
  doi:10.1186/s13049-023-01164-z, not yet in the evidence store). This rig
  supports a person lying down on a board a short height above the floor.
- Every strap, shackle and anchor has a marked working load limit above the
  largest load it can carry. Assume one strap may carry the whole body plus
  the board.
- Each strap has a quick-release that a helper can reach.
- Keep the board low enough that a failed strap is a short drop onto a mat.
- For passive stiffness, stop at the first discomfort. The person being
  measured can always release the strap.

## Not yet done

- The rig page (needs IMU or camera positions, #35).
- 3D statics (two planes of straps).
- A reliability study on this rig before any playbook uses its results.
