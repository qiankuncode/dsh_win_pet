'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  ipcMain,
  screen,
  nativeImage,
  clipboard,
  ClipboardItem,
  desktopCapturer,
  dialog,
  nativeTheme,
  systemPreferences,
  globalShortcut,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const { DiskProbe, MemoryProbe, CPUProbe, formatBytes } = require('./lib/metrics');
const { PET_IDS, rowView, computePetState, PetState } = require('./lib/model');
const { DEFAULT_SHOT_HOTKEY, formatAccelerator, validateAccelerator } = require('./lib/shot-utils');

const APP_DIR = __dirname;
const DEBUG = process.env.DSH_PET_DEBUG === '1';
const LOG_FILE = process.env.DSH_PET_DEBUG_FILE || path.join(os.tmpdir(), 'dsh-pet-win-debug.log');

const PET_SIDE = 108;
const PANEL_MIN_WIDTH = 150;
const PANEL_MAX_WIDTH = 360;
const PANEL_GAP = 6;
const DEFAULT_MARGIN = { right: 24, bottom: 80 };

const PET_CATALOG = [
  { id: 'pikachu', name: '皮卡丘' },
  { id: 'bulbasaur', name: '妙蛙种子' },
  { id: 'charmander', name: '小火龙' },
  { id: 'squirtle', name: '杰尼龟' },
  { id: 'jigglypuff', name: '胖丁' },
  { id: 'snorlax', name: '卡比兽' },
];

function debugLog(message) {
  if (!DEBUG) return;
  try {
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch {
    /* Debug output must never break the pet. */
  }
}

function resolveStatusPath() {
  if (process.env.DSH_PET_STATUS) return path.resolve(process.env.DSH_PET_STATUS);
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'pet', 'status.json');
}

class PetController {
  constructor() {
    this.statusPath = resolveStatusPath();
    this.statePath = path.join(app.getPath('userData'), 'state.json');

    const persisted = this.readPersisted();
    this.model = new PetState({ dismissed: persisted.dismissed, retained: persisted.retained });
    this.petId = PET_IDS.includes(persisted.petId) ? persisted.petId : 'pikachu';
    this.origin = this.normaliseOrigin(persisted.origin);
    this.sprites = this.readSprites();

    this.petWin = null;
    this.panelWin = null;
    this.tray = null;
    this.hidden = false;
    this.panelHidden = persisted.panelHidden === true;
    this.screenshotHotkey = persisted.screenshotHotkey !== undefined
      ? (typeof persisted.screenshotHotkey === 'string' && persisted.screenshotHotkey ? persisted.screenshotHotkey : null)
      : DEFAULT_SHOT_HOTKEY;
    if (this.screenshotHotkey && !validateAccelerator(this.screenshotHotkey).valid) {
      this.screenshotHotkey = DEFAULT_SHOT_HOTKEY;
    }
    this.registeredShotAccelerator = null;
    this.shotHotkeyRegistered = false;
    this.shotSession = null;
    this.shotCapturing = false;
    this.shotSettingsWin = null;
    this.panelReady = false;
    this.panelSize = { width: 200, height: 98 };
    this.dragging = null;
    this.dragTimer = null;
    this.timers = [];
    this.cpuSeedTimer = null;

    this.diskProbe = new DiskProbe();
    this.cpuProbe = new CPUProbe();
    this.disk = { text: '', tone: 0, alertStart: 0 };
    this.memory = { text: '', tone: 0, alertStart: 0 };
    this.cpu = { text: '', tone: 0, alertStart: 0 };

    this.lastPetKey = '';
    this.lastPanelKey = '';
    this.petState = 'offline';
    this.petModelCache = {
      state: 'offline',
      petId: this.petId,
      celebrateStart: 0,
      diskAlertStart: 0,
      memoryAlertStart: 0,
      cpuAlertStart: 0,
    };
    this.panelModelCache = {
      rows: [],
      placeholder: '· DSH 未运行',
      footers: [],
      dark: nativeTheme.shouldUseDarkColors,
      accent: this.accentColor(),
    };

    this.registerIpc();
  }

  // ---------------------------------------------------------------- startup

  start() {
    this.createWindows();
    this.createTray();
    this.restorePosition();

    this.refreshDisk();
    this.refreshMemory();
    this.refreshCPU();

    // The first CPU sample only seeds the baseline, like the macOS probe.
    const seedCpu = (attempt = 0) => {
      this.refreshCPU();
      if (!this.cpu.text && attempt < 5) {
        this.cpuSeedTimer = setTimeout(() => seedCpu(attempt + 1), 800);
      }
    };
    this.cpuSeedTimer = setTimeout(() => seedCpu(), 700);

    this.poll();
    this.timers.push(setInterval(() => this.poll(), 500));
    this.timers.push(setInterval(() => this.refreshDisk(), 30000));
    this.timers.push(setInterval(() => this.refreshMemory(), 10000));
    this.timers.push(setInterval(() => this.refreshCPU(), 5000));

    const registered = globalShortcut.register('CommandOrControl+Alt+P', () => this.toggleVisible());
    this.registerScreenshotHotkey();
    debugLog(`started status=${this.statusPath} state=${this.statePath} hotkey=${registered} sprites=${Object.keys(this.sprites.idle).length}`);

    nativeTheme.on('updated', () => this.refresh());
    try {
      systemPreferences.on('accent-color-changed', () => this.refresh());
    } catch {
      /* Older Electron/OS combinations do not expose the accent event. */
    }
    screen.on('display-removed', () => this.relayout());
    screen.on('display-metrics-changed', () => this.relayout());
  }

  shutdown() {
    this.endScreenshotSession();
    for (const timer of this.timers) clearInterval(timer);
    this.timers = [];
    if (this.cpuSeedTimer) {
      clearTimeout(this.cpuSeedTimer);
      this.cpuSeedTimer = null;
    }
    if (this.dragTimer) {
      clearInterval(this.dragTimer);
      this.dragTimer = null;
    }
    this.dragging = null;
    this.saveState();
  }

