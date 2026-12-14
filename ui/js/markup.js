/* ==========================================================================
   Ferrari × Porsche Driving Simulator — interface markup
   --------------------------------------------------------------------------
   Screens (all mounted once, shown/hidden by state):
     1. Main menu          #modeHome        car, session type, Start
     2. Loading screen     #loading         dedicated, shown after Start
     3. In-game HUD        .hud .topbar .dock
     4. Game menu          #pauseMenu       resume / settings / exit
     5. Results            #mpRaceResultsOverlay, #soloResults
     6. Settings drawer    #toolsPanel
     7. Multiplayer lobby  #multiplayerPanel
     8. Physics laboratory #physicsTestingOverlay

   IMPORTANT: game-engine.js looks elements up by id and by a few class names
   (.app .stage .status .gear-pod .pedal-column .control-caption .mp-advanced
   [data-game-mode] [data-auto-range]). Keep those when moving things around.
   The engine module is NOT loaded until the player presses Start (see main.js).
   ========================================================================== */

const ico = (d, cls = 'ico') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

const ICON = {
  close: ico('<path d="M18 6 6 18M6 6l12 12"/>'),
  back: ico('<path d="M15 18l-6-6 6-6"/>'),
  chevron: ico('<path d="M6 9l6 6 6-6"/>'),
  arrow: ico('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  play: ico('<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>'),
  menu: ico('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  settings: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  flag: ico('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  users: ico('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
  user: ico('<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'),
  cube: ico('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
  reset: ico('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  expand: ico('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M16 21h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>'),
  rotL: ico('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
  rotR: ico('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'),
  zoomIn: ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>'),
  zoomOut: ico('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>'),
  power: ico('<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'),
  trophy: ico('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>')
};

const kmOptions = (selected = 5) =>
  Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}"${i + 1 === selected ? ' selected' : ''}>${i + 1} km</option>`).join('');
const lapOptions = (selected = 3) =>
  Array.from({ length: 20 }, (_, i) => `<option value="${i + 1}"${i + 1 === selected ? ' selected' : ''}>${i + 1} ${i === 0 ? 'lap' : 'laps'}</option>`).join('');

export const appMarkup = `
<div class="app" data-mode="menu" data-car="laferrari" data-camera="third-person">

  <!-- Temporary card shown when a session applies a random physics profile -->
  <aside class="physics-profile-toast" id="physicsProfileToast" role="status" aria-live="polite" hidden>
    <div class="physics-profile-toast-kicker" id="physicsProfileToastKicker">VEHICLE PHYSICS</div>
    <strong id="physicsProfileToastTitle">CUSTOM PHYSICS</strong>
    <p id="physicsProfileToastDetails"></p>
  </aside>

  <!-- =====================================================================
       1 · MAIN MENU
       Nothing from the game (engine, car, track, audio) is loaded while this
       screen is open. Pressing Start hands over to the loading screen.
       ===================================================================== -->
  <section class="mn" id="modeHome" aria-label="Main menu">
    <div class="mn-backdrop" aria-hidden="true"></div>
    <div class="mn-shell">
      <header class="mn-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">FP</span>
          <span class="brand-copy"><b>Ferrari <i>×</i> Porsche</b><small>Driving Simulator</small></span>
        </div>
        <span class="mn-version" aria-hidden="true">Real-time 3D · Manual gearbox</span>
      </header>

      <div class="mn-body">
        <section class="mn-hero" aria-labelledby="mnTitle">
          <p class="eyebrow">Season ready</p>
          <h1 id="mnTitle">Choose your car.<br><em>Own the circuit.</em></h1>
          <p class="lede">Hypercar or GT3 racer, a generated 1–20 km circuit and a full manual gearbox. Pick a car, set up your session and press Start.</p>

          <div class="car-grid" role="radiogroup" aria-label="Choose your car">
            <button class="car-card" type="button" role="radio" aria-checked="true" data-car-pick="laferrari">
              <span class="car-card-top"><span class="car-dot car-dot--f" aria-hidden="true"></span><span class="car-card-class">Hypercar</span></span>
              <b class="car-card-name">LaFerrari</b>
              <span class="car-card-maker">Ferrari</span>
              <span class="car-card-specs"><i>V12 + HY-KERS</i><i>7-speed DCT</i><i>RWD</i></span>
            </button>
            <button class="car-card" type="button" role="radio" aria-checked="false" data-car-pick="porsche992">
              <span class="car-card-top"><span class="car-dot car-dot--p" aria-hidden="true"></span><span class="car-card-class">GT3 racecar</span></span>
              <b class="car-card-name">911 GT3 R</b>
              <span class="car-card-maker">Porsche · 992</span>
              <span class="car-card-specs"><i>Flat-six</i><i>6-speed sequential</i><i>RWD</i></span>
            </button>
          </div>
        </section>

        <section class="mn-panel" aria-label="Session setup">
          <div class="seg" role="tablist" aria-label="Session type">
            <button class="seg-btn is-active" type="button" role="tab" aria-selected="true" aria-controls="panelSolo" data-menu-tab="solo">${ICON.user}<span>Solo</span></button>
            <button class="seg-btn" type="button" role="tab" aria-selected="false" aria-controls="panelMulti" data-menu-tab="multiplayer">${ICON.users}<span>Multiplayer</span></button>
          </div>

          <div class="mn-tab" id="panelSolo" role="tabpanel">
            <div class="field-grid">
              <div class="field">
                <label for="randomTrackLength">Circuit length</label>
                <select id="randomTrackLength" class="select" aria-label="Generated circuit length in kilometres">${kmOptions(5)}</select>
              </div>
              <div class="field">
                <label for="soloRaceMode">Mode</label>
                <select id="soloRaceMode" class="select" aria-label="Single-player racing mode">
                  <option value="free-drive">Free Drive</option>
                  <option value="practice">Practice</option>
                  <option value="time-trial">Time Trial</option>
                  <option value="circuit-race">Circuit Race</option>
                  <option value="hot-lap-challenge">Hot Lap Challenge</option>
                </select>
              </div>
              <div class="field">
                <label for="soloRaceLaps">Race laps</label>
                <select id="soloRaceLaps" class="select" aria-label="Number of single-player race laps" disabled>${lapOptions(3)}</select>
              </div>
              <div class="field">
                <label for="soloAiCount">AI opponents</label>
                <select id="soloAiCount" class="select" aria-label="Number of single-player AI opponents">
                  <option value="0">None</option>
                  <option value="1">1 opponent</option>
                  <option value="2">2 opponents</option>
                  <option value="3" selected>3 opponents</option>
                  <option value="4">4 opponents</option>
                  <option value="5">5 opponents</option>
                  <option value="6">6 opponents</option>
                </select>
              </div>
              <div class="field">
                <label for="soloAiDifficulty">AI difficulty</label>
                <select id="soloAiDifficulty" class="select" aria-label="AI opponent difficulty">
                  <option value="easy">Easy</option>
                  <option value="normal" selected>Normal</option>
                  <option value="hard">Hard</option>
                  <option value="professional">Professional</option>
                </select>
              </div>
              <div class="field">
                <label for="soloTrackSeed">Circuit seed <small>optional</small></label>
                <input id="soloTrackSeed" class="input" type="number" min="1" max="4294967295" step="1" inputmode="numeric" placeholder="Random" aria-label="Circuit seed. Leave empty for a random circuit">
              </div>
            </div>
            <label class="switch" for="soloGhostEnabled">
              <input id="soloGhostEnabled" type="checkbox" checked>
              <span class="switch-ui" aria-hidden="true"></span>
              <span class="switch-copy"><b>Ghost replay</b><small>Race your best valid lap for this car and circuit</small></span>
            </label>
            <p class="hint" id="soloRaceSetupHint">Free Drive has no lap limit. Timed modes start from the grid with a 3-second light sequence.</p>
            <p class="alert" id="worldPickerError" role="alert" hidden></p>
          </div>

          <div class="mn-tab" id="panelMulti" role="tabpanel" hidden>
            <ul class="feature-list">
              <li>${ICON.users}<span><b>Up to four drivers</b><small>Create a private room or join a friend with a room code.</small></span></li>
              <li>${ICON.flag}<span><b>Shared circuit</b><small>The host picks the circuit length and laps; every player builds the same track.</small></span></li>
              <li>${ICON.cube}<span><b>Live synced cars</b><small>See each driver on the grid, on track and on the map.</small></span></li>
            </ul>
          </div>

          <div class="field mn-physics">
            <label for="physicsModeHome">Car physics profile</label>
            <select id="physicsModeHome" class="select" aria-label="Choose custom or random car physics">
              <option value="custom" selected>Custom · use my saved setup</option>
              <option value="random">Random · new setup every session</option>
            </select>
          </div>

          <p class="alert" id="menuError" role="alert" hidden></p>

          <button id="menuStart" class="btn btn-primary btn-xl" type="button">
            ${ICON.play}<span id="menuStartLabel">Start</span>
          </button>

          <button class="link-btn" type="button" data-track-components>${ICON.cube}<span>Open track components viewer</span></button>
        </section>
      </div>

      <footer class="mn-footer">
        <span><kbd>W</kbd> accelerate</span>
        <span><kbd>A</kbd><kbd>D</kbd> steer</span>
        <span><kbd>Space</kbd> brake</span>
        <span><kbd>Shift</kbd> clutch</span>
        <span><kbd>1</kbd>–<kbd>6</kbd> <kbd>R</kbd> <kbd>N</kbd> gears</span>
        <span><kbd>S</kbd> start engine</span>
        <span class="mn-footer-note">Touch devices get a steering wheel, gearbox and pedals.</span>
      </footer>
    </div>
  </section>

  <!-- Engine hook-up. The engine binds to these ids when it is imported; the
       UI triggers them programmatically once loading has finished. They are
       never displayed. -->
  <div class="engine-hooks" aria-hidden="true" hidden>
    <div id="modeGrid">
      <button type="button" tabindex="-1" data-game-mode="open-world"></button>
      <button type="button" tabindex="-1" data-game-mode="multiplayer"></button>
    </div>
    <div id="worldPicker">
      <button id="worldPickerBack" type="button" tabindex="-1"></button>
      <button id="generateRandomWorld" type="button" tabindex="-1"></button>
    </div>
  </div>

  <!-- =====================================================================
       2 · LOADING SCREEN
       Visible only while a session is being prepared (data-active="true").
       The engine writes to #loadTitle, #loadSub and #progressBar and toggles
       .done / .failed on this element; the UI turns that into one smooth,
       never-decreasing progress bar.
       ===================================================================== -->
  <section class="ld" id="loading" data-active="false" aria-live="polite" aria-label="Loading session">
    <div class="ld-backdrop" aria-hidden="true"></div>
    <div class="ld-shell">
      <header class="ld-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">FP</span>
          <span class="brand-copy"><b>Ferrari <i>×</i> Porsche</b><small>Driving Simulator</small></span>
        </div>
      </header>

      <div class="ld-main">
        <p class="eyebrow" id="loadKicker">Preparing your session</p>
        <h2 class="ld-car" id="loadCarName">LaFerrari</h2>
        <p class="ld-session" id="loadSession">Solo · 5 km circuit</p>

        <div class="ld-meter">
          <div class="ld-percent" aria-hidden="true"><b id="loadPercent">0</b><span>%</span></div>
          <div class="ld-bar" id="loadBar" role="progressbar" aria-label="Loading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <i id="loadFill"></i>
          </div>
        </div>

        <div class="ld-status">
          <p class="ld-title" id="loadTitle">Starting…</p>
          <p class="ld-sub" id="loadSub">Getting everything ready.</p>
        </div>

        <ol class="ld-steps" id="loadSteps">
          <li data-step="engine"><i></i><span>Game engine</span></li>
          <li data-step="vehicle"><i></i><span>Vehicle &amp; audio</span></li>
          <li data-step="track"><i></i><span>Circuit</span></li>
          <li data-step="ready"><i></i><span>Driving systems</span></li>
        </ol>

        <div class="ld-error" id="loadError" role="alert">
          <b>Could not start the session</b>
          <p id="errorText">The 3D viewer could not load. Check your connection and try again. The 3D library is loaded from a CDN.</p>
          <div class="ld-actions">
            <button id="loadRetry" class="btn btn-primary" type="button">Try again</button>
            <button id="loadBack" class="btn btn-ghost" type="button">Back to menu</button>
          </div>
        </div>

        <!-- Raw engine progress. Written by the engine, read by the UI, never shown. -->
        <div class="ld-raw" aria-hidden="true"><i id="progressBar"></i></div>
      </div>
    </div>
  </section>

  <!-- =====================================================================
       3 · IN-GAME TOP BAR  (game menu button + live mini-map)
       ===================================================================== -->
  <header class="topbar">
    <button id="pauseButton" class="round-btn" type="button" aria-label="Open game menu" title="Game menu (Esc)">${ICON.menu}</button>
    <span class="mode-pill" id="modePill" role="status"><i></i><span id="modePillText">Solo</span></span>
    <div id="trackMapToggle" class="track-map-control" role="button" tabindex="0" aria-expanded="false" aria-controls="trackMapCanvas" aria-label="Live mini-map. Tap to view the full lap, or hold for two seconds to open settings" title="Tap: full map · Hold 2 seconds: settings">
      <span class="track-map-head">
        <span class="track-map-live"><i aria-hidden="true"></i><b id="trackMapTitle">LIVE TRACK</b></span>
        <span class="track-map-mode" id="trackMapMode">NEARBY</span>
      </span>
      <canvas id="trackMapCanvas" aria-hidden="true"></canvas>
      <span class="track-map-foot" id="trackMapFoot">TAP FOR FULL LAP  ·  HOLD 2S FOR SETTINGS</span>
      <button id="trackMapClose" class="track-map-close" type="button" aria-label="Close full map" hidden>${ICON.close}</button>
    </div>
  </header>

  <main class="game-main">
    <section class="stage" aria-label="Interactive 3D driving simulator">
      <canvas id="carCanvas" aria-label="Interactive 3D car model"></canvas>
      <div class="stage-shade" aria-hidden="true"></div>

      <button id="resetCameraButton" class="camera-reset-button" type="button" title="Reset camera to the default chase view (Tab)" aria-label="Reset camera to default view" hidden>
        ${ICON.reset}<span>Reset camera</span> <kbd>Tab</kbd>
      </button>

      <!-- ===================== HUD ===================== -->
      <div class="hud">
        <div class="hud-top">
          <div class="drive-msg" id="driveMsg" role="status" aria-live="polite"></div>
          <div class="damage-warning" id="damageWarning" hidden role="status" aria-live="polite"></div>
          <button id="mpRaceResultsButton" class="chip-btn" type="button" hidden>${ICON.trophy}<span>View race results</span></button>
        </div>

        <div class="hud-left">
          <div class="race-position" id="racePosition" hidden aria-live="polite" aria-label="Multiplayer race position">
            <small>Position</small><strong id="racePositionValue">1ST</strong><span id="racePositionCount">OF 1</span>
          </div>
          <div class="race-lap" id="raceLap" hidden aria-live="polite" aria-label="Current lap">
            <small>Lap</small><strong><span id="raceLapNumber">1</span><i>/</i><span id="raceLapTotal">3</span></strong>
          </div>

          <section class="timing" id="soloRaceHUD" hidden aria-label="Single-player race timing">
            <header class="timing-head"><b id="soloRaceModeLabel">TIME TRIAL</b><span id="soloRaceGridLabel">GRID · P1</span></header>
            <div class="timing-main">
              <div><small>Lap</small><strong><span id="soloRaceLapNumber">1</span><i>/</i><span id="soloRaceLapTotal">3</span></strong></div>
              <div><small>Current</small><strong id="soloRaceCurrentTime">00:00.000</strong></div>
              <div><small>Best</small><strong id="soloRaceBestTime">—</strong></div>
            </div>
            <div class="timing-sub"><span id="soloRacePreviousTime">PREVIOUS —</span><span id="soloRaceSectorTimes">S1 — · S2 — · S3 —</span></div>
            <footer class="timing-foot"><span id="soloRaceStatus">WAITING FOR LIGHTS</span><button id="soloGhostToggle" type="button" aria-pressed="true">Ghost on</button></footer>
          </section>

          <section id="enduranceHUD" class="endurance" hidden aria-label="Endurance fuel and tyre status">
            <div class="endurance-metric"><small>Fuel</small><strong id="fuelLevelValue">—</strong><span id="fuelRangeValue">RANGE —</span></div>
            <div class="endurance-metric"><small>Tyres</small><strong id="tyreWearValue">—</strong><span id="tyreCompoundValue">MEDIUM · —°C</span></div>
            <div class="endurance-pit"><button id="pitRequestButton" type="button" aria-label="Request pit stop">PIT</button><span id="pitStatusValue">PIT READY</span></div>
          </section>
        </div>

        <!-- Instrument cluster -->
        <section class="cluster" aria-label="Speed, gear and engine">
          <div class="cluster-gear" id="hudGear" data-g="N"><small>Gear</small><strong id="gearValue">N</strong></div>
          <div class="cluster-speed"><b id="hudSpeed">0</b><span>km/h</span></div>
          <div class="cluster-rpm">
            <div class="rpm" id="rpmBar" style="--rpm:0" data-hot="false"><i></i></div>
            <span class="rpm-text" id="rpmValue">0 RPM</span>
          </div>
          <div class="auto-range" id="autoRangeSelector" role="group" aria-label="Automatic transmission range" hidden>
            <button type="button" data-auto-range="D" aria-label="Select Drive" aria-pressed="true" class="active">D</button>
            <button type="button" data-auto-range="N" aria-label="Select Neutral" aria-pressed="false">N</button>
            <button type="button" data-auto-range="R" aria-label="Select Reverse" aria-pressed="false">R</button>
          </div>
          <strong id="speedValue" class="sr-only">0 km/h</strong>
        </section>
      </div>

      <!-- Race start lights -->
      <div id="raceStartOverlay" class="start-lights" hidden aria-live="assertive" aria-label="Race start traffic lights">
        <div class="start-lights-card">
          <div class="race-signal" id="raceSignal" data-phase="red" aria-hidden="true">
            <i class="race-lamp race-lamp-red"></i><i class="race-lamp race-lamp-yellow"></i><i class="race-lamp race-lamp-green"></i>
          </div>
          <div class="start-lights-copy">
            <small id="raceStartKicker">RACE START</small>
            <strong id="raceStartTitle">GET READY</strong>
            <span id="raceStartSubtitle">3 · 2 · 1</span>
          </div>
        </div>
      </div>

      <!-- ===================== RESULTS (multiplayer) ===================== -->
      <section id="mpRaceResultsOverlay" class="mp-race-results-overlay result-screen" hidden role="dialog" aria-modal="true" aria-labelledby="mpRaceResultsTitle">
        <div class="result-card">
          <header class="result-head">
            <span class="result-badge" aria-hidden="true">${ICON.trophy}</span>
            <div>
              <small>OFFICIAL CLASSIFICATION</small>
              <h2 id="mpRaceResultsTitle">RACE RESULTS</h2>
              <p id="mpRaceResultsSubtitle">All drivers have completed the race.</p>
            </div>
          </header>
          <div class="result-table-wrap">
            <table class="result-table">
              <thead><tr><th>Pos</th><th>Driver</th><th>Car</th><th>Time</th><th>Status</th></tr></thead>
              <tbody id="mpRaceResultsRows"></tbody>
            </table>
          </div>
          <p class="result-note">Finish times are measured from the synchronised green-light start and shared with every connected driver.</p>
          <button id="mpRaceResultsClose" class="btn btn-primary btn-lg" type="button">Continue driving</button>
        </div>
      </section>

      <!-- ===================== RESULTS (solo) ===================== -->
      <section id="soloResults" class="result-screen" hidden role="dialog" aria-modal="true" aria-labelledby="soloResultsTitle">
        <div class="result-card">
          <header class="result-head">
            <span class="result-badge" aria-hidden="true">${ICON.flag}</span>
            <div>
              <small id="soloResultsMode">SESSION</small>
              <h2 id="soloResultsTitle">Session complete</h2>
              <p id="soloResultsPlace">Well driven.</p>
            </div>
          </header>
          <dl class="result-stats">
            <div><dt>Total time</dt><dd id="soloResultsTotal">—</dd></div>
            <div><dt>Best lap</dt><dd id="soloResultsBest">—</dd></div>
            <div><dt>Last lap</dt><dd id="soloResultsLast">—</dd></div>
            <div><dt>Sectors</dt><dd id="soloResultsSectors">—</dd></div>
          </dl>
          <div class="result-actions">
            <button id="soloResultsAgain" class="btn btn-primary btn-lg" type="button">Race again</button>
            <button id="soloResultsContinue" class="btn btn-secondary" type="button">Keep driving</button>
            <button id="soloResultsMenu" class="btn btn-ghost" type="button">Main menu</button>
          </div>
        </div>
      </section>

      <!-- ===================== TOUCH CONTROLS ===================== -->
      <div class="dock" id="dock">
        <button id="dockToggle" class="dock-toggle" type="button" aria-expanded="true" aria-controls="dockBody" aria-label="Hide on-screen controls" title="Show / hide on-screen controls">${ICON.chevron}</button>
        <div class="dock-body" id="dockBody">

          <div class="pod gear-pod" data-engine-running="false">
            <div class="pod-head"><span>Transmission</span><b id="transmissionTypeLabel">6-speed H-pattern training</b></div>
            <button id="startEngineDriveMode" class="btn btn-primary btn-lg engine-cta" type="button" title="Press S to start the engine. During the multiplayer starting grid, press S again after the engine starts to mark Ready.">Start engine (S)</button>
            <div class="gear-box" id="gearBox">
              <svg id="gearGate" viewBox="0 0 210 150" role="slider" aria-label="Gear shifter" tabindex="0">
                <defs><radialGradient id="knobGrad" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#8a93a3"/></radialGradient></defs>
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
            <div class="brand">
              <span class="brand-mark" aria-hidden="true">FP</span>
              <span class="brand-copy"><small>Online session</small><b>Multiplayer</b></span>
            </div>
            <button id="mpClose" class="round-btn mp-close" type="button" aria-label="Return to main menu">${ICON.close}</button>
          </header>

          <div class="mp-content">
            <div class="field mp-driver-profile">
              <label for="mpPlayerName">Your driver name</label>
              <input id="mpPlayerName" class="input" type="text" value="Driver" maxlength="22" autocomplete="nickname" autocapitalize="words" spellcheck="false" placeholder="Enter your name">
              <small>Shown above your car and to everyone in the room.</small>
            </div>

            <section id="mpOptionsView" class="mp-view">
              <div class="mp-heading"><p class="eyebrow">Drive together</p><h2>Choose how to play.</h2><p>Create a private room for friends, or join a session with its room code.</p></div>
              <div class="mp-choice-grid">
                <button id="mpShowCreate" class="mp-choice-card" type="button">
                  <span class="mp-choice-icon">${ICON.users}</span>
                  <span class="mp-choice-copy"><strong>Create room</strong><small>Host a session and invite up to three other drivers.</small></span>
                  <span class="mp-choice-arrow">${ICON.arrow}</span>
                </button>
                <button id="mpShowJoin" class="mp-choice-card" type="button">
                  <span class="mp-choice-icon">${ICON.flag}</span>
                  <span class="mp-choice-copy"><strong>Join room</strong><small>Enter a room code shared by the host.</small></span>
                  <span class="mp-choice-arrow">${ICON.arrow}</span>
                </button>
              </div>
            </section>

            <section id="mpCreateView" class="mp-view" hidden>
              <button id="mpCreateBack" class="mp-back" type="button">${ICON.back}<span>Back</span></button>
              <div class="mp-heading"><p class="eyebrow">Host a session</p><h2>Create a room.</h2><p>Choose the circuit length and total laps for everyone.</p></div>
              <div class="mp-form-card">
                <div class="mp-world-setup" id="mpWorldSetup">
                  <div class="field"><label for="mpRandomTrackLength">Circuit length</label><select id="mpRandomTrackLength" class="select">${kmOptions(5)}</select></div>
                  <div class="field"><label for="mpLapCount">Total laps</label><select id="mpLapCount" class="select">${lapOptions(3)}</select></div>
                </div>
                <div class="mp-world-progress" id="mpWorldProgress" hidden>
                  <div class="mp-world-progress-head"><strong id="mpWorldProgressTitle">Preparing shared circuit…</strong><span id="mpWorldProgressValue">0%</span></div>
                  <div class="mp-world-progress-track"><i id="mpWorldProgressBar"></i></div>
                  <small id="mpWorldProgressText">Loading track modules and collision data.</small>
                </div>
                <button id="mpCreateRoom" class="btn btn-primary btn-lg mp-main-action" type="button">Create room ${ICON.arrow}</button>
              </div>
            </section>

            <section id="mpJoinView" class="mp-view" hidden>
              <button id="mpJoinBack" class="mp-back" type="button">${ICON.back}<span>Back</span></button>
              <div class="mp-heading"><p class="eyebrow">Join a session</p><h2>Enter room code.</h2><p>Ask the host for the code and enter it below.</p></div>
              <div class="mp-form-card">
                <div class="field"><label for="mpRoomCode">Room code</label><input id="mpRoomCode" class="input input-code mp-code-input" maxlength="16" autocomplete="off" autocapitalize="characters" placeholder="ENTER CODE" spellcheck="false"></div>
                <button id="mpJoinRoom" class="btn btn-primary btn-lg mp-main-action" type="button">Join room ${ICON.arrow}</button>
              </div>
            </section>

            <section id="mpRoomLobbyView" class="mp-view" hidden>
              <div class="mp-heading"><p class="eyebrow" id="mpLobbyKicker">Room ready</p><h2 id="mpLobbyTitle">Your room is ready.</h2><p id="mpLobbySubtitle">Share the code with friends and wait for them to join.</p></div>
              <div class="mp-lobby-grid">
                <div class="mp-room-code-card">
                  <div class="mp-card-label">Room code</div>
                  <strong id="mpDisplayCode">---------</strong>
                  <button id="mpCopyInvite" class="mp-copy-code" type="button" disabled>Copy code</button>
                </div>
                <div class="mp-players-card">
                  <div class="mp-player-card-head"><span class="mp-card-label">Drivers in room</span><strong id="mpPlayerCount">1 / 4</strong></div>
                  <div id="mpRoster" class="mp-roster"><div class="mp-roster-empty">Waiting for drivers…</div></div>
                  <p id="mpStats" class="stats-line">Waiting for peer connection…</p>
                </div>
              </div>
              <p id="mpRaceConfigLine" class="mp-ready-note mp-race-config">5 km generated circuit · 3 laps</p>
              <p id="mpLobbyReady" class="mp-ready-note">Share the room code and wait for other drivers to join.</p>
              <button id="mpStartGameButton" class="btn btn-primary btn-lg mp-main-action" type="button" hidden disabled>START GAME</button>
              <button id="mpReadyButton" class="btn btn-primary btn-lg mp-main-action" type="button" hidden disabled>READY</button>
              <button id="mpLeaveRoom" class="btn btn-ghost mp-leave-action" type="button" disabled>Leave room</button>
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
    </section>
  </main>

  <!-- =====================================================================
       4 · GAME MENU  (opens over the live game; Esc toggles)
       ===================================================================== -->
  <section class="pause" id="pauseMenu" role="dialog" aria-modal="true" aria-labelledby="pauseTitle" hidden>
    <div class="pause-card">
      <header>
        <p class="eyebrow" id="pauseMode">Solo drive</p>
        <h2 id="pauseTitle">Game menu</h2>
        <p class="muted">Driving controls are released while this menu is open. The simulation keeps running.</p>
      </header>
      <div class="pause-actions">
        <button id="pauseResume" class="btn btn-primary btn-lg" type="button">${ICON.play}<span>Resume</span></button>
        <button id="pauseSettings" class="btn btn-secondary" type="button">${ICON.settings}<span>Settings</span></button>
        <button id="resetCar" class="btn btn-secondary" type="button" title="Return car to start (P)">${ICON.reset}<span>Reset car to start</span></button>
        <button id="multiplayerToggle" class="btn btn-secondary" type="button" aria-expanded="false" aria-controls="multiplayerPanel" hidden>${ICON.users}<span>Online room</span></button>
        <button id="returnHome" class="btn btn-danger" type="button" hidden title="Back to main menu">${ICON.power}<span>Exit to main menu</span></button>
      </div>
      <p class="pause-foot"><kbd>Esc</kbd> resume · <kbd>Ctrl</kbd>+<kbd>Tab</kbd> settings</p>
    </div>
  </section>

  <!-- =====================================================================
       5 · SETTINGS DRAWER
       ===================================================================== -->
  <div class="scrim" id="sheetScrim" hidden></div>
  <section class="sheet" id="toolsPanel" role="dialog" aria-label="Settings">
    <header class="sheet-head">
      <div><small>Settings</small><h2>Vehicle &amp; session</h2></div>
      <button id="toolsClose" class="round-btn" type="button" aria-label="Close settings">${ICON.close}</button>
    </header>
    <nav class="sheet-tabs" role="tablist" aria-label="Settings sections">
      <button type="button" role="tab" class="is-active" aria-selected="true" data-sheet-tab="drive">Drive</button>
      <button type="button" role="tab" aria-selected="false" data-sheet-tab="setup">Setup</button>
      <button type="button" role="tab" aria-selected="false" data-sheet-tab="conditions">Conditions</button>
      <button type="button" role="tab" aria-selected="false" data-sheet-tab="telemetry">Telemetry</button>
      <button type="button" role="tab" aria-selected="false" data-sheet-tab="controls">Controls</button>
    </nav>

    <div class="sheet-body">
      <!-- DRIVE -->
      <div class="sheet-pane" data-sheet-pane="drive">
        <section class="card">
          <h3>Vehicle</h3>
          <div class="brand-line"><span class="brand-mark" id="brandMark">F</span><b id="carTitle">Ferrari LaFerrari</b></div>
          <label class="select-wrap" title="Choose car model">
            <span class="sr-only">Vehicle</span>
            <select id="carSelector" class="select" aria-label="Choose car model">
              <option value="laferrari">Ferrari LaFerrari</option>
              <option value="porsche992">Porsche 911 GT3 R (992)</option>
            </select>
          </label>
        </section>

        <section class="card">
          <h3>Camera</h3>
          <div class="tile-grid camera-view-grid">
            <button id="chaseCam" class="tile active" type="button" title="3rd-person camera follows behind the car (V)">3rd person</button>
            <button id="cockpitCam" class="tile" type="button" title="1st-person camera inside the car (I)">1st person</button>
            <button id="topView" class="tile" type="button" title="Top-down view">Top view</button>
            <button id="autoRotate" class="tile" type="button" title="Toggle automatic rotation">Auto rotate</button>
            <button id="resetView" class="tile" type="button" title="Reset camera">Reset view</button>
          </div>
          <div class="stepper" role="group" aria-label="Camera adjust">
            <button class="step" id="rotateLeft" type="button" title="Rotate left" aria-label="Rotate left">${ICON.rotL}</button>
            <button class="step" id="rotateRight" type="button" title="Rotate right" aria-label="Rotate right">${ICON.rotR}</button>
            <button class="step" id="zoomOut" type="button" title="Zoom out" aria-label="Zoom out">${ICON.zoomOut}</button>
            <button class="step" id="zoomIn" type="button" title="Zoom in" aria-label="Zoom in">${ICON.zoomIn}</button>
          </div>
          <div class="look-panel" id="cockpitLookPanel">
            <div><b>Driver look · 1st person</b><small>Drag the driving view to look around, or use the arrows. Your view is saved per car.</small></div>
            <div class="look-pad" role="group" aria-label="Look around in cockpit view">
              <button class="look-arrow look-up" id="cockpitLookUp" type="button" aria-label="Look up" title="Look up">↑</button>
              <button class="look-arrow look-left" id="cockpitLookLeft" type="button" aria-label="Look left" title="Look left">←</button>
              <button class="look-arrow look-down" id="cockpitLookDown" type="button" aria-label="Look down" title="Look down">↓</button>
              <button class="look-arrow look-right" id="cockpitLookRight" type="button" aria-label="Look right" title="Look right">→</button>
            </div>
            <div class="look-actions">
              <button class="btn btn-secondary btn-sm" id="saveCockpitView" type="button">Save cockpit view</button>
              <button class="btn btn-ghost btn-sm" id="resetCockpitView" type="button">Reset saved view</button>
            </div>
            <small id="cockpitViewStatus" class="hint" role="status" aria-live="polite">Camera adjustments are saved when you finish looking around.</small>
          </div>
        </section>

        <section class="card">
          <h3>Driving</h3>
          <div class="tile-grid">
            <button id="autoGear" class="tile" type="button" title="Toggle automatic gearbox">Auto gears: OFF</button>
            <button id="transmissionMode" class="tile" type="button" title="Switch between the default H-pattern training controls and authentic paddle shifting" aria-pressed="false">Transmission: H-pattern</button>
            <button id="rangeBtn" class="tile" type="button" title="Drive / Neutral / Reverse" style="display:none">Range: D</button>
            <button id="soundBtn" class="tile" type="button" title="Toggle car sounds (M)">Sound: tap to start</button>
            <button id="tiltSteering" class="tile" type="button" title="Use phone tilt to steer. Hold the phone straight when enabling.">Tilt steering: OFF</button>
            <button id="fullscreen" class="tile" type="button" title="Full screen" aria-label="Full screen">${ICON.expand}<span>Full screen</span></button>
          </div>
        </section>

        <section class="card" id="cockpitFeedbackGroup" aria-label="Cockpit lighting and driver feedback">
          <h3>Cockpit &amp; feedback</h3>
          <p class="hint">Uses only lighting and moving parts present in the selected model.</p>
          <div class="tile-grid">
            <button id="headlightsToggle" class="tile" type="button" aria-pressed="false">Headlights: OFF</button>
            <button id="wipersToggle" class="tile" type="button" aria-pressed="false">Wipers: N/A</button>
          </div>
          <label class="slider" for="feedbackIntensity">
            <span><b>Feedback intensity</b><output id="feedbackIntensityValue" for="feedbackIntensity">70%</output></span>
            <input id="feedbackIntensity" type="range" min="0" max="100" step="5" value="70" aria-label="Driver feedback intensity">
            <small>Screen shake and vibration strength</small>
          </label>
          <label class="switch" for="mobileHaptics">
            <input id="mobileHaptics" type="checkbox" checked><span class="switch-ui" aria-hidden="true"></span>
            <span class="switch-copy"><b>Mobile haptic feedback</b><small>Vibration pulses on supported touch devices only</small></span>
          </label>
          <p class="hint" id="cockpitFeedbackStatus" role="status" aria-live="polite">Headlights OFF · Feedback 70%</p>
        </section>
      </div>

      <!-- SETUP -->
      <div class="sheet-pane" data-sheet-pane="setup" hidden>
        <section class="card" id="carSetupGroup" aria-label="Live vehicle physics setup">
          <h3>Vehicle setup</h3>
          <p class="hint">Live simulation adjustments, saved separately for each car. When Endurance is enabled, its own tyre selector sets the starting and pit compound.</p>
          <div class="form-grid">
            <label class="setting" for="physicsMode"><span><b>Physics profile</b><small>Custom setup or a new random one each session</small></span>
              <select id="physicsMode" class="select" aria-label="Physics profile mode"><option value="custom" selected>Custom · use saved values</option><option value="random">Random · generate each session</option></select></label>
            <label class="setting" for="engineMap"><span><b>Engine map</b><small>Pedal response and torque</small></span>
              <select id="engineMap" class="select" aria-label="Engine power map"><option value="road" selected>Road</option><option value="sport">Sport · sharper response</option><option value="wet">Wet · reduced torque</option></select></label>
            <label class="setting" for="tyreCompound"><span><b>Tyre compound</b><small>Grip and temperature window</small></span>
              <select id="tyreCompound" class="select" aria-label="Live tyre compound"><option value="soft">Soft · high dry grip</option><option value="medium" selected>Medium · balanced</option><option value="hard">Hard · longer life</option><option value="intermediate">Intermediate · damp</option><option value="wet">Wet · heavy rain</option></select></label>
            <label class="setting" for="suspensionPreset"><span><b>Suspension</b><small>Spring, damping and anti-roll</small></span>
              <select id="suspensionPreset" class="select" aria-label="Suspension setup"><option value="road">Road · softer</option><option value="sport" selected>Sport · balanced</option><option value="track">Track · firmer</option></select></label>
            <label class="setting" for="differentialPreset"><span><b>Rear differential</b><small>Acceleration and coast locking</small></span>
              <select id="differentialPreset" class="select" aria-label="Differential setup"><option value="open">Open · no locking</option><option value="balanced" selected>Balanced · vehicle setup</option><option value="locked">High lock · stronger coupling</option></select></label>
            <label class="setting" id="hybridDeploymentSetting" for="hybridDeployment"><span><b>HY-KERS deployment</b><small>Ferrari electric assist and regeneration</small></span>
              <select id="hybridDeployment" class="select" aria-label="Ferrari hybrid deployment"><option value="balanced">Balanced</option><option value="boost" selected>Boost · full assist</option><option value="harvest">Harvest · stronger regeneration</option></select></label>
          </div>
          <label class="slider" for="frontTyrePressure"><span><b>Front cold pressure</b><output id="frontTyrePressureValue" for="frontTyrePressure">210 kPa</output></span>
            <input id="frontTyrePressure" type="range" min="150" max="280" step="2" value="210" aria-label="Front tyre cold pressure"><small>Changes the contact patch grip response</small></label>
          <label class="slider" for="rearTyrePressure"><span><b>Rear cold pressure</b><output id="rearTyrePressureValue" for="rearTyrePressure">220 kPa</output></span>
            <input id="rearTyrePressure" type="range" min="150" max="280" step="2" value="220" aria-label="Rear tyre cold pressure"><small>Applied to both rear tyres</small></label>
          <p class="hint" id="carSetupStatus" role="status" aria-live="polite">Custom physics · Road map · Medium tyres · Sport suspension · Balanced differential</p>
          <p class="hint" id="physicsModeNote">Custom: your detailed values are used in Solo and Multiplayer.</p>
        </section>

        <section class="card" id="driverAssistsGroup" aria-label="Driver assistance settings">
          <h3>Driver assistance</h3>
          <p class="hint">These systems act through individual wheel forces.</p>
          <div class="form-grid">
            <label class="setting" for="absLevel"><span><b>ABS</b><small>Anti-lock braking</small></span>
              <select id="absLevel" class="select" aria-label="ABS level"><option value="0">OFF</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3" selected>Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option></select></label>
            <label class="setting" for="tcLevel"><span><b>Traction control</b><small>Driven-wheel slip</small></span>
              <select id="tcLevel" class="select" aria-label="Traction control level"><option value="0">OFF</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3" selected>Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option></select></label>
            <label class="setting" for="stabilityControl"><span><b>Stability control</b><small>Yaw correction</small></span>
              <select id="stabilityControl" class="select" aria-label="Stability control"><option value="off">OFF</option><option value="on" selected>ON</option></select></label>
            <label class="setting" for="brakeBalance"><span><b>Brake balance</b><small>Front / rear split</small></span>
              <select id="brakeBalance" class="select" aria-label="Brake balance"><option value="vehicle" selected>Vehicle default</option><option value="56">56% front</option><option value="58">58% front</option><option value="60">60% front</option><option value="62">62% front</option><option value="64">64% front</option><option value="66">66% front</option><option value="68">68% front</option><option value="70">70% front</option><option value="72">72% front</option><option value="74">74% front</option><option value="76">76% front</option><option value="78">78% front</option><option value="80">80% front</option></select></label>
          </div>
          <p class="hint" id="driverAssistStatus" role="status" aria-live="polite">ABS 3 · TC 3 · Stability ON · Vehicle brake balance</p>
        </section>
      </div>

      <!-- CONDITIONS -->
      <div class="sheet-pane" data-sheet-pane="conditions" hidden>
        <section class="card" id="environmentSettingsGroup" aria-label="Weather and aerodynamics settings">
          <h3>Weather &amp; aerodynamics</h3>
          <label class="slider" for="rainIntensity"><span><b>Rain intensity</b><output id="rainIntensityValue" for="rainIntensity">0%</output></span>
            <input id="rainIntensity" type="range" min="0" max="100" step="5" value="0" aria-label="Rain intensity"><small>0% dry · 100% heavy rain</small></label>
          <label class="slider" for="rearWingAdjustment"><span><b>Rear-wing adjustment</b><output id="rearWingValue" for="rearWingAdjustment">50%</output></span>
            <input id="rearWingAdjustment" type="range" min="0" max="100" step="5" value="50" aria-label="Rear wing adjustment"><small>Lower drag to greater downforce</small></label>
          <label class="switch" for="weatherDrying"><input id="weatherDrying" type="checkbox" checked><span class="switch-ui" aria-hidden="true"></span><span class="switch-copy"><b>Allow track drying</b><small>Surface water evaporates when rain stops</small></span></label>
          <p class="hint" id="environmentSettingsStatus" role="status" aria-live="polite">Dry track · Rear wing 50% · Drying ON</p>
        </section>

        <section class="card" id="enduranceSettingsGroup" aria-label="Endurance racing settings">
          <h3>Endurance racing</h3>
          <p class="hint">Optional fuel, tyre wear and pit service for solo driving. Off by default.</p>
          <label class="switch" for="enduranceEnabled"><input id="enduranceEnabled" type="checkbox"><span class="switch-ui" aria-hidden="true"></span><span class="switch-copy"><b>Enable endurance features</b><small>Fuel use, tyre condition and pit stops</small></span></label>
          <div class="form-grid">
            <label class="setting" for="enduranceTyreCompound"><span><b>Starting / pit tyre</b></span>
              <select id="enduranceTyreCompound" class="select" aria-label="Tyre compound"><option value="soft">Soft · maximum dry grip</option><option value="medium" selected>Medium · balanced</option><option value="hard">Hard · long life</option><option value="intermediate">Intermediate · damp track</option><option value="wet">Wet · heavy rain</option></select></label>
            <label class="setting" for="enduranceStartingFuel"><span><b>Starting fuel</b></span>
              <select id="enduranceStartingFuel" class="select" aria-label="Starting fuel level"><option value="100" selected>100% · Full tank</option><option value="75">75%</option><option value="50">50%</option><option value="25">25%</option></select></label>
          </div>
          <div class="check-row" aria-label="Pit stop service options">
            <label><input id="pitChangeTyres" type="checkbox" checked><span>Replace tyres</span></label>
            <label><input id="pitRefuel" type="checkbox" checked><span>Refuel</span></label>
            <label><input id="pitRepair" type="checkbox" checked><span>Repair damage</span></label>
          </div>
          <p class="hint" id="enduranceSettingsStatus" role="status" aria-live="polite">Endurance disabled · Normal driving unchanged</p>
        </section>
      </div>

      <!-- TELEMETRY -->
      <div class="sheet-pane" data-sheet-pane="telemetry" hidden>
        <section class="card">
          <h3>Live telemetry</h3>
          <div class="meter-grid">
            <div class="meter" data-bar="throttleValue"><span>Throttle</span><strong id="throttleValue">0%</strong><i class="meter-bar meter-throttle"><u></u></i></div>
            <div class="meter" data-bar="brakeValue"><span>Brake</span><strong id="brakeValue">0%</strong><i class="meter-bar meter-brake"><u></u></i></div>
            <div class="meter" data-bar="clutchValue"><span>Clutch</span><strong id="clutchValue">0%</strong><i class="meter-bar meter-clutch"><u></u></i></div>
            <div class="meter" data-bar="steerValue" data-bi="360"><span>Steering</span><strong id="steerValue">0°</strong><i class="meter-bar meter-steer"><u></u></i></div>
            <div class="meter"><span>Distance</span><strong id="distValue">0 m</strong></div>
            <div class="meter" data-bar="damageValue" id="tmDamage"><span>Damage</span><strong id="damageValue" data-level="good">0%</strong><i class="meter-bar meter-damage"><u></u></i></div>
            <div class="meter" id="hybridTelemetry" hidden><span>Hybrid battery</span><strong id="hybridSocValue">82%</strong><i class="meter-bar meter-throttle"><u></u></i></div>
          </div>
          <div class="row-action">
            <button id="startEngine" class="btn btn-secondary btn-sm" type="button" title="Press S to start the engine. During the multiplayer starting grid, press S again after the engine starts to mark Ready.">Start engine (S)</button>
          </div>
        </section>
        <section class="card">
          <h3>Physics testing</h3>
          <div class="row-action">
            <div><b>Physics laboratory</b><small class="hint">Isolated scenarios, wheel telemetry and saved comparisons</small></div>
            <button id="openPhysicsTesting" class="btn btn-secondary btn-sm" type="button">Open</button>
          </div>
          <p class="hint" id="physicsTestingEntryStatus">Local testing only · unavailable during multiplayer sessions</p>
        </section>
        <section class="card">
          <h3>About this model</h3>
          <p class="hint" id="footerNote">Ferrari LaFerrari model by SC (Sketchfab).</p>
          <p class="status">Preparing driving systems…</p>
        </section>
      </div>

      <!-- CONTROLS -->
      <div class="sheet-pane" data-sheet-pane="controls" hidden>
        <section class="card" id="keyboardControlsGroup" aria-label="Customise PC controls">
          <div class="card-head"><h3>PC controls</h3><button id="resetKeyboardBindings" class="btn btn-ghost btn-sm" type="button">Reset defaults</button></div>
          <p class="hint">Press Ctrl + Tab to open Settings where your browser allows page shortcuts. Select any action to assign a key; your layout is saved on this device.</p>
          <div id="keyboardBindingsList" class="keybind-groups"></div>
          <p id="keyboardBindingStatus" class="keybind-status" role="status" aria-live="polite">Default controls are active.</p>
          <p class="hint">H-pattern training is the default PC gearbox: hold Shift and select R or gears 1–6; N selects neutral. Press S to start while in neutral.</p>
        </section>
      </div>
    </div>
  </section>

  <!-- =====================================================================
       6 · PHYSICS LABORATORY (developer tool, separate from the HUD)
       ===================================================================== -->
  <!-- Full-screen physics lab stays separate from the normal driving HUD. -->
  <section class="physics-testing-overlay" id="physicsTestingOverlay" role="dialog" aria-modal="true" aria-labelledby="physicsTestingTitle" hidden>
    <header class="physics-testing-header">
      <div><p class="physics-testing-kicker">LOCAL DEVELOPER WORKSPACE</p><h2 id="physicsTestingTitle">Physics Testing</h2><p>Live solver telemetry and repeatable, offline vehicle tests.</p></div>
      <button id="closePhysicsTesting" class="round-btn" type="button" aria-label="Close physics testing">×</button>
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
