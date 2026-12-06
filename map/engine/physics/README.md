# Physics systems — stages 1–5

## Active local-player simulation

The local car is stepped at a fixed 120 Hz by `fixed-step-clock.js`. The clock
uses an independent accumulator, limits catch-up to 12 substeps and provides an
interpolation alpha for the Three.js render path. Remote multiplayer cars are
not stepped by this solver; their pose and wheel presentation continue to use
received network states.

`vehicle-dynamics.js` integrates a four-wheel chassis in SI units. It reads the
actual wheel mount positions measured from the loaded Ferrari or Porsche wheel
rig. For each corner it calculates contact-point velocity, steering angle,
normal load, drive torque and brake torque. It transforms individual tyre forces
into chassis coordinates and integrates longitudinal/lateral velocity, world
position, yaw rate and yaw acceleration.

`tyre-physics.js` calculates longitudinal slip ratio and lateral slip angle for
each wheel. Longitudinal and lateral forces use separate stiffness values and
are limited together by a friction ellipse. Tyre relaxation, load sensitivity
and separate front/rear acceleration, braking and lateral grip scales are
configurable per vehicle.

`braking.js` applies front/rear-biased hydraulic brake torque independently at
all four wheels. Each rotor has a thermal state: brake power heats the disc,
airflow cools it, and configured temperature thresholds progressively reduce
the available brake torque. ABS samples each wheel's braking slip and modulates
its own pressure accumulator; ABS can be set from Off through five levels.
Stability-control brake torque is applied at an individual wheel through the
same brake/tyre path, not by subtracting a fixed amount from vehicle speed.

`driver-assists.js` calculates driven-wheel slip from measured wheel angular
velocity and contact-patch speed. Traction control ramps engine/drive torque
intervention according to the selected level. Optional stability control
compares actual yaw rate with the steering/speed bicycle-model target, then
uses a corrective individual brake and a limited drive-torque reduction when
excess yaw and lateral motion are detected.

`differential.js` models the two rear driven wheels with an acceleration and
deceleration locking characteristic, preload, speed-difference feedback and a
maximum torque-bias ratio. It transfers torque across the rear axle instead of
forcing both wheels to rotate at the same speed. Ferrari and Porsche use
separate differential settings.

`suspension.js` now runs an individual sprung-mass corner model for all four
wheels. Each corner has its own spring rate, damper, compression/rebound travel,
bump stop, normal load and anti-roll contribution. Longitudinal load transfer
is driven by acceleration/braking; lateral transfer is split by the configured
front/rear roll stiffness distribution. A combined braking-and-cornering input
therefore changes all four wheel loads, which are passed directly to the tyre
grip calculation. Aerodynamic downforce is included in the supported vertical
load.

The suspension solver also integrates chassis heave, pitch and roll from the
corner spring deflections. The old acceleration-only `carTilt` pitch/roll
approximation has been removed from the local update path. The visual layer
interpolates chassis attitude and moves each existing wheel mount vertically
within the vehicle-specific travel limits. Brake rotors and calipers remain
attached to their original rig pivots.

The game engine samples the existing scene meshes with four downward raycasts
at 40 Hz and feeds each corner's sampled road height to the 120 Hz suspension
solver. This permits separate wheel response over mesh kerbs and uneven road
surfaces. If no suitable mesh is hit, the cached road height is retained; the
current flat-road default is zero metres.

## Per-vehicle suspension configuration

`cars/ferrari/js/physics-config.js` contains a longer-travel, road-hypercar
starting setup with lower anti-roll stiffness and softer body response.
`cars/porsche/js/physics-config.js` contains shorter travel, firmer springs,
higher anti-roll stiffness and quicker body response for a GT3-oriented setup.
Both files include front/rear spring rates, damper coefficients, anti-roll
rates, bump-stop thresholds and stiffness, maximum compression and droop,
unsprung mass estimate and chassis response damping. These are calibration
estimates, not manufacturer-certified measurements.

## Integration and preservation

- Original Ferrari and Porsche GLB files and `vehicle.js` wheel hierarchy setup
  are unchanged.
- Wheel mount positions are measured after model alignment and used for the
  physics geometry.
- Each existing wheel mount can move vertically within configured travel;
  steering pivots, spin pivots, brake rotors and calipers remain intact.
- The existing 120 Hz accumulator and interpolated Three.js render path remain
  the only local driving loop.
- Remote multiplayer vehicles remain network-driven and are excluded from the
  road-surface raycasts.
- Existing track, swept-component and multiplayer collision checks remain in
  place. Their XZ corrections preserve suspension-derived chassis heave.

## Braking, differential and driver assistance (stage 5)

Brake torque is distributed per wheel using the configured or player-selected
front balance. ABS has Off and five levels; its pressure release/build controller
uses each corner's measured braking slip. Brake temperature integrates friction
power and speed-dependent cooling, with fade reducing delivered wheel brake
torque above each vehicle's estimated fade threshold. Regenerative braking from
the LaFerrari powertrain continues to reduce the requested hydraulic brake
force before individual hydraulic pressure is calculated.

Traction control has Off and five levels. It monitors slip only on driven wheels
and reduces powertrain throttle/torque when the driven tyres exceed their target
slip. Stability control is optional and can add a corrective single-wheel brake
plus torque intervention when actual yaw and lateral velocity exceed the
steering-based target. The rear limited-slip differential has separate power
and coast locking, preload, speed-difference transfer and a torque-bias cap.
The Settings sheet exposes ABS, TC, stability control and brake balance; values
are saved locally and do not add or remap keyboard controls.

The Ferrari uses a milder road-hypercar differential setup and estimated
carbon-ceramic brake thermal values. The Porsche has a stronger GT3-oriented
locking setup and separate racing-brake thermal estimates. These are simulation
calibrations, not OEM service data.

## Remaining calibration work

The current suspension values are reasonable starting estimates for the two
vehicle types. They still require visual and handling calibration in the
interactive browser simulator, particularly for the generated track meshes,
kerb profiles, ride height, and tyre contact at the edge of suspension travel.
The solver does not yet model a full separate unsprung body for each tyre or
physically simulate chassis structural flex.
