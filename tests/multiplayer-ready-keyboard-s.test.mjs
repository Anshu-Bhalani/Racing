import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const game = readFileSync(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
const bindings = readFileSync(new URL('../ui/js/keyboard-bindings.js', import.meta.url), 'utf8');
const markup = readFileSync(new URL('../ui/js/markup.js', import.meta.url), 'utf8');

function section(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing source marker: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

test('the configured Start Engine key (default S) toggles Ready after the engine is running on the multiplayer grid', () => {
  const handler = section(game, 'window.addEventListener("keydown", (event) => {', '}, { passive: false });');
  assert.match(bindings, /startEngine:\s*'KeyS'/);
  assert.match(handler, /if \(action\("startEngine"\)\)/);
  assert.match(handler, /if \(isMultiplayerGridPreparation\(\) && engineRunning && !engineStarting && !engineStalled\)/);
  assert.match(handler, /toggleLocalMultiplayerReady\(\);\s*renderControlUI\(\);/);
  assert.match(handler, /else \{\s*requestEngineStart\(\);/);
});

test('holding S cannot repeatedly toggle multiplayer Ready', () => {
  const handler = section(game, 'window.addEventListener("keydown", (event) => {', '}, { passive: false });');
  const startActionAt = handler.indexOf('if (action("startEngine")) {');
  assert.notEqual(startActionAt, -1);
  const startAction = handler.slice(startActionAt);
  assert.match(startAction, /if \(event\.repeat\) return/);
});

test('Ready instructions tell PC players to press S again after starting the engine', () => {
  assert.match(game, /press \$\{engineStartKeyLabel\} again to mark Ready/i);
  assert.match(markup, /press S again after the engine starts to mark Ready/i);
  assert.match(bindings, /Start engine \/ Multiplayer Ready/);
});
