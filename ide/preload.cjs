// IDE preload: the only thing exposed is the local-app flag, so the renderer
// opens the workspace without a sign-in wall. No IPC surface, no Node access.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('anticodexLocal', true);