# Ferrari × Porsche Driving Simulator

A browser-based 3D driving simulator (Three.js) with a Ferrari LaFerrari and a Porsche 992 GT3 R, generated racing circuits from 1–20 km, a track-component viewer and peer-to-peer multiplayer. The generated 1–20 km circuit is the only playable map.

## Project layout

Organised by feature: each car and the map own their code, assets and audio; the UI and engine are shared.

```text
.
├── index.html                    Page shell and import map (Three.js / Trystero from CDN)
├── cars/
│   ├── registry.js               Car catalogue
│   ├── ferrari/
│   │   ├── js/                   config.js, physics-config.js, vehicle.js (wheel rig), audio-manifest.js
│   │   ├── model/                ferrari.glb
│   │   └── audio/                kebab-case .mp3 clips
│   └── porsche/                  same structure
├── map/
│   ├── js/                       core/ generation/ rendering/ navigation/
│   ├── assets/                   track-components/ road, gravel, barricade, signal + texture assets
│   └── css/                      track-components.css (viewer styles)
├── ui/
│   ├── js/                       main.js (boot), markup.js (HTML), keyboard-bindings.js
│   └── css/                      main.css (entry) + base, menu, driving, responsive
├── engine/
│   ├── game-engine.js            Existing driving integration and rendering
│   ├── audio-physics.js          Physics-derived sound and transition signals
│   ├── ai-racing.js              Generated-route single-player AI racing opponents
│   ├── physics/                  Fixed-step clock, four-wheel tyre forces, suspension and chassis dynamics
│   ├── multiplayer.js            Network room and remote vehicle state
│   └── race-positions.js         Race progress and standings
├── docs/                         map.md, deployment.md, asset-sources.json
└── tools/                        optimize_glb.py
```

## Physics systems

The local player uses a 120 Hz fixed-step four-wheel solver. The physics modules cover tyre forces, suspension/load transfer, engine and gearbox behaviour, per-wheel braking/ABS, traction and stability assistance, a rear limited-slip differential, speed-squared aerodynamics, road-surface/weather effects, and a separate physics laboratory with live telemetry and isolated scenario testing. Generated road meshes carry explicit physics-surface metadata; material appearance alone does not make scenery driveable. Stage reports are in `docs/physics-stage-1` through `docs/physics-stage-12` Markdown files.


Stage 9 adds single-player race modes in `engine/race-session.js`, separate from the multiplayer tracker in `engine/race-positions.js`. Free Drive, Practice, Time Trial, Circuit Race and Hot Lap Challenge share the generated 1–20 km route. Timed modes use a three-second start sequence, a solo timing plane aligned to the actual painted start stripe, 12 route checkpoints, sector splits and lap validation for road departures, wrong-way motion, missed checkpoints and implausible shortcuts. Only valid laps update per-vehicle/per-circuit personal records. The best valid lap is stored as timestamped position, heading, speed, suspension/body pose and wheel rotation samples and can be replayed by a translucent, non-collidable ghost. Solo records and ghost data are local to the browser; the generated layout recipe/hash and multiplayer race-position tracker remain unchanged. See `docs/physics-stage-9-test-report.md` and `docs/physics-stage-9-change-summary.md`.

Stage 10 adds `engine/ai-racing.js` for single-player generated-circuit opponents. AI navigation samples the active generated route and its cumulative chainage; there is no circuit-specific waypoint list or separate imaginary track. Opponents use curvature-aware look-ahead steering, apex line bias, preview braking, power/gear speed limits from the selected car configuration, wet-grip scaling, recovery to the road, seeded mistakes/spin recovery, lane-based overtaking, safe following and defensive line holding. Easy, Normal, Hard and Professional change reaction, lateral-G targets, braking confidence, consistency and mistake frequency without changing the selected vehicle's configured top-speed ceiling. The first two opponents occupy the adjacent start row and remaining cars are staggered behind. AI visuals clone the already-loaded active car hierarchy and share its GLB geometry; no additional car model loads are requested. AI state is local to the solo session and never enters multiplayer networking or collision handling. To keep up to six opponents stable, their movement uses a reduced fixed-step route-following integrator rather than running six extra full four-wheel physics solvers; the player remains on the full production physics solver. The 0–6 AI count and difficulty are editable in every solo mode. Timed modes start opponents on green; Free Drive starts them immediately, and Free Drive/Practice keep them circulating continuously. See `docs/physics-stage-10-test-report.md` and `docs/physics-stage-10-change-summary.md`.

