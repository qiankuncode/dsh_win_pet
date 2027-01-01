'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('petAPI', {
  // Pet window
  bootstrap: () => ipcRenderer.invoke('pet:bootstrap'),
  onModel: (callback) => subscribe('pet:model', callback),
  beginDrag: () => ipcRenderer.send('pet:drag-start'),
  endDrag: () => ipcRenderer.send('pet:drag-end'),
  contextMenu: () => ipcRenderer.send('pet:context-menu'),

  // Task panel window
  panelBootstrap: () => ipcRenderer.invoke('panel:bootstrap'),
  onPanelModel: (callback) => subscribe('panel:model', callback),
  dismiss: (key) => ipcRenderer.send('panel:dismiss', key),
  reportSize: (width, height) => ipcRenderer.send('panel:size', { width, height }),
  panelContextMenu: () => ipcRenderer.send('panel:context-menu'),

  // Screenshot editor window
  shotBootstrap: () => ipcRenderer.invoke('shot:bootstrap'),
  shotFinish: (dataUrl) => ipcRenderer.send('shot:finish', dataUrl),
  shotSave: (dataUrl) => ipcRenderer.invoke('shot:save', dataUrl),
  shotCancel: () => ipcRenderer.send('shot:cancel'),

  // Screenshot hotkey settings window
  shotSettingsBootstrap: () => ipcRenderer.invoke('shot-settings:bootstrap'),
  shotSettingsApply: (accelerator) => ipcRenderer.invoke('shot-settings:apply', accelerator),
  closeShotSettings: () => ipcRenderer.send('shot-settings:close'),
});
