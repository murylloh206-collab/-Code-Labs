const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('crm', {
  isDesktop: true,
  dbLoad: () => ipcRenderer.invoke('db:load'),
  dbSave: (json) => ipcRenderer.invoke('db:save', json),
  dbPath: () => ipcRenderer.invoke('db:path'),
  dbReveal: () => ipcRenderer.invoke('db:reveal'),
  savePdf: (html, filename) => ipcRenderer.invoke('pdf:save', { html, filename }),
  exportBackup: (json, filename) => ipcRenderer.invoke('backup:export', { json, filename }),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  // atualização
  appVersion: () => ipcRenderer.invoke('app:version'),
  checkUpdate: (version) => ipcRenderer.invoke('update:check', version),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onUpdateStatus: (cb) => {
    const fn = (_e, status) => cb(status);
    ipcRenderer.on('update:status', fn);
    return () => ipcRenderer.removeListener('update:status', fn);
  },
});