  readPersisted() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
      if (raw && typeof raw === 'object') return raw;
    } catch {
      /* First run or a corrupt state file: start fresh. */
    }
    return {};
  }

  readSprites() {
    try {
      const root = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'assets', 'sprites.json'), 'utf8'));
      if (root && root.palettes && root.idle && root.working) return root;
    } catch (error) {
      debugLog(`sprites load failed: ${error.message}`);
    }
    return { palettes: {}, idle: {}, working: {} };
  }

  normaliseOrigin(value) {
    if (value && typeof value === 'object' && Number.isFinite(value.x) && Number.isFinite(value.y)) {
      return { x: Math.round(value.x), y: Math.round(value.y) };
    }
    return null;
  }

  saveState() {
    this.model.dirty = false;
    const data = {
      version: 1,
      petId: this.petId,
      origin: this.origin,
      panelHidden: this.panelHidden,
      screenshotHotkey: this.screenshotHotkey,
      ...this.model.persistence(),
    };
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      const temp = `${this.statePath}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(temp, this.statePath);
    } catch (error) {
      debugLog(`persist failed: ${error.message}`);
    }
  }

  // ------------------------------------------------------------------ windows

  createWindows() {
    const base = {
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      show: false,
      icon: path.join(APP_DIR, 'assets', 'paw.ico'),
      webPreferences: {
        preload: path.join(APP_DIR, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    };

    this.petWin = new BrowserWindow({
      ...base,
      width: PET_SIDE,
      height: PET_SIDE,
      focusable: false,
      title: 'DSH Pet',
    });
    this.petWin.setAlwaysOnTop(true, 'screen-saver');
    this.petWin.loadFile(path.join(APP_DIR, 'renderer', 'pet.html')).catch((error) => debugLog(`pet load failed: ${error.message}`));
    this.petWin.webContents.on('did-fail-load', (_event, code, description) => debugLog(`pet did-fail-load ${code} ${description}`));
    this.petWin.on('closed', () => { this.petWin = null; });

    this.panelWin = new BrowserWindow({
      ...base,
      width: this.panelSize.width,
      height: this.panelSize.height,
      focusable: false,
      title: 'DSH Pet Tasks',
    });
    this.panelWin.setAlwaysOnTop(true, 'screen-saver');
    this.panelWin.loadFile(path.join(APP_DIR, 'renderer', 'panel.html')).catch((error) => debugLog(`panel load failed: ${error.message}`));
    this.panelWin.webContents.on('did-fail-load', (_event, code, description) => debugLog(`panel did-fail-load ${code} ${description}`));
    this.panelWin.on('closed', () => { this.panelWin = null; });
  }

  createTray() {
    let image = nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'paw.ico'));
    if (image.isEmpty()) image = nativeImage.createFromPath(path.join(APP_DIR, 'assets', 'paw.png'));
    this.tray = new Tray(image);
    this.tray.setToolTip('DSH Pet · 桌面宠物');
    this.tray.on('click', () => this.toggleVisible());
    this.updateTrayMenu();
  }

  updateTrayMenu() {
    if (!this.tray) return;
    const shotSuffix = this.screenshotHotkey && this.shotHotkeyRegistered
      ? ` (${formatAccelerator(this.screenshotHotkey)})`
      : '';
    const template = [
      { label: '显示宠物 (Ctrl+Alt+P)', enabled: this.hidden, click: () => this.showPet() },
      { label: '隐藏宠物 (Ctrl+Alt+P)', enabled: !this.hidden, click: () => this.hidePet() },
      { label: this.panelHidden ? '显示浮窗' : '隐藏浮窗', click: () => this.togglePanel() },
      { label: `截图${shotSuffix}`, click: () => this.startScreenshot() },
      { type: 'separator' },
      { label: '清除已完成', click: () => this.dismissCompleted() },
      { label: '回到右下角', click: () => this.resetPosition() },
      { label: '截图快捷键…', click: () => this.openShotSettings() },
      { type: 'separator' },
      { label: '退出桌面宠物', click: () => this.quit() },
    ];
    this.tray.setContextMenu(Menu.buildFromTemplate(template));
  }

  petMenuTemplate() {
    const avatars = PET_CATALOG.map((pet) => ({
      label: pet.name,
      type: 'radio',
      checked: pet.id === this.petId,
      click: () => this.selectPet(pet.id),
    }));
    const template = [{ label: '宠物形象', submenu: avatars }];
    if (this.model.visibleTasks.some((task) => task.state === 'done')) {
      template.push({ label: '清除已完成', click: () => this.dismissCompleted() });
    }
    const shotSuffix = this.screenshotHotkey && this.shotHotkeyRegistered
      ? ` (${formatAccelerator(this.screenshotHotkey)})`
      : '';
    template.push({ label: `截图${shotSuffix}`, click: () => this.startScreenshot() });
    template.push({ label: '截图快捷键…', click: () => this.openShotSettings() });
    template.push({ label: '回到右下角', click: () => this.resetPosition() });
    template.push({ label: this.panelHidden ? '显示浮窗' : '隐藏浮窗', click: () => this.togglePanel() });
    template.push({ label: '隐藏宠物', click: () => this.hidePet() });
    template.push({ type: 'separator' });
    template.push({ label: '退出桌面宠物', click: () => this.quit() });
    return template;
  }

  panelMenuTemplate() {
    return [{ label: '隐藏浮窗', click: () => this.hidePanel() }];
  }

  showPanelMenu() {
    if (!this.panelWin || this.panelWin.isDestroyed()) return;
    this.popupWindowMenu(this.panelWin, this.panelMenuTemplate());
  }

  showPetMenu() {
    if (!this.petWin || this.petWin.isDestroyed()) return;
    this.popupWindowMenu(this.petWin, this.petMenuTemplate());
  }

  popupWindowMenu(win, template) {
    const menu = Menu.buildFromTemplate(template);
    const restoreFocusable = () => {
      if (win.isDestroyed()) return;
      try {
        if (win.isFocused()) win.blur();
        win.setFocusable(false);
      } catch (error) {
        debugLog(`menu restore failed: ${error.message}`);
      }
      debugLog('window menu closed');
    };
    debugLog('show window menu');
    if (process.platform === 'win32') {
      // A Win32 popup menu owned by a non-focusable window never sees the
      // click-away / Escape dismissal. Temporarily let the pet window take
      // the foreground so the native menu behaves normally, then restore the
      // no-activate behaviour when the menu closes.
      win.setFocusable(true);
      win.focus();
    }
    menu.popup({
      window: win,
      callback: restoreFocusable,
    });
  }

  // ------------------------------------------------------------------ geometry

  defaultOrigin() {
    const workArea = screen.getPrimaryDisplay().workArea;
    return {
      x: Math.round(workArea.x + workArea.width - PET_SIDE - DEFAULT_MARGIN.right),
      y: Math.round(workArea.y + workArea.height - PET_SIDE - DEFAULT_MARGIN.bottom),
    };
  }

  clampPetOrigin(point) {
    const center = { x: point.x + PET_SIDE / 2, y: point.y + PET_SIDE / 2 };
    const workArea = screen.getDisplayNearestPoint(center).workArea;
    return {
      x: Math.round(Math.min(Math.max(point.x, workArea.x + 4), workArea.x + workArea.width - PET_SIDE - 4)),
      y: Math.round(Math.min(Math.max(point.y, workArea.y + 4), workArea.y + workArea.height - PET_SIDE - 4)),
    };
  }

  restorePosition() {
    if (!this.petWin) return;
    const point = this.clampPetOrigin(this.origin ?? this.defaultOrigin());
    this.origin = point;
    this.petWin.setBounds({ x: point.x, y: point.y, width: PET_SIDE, height: PET_SIDE });
    this.petWin.showInactive();
    this.layoutTaskPanel();
  }

  relayout() {
    if (!this.petWin) return;
    const bounds = this.petWin.getBounds();
    const point = this.clampPetOrigin({ x: bounds.x, y: bounds.y });
    this.origin = point;
    this.petWin.setBounds({ x: point.x, y: point.y, width: PET_SIDE, height: PET_SIDE });
    this.saveState();
    this.layoutTaskPanel();
  }

  layoutTaskPanel() {
    if (!this.panelWin) return;
    const pet = this.petWin.getBounds();
    const { width, height } = this.panelSize;
    const workArea = screen.getDisplayMatching(pet).workArea;

    let x = pet.x + pet.width - width;
    let y = pet.y - height - PANEL_GAP;
    if (y < workArea.y + 4) y = pet.y + pet.height + PANEL_GAP;
    x = Math.min(Math.max(x, workArea.x + 4), workArea.x + workArea.width - width - 4);
    y = Math.min(Math.max(y, workArea.y + 4), workArea.y + workArea.height - height - 4);

    this.panelWin.setBounds({ x: Math.round(x), y: Math.round(y), width, height });
  }

  // ------------------------------------------------------------------- visual

  accentColor() {
    try {
      const color = systemPreferences.getAccentColor();
      if (typeof color === 'string' && /^[0-9a-fA-F]{8}$/.test(color)) return `#${color.slice(0, 6)}`;
    } catch {
      /* Non-Windows platforms or an unavailable accent service. */
    }
    return '#007aff';
  }

  buildPanelModel(now) {
    const rows = this.model.visibleTasks.map((task) => rowView(task, now));
    let placeholder = null;
    if (this.model.status === null) placeholder = '· DSH 未运行';
    else if (rows.length === 0) placeholder = '· 待机中';

    const footers = [];
    if (this.disk.text) footers.push({ kind: 'disk', text: this.disk.text, tone: this.disk.tone });
    if (this.memory.text) footers.push({ kind: 'memory', text: this.memory.text, tone: this.memory.tone });
    if (this.cpu.text) footers.push({ kind: 'cpu', text: this.cpu.text, tone: this.cpu.tone });

    return {
      rows,
      placeholder,
      footers,
      dark: nativeTheme.shouldUseDarkColors,
      accent: this.accentColor(),
    };
  }

  refresh() {
    const now = Date.now();
    this.petState = computePetState(this.model, now);
    this.petModelCache = {
      state: this.petState,
      petId: this.petId,
      celebrateStart: this.model.celebrateStart,
      diskAlertStart: this.disk.alertStart,
      memoryAlertStart: this.memory.alertStart,
      cpuAlertStart: this.cpu.alertStart,
    };
    this.panelModelCache = this.buildPanelModel(now);
    this.pushModel();
  }

  pushModel() {
    const petKey = JSON.stringify(this.petModelCache);
    if (petKey !== this.lastPetKey) {
      this.lastPetKey = petKey;
      if (this.petWin && !this.petWin.isDestroyed()) this.petWin.webContents.send('pet:model', this.petModelCache);
    }
    const panelKey = JSON.stringify(this.panelModelCache);
    if (panelKey !== this.lastPanelKey) {
      this.lastPanelKey = panelKey;
      if (this.panelWin && !this.panelWin.isDestroyed()) this.panelWin.webContents.send('panel:model', this.panelModelCache);
    }
  }

  // ------------------------------------------------------------------ polling

  poll() {
    const now = Date.now();
    try {
      this.model.pollStatusFile(this.statusPath, now);
    } catch (error) {
      debugLog(`poll failed: ${error.message}`);
    }
    if (this.model.dirty) this.saveState();
    this.refresh();
  }

  // ------------------------------------------------------------- system probes

  refreshDisk() {
    const info = this.diskProbe.read();
    if (info) {
      const gib = 1024 ** 3;
      const freeGB = info.free / gib;
      const tone = freeGB < 8 ? 2 : (freeGB < 20 ? 1 : 0);
      const usedPercent = info.total > 0
        ? Math.round(((info.total - info.free) / info.total) * 100)
        : 0;
      const freeText = formatBytes(info.free);
      const totalText = formatBytes(info.total);
      let text;
      if (tone === 2) text = `空间严重不足 · 剩 ${freeText} / ${totalText}`;
      else if (tone === 1) text = `空间不足 · 剩 ${freeText} / ${totalText}`;
      else text = `磁盘 ${usedPercent}% 已用 · 剩 ${freeText} / ${totalText}`;
      if (tone > this.disk.tone) {
        this.disk.alertStart = Date.now();
        debugLog(`disk alert tone=${tone} free=${freeText}`);
      }
      this.disk.text = text;
      this.disk.tone = tone;
      debugLog(`disk root=${this.diskProbe.root} free=${info.free} total=${info.total} tone=${tone}`);
    }
    this.refresh();
  }

  refreshMemory() {
    const info = MemoryProbe.read();
    if (info) {
      const total = Math.max(1, info.total);
      const used = Math.max(0, info.used);
      const usedPercent = Math.min(100, Math.round((used / total) * 100));
      const tone = usedPercent >= 90 ? 2 : (usedPercent >= 80 ? 1 : 0);
      const usedText = formatBytes(used);
      const totalText = formatBytes(total);
      let text;
      if (tone === 2) text = `内存紧张 · 已用 ${usedText} / ${totalText}`;
      else if (tone === 1) text = `内存偏高 · 已用 ${usedText} / ${totalText}`;
      else text = `内存 ${usedPercent}% 已用 · ${usedText} / ${totalText}`;
      if (tone > this.memory.tone) {
        this.memory.alertStart = Date.now();
        debugLog(`memory alert tone=${tone} used=${usedText}`);
      }
      this.memory.text = text;
      this.memory.tone = tone;
      debugLog(`memory used=${info.used} total=${info.total} percent=${usedPercent} tone=${tone}`);
    }
    this.refresh();
  }

  refreshCPU() {
    const info = this.cpuProbe.read();
    if (info) {
      const tone = info.usagePercent >= 90 ? 2 : (info.usagePercent >= 80 ? 1 : 0);
      let text;
      if (tone === 2) text = `CPU 紧张 · ${info.usagePercent}% · ${info.cores} 核`;
      else if (tone === 1) text = `CPU 偏高 · ${info.usagePercent}% · ${info.cores} 核`;
      else text = `CPU ${info.usagePercent}% 使用 · ${info.cores} 核`;
      if (tone > this.cpu.tone) {
        this.cpu.alertStart = Date.now();
        debugLog(`cpu alert tone=${tone} usage=${info.usagePercent}%`);
      }
      this.cpu.text = text;
      this.cpu.tone = tone;
      debugLog(`cpu usage=${info.usagePercent}% cores=${info.cores} tone=${tone}`);
    }
    this.refresh();
  }

  // --------------------------------------------------------------- interaction

  beginDrag() {
    if (this.dragging || !this.petWin) return;
    this.dragging = {
      cursor: screen.getCursorScreenPoint(),
      bounds: this.petWin.getBounds(),
      moved: false,
    };
    this.dragTimer = setInterval(() => {
      if (!this.dragging || !this.petWin) return;
      const cursor = screen.getCursorScreenPoint();
      const dx = cursor.x - this.dragging.cursor.x;
      const dy = cursor.y - this.dragging.cursor.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) this.dragging.moved = true;
      this.petWin.setBounds({
        x: Math.round(this.dragging.bounds.x + dx),
        y: Math.round(this.dragging.bounds.y + dy),
        width: PET_SIDE,
        height: PET_SIDE,
      });
    }, 16);
  }

  endDrag() {
    if (!this.dragging) return;
    const moved = this.dragging.moved;
    clearInterval(this.dragTimer);
    this.dragTimer = null;
    this.dragging = null;
    if (!moved) {
      this.showPetMenu();
      return;
    }
    const bounds = this.petWin.getBounds();
    const point = this.clampPetOrigin({ x: bounds.x, y: bounds.y });
    this.origin = point;
    this.petWin.setBounds({ x: point.x, y: point.y, width: PET_SIDE, height: PET_SIDE });
    this.saveState();
    this.layoutTaskPanel();
    debugLog(`moved to ${point.x},${point.y}`);
  }

  selectPet(id) {
    if (!PET_IDS.includes(id) || id === this.petId) return;
    this.petId = id;
    this.saveState();
    this.refresh();
    debugLog(`selected pet=${id}`);
  }

  dismiss(key) {
    if (this.model.dismiss(key)) this.saveState();
    this.poll();
  }

  dismissCompleted() {
    if (this.model.dismissCompleted() > 0) this.saveState();
    this.poll();
  }

  resetPosition() {
    if (!this.petWin) return;
    const point = this.clampPetOrigin(this.defaultOrigin());
    this.origin = point;
    this.petWin.setBounds({ x: point.x, y: point.y, width: PET_SIDE, height: PET_SIDE });
    this.saveState();
    this.layoutTaskPanel();
    if (this.hidden) this.showPet();
  }

  showPet() {
    this.hidden = false;
    if (this.petWin) this.petWin.showInactive();
    if (this.panelWin && this.panelReady && !this.panelHidden) this.panelWin.showInactive();
    this.refresh();
    this.updateTrayMenu();
  }

  hidePet() {
    this.hidden = true;
    if (this.panelWin) this.panelWin.hide();
    if (this.petWin) this.petWin.hide();
    this.updateTrayMenu();
    debugLog('hidden');
  }

  hidePanel() {
    this.panelHidden = true;
    if (this.panelWin) this.panelWin.hide();
    this.saveState();
    this.updateTrayMenu();
    debugLog('panel hidden');
  }

  showPanel() {
    this.panelHidden = false;
    if (!this.hidden && this.panelWin && this.panelReady) this.panelWin.showInactive();
    this.saveState();
    this.updateTrayMenu();
    debugLog('panel shown');
  }

  togglePanel() {
    if (this.panelHidden) this.showPanel();
    else this.hidePanel();
  }

  toggleVisible() {
    if (this.shotSession || this.shotCapturing) return;
    if (this.hidden || !this.petWin || !this.petWin.isVisible()) this.showPet();
    else this.hidePet();
  }

  // ------------------------------------------------------- screenshot feature

  registerScreenshotHotkey() {
    if (this.registeredShotAccelerator) {
      try {
        globalShortcut.unregister(this.registeredShotAccelerator);
      } catch {
        /* Ignore stale accelerator cleanup failures. */
      }
      this.registeredShotAccelerator = null;
    }
    this.shotHotkeyRegistered = false;
    const hotkey = this.screenshotHotkey;
    if (!hotkey) {
      this.updateTrayMenu();
      return { ok: true, hotkey: null };
    }
    const check = validateAccelerator(hotkey);
    if (!check.valid) {
      this.updateTrayMenu();
      return { ok: false, reason: check.reason };
    }
    const ok = globalShortcut.register(check.canonical, () => {
      this.startScreenshot().catch((error) => debugLog(`screenshot failed: ${error.message}`));
    });
    if (ok) {
      this.registeredShotAccelerator = check.canonical;
      this.shotHotkeyRegistered = true;
    }
    debugLog(`screenshot hotkey registered=${ok} accelerator=${check.canonical}`);
    this.updateTrayMenu();
    return ok
      ? { ok: true, hotkey: check.canonical }
      : { ok: false, reason: '快捷键已被其他程序占用' };
  }

  applyScreenshotHotkey(accelerator) {
    if (accelerator === null || accelerator === '') {
      if (this.registeredShotAccelerator) globalShortcut.unregister(this.registeredShotAccelerator);
      this.registeredShotAccelerator = null;
      this.shotHotkeyRegistered = false;
      this.screenshotHotkey = null;
      this.saveState();
      this.updateTrayMenu();
      debugLog('screenshot hotkey disabled');
      return { ok: true, hotkey: null };
    }

    const check = validateAccelerator(String(accelerator || ''));
    if (!check.valid) return { ok: false, reason: check.reason };
    const canonical = check.canonical;
    if (canonical === this.registeredShotAccelerator) {
      this.screenshotHotkey = canonical;
      this.shotHotkeyRegistered = true;
      this.saveState();
      this.updateTrayMenu();
      return { ok: true, hotkey: canonical };
    }

    const previousRegistered = this.registeredShotAccelerator;
    if (previousRegistered) globalShortcut.unregister(previousRegistered);
    this.registeredShotAccelerator = null;
    this.shotHotkeyRegistered = false;

    const ok = globalShortcut.register(canonical, () => {
      this.startScreenshot().catch((error) => debugLog(`screenshot failed: ${error.message}`));
    });
    if (!ok) {
      // Restore the previous working hotkey when the new one cannot be registered.
      if (previousRegistered && globalShortcut.register(previousRegistered, () => {
        this.startScreenshot().catch((error) => debugLog(`screenshot failed: ${error.message}`));
      })) {
        this.registeredShotAccelerator = previousRegistered;
        this.shotHotkeyRegistered = true;
      }
      return { ok: false, reason: '快捷键注册失败，可能已被其他软件占用' };
    }

    this.screenshotHotkey = canonical;
    this.registeredShotAccelerator = canonical;
    this.shotHotkeyRegistered = true;
    this.saveState();
    this.updateTrayMenu();
    debugLog(`screenshot hotkey set to ${canonical}`);
    return { ok: true, hotkey: canonical };
  }

  openShotSettings() {
    if (this.shotSettingsWin && !this.shotSettingsWin.isDestroyed()) {
      this.shotSettingsWin.show();
      this.shotSettingsWin.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 440,
      height: 350,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      show: false,
      title: '截图快捷键设置',
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1f1f23' : '#f6f6f8',
      icon: path.join(APP_DIR, 'assets', 'paw.ico'),
      webPreferences: {
        preload: path.join(APP_DIR, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    this.shotSettingsWin = win;
    win.on('closed', () => {
      if (this.shotSettingsWin === win) this.shotSettingsWin = null;
    });
    win.webContents.on('did-finish-load', () => debugLog('settings page loaded'));
    win.webContents.on('did-fail-load', (_event, code, description) => {
      debugLog(`settings did-fail-load ${code} ${description}`);
      if (!win.isDestroyed()) win.destroy();
    });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.show();
      win.focus();
    });
    win.loadFile(path.join(APP_DIR, 'renderer', 'shot-settings.html'))
      .catch((error) => debugLog(`settings load failed: ${error.message}`));
  }

  async startScreenshot() {
    if (this.shotSession && !this.shotSession.win.isDestroyed()) {
      this.shotSession.win.show();
      this.shotSession.win.focus();
      return;
    }
    if (this.shotCapturing) return;
    this.shotCapturing = true;

    // Hide the companion windows during capture without changing this.hidden,
    // then restore them once the user finishes or cancels.
    if (this.petWin) this.petWin.hide();
    if (this.panelWin) this.panelWin.hide();

    try {
      await new Promise((resolve) => setTimeout(resolve, 180));
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      const scaleFactor = display.scaleFactor || 1;
      const reqW = Math.max(1, Math.round(display.bounds.width * scaleFactor));
      const reqH = Math.max(1, Math.round(display.bounds.height * scaleFactor));
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: reqW, height: reqH },
      });
      const source = sources.find((item) => item.display_id === String(display.id)) || sources[0];
      if (!source || source.thumbnail.isEmpty()) throw new Error('未获取到屏幕画面');

      const payload = {
        image: source.thumbnail.toDataURL(),
        width: display.bounds.width,
        height: display.bounds.height,
        scaleFactor,
        hotkeyText: this.screenshotHotkey && this.shotHotkeyRegistered
          ? formatAccelerator(this.screenshotHotkey)
          : '',
      };

      const win = new BrowserWindow({
        x: display.bounds.x,
        y: display.bounds.y,
        width: display.bounds.width,
        height: display.bounds.height,
        frame: false,
        transparent: false,
        backgroundColor: '#000000',
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        show: false,
        icon: path.join(APP_DIR, 'assets', 'paw.ico'),
        webPreferences: {
          preload: path.join(APP_DIR, 'preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      });
      win.setAlwaysOnTop(true, 'screen-saver');
      win.setMenuBarVisibility(false);

      const session = { win, display, payload, closedHandled: false };
      this.shotSession = session;
      win.on('closed', () => {
        if (session.closedHandled) return;
        session.closedHandled = true;
        debugLog('screenshot window closed');
        if (this.shotSession === session) this.shotSession = null;
        this.restorePetAfterShot();
      });
      win.loadFile(path.join(APP_DIR, 'renderer', 'screenshot.html'))
        .catch((error) => {
          debugLog(`screenshot page load failed: ${error.message}`);
          if (this.shotSession === session) this.endScreenshotSession();
        });
      win.webContents.on('did-fail-load', (_event, code, description) => {
        debugLog(`screenshot did-fail-load ${code} ${description}`);
        if (this.shotSession === session) this.endScreenshotSession();
      });
      win.once('ready-to-show', () => {
        if (win.isDestroyed()) return;
        // On Windows, a hidden window entering fullscreen early can end up
        // sized to the work area (taskbar visible) with a stretched page.
        // Cover the display bounds explicitly instead.
        const bounds = {
          x: display.bounds.x,
          y: display.bounds.y,
          width: display.bounds.width,
          height: display.bounds.height,
        };
        win.setBounds(bounds);
        win.show();
        win.setBounds(bounds);
        win.focus();
      });
      debugLog(`screenshot overlay opened on display ${display.id}`);
    } catch (error) {
      debugLog(`startScreenshot failed: ${error.stack || error}`);
      const failedSession = this.shotSession;
      this.shotSession = null;
      if (failedSession && failedSession.win && !failedSession.win.isDestroyed()) {
        failedSession.closedHandled = true;
        failedSession.win.destroy();
      }
      this.restorePetAfterShot();
    } finally {
      this.shotCapturing = false;
    }
  }

  restorePetAfterShot() {
    if (this.hidden) return;
    if (this.petWin && !this.petWin.isDestroyed()) this.petWin.showInactive();
    if (this.panelWin && this.panelReady && !this.panelHidden && !this.panelWin.isDestroyed()) {
      this.panelWin.showInactive();
    }
  }

  isValidShotPng(dataUrl) {
    return typeof dataUrl === 'string'
      && dataUrl.startsWith('data:image/png;base64,')
      && dataUrl.length > 32
      && dataUrl.length < 80_000_000;
  }

  async endScreenshotSession(options = {}) {
    const session = this.shotSession;
    if (!session) return;
    session.closedHandled = true;
    this.shotSession = null;

    let copied = false;
    if (options.copyDataUrl && this.isValidShotPng(options.copyDataUrl)) {
      try {
        const image = nativeImage.createFromDataURL(options.copyDataUrl);
        if (!image.isEmpty()) {
          const png = image.toPNG();
          if (typeof clipboard.writeImage === 'function') {
            clipboard.writeImage(image);
          } else if (typeof clipboard.write === 'function' && typeof ClipboardItem === 'function') {
            const item = new ClipboardItem({
              'image/png': new Blob([png], { type: 'image/png' }),
            });
            await clipboard.write([item]);
          } else {
            throw new Error('当前 Electron 运行时不支持写入图片到剪贴板');
          }
          copied = true;
          debugLog(`screenshot copied to clipboard (${image.getSize().width}x${image.getSize().height})`);
        }
      } catch (error) {
        debugLog(`clipboard write failed: ${error.message}`);
      }
    }

    if (!session.win.isDestroyed()) session.win.close();
    debugLog(`screenshot session ended copied=${copied}`);
    this.restorePetAfterShot();
  }

  async saveScreenshot(dataUrl) {
    if (!this.isValidShotPng(dataUrl)) return { ok: false, reason: '图片数据无效' };
    try {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const defaultDir = path.join(app.getPath('pictures'), 'DSH Pet');
      fs.mkdirSync(defaultDir, { recursive: true });
      const options = {
        title: '保存截图',
        defaultPath: path.join(defaultDir, `截图-${stamp}.png`),
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      };
      const result = this.shotSession?.win && !this.shotSession.win.isDestroyed()
        ? await dialog.showSaveDialog(this.shotSession.win, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };
      const image = nativeImage.createFromDataURL(dataUrl);
      if (image.isEmpty()) return { ok: false, reason: '图片为空' };
      fs.writeFileSync(result.filePath, image.toPNG());
      debugLog(`screenshot saved to ${result.filePath}`);
      return { ok: true, filePath: result.filePath };
    } catch (error) {
      return { ok: false, reason: error.message || String(error) };
    }
  }

  quit() {
    this.saveState();
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
    globalShortcut.unregisterAll();
    app.quit();
  }

  handlePanelSize(size) {
    if (!this.panelWin) return;
    const width = Math.min(PANEL_MAX_WIDTH, Math.max(PANEL_MIN_WIDTH, Math.round(Number(size?.width) || 200)));
    const height = Math.min(1200, Math.max(40, Math.round(Number(size?.height) || 98)));
    if (width !== this.panelSize.width || height !== this.panelSize.height) {
      this.panelSize = { width, height };
    }
    this.layoutTaskPanel();
    if (!this.panelReady) {
      this.panelReady = true;
      if (!this.hidden && !this.panelHidden) this.panelWin.showInactive();
    }
  }

  // ---------------------------------------------------------------------- IPC

  registerIpc() {
    ipcMain.handle('pet:bootstrap', (event) => {
      if (!this.petWin || event.sender !== this.petWin.webContents) return null;
      return { sprites: this.sprites, model: this.petModelCache };
    });
    ipcMain.handle('panel:bootstrap', (event) => {
      if (!this.panelWin || event.sender !== this.panelWin.webContents) return null;
      return this.panelModelCache;
    });

    ipcMain.on('pet:drag-start', (event) => {
      if (this.petWin && event.sender === this.petWin.webContents) this.beginDrag();
    });
    ipcMain.on('pet:drag-end', (event) => {
      if (this.petWin && event.sender === this.petWin.webContents) this.endDrag();
    });
    ipcMain.on('pet:context-menu', (event) => {
      if (this.petWin && event.sender === this.petWin.webContents) this.showPetMenu();
    });
    ipcMain.on('panel:context-menu', (event) => {
      if (this.panelWin && event.sender === this.panelWin.webContents) this.showPanelMenu();
    });
    ipcMain.on('panel:dismiss', (event, key) => {
      if (this.panelWin && event.sender === this.panelWin.webContents && typeof key === 'string') {
        this.dismiss(key);
      }
    });
    ipcMain.on('panel:size', (event, size) => {
      if (this.panelWin && event.sender === this.panelWin.webContents) this.handlePanelSize(size);
    });

    ipcMain.handle('shot:bootstrap', (event) => {
      if (!this.shotSession || event.sender !== this.shotSession.win.webContents) return null;
      return this.shotSession.payload;
    });
    ipcMain.on('shot:finish', (event, dataUrl) => {
      if (this.shotSession && event.sender === this.shotSession.win.webContents) {
        this.endScreenshotSession({ copyDataUrl: dataUrl });
      }
    });
    ipcMain.on('shot:cancel', (event) => {
      if (this.shotSession && event.sender === this.shotSession.win.webContents) {
        this.endScreenshotSession();
      }
    });
    ipcMain.handle('shot:save', (event, dataUrl) => {
      if (!this.shotSession || event.sender !== this.shotSession.win.webContents) {
        return Promise.resolve({ ok: false, reason: '截图会话已结束' });
      }
      return this.saveScreenshot(dataUrl);
    });

    ipcMain.handle('shot-settings:bootstrap', (event) => {
      if (!this.shotSettingsWin || event.sender !== this.shotSettingsWin.webContents) return null;
      return {
        hotkey: this.screenshotHotkey,
        defaultHotkey: DEFAULT_SHOT_HOTKEY,
        registered: this.shotHotkeyRegistered,
        dark: nativeTheme.shouldUseDarkColors,
      };
    });
    ipcMain.handle('shot-settings:apply', (event, accelerator) => {
      if (!this.shotSettingsWin || event.sender !== this.shotSettingsWin.webContents) {
        return { ok: false, reason: '设置窗口无效' };
      }
      return this.applyScreenshotHotkey(accelerator);
    });
    ipcMain.on('shot-settings:close', (event) => {
      if (this.shotSettingsWin && event.sender === this.shotSettingsWin.webContents) {
        this.shotSettingsWin.close();
      }
    });
  }
}

/**
 * Deterministic synthetic desktop image for offscreen --selftest rendering.
 * Avoids capturing the user's real desktop during self-tests.
 */
function makeMockScreenshotDataUrl(width, height) {
  const buffer = Buffer.alloc(width * height * 4);
  const setPixel = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    buffer[i] = b;
    buffer[i + 1] = g;
    buffer[i + 2] = r;
    buffer[i + 3] = 255;
  };
  const fillRect = (x, y, w, h, color) => {
    for (let yy = Math.max(0, y); yy < Math.min(height, y + h); yy += 1) {
      for (let xx = Math.max(0, x); xx < Math.min(width, x + w); xx += 1) {
        setPixel(xx, yy, color[0], color[1], color[2]);
      }
    }
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      setPixel(x, y, 52 + Math.round((x / width) * 45), 96 + Math.round((y / height) * 50), 158 + Math.round((x / width) * 50));
    }
  }
  // Fake app windows, sidebars, buttons and code lines so annotations are legible.
  fillRect(90, 70, 760, 540, [246, 247, 250]);
  fillRect(90, 70, 760, 34, [222, 226, 234]);
  fillRect(108, 122, 150, 460, [232, 236, 244]);
  for (let i = 0; i < 8; i += 1) fillRect(122, 142 + i * 48, 108, 12, [170, 182, 204]);
  for (let i = 0; i < 10; i += 1) {
    fillRect(292, 136 + i * 44, 420 + ((i * 37) % 110), 14, [186 - (i % 3) * 25, 198, 214]);
  }
  fillRect(500, 42, 690, 420, [36, 40, 48]);
  fillRect(500, 42, 690, 30, [58, 64, 76]);
  const codeColors = [[130, 200, 255], [255, 180, 120], [150, 220, 150], [220, 170, 255]];
  for (let i = 0; i < 12; i += 1) {
    fillRect(530 + (i % 3) * 26, 92 + i * 28, 300 + ((i * 53) % 280), 11, codeColors[i % codeColors.length]);
  }
  return nativeImage.createFromBitmap(buffer, { width, height }).toDataURL();
}

