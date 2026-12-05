# Ferrari × Porsche Driving Simulator — modular project

## Project layout

```text
Ferrari_Porsche_Driving_Simulator/
├── index.html                    Main page and import map
├── cars/                         Ferrari/Porsche models, vehicle rigs and audio
├── js/
│   ├── ui.js                     UI behavior and boot sequence
│   ├── ui/markup.js              HTML markup and shared icons
│   ├── cars/registry.js          Available-car registry
│   └── engine/                   Shared driving physics, camera and multiplayer
├── map/                          All map code, map-owned assets and map styles
│   ├── core/                     Geometry, road alignment and collision contracts
│   ├── generation/               Random circuit planning and assembly
│   ├── rendering/                Original world and modular track rendering
│   ├── navigation/               Minimap and full-lap navigation
│   ├── assets/                   Club-circuit and track-component assets
│   ├── styles/                   Track-component viewer styles
│   ├── manifest.json             Map entry-point and ownership index
│   └── README.md                 Map architecture and developer guide
├── css/                          General simulator styles
└── audio/                        Shared audio manifest
```

## Where to make changes

- **Ferrari model/audio/wheels:** `cars/ferrari/`
- **Porsche model/audio/wheels:** `cars/porsche/`
- **Add or register another car:** create its car folder, then update `js/cars/registry.js` and the two audio registry files as needed.
- **Home screen, settings sheet and UI text:** `js/ui/markup.js`
- **UI interactions and startup:** `js/ui.js`
- **Generated-route minimap:** `map/navigation/minimap.js` (consumes the active world's hidden road-alignment samples and live player-position events; `centerline` is fallback-only)
- **Driving physics, camera, cockpit and engine simulation:** `js/engine/game-engine.js`
- **Replacement map integration notes:** `map/README.md`
- **Multiplayer:** `js/engine/multiplayer.js`
- **Visual styling:** edit the relevant file in `css/`; `css/ui.css` only imports them in cascade order.

## Run

Run the folder through a local web server (not by opening `index.html` directly with `file://`). The Three.js modules are loaded from the CDN specified by the import map in `index.html`, so an internet connection is required.

## Important

The shared driving engine remains a single module because the simulation state, physics, animation loop, camera and cockpit systems are tightly connected. The vehicle-specific configuration and wheel rig logic are separated into each car's folder, and the UI and styling are split into maintainable files. This keeps the project modular without spreading closely related logic across many tiny files.

## Map

The simulator loads a fixed ~2.24 km F1-style 3D circuit assembled from the supplied road, gravel, guardrail, traffic-signal and road-sign GLB assets: a long start straight with zebra crossing, grid and signal gantry, a mix of left and right corners with turn arrows, kerbs, gravel run-off, guardrails and modern trackside barricades; audience seating has been removed for performance. See `map/README.md` for asset and collision details.

## Modular track component library

The Home screen's **Test** card opens the standalone **Track Components Viewer**. It is a car-free inspection environment with its own orbit, pan and zoom camera; it does not enter driving mode. Browse four straight lengths, all 112 radius/angle/left-right curve presets, and a 60 m start/finish section. Each module contains a 10 m asphalt road, visually matching 6.5 m gravel run-off on both sides, and the modern concert barricade at both runoff boundaries. Seating is intentionally omitted from every map and module to reduce GPU memory and rendering cost. The start/finish section adds zebra-style crossings near both ends and paired overhead traffic-signal gantries above its start crossing. In the Start / finish viewer tab, a Traffic Light Test selector switches the top red, middle yellow, bottom green, all three, or off across every signal head. Road, gravel, barricade and start/finish markings follow the module geometry, and every module exposes entry/exit connection poses for later circuit assembly.

Every component contains asphalt, matching gravel run-off and the supplied modern concert barricade (10 m road, 6.5 m gravel per side). No stadium seating assets are loaded in the viewer, original map or generated maps. Implementation notes and the shared geometry contract are documented in `map/README.md`.

## First-person cockpit camera
- In first-person view, drag the 3D driving view to look left/right/up/down. Arrow keys and the directional controls under Settings → Camera provide fine adjustments.
- The camera view is saved independently for the Ferrari and Porsche on the current device. It stays where set instead of recentering automatically.
- Use **Save cockpit view** to confirm the current angle or **Reset saved view** to restore the car's optimized default. The first-person dashboard shows live speed, RPM, gear and engine state for both cars.
- In first-person view, touch/drag the visible 3D steering wheel itself to steer. The Ferrari uses the wheel geometry extracted from its original interior mesh; the Porsche uses its named `STEER_HR` model assembly. The wheel is ray-hit-tested through the current camera, so its clickable area moves with left/right/up/down driver-look changes. The separate HTML steering-wheel overlay is hidden when a usable model wheel is available and remains as a fallback otherwise.


## Live track map and settings access

During a driving session, the top-right control is a round GPS-style dial centred on the player and rotated so the car always points up. It shows the road ahead with a glowing cyan route, a compass "N" that moves around the ring, the distance and direction of the next turn, lap progress, and other drivers as red dots (pinned to the rim when off the dial). Tap it to expand the full lap: a clean north-up outline with numbered turns, the start/finish line, your yellow marker and the route ahead. Tap again to return. Press and hold the mini-map for two seconds to open the settings sheet. A long press on the expanded full map does not open Settings; return to the mini-map first.

Both views share one palette (dark glass, white outline, cyan route, yellow player) and read the active map's world-space centreline, so they are not tied to the Club Circuit drawing. See `map/README.md` for the map event contract.


## Modular component collision shapes

Each built component carries narrow collision descriptors in its local module coordinates. The modern barricade collider is measured from the supplied GLB’s transparent upright panel mesh only (4 cm thickness); the wider frame/footplate and projecting striped ground foot are intentionally excluded. Start/finish modules additionally contain separate measured boxes for both traffic-signal support poles, overhead bars and three lamp housings per gantry. Traffic signal colliders retain their actual vertical ranges, so a normal-height road car can pass under an overhead beam while still colliding with a grounded support pole. The vehicle resolver uses an oriented rectangular footprint and swept movement sampling to reduce high-speed tunnelling; it adds only a 1.5 cm contact margin.

Use `createTrackComponent(spec, { registerForDriving: true })` for a module that has been placed into a driveable assembled track. The component unregisters itself on `dispose()`. The driving loop checks the shared collision registry. The car-free Track Components Viewer does not register preview modules for driving; its always-available **Show hitboxes (red)** switch displays the same collision volumes for straight, curved and start/finish modules.


## Mobile performance update

Audience seating is removed from all active maps and component previews. Generated-track collision checks use a cached spatial grid instead of scanning every roadside object on each physics frame. Mobile rendering uses a lower adaptive drawing-buffer resolution with MSAA disabled, static map guardrail/marking draw calls are reduced, and HUD/player-map DOM updates are rate-limited. The Porsche model’s oversized 4K texture was reduced to 2K while retaining the model and material bindings.

### Start-grid spawn position

The fixed and generated circuits share `START_GRID_SPAWN_DISTANCE` (3.2 m) as the vehicle-centre offset behind the painted start/finish crossing. This leaves approximately 0.85 m between the front bumper of the 4.7 m Ferrari and the crossing line. For generated circuits, the spawn calculation also adds the actual start crossing inset measured from the start/finish module's entry seam. Initial car placement and vehicle reset/respawn both consume the active map's `spawn` value, so the position remains consistent for both Open World choices.


## PC keyboard controls

The default PC layout is configurable from **Settings → PC Controls**. Hold the mini-map button for two seconds to open Settings; holding the expanded full map does not open Settings. Bindings are stored in browser local storage on the current device. All listed actions can be rebound, and duplicate keys are prevented.

| Key | Action |
|---|---|
| W / A / D / Space | Accelerate / steer / brake |
| S (hold) | Clutch / shift modifier |
| 0 / N / 1–6 | Reverse / neutral / forward gears |
| E (hold clutch) | Start engine |
| G | Toggle automatic gearbox |
| U / J / K | Automatic Drive / Neutral / Reverse |
| P / T / M | Reset car / toggle tilt steering / sound |
| V / I / B | 3rd-person / cockpit / top-down camera |
| O / C | Camera auto-rotate / reset camera |
| [ / ] | Rotate camera left / right |
| = / - | Camera zoom in / out |
| Numpad 8 / 2 / 4 / 6 | Look up / down / left / right in cockpit view |
| Numpad 5 / 0 | Save / reset saved cockpit view |
| F / H / X | Toggle mini-map/full map / show-hide driving controls / fullscreen |
| Y | Open / close multiplayer room panel |

Hold the clutch key while pressing 0–6 to change manual gears. The engine-start key is E by default and requires the clutch to be held. Automatic range shortcuts also switch automatic mode on before selecting D, N or R; direction changes remain protected by the low-speed gearbox check. Arrow keys remain available as alternate driving and cockpit-look controls. Use **Reset defaults** to restore the default layout.

## Multiplayer world synchronization

- The room host selects the original Open World or a 1–20 km random circuit before creating the room.
- Random rooms share a versioned seed, length and geometry-aware layout fingerprint with every joining player; each client deterministically rebuilds the same modular circuit locally, including asphalt, gravel, barricades, start/finish markings, traffic lights, collision shapes and road alignment for its minimap.
- Late joiners receive the current host world configuration. Car-state sending and receiving remain paused until each device has finished preparing that world, preventing cars from appearing against an unbuilt/different map.
- Multiplayer spawn offsets are aligned to the active road's forward/right axes, so the start grid remains on the asphalt even when its entry heading is rotated.
- The multiplayer room protocol uses a new version. Every participant must run this updated ZIP; clients from older multiplayer builds will not see or join these rooms.
