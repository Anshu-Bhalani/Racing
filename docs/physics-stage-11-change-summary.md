# Physics Stage 11 — Change Summary

## Summary

Added optional solo endurance racing with per-wheel tyre condition, vehicle-specific fuel usage and a runtime pit lane. The feature is disabled by default and is gated to the local solo/open-world driving experience. Multiplayer networking, track generation and race protocol are not modified.

## New modules

- `engine/physics/endurance.js`
  - Deterministic tyre compounds: Soft, Medium, Hard, Intermediate and Wet.
  - Independent per-wheel temperature, pressure, wear, slip-work, travel distance and impact damage.
  - Temperature-, pressure-, wear-, compound-, road-wetness- and damage-dependent grip fed into the tyre friction ellipse.
  - Fuel consumption from measured combustion power and engine idle use, plus reserve and range estimation.
  - Refuelling, tyre replacement and reset helpers.
- `engine/physics/pit-stop.js`
  - Runtime pit lane derived from the active generated route's straightest suitable segment.
  - Lane and pit-box detection, speed-limit brake/throttle intervention, stationary service timer, refuelling, tyre replacement and damage repair.
  - Lane visual data is generated separately from route geometry.

## Integration

- `engine/physics/tyre-physics.js`: tyre-condition grip multiplies the actual per-wheel friction capacity; exposes ground-relative travel speed for tyre wear during lock-up/skid.
- `engine/physics/vehicle-dynamics.js`: preserves per-wheel endurance condition and collision tyre-damage integration without double-counting the old global tyre-damage multiplier.
- `engine/physics/powertrain.js`: fuel availability gates combustion torque and idle/rev-match fuel use; exposes combustion power to the fuel model. Fuel starvation retains engine braking while removing positive engine drive torque.
- `engine/game-engine.js`: endurance state lifecycle, fuel consumption, tyre wear/temperature/pressure updates, pit-lane visuals, pit service speed control, reset and damage-repair readout.
- `cars/ferrari/js/physics-config.js`, `cars/porsche/js/physics-config.js`: separate tank capacity, fuel consumption, tyre pressure, thermal, compound and pit calibrations. Calibration estimates are labelled as such.
- `ui/js/markup.js`, `ui/js/main.js`, `ui/css/driving.css`, `ui/css/modern-ui.css`: optional endurance settings, compact HUD, PIT request action and local preference persistence.
- `engine/physics/collision-damage.js`: exposes component repair helper for pit service.
- `engine/physics/telemetry.js`: includes local endurance fuel and per-wheel tyre state in telemetry snapshots.
- `tests/endurance-pit-stop.test.mjs`: new endurance, tyre, fuel and pit-stop test coverage.

## Behaviour and constraints

- Endurance is unchecked/disabled by default; normal Free Drive remains unchanged unless enabled.
- It is isolated from multiplayer; no endurance or pit state is added to network messages.
- The pit lane is a runtime offset path from the currently generated circuit. No changes are made to track seeds, route generation, layout fingerprints or the existing 1–20 km track selection.
- Tyre wear is deterministic and responds to real wheel-ground travel and tyre slip work. Tyre temperatures come from the production tyre thermal solver. Pressure follows an ideal-gas temperature estimate with a configured tread-to-gas temperature factor.
- Fuel consumption follows actual combustion output power and idle consumption. The remaining range is withheld until real consumption and travel have accumulated.
- Refuelling is limited by vehicle-specific tank capacity and rate. Pit service can replace tyres, refuel and repair existing damage categories.

## Calibration notes

The following are simulator calibration estimates, not OEM endurance homologation data: fuel tank capacities used for game mode, brake-specific fuel consumption, idle fuel rates, tyre compound friction/wear/temperature windows, tyre pressures/targets, pit-lane width and length, pit speed limit, tyre change duration and repair rate. These values are isolated in the two vehicle physics configs and can be tuned after in-browser testing.
