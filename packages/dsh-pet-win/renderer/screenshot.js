'use strict';

const api = window.petAPI;
const stage = document.getElementById('stage');
const ctx = stage.getContext('2d');
const hintEl = document.getElementById('hint');
const frameEl = document.getElementById('frame');
const badgeEl = document.getElementById('size-badge');
const toolbarEl = document.getElementById('toolbar');
const subHintEl = document.getElementById('sub-hint');
const textInput = document.getElementById('text-input');
const toastEl = document.getElementById('toast');
const undoBtn = document.getElementById('undo-btn');
const redoBtn = document.getElementById('redo-btn');
const saveBtn = document.getElementById('save-btn');

const COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#0a84ff', '#ffffff', '#1d1d1f'];
const LINE_WIDTHS = [2, 4, 7];
const FONT_SIZES = [14, 18, 24];
const TOOL_SHORTCUTS = { v: 'move', r: 'rect', o: 'ellipse', a: 'arrow', p: 'pen', t: 'text', m: 'mosaic' };

let img = null;
let payload = null;
let viewW = window.innerWidth || 1920;
let viewH = window.innerHeight || 1080;
let scaleX = 1;
let scaleY = 1;
let ready = false;
let finishing = false;

let selection = null; // { x, y, width, height } in viewport DIP coords
let interaction = null;
let tool = 'rect';
let color = COLORS[0];
let widthIndex = 1;
let shapes = [];
let past = [];
let future = [];
let draft = null;
let textSession = null;
let toastTimer = null;

let lastDownAt = 0;
let lastDownX = -1000;
let lastDownY = -1000;
let lastClick = null;

function ptInRect(p, r) {
  return !!r && p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

function normalizeLocalRect(x0, y0, x1, y1, maxW, maxH) {
  const cx0 = Math.max(0, Math.min(maxW, x0));
  const cy0 = Math.max(0, Math.min(maxH, y0));
  const cx1 = Math.max(0, Math.min(maxW, x1));
  const cy1 = Math.max(0, Math.min(maxH, y1));
  return {
    x: Math.round(Math.min(cx0, cx1)),
    y: Math.round(Math.min(cy0, cy1)),
    width: Math.round(Math.abs(cx1 - cx0)),
    height: Math.round(Math.abs(cy1 - cy0)),
  };
}

function moveSelectionBy(r, dx, dy) {
  return {
    x: Math.max(0, Math.min(viewW - r.width, Math.round(r.x + dx))),
    y: Math.max(0, Math.min(viewH - r.height, Math.round(r.y + dy))),
    width: r.width,
    height: r.height,
  };
}

function resizeSelectionBy(orig, handle, dx, dy) {
  let left = orig.x;
  let top = orig.y;
  let right = orig.x + orig.width;
  let bottom = orig.y + orig.height;
  if (handle.includes('w')) left = Math.max(0, Math.min(left + dx, right - 8));
  if (handle.includes('e')) right = Math.min(viewW, Math.max(right + dx, left + 8));
  if (handle.includes('n')) top = Math.max(0, Math.min(top + dy, bottom - 8));
  if (handle.includes('s')) bottom = Math.min(viewH, Math.max(bottom + dy, top + 8));
  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.max(8, Math.round(right - left)),
    height: Math.max(8, Math.round(bottom - top)),
  };
}

function isEventOnUi(event) {
  const target = event.target instanceof Element ? event.target : null;
  return !!target && (target.closest('#toolbar') || target.closest('#text-input'));
}

function pushHistory() {
  past.push(shapes.map((s) => ({ ...s, points: s.points ? s.points.map((p) => ({ ...p })) : undefined })));
  if (past.length > 100) past.shift();
  future = [];
  updateUndoButtons();
}

function updateUndoButtons() {
  undoBtn.disabled = past.length === 0;
  redoBtn.disabled = future.length === 0;
}

function undo() {
  commitTextInput();
  if (!past.length) return;
  future.push(shapes);
  shapes = past.pop();
  updateUndoButtons();
  renderBase();
}

function redo() {
  if (!future.length) return;
  past.push(shapes);
  shapes = future.pop();
  updateUndoButtons();
  renderBase();
}

