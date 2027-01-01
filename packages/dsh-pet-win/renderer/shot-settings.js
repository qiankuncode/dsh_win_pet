'use strict';

const api = window.petAPI;
const bodyEl = document.getElementById('settings-body');
const recorderEl = document.getElementById('recorder');
const statusEl = document.getElementById('status');
const resetBtn = document.getElementById('reset-btn');
const toggleBtn = document.getElementById('toggle-btn');
const closeBtn = document.getElementById('close-btn');

const MODIFIER_NAMES = new Set(['Control', 'Shift', 'Alt', 'Meta']);
const CODE_KEYS = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Tab: 'Tab',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Minus: '-',
  NumpadSubtract: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  NumpadDivide: '/',
  NumpadMultiply: '*',
  NumpadAdd: 'Plus',
};

let currentHotkey = null;
let defaultHotkey = 'CommandOrControl+Shift+A';
let recording = false;
let applying = false;

function formatParts(accel) {
  if (!accel) return '未启用';
  return accel.split('+').map((part) => {
    switch (part) {
      case 'CommandOrControl':
      case 'Control':
      case 'Ctrl':
        return 'Ctrl';
      case 'Super':
      case 'Meta':
        return 'Win';
      case 'Plus':
        return '+';
      default:
        return part;
    }
  }).join(' + ');
}

function setStatus(text, kind = '') {
  statusEl.textContent = text;
  statusEl.className = `settings-status${kind ? ` ${kind}` : ''}`;
}

function renderState() {
  recorderEl.classList.toggle('recording', recording);
  if (recording) {
    recorderEl.textContent = recorderEl.dataset.preview || '请按下新的快捷键组合…';
  } else {
    recorderEl.textContent = currentHotkey ? formatParts(currentHotkey) : '已禁用（点击重新设置）';
  }
  toggleBtn.textContent = currentHotkey ? '禁用快捷键' : '启用默认快捷键';
  resetBtn.textContent = `恢复默认（${formatParts(defaultHotkey)}）`;
}

function startRecording() {
  if (applying) return;
  recording = true;
  delete recorderEl.dataset.preview;
  renderState();
  setStatus('正在录制：请按下组合键（Esc 取消录制，单独按修饰键不会保存）');
  recorderEl.focus();
}

function stopRecording() {
  recording = false;
  delete recorderEl.dataset.preview;
  renderState();
}

function keyFromEvent(event) {
  const code = event.code || '';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code.toUpperCase();
  if (CODE_KEYS[code]) return CODE_KEYS[code];
  if (/^[a-zA-Z]$/.test(event.key)) return event.key.toUpperCase();
  if (/^[0-9]$/.test(event.key)) return event.key;
  return null;
}

function comboFromEvent(event) {
  if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
    return { cancel: true };
  }
  if (MODIFIER_NAMES.has(event.key)) {
    const mods = [];
    if (event.ctrlKey) mods.push('Ctrl');
    if (event.altKey) mods.push('Alt');
    if (event.shiftKey) mods.push('Shift');
    if (event.metaKey) mods.push('Win');
    return { modifierOnly: true, preview: mods.length ? `${mods.join(' + ')} + …` : '请按下快捷键组合…' };
  }

  const key = keyFromEvent(event);
  if (!key) return { error: '不支持该按键，请换用字母、数字、方向键或 F1–F24 功能键。' };
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    return { error: '请至少搭配 Ctrl、Alt 或 Win 其中一个修饰键（不能只用 Shift + 字母）。' };
  }

  const parts = [];
  if (event.ctrlKey) parts.push('CommandOrControl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  if (event.metaKey) parts.push('Super');
  parts.push(key);
  return { accelerator: parts.join('+') };
}

async function applyAccelerator(accelerator) {
  if (applying) return;
  applying = true;
  setStatus('正在注册快捷键…');
  try {
    const result = await api.shotSettingsApply(accelerator);
    if (result?.ok) {
      currentHotkey = result.hotkey;
      stopRecording();
      if (currentHotkey) setStatus(`已保存并生效：${formatParts(currentHotkey)}`, 'ok');
      else setStatus('已禁用全局截图快捷键。仍可从右键菜单点击「截图」。', 'ok');
    } else {
      setStatus(`无法使用：${result?.reason || '快捷键注册失败，请换一组按键'}`, 'error');
      if (recording) {
        delete recorderEl.dataset.preview;
        renderState();
      }
    }
  } catch (error) {
    setStatus(`设置失败：${error.message || error}`, 'error');
  } finally {
    applying = false;
  }
}

recorderEl.addEventListener('click', startRecording);
recorderEl.addEventListener('keydown', (event) => {
  if (!recording && event.key === 'Enter') {
    event.preventDefault();
    startRecording();
  }
});

window.addEventListener('keydown', (event) => {
  if (!recording) {
    if (event.key === 'Escape') {
      event.preventDefault();
      api.closeShotSettings();
    }
    return;
  }
  event.preventDefault();
  event.stopPropagation();

  const combo = comboFromEvent(event);
  if (combo.cancel) {
    stopRecording();
    setStatus('已取消本次录制，保留原快捷键。');
    return;
  }
  if (combo.modifierOnly) {
    recorderEl.dataset.preview = combo.preview;
    renderState();
    return;
  }
  if (combo.error) {
    setStatus(combo.error, 'error');
    delete recorderEl.dataset.preview;
    renderState();
    return;
  }
  applyAccelerator(combo.accelerator);
});

resetBtn.addEventListener('click', () => {
  stopRecording();
  applyAccelerator(defaultHotkey);
});

toggleBtn.addEventListener('click', () => {
  stopRecording();
  applyAccelerator(currentHotkey ? null : defaultHotkey);
});

closeBtn.addEventListener('click', () => api.closeShotSettings());

api.shotSettingsBootstrap().then((data) => {
  if (!data) return;
  currentHotkey = data.hotkey || null;
  defaultHotkey = data.defaultHotkey || defaultHotkey;
  if (data.dark) bodyEl.classList.add('dark');
  renderState();
});
