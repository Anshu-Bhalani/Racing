/**
 * User-customisable PC keyboard layout.
 * Values are KeyboardEvent.code strings so bindings are layout-independent.
 */
export const KEYBOARD_BINDINGS_STORAGE_KEY = 'ferrari-porsche.keyboard-bindings.v2';

export const DEFAULT_KEYBOARD_BINDINGS = Object.freeze({
  // Driving and manual transmission
  accelerate: 'KeyW',
  steerLeft: 'KeyA',
  steerRight: 'KeyD',
  clutch: 'ShiftLeft',
  brake: 'Space',
  reverse: 'KeyR',
  gear1: 'Digit1',
  gear2: 'Digit2',
  gear3: 'Digit3',
  gear4: 'Digit4',
  gear5: 'Digit5',
  gear6: 'Digit6',
  neutral: 'KeyN',

  // Engine and transmission modes
  startEngine: 'KeyS',
  toggleAutoGear: 'KeyG',
  toggleTransmissionMode: 'KeyQ',
  paddleUp: 'PageUp',
  paddleDown: 'PageDown',
  autoDrive: 'KeyU',
  autoNeutral: 'KeyJ',
  autoReverse: 'KeyK',

  // Vehicle actions
  resetCar: 'KeyP',
  toggleTiltSteering: 'KeyT',
  toggleSound: 'KeyM',

  // Camera
  cameraChase: 'KeyV',
  cameraCockpit: 'KeyI',
  cameraTopView: 'KeyB',
  cameraAutoRotate: 'KeyO',
  cameraReset: 'KeyC',
  cameraRotateLeft: 'BracketLeft',
  cameraRotateRight: 'BracketRight',
  cameraZoomIn: 'Equal',
  cameraZoomOut: 'Minus',
  cockpitLookUp: 'Numpad8',
  cockpitLookDown: 'Numpad2',
  cockpitLookLeft: 'Numpad4',
  cockpitLookRight: 'Numpad6',
  saveCockpitView: 'Numpad5',
  resetCockpitView: 'Numpad0',

  // Map and display
  toggleMap: 'KeyF',
  toggleDock: 'KeyH',
  fullscreen: 'KeyX',

  // Session
  toggleMultiplayerPanel: 'KeyY'
});

export const KEYBOARD_BINDING_GROUPS = Object.freeze([
  {
    title: 'Driving',
    actions: [
      ['accelerate', 'Accelerate'],
      ['steerLeft', 'Steer left'],
      ['steerRight', 'Steer right'],
      ['brake', 'Brake'],
      ['clutch', 'Clutch / hold to shift']
    ]
  },
  {
    title: 'Manual transmission',
    actions: [
      ['reverse', 'Reverse gear'],
      ['neutral', 'Neutral gear'],
      ['gear1', '1st gear'],
      ['gear2', '2nd gear'],
      ['gear3', '3rd gear'],
      ['gear4', '4th gear'],
      ['gear5', '5th gear'],
      ['gear6', '6th gear']
    ]
  },
  {
    title: 'Automatic & authentic transmission',
    actions: [
      ['toggleAutoGear', 'Toggle automatic gearbox'],
      ['toggleTransmissionMode', 'Toggle H-pattern / authentic paddles'],
      ['paddleUp', 'Authentic transmission upshift'],
      ['paddleDown', 'Authentic transmission downshift'],
      ['autoDrive', 'Select Drive (D)'],
      ['autoNeutral', 'Select Neutral (N)'],
      ['autoReverse', 'Select Reverse (R)']
    ]
  },
  {
    title: 'Vehicle',
    actions: [
      ['startEngine', 'Start engine / Multiplayer Ready'],
      ['resetCar', 'Reset car'],
      ['toggleTiltSteering', 'Toggle tilt steering'],
      ['toggleSound', 'Toggle sound']
    ]
  },
  {
    title: 'Camera',
    actions: [
      ['cameraChase', '3rd-person camera'],
      ['cameraCockpit', '1st-person camera'],
      ['cameraTopView', 'Top-down view'],
      ['cameraAutoRotate', 'Toggle camera auto-rotate'],
      ['cameraReset', 'Reset camera'],
      ['cameraRotateLeft', 'Rotate camera left'],
      ['cameraRotateRight', 'Rotate camera right'],
      ['cameraZoomIn', 'Zoom camera in'],
      ['cameraZoomOut', 'Zoom camera out'],
      ['cockpitLookUp', 'Cockpit look up'],
      ['cockpitLookDown', 'Cockpit look down'],
      ['cockpitLookLeft', 'Cockpit look left'],
      ['cockpitLookRight', 'Cockpit look right'],
      ['saveCockpitView', 'Save cockpit view'],
      ['resetCockpitView', 'Reset saved cockpit view']
    ]
  },
  {
    title: 'Map & display',
    actions: [
      ['toggleMap', 'Toggle mini-map / full map'],
      ['toggleDock', 'Show / hide driving controls'],
      ['fullscreen', 'Toggle full screen']
    ]
  },
  {
    title: 'Session',
    actions: [
      ['toggleMultiplayerPanel', 'Open / close online room panel']
    ]
  }
]);

