import { appMarkup } from './ui/markup.js';
import { initTrackMap } from '../map/navigation/minimap.js';
import {
  DEFAULT_KEYBOARD_BINDINGS, KEYBOARD_BINDING_GROUPS,
  formatKeyboardCode, getKeyboardBindings, isBindableKeyboardEvent, saveKeyboardBindings
} from './controls/keyboard-bindings.js';

/* --------------------------------------------------------------------------
   Mount
   -------------------------------------------------------------------------- */
const root = document.createElement('div');
root.id = 'app-root';
document.body.append(root);
root.innerHTML = appMarkup;

const $ = id => document.getElementById(id);
const app = root.querySelector('.app');

/* The Home screen's Test card opens a standalone, car-free component viewer.
   It is intentionally lazy-loaded so normal driving sessions do not pay the
   viewer's renderer / OrbitControls setup cost. */
let trackComponentsViewer = null;
let trackComponentsLoading = false;
const trackComponentsButton = root.querySelector('[data-track-components]');
trackComponentsButton?.addEventListener('click', async () => {
  if (trackComponentsLoading || trackComponentsViewer?.isOpen()) return;
  trackComponentsLoading = true;
  trackComponentsButton.disabled = true;
  try {
    if (!trackComponentsViewer) {
      const { initTrackComponentsViewer } = await import('../map/rendering/track-components-viewer.js');
      trackComponentsViewer = initTrackComponentsViewer(root);
    }
    trackComponentsViewer.open();
  } catch (error) {
    trackComponentsViewer?.close();
    console.error('Could not open Track Components Viewer:', error);
    window.alert(`Track Components Viewer could not start. ${error?.message || error}`);
  } finally {
    trackComponentsLoading = false;
    trackComponentsButton.disabled = false;
  }
});

/* --------------------------------------------------------------------------
   Settings sheet
   -------------------------------------------------------------------------- */
const toolsPanel = $('toolsPanel');
const scrim = $('sheetScrim');
let trackMapUI = null;

function setToolsOpen(open) {
  // Keep the Settings entry point consistent: it is available from the
  // mini-map only, never while the expanded full-map view is active.
  if (open && trackMapUI?.isExpanded?.()) return;
  toolsPanel.classList.toggle('is-open', open);
  scrim.hidden = !open;
  if (open) $('toolsClose').focus({ preventScroll: true });
}
trackMapUI = initTrackMap({ onLongPress: () => {
  setToolsOpen(true);
  requestAnimationFrame(() => $('keyboardControlsGroup')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
} });

/* --------------------------------------------------------------------------
   Customisable PC keyboard controls
   -------------------------------------------------------------------------- */
const keyboardBindingsList = $('keyboardBindingsList');
const keyboardBindingStatus = $('keyboardBindingStatus');
let listeningForBinding = null;

function setKeyboardBindingStatus(message, state = '') {
  if (!keyboardBindingStatus) return;
  keyboardBindingStatus.textContent = message;
  keyboardBindingStatus.dataset.state = state;
}

function renderKeyboardBindings() {
  if (!keyboardBindingsList) return;
  const bindings = getKeyboardBindings();
  keyboardBindingsList.replaceChildren();
  for (const group of KEYBOARD_BINDING_GROUPS) {
    const section = document.createElement('section');
    section.className = 'keybind-group';
    const heading = document.createElement('h4');
    heading.textContent = group.title;
    section.append(heading);
    for (const [action, label] of group.actions) {
      const row = document.createElement('div');
      row.className = 'keybind-row';
      const name = document.createElement('span');
      name.className = 'keybind-label';
      name.textContent = label;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `keybind-key${listeningForBinding === action ? ' is-listening' : ''}`;
      button.dataset.keybindAction = action;
      button.textContent = listeningForBinding === action ? 'PRESS KEY…' : formatKeyboardCode(bindings[action]);
      button.setAttribute('aria-label', `Change ${label} key. Current key ${formatKeyboardCode(bindings[action])}`);
      row.append(name, button);
      section.append(row);
    }
    keyboardBindingsList.append(section);
  }
}

keyboardBindingsList?.addEventListener('click', event => {
  const button = event.target.closest('[data-keybind-action]');
  if (!button) return;
  listeningForBinding = button.dataset.keybindAction;
  renderKeyboardBindings();
  setKeyboardBindingStatus('Press the key you want to assign. Press Escape to cancel.');
  keyboardBindingsList.querySelector(`[data-keybind-action="${listeningForBinding}"]`)?.focus({ preventScroll: true });
});

// Capture before the driving engine sees the key, so rebinding never moves the car.
window.addEventListener('keydown', event => {
  if (!listeningForBinding) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.code === 'Escape') {
    listeningForBinding = null;
    renderKeyboardBindings();
    setKeyboardBindingStatus('Key change cancelled.');
    return;
  }
  if (!isBindableKeyboardEvent(event)) {
    setKeyboardBindingStatus('That key is reserved by the browser or by the alternate arrow-key controls. Choose another key.', 'error');
    return;
  }
  const bindings = getKeyboardBindings();
  const conflict = Object.entries(bindings).find(([action, code]) => action !== listeningForBinding && code === event.code);
  if (conflict) {
    const conflictLabel = KEYBOARD_BINDING_GROUPS.flatMap(group => group.actions).find(([action]) => action === conflict[0])?.[1] || conflict[0];
    setKeyboardBindingStatus(`${formatKeyboardCode(event.code)} is already assigned to ${conflictLabel}. Choose another key.`, 'error');
    return;
  }
  try {
    saveKeyboardBindings({ ...bindings, [listeningForBinding]: event.code });
    listeningForBinding = null;
    renderKeyboardBindings();
    setKeyboardBindingStatus('Keyboard layout saved on this device.', 'success');
  } catch (error) {
    setKeyboardBindingStatus(error.message || 'Could not save this key.', 'error');
  }
}, true);

