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
            <strong>Solo Driving</strong>
            <span class="mode-desc">Generate a 1–20 km racing circuit and drive freely with the full manual gearbox, steering and pedals.</span>
            <span class="mode-tags"><i>Generated circuit</i><i>Manual gears</i><i>Camera views</i></span>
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

      <section class="world-picker" id="worldPicker" aria-label="Choose generated racing circuit length" hidden>
        <header class="world-picker-head">
          <div>
            <p class="eyebrow"><i></i> CIRCUIT SETUP</p>
            <h2>Build your <em>track.</em></h2>
            <p class="world-picker-copy">Generate a closed racing circuit between 1 km and 20 km, with modular straights, curves and a start/finish line.</p>
          </div>
          <button id="worldPickerBack" class="btn btn-ghost btn-sm" type="button">${ICON.back}<span>Back</span></button>
        </header>
        <div class="world-choice-grid world-choice-grid-single">
          <div class="world-choice world-choice-random">
            <span class="world-choice-kicker">GENERATED RACING CIRCUIT</span>
            <strong>Choose circuit length</strong>
            <span>Every drive uses this generated track system. A new layout is built for your selected distance.</span>
            <label for="randomTrackLength">Circuit length</label>
            <select id="randomTrackLength" class="input" aria-label="Generated circuit length in kilometres">
              ${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 4 ? ' selected' : ''}>${index + 1} km</option>`).join('')}
            </select>
            <div class="solo-race-setup">
              <label for="soloRaceMode">Single-player mode</label>
              <select id="soloRaceMode" class="input" aria-label="Single-player racing mode">
                <option value="free-drive">Free Drive</option>
                <option value="practice">Practice</option>
                <option value="time-trial">Time Trial</option>
                <option value="circuit-race">Circuit Race</option>
                <option value="hot-lap-challenge">Hot Lap Challenge</option>
              </select>
              <div class="solo-race-setup-row">
                <label for="soloRaceLaps">Race laps</label>
                <select id="soloRaceLaps" class="input" aria-label="Number of single-player race laps" disabled>
                  ${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 2 ? ' selected' : ''}>${index + 1}</option>`).join('')}
                </select>
              </div>
              <div class="solo-race-setup-row solo-ai-setup-row">
                <label for="soloAiCount">AI opponents</label>
                <select id="soloAiCount" class="input" aria-label="Number of single-player AI opponents">
                  <option value="0">None</option>
                  <option value="1">1 opponent</option>
                  <option value="2">2 opponents</option>
                  <option value="3" selected>3 opponents</option>
                  <option value="4">4 opponents</option>
                  <option value="5">5 opponents</option>
                  <option value="6">6 opponents</option>
                </select>
              </div>
              <div class="solo-race-setup-row solo-ai-setup-row">
                <label for="soloAiDifficulty">AI difficulty</label>
                <select id="soloAiDifficulty" class="input" aria-label="AI opponent difficulty">
                  <option value="easy">Easy</option>
                  <option value="normal" selected>Normal</option>
                  <option value="hard">Hard</option>
                  <option value="professional">Professional</option>
                </select>
              </div>
              <label for="soloTrackSeed">Circuit seed <small>Optional · reuse the same layout</small></label>
              <input id="soloTrackSeed" class="input" type="number" min="1" max="4294967295" step="1" inputmode="numeric" placeholder="Random circuit seed or reuse the displayed seed">
              <label class="solo-ghost-choice" for="soloGhostEnabled"><input id="soloGhostEnabled" type="checkbox" checked><span><b>Ghost replay</b><small>Show your best valid lap for this car and circuit</small></span></label>
              <p class="fine" id="soloRaceSetupHint">Free Drive has no lap limit. Timed modes start from the single-player grid with a 3-second light sequence.</p>
            </div>
            <button id="generateRandomWorld" class="btn btn-primary btn-block" type="button">Generate circuit &amp; start ${ICON.arrow}</button>
          </div>
        </div>
        <p class="world-picker-error" id="worldPickerError" role="alert" hidden></p>
      </section>

      <footer class="home-foot">
        <span><kbd>W</kbd> accelerate · <kbd>A</kbd><kbd>D</kbd> steer · <kbd>SHIFT</kbd> clutch · <kbd>SPACE</kbd> brake · <kbd>R</kbd> reverse · <kbd>N</kbd> neutral · <kbd>1</kbd>–<kbd>6</kbd> gears · <kbd>S</kbd> start</span>
        <span>Touch devices get a steering wheel, tilt option, gearbox and pedals</span>
      </footer>
    </div>
  </section>

  <!-- ===================== MINIMAL TOP BAR ===================== -->
  <header class="topbar">
    <div id="trackMapToggle" class="track-map-control" role="button" tabindex="0" aria-expanded="false" aria-controls="trackMapCanvas" aria-label="Live mini-map. Tap to view the full lap, or hold for two seconds to open settings" title="Tap: full map · Hold 2 seconds: settings">
      <span class="track-map-head">
        <span class="track-map-live"><i aria-hidden="true"></i><b id="trackMapTitle">LIVE TRACK</b></span>
        <span class="track-map-mode" id="trackMapMode">NEARBY</span>
      </span>
      <canvas id="trackMapCanvas" aria-hidden="true"></canvas>
      <span class="track-map-foot" id="trackMapFoot">TAP FOR FULL MAP <i aria-hidden="true"></i> HOLD 2S FOR SETTINGS</span>
      <button id="trackMapClose" class="track-map-close" type="button" aria-label="Close full map" hidden>×</button>
    </div>
  </header>

  <!-- ===================== STAGE (3D + HUD) ===================== -->
  <main class="game-main">
    <section class="stage" aria-label="Interactive 3D driving simulator">
      <canvas id="carCanvas" aria-label="Interactive 3D car model"></canvas>
      <div class="stage-shade" aria-hidden="true"></div>
      <button id="resetCameraButton" class="camera-reset-button" type="button" title="Reset camera to the default chase view (Tab)" aria-label="Reset camera to default view" hidden>
        <span aria-hidden="true">↺</span> RESET CAMERA <kbd>Tab</kbd>
      </button>

      <div class="hud">
        <div class="hud-tl">
          <!-- Speed / gear / rpm -->
          <section class="speedo" aria-label="Speed, gear and engine">
            <div class="speedo-row">
              <div class="speed"><b id="hudSpeed">0</b><span>km/h</span></div>
              <div class="race-position" id="racePosition" hidden aria-live="polite" aria-label="Multiplayer race position">
                <small>POSITION</small><strong id="racePositionValue">1ST</strong><span id="racePositionCount">OF 1</span>
              </div>
              <div class="race-lap" id="raceLap" hidden aria-live="polite" aria-label="Current lap">
                <small>LAP</small><strong><span id="raceLapNumber">1</span><i>/</i><span id="raceLapTotal">3</span></strong>
              </div>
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
          <button id="mpRaceResultsButton" class="mp-race-results-trigger" type="button" hidden>VIEW RACE RESULTS</button>
        </div>
        <section class="solo-race-hud" id="soloRaceHUD" hidden aria-label="Single-player race timing">
          <div class="solo-race-hud-head"><span id="soloRaceModeLabel">TIME TRIAL</span><span id="soloRaceGridLabel">GRID · P1</span></div>
          <div class="solo-race-hud-main">
            <div><small>LAP</small><strong><span id="soloRaceLapNumber">1</span><i>/</i><span id="soloRaceLapTotal">3</span></strong></div>
            <div><small>CURRENT</small><strong id="soloRaceCurrentTime">00:00.000</strong></div>
            <div><small>BEST</small><strong id="soloRaceBestTime">—</strong></div>
          </div>
          <div class="solo-race-hud-foot"><span id="soloRacePreviousTime">PREVIOUS —</span><span id="soloRaceSectorTimes">S1 — · S2 — · S3 —</span></div>
          <div class="solo-race-hud-bottom"><span id="soloRaceStatus">WAITING FOR LIGHTS</span><button id="soloGhostToggle" type="button" aria-pressed="true">GHOST ON</button></div>
        </section>
        <section id="enduranceHUD" class="endurance-hud" hidden aria-label="Endurance fuel and tyre status">
          <div class="endurance-hud-metric"><small>FUEL</small><strong id="fuelLevelValue">—</strong><span id="fuelRangeValue">RANGE —</span></div>
          <div class="endurance-hud-metric"><small>TYRES</small><strong id="tyreWearValue">—</strong><span id="tyreCompoundValue">MEDIUM · —°C</span></div>
          <div class="endurance-hud-pit"><button id="pitRequestButton" type="button" aria-label="Request pit stop">PIT</button><span id="pitStatusValue">PIT READY</span></div>
        </section>
      </div>

      <div id="raceStartOverlay" class="race-start-overlay" hidden aria-live="assertive" aria-label="Race start traffic lights">
        <div class="race-start-card">
          <div class="race-signal" id="raceSignal" data-phase="red" aria-hidden="true">
            <i class="race-lamp race-lamp-red"></i>
            <i class="race-lamp race-lamp-yellow"></i>
            <i class="race-lamp race-lamp-green"></i>
          </div>
          <div class="race-start-copy">
            <small id="raceStartKicker">RACE START</small>
            <strong id="raceStartTitle">GET READY</strong>
            <span id="raceStartSubtitle">3 · 2 · 1</span>
          </div>
        </div>
      </div>

      <section id="mpRaceResultsOverlay" class="mp-race-results-overlay" hidden role="dialog" aria-modal="true" aria-labelledby="mpRaceResultsTitle">
        <div class="mp-race-results-card">
          <header class="mp-race-results-head">
            <div>
              <small>OFFICIAL CLASSIFICATION</small>
              <h2 id="mpRaceResultsTitle">RACE RESULTS</h2>
              <p id="mpRaceResultsSubtitle">All drivers have completed the race.</p>
            </div>
            <span class="mp-race-trophy" aria-hidden="true">🏆</span>
          </header>
          <div class="mp-race-results-table-wrap">
            <table class="mp-race-results-table">
              <thead><tr><th>POS</th><th>DRIVER</th><th>CAR</th><th>TIME</th><th>STATUS</th></tr></thead>
              <tbody id="mpRaceResultsRows"></tbody>
            </table>
          </div>
          <p class="mp-race-results-note">Finish times are measured from the synchronized green-light start and shared with every connected driver.</p>
          <button id="mpRaceResultsClose" class="btn btn-primary btn-block" type="button">CONTINUE DRIVING</button>
        </div>
      </section>

      <!-- ===================== ON-SCREEN CONTROLS ===================== -->
      <div class="dock" id="dock">
        <button id="dockToggle" class="dock-toggle" type="button" aria-expanded="true" aria-controls="dockBody" aria-label="Hide on-screen controls" title="Show / hide on-screen controls">${ICON.chevron}</button>
        <div class="dock-body" id="dockBody">

          <div class="pod gear-pod" data-engine-running="false">
            <div class="pod-head"><span>Transmission</span><b id="transmissionTypeLabel">6-speed H-pattern training</b></div>
            <button id="startEngineDriveMode" class="btn btn-primary btn-lg engine-cta" type="button" title="Press S to start the engine. During the multiplayer starting grid, press S again after the engine starts to mark Ready.">Start engine (S)</button>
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
            <div class="authentic-shift-controls" id="authenticShiftControls" hidden aria-label="Paddle shifters">
              <button class="paddle-button" id="paddleDown" type="button" aria-label="Downshift" title="Downshift · Page Down">−</button>
              <span class="paddle-caption">PADDLE SHIFT</span>
              <button class="paddle-button" id="paddleUp" type="button" aria-label="Upshift" title="Upshift · Page Up">+</button>
              <div class="authentic-range-controls" aria-label="Reverse and neutral controls">
                <button id="authNeutral" class="range-paddle-button" type="button" title="Select Neutral">N</button>
                <button id="authReverse" class="range-paddle-button" type="button" title="Select Reverse">R</button>
              </div>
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
              <div class="pedal-column clutch-column">
                <button class="pedal clutch" id="clutch" type="button" aria-label="Press and hold clutch; slide finger upward to release gradually" aria-pressed="false" style="--clutch:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">CLUTCH</span></button>
                <div class="control-caption">CLUTCH</div>
              </div>
              <div class="pedal-column brake-column">
                <button class="pedal brake" id="brake" type="button" aria-label="Hold to brake" aria-pressed="false" style="--brake:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">BRAKE</span></button>
                <div class="control-caption">BRAKE</div>
              </div>
              <div class="pedal-column accelerator-column">
                <button class="pedal accelerator" id="accelerator" type="button" aria-label="Hold to accelerate" aria-pressed="false" style="--throttle:0%"><span class="pedal-fill"></span><span class="pedal-grip"></span><span class="pedal-label">ACCEL</span></button>
                <div class="control-caption">ACCEL</div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- ===================== MULTIPLAYER LOBBY ===================== -->
      <section id="multiplayerPanel" class="panel mp-panel" role="dialog" aria-label="Multiplayer" hidden>
        <div class="mp-shell">
          <header class="mp-topbar">
            <div class="mp-brand">
              <span class="mp-brand-mark">FP</span>
              <span><small>ONLINE SESSION</small><strong>Multiplayer</strong></span>
            </div>
            <button id="mpClose" class="icon-btn mp-close" type="button" aria-label="Return to main menu">${ICON.close}</button>
          </header>

          <div class="mp-content">
            <div class="mp-driver-profile">
              <div class="field">
                <label for="mpPlayerName">YOUR DRIVER NAME</label>
                <input id="mpPlayerName" class="input" type="text" value="Driver" maxlength="22" autocomplete="nickname" autocapitalize="words" spellcheck="false" placeholder="Enter your name">
                <small>This name is shown above your car and to everyone in the room.</small>
              </div>
            </div>
            <section id="mpOptionsView" class="mp-view">
              <div class="mp-heading">
                <p class="mp-kicker">DRIVE TOGETHER</p>
                <h2>Choose how to play.</h2>
                <p>Create a private room for friends or join a session using its room code.</p>
              </div>
              <div class="mp-choice-grid">
                <button id="mpShowCreate" class="mp-choice-card" type="button">
                  <span class="mp-choice-icon">${ICON.users}</span>
                  <span class="mp-choice-copy"><strong>Create room</strong><small>Host a session and invite up to three other drivers.</small></span>
                  <span class="mp-choice-arrow">${ICON.arrow}</span>
                </button>
                <button id="mpShowJoin" class="mp-choice-card" type="button">
                  <span class="mp-choice-icon mp-join-icon">${ICON.arrow}</span>
                  <span class="mp-choice-copy"><strong>Join room</strong><small>Enter a room code shared by the host.</small></span>
                  <span class="mp-choice-arrow">${ICON.arrow}</span>
                </button>
              </div>
            </section>

            <section id="mpCreateView" class="mp-view" hidden>
              <button id="mpCreateBack" class="mp-back" type="button">${ICON.back}<span>Back to multiplayer</span></button>
              <div class="mp-heading mp-heading-compact">
                <p class="mp-kicker">HOST A SESSION</p>
                <h2>Create a room.</h2>
                <p>Choose the generated circuit length and total laps for everyone, then create your room.</p>
              </div>
              <div class="mp-form-card">
                <div class="mp-world-setup" id="mpWorldSetup">
                  <div class="field">
                    <label for="mpRandomTrackLength">Circuit length</label>
                    <select id="mpRandomTrackLength" class="input">${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 4 ? ' selected' : ''}>${index + 1} km</option>`).join('')}</select>
                  </div>
                  <div class="field">
                    <label for="mpLapCount">Total laps</label>
                    <select id="mpLapCount" class="input">${Array.from({ length: 20 }, (_, index) => `<option value="${index + 1}"${index === 2 ? ' selected' : ''}>${index + 1} ${index === 0 ? 'lap' : 'laps'}</option>`).join('')}</select>
                  </div>
                </div>
                <div class="mp-world-progress" id="mpWorldProgress" hidden>
                  <div class="mp-world-progress-head"><strong id="mpWorldProgressTitle">Preparing shared circuit…</strong><span id="mpWorldProgressValue">0%</span></div>
                  <div class="mp-world-progress-track"><i id="mpWorldProgressBar"></i></div>
                  <small id="mpWorldProgressText">Loading track modules and collision data.</small>
                </div>
                <button id="mpCreateRoom" class="btn btn-primary btn-block mp-main-action" type="button">Create room ${ICON.arrow}</button>
              </div>
            </section>

            <section id="mpJoinView" class="mp-view" hidden>
              <button id="mpJoinBack" class="mp-back" type="button">${ICON.back}<span>Back to multiplayer</span></button>
              <div class="mp-heading mp-heading-compact">
                <p class="mp-kicker">JOIN A SESSION</p>
                <h2>Enter room code.</h2>
                <p>Ask the host for the code and enter it below.</p>
              </div>
              <div class="mp-form-card mp-join-card">
                <div class="field">
                  <label for="mpRoomCode">Room code</label>
                  <input id="mpRoomCode" class="input input-code mp-code-input" maxlength="16" autocomplete="off" autocapitalize="characters" placeholder="ENTER CODE" spellcheck="false">
                </div>
                <button id="mpJoinRoom" class="btn btn-primary btn-block mp-main-action" type="button">Join room ${ICON.arrow}</button>
              </div>
            </section>

            <section id="mpRoomLobbyView" class="mp-view" hidden>
              <div class="mp-heading mp-heading-compact">
                <p class="mp-kicker" id="mpLobbyKicker">ROOM READY</p>
                <h2 id="mpLobbyTitle">Your room is ready.</h2>
                <p id="mpLobbySubtitle">Share the code with friends and wait for them to join.</p>
              </div>
              <div class="mp-lobby-grid">
                <div class="mp-room-code-card">
                  <div class="mp-card-label">ROOM CODE</div>
                  <strong id="mpDisplayCode">---------</strong>
                  <button id="mpCopyInvite" class="mp-copy-code" type="button" disabled>Copy code</button>
                </div>
                <div class="mp-players-card">
                  <div class="mp-player-card-head">
                    <span class="mp-card-label">DRIVERS IN ROOM</span>
                    <strong id="mpPlayerCount">1 / 4</strong>
                  </div>
                  <div id="mpRoster" class="roster mp-roster"><div class="mp-roster-empty">Waiting for drivers…</div></div>
                  <p id="mpStats" class="stats-line">Waiting for peer connection…</p>
                </div>
              </div>
              <p id="mpRaceConfigLine" class="mp-ready-note mp-race-config">5 km generated circuit · 3 laps</p>
              <p id="mpLobbyReady" class="mp-ready-note">Share the room code and wait for other drivers to join.</p>
              <button id="mpStartGameButton" class="btn btn-primary btn-block mp-main-action" type="button" hidden disabled>START GAME</button>
              <button id="mpReadyButton" class="btn btn-primary btn-block mp-main-action" type="button" hidden disabled>READY</button>
              <button id="mpLeaveRoom" class="btn btn-ghost btn-block mp-leave-action" type="button" disabled>Leave room</button>
            </section>

            <details class="advanced mp-advanced">
              <summary>Advanced connection settings</summary>
              <p>Only use a TURN relay when a network blocks direct peer connections.</p>
              <div class="field"><label for="mpTurnUrls">TURN URL</label><input id="mpTurnUrls" class="input" autocomplete="off" placeholder="turn:your-server:3478?transport=udp"></div>
              <div class="field"><label for="mpTurnUser">TURN username</label><input id="mpTurnUser" class="input" autocomplete="off" placeholder="Temporary username"></div>
              <div class="field"><label for="mpTurnCredential">TURN credential</label><input id="mpTurnCredential" class="input" type="password" autocomplete="new-password" placeholder="Temporary credential"></div>
            </details>
            <p id="mpStatus" class="notice mp-status" role="status" aria-live="polite">Choose Create room or Join room to continue.</p>
          </div>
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
          <span class="mode-chip" role="status" aria-label="Current driving mode"><i></i><b class="m-test">Test</b><b class="m-world">Solo drive</b><b class="m-multi">Multiplayer</b></span>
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
          <button id="transmissionMode" class="tile" type="button" title="Switch between the default H-pattern training controls and authentic paddle shifting" aria-pressed="false">Transmission: H-pattern</button>
          <button id="rangeBtn" class="tile" type="button" title="Drive / Neutral / Reverse" style="display:none">Range: D</button>
          <button id="soundBtn" class="tile" type="button" title="Toggle car sounds (M)">Sound: tap to start</button>
          <button id="tiltSteering" class="tile" type="button" title="Use phone tilt to steer. Hold the phone straight when enabling.">Tilt steering: OFF</button>
          <button id="resetCar" class="tile tile-action" type="button" title="Return car to start (P)">Reset car</button>
        </div>
      </section>

      <section class="group cockpit-feedback-group" id="cockpitFeedbackGroup" aria-label="Cockpit lighting and driver feedback">
        <h3>Cockpit &amp; driver feedback</h3>
        <p class="fine">Use only lighting and moving parts present in the selected vehicle model. Feedback intensity controls screen vibration; mobile haptics are separate.</p>
        <div class="tile-grid cockpit-systems-grid">
          <button id="headlightsToggle" class="tile" type="button" aria-pressed="false">Headlights: OFF</button>
          <button id="wipersToggle" class="tile" type="button" aria-pressed="false">Wipers: N/A</button>
        </div>
        <div class="environment-settings-grid cockpit-feedback-grid">
          <label class="environment-setting" for="feedbackIntensity">
            <span><b>Feedback intensity</b><output id="feedbackIntensityValue" for="feedbackIntensity">70%</output></span>
            <input id="feedbackIntensity" class="environment-range" type="range" min="0" max="100" step="5" value="70" aria-label="Driver feedback intensity">
            <small>Screen shake and vibration strength</small>
          </label>
          <label class="environment-drying-setting" for="mobileHaptics">
            <input id="mobileHaptics" type="checkbox" checked>
            <span><b>Mobile haptic feedback</b><small>Vibration pulses on supported touch devices only</small></span>
          </label>
        </div>
        <p class="fine cockpit-feedback-note" id="cockpitFeedbackStatus" role="status" aria-live="polite">Headlights OFF · Porsche wipers available when Porsche is selected · Feedback 70%</p>
      </section>

      <section class="group driver-assists-group" id="driverAssistsGroup" aria-label="Driver assistance settings">
        <h3>Driver assistance</h3>
        <p class="fine">Adjust how the car manages wheel lock, wheelspin and excessive yaw. These systems act through individual wheel forces.</p>
        <div class="assist-settings-grid">
          <label class="assist-setting" for="absLevel">
            <span><b>ABS</b><small>Anti-lock braking</small></span>
            <select id="absLevel" class="assist-select" aria-label="ABS level">
              <option value="0">OFF</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3" selected>Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option>
            </select>
          </label>
          <label class="assist-setting" for="tcLevel">
            <span><b>Traction control</b><small>Driven-wheel slip control</small></span>
            <select id="tcLevel" class="assist-select" aria-label="Traction control level">
              <option value="0">OFF</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3" selected>Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option>
            </select>
          </label>
          <label class="assist-setting" for="stabilityControl">
            <span><b>Stability control</b><small>Yaw correction</small></span>
            <select id="stabilityControl" class="assist-select" aria-label="Stability control">
              <option value="off">OFF</option><option value="on" selected>ON</option>
            </select>
          </label>
          <label class="assist-setting" for="brakeBalance">
            <span><b>Brake balance</b><small>Front / rear pressure split</small></span>
            <select id="brakeBalance" class="assist-select" aria-label="Brake balance">
              <option value="vehicle" selected>Vehicle default</option>
              <option value="56">56% front</option><option value="58">58% front</option><option value="60">60% front</option>
              <option value="62">62% front</option><option value="64">64% front</option><option value="66">66% front</option>
              <option value="68">68% front</option><option value="70">70% front</option><option value="72">72% front</option>
              <option value="74">74% front</option><option value="76">76% front</option><option value="78">78% front</option><option value="80">80% front</option>
            </select>
          </label>
        </div>
        <p class="fine assist-settings-note" id="driverAssistStatus" role="status" aria-live="polite">ABS 3 · TC 3 · Stability ON · Vehicle brake balance</p>
      </section>

      <section class="group environment-settings-group" id="environmentSettingsGroup" aria-label="Weather and aerodynamics settings">
        <h3>Environment &amp; aerodynamics</h3>
        <p class="fine">Rain changes grip gradually. The rear-wing setting changes aerodynamic load and drag as speed increases.</p>
        <div class="environment-settings-grid">
          <label class="environment-setting" for="rainIntensity">
            <span><b>Rain intensity</b><output id="rainIntensityValue" for="rainIntensity">0%</output></span>
            <input id="rainIntensity" class="environment-range" type="range" min="0" max="100" step="5" value="0" aria-label="Rain intensity">
            <small>0% dry · 100% heavy rain</small>
          </label>
          <label class="environment-setting" for="rearWingAdjustment">
            <span><b>Rear-wing adjustment</b><output id="rearWingValue" for="rearWingAdjustment">50%</output></span>
            <input id="rearWingAdjustment" class="environment-range" type="range" min="0" max="100" step="5" value="50" aria-label="Rear wing adjustment">
            <small>Lower drag to greater downforce</small>
          </label>
          <label class="environment-drying-setting" for="weatherDrying">
            <input id="weatherDrying" type="checkbox" checked>
            <span><b>Allow track drying</b><small>Surface water evaporates when rain stops</small></span>
          </label>
        </div>
        <p class="fine environment-settings-note" id="environmentSettingsStatus" role="status" aria-live="polite">Dry track · Rear wing 50% · Drying ON</p>
      </section>

      <section class="group endurance-settings-group" id="enduranceSettingsGroup" aria-label="Endurance racing settings">
        <h3>Endurance racing</h3>
        <p class="fine">Optional fuel, tyre wear and pit service simulation for solo driving. Disabled by default.</p>
        <div class="endurance-settings-grid">
          <label class="endurance-toggle" for="enduranceEnabled">
            <input id="enduranceEnabled" type="checkbox">
            <span><b>Enable endurance features</b><small>Fuel use, tyre condition and pit stops</small></span>
          </label>
          <label class="endurance-setting" for="enduranceTyreCompound">
            <span><b>Starting / pit tyre compound</b></span>
            <select id="enduranceTyreCompound" class="assist-select" aria-label="Tyre compound">
              <option value="soft">Soft · maximum dry grip</option>
              <option value="medium" selected>Medium · balanced</option>
              <option value="hard">Hard · long life</option>
              <option value="intermediate">Intermediate · damp track</option>
              <option value="wet">Wet · heavy rain</option>
            </select>
          </label>
          <label class="endurance-setting" for="enduranceStartingFuel">
            <span><b>Starting fuel</b></span>
            <select id="enduranceStartingFuel" class="assist-select" aria-label="Starting fuel level">
              <option value="100" selected>100% · Full tank</option>
              <option value="75">75%</option><option value="50">50%</option><option value="25">25%</option>
            </select>
          </label>
          <div class="endurance-service-options" aria-label="Pit stop service options">
            <label><input id="pitChangeTyres" type="checkbox" checked><span>Replace tyres</span></label>
            <label><input id="pitRefuel" type="checkbox" checked><span>Refuel</span></label>
            <label><input id="pitRepair" type="checkbox" checked><span>Repair damage</span></label>
          </div>
        </div>
        <p class="fine endurance-settings-note" id="enduranceSettingsStatus" role="status" aria-live="polite">Endurance disabled · Normal driving unchanged</p>
      </section>

      <section class="group">
        <h3>Telemetry</h3>
        <section class="telemetry settings-telemetry" aria-label="Driving telemetry">
          <div class="tm-head">
            <button id="startEngine" class="btn btn-primary btn-sm" type="button" title="Press S to start the engine. During the multiplayer starting grid, press S again after the engine starts to mark Ready.">Start engine (S)</button>
          </div>
          <div class="tm-grid">
            <div class="tm" data-bar="throttleValue"><span>Throttle</span><strong id="throttleValue">0%</strong><i class="tm-bar tm-throttle"><u></u></i></div>
            <div class="tm" data-bar="brakeValue"><span>Brake</span><strong id="brakeValue">0%</strong><i class="tm-bar tm-brake"><u></u></i></div>
            <div class="tm" data-bar="clutchValue"><span>Clutch</span><strong id="clutchValue">0%</strong><i class="tm-bar tm-clutch"><u></u></i></div>
            <div class="tm" data-bar="steerValue" data-bi="360"><span>Steering</span><strong id="steerValue">0°</strong><i class="tm-bar tm-steer"><u></u></i></div>
            <div class="tm"><span>Distance</span><strong id="distValue">0 m</strong></div>
            <div class="tm" data-bar="damageValue" id="tmDamage"><span>Damage</span><strong id="damageValue" data-level="good">0%</strong><i class="tm-bar tm-damage"><u></u></i></div>
            <div class="tm" id="hybridTelemetry" hidden><span>Hybrid battery</span><strong id="hybridSocValue">82%</strong><i class="tm-bar tm-throttle"><u></u></i></div>
          </div>
          <div id="damageWarning" class="damage-warning" hidden role="status" aria-live="polite"></div>
          <div class="physics-testing-entry">
            <div><b>Physics Testing</b><small>Isolated scenarios, wheel telemetry and saved comparisons</small></div>
            <button id="openPhysicsTesting" class="btn btn-ghost btn-sm" type="button">Open testing</button>
          </div>
          <p class="fine" id="physicsTestingEntryStatus">Local testing only · unavailable during multiplayer sessions</p>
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
        <p class="fine keybind-intro">Press Ctrl + Tab to open Settings where your browser allows page shortcuts. Select any action below to assign a key. Driving, gears, camera, map, display and session controls are customisable. Your layout is saved on this device. Arrow keys remain available as alternate driving controls.</p>
        <div id="keyboardBindingsList" class="keybind-groups"></div>
        <p id="keyboardBindingStatus" class="keybind-status" role="status" aria-live="polite">Default controls are active.</p>
        <p class="fine">H-pattern training is the default PC gearbox: hold Shift and select R or gears 1–6; N selects neutral. Press S to start while in neutral. Hold Shift while starting if a gear is engaged. Press G to enable automatic mode; U / J / K then select D / N / R. Optional authentic mode uses Page Up / Page Down (or the on-screen paddles); Q switches modes. R and N remain available for Reverse and Neutral.</p>
      </section>

      <section class="group about">
        <h3>About this model</h3>
        <p class="fine" id="footerNote">Ferrari LaFerrari model by SC (Sketchfab). Six-speed H-pattern gearbox with reverse.</p>
        <p class="status">Preparing driving systems…</p>
      </section>
    </div>
  </section>

  <!-- Full-screen physics lab stays separate from the normal driving HUD. -->
  <section class="physics-testing-overlay" id="physicsTestingOverlay" role="dialog" aria-modal="true" aria-labelledby="physicsTestingTitle" hidden>
    <header class="physics-testing-header">
      <div><p class="physics-testing-kicker">LOCAL DEVELOPER WORKSPACE</p><h2 id="physicsTestingTitle">Physics Testing</h2><p>Live solver telemetry and repeatable, offline vehicle tests.</p></div>
      <button id="closePhysicsTesting" class="icon-btn" type="button" aria-label="Close physics testing">×</button>
    </header>
    <div class="physics-testing-content">
      <section class="physics-test-controls" aria-label="Scenario controls">
        <label>Scenario<select id="physicsTestScenario" class="input">
          <option value="accel-0-100">0–100 km/h acceleration</option>
          <option value="brake-100-0">100–0 km/h braking</option>
          <option value="brake-200-0">200–0 km/h braking</option>
          <option value="constant-radius">Constant-radius cornering</option>
          <option value="slalom">Slalom handling</option>
          <option value="wheel-spin">Wheel-spin test</option>
          <option value="suspension-kerb">Suspension / kerb test</option>
          <option value="dry-wet">Dry versus wet surface</option>
        </select></label>
        <label>Vehicle<select id="physicsTestVehicle" class="input"><option value="laferrari">Ferrari LaFerrari</option><option value="porsche992">Porsche 911 GT3 R</option></select></label>
        <button id="runPhysicsTest" class="btn btn-primary" type="button">Run scenario</button>
        <button id="comparePhysicsCars" class="btn btn-ghost" type="button">Compare both cars</button>
        <button id="compareDryWet" class="btn btn-ghost" type="button">Compare dry / wet</button>
      </section>
      <p class="fine physics-test-method-note">Scenario runs use isolated copies of the production physics solver. The active car uses its loaded wheel-rig geometry when available; the comparison car uses its own configured geometry. Testing is disabled in multiplayer.</p>
      <p id="physicsTestStatus" class="physics-test-status" role="status" aria-live="polite">Waiting for a local test run. Live telemetry appears while a vehicle is loaded in solo driving.</p>

      <section class="physics-test-section">
        <div class="physics-test-section-head"><div><h3>Live physics telemetry</h3><small>Values are sampled from the active 120 Hz vehicle solver.</small></div><span id="physicsLiveModel" class="physics-live-chip">No live vehicle</span></div>
        <div class="physics-live-grid">
          <div><span>Vehicle speed</span><b id="ptSpeed">—</b></div>
          <div><span>Engine RPM</span><b id="ptRpm">—</b></div>
          <div><span>Gear</span><b id="ptGear">—</b></div>
          <div><span>Engine torque</span><b id="ptTorque">—</b></div>
          <div><span>Throttle</span><b id="ptThrottle">—</b></div>
          <div><span>Brake pressure</span><b id="ptBrakePressure">—</b></div>
          <div><span>Clutch position</span><b id="ptClutch">—</b></div>
          <div><span>Steering angle</span><b id="ptSteering">—</b></div>
          <div><span>Longitudinal G</span><b id="ptLongG">—</b></div>
          <div><span>Lateral G</span><b id="ptLatG">—</b></div>
          <div><span>Aero downforce</span><b id="ptDownforce">—</b></div>
          <div><span>Vehicle damage</span><b id="ptDamage">—</b></div>
          <div id="ptBatteryCard" hidden><span>Hybrid battery</span><b id="ptBattery">—</b></div>
        </div>
        <div class="physics-wheel-table-wrap">
          <table class="physics-wheel-table"><thead><tr><th>Wheel</th><th>Speed</th><th>Slip ratio</th><th>Slip angle</th><th>Tyre Fx / Fy</th><th>Tyre °C</th><th>Brake °C</th><th>Susp. mm</th></tr></thead><tbody id="physicsWheelRows"><tr><td colspan="8">No telemetry samples yet</td></tr></tbody></table>
        </div>
      </section>

      <section class="physics-test-section">
        <div class="physics-test-section-head"><div><h3>Scenario results</h3><small>Each run uses a fresh isolated state and the same engine and vehicle dynamics modules as gameplay.</small></div><button id="savePhysicsResults" class="btn btn-ghost btn-sm" type="button">Save results locally</button></div>
        <div class="physics-results-wrap"><table class="physics-results-table"><thead><tr><th>Scenario</th><th>Vehicle / surface</th><th>0–100</th><th>Stop distance</th><th>Max speed</th><th>Max lateral G</th><th>Max longitudinal G</th><th>Max slip ratio</th><th>Max slip angle</th><th>Suspension travel</th><th>Duration</th></tr></thead><tbody id="physicsTestResultRows"><tr><td colspan="11">No test results yet</td></tr></tbody></table></div>
        <div class="physics-history-head"><b>Saved local runs</b><button id="clearPhysicsResults" class="btn btn-ghost btn-sm" type="button">Clear history</button></div>
        <div id="physicsTestHistory" class="physics-test-history">No saved runs.</div>
      </section>

      <section class="physics-test-section physics-developer-section" id="physicsDeveloperSection" hidden>
        <div class="physics-test-section-head"><div><h3>Developer diagnostics</h3><small>Enable with the URL flag <code>?physicsDev=1</code>.</small></div><span id="physicsDiagnosticStatus" class="physics-live-chip">Waiting</span></div>
        <div class="physics-diagnostic-grid"><div><span>Invalid values</span><b id="ptDiagInvalid">0</b></div><div><span>Unstable warnings</span><b id="ptDiagWarnings">0</b></div><div><span>120 Hz overruns</span><b id="ptDiagOverruns">0</b></div><div><span>Max step cost</span><b id="ptDiagCost">0.00 ms</b></div></div>
        <pre id="physicsDiagnosticDetails" class="physics-diagnostic-details">No diagnostic frames.</pre>
      </section>
    </div>
  </section>
</div>
`;
