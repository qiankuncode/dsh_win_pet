'use strict';

const api = window.petAPI;
const rowsEl = document.getElementById('rows');
const footersEl = document.getElementById('footers');
const ROOT = document.documentElement;
const measureCanvas = document.createElement('canvas').getContext('2d');

const FONT_TITLE = '600 12px "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
const FONT_STATE = '11px "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif';
const ROW_HEIGHT = 22;
const FOOTER_HEIGHT = 20;
const VERTICAL_PADDING = 8;

let lastSizeKey = '';

function truncateChars(value, limit = 20) {
  const chars = Array.from(String(value ?? ''));
  return chars.length > limit ? `${chars.slice(0, limit).join('')}…` : chars.join('');
}

function measure(text, font) {
  measureCanvas.font = font;
  return measureCanvas.measureText(String(text ?? '')).width;
}

function computeSize(model) {
  let widest = 150;
  const rows = model.rows ?? [];
  for (const row of rows) {
    const title = truncateChars(row.title, 20);
    widest = Math.max(widest, 24 + measure(title, FONT_TITLE) + 14 + measure(row.label, FONT_STATE) + 22);
  }
  if (model.placeholder) {
    widest = Math.max(widest, measure(model.placeholder, FONT_TITLE) + 32);
  }
  const footers = model.footers ?? [];
  for (const footer of footers) {
    widest = Math.max(widest, measure(footer.text, FONT_STATE) + 40);
  }
  const width = Math.min(360, Math.max(150, Math.ceil(widest)));
  const rowCount = Math.max(1, rows.length);
  const height = VERTICAL_PADDING * 2 + rowCount * ROW_HEIGHT + footers.length * FOOTER_HEIGHT;
  return { width, height };
}

function render(model) {
  if (!model) return;
  ROOT.classList.toggle('dark', model.dark === true);
  if (model.accent) ROOT.style.setProperty('--accent', model.accent);

  const rows = model.rows ?? [];
  rowsEl.replaceChildren();
  if (rows.length === 0) {
    const placeholder = document.createElement('div');
    placeholder.className = 'placeholder';
    placeholder.textContent = model.placeholder ?? '· 待机中';
    rowsEl.appendChild(placeholder);
  } else {
    for (const row of rows) {
      const element = document.createElement('div');
      element.className = `row${row.done ? ' done' : ''}`;
      element.dataset.key = row.key;

      const mark = document.createElement('span');
      mark.className = `mark tone-${row.state}`;
      mark.textContent = row.mark;

      const title = document.createElement('span');
      title.className = 'title';
      title.textContent = row.title;

      const label = document.createElement('span');
      label.className = 'state';
      label.textContent = row.label;

      element.append(mark, title, label);
      if (row.done) {
        element.addEventListener('click', () => api.dismiss(row.key));
      }
      rowsEl.appendChild(element);
    }
  }

  footersEl.replaceChildren();
  for (const footer of model.footers ?? []) {
    const tone = footer.tone ?? 0;
    const row = document.createElement('div');
    row.className = `footer-row tone-${tone}`;

    const mark = document.createElement('span');
    mark.className = 'mark';
    mark.textContent = tone > 0 ? '!' : '·';

    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = footer.text;

    row.append(mark, text);
    footersEl.appendChild(row);
  }

  const size = computeSize(model);
  const key = `${size.width}x${size.height}`;
  if (key !== lastSizeKey) {
    lastSizeKey = key;
    api.reportSize(size.width, size.height);
  }
}

api.onPanelModel(render);
api.panelBootstrap().then((model) => {
  if (model) render(model);
});
window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  api.panelContextMenu();
});