## Where to make changes

| Task | Location |
| --- | --- |
| Car model / wheels / cockpit rig | `cars/<car>/model/`, `cars/<car>/js/vehicle.js` |
| Car audio clips | `cars/<car>/audio/` + key list in `cars/<car>/js/audio-manifest.js` |
| Add a car | new `cars/<id>/` folder (js, model, audio), then register in `cars/registry.js` and `engine/audio-manifest.js` |
| Home screen, settings, UI text | `ui/js/markup.js` |
| UI behaviour and startup | `ui/js/main.js` |
| Fixed timing, four-wheel chassis, tyre forces, suspension, engine/transmission, brakes, ABS/TC/stability, differential and collision/damage physics | `engine/physics/` |
| Existing engine/clutch/gearbox inputs, camera, cockpit and game integration | `engine/game-engine.js` |
| Per-car tyre, grip, wheelbase, inertia and power tuning (SI units) | `cars/<car>/js/physics-config.js` |
| Multiplayer | `engine/multiplayer.js` |
| Map, minimap, generated circuits | `map/` (guide: `docs/map.md`) |
| Styling | `ui/css/` (`main.css` only imports the others, in cascade order) |

## Run

Serve the folder with any static web server (not `file://`), for example `python3 -m http.server`. Three.js and Trystero load from CDNs, so an internet connection is required. Deployment notes: `docs/deployment.md`.

## Physics architecture (stages 1–9)

The local player car runs at a fixed 120 Hz with a bounded accumulator and interpolated Three.js rendering. Stage 2 adds an active four-wheel force solver: each wheel has its own longitudinal slip, slip angle, normal load, combined-grip limit, wheel angular velocity, spin and lock state. The chassis moves from the sum of the four wheel forces, and yaw moment is calculated from the measured wheel-rig positions. Body lateral velocity is retained, so the vehicle can slide independently of its heading.

Ferrari and Porsche use independent SI-unit tyre and handling configurations. **Both cars are rear-wheel drive**: the LaFerrari sends V12/HY-KERS torque to the rear axle, while the 992 GT3 R sends flat-six torque to the rear axle. Original GLB wheel assemblies, steering pivots, rotation pivots, rotors and calipers are retained. Each wheel's visual rotation comes from that wheel's simulated angular velocity.

Stage 3 adds four independent sprung-mass suspension corners with spring/damper response, bump stops, front/rear anti-roll bars, weight transfer, and dynamic tyre normal loads. Chassis heave, pitch and roll are derived from suspension deflection. Existing scene meshes are sampled under each wheel for kerbs and uneven track pieces, and the original wheel mounts move vertically within each car's travel limits. Ferrari uses a longer-travel road-hypercar setup; Porsche uses a firmer, shorter-travel GT3 setup.

Stage 4 adds an active engine, clutch, gearbox and hybrid model in `engine/physics/powertrain.js`. Engine torque is sampled from each vehicle's RPM curve; engine inertia, clutch slip, shift interruption, final-drive multiplication, drivetrain efficiency, gear speed limits, rev limiting and engine braking produce per-wheel drive torque. The LaFerrari has a seven-speed DCT model with HY-KERS motor assist and regenerative braking. The Porsche has a six-speed sequential dog-gear model with downshift rev matching and no hybrid drive. Both are RWD.

The default PC transmission remains the existing **manual H-pattern training mode** (Shift clutch, Shift + 1–6 / R / N). Optional authentic transmission mode is selected while stationary with **Q**; use **Page Up / Page Down** for paddle shifts. Ferrari authentic mode exposes all seven DCT ratios and manages the DCT clutch. Porsche authentic mode uses six sequential ratios and retains clutch requirements at low speed, with clutchless shifts while moving. Automatic mode remains optional and is not the default.

