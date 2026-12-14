const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('classroomHost', {
  ai: (operation,payload) => ipcRenderer.invoke('classroom-host:ai',operation,payload),
  manage: (operation,payload) => ipcRenderer.invoke('classroom-host:manage',operation,payload),
  copy: () => ipcRenderer.invoke('classroom-host:copy'),
  open: () => ipcRenderer.invoke('classroom-host:open'),
  saveCollection: payload => ipcRenderer.invoke('classroom-host:save-collection', payload),
});