// -------------------------------------------------------------------- selftest

/**
 * Offscreen render harness, analogous to the macOS app's `--render` /
 * `--render-list` modes. It loads the real pages and captures them with
 * Electron, writing raw PNGs plus a manifest into the given directory.
 */
async function runSelfTest(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const sprites = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'assets', 'sprites.json'), 'utf8'));
  const responses = new Map();
  const files = [];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  ipcMain.handle('pet:bootstrap', (event) => {
    const entry = responses.get(event.sender.id);
    return entry?.kind === 'pet' ? { sprites, model: entry.model } : null;
  });
  ipcMain.handle('panel:bootstrap', (event) => {
    const entry = responses.get(event.sender.id);
    return entry?.kind === 'panel' ? entry.model : null;
  });
  ipcMain.on('panel:size', (event, size) => {
    const entry = responses.get(event.sender.id);
    if (entry?.kind === 'panel' && size) entry.size = size;
  });
  ipcMain.handle('shot:bootstrap', (event) => {
    const entry = responses.get(event.sender.id);
    return entry?.kind === 'shot' ? entry.model : null;
  });
  ipcMain.on('shot:finish', (event, dataUrl) => {
    const entry = responses.get(event.sender.id);
    if (entry?.kind === 'shot') entry.finished = dataUrl;
  });
  ipcMain.on('shot:cancel', (event) => {
    const entry = responses.get(event.sender.id);
    if (entry?.kind === 'shot') entry.cancelled = true;
  });
  ipcMain.handle('shot:save', () => ({ ok: true, filePath: 'mock.png' }));
  ipcMain.handle('shot-settings:bootstrap', (event) => {
    const entry = responses.get(event.sender.id);
    return entry?.kind === 'shot-settings' ? entry.model : null;
  });
  ipcMain.handle('shot-settings:apply', (event, accelerator) => {
    const entry = responses.get(event.sender.id);
    if (entry?.kind !== 'shot-settings') return { ok: false, reason: 'mock window mismatch' };
    entry.model = { ...entry.model, hotkey: accelerator };
    return { ok: true, hotkey: accelerator };
  });

  const webPreferences = {
    preload: path.join(APP_DIR, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    backgroundThrottling: false,
  };
  const baseWindow = {
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    webPreferences,
  };

  const now = Date.now();
  const blankAlerts = {
    celebrateStart: 0,
    diskAlertStart: 0,
    memoryAlertStart: 0,
    cpuAlertStart: 0,
  };
  const petSamples = PET_IDS.map((petId) => ({
    name: `idle-${petId}`,
    model: { ...blankAlerts, state: 'idle', petId },
  }));
  petSamples.push({ name: 'working-pikachu', model: { ...blankAlerts, state: 'working', petId: 'pikachu' } });
  petSamples.push({ name: 'waiting-jigglypuff', model: { ...blankAlerts, state: 'waiting', petId: 'jigglypuff' } });
  petSamples.push({
    name: 'done-pikachu',
    model: { ...blankAlerts, state: 'done', petId: 'pikachu', celebrateStart: now },
  });

  const petWin = new BrowserWindow({ ...baseWindow, width: PET_SIDE, height: PET_SIDE });
  const petContentsId = petWin.webContents.id;
  const petEntry = { kind: 'pet', model: petSamples[0].model };
  responses.set(petContentsId, petEntry);
  petWin.setPosition(-20000, -20000);
  await petWin.loadFile(path.join(APP_DIR, 'renderer', 'pet.html'));
  petWin.showInactive();
  await sleep(500);
  for (const [index, sample] of petSamples.entries()) {
    if (index > 0) {
      petEntry.model = sample.model;
      petWin.webContents.send('pet:model', sample.model);
      await sleep(450);
    }
    const image = await petWin.webContents.capturePage();
    const file = path.join(outDir, `pet-${sample.name}.png`);
    fs.writeFileSync(file, image.toPNG());
    files.push(path.basename(file));
  }
  petWin.destroy();
  responses.delete(petContentsId);

  const rows = [
    rowView(
      {
        id: 'render-running',
        title: '在磁盘占用下添加内存占用监控',
        state: 'running',
        waiting: null,
        since: now - 125000,
        finishedAt: null,
      },
      now,
    ),
    rowView(
      {
        id: 'render-done',
        title: '检查内存告警样式',
        state: 'done',
        waiting: null,
        since: null,
        finishedAt: now - 60000,
      },
      now,
    ),
  ];
  const footers = (tone) => [
    { kind: 'disk', text: '磁盘 87% 已用 · 剩 62.7 GB / 494 GB', tone },
    { kind: 'memory', text: '内存 62% 已用 · 9.97 GB / 16 GB', tone },
    { kind: 'cpu', text: 'CPU 23% 使用 · 8 核', tone },
  ];
  const panelSamples = [
    { name: 'panel-normal', model: { rows, placeholder: null, footers: footers(0), dark: false, accent: '#007aff' } },
    { name: 'panel-warning', model: { rows, placeholder: null, footers: footers(1), dark: false, accent: '#007aff' } },
    { name: 'panel-critical', model: { rows, placeholder: null, footers: footers(2), dark: false, accent: '#007aff' } },
    { name: 'panel-offline', model: { rows: [], placeholder: '· DSH 未运行', footers: footers(0), dark: false, accent: '#007aff' } },
    { name: 'panel-dark', model: { rows, placeholder: null, footers: footers(0), dark: true, accent: '#0a84ff' } },
  ];

  const panelWin = new BrowserWindow({ ...baseWindow, width: 200, height: 98 });
  const panelEntry = { kind: 'panel', model: panelSamples[0].model, size: null };
  responses.set(panelWin.webContents.id, panelEntry);
  panelWin.setPosition(-20000, -20000);
  await panelWin.loadFile(path.join(APP_DIR, 'renderer', 'panel.html'));
  panelWin.showInactive();
  let panelFallbackSize = null;
  for (const [index, sample] of panelSamples.entries()) {
    if (index > 0) {
      // panel.js only reports when its computed size changes; keep the last
      // size as a fallback for samples that happen to measure the same.
      panelEntry.size = null;
      panelEntry.model = sample.model;
      panelWin.webContents.send('panel:model', sample.model);
      const deadline = Date.now() + 250;
      while (!panelEntry.size && Date.now() < deadline) await sleep(20);
      if (!panelEntry.size) panelEntry.size = panelFallbackSize;
    } else {
      const deadline = Date.now() + 3000;
      while (!panelEntry.size && Date.now() < deadline) await sleep(30);
    }
    if (panelEntry.size) {
      panelFallbackSize = panelEntry.size;
      panelWin.setContentSize(panelEntry.size.width, panelEntry.size.height);
    }
    await sleep(300);
    const image = await panelWin.webContents.capturePage();
    const file = path.join(outDir, `${sample.name}.png`);
    fs.writeFileSync(file, image.toPNG());
    files.push(path.basename(file));
  }
  panelWin.destroy();

  // Screenshot editor: synthetic desktop, real pointer interactions, double-click export.
  const shotWidth = 1280;
  const shotHeight = 800;
  const shotWin = new BrowserWindow({
    ...baseWindow,
    width: shotWidth,
    height: shotHeight,
    backgroundColor: '#000000',
  });
  const shotEntry = {
    kind: 'shot',
    model: {
      image: makeMockScreenshotDataUrl(shotWidth, shotHeight),
      width: shotWidth,
      height: shotHeight,
      scaleFactor: 1,
      hotkeyText: formatAccelerator(DEFAULT_SHOT_HOTKEY),
    },
    finished: null,
    cancelled: false,
  };
  responses.set(shotWin.webContents.id, shotEntry);
  shotWin.setPosition(-20000, -20000);
  await shotWin.loadFile(path.join(APP_DIR, 'renderer', 'screenshot.html'));
  shotWin.showInactive();
  await sleep(500);

  const saveRawPng = (name) => {
    const file = path.join(outDir, `${name}.png`);
    return shotWin.webContents.capturePage().then((image) => {
      fs.writeFileSync(file, image.toPNG());
      files.push(`${name}.png`);
    });
  };
  await saveRawPng('shot-select');

  await shotWin.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const pe = (type, x, y) => window.dispatchEvent(new PointerEvent(type, {
      clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true,
    }));
    const drag = async (x1, y1, x2, y2, steps = 8) => {
      pe('pointerdown', x1, y1);
      for (let i = 1; i <= steps; i += 1) {
        pe('pointermove', x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps);
        await sleep(5);
      }
      pe('pointerup', x2, y2);
      await sleep(20);
    };
    await drag(200, 150, 1060, 650);
    await drag(240, 190, 470, 330);
    document.querySelector('.swatch[data-color="#0a84ff"]').click();
    document.querySelector('.tool-btn[data-tool="ellipse"]').click();
    await drag(520, 190, 760, 330);
    document.querySelector('.swatch[data-color="#ff9500"]').click();
    document.querySelector('.tool-btn[data-tool="arrow"]').click();
    await drag(820, 200, 990, 330);
    document.querySelector('.tool-btn[data-tool="mosaic"]').click();
    await drag(770, 332, 1010, 430);
    document.querySelector('.swatch[data-color="#ffcc00"]').click();
    document.querySelector('.tool-btn[data-tool="pen"]').click();
    pe('pointerdown', 240, 420);
    for (let i = 1; i <= 24; i += 1) {
      pe('pointermove', 240 + i * 9, 420 + Math.sin(i / 3) * 22);
      await sleep(5);
    }
    pe('pointerup', 456, 420);
    await sleep(30);
    document.querySelector('.swatch[data-color="#ff3b30"]').click();
    document.querySelector('.tool-btn[data-tool="text"]').click();
    pe('pointerdown', 260, 540);
    pe('pointerup', 260, 540);
    await sleep(40);
    const input = document.getElementById('text-input');
    input.value = '截图标注示例';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(80);
    // Undo + redo keeps all shapes while exercising history stacks.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    await sleep(20);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
    document.querySelector('.tool-btn[data-tool="rect"]').click();
    await sleep(100);
  })()`);

  await saveRawPng('shot-annotate');

  await shotWin.webContents.executeJavaScript(`
    (async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const fire = (type) => window.dispatchEvent(new PointerEvent(type, {
        clientX: 600, clientY: 430, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true,
      }));
      // Real double-click sequence: two quick clicks inside the selection.
      fire('pointerdown'); await sleep(15); fire('pointerup');
      await sleep(120);
      fire('pointerdown'); await sleep(15); fire('pointerup');
    })()
  `);
  const exportDeadline = Date.now() + 3000;
  while (!shotEntry.finished && Date.now() < exportDeadline) await sleep(30);
  if (!shotEntry.finished) throw new Error('selftest: double-click did not export screenshot');
  const exportedPng = nativeImage.createFromDataURL(shotEntry.finished).toPNG();
  fs.writeFileSync(path.join(outDir, 'shot-output.png'), exportedPng);
  files.push('shot-output.png');

  const shotContentsId = shotWin.webContents.id;
  shotWin.destroy();
  responses.delete(shotContentsId);

  const settingsWin = new BrowserWindow({
    ...baseWindow,
    width: 440,
    height: 350,
    backgroundColor: '#f6f6f8',
  });
  const settingsEntry = {
    kind: 'shot-settings',
    model: { hotkey: DEFAULT_SHOT_HOTKEY, defaultHotkey: DEFAULT_SHOT_HOTKEY, dark: false },
  };
  responses.set(settingsWin.webContents.id, settingsEntry);
  settingsWin.setPosition(-20000, -20000);
  await settingsWin.loadFile(path.join(APP_DIR, 'renderer', 'shot-settings.html'));
  settingsWin.showInactive();
  await sleep(350);
  await settingsWin.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    document.getElementById('recorder').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await sleep(40);
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 's', code: 'KeyS', ctrlKey: true, altKey: true, bubbles: true, cancelable: true,
    }));
    await sleep(150);
  })()`);
  const settingsImg = await settingsWin.webContents.capturePage();
  fs.writeFileSync(path.join(outDir, 'shot-settings.png'), settingsImg.toPNG());
  files.push('shot-settings.png');
  settingsWin.destroy();

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2),
    'utf8',
  );
}

