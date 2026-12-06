# Generated Map System

The game has one playable map system: seeded, closed racing circuits generated from 1–20 km. The former fixed 2.24 km circuit and its selectable Open World mode have been removed. Solo driving and multiplayer both use the same generated-map implementation.

## Folder structure

```text
map/js/
├── core/
│   ├── track-component-geometry.js   Shared dimensions, connections and road alignment
│   └── track-component-collision.js  Modular roadside collision registry
├── generation/
│   ├── random-track-layout.js        Seeded, validated 1–20 km route planning
│   └── random-track-generator.js     3D assembly of generated circuits
├── rendering/
│   ├── track-assets.js               Cached start/finish traffic-signal asset loader
│   ├── track-components.js           Reusable straight, curve and start/finish modules
│   └── track-components-viewer.js    Car-free component inspection environment
└── navigation/
    └── minimap.js                    Nearby dial, full-lap map and route projection

map/assets/track-components/
├── modular-road-pack.glb
├── gravel-road.glb
├── modern-concert-barricade.glb
├── traffic-signal.glb
└── zebra-crossing-stripes.png
```

## Runtime entry points

- `map/js/generation/random-track-generator.js` exports `createRandomCircuitMap(scene, THREE, lengthKm, options)` for generated circuits between 1 km and 20 km.
- `map/js/generation/random-track-layout.js` creates deterministic, validated layouts from an optional unsigned 32-bit seed.
- `map/js/rendering/track-components.js` exports the reusable module builder and attaches each generated module to the previous module's exit pose.
- `map/js/rendering/track-assets.js` loads and caches the start/finish traffic-signal GLB.
- `map/js/rendering/track-components-viewer.js` provides the car-free module inspection environment.
- `map/js/navigation/minimap.js` consumes the active generated map alignment for the driving HUD.
- `map/js/core/track-component-geometry.js` is the shared source of truth for road dimensions, connection poses, horizontal alignment and chainage.
- `map/js/core/track-component-collision.js` owns modular roadside collider registration and spatial lookup.

The application imports only the generated-map entry point. There is no fixed-map renderer, fixed route data, fixed-map fallback, or legacy map choice in solo or multiplayer driving.

## Coordinate and data contracts

All dimensions are in metres. Modular components use local `+Z` as entry-to-exit, `+Y` as up, and `X/Z` as the horizontal map plane. The horizontal road-alignment object is the authoritative geometry source for map navigation. It carries world-space points, chainage, tangent/heading, curvature, road width and open/closed state.

Map communication uses these window events:

- `simulator:map-generated` publishes the active generated map alignment, corner metadata, start pose and spawn data.
- `simulator:player-position` publishes `{ x, z, heading, speed }` during driving.
- `simulator:remote-positions` publishes remote driver positions for map markers.

The minimap consumes the active map's `roadAlignment`; it does not maintain a separate hand-drawn route.

## Geometry and module rules

- Asphalt width: 10 m.
- Gravel runoff: 6.5 m per side.
- Barricade upright-panel reference offset: 11.7 m from the road centreline.
- Straight modules: 20, 40, 60 and 80 m.
- Curves: 8 centreline-radius presets × 7 angle presets × 2 turn directions, with custom radius/angle support.
- Start/finish base module: 60 m, two zebra-style crossing markings and paired signal gantries.
- Every module exposes matching entry/exit connection poses and road-alignment data.

Curved road, runoff and barricade placement are derived from analytic circular-arc geometry; do not approximate curves using rotated straight-road meshes.

## Asset ownership

All active map assets live in `map/assets/track-components/`. The generated circuit and the component viewer use the same modular asphalt, gravel, barricade, traffic-signal and zebra-crossing assets. No fixed-circuit GLBs or legacy `club-circuit/` asset directory is retained.

## Multiplayer deterministic generation

`createRandomCircuitMap(scene, THREE, lengthKm, { seed, onProgress })` accepts an explicit unsigned 32-bit seed. The host publishes the selected length, seed and geometry-aware layout fingerprint. Joining clients rebuild the same modules, collisions and road alignment locally. Track snapshots remain gated until each client has completed world preparation. Multiplayer uses world protocol 2; all players must use the same game build.
