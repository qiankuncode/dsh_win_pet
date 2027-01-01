'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_SHOT_HOTKEY,
  formatAccelerator,
  validateAccelerator,
  normalizeRect,
  clampRect,
  moveRect,
  resizeRect,
  hitTestHandle,
  pointInRect,
  mosaicGrid,
} = require('../lib/shot-utils');

test('formats accelerators for display in menus and settings', () => {
  assert.equal(DEFAULT_SHOT_HOTKEY, 'CommandOrControl+Shift+A');
  assert.equal(formatAccelerator('CommandOrControl+Shift+A'), 'Ctrl + Shift + A');
  assert.equal(formatAccelerator('Control+Alt+F5'), 'Ctrl + Alt + F5');
  assert.equal(formatAccelerator('Alt+Space'), 'Alt + Space');
  assert.equal(formatAccelerator('Super+K'), 'Win + K');
  assert.equal(formatAccelerator(''), '未设置');
});

test('validates screenshot hotkeys against weak modifiers and reserved combos', () => {
  assert.equal(validateAccelerator('CommandOrControl+Shift+A').valid, true);
  assert.equal(validateAccelerator('Alt+F1').valid, true);
  assert.equal(validateAccelerator('Control+Space').valid, true);
  assert.equal(validateAccelerator('Ctrl+F1').valid, true);

  assert.equal(validateAccelerator('').valid, false);
  assert.equal(validateAccelerator('A').valid, false);
  assert.equal(validateAccelerator('Shift+A').valid, false);
  assert.equal(validateAccelerator('CommandOrControl+Shift').valid, false);
  assert.equal(validateAccelerator('CommandOrControl+FooBar').valid, false);
  assert.equal(validateAccelerator('Alt+F4').valid, false);
  assert.equal(validateAccelerator('CommandOrControl+Alt+P').valid, false);
  assert.match(validateAccelerator('CommandOrControl+Alt+P').reason, /冲突/);
});

test('normalizes selection rectangles drawn in any direction', () => {
  assert.deepEqual(normalizeRect(120, 200, 20, 40), { x: 20, y: 40, width: 100, height: 160 });
  assert.deepEqual(normalizeRect(0, 0, 0, 0), { x: 0, y: 0, width: 0, height: 0 });
});

test('clamps and moves selection rectangles inside display bounds', () => {
  const bounds = { width: 1920, height: 1080 };
  assert.deepEqual(clampRect({ x: -30, y: 1040, width: 200, height: 100 }, bounds), {
    x: 0, y: 980, width: 200, height: 100,
  });
  assert.deepEqual(clampRect({ x: 10, y: 10, width: 5000, height: 2 }, bounds), {
    x: 0, y: 10, width: 1920, height: 8,
  });
  const moved = moveRect({ x: 100, y: 100, width: 200, height: 100 }, -300, 2000, bounds);
  assert.deepEqual(moved, { x: 0, y: 980, width: 200, height: 100 });
});

test('resizes selection by edge and corner handles without inverting', () => {
  const bounds = { width: 500, height: 400 };
  const base = { x: 100, y: 100, width: 200, height: 100 };
  assert.deepEqual(resizeRect(base, 'se', 50, -20, bounds), { x: 100, y: 100, width: 250, height: 80 });
  assert.deepEqual(resizeRect(base, 'nw', -20, -10, bounds), { x: 80, y: 90, width: 220, height: 110 });
  assert.deepEqual(resizeRect(base, 'w', 500, 0, bounds), { x: 292, y: 100, width: 8, height: 100 });
  assert.deepEqual(resizeRect(base, 's', 0, 500, bounds), { x: 100, y: 100, width: 200, height: 300 });
});

test('hit-tests handles and interior points with tolerance', () => {
  const rect = { x: 100, y: 100, width: 200, height: 120 };
  assert.equal(hitTestHandle({ x: 100, y: 100 }, rect), 'nw');
  assert.equal(hitTestHandle({ x: 298, y: 218 }, rect), 'se');
  assert.equal(hitTestHandle({ x: 200, y: 101 }, rect), 'n');
  assert.equal(hitTestHandle({ x: 100, y: 160 }, rect), 'w');
  assert.equal(hitTestHandle({ x: 200, y: 160 }, rect), null);
  assert.equal(pointInRect({ x: 200, y: 160 }, rect), true);
  assert.equal(pointInRect({ x: 50, y: 160 }, rect), false);
});

test('computes mosaic tile grids safely', () => {
  assert.deepEqual(mosaicGrid(100, 50, 12), { cols: 9, rows: 5 });
  assert.deepEqual(mosaicGrid(0, 0, 12), { cols: 1, rows: 1 });
});
