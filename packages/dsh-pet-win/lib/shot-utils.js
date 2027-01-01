'use strict';

const DEFAULT_SHOT_HOTKEY = 'CommandOrControl+Shift+A';
const PET_TOGGLE_HOTKEY = 'CommandOrControl+Alt+P';

const MODIFIER_KEYS = new Set([
  'CommandOrControl', 'CommandOrCtrl', 'CmdOrCtrl', 'Cmd', 'Command',
  'Control', 'Ctrl', 'Alt', 'Option', 'AltGr', 'Shift', 'Meta', 'Super',
]);

const NAMED_KEYS = new Set([
  'Space', 'Enter', 'Return', 'Backspace', 'Tab', 'Delete', 'Insert',
  'Home', 'End', 'PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right',
  'Plus', 'minus', '-', '=', '[', ']', '\\', ';', "'", ',', '.', '/', '`',
]);

function normalizeAcceleratorKey(key) {
  const raw = String(key || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();
  for (const m of MODIFIER_KEYS) {
    if (m.toLowerCase() === lower) {
      if (m === 'CommandOrCtrl' || m === 'CmdOrCtrl' || m === 'Cmd' || m === 'Command') return 'CommandOrControl';
      if (m === 'Control' || m === 'Ctrl') return 'Control';
      if (m === 'Option') return 'Alt';
      return m;
    }
  }
  if (/^f([1-9]|1\d|2[0-4])$/i.test(raw)) return raw.toUpperCase();
  if (/^[a-z0-9]$/i.test(raw)) return raw.toUpperCase();
  if (lower === 'plus' || raw === '+') return 'Plus';
  if (NAMED_KEYS.has(raw)) return raw;
  return raw;
}

function parseAccelerator(accelerator) {
  if (typeof accelerator !== 'string' || !accelerator.trim()) return [];
  return accelerator.split('+').map((part) => normalizeAcceleratorKey(part)).filter(Boolean);
}

function formatAccelerator(accelerator) {
  const parts = parseAccelerator(accelerator);
  if (!parts.length) return '未设置';
  return parts
    .map((part) => {
      switch (part) {
        case 'CommandOrControl':
        case 'Control':
          return 'Ctrl';
        case 'Super':
        case 'Meta':
          return 'Win';
        case 'Plus':
          return '+';
        default:
          return part;
      }
    })
    .join(' + ');
}

/**
 * Pure validation of a non-empty Electron accelerator string.
 * Returns { valid: boolean, reason: string|null }.
 */
function validateAccelerator(accelerator, options = {}) {
  const petHotkey = options.petHotkey || PET_TOGGLE_HOTKEY;
  const parts = parseAccelerator(accelerator);
  if (!parts.length) return { valid: false, reason: '快捷键不能为空' };
  const mods = parts.filter((p) => MODIFIER_KEYS.has(p) || ['Control', 'Alt', 'Shift', 'Meta', 'Super'].includes(p));
  const keys = parts.filter((p) => !mods.includes(p));
  if (keys.length !== 1) return { valid: false, reason: '请设置一个主按键（字母、数字或功能键）' };

  const canonicalKey = normalizeAcceleratorKey(keys[0]);
  const validKey = /^[A-Z0-9]$/.test(canonicalKey)
    || /^F([1-9]|1\d|2[0-4])$/.test(canonicalKey)
    || NAMED_KEYS.has(canonicalKey)
    || canonicalKey === 'Plus';
  if (!validKey) return { valid: false, reason: `不支持的主按键：${keys[0]}` };

  const hasStrongMod = mods.some((m) => ['CommandOrControl', 'Control', 'Alt', 'Meta', 'Super'].includes(m));
  if (!hasStrongMod) return { valid: false, reason: '请至少搭配 Ctrl、Alt 或 Win 键' };

  if (mods.includes('Alt') && canonicalKey === 'F4') {
    return { valid: false, reason: 'Alt+F4 是系统关闭窗口快捷键，不能占用' };
  }

  const canonical = [...new Set(mods.map(normalizeAcceleratorKey)), canonicalKey].join('+');
  const petCanonical = [...new Set(parseAccelerator(petHotkey))].join('+');
  if (canonical.toLowerCase() === petCanonical.toLowerCase()) {
    return { valid: false, reason: `与显示/隐藏宠物快捷键（${formatAccelerator(petHotkey)}）冲突` };
  }
  return { valid: true, reason: null, canonical };
}

function normalizeRect(x0, y0, x1, y1) {
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.max(0, Math.round(Math.abs(x1 - x0))),
    height: Math.max(0, Math.round(Math.abs(y1 - y0))),
  };
}

