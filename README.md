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
│   │   ├── js/                   config.js, vehicle.js (wheel rig), audio-manifest.js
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
├── engine/                       game-engine.js, multiplayer.js, race-positions.js, audio-manifest.js, create-clip-manifest.js
├── docs/                         map.md, deployment.md, asset-sources.json
└── tools/                        optimize_glb.py
```

## Where to make changes

| Task | Location |
| --- | --- |
| Car model / wheels / cockpit rig | `cars/<car>/model/`, `cars/<car>/js/vehicle.js` |
| Car audio clips | `cars/<car>/audio/` + key list in `cars/<car>/js/audio-manifest.js` |
| Add a car | new `cars/<id>/` folder (js, model, audio), then register in `cars/registry.js` and `engine/audio-manifest.js` |
| Home screen, settings, UI text | `ui/js/markup.js` |
| UI behaviour and startup | `ui/js/main.js` |
| Physics, camera, cockpit, engine sound | `engine/game-engine.js` |
| Multiplayer | `engine/multiplayer.js` |
| Map, minimap, generated circuits | `map/` (guide: `docs/map.md`) |
| Styling | `ui/css/` (`main.css` only imports the others, in cascade order) |

## Run

Serve the folder with any static web server (not `file://`), for example `python3 -m http.server`. Three.js and Trystero load from CDNs, so an internet connection is required. Deployment notes: `docs/deployment.md`.

## Conventions

- Files and folders are lowercase kebab-case; audio clip *keys* in the manifests keep their original names (the engine looks clips up by key).
- All asset URLs are relative to `index.html` (e.g. `./cars/ferrari/audio/...`), except map assets, which resolve from their module with `import.meta.url`.

## Asset optimisation

`tools/optimize_glb.py <in.glb> <out.glb>` strips UV sets no material reads, drops tangents when no normal map exists, converts 32-bit to 16-bit indices where possible, and re-encodes textures (lossless PNG reduction; high-quality JPEG for large opaque base-colour maps). Geometry that is kept is bit-identical.
Audio clips are mono MP3 at 112 kbps.

## Gameplay notes

- **Cockpit camera:** drag the 3D view to look around; arrow keys and Settings → Camera fine-tune it. The view is saved per car on the current device.
- **Driving:** hold the clutch to start; select a gear, then release the clutch gradually while applying throttle. Keyboard: Shift/C clutch, W accelerator, S start/brake, A/D steer, 1–6/R/N gears.
- **Test card:** opens the car-free Track Components Viewer (4 straights, 112 curve presets, a start/finish section).

## Multiplayer room flow

- Open **Multiplayer** and choose **Create room** or **Join room**.
- The host selects a generated circuit length (1–20 km), creates the room, and shares the displayed code. The lobby shows the number of connected drivers (up to four).
- Guests enter only the room code on the Join screen. Their device generates the host's exact circuit from the shared seed before being marked ready.
- The host selects the total race distance in laps (1–20). The lap count is shared with every joining driver and shown in the race HUD.
- Every driver, including the host, presses **Ready**. A race requires at least two connected drivers and will not start until every connected driver is ready. A driver can start and rev the engine while waiting, but the car remains locked in its grid slot.
- When everyone is ready, the host synchronizes a three-second traffic-light sequence to the room: red (left-side view of the player's car), yellow (cockpit view), then green (third-person chase view). The car becomes movable exactly when the green light appears.
- The live lap counter tracks progress around the generated circuit. Completing the selected number of laps marks the driver finished and stops their car.
- The host receives grid slot 1; the host assigns each joining driver the next free unique slot. Four cars use a two-column, two-row starting grid so no two players share a spawn point.
- Each car uses a tapered, model-specific top-view collision outline. Swept movement checks prevent cars passing through one another while avoiding false collisions from the empty corners of a rectangular hitbox.
- Multiplayer racing ranks every driver by distance actually travelled along the generated circuit. Progress is unwrapped across the start/finish line and synced in car snapshots, so all clients can show the same live 1st–4th order in the speed/gear HUD.
- The four grid slots assign consistent colours (red, cyan, yellow and violet). Those colours appear in the room roster, above each car, and on the mini/full track map.
- The hidden 3D physics, audio and WebGL loop is idled while the multiplayer lobby is open, then resumes when driving starts. Player roster rendering is only refreshed when profiles change.
- Multiplayer race starts use protocol v4 so every driver must use the same updated build. Multiplayer uses Trystero/WebRTC peer connections. Serve the project over **HTTPS** (or `localhost` while developing); `file://` and insecure HTTP hosting are not supported.