function buildSwatches() {
  const host = document.getElementById('colors');
  for (const value of COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch${value === color ? ' active' : ''}`;
    btn.style.backgroundColor = value;
    btn.style.setProperty('--swatch-color', value);
    btn.title = `颜色 ${value}`;
    btn.dataset.color = value;
    btn.addEventListener('click', () => setColor(value));
    host.appendChild(btn);
  }
}

function setColor(value) {
  color = value;
  document.querySelectorAll('#colors .swatch').forEach((el) => {
    el.classList.toggle('active', el.dataset.color === value);
  });
}

function setTool(next) {
  commitTextInput();
  tool = next;
  document.querySelectorAll('.tool-btn[data-tool]').forEach((el) => {
    el.classList.toggle('active', el.dataset.tool === tool);
  });
}

function updateCursor(point) {
  if (!selection) {
    document.body.style.cursor = 'crosshair';
    return;
  }
  const target = document.elementFromPoint(point.x, point.y);
  if (target && target.closest('#toolbar')) {
    document.body.style.cursor = 'default';
    return;
  }
  if (ptInRect(point, selection)) {
    document.body.style.cursor = tool === 'move' ? 'move' : (tool === 'text' ? 'text' : 'crosshair');
  } else {
    document.body.style.cursor = 'crosshair';
  }
}

function renderBase() {
  if (!img || !ready) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, stage.width, stage.height);
  ctx.restore();

  ctx.save();
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, viewW, viewH);

  const dim = 'rgba(0, 0, 0, 0.42)';
  ctx.fillStyle = dim;
  if (!selection) {
    ctx.fillRect(0, 0, viewW, viewH);
  } else {
    const { x, y, width, height } = selection;
    ctx.fillRect(0, 0, viewW, y);
    ctx.fillRect(0, y + height, viewW, Math.max(0, viewH - (y + height)));
    ctx.fillRect(0, y, x, height);
    ctx.fillRect(x + width, y, Math.max(0, viewW - (x + width)), height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.translate(x, y);
    for (const shape of shapes) drawShape(shape);
    if (draft) drawShape(draft);
    ctx.restore();
  }
  ctx.restore();
}

function drawTextWithHalo(c, text, x, y, fontSize, fill) {
  c.save();
  c.font = `600 ${fontSize}px "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif`;
  c.textBaseline = 'top';
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(fill);
  let lum = 0;
  if (hex) lum = 0.299 * parseInt(hex[1], 16) + 0.587 * parseInt(hex[2], 16) + 0.114 * parseInt(hex[3], 16);
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = lum < 145 ? 'rgba(255, 255, 255, 0.92)' : 'rgba(0, 0, 0, 0.65)';
  c.strokeText(text, x, y);
  c.fillStyle = fill;
  c.fillText(text, x, y);
  c.restore();
}

function applyMosaic(s) {
  if (!selection || s.width < 1 || s.height < 1) return;
  const sx = Math.max(0, Math.round((selection.x + s.x) * scaleX));
  const sy = Math.max(0, Math.round((selection.y + s.y) * scaleY));
  const sw = Math.min(stage.width - sx, Math.max(1, Math.round(s.width * scaleX)));
  const sh = Math.min(stage.height - sy, Math.max(1, Math.round(s.height * scaleY)));
  if (sw <= 0 || sh <= 0) return;

  const blockPx = Math.max(4, Math.round((s.blockSize || 12) * scaleX));
  const tiny = document.createElement('canvas');
  tiny.width = Math.max(1, Math.ceil(sw / blockPx));
  tiny.height = Math.max(1, Math.ceil(sh / blockPx));
  const tinyCtx = tiny.getContext('2d');
  tinyCtx.drawImage(stage, sx, sy, sw, sh, 0, 0, tiny.width, tiny.height);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(sx, sy, sw, sh);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tiny, 0, 0, tiny.width, tiny.height, sx, sy, tiny.width * blockPx, tiny.height * blockPx);
  ctx.restore();
}