Manufacturer-published specifications are used where available. Gear ratios, final-drive ratios, torque-map shapes, rotating inertia, motor torque curve, shift times, regenerative limits and simulation soft-limiter settings are explicitly marked as estimates in the individual vehicle `physics-config.js` files. These are simulation calibration values, not factory workshop data. Live browser handling calibration is still required.

Stage 5 adds four-wheel hydraulic brake torque, independent ABS pressure modulation, per-rotor temperature/cooling/fade, and adjustable brake balance. Traction control reads measured driven-wheel slip and cuts engine/drive torque; optional stability control can brake an individual corrective wheel and reduce drive torque during oversteer. A rear limited-slip differential uses separate acceleration/deceleration locking, preload and wheel-speed-difference transfer. Settings exposes ABS, TC, stability control and brake balance, with local preference persistence and no new key bindings. ABS, TC and stability control can be switched off independently. These systems act through the actual wheel/tyre forces rather than an arbitrary vehicle-speed reduction.

Ferrari and Porsche have different estimated LSD and brake thermal calibrations in their own physics configuration files. Brake fade thresholds, rotor thermal capacity, airflow cooling and differential locking values are marked as estimates and require in-browser tuning. Stage 7 activates collision damage in `engine/physics/collision-damage.js`: contact-point impulses use relative velocity, collision normals, effective mass and yaw inertia; swept track barriers and the multiplayer polygon contacts feed the same resolver. Front, rear, left, right, suspension, alignment, tyre, engine and steering damage persist until reset and affect live power, steering, spring/damper response, grip, vibration, smoke and dashboard warnings. Damage is recorded once per contact episode, while the existing traffic-light gantry vertical clearance and remote network-driven vehicle states are preserved. See `docs/physics-stage-7-test-report.md` and `docs/physics-stage-7-change-summary.md`. Stage 8 adds `engine/physics/telemetry.js`, `physics-diagnostics.js` and `testing.js`: live wheel-level telemetry is projected from the actual solver, including tyre thermal state and per-wheel hydraulic pressure; local-only repeatable scenarios run the production powertrain and chassis solver without touching a live car or multiplayer session. Settings → Telemetry opens the separate Physics Testing overlay. Its results can be saved in local browser storage (last 40 runs). Add `?physicsDev=1` to reveal numeric, stability and timing diagnostics. If the currently selected car is loaded, tests use its measured wheel-rig hardpoints; comparisons use configured hardpoint geometry for the vehicle that is not loaded. See `docs/physics-stage-8-test-report.md` and `docs/physics-stage-8-change-summary.md`.

Run all physics and AI checks with Node.js:

```sh
node --experimental-default-type=module --test tests/*.test.mjs
```

## Conventions

- Files and folders are lowercase kebab-case; audio clip *keys* in the manifests keep their original names (the engine looks clips up by key).
- All asset URLs are relative to `index.html` (e.g. `./cars/ferrari/audio/...`), except map assets, which resolve from their module with `import.meta.url`.

## Asset optimisation

`tools/optimize_glb.py <in.glb> <out.glb>` strips UV sets no material reads, drops tangents when no normal map exists, converts 32-bit to 16-bit indices where possible, and re-encodes textures (lossless PNG reduction; high-quality JPEG for large opaque base-colour maps). Geometry that is kept is bit-identical.
Audio clips are mono MP3 at 112 kbps.

## Gameplay notes

- **Cockpit camera:** drag the 3D view to look around; arrow keys and Settings → Camera fine-tune it. A top-centre **Reset Camera** control appears after a manual camera adjustment. Tap it or press **Tab** on PC to restore the default chase view. **Ctrl+Tab** opens Settings when the browser passes that shortcut to the page; some browsers reserve it for switching tabs. The view is saved per car on the current device.
- **Driving:** manual gears are the PC default. Press S to start in neutral; when a gear is engaged, hold Shift while starting. Hold Shift and select R or 1–6 to shift, then release gradually while applying throttle. N selects neutral. With the clutch fully pressed the engine can rev but drive torque is disconnected; neutral also disconnects propulsion. On touchscreens, clutch, shifter and accelerator use independent pointer contacts, so they can be operated at the same time. Keyboard: Shift clutch, W accelerate, Space brake, S start, A/D steer. Press G to enable optional automatic gears; U/J/K then select D/N/R. Press Q while stopped to switch to optional authentic paddles; Page Up/Page Down shift, with N/R available.
- **Track map:** tap the mini-map to expand it. While expanded, use only the **×** button in its top-right corner to return to the mini-map; tapping the map itself does not close it.
- **Test card:** opens the car-free Track Components Viewer (4 straights, 112 curve presets, a start/finish section).

