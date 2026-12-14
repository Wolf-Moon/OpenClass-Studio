const { BrowserWindow, ipcMain, dialog, clipboard, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createClassroomBridge } = require('./classroom-bridge.cjs');
async function run(app) {
  const presetFile=process.env.OPENCLASS_SERVER_ENV_FILE || path.join(app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname,'..'),'.env');
  const {studentBindings,presetInfo,defaultStudentCapabilities}=await require('./server-model-presets.cjs').readServerModelPresets(presetFile);
  const ai=require('./ai-service.cjs').createAIService({directory:app.getPath('userData'),safeStorage:require('electron').safeStorage,studentBindings,presetInfo});
  const bridge = await createClassroomBridge({ai,defaultStudentCapabilities});
  const file = path.join(__dirname, 'classroom/host.html');
  const window = new BrowserWindow({ width: 960, height: 700, webPreferences: {
    preload: path.join(__dirname, 'classroom-host-preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false,
  } });
  const trusted = e => {
    if (e.sender !== window.webContents || e.senderFrame !== window.webContents.mainFrame || e.senderFrame.url !== pathToFileURL(file).href) throw Error('非服务窗口');
  };
  ipcMain.handle('classroom-host:ai',(e,op,p)=>{trusted(e);if(!['config','configure','models','studentBindingRead','studentBindingSave'].includes(op))throw Error('未知模型设置操作');return ai(op,p);});
  ipcMain.handle('classroom-host:manage', (e,operation,payload) => { trusted(e); return bridge.manage(operation,payload); });
  ipcMain.handle('classroom-host:copy', e => { trusted(e); clipboard.writeText(bridge.pairing); return true; });
  ipcMain.handle('classroom-host:save-collection', async (e, payload) => {
    trusted(e);
    const fs = require('node:fs/promises');
    const result = await bridge.manage('collection.export', payload);
    let temporary;
    try {
      const picked = await dialog.showSaveDialog(window, { title: '保存收集数据', defaultPath: result.name });
      if (picked.canceled || !picked.filePath) return false;
      temporary = picked.filePath + '.' + require('node:crypto').randomUUID() + '.tmp';
      const output = await fs.open(temporary, 'wx');
      try {
        const meta = await bridge.manage('file.status', { id: result.fileId });
        for (let offset=0; offset<meta.size; offset+=1048576) {
          const part = await bridge.manage('file.read', { id:result.fileId, offset, length:1048576 });
          const bytes=Buffer.from(part.base64,'base64');
          let written=0;while(written<bytes.length)written+=(await output.write(bytes,written,bytes.length-written)).bytesWritten;
        }
      } finally { await output.close(); }
      await fs.rename(temporary, picked.filePath); temporary=undefined;
      return true;
    } finally {
      if (temporary) await fs.unlink(temporary).catch(()=>{});
      await bridge.manage('file.remove', { id:result.fileId }).catch(()=>{});
    }
  });
  ipcMain.handle('classroom-host:open', async e => {
    trusted(e);
    const picked = await dialog.showOpenDialog(window, { title: '选择导出的课件 HTML', filters: [{ name: '课件 HTML', extensions: ['html', 'htm'] }], properties: ['openFile'] });
    if (!picked.canceled && picked.filePaths[0]) {
      clipboard.writeText(bridge.pairing);
      const error = await shell.openPath(picked.filePaths[0]);
      if (error) throw Error(error);
      return true;
    }
    return false;
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', e => e.preventDefault());
  app.on('before-quit', () => { void bridge.close(); });
  await window.loadFile(file);
}
module.exports = { run };
