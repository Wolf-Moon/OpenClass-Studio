const { app, BrowserWindow, dialog, Menu, webFrameMain, WebContentsView } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { createDocumentService } = require('./document-service.cjs');
app.setPath('userData', app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), process.argv.includes('--classroom-host') ? 'OpenClass-Studio-flow-classroom-host' : 'OpenClass-Studio-classroom-flow'));
const classroomHost = process.argv.includes('--classroom-host');
const editors = new Set();
const recoveryOwners = new Map();
function projectArgument(args, cwd) {
  const file = args.find(arg => /\.ocproj$/i.test(arg) && !arg.startsWith('-'));
  return file && path.resolve(cwd, file);
}
if (!classroomHost && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  if (!classroomHost) app.on('second-instance', (_event, args, cwd) => {
    void app.whenReady().then(() => startApplication(projectArgument(args, cwd)));
  });
  app.whenReady().then(() => startApplication(projectArgument(process.argv.slice(1), process.cwd())));
}
async function startApplication(openPath) {
  if (process.argv.includes('--classroom-host')) {
    await require('./classroom-host.cjs').run(app);
    return;
  }
  const indexPath = path.join(__dirname, '../dist/index.html');
  const codec = await import(pathToFileURL(path.join(__dirname, '../dist-io/projectIO.js')).href);
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 680,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Font enumeration is restricted to the trusted editor, never embedded lesson frames.
  const contents = window.webContents;
  const ipcMain = contents.ipc;
  editors.add(contents);
  window.once('closed', () => editors.delete(contents));
  const editorURL = pathToFileURL(indexPath).href;
  window.webContents.session.setPermissionCheckHandler((contents, permission, origin, details) => {
    if (permission === 'local-fonts')
      return (
        editors.has(contents) &&
        details.isMainFrame === true &&
        details.requestingUrl === editorURL
      );
    return true;
  });
  window.webContents.session.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      if (permission === 'local-fonts')
        return callback(
          editors.has(contents) &&
            details.isMainFrame === true &&
            details.requestingUrl === editorURL,
        );
      callback(true);
    },
  );
  require('./gpu-diagnostics.cjs').installGPUDiagnostics(
    app,
    window.webContents,
    process.env.OPENCLASS_GPU_DIAGNOSTICS,
  );
  let documentState = { dirty: false, name: '未命名工程' },
    documentReady = false,
    allowClose = false,
    pendingClose;
  const trusted = (event) => {
    if (
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(indexPath).href
    )
      throw Error('拒绝非编辑器主页面的文件请求');
  };
  const service = createDocumentService({
    codec,
    pickOpen: async () => {
      if (openPath) { const selected = openPath; openPath = undefined; return selected; }
      const result = await dialog.showOpenDialog(window, {
        title: '打开 OpenClass 工程',
        filters: [{ name: 'OpenClass 工程', extensions: ['ocproj'] }],
        properties: ['openFile'],
      });
      return result.canceled ? undefined : result.filePaths[0];
    },
    pickSave: async (currentPath) => {
      const result = await dialog.showSaveDialog(window, {
        title: '保存 OpenClass 工程',
        defaultPath: currentPath ?? '课件.ocproj',
        filters: [{ name: 'OpenClass 工程', extensions: ['ocproj'] }],
      });
      return result.canceled ? undefined : result.filePath;
    },
  });
  const handler = (callback) => async (event, request) => {
    trusted(event);
    return callback(request);
  };
  const thumbnailService=require('./slide-thumbnail.cjs');
  ipcMain.handle('thumbnail:render',handler(thumbnailService.renderSlideThumbnail));
  ipcMain.handle('thumbnail:save',handler(png=>thumbnailService.saveThumbnailGrid(png,async()=>{const r=await dialog.showSaveDialog(window,{title:'导出课件缩略图',defaultPath:'课件缩略图.png',filters:[{name:'PNG 图片',extensions:['png']}]});return r.canceled?undefined:r.filePath;})));
  const selectionExporter=require('./selection-export.cjs').createSelectionExporter({
    binaries:path.join(__dirname,'../vendor/ffmpeg/bin'),
    pickSave:async kind=>{const result=await dialog.showSaveDialog(window,{title:kind==='image'?'保存为图片':'保存为视频',defaultPath:kind==='image'?'所选元素.png':'所选元素.mp4',filters:[{name:kind==='image'?'PNG 图片':'MP4 视频',extensions:[kind==='image'?'png':'mp4']}]});return result.canceled?undefined:result.filePath;},
  });
  ipcMain.handle('selection:export',handler(request=>selectionExporter.save(request)));
  ipcMain.handle('selection:cancel',handler(()=>selectionExporter.cancel()));
  window.on('closed',()=>selectionExporter.cancel());
  ipcMain.handle('clipboard:operation', handler(require('./clipboard-import.cjs').operate));
  ipcMain.handle('html-preview',handler(require('./html-preview.cjs').createHtmlPreview()));
  ipcMain.handle('font:subset',handler(require('./font-subset.cjs').subsetFont));
  const nativeMedia = require('./native-media.cjs').createNativeMedia({
    directory: path.join(app.getPath('userData'), 'media-cache-v1'),
    binaries: path.join(__dirname, '../vendor/ffmpeg/bin'),
    progress: value => { if (!contents.isDestroyed()) contents.send('media:progress', value); },
  });
  const htmlResources = require('./html-resource-download.cjs').createResourceDownloader({
    settingsPath: path.join(app.getPath('userData'), 'html-resource-download.json'),
    defaultDirectory: path.join(app.getPath('downloads'), 'OpenClass网页资源'),
    pickDirectory: async (defaultPath) => {
      const result = await dialog.showOpenDialog(window, {title:'选择网页资源下载目录',defaultPath,properties:['openDirectory','createDirectory']});
      return result.canceled ? undefined : result.filePaths[0];
    },
  });
  ipcMain.handle('html-resources:operation', handler(({operation,url})=>htmlResources(operation,url)));
  ipcMain.handle('media:operation', handler(({ operation, request }) => nativeMedia.operate(operation, request)));
  window.on('closed', () => nativeMedia.dispose());
  const windowToken = randomUUID();
  const recoveryKeys = new Map();
  function recoveryKey(id) {
    if (!recoveryKeys.has(id)) {
      const key = recoveryOwners.has(id) ? windowToken + ':' + id : id;
      if (key === id) recoveryOwners.set(id, windowToken);
      recoveryKeys.set(id, key);
    }
    return recoveryKeys.get(id);
  }
  const autosave = require('./autosave.cjs').createAutosave({
    directory: path.join(app.getPath('userData'), 'autosave'), codec, recoveryKey,
    report: (value) => { if (!contents.isDestroyed()) contents.send('autosave:status', value); },
  });
  ipcMain.handle('autosave:operation', handler(async ({ operation, value }) => {
    if (operation === 'checkpoint') return autosave.checkpoint(value);
    if (operation === 'configure') return autosave.configure(value);
    if (operation === 'list') return autosave.list();
    if (operation === 'read') return autosave.read(value);
    if (operation === 'flush') return autosave.flush();
    throw Error('未知自动保存操作');
  }));
  const emergencySave = () => { void autosave.flush().catch(console.error); };
  window.webContents.on('render-process-gone', () => { documentReady = false; emergencySave(); });
  window.on('unresponsive', emergencySave);
  window.on('closed', () => {
    autosave.dispose();
    void autosave.flush().catch(console.error).finally(() => {
      for (const id of recoveryKeys.keys()) if (recoveryOwners.get(id) === windowToken) recoveryOwners.delete(id);
    });
  });
  const sendCommand = (command) => { if (!contents.isDestroyed()) contents.send('file:command', command); };
  async function newWindow(pickFile) {
    if (!pickFile) return startApplication();
    const chosen = await dialog.showOpenDialog(window, { title: '在新窗口打开课件', properties: ['openFile'], filters: [{ name: 'OpenClass 工程', extensions: ['ocproj'] }] });
    if (!chosen.canceled && chosen.filePaths[0]) await startApplication(chosen.filePaths[0]);
  }
  ipcMain.handle('editor:new-window', handler(pickFile => newWindow(pickFile === true)));
  const menu = Menu.buildFromTemplate([
    { label: 'File（文件）', submenu: [
      { label: '新建窗口', accelerator:'CmdOrCtrl+Shift+N', click: () => void newWindow(false) },
      { label: '在新窗口打开课件…', click: () => void newWindow(true) },
      { label: '新建', accelerator:'CmdOrCtrl+N', click: () => sendCommand('new') },
      { label: '打开', accelerator:'CmdOrCtrl+O', click: () => sendCommand('open') },
      { label: 'HTML 保真转换', click: () => sendCommand('importHtml') },
      { label: 'HTML 原生转换', click: () => sendCommand('importHtmlNative') },
      { label: '保存', accelerator: 'CmdOrCtrl+S', click: () => sendCommand('save') },
      { label: '另存为', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendCommand('saveAs') },
      { label: '导出 HTML', click: () => sendCommand('export') },
      { label: '导出 HTML＋素材文件夹（ZIP）', click: () => sendCommand('exportBundle') },
      { label: '兼容旧浏览器导出 HTML（实验性）', click: () => sendCommand('exportLegacy') },
      { label: '兼容旧浏览器导出 ZIP（实验性）', click: () => sendCommand('exportLegacyBundle') },
      { label: '压缩后导出 HTML', click: () => sendCommand('compressExport') },
      { type: 'separator' },
      { label: '恢复自动保存', click: () => sendCommand('recover') },
      { label: '自动保存间隔', submenu: [30,60,120,300].map((seconds) => ({
        label: seconds + ' 秒', type: 'radio', checked: seconds === 60,
        click: () => { autosave.configure(seconds); sendCommand('interval:' + seconds); },
      })) },
      { type: 'separator' }, { role: 'quit', label: '退出' },
    ] },
    {label:'放映',submenu:[{label:'从头放映',accelerator:'F5',click:()=>sendCommand('slideshow')},{label:'从当前页放映',accelerator:'Shift+F5',click:()=>sendCommand('slideshowCurrent')}]},
    { role: 'editMenu', label: '编辑' }, { role: 'viewMenu', label: '视图' },
  ]);
  // Native commands and accelerators must use the focused editor's document service.
  const activateMenu = () => Menu.setApplicationMenu(menu);
  if (window.isFocused() || editors.size === 1) activateMenu();
  window.on('focus', activateMenu);
  const aiService = require('./ai-service.cjs').createAIService({
    directory: app.getPath('userData'),
    safeStorage: require('electron').safeStorage,
  });
  ipcMain.handle(
    'ai:operation',
    handler(({ operation, request }) => aiService(operation, request)),
  );
  const agentPending = new Map();
  const agentBridge = require('./agent-bridge.cjs').createAgentBridge({
    call: (name, args) =>
      new Promise((resolve) => {
        const id = randomUUID();
        const timer = setTimeout(() => {
          agentPending.delete(id);
          resolve({ ok: false, error: { code: 'timeout', message: '编辑器未响应工具请求' } });
        }, 110000);
        agentPending.set(id, { resolve, timer });
        window.webContents.send('agent:request', { id, name, args });
      }),
  });
  ipcMain.handle(
    'agent:control',
    handler(async (operation) => {
      if (operation === 'disable') {
        await agentBridge.stop();
        return { ok: true };
      }
      if (operation !== 'enable') throw Error('未知桥接操作');
      return {
        ok: true,
        ...(await agentBridge.start()),
        command: process.execPath,
        args: [path.join(__dirname, '../scripts/agent-mcp.mjs')],
      };
    }),
  );
  ipcMain.on('agent:reply', (event, { id, result }) => {
    trusted(event);
    const p = agentPending.get(id);
    if (p) {
      clearTimeout(p.timer);
      agentPending.delete(id);
      p.resolve(result);
    }
  });
  window.on('closed', () => {
    void agentBridge.stop();
    for (const p of agentPending.values()) {
      clearTimeout(p.timer);
      p.resolve({ ok: false, error: { code: 'not_connected', message: '编辑器已关闭' } });
    }
    agentPending.clear();
  });
  const exporter = require('./export-service.cjs').createExportService({
    pickSave: async (mode) => {
      const r = await dialog.showSaveDialog(window, {
        title: mode.endsWith('folder')?'导出 HTML＋素材文件夹（请完整解压后使用）':'导出离线 HTML',
        defaultPath: mode.startsWith('legacy')?(mode.endsWith('folder')?'OpenClass-旧浏览器兼容版.zip':'OpenClass-旧浏览器兼容版.html'):(mode.endsWith('folder')?'OpenClass-离线课件.zip':'OpenClass.html'),
        filters: [{ name: mode.endsWith('folder')?'离线课件 ZIP':'离线 HTML', extensions: [mode.endsWith('folder')?'zip':'html'] }],
      });
      return r.canceled ? undefined : r.filePath;
    },
    onProgress: (value) => { if (!contents.isDestroyed()) contents.send('export:progress', value); },
  });
  ipcMain.handle(
    'export:start',
    handler((project) => exporter.run(project)),
  );
  ipcMain.handle('export:legacy',handler(({project,bundle})=>exporter.run(project,bundle?'legacy-folder':'legacy-single')));
  ipcMain.handle('export:bundle',handler((project)=>exporter.run(project,'folder')));
  ipcMain.handle(
    'export:folder',
    handler(() => {
      if (exporter.lastPath) require('electron').shell.showItemInFolder(exporter.lastPath);
    }),
  );
  ipcMain.on('export:cancel', (event) => {
    trusted(event);
    exporter.cancel();
  });
  ipcMain.handle(
    'link:open',
    handler(async (value) => {
      if (
        typeof value !== 'string' ||
        value.length > 4096 ||
        !/^https?:\/\//i.test(value) ||
        !['https:', 'http:'].includes(new URL(value).protocol)
      )
        throw Error('网页链接无效');
      await require('electron').shell.openExternal(value);
    }),
  );
  const componentCodec = await import(
    pathToFileURL(path.join(__dirname, '../dist-io/components/packageIO.js')).href
  );
  const componentFiles = require('./component-service.cjs').createComponentFileService({
    codec: componentCodec,
    pickSave: async (name) => {
      const r = await dialog.showSaveDialog(window, {
        title: '导出可编辑组件包',
        defaultPath: name,
        filters: [{ name: 'OpenClass组件', extensions: ['occomp'] }],
      });
      return r.canceled ? undefined : r.filePath;
    },
  });
  ipcMain.handle(
    'component:export',
    handler((entry) => componentFiles.export(entry)),
  );
  const templates = require('./template-service.cjs').createTemplateService({
    directory: path.join(app.getPath('userData'), 'templates'),
    codec,
  });
  ipcMain.handle(
    'templates:operation',
    handler(({ operation, request }) => {
      if (!['list', 'read', 'save', 'remove'].includes(operation)) throw Error('未知模板操作');
      return templates[operation](request);
    }),
  );
  ipcMain.handle(
    'project:open',
    handler(() => service.open()),
  );
  ipcMain.handle(
    'project:save',
    handler((request) => service.save(request)),
  );
  ipcMain.handle(
    'document:confirm',
    handler(async () => {
      const result = await dialog.showMessageBox(window, {
        type: 'question',
        title: '未保存的修改',
        message: `是否保存对「${documentState.name}」的修改？`,
        buttons: ['保存', '不保存', '取消'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      return ['save', 'discard', 'cancel'][result.response] ?? 'cancel';
    }),
  );
  ipcMain.on('document:state', (event, value) => {
    try {
      trusted(event);
      if (
        !value ||
        typeof value.dirty !== 'boolean' ||
        typeof value.name !== 'string' ||
        value.name.length > 255
      )
        return;
      if (!documentReady && openPath) sendCommand('open');
      documentReady = true;
      documentState = value;
      window.setTitle(`${value.name}${value.dirty ? ' *' : ''} — OpenClass Studio`);
    } catch {}
  });
  window.on('close', (event) => {
    if (allowClose || !documentReady) return;
    event.preventDefault();
    if (pendingClose) return;
    pendingClose = randomUUID();
    window.webContents.send('document:close-request', pendingClose);
  });
  ipcMain.on('document:close-reply', (event, value) => {
    try {
      trusted(event);
      if (!pendingClose || value?.token !== pendingClose || typeof value.allow !== 'boolean')
        return;
      pendingClose = undefined;
      if (value.allow) {
        allowClose = true;
        window.close();
      }
    } catch {}
  });
  require('./embedded-browser.cjs').installEmbeddedBrowser(window, {
    WebContentsView,
    webFrameMain,
  });
  require('./embedded-navigation.cjs').installEmbeddedNavigation(window.webContents, webFrameMain);
  window.webContents.setWindowOpenHandler(({ url }) => {
    // Lesson links open in the system browser, never a privileged app window.
    try {
      if (url.length <= 4096 && ['https:', 'http:'].includes(new URL(url).protocol))
        void require('electron')
          .shell.openExternal(url)
          .catch(() => {});
    } catch {}
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  await window.loadFile(indexPath);
}
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
