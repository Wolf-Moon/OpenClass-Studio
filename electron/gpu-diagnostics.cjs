const fs = require('node:fs');
const path = require('node:path');
// Only enabled by an explicit local diagnostic launch; never records lesson content or API keys.
function probeWebGL() {
  const canvas = document.createElement('canvas');
  let creationError = '';
  canvas.addEventListener('webglcontextcreationerror', (e) => {
    creationError = e.statusMessage || '';
  });
  let gl;
  try {
    gl = canvas.getContext('experimental-webgl', { alpha: false, depth: false });
    if (!gl) return { supported: false, creationError, userAgent: navigator.userAgent };
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      supported: true,
      creationError,
      userAgent: navigator.userAgent,
      renderer: gl.getParameter(gl.RENDERER),
      vendor: gl.getParameter(gl.VENDOR),
      unmaskedRenderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : undefined,
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    };
  } catch (e) {
    return { supported: false, creationError, error: String(e) };
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
function installGPUDiagnostics(app, webContents, output) {
  if (!output) return;
  const report = {
    recordedAt: new Date().toISOString(),
    versions: process.versions,
    switches: process.argv.filter((a) =>
      /^--(?:disable-gpu|disable-webgl|disable-software-rasterizer|use-angle|use-gl|enable-unsafe-swiftshader)(?:=|$)/.test(
        a,
      ),
    ),
  };
  const save = () => {
    try {
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, JSON.stringify(report, null, 2));
    } catch (e) {
      console.error('GPU diagnostic write failed:', e.message);
    }
  };
  const update = () => {
    report.features = app.getGPUFeatureStatus();
    save();
  };
  app.on('gpu-info-update', update);
  app.on('child-process-gone', (_event, details) => {
    if (details.type === 'GPU') {
      report.gpuExit = details;
      save();
    }
  });
  webContents.once('did-finish-load', async () => {
    update();
    try {
      report.webgl = await webContents.executeJavaScript('(' + probeWebGL.toString() + ')()');
    } catch (e) {
      report.probeError = String(e);
    }
    save();
    try {
      report.gpu = await app.getGPUInfo('complete');
    } catch (e) {
      report.gpuInfoError = String(e);
    }
    save();
  });
  webContents.once('destroyed', () => app.removeListener('gpu-info-update', update));
  save();
}
module.exports = { installGPUDiagnostics, probeWebGL };
