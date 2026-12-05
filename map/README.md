# Map System

All map-related runtime code, map-specific styles, and map-owned 3D/texture assets live in this folder. The rest of the application imports from these stable locations; map implementation details should not be placed back under `js/`, `css/`, or a generic root asset directory.

## Folder structure

```text
map/
├── core/
│   ├── circuit-map-data.js          Fixed-circuit route data, frames, corners and constraints
│   ├── track-component-geometry.js  Shared module geometry, connections and road alignment
│   └── track-component-collision.js OBB collision registry and spatial broad phase
├── generation/
│   ├── random-track-layout.js       Seeded, validated modular route planning
│   └── random-track-generator.js    3D assembly of generated circuits
├── rendering/
│   ├── circuit-map.js               Original fixed-world 3D scene and shared asset cache
│   ├── track-components.js          Reusable straight, curve and start/finish modules
│   └── track-components-viewer.js   Car-free component inspection environment
├── navigation/
│   └── minimap.js                   Nearby GPS dial, full-lap map and route projection
├── assets/
│   ├── club-circuit/                Shared source GLBs used by the original circuit
│   └── track-components/            Barricade model, zebra texture and asset manifest
├── styles/
│   └── track-components.css         Component-viewer-only styles
├── manifest.json                    Folder ownership and runtime entry-point index
└── README.md                        This guide
```

## Runtime entry points

- `rendering/circuit-map.js` exports `loadCircuitMap(scene, THREE)` for the original Open World map. It owns one cached circuit asset bundle and shares the traffic-signal GLB with modular components.
- `generation/random-track-generator.js` exports `createRandomCircuitMap(scene, THREE, lengthKm, options)` for 1–20 km generated circuits.
- `rendering/track-components.js` exports `createTrackComponent(spec)` and `attachTrackComponentAfter(...)` for reusable road modules.
- `rendering/track-components-viewer.js` exports `initTrackComponentsViewer(root)` for the car-free Test environment. The viewer is loaded dynamically by the Home/Test UI.
- `navigation/minimap.js` exports `initTrackMap(...)` and the route helpers used by the driving HUD.
- `core/track-component-geometry.js` is the shared source of truth for road dimensions, connection poses, horizontal road-alignment samples and chainage.
- `core/track-component-collision.js` owns modular roadside collider registration and spatial lookup.

The application shell only imports map entry points. The car/physics module does not own map-generation algorithms, map assets, or minimap drawing logic.

## Coordinate and data contracts

All dimensions are in metres. Modular components use local `+Z` as entry-to-exit, `+Y` as up, and `X/Z` as the horizontal map plane. The horizontal road-alignment object is non-rendering and is the authoritative geometry source for map navigation. It carries world-space points, chainage, tangent/heading, curvature, road width, and open/closed state.

Map communication uses these window events:

- `simulator:map-generated`: publishes the active map's alignment, optional corner metadata, start pose and spawn data.
- `simulator:player-position`: publishes `{ x, z, heading, speed }` during driving.
- `simulator:remote-positions`: publishes remote driver positions for map markers.

The minimap consumes the active map's `roadAlignment` first and falls back to legacy `centerline`, `path`, or `route` payloads only for compatibility. Do not maintain a second hand-drawn route for either map view.

## Geometry and module rules

- Asphalt width: 10 m.
- Gravel runoff: 6.5 m per side.
- Barricade upright-panel reference offset: 11.7 m from the road centreline.
- Straight modules: 20, 40, 60 and 80 m.
- Curves: 8 centreline-radius presets × 7 angle presets × 2 turn directions (112 preset variants), with custom radius/angle support.
- Start/finish base module: 60 m, two zebra-style crossing markings and paired signal gantries.
- All module types expose matching entry/exit connection poses and road-alignment data.

The original fixed circuit and generated circuits use the same shared road assets and alignment contract. Curved road, runoff and barricade placement are derived from analytic circular-arc geometry; they must not be replaced with rotated straight-road meshes.

## Asset ownership and loading

- `assets/club-circuit/` contains the road pack, gravel material, barrier source, traffic-signal GLB and road-decals source for the original circuit.
- `assets/track-components/` contains the reduced modern barricade model, the extracted zebra-stripe texture and `asset-selection.json` documenting source-asset selection.
- The circuit GLB bundle is parsed once and cached. The traffic signal is shared between original-circuit rendering and the start/finish module.
- The component viewer builds only the selected preview module; it does not create all 117 modules at once.
- Stadium seating is intentionally absent from all active maps and component previews.

Keep map assets in these folders. Do not duplicate them under root `assets/` or import the entire source decal/road packs when a specific extracted resource is sufficient.

## Styles

`styles/track-components.css` is imported by `css/ui.css`. Keep component viewer selectors in this map-owned stylesheet. General simulator, menu, driving and responsive styles remain under root `css/`.

## Maintenance

Keep each new map feature in its matching subfolder, keep map-owned assets under `map/assets/`, and update `map/manifest.json` and this guide when ownership or entry points change. Only the application entry point(s) in `js/` should need a new import when exposing a map feature to the rest of the game. Development-only regression tests are intentionally excluded from the distributable game package.

## Multiplayer deterministic generation

`createRandomCircuitMap(scene, THREE, lengthKm, { seed, onProgress })` accepts an explicit unsigned 32-bit `seed`. Multiplayer room hosts publish the selected map type, length, seed and geometry-aware layout fingerprint; joining clients use those exact values to rebuild the same modules, collisions and road alignment locally. Track snapshots are gated until each client has finished world preparation. All players must use the same multiplayer protocol build.
