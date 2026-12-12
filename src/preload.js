'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  dragClip: (id) => ipcRenderer.send('drag-clip', id),
  onNavigate: (cb) => ipcRenderer.on('navigate', (_e, hash) => cb(hash)),
  // The Clips tab in stats.cc (ui/tab.html)
  dockClick: () => ipcRenderer.send('dock-click'),
  onDock: (cb) => ipcRenderer.on('dock', (_e, s) => cb(s)),
});