// -------------------------------------------------------------------- app life

app.setAppUserModelId('local.dsh-pet.win');

const selftestIndex = process.argv.indexOf('--selftest');
let controller = null;

if (selftestIndex !== -1) {
  // Use an isolated profile so the harness can run beside the live pet.
  app.setPath('userData', path.join(os.tmpdir(), 'dsh-pet-selftest-userdata'));
  app.on('window-all-closed', () => {});
  app.whenReady().then(async () => {
    try {
      await runSelfTest(process.argv[selftestIndex + 1] || path.join(os.tmpdir(), 'dsh-pet-selftest'));
      app.exit(0);
    } catch (error) {
      debugLog(`selftest failed: ${error.stack || error}`);
      app.exit(1);
    }
  });
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (controller) controller.showPet();
    });

    app.whenReady().then(() => {
      try {
        controller = new PetController();
        controller.start();
      } catch (error) {
        debugLog(`startup failed: ${error.stack || error}`);
        app.quit();
      }
    });

    // Tray-resident: closing windows must not terminate the companion.
    app.on('window-all-closed', () => {});

    app.on('before-quit', () => {
      if (controller) controller.shutdown();
    });

    app.on('will-quit', () => {
      globalShortcut.unregisterAll();
    });

    app.on('activate', () => {
      if (controller) controller.showPet();
    });
  }
}
