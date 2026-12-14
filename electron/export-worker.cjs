const { parentPort, workerData } = require('node:worker_threads');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const { exportHTML } = await import(
    pathToFileURL(path.join(__dirname, '../dist-io/exporter.js')).href
  );
  parentPort.postMessage({ stage: '收集资源与生成内容' });
  if(['folder','legacy-folder'].includes(workerData?.exportMode)){const {exportOfflineBundle}=await import(pathToFileURL(path.join(__dirname,'../dist-io/offlineBundle.js')).href);let bytes=await exportOfflineBundle(workerData.project);if(workerData.exportMode==='legacy-folder'){parentPort.postMessage({stage:'转换旧浏览器兼容脚本'});bytes=await require('./legacy-html.cjs').convertLegacyZip(bytes);}parentPort.postMessage({bytes},[bytes.buffer]);return;}
  let html = exportHTML(workerData.project ?? workerData);
  if(workerData.exportMode==='legacy-single'){parentPort.postMessage({stage:'转换旧浏览器兼容脚本'});html=require('./legacy-html.cjs').createLegacyConverter().html(html);}
  parentPort.postMessage({ html });
})().catch((e) => {
  parentPort.postMessage({ error: e.message });
});
