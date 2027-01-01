'use strict';

const api = window.petAPI;
const canvas = document.getElementById('pet-canvas');
const ctx = canvas.getContext('2d');

const SIZE = 108;
const PADDING = 4;
const ART = 100;
const SCALE = ART / 20;
const CELEBRATE_SECONDS = 1.8;

let sprites = null;
let model = {
  state: 'offline',
  petId: 'pikachu',
  celebrateStart: 0,
  diskAlertStart: 0,
  memoryAlertStart: 0,
  cpuAlertStart: 0,
};
const phaseStart = performance.now();
let lastFrame = 0;

function buildRuns(rows, palette) {
  const runs = [];
  for (let y = 0; y < rows.length; y += 1) {
    const row = rows[y];
    if (typeof row !== 'string') continue;
    let x = 0;
    while (x < row.length) {
      const key = row[x];
      const color = palette[key];
      if (key === '.' || !color) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === key) end += 1;
      runs.push({ x, y, w: end - x, color });
      x = end;
    }
  }
  return runs;
}

function prepareBook(root) {
  const palettes = root.palettes ?? {};
  const out = { idle: {}, working: {} };
  for (const group of ['idle', 'working']) {
    for (const [name, rows] of Object.entries(root[group] ?? {})) {
      const palette = palettes[name];
      if (palette) out[group][name] = buildRuns(rows, palette);
    }
  }
  return out;
}

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  const side = Math.round(SIZE * dpr);
  if (canvas.width !== side || canvas.height !== side) {
    canvas.width = side;
    canvas.height = side;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function draw(now) {
  requestAnimationFrame(draw);
  if (now - lastFrame < 32) return;
  lastFrame = now;

  resizeCanvas();
  ctx.clearRect(0, 0, SIZE, SIZE);
  if (!sprites) return;

  const petId = model.petId in sprites.idle ? model.petId : 'pikachu';
  const frames = model.state === 'working' ? sprites.working : sprites.idle;
  const runs = frames[petId] ?? sprites.idle[petId];
  if (!runs) return;

  const phase = (now - phaseStart) / 1000;
  let offsetX = 0;
  let offsetY = 0;
  switch (model.state) {
    case 'working':
      offsetY = Math.sin(phase * 4) * 4;
      break;
    case 'waiting':
      offsetX = Math.sin(phase * 6) * 2;
      break;
    case 'idle':
    case 'offline':
      offsetY = Math.sin(phase * 1.6) * 1.2;
      break;
    default:
      break;
  }

  const wall = Date.now();
  const elapsed = (start) => (typeof start === 'number' && start > 0 ? (wall - start) / 1000 : Infinity);
  const taskElapsed = elapsed(model.celebrateStart);
  const hopElapsed = Math.min(
    taskElapsed,
    elapsed(model.diskAlertStart),
    elapsed(model.memoryAlertStart),
    elapsed(model.cpuAlertStart),
  );
  const taskCelebrating = taskElapsed >= 0 && taskElapsed < CELEBRATE_SECONDS;
  if (hopElapsed >= 0 && hopElapsed < CELEBRATE_SECONDS) {
    const damping = Math.max(0.25, 1 - hopElapsed / 2);
    offsetY += -Math.abs(Math.sin(hopElapsed * Math.PI * 2.4)) * 30 * damping;
  }

  // Soft ground shadow, drawn at the same relative spot as the macOS app.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
  ctx.beginPath();
  ctx.ellipse(SIZE / 2, 103, 25, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const originX = PADDING + offsetX;
  const originY = PADDING + offsetY;
  for (const run of runs) {
    ctx.fillStyle = run.color;
    ctx.fillRect(originX + run.x * SCALE, originY + run.y * SCALE, run.w * SCALE, SCALE);
  }

  if (taskCelebrating || model.state === 'done') {
    const alpha = 0.5 + 0.4 * Math.sin(phase * 5);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = '#34c759';
    ctx.font = '700 14px "Segoe UI Symbol", "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText('✦', 2, 6);
    ctx.fillText('✦', 92, 0);
    ctx.fillText('✦', 14, 0);
    ctx.globalAlpha = 1;
  }
}

function applyModel(next) {
  if (!next || typeof next !== 'object') return;
  model = { ...model, ...next };
}

api.onModel(applyModel);
api.bootstrap().then((payload) => {
  if (!payload) return;
  sprites = prepareBook(payload.sprites ?? {});
  applyModel(payload.model);
});

const body = document.body;
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    /* Older Chromium builds may not support pointer capture here. */
  }
  body.classList.add('dragging');
  api.beginDrag();
});
canvas.addEventListener('pointerup', (event) => {
  if (event.button !== 0) return;
  try {
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  } catch {
    /* Already released. */
  }
  body.classList.remove('dragging');
  api.endDrag();
});
canvas.addEventListener('pointercancel', (event) => {
  try {
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  } catch {
    /* Already released. */
  }
  body.classList.remove('dragging');
  api.endDrag();
});
window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  api.contextMenu();
});
window.addEventListener('blur', () => body.classList.remove('dragging'));

requestAnimationFrame(draw);
