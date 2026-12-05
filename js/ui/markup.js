/* ==========================================================================
   Ferrari × Porsche Driving Simulator — interface layer
   --------------------------------------------------------------------------
   Builds the whole UI, wires up interface-only behaviour (settings sheet,
   car picker, collapsible controls, live HUD mirroring) and then boots the
   game engine in ../engine/game-engine.js, which finds its elements by id.

   IMPORTANT: the engine looks elements up by id / a few class names
   (.app .stage .status .pedal-column .control-caption [data-game-mode]).
   Keep those when restyling or moving things around.
   ========================================================================== */

const ico = (d, extra = '') =>
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

const ICON = {
  back: ico('<path d="M15 18l-6-6 6-6"/>'),
  close: ico('<path d="M18 6L6 18M6 6l12 12"/>'),
  chevron: ico('<path d="M6 9l6 6 6-6"/>'),
  expand: ico('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>'),
  rotL: ico('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  rotR: ico('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'),
  zoomIn: ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>'),
  zoomOut: ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>'),
  flag: ico('<path d="M4 22V4M4 4h13l-2.5 4L17 12H4"/>'),
  radio: ico('<circle cx="12" cy="12" r="2"/><path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  gauge: ico('<path d="M12 14l4-4"/><path d="M3.3 18a10 10 0 1 1 17.4 0"/>'),
  compass: ico('<circle cx="12" cy="12" r="10"/><path d="M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z"/>'),
  users: ico('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
  arrow: ico('<path d="M7 17L17 7M8 7h9v9"/>'),
  power: ico('<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>')
};

export const appMarkup = `
<div class="app" data-mode="menu" data-car="laferrari" data-camera="third-person">

  <!-- ===================== HOME / MODE SELECT ===================== -->
  <section class="home" id="modeHome" aria-label="Choose a driving mode">
    <div class="home-inner">
      <header class="home-top">
        <div class="logo">
          <span class="logo-mark" aria-hidden="true">FP</span>
          <span class="logo-text"><span class="logo-name">Ferrari <i>×</i> Porsche</span><small>Driving Simulator</small></span>
        </div>
        <div class="home-load" id="homeLoad" data-state="loading" role="status">
          <i class="home-load-dot"></i><span id="homeLoadText">Loading car…</span>
          <span class="home-load-bar"><i id="homeLoadBar"></i></span>
        </div>
      </header>

      <div class="home-hero">
        <p class="eyebrow"><i></i> Real-time 3D · Manual gearbox</p>
        <h2>Drive without <em>limits.</em></h2>
        <p class="lede">Pick a car, choose how you want to drive, and take control of every pedal and gear.</p>

        <div class="car-pick" role="radiogroup" aria-label="Choose your car">
          <button class="car-chip" type="button" role="radio" aria-checked="true" data-car-pick="laferrari">
            <span class="swatch swatch-f" aria-hidden="true"></span>
            <span class="car-chip-text"><b>LaFerrari</b><small>Ferrari · Hypercar</small></span>
          </button>
          <button class="car-chip" type="button" role="radio" aria-checked="false" data-car-pick="porsche992">
            <span class="swatch swatch-p" aria-hidden="true"></span>
            <span class="car-chip-text"><b>911 GT3 R</b><small>Porsche · 992 racecar</small></span>
          </button>
        </div>
      </div>

      <div class="mode-grid" id="modeGrid">
        <button class="mode-card" type="button" data-game-mode="open-world">
          <span class="mode-badge">Quick start</span>
          <span class="mode-icon">${ICON.compass}</span>
          <span class="mode-body">
            <strong>Open World</strong>
            <span class="mode-desc">No timer, no pressure. Explore freely with full manual gearbox, steering and pedals.</span>
            <span class="mode-tags"><i>Free drive</i><i>Manual gears</i><i>Camera views</i></span>
          </span>
          <span class="mode-go" aria-hidden="true">${ICON.arrow}</span>
        </button>

        <button class="mode-card" type="button" data-track-components>
          <span class="mode-icon">${ICON.gauge}</span>
          <span class="mode-body">
            <strong>Track Components</strong>
            <span class="mode-desc">Inspect reusable straight, curved and start/finish track modules in a dedicated car-free 3D viewer.</span>
            <span class="mode-tags"><i>Straight tracks</i><i>Left / right curves</i><i>Start / finish</i></span>
          </span>
          <span class="mode-go" aria-hidden="true">${ICON.arrow}</span>
        </button>

        <button class="mode-card" type="button" data-game-mode="multiplayer">
          <span class="mode-icon">${ICON.users}</span>
          <span class="mode-body">
            <strong>Multiplayer</strong>
            <span class="mode-desc">Create a room or join a friend. Drive together with live positions and synced vehicles.</span>
            <span class="mode-tags"><i>Online rooms</i><i>Live drivers</i><i>Vehicle sync</i></span>
          </span>
          <span class="mode-go" aria-hidden="true">${ICON.arrow}</span>
        </button>
      </div>

      <section class="world-picker" id="worldPicker" aria-label="Choose open world map" hidden>
        <header class="world-picker-head">
          <div>
            <p class="eyebrow"><i></i> OPEN WORLD SETUP</p>
            <h2>Choose your <em>world.</em></h2>
            <p class="world-picker-copy">Keep exploring the existing map or build a fresh closed racing circuit.</p>
          </div>
          <button id="worldPickerBack" class="btn btn-ghost btn-sm" type="button">${ICON.back}<span>Back</span></button>
        </header>
        <div class="world-choice-grid">
          <button id="useOriginalWorld" class="world-choice" type="button">
            <span class="world-choice-kicker">EXISTING MAP</span>
            <strong>Original Open World</strong>
            <span>Load the current open-world map exactly as it is. Nothing is removed or replaced.</span>
            <i>Use original map ${ICON.arrow}</i>
          </button>
          <div class="world-choice world-choice-random">
            <span class="world-choice-kicker">NEW CIRCUIT</span>
            <strong>Random Track World</strong>
            <span>Generate a connected, closed circuit with straights, radius-based turns and one lap start/finish line.</span>
            <label for="randomTrackLength">Track length</label>
            <select id="randomTrackLength" class="input" aria-label="Random track length in kilometres">
              ${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 4 ? ' selected' : ''}>${index + 1} km</option>`).join('')}
            </select>
            <button id="generateRandomWorld" class="btn btn-primary btn-block" type="button">Generate &amp; drive ${ICON.arrow}</button>
          </div>
        </div>
        <p class="world-picker-error" id="worldPickerError" role="alert" hidden></p>
        <p class="world-picker-note">The live minimap layout is intentionally unchanged in this stage.</p>
      </section>

      <footer class="home-foot">
        <span><kbd>W</kbd> accelerate · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>S</kbd> clutch/shift · <kbd>SPACE</kbd> brake · <kbd>0</kbd> reverse · <kbd>1</kbd>–<kbd>6</kbd> gears</span>
        <span>Touch devices get a steering wheel, tilt option, gearbox and pedals</span>
      </footer>
    </div>
  </section>

  <!-- ===================== MINIMAL TOP BAR ===================== -->
  <header class="topbar">
    <button id="trackMapToggle" class="track-map-control" type="button" aria-expanded="false" aria-controls="trackMapCanvas" aria-label="Live mini-map. Tap to view the full lap, or hold for two seconds to open settings" title="Tap: full map · Hold 2 seconds: settings">
      <span class="track-map-head">
        <span class="track-map-live"><i aria-hidden="true"></i><b id="trackMapTitle">LIVE TRACK</b></span>
        <span class="track-map-mode" id="trackMapMode">NEARBY</span>
      </span>
      <canvas id="trackMapCanvas" aria-hidden="true"></canvas>
      <span class="track-map-foot" id="trackMapFoot">TAP FOR FULL MAP <i aria-hidden="true"></i> HOLD 2S FOR SETTINGS</span>
    </button>
  </header>

  <!-- ===================== STAGE (3D + HUD) ===================== -->
  <main class="game-main">
    <section class="stage" aria-label="Interactive 3D driving simulator">
      <canvas id="carCanvas" aria-label="Interactive 3D car model"></canvas>
      <div class="stage-shade" aria-hidden="true"></div>

      <div class="hud">
        <div class="hud-tl">
          <!-- Speed / gear / rpm -->
          <section class="speedo" aria-label="Speed, gear and engine">
            <div class="speedo-row">
              <div class="speed"><b id="hudSpeed">0</b><span>km/h</span></div>
              <div class="gear" id="hudGear" data-g="N"><small>Gear</small><strong id="gearValue">N</strong></div>
            </div>
            <div class="auto-range-selector" id="autoRangeSelector" role="group" aria-label="Automatic transmission range" hidden>
              <button type="button" data-auto-range="D" aria-label="Select Drive" aria-pressed="true" class="active">D</button>
              <button type="button" data-auto-range="N" aria-label="Select Neutral" aria-pressed="false">N</button>
              <button type="button" data-auto-range="R" aria-label="Select Reverse" aria-pressed="false">R</button>
            </div>
            <div class="rpm">
              <div class="rpm-bar" id="rpmBar" style="--rpm:0"><i></i></div>
              <span class="rpm-text" id="rpmValue">0 RPM</span>
            </div>
            <!-- Original engine readout; mirrored into the big number above -->
            <strong id="speedValue" class="sr-only">0 km/h</strong>
          </section>


        </div>


        <!-- Compact driving guidance stays at the top edge of the viewport. -->
        <div class="hud-center">
          <div class="drive-msg" id="driveMsg" role="status" aria-live="polite"></div>
        </div>
      </div>

      <!-- ===================== ON-SCREEN CONTROLS ===================== -->
      <div class="dock" id="dock">
        <button id="dockToggle" class="dock-toggle" type="button" aria-expanded="true" aria-controls="dockBody" aria-label="Hide on-screen controls" title="Show / hide on-screen controls">${ICON.chevron}</button>
        <div class="dock-body" id="dockBody">

          <div class="pod gear-pod" data-engine-running="false">
            <div class="pod-head"><span>Transmission</span><b>6-speed</b></div>
            <button id="startEngineDriveMode" class="btn btn-primary btn-lg engine-cta" type="button" title="Hold the clutch key while pressing E, or hold the on-screen clutch and tap to start the engine">Start engine (E)</button>
            <div class="gear-box" id="gearBox">
              <svg id="gearGate" viewBox="0 0 210 150" role="slider" aria-label="Gear shifter" tabindex="0">
                <defs>
                  <radialGradient id="knobGrad" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#f4f6f8"/><stop offset="1" stop-color="#7d8590"/></radialGradient>
                </defs>
                <path class="gate-outer" d="M30 34V116M80 34V116M130 34V116M180 75V116M30 75H180"/>
                <path class="gate-inner" d="M30 34V116M80 34V116M130 34V116M180 75V116M30 75H180"/>
                <g class="gate-dots"><circle cx="30" cy="34" r="3"/><circle cx="30" cy="116" r="3"/><circle cx="80" cy="34" r="3"/><circle cx="80" cy="116" r="3"/><circle cx="130" cy="34" r="3"/><circle cx="130" cy="116" r="3"/><circle class="dot-r" cx="180" cy="116" r="3"/></g>
                <g class="gate-labels" text-anchor="middle"><text x="30" y="16">1</text><text x="30" y="144">2</text><text x="80" y="16">3</text><text x="80" y="144">4</text><text x="130" y="16">5</text><text x="130" y="144">6</text><text class="lbl-r" x="180" y="144">R</text></g>
                <g id="gearKnob" transform="translate(105 75)"><circle class="knob" r="13"/><text id="knobLabel" y="4.5" text-anchor="middle">N</text></g>
              </svg>
            </div>
          </div>

          <div class="pod wheel-pod">
            <div class="steering-wheel" id="steeringWheel" role="slider" tabindex="0" aria-label="Steering wheel; rotate around the rim for two turns from full left to full right" aria-valuemin="-360" aria-valuemax="360" aria-valuenow="0">
              <span class="wheel-top-mark"></span><span class="wheel-hub">FP</span>
            </div>
            <div class="pod-caption">Steering · 2 turns</div>
          </div>

          <div class="pod pedals-pod">
            <div class="pod-head"><span>Pedals</span><b>Press &amp; hold</b></div>
            <div class="pedal-row">
              <div class="pedal-column">
                <button class="pedal clutch" id="clutch" type="button" aria-label="Press and hold clutch; slide finger upward to release gradually" aria-pressed="false" style="--clutch:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">CLUTCH</span></button>
                <div class="control-caption">CLUTCH</div>
              </div>
              <div class="pedal-column">
                <button class="pedal brake" id="brake" type="button" aria-label="Hold to brake" aria-pressed="false" style="--brake:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">BRAKE</span></button>
                <div class="control-caption">BRAKE</div>
              </div>
              <div class="pedal-column">
                <button class="pedal accelerator" id="accelerator" type="button" aria-label="Hold to accelerate" aria-pressed="false" style="--throttle:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">ACCEL</span></button>
                <div class="control-caption">ACCEL</div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- ===================== MULTIPLAYER PANEL ===================== -->
      <section id="multiplayerPanel" class="panel" role="dialog" aria-label="Multiplayer room" hidden>
        <header class="panel-head">
          <div><small>Online</small><h2>Multiplayer room</h2></div>
          <button id="mpClose" class="icon-btn" type="button" aria-label="Back to menu or close multiplayer panel">${ICON.close}</button>
        </header>
        <div class="panel-body">
          <p class="fine mp-intro">Create a private room or enter a friend's room code. The host chooses the map; everyone joining builds the same circuit from the host's shared track seed.</p>
          <p id="mpStatus" class="notice">Not connected. Create a room or join with a room code.</p>
          <div class="field"><label for="mpPlayerName">Driver name</label><input id="mpPlayerName" class="input" maxlength="22" value="Driver" autocomplete="nickname" placeholder="Your driver name"></div>
          <div class="mp-world-setup" id="mpWorldSetup">
            <div class="field"><label for="mpWorldChoice">World for this room (host selection)</label><select id="mpWorldChoice" class="input"><option value="original">Original Open World</option><option value="random">Random Racing Circuit</option></select></div>
            <div class="field" id="mpRandomLengthField" hidden><label for="mpRandomTrackLength">Random circuit length</label><select id="mpRandomTrackLength" class="input">${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 4 ? ' selected' : ''}>${index + 1} km</option>`).join('')}</select></div>
            <p class="fine mp-world-note">For random circuits, the host shares one seed and track length. Every player generates the same road, barriers, start line, traffic lights, collisions and minimap alignment locally.</p>
          </div>
          <div class="mp-world-progress" id="mpWorldProgress" hidden>
            <div class="mp-world-progress-head"><strong id="mpWorldProgressTitle">Preparing shared circuit…</strong><span id="mpWorldProgressValue">0%</span></div>
            <div class="mp-world-progress-track"><i id="mpWorldProgressBar"></i></div>
            <small id="mpWorldProgressText">Loading track modules and collision data.</small>
          </div>
          <button id="mpCreateRoom" class="btn btn-primary btn-block" type="button">Create room</button>
          <div class="divider"><span>or join a friend</span></div>
          <div class="field"><label for="mpRoomCode">Room code</label><input id="mpRoomCode" class="input input-code" maxlength="16" autocomplete="off" autocapitalize="characters" placeholder="Enter the host's code"></div>
          <div class="btn-row"><button id="mpJoinRoom" class="btn" type="button">Join room</button><button id="mpCopyInvite" class="btn" type="button" disabled>Copy invite</button></div>
          <div id="mpStats" class="stats-line">No peer connection yet · snapshot rate 25 Hz</div>
          <div id="mpRoster" class="roster"><div class="mp-roster-empty">No other drivers connected.</div></div>
          <button id="mpLeaveRoom" class="btn btn-danger btn-block" type="button" disabled>Leave room</button>
          <details class="advanced">
            <summary>Advanced · TURN fallback</summary>
            <p>Enter your TURN service details only if a network blocks direct WebRTC. ICE tries a direct route first and can use TURN as a relay fallback.</p>
            <div class="field"><label for="mpTurnUrls">TURN URL</label><input id="mpTurnUrls" class="input" autocomplete="off" placeholder="turn:your-server:3478?transport=udp"></div>
            <div class="field"><label for="mpTurnUser">TURN username</label><input id="mpTurnUser" class="input" autocomplete="off" placeholder="Temporary username"></div>
            <div class="field"><label for="mpTurnCredential">TURN credential</label><input id="mpTurnCredential" class="input" type="password" autocomplete="new-password" placeholder="Temporary credential"></div>
            <small>Credentials stay in this page session and are not included in invite links. No TURN server is bundled.</small>
          </details>
          <p class="fine">Car updates travel directly between browsers over WebRTC. Trystero relays are used only to discover peers and establish the connection.</p>
        </div>
      </section>

      <!-- ===================== LOADING ===================== -->
      <div class="loading" id="loading">
        <div class="load-card">
          <div class="spinner" aria-hidden="true"></div>
          <h2 id="loadTitle">Preparing your car…</h2>
          <p id="loadSub">Loading vehicle geometry and driving systems.</p>
          <div class="progress"><i id="progressBar"></i></div>
          <p class="error" id="errorText">The 3D viewer could not load. Check your internet connection and reopen this page. The viewer library is loaded from a CDN.</p>
        </div>
      </div>
    </section>
  </main>

  <!-- ===================== SETTINGS SHEET ===================== -->
  <div class="scrim" id="sheetScrim" hidden></div>
  <section class="sheet toolbar" id="toolsPanel" role="dialog" aria-label="Driving and camera settings">
    <div class="sheet-grab" aria-hidden="true"></div>
    <header class="sheet-head">
      <div><small>Settings</small><h2>Vehicle &amp; camera</h2></div>
      <button id="toolsClose" class="icon-btn" type="button" aria-label="Close settings">${ICON.close}</button>
    </header>

    <div class="sheet-body">
      <section class="settings-overview" aria-label="Current driving session">
        <div class="settings-overview-head">
          <div class="brand settings-brand">
            <span class="brand-mark" id="brandMark">F</span>
            <div class="brand-text"><small>Ferrari × Porsche</small><h1 id="carTitle">Ferrari LaFerrari</h1></div>
          </div>
          <span class="mode-chip" role="status" aria-label="Current driving mode"><i></i><b class="m-test">Test</b><b class="m-world">Open world</b><b class="m-multi">Multiplayer</b></span>
        </div>
        <button id="returnHome" class="btn btn-ghost btn-sm settings-menu-btn" type="button" hidden title="Back to mode selection">
          ${ICON.back}<span>Menu</span>
        </button>
      </section>

      <section class="group">
        <h3>Vehicle</h3>
        <label class="select-wrap settings-car-select" title="Choose car model">
          <span class="sr-only">Vehicle</span>
          <select id="carSelector" aria-label="Choose car model">
            <option value="laferrari">Ferrari LaFerrari</option>
            <option value="porsche992">Porsche 911 GT3 R (992)</option>
          </select>
          ${ICON.chevron}
        </label>
      </section>

      <section class="group">
        <h3>Camera</h3>
        <div class="tile-grid camera-view-grid">
          <button id="chaseCam" class="tile active" type="button" title="3rd-person camera follows behind the car (V)">3rd person view</button>
          <button id="cockpitCam" class="tile" type="button" title="1st-person camera inside the car (I)">1st person view</button>
          <button id="topView" class="tile" type="button" title="Top-down view">Top view</button>
          <button id="autoRotate" class="tile" type="button" title="Toggle automatic rotation">Auto rotate</button>
          <button id="resetView" class="tile tile-action" type="button" title="Reset camera">Reset view</button>
        </div>
        <div class="stepper" role="group" aria-label="Camera adjust">
          <button class="step" id="rotateLeft" type="button" title="Rotate left" aria-label="Rotate left">${ICON.rotL}</button>
          <button class="step" id="rotateRight" type="button" title="Rotate right" aria-label="Rotate right">${ICON.rotR}</button>
          <button class="step" id="zoomOut" type="button" title="Zoom out" aria-label="Zoom out">${ICON.zoomOut}</button>
          <button class="step" id="zoomIn" type="button" title="Zoom in" aria-label="Zoom in">${ICON.zoomIn}</button>
        </div>
        <div class="cockpit-look-panel" id="cockpitLookPanel">
          <div class="cockpit-look-copy">
            <b>Driver look · 1st person</b>
            <small>Drag the driving view to look around, or use the arrows for precise adjustments. Your view is saved per car.</small>
          </div>
          <div class="cockpit-look-pad" role="group" aria-label="Look around in cockpit view">
            <button class="look-arrow look-up" id="cockpitLookUp" type="button" aria-label="Look up" title="Look up">↑</button>
            <button class="look-arrow look-left" id="cockpitLookLeft" type="button" aria-label="Look left" title="Look left">←</button>
            <button class="look-arrow look-down" id="cockpitLookDown" type="button" aria-label="Look down" title="Look down">↓</button>
            <button class="look-arrow look-right" id="cockpitLookRight" type="button" aria-label="Look right" title="Look right">→</button>
          </div>
          <div class="cockpit-look-actions">
            <button class="btn btn-sm" id="saveCockpitView" type="button">Save cockpit view</button>
            <button class="btn btn-sm btn-ghost" id="resetCockpitView" type="button">Reset saved view</button>
          </div>
          <small id="cockpitViewStatus" class="cockpit-view-status" role="status" aria-live="polite">Camera adjustments are saved when you finish looking around.</small>
        </div>
      </section>

      <section class="group">
        <h3>Driving</h3>
        <div class="tile-grid">
          <button id="autoGear" class="tile" type="button" title="Toggle automatic gearbox">Auto gears: OFF</button>
          <button id="rangeBtn" class="tile" type="button" title="Drive / Neutral / Reverse" style="display:none">Range: D</button>
          <button id="soundBtn" class="tile" type="button" title="Toggle car sounds (M)">Sound: tap to start</button>
          <button id="tiltSteering" class="tile" type="button" title="Use phone tilt to steer. Hold the phone straight when enabling.">Tilt steering: OFF</button>
          <button id="resetCar" class="tile tile-action" type="button" title="Return car to start (P)">Reset car</button>
        </div>
      </section>

      <section class="group">
        <h3>Telemetry</h3>
        <section class="telemetry settings-telemetry" aria-label="Driving telemetry">
          <div class="tm-head">
            <button id="startEngine" class="btn btn-primary btn-sm" type="button" title="Hold the clutch key while pressing E, or hold the on-screen clutch and tap to start the engine">Start engine (E)</button>
          </div>
          <div class="tm-grid">
            <div class="tm" data-bar="throttleValue"><span>Throttle</span><strong id="throttleValue">0%</strong><i class="tm-bar tm-throttle"><u></u></i></div>
            <div class="tm" data-bar="brakeValue"><span>Brake</span><strong id="brakeValue">0%</strong><i class="tm-bar tm-brake"><u></u></i></div>
            <div class="tm" data-bar="clutchValue"><span>Clutch</span><strong id="clutchValue">0%</strong><i class="tm-bar tm-clutch"><u></u></i></div>
            <div class="tm" data-bar="steerValue" data-bi="360"><span>Steering</span><strong id="steerValue">0°</strong><i class="tm-bar tm-steer"><u></u></i></div>
            <div class="tm"><span>Distance</span><strong id="distValue">0 m</strong></div>
            <div class="tm" data-bar="damageValue" id="tmDamage"><span>Damage</span><strong id="damageValue" data-level="good">0%</strong><i class="tm-bar tm-damage"><u></u></i></div>
          </div>
        </section>
      </section>

      <section class="group settings-session">
        <h3>Session</h3>
        <div class="tile-grid">
          <button id="multiplayerToggle" class="tile" type="button" aria-expanded="false" aria-controls="multiplayerPanel" hidden>Online room</button>
        </div>
      </section>

      <section class="group">
        <h3>Display</h3>
        <div class="tile-grid">
          <button id="fullscreen" class="tile tile-action" type="button" title="Full screen" aria-label="Full screen">${ICON.expand}<span>Full screen</span></button>
        </div>
      </section>

      <section class="group keyboard-settings" id="keyboardControlsGroup" aria-label="Customise PC controls">
        <div class="keybind-section-head">
          <h3>PC Controls</h3>
          <button id="resetKeyboardBindings" class="btn btn-ghost btn-sm" type="button">Reset defaults</button>
        </div>
        <p class="fine keybind-intro">Select any action to assign a key. Driving, gears, camera, map, display and session controls are customisable. Your layout is saved on this device. Arrow keys remain available as alternate driving controls.</p>
        <div id="keyboardBindingsList" class="keybind-groups"></div>
        <p id="keyboardBindingStatus" class="keybind-status" role="status" aria-live="polite">Default controls are active.</p>
        <p class="fine">For manual gears, hold the assigned clutch key while selecting a gear. Automatic D / N / R shortcuts switch to automatic mode and select the requested range.</p>
      </section>

      <section class="group about">
        <h3>About this model</h3>
        <p class="fine" id="footerNote">Ferrari LaFerrari model by SC (Sketchfab). Six-speed H-pattern gearbox with reverse.</p>
        <p class="status">Preparing driving systems…</p>
      </section>
    </div>
  </section>
</div>
`;