function drawShape(s) {
  ctx.save();
  ctx.strokeStyle = s.color || color;
  ctx.fillStyle = s.color || color;
  ctx.lineWidth = s.lineWidth || 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (s.type) {
    case 'rect':
      ctx.strokeRect(s.x, s.y, s.width, s.height);
      break;
    case 'ellipse':
      if (s.width > 0 && s.height > 0) {
        ctx.beginPath();
        ctx.ellipse(s.x + s.width / 2, s.y + s.height / 2, s.width / 2, s.height / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    case 'arrow': {
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const angle = Math.atan2(dy, dx);
      const headLen = Math.max(10, (s.lineWidth || 4) * 3.4);
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2 - Math.cos(angle) * headLen * 0.35, s.y2 - Math.sin(angle) * headLen * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - headLen * Math.cos(angle - Math.PI / 6), s.y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(s.x2 - headLen * Math.cos(angle + Math.PI / 6), s.y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'pen': {
      const pts = s.points || [];
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, (s.lineWidth || 4) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (pts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i += 1) {
          const mx = (pts[i].x + pts[i + 1].x) / 2;
          const my = (pts[i].y + pts[i + 1].y) / 2;
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      break;
    }
    case 'text':
      drawTextWithHalo(ctx, s.text, s.x, s.y, s.fontSize || 18, s.color || color);
      break;
    case 'mosaic':
      applyMosaic(s);
      break;
    default:
      break;
  }
  ctx.restore();
}

function renderOverlayUi() {
  if (!selection) {
    frameEl.classList.add('hidden');
    toolbarEl.classList.add('hidden');
    subHintEl.classList.add('hidden');
    hintEl.classList.remove('hidden');
    return;
  }

  hintEl.classList.add('hidden');
  frameEl.classList.remove('hidden');
  frameEl.style.left = `${selection.x}px`;
  frameEl.style.top = `${selection.y}px`;
  frameEl.style.width = `${selection.width}px`;
  frameEl.style.height = `${selection.height}px`;
  badgeEl.textContent = `${selection.width} × ${selection.height}`;

  const badgeY = selection.y >= 32 ? selection.y - 27 : selection.y + 6;
  badgeEl.style.left = `${selection.x}px`;
  badgeEl.style.top = `${badgeY}px`;

  if (interaction && interaction.mode === 'new') {
    toolbarEl.classList.add('hidden');
    subHintEl.classList.add('hidden');
    return;
  }

  toolbarEl.classList.remove('hidden');
  subHintEl.classList.remove('hidden');
  const tbW = toolbarEl.offsetWidth || 760;
  const tbH = toolbarEl.offsetHeight || 44;
  const left = Math.max(8, Math.min(viewW - tbW - 8, Math.round(selection.x + (selection.width - tbW) / 2)));
  let top = selection.y + selection.height + 12;
  if (top + tbH > viewH - 8) top = selection.y - tbH - 12;
  if (top < 8) top = Math.max(8, viewH - tbH - 12);
  toolbarEl.style.left = `${left}px`;
  toolbarEl.style.top = `${top}px`;

  const subTop = top + tbH + 6;
  if (subTop + 24 < viewH - 4) {
    subHintEl.classList.remove('hidden');
    subHintEl.style.left = `${Math.max(8, Math.min(viewW - (subHintEl.offsetWidth || 380) - 8, left))}px`;
    subHintEl.style.top = `${subTop}px`;
  } else {
    subHintEl.classList.add('hidden');
  }
}

// Build draft geometry from fixed start point to current point so reverse drags work.
function draftFromPoints(startLocal, curLocal) {
  const lineWidth = LINE_WIDTHS[widthIndex];
  if (tool === 'rect' || tool === 'ellipse' || tool === 'mosaic') {
    return {
      ...normalizeLocalRect(startLocal.x, startLocal.y, curLocal.x, curLocal.y, selection.width, selection.height),
      type: tool,
      color,
      lineWidth,
      blockSize: [8, 12, 18][widthIndex],
    };
  }
  if (tool === 'arrow') {
    return { type: 'arrow', x1: startLocal.x, y1: startLocal.y, x2: curLocal.x, y2: curLocal.y, color, lineWidth };
  }
  return { type: 'pen', points: [startLocal, curLocal], color, lineWidth };
}

function addCommittedShape(shape) {
  pushHistory();
  shapes.push(shape);
}

function commitTextInput() {
  if (!textSession) return;
  const session = textSession;
  textSession = null;
  const text = textInput.value.replace(/\r?\n/g, ' ').trim();
  textInput.classList.add('hidden');
  textInput.value = '';
  if (text && session.rectRef) {
    const localX = session.localX;
    const localY = session.localY;
    const fontSize = FONT_SIZES[session.widthIndex];
    const shape = { type: 'text', x: localX, y: localY, text, color: session.color, fontSize };
    past.push(session.beforeShapes);
    if (past.length > 100) past.shift();
    future = [];
    shapes.push(shape);
    updateUndoButtons();
  }
  renderBase();
  renderOverlayUi();
}

function openTextInput(pt) {
  commitTextInput();
  const localX = Math.max(0, Math.min(selection.width - 20, pt.x - selection.x));
  const localY = Math.max(0, Math.min(selection.height - 24, pt.y - selection.y));
  const fontSize = FONT_SIZES[widthIndex];
  const snapshot = shapes.map((s) => ({ ...s, points: s.points ? s.points.map((p) => ({ ...p })) : undefined }));
  textSession = { localX, localY, color, widthIndex, fontSize, rectRef: selection, beforeShapes: snapshot };
  textInput.style.left = `${selection.x + localX}px`;
  textInput.style.top = `${selection.y + localY}px`;
  textInput.style.fontSize = `${fontSize}px`;
  textInput.style.color = color;
  textInput.value = '';
  textInput.classList.remove('hidden');
  textInput.focus();
}

function showToast(message, ms = 2800) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.title = message;
  toastEl.classList.remove('hidden');
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
}

function buildOutputDataUrl() {
  commitTextInput();
  draft = null;
  renderBase();
  const sx = Math.max(0, Math.round(selection.x * scaleX));
  const sy = Math.max(0, Math.round(selection.y * scaleY));
  const sw = Math.min(stage.width - sx, Math.max(1, Math.round(selection.width * scaleX)));
  const sh = Math.min(stage.height - sy, Math.max(1, Math.round(selection.height * scaleY)));
  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(stage, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL('image/png');
}

function finishCopy() {
  if (finishing || !selection) return;
  finishing = true;
  try {
    const dataUrl = buildOutputDataUrl();
    api.shotFinish(dataUrl);
  } catch {
    finishing = false;
  }
}

async function saveShot() {
  if (!selection || saveBtn.disabled) return;
  commitTextInput();
  saveBtn.disabled = true;
  try {
    const dataUrl = buildOutputDataUrl();
    const result = await api.shotSave(dataUrl);
    if (result?.ok) showToast(`已保存：${result.filePath}`);
    else if (result && !result.canceled) showToast(`保存失败：${result.reason || '未知错误'}`);
  } catch (error) {
    showToast(`保存失败：${error.message || error}`);
  } finally {
    saveBtn.disabled = false;
  }
}

// ------------------------------------------------------------------ events

toolbarEl.addEventListener('pointerdown', (event) => event.stopPropagation());
frameEl.addEventListener('pointerdown', (event) => {
  const handleEl = event.target instanceof Element ? event.target.closest('.handle') : null;
  if (!handleEl || !selection) return;
  event.preventDefault();
  event.stopPropagation();
  interaction = {
    mode: 'resize',
    handle: handleEl.dataset.handle,
    origRect: { ...selection },
    startX: event.clientX,
    startY: event.clientY,
  };
});

window.addEventListener('pointerdown', (event) => {
  if (!ready || !img || finishing || event.button !== 0) return;
  if (isEventOnUi(event)) return;
  event.preventDefault();

  const pt = { x: event.clientX, y: event.clientY };
  const now = performance.now();
  const insideSelection = !!selection && ptInRect(pt, selection);

  // Robust double-click detection: some environments do not synthesize a
  // DOM dblclick after canceled pointerdown events, so track two clicks here.
  if (insideSelection && tool !== 'text' && !textSession && lastClick
    && now - lastClick.at < 500 && Math.hypot(pt.x - lastClick.x, pt.y - lastClick.y) < 8) {
    lastClick = null;
    event.preventDefault();
    finishCopy();
    return;
  }

  if (now - lastDownAt < 350 && Math.hypot(pt.x - lastDownX, pt.y - lastDownY) < 10) {
    lastDownAt = now;
    return;
  }
  lastDownAt = now;
  lastDownX = pt.x;
  lastDownY = pt.y;

  if (textSession) commitTextInput();

  if (selection) {
    if (ptInRect(pt, selection)) {
      if (tool === 'move') {
        interaction = { mode: 'move', origRect: { ...selection }, startX: pt.x, startY: pt.y };
      } else if (tool === 'text') {
        openTextInput(pt);
      } else {
        const localStart = {
          x: Math.max(0, Math.min(selection.width, pt.x - selection.x)),
          y: Math.max(0, Math.min(selection.height, pt.y - selection.y)),
        };
        draft = draftFromPoints(localStart, localStart);
        interaction = { mode: 'draw', localStart };
      }
      renderBase();
      return;
    }
  }

  // Click/drag outside selection starts a fresh selection and clears old marks.
  lastClick = null;
  shapes = [];
  past = [];
  future = [];
  draft = null;
  updateUndoButtons();
  const cx = Math.max(0, Math.min(viewW, pt.x));
  const cy = Math.max(0, Math.min(viewH, pt.y));
  selection = { x: Math.round(cx), y: Math.round(cy), width: 0, height: 0 };
  interaction = { mode: 'new', startX: cx, startY: cy };
  renderBase();
  renderOverlayUi();
});

window.addEventListener('pointermove', (event) => {
  const pt = { x: event.clientX, y: event.clientY };
  if (!interaction) {
    updateCursor(pt);
    return;
  }
  if (interaction.mode === 'new') {
    const x0 = Math.max(0, Math.min(viewW, interaction.startX));
    const y0 = Math.max(0, Math.min(viewH, interaction.startY));
    const x1 = Math.max(0, Math.min(viewW, pt.x));
    const y1 = Math.max(0, Math.min(viewH, pt.y));
    selection = {
      x: Math.round(Math.min(x0, x1)),
      y: Math.round(Math.min(y0, y1)),
      width: Math.round(Math.abs(x1 - x0)),
      height: Math.round(Math.abs(y1 - y0)),
    };
    renderBase();
    renderOverlayUi();
  } else if (interaction.mode === 'move') {
    selection = moveSelectionBy(interaction.origRect, pt.x - interaction.startX, pt.y - interaction.startY);
    renderOverlayUi();
    renderBase();
  } else if (interaction.mode === 'resize') {
    selection = resizeSelectionBy(interaction.origRect, interaction.handle, pt.x - interaction.startX, pt.y - interaction.startY);
    renderOverlayUi();
    renderBase();
  } else if (interaction.mode === 'draw') {
    if (draft && draft.type === 'pen') {
      const lx = Math.max(0, Math.min(selection.width, pt.x - selection.x));
      const ly = Math.max(0, Math.min(selection.height, pt.y - selection.y));
      const pts = draft.points;
      const last = pts[pts.length - 1];
      if (Math.hypot(lx - last.x, ly - last.y) >= 1.2) {
        pts.push({ x: lx, y: ly });
        renderBase();
      }
    } else if (draft) {
      const lx = Math.max(0, Math.min(selection.width, pt.x - selection.x));
      const ly = Math.max(0, Math.min(selection.height, pt.y - selection.y));
      draft = draftFromPoints(interaction.localStart, { x: lx, y: ly });
      renderBase();
    }
  }
});

window.addEventListener('pointerup', (event) => {
  if (event.button !== 0 || !interaction) return;
  const pointerMoved = Math.hypot(event.clientX - interaction.startX, event.clientY - interaction.startY) >= 4;
  let clickCandidate = false;
  if (interaction.mode === 'new') {
    if (selection && (selection.width < 4 || selection.height < 4)) {
      selection = null;
      hintEl.textContent = `拖拽鼠标框选截图区域 · Esc 取消${payload?.hotkeyText ? ` · 当前快捷键 ${payload.hotkeyText}` : ''}`;
    }
  } else if (interaction.mode === 'draw') {
    const finishedDraft = draft;
    draft = null;
    if (finishedDraft) {
      let keep = false;
      if (finishedDraft.type === 'pen') {
        let pathLen = 0;
        for (let i = 1; i < finishedDraft.points.length; i += 1) {
          pathLen += Math.hypot(
            finishedDraft.points[i].x - finishedDraft.points[i - 1].x,
            finishedDraft.points[i].y - finishedDraft.points[i - 1].y,
          );
        }
        keep = pathLen >= 3;
      } else if (finishedDraft.type === 'arrow') {
        keep = Math.hypot(finishedDraft.x2 - finishedDraft.x1, finishedDraft.y2 - finishedDraft.y1) >= 5;
      } else {
        keep = finishedDraft.width >= 3 && finishedDraft.height >= 3;
      }
      if (keep) addCommittedShape(finishedDraft);
      else clickCandidate = !pointerMoved;
    }
  } else if (interaction.mode === 'move') {
    clickCandidate = !pointerMoved;
  }
  if (clickCandidate && selection && ptInRect({ x: event.clientX, y: event.clientY }, selection)) {
    lastClick = { at: performance.now(), x: event.clientX, y: event.clientY };
  } else if (pointerMoved) {
    lastClick = null;
  }
  interaction = null;
  updateCursor({ x: event.clientX, y: event.clientY });
  renderBase();
  renderOverlayUi();
});

window.addEventListener('dblclick', (event) => {
  if (isEventOnUi(event) || !selection || textSession) return;
  if (tool === 'text') return;
  const pt = { x: event.clientX, y: event.clientY };
  if (ptInRect(pt, selection)) {
    event.preventDefault();
    finishCopy();
  }
});

window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

window.addEventListener('keydown', (event) => {
  if (textSession && event.target === textInput) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitTextInput();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      textSession = null;
      textInput.classList.add('hidden');
      textInput.value = '';
    }
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    api.shotCancel();
    return;
  }
  if (event.key === 'Enter' && selection) {
    event.preventDefault();
    finishCopy();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    redo();
    return;
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    const lower = event.key.toLowerCase();
    if (TOOL_SHORTCUTS[lower] && selection) {
      event.preventDefault();
      setTool(TOOL_SHORTCUTS[lower]);
      return;
    }
  }
  if (selection && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const dx = event.key === 'ArrowLeft' ? -step : (event.key === 'ArrowRight' ? step : 0);
    const dy = event.key === 'ArrowUp' ? -step : (event.key === 'ArrowDown' ? step : 0);
    selection = moveSelectionBy(selection, dx, dy);
    renderOverlayUi();
    renderBase();
  }
});

textInput.addEventListener('blur', () => {
  if (textSession) commitTextInput();
});

for (const btn of document.querySelectorAll('.tool-btn[data-tool]')) {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
}
for (const btn of document.querySelectorAll('.width-btn')) {
  btn.addEventListener('click', () => {
    widthIndex = Number(btn.dataset.width) || 0;
    document.querySelectorAll('.width-btn').forEach((el) => el.classList.toggle('active', el === btn));
  });
}
undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
saveBtn.addEventListener('click', saveShot);
document.getElementById('cancel-btn').addEventListener('click', () => api.shotCancel());
document.getElementById('ok-btn').addEventListener('click', finishCopy);

buildSwatches();

api.shotBootstrap().then((data) => {
  if (!data || !data.image) return;
  payload = data;
  hintEl.textContent = `拖拽鼠标框选截图区域 · Esc 取消${data.hotkeyText ? ` · 当前快捷键 ${data.hotkeyText}` : ''}`;
  const image = new Image();
  image.onload = () => {
    img = image;
    viewW = window.innerWidth || data.width || image.naturalWidth;
    viewH = window.innerHeight || data.height || image.naturalHeight;
    scaleX = image.naturalWidth / viewW;
    scaleY = image.naturalHeight / viewH;
    stage.width = image.naturalWidth;
    stage.height = image.naturalHeight;
    stage.style.width = `${viewW}px`;
    stage.style.height = `${viewH}px`;
    ready = true;
    renderBase();
    renderOverlayUi();
  };
  image.src = data.image;
});
