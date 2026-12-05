// Minimal, safe bridge for the GROK BOT renderer. Context isolation stays on and
// Node stays off; the only IPC is a one-way "new bot" nudge from the File menu.
// Everything else the UI does is ordinary fetch() to the loopback bridge.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('anticodexGrokBot', {
  local: true,
  onNewBot: (fn) => {
    if (typeof fn !== 'function') return () => {};
    const wrapped = () => fn();
    ipcRenderer.on('grokbot:new', wrapped);
    return () => ipcRenderer.removeListener('grokbot:new', wrapped);
  }
});