$('resetKeyboardBindings')?.addEventListener('click', () => {
  listeningForBinding = null;
  try {
    saveKeyboardBindings(DEFAULT_KEYBOARD_BINDINGS);
    renderKeyboardBindings();
    setKeyboardBindingStatus('Default PC controls restored.', 'success');
  } catch (error) {
    setKeyboardBindingStatus(error.message || 'Could not restore defaults.', 'error');
  }
});

renderKeyboardBindings();
$('toolsClose').addEventListener('click', () => setToolsOpen(false));
scrim.addEventListener('click', () => setToolsOpen(false));
$('returnHome').addEventListener('click', () => setToolsOpen(false), true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    setToolsOpen(false);
    trackMapUI.setExpanded(false);
  }
});

/* --------------------------------------------------------------------------
   Car picker (home chips + header select stay in sync)
   -------------------------------------------------------------------------- */
const carSelector = $('carSelector');
const chips = [...root.querySelectorAll('[data-car-pick]')];

function syncCar() {
  const id = carSelector.value;
  app.dataset.car = id;
  chips.forEach(chip => chip.setAttribute('aria-checked', String(chip.dataset.carPick === id)));
}
chips.forEach(chip => chip.addEventListener('click', () => {
  if (carSelector.disabled || carSelector.value === chip.dataset.carPick) return;
  carSelector.value = chip.dataset.carPick;
  carSelector.dispatchEvent(new Event('change', { bubbles: true }));
  syncCar();
}));
carSelector.addEventListener('change', syncCar);
syncCar();

/* --------------------------------------------------------------------------
   Collapsible on-screen controls + keep --dock-h in sync for HUD layout
   -------------------------------------------------------------------------- */
const dock = $('dock');
const dockToggle = $('dockToggle');
dockToggle.addEventListener('click', () => {
  const hidden = app.classList.toggle('dock-collapsed');
  dockToggle.setAttribute('aria-expanded', String(!hidden));
  dockToggle.setAttribute('aria-label', hidden ? 'Show on-screen controls' : 'Hide on-screen controls');
});
const setDockHeight = () => app.style.setProperty('--dock-h', `${dock.offsetHeight}px`);
if ('ResizeObserver' in window) new ResizeObserver(setDockHeight).observe(dock);
window.addEventListener('resize', setDockHeight);
setDockHeight();

/* --------------------------------------------------------------------------
   Customisable PC interface controls
   -------------------------------------------------------------------------- */
window.addEventListener('keydown', event => {
  if (event.repeat || event.defaultPrevented || listeningForBinding) return;
  if (!['test', 'open-world', 'multiplayer'].includes(app.dataset.mode) || toolsPanel.classList.contains('is-open')) return;
  if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;

  const bindings = getKeyboardBindings();
  if (event.code === bindings.toggleMap) {
    event.preventDefault();
    trackMapUI?.toggleExpanded?.();
  } else if (event.code === bindings.toggleDock) {
    event.preventDefault();
    dockToggle.click();
  }
}, { passive: false });

