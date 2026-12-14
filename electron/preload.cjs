const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('openclass', {
  renderSlideThumbnail:request=>ipcRenderer.invoke('thumbnail:render',request),
  saveThumbnailGrid:png=>ipcRenderer.invoke('thumbnail:save',png),
  saveSelection:request=>ipcRenderer.invoke('selection:export',request),
  cancelSelectionExport:()=>ipcRenderer.invoke('selection:cancel'),
  clipboard:request=>ipcRenderer.invoke('clipboard:operation',request),
  subsetFont:request=>ipcRenderer.invoke('font:subset',request),
  htmlPreview:request=>ipcRenderer.invoke('html-preview',request),
  htmlResources:(operation,url)=>ipcRenderer.invoke('html-resources:operation',{operation,url}),
  nativeMedia: (operation, request) => ipcRenderer.invoke('media:operation', { operation, request }),
  onMediaProgress: callback => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('media:progress', listener);
    return () => ipcRenderer.removeListener('media:progress', listener);
  },
  autosave: (operation, value) => ipcRenderer.invoke('autosave:operation', { operation, value }),
  onFileCommand: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('file:command', listener);
    return () => ipcRenderer.removeListener('file:command', listener);
  },
  onAutosaveStatus: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('autosave:status', listener);
    return () => ipcRenderer.removeListener('autosave:status', listener);
  },
  agentControl: (operation) => ipcRenderer.invoke('agent:control', operation),
  onAgentRequest: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('agent:request', listener);
    return () => ipcRenderer.removeListener('agent:request', listener);
  },
  agentReply: (id, result) => ipcRenderer.send('agent:reply', { id, result }),
  ai: (operation, request) => ipcRenderer.invoke('ai:operation', { operation, request }),
  exportComponent: (entry) => ipcRenderer.invoke('component:export', entry),
  exportHTML: (project) => ipcRenderer.invoke('export:start', project),
  exportLegacyHTML: (project,bundle) => ipcRenderer.invoke('export:legacy',{project,bundle}),
  exportHTMLBundle: (project) => ipcRenderer.invoke('export:bundle', project),
  cancelExport: () => ipcRenderer.send('export:cancel'),
  showExportFolder: () => ipcRenderer.invoke('export:folder'),
  onExportProgress: (callback) => {
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('export:progress', listener);
    return () => ipcRenderer.removeListener('export:progress', listener);
  },
  openURL: (url) => ipcRenderer.invoke('link:open', url),
  templates: (operation, request) =>
    ipcRenderer.invoke('templates:operation', { operation, request }),
  newWindow: (pickFile=false) => ipcRenderer.invoke('editor:new-window', pickFile),
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (request) => ipcRenderer.invoke('project:save', request),
  confirmChanges: () => ipcRenderer.invoke('document:confirm'),
  setDocumentState: (state) => ipcRenderer.send('document:state', state),
  onCloseRequested: (callback) => {
    const listener = (_event, token) => callback(token);
    ipcRenderer.on('document:close-request', listener);
    return () => ipcRenderer.removeListener('document:close-request', listener);
  },
  replyClose: (token, allow) => ipcRenderer.send('document:close-reply', { token, allow }),
});