const ACTION_IDS = new Set(KEYBOARD_BINDING_GROUPS.flatMap(group => group.actions.map(([id]) => id)));
let cachedBindings = null;

const RESERVED_CODES = new Set([
  'Escape', 'Tab', 'Enter', 'Backspace', 'CapsLock',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight', 'ContextMenu', 'Pause', 'PrintScreen'
]);

export function isBindableKeyboardEvent(event) {
  if (!event || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return false;
  const code = event.code;
  return typeof code === 'string' && code.length > 0 && code !== 'Unidentified' && !RESERVED_CODES.has(code);
}

export function isBindableCode(code) {
  return typeof code === 'string' && code.length > 0 && code !== 'Unidentified' && !RESERVED_CODES.has(code);
}

function loadKeyboardBindings() {
  if (cachedBindings) return cachedBindings;
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(KEYBOARD_BINDINGS_STORAGE_KEY) || 'null');
  } catch (_) {
    stored = null;
  }

  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    cachedBindings = { ...DEFAULT_KEYBOARD_BINDINGS };
    return cachedBindings;
  }

  const result = { ...DEFAULT_KEYBOARD_BINDINGS };
  const used = new Set();
  for (const action of Object.keys(DEFAULT_KEYBOARD_BINDINGS)) {
    const candidate = stored[action];
    if (ACTION_IDS.has(action) && isBindableCode(candidate) && !used.has(candidate)) {
      result[action] = candidate;
      used.add(candidate);
    } else {
      const fallback = DEFAULT_KEYBOARD_BINDINGS[action];
      if (!used.has(fallback)) used.add(fallback);
    }
  }
  // A malformed or conflicting saved layout should never leave two actions on
  // the same key. Restore the complete defaults rather than guessing intent.
  if (new Set(Object.values(result)).size !== Object.keys(result).length) {
    cachedBindings = { ...DEFAULT_KEYBOARD_BINDINGS };
    return cachedBindings;
  }
  cachedBindings = result;
  return cachedBindings;
}

export function getKeyboardBindings() {
  return { ...loadKeyboardBindings() };
}

export function saveKeyboardBindings(bindings) {
  const next = {};
  const used = new Set();
  for (const action of Object.keys(DEFAULT_KEYBOARD_BINDINGS)) {
    const code = bindings?.[action];
    if (!ACTION_IDS.has(action) || !isBindableCode(code) || used.has(code)) {
      throw new Error('Each PC control must have a unique, valid key.');
    }
    next[action] = code;
    used.add(code);
  }
  try {
    localStorage.setItem(KEYBOARD_BINDINGS_STORAGE_KEY, JSON.stringify(next));
  } catch (_) {
    throw new Error('The browser could not save your keyboard layout. Check local storage permissions.');
  }
  cachedBindings = next;
  return { ...next };
}

export function getBoundKeyCode(action, bindings) {
  const active = bindings || loadKeyboardBindings();
  return active[action] || DEFAULT_KEYBOARD_BINDINGS[action] || null;
}

export function formatKeyboardCode(code) {
  if (!code) return '—';
  if (code === 'Space') return 'SPACE';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`;
  if (code.startsWith('Arrow')) return ({ ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[code] || code);
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Equal') return '=';
  if (code === 'Minus') return '-';
  return code.replace(/([A-Z])/g, ' $1').trim().toUpperCase();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === KEYBOARD_BINDINGS_STORAGE_KEY) cachedBindings = null;
  });
}