/* --------------------------------------------------------------------------
   Live HUD mirroring
   The engine writes plain text into the original readouts. We read those and
   drive the big speed number, RPM bar, telemetry meters and loading chip.
   -------------------------------------------------------------------------- */
const REDLINE_RPM = 9000;
const hudSpeed = $('hudSpeed');
const hudGear = $('hudGear');
const rpmBar = $('rpmBar');
const speedValue = $('speedValue');
const rpmValue = $('rpmValue');
const gearValue = $('gearValue');
const loading = $('loading');
const homeLoad = $('homeLoad');
const homeLoadText = $('homeLoadText');
const homeLoadBar = $('homeLoadBar');
const progressBar = $('progressBar');
const loadTitle = $('loadTitle');
const meters = [...root.querySelectorAll('[data-bar]')].map(el => ({
  el,
  src: $(el.dataset.bar),
  bi: Number(el.dataset.bi) || 0,
  bar: el.querySelector('.tm-bar u'),
  last: null
}));
const tmDamage = $('tmDamage');
const digits = s => parseInt(String(s).replace(/[^\d]/g, ''), 10) || 0;
const signed = s => { const m = String(s).match(/-?\d+/); return m ? parseInt(m[0], 10) : 0; };
const last = {};
let uiTickEnabled = true;

function tick() {
  if (!uiTickEnabled) return;
  if (document.hidden) {
    requestAnimationFrame(tick);
    return;
  }

  const sp = speedValue.textContent;
  if (sp !== last.sp) { last.sp = sp; hudSpeed.textContent = String(digits(sp)); }

  const rp = rpmValue.textContent;
  if (rp !== last.rp) {
    last.rp = rp;
    const ratio = Math.min(1, digits(rp) / REDLINE_RPM);
    rpmBar.style.setProperty('--rpm', ratio.toFixed(3));
    rpmBar.dataset.hot = ratio > 0.9 ? 'true' : 'false';
  }

  const gr = gearValue.textContent.trim();
  if (gr !== last.gr) {
    last.gr = gr;
    hudGear.dataset.g = gr === 'N' ? 'N' : gr.endsWith('R') ? 'R' : 'D';
  }

  for (const m of meters) {
    if (!m.src) continue;
    const t = m.src.textContent;
    if (t === m.last) continue;
    m.last = t;
    if (m.bar) {
      if (m.bi) {
        const v = Math.max(-1, Math.min(1, signed(t) / m.bi));
        m.bar.style.left = `${50 + Math.min(0, v) * 50}%`;
        m.bar.style.width = `${Math.abs(v) * 50}%`;
      } else {
        m.bar.style.width = `${Math.max(0, Math.min(100, digits(t)))}%`;
      }
    }
    if (m.src.dataset.level) m.el.dataset.level = m.src.dataset.level;
  }

  // Home screen: show car-loading progress
  const state = loading.classList.contains('failed') ? 'error' : loading.classList.contains('done') ? 'ready' : 'loading';
  if (state !== last.ls) {
    last.ls = state;
    homeLoad.dataset.state = state;
    homeLoadText.textContent = state === 'ready' ? 'Car ready' : state === 'error' ? 'Could not load car' : 'Loading car…';
  }
  if (state === 'loading') {
    const w = progressBar.style.width || '0%';
    if (w !== last.lw) { last.lw = w; homeLoadBar.style.width = w; }
  }

  // Chips follow the select's disabled state while a model is loading
  if (carSelector.disabled !== last.cd) {
    last.cd = carSelector.disabled;
    chips.forEach(chip => { chip.disabled = carSelector.disabled; });
    if (!carSelector.disabled) syncCar();
  }

  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

/* --------------------------------------------------------------------------
   Boot the game engine
   -------------------------------------------------------------------------- */
async function boot() {
  try {
    await import('./engine/game-engine.js');
  } catch (error) {
    console.error(error);
    // The initial UI has been replaced by the startup error screen; no need
    // to keep mirroring detached HUD nodes on every animation frame.
    uiTickEnabled = false;
    const detail = String(error?.message || error);
    const hint = /module specifier|importmap|three/i.test(detail)
      ? 'Three.js could not be loaded. Use an up-to-date browser, check your internet connection, and open this project through a local web server.'
      : 'Open the project through a local web server (not directly from the file system) so the models, audio and JavaScript modules can load.';
    const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    root.innerHTML = `<main class="startup-error"><div><h1>Simulator could not start</h1><p>${esc(detail)}</p><p>${esc(hint)}</p></div></main>`;
  }
}
boot();