function clampRect(rect, bounds, minSize = 8) {
  const bw = bounds.width;
  const bh = bounds.height;
  const minW = Math.min(minSize, bw);
  const minH = Math.min(minSize, bh);
  const width = Math.max(minW, Math.min(Math.round(rect.width), bw));
  const height = Math.max(minH, Math.min(Math.round(rect.height), bh));
  const x = Math.max(0, Math.min(Math.round(rect.x), bw - width));
  const y = Math.max(0, Math.min(Math.round(rect.y), bh - height));
  return { x, y, width, height };
}

function moveRect(rect, dx, dy, bounds) {
  return clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy }, bounds);
}

function resizeRect(rect, handle, dx, dy, bounds, minSize = 8) {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.width;
  let bottom = rect.y + rect.height;

  if (handle.includes('w')) left = Math.max(0, Math.min(left + dx, right - minSize));
  if (handle.includes('e')) right = Math.min(bounds.width, Math.max(right + dx, left + minSize));
  if (handle.includes('n')) top = Math.max(0, Math.min(top + dy, bottom - minSize));
  if (handle.includes('s')) bottom = Math.min(bounds.height, Math.max(bottom + dy, top + minSize));

  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.max(1, Math.round(right - left)),
    height: Math.max(1, Math.round(bottom - top)),
  };
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function hitTestHandle(point, rect, tolerance = 8) {
  const nearX = (value) => Math.abs(point.x - value) <= tolerance;
  const nearY = (value) => Math.abs(point.y - value) <= tolerance;
  const insideSpanX = point.x >= rect.x - tolerance && point.x <= rect.x + rect.width + tolerance;
  const insideSpanY = point.y >= rect.y - tolerance && point.y <= rect.y + rect.height + tolerance;

  if (nearX(rect.x) && nearY(rect.y)) return 'nw';
  if (nearX(rect.x + rect.width) && nearY(rect.y)) return 'ne';
  if (nearX(rect.x) && nearY(rect.y + rect.height)) return 'sw';
  if (nearX(rect.x + rect.width) && nearY(rect.y + rect.height)) return 'se';
  if (nearY(rect.y) && insideSpanX) return 'n';
  if (nearY(rect.y + rect.height) && insideSpanX) return 's';
  if (nearX(rect.x) && insideSpanY) return 'w';
  if (nearX(rect.x + rect.width) && insideSpanY) return 'e';
  return null;
}

function pointInRect(point, rect, padding = 0) {
  return point.x >= rect.x - padding
    && point.x <= rect.x + rect.width + padding
    && point.y >= rect.y - padding
    && point.y <= rect.y + rect.height + padding;
}

function mosaicGrid(pixelWidth, pixelHeight, blockPixels) {
  const block = Math.max(1, Math.round(blockPixels) || 1);
  return {
    cols: Math.max(1, Math.ceil(Math.max(1, pixelWidth) / block)),
    rows: Math.max(1, Math.ceil(Math.max(1, pixelHeight) / block)),
  };
}

module.exports = {
  DEFAULT_SHOT_HOTKEY,
  PET_TOGGLE_HOTKEY,
  formatAccelerator,
  validateAccelerator,
  normalizeRect,
  clampRect,
  moveRect,
  resizeRect,
  hitTestHandle,
  pointInRect,
  mosaicGrid,
};