## Multiplayer room flow

- Open **Multiplayer** and choose **Create room** or **Join room**.
- The host selects a generated circuit length (1–20 km), creates the room, and shares the displayed code. Create Room opens a separate lobby—not the race. The lobby shows the live number/list of connected drivers (up to four); after everyone has loaded and received a grid slot, the host presses **Start Game** to move all clients to the starting grid.
- Guests enter only the room code on the Join screen. Their device generates the host's exact circuit from the shared seed before being marked ready.
- After each driver spawns, the driving dock is reduced to the clutch and Start Engine (S) action. Starting the engine changes that action to Ready; the complete driving controls return on the synchronized green light.
- The host selects the total race distance in laps (1–20). The lap count is shared with every joining driver and shown in the race HUD.
- Every driver, including the host, presses **Ready**. A race requires at least two connected drivers and will not start until every connected driver is ready. A driver can start and rev the engine while waiting, but the car remains locked in its grid slot.
- When everyone is ready, the host synchronizes a three-second traffic-light sequence to the room: red (left-side view of the player's car), yellow (cockpit view), then green (third-person chase view). The car becomes movable exactly when the green light appears.
- The live lap counter tracks progress around the generated circuit. Completing the selected number of laps marks the driver finished and stops their car.
- The host receives grid slot 1; the host assigns each joining driver the next free unique slot. Four cars use a two-column, two-row starting grid so no two players share a spawn point.
- Each car uses a tapered, model-specific top-view collision outline. Swept movement checks prevent cars passing through one another while avoiding false collisions from the empty corners of a rectangular hitbox.
- Multiplayer racing ranks every driver by distance actually travelled along the generated circuit. Progress is unwrapped across the start/finish line and synced in car snapshots, so all clients can show the same live 1st–4th order in the speed/gear HUD.
- Finish times are measured from the synchronized green-light start. Each driver's first valid finish time is stored in their replicated room profile, so every client receives the same immutable result rather than timing based on when a finish notification happens to arrive.
- Once every driver who was on the starting grid has either finished or disconnected, all connected clients automatically display the same official classification, sorted by elapsed finish time. The table shows position, driver name, car, finish time and status; a disconnected driver is shown as DNF. A **View Race Results** control reopens the classification after it is dismissed. A driver who finished and then disconnects retains their recorded result.
- The four grid slots assign consistent colours (red, cyan, yellow and violet). Those colours appear in the room roster, above each car, and on the mini/full track map.
- The hidden 3D physics, audio and WebGL loop is idled while the multiplayer lobby is open, then resumes when driving starts. Player roster rendering is only refreshed when profiles change.
- Multiplayer race starts use protocol v4 so every driver must use the same updated build. Multiplayer uses Trystero/WebRTC peer connections. Serve the project over **HTTPS** (or `localhost` while developing); `file://` and insecure HTTP hosting are not supported.

Stage 11 adds optional endurance features for solo driving through `engine/physics/endurance.js` and `engine/physics/pit-stop.js`. The feature is disabled by default and does not run in multiplayer. When enabled, each of the four tyres has its own compound, wear, temperature, pressure and impact-damage state. Tyre compound, temperature, pressure, wear, road wetness and tyre damage feed the force-based tyre friction limit. Temperature and wear advance deterministically from the production tyre solver's slip-work, ground-relative wheel travel and cooling; no random grip degradation is used. Available compounds are Soft, Medium, Hard, Intermediate and Wet.

Fuel is consumed from the powertrain's measured combustion power and engine idle state, not from a preset speed drain. Each car has its own estimated tank capacity, fuel density, consumption calibration, reserve and refuelling rate in its `physics-config.js`. Fuel availability gates combustion torque; running out of fuel stops the engine after the existing starvation interval and prevents a restart until refuelled. The compact endurance HUD shows fuel, a consumption-derived range estimate, tyre wear/compound/temperature/pressure and pit status. Settings → Endurance Racing controls enablement, starting fuel, tyre compound and which pit services are requested. Preferences are saved locally.

The solo pit lane is generated at runtime from a suitable straight section of the active generated route. Its lane markings and box are display-only scene geometry and do not alter the generated route, deterministic seed, layout fingerprint or multiplayer protocol. Call PIT, follow the marked lane under its 60 km/h speed limit, stop in the outlined box and hold position for the selected services: refuelling, a four-tyre replacement and collision-damage repair. After service completion, drive through the lane exit to return to the circuit. Routes without a safe pit-lane segment report pit service unavailable. Vehicle fuel capacities, BSFC values, compound grip/wear properties, pressure targets and pit timings are explicit simulator estimates rather than OEM endurance homologation data. See `docs/physics-stage-11-test-report.md` and `docs/physics-stage-11-change-summary.md`.


Stage 12 improves the existing audio, cockpit and rendering pipeline rather than replacing it. `engine/audio-physics.js` converts the live four-wheel solver, powertrain, brake, suspension and aerodynamic state into bounded audio controls. Engine RPM/load cross-fades between the selected car's own engine loops; throttle, gear changes, engine braking, brake heat, ABS, tyre slip, wheelspin, suspension movement and impact events drive their corresponding sounds. The sound loader loads clips only from the selected vehicle's manifest. The Porsche pack does not contain aero or tyre-squeal recordings, so it uses low-level procedural wind/tyre/rolling layers for those missing channels instead of borrowing Ferrari V12-era recordings. Ferrari retains its own V12 clips and receives a subtle procedural HY-KERS whine only when the powertrain reports actual motor torque/power or regeneration. This electric tone is a simulator synthesis, not a factory recording.

The existing cockpit camera and mirror placements are retained. The existing dashboard now adds ABS, traction-control, stability, brake-temperature, estimated engine-temperature and damage warnings on the current instrument canvas. Headlight and brake-light emissive effects are bound to matching nodes in each original GLB. The Porsche GLB contains a `WIPER` hierarchy which is animated through a reversible pivot; the Ferrari GLB has no wiper hierarchy, and neither GLB exposes a separate turn-signal indicator node, so no turn-signal parts are invented. Headlights and Porsche wipers are controlled in Settings → Cockpit & driver feedback. Feedback intensity adjusts screen vibration; mobile haptics are a separate option and are only called on supported touch devices. Kerb entry, suspension impacts, wheelspin, wheel lock and collisions use the existing feedback path.

Engine-temperature warnings use `engine/physics/engine-thermal.js`; its thermal capacity, heat and cooling constants are explicitly labelled simulator estimates, not OEM coolant-temperature data. Vehicle scene templates are cached after GLB parsing and cloned for reuse; shared geometry/material/texture ownership is tracked so disposing the active car does not dispose cached resources. The cache retains two parsed vehicle templates on desktop and one on touch devices. Mobile cockpit mirror captures use 128 px targets (256 px desktop), and the existing mirror update staggering and adaptive render-resolution system are preserved. Repeated track components already use `THREE.InstancedMesh`; this stage leaves their geometry and the existing multiplayer lobby-idle behaviour unchanged. The fixed 120 Hz physics solver and existing PC/mobile input bindings are not replaced.

See `docs/physics-stage-12-test-report.md` and `docs/physics-stage-12-change-summary.md`. Static and automated tests validate the physics signal mapping, car-specific audio manifests and original GLB node support. Interactive browser audio balance, wiper motion, actual headlights, PC driving, mobile haptics and multiplayer runtime still require manual testing on target devices; these are not claimed as browser-verified in the Stage 12 report.

### Camera shortcuts

- Tab: Reset the camera to the default chase view while driving.
- Ctrl+Tab: Open Settings.
