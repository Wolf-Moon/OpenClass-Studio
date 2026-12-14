import JSZip from 'jszip';
import { exportHTML } from './exporter.js';
import type { Project } from './model';

/** Binary media is externalized; embedded HTML stays inline so file:// needs no fetch. */
export async function exportOfflineBundle(project: Project): Promise<Uint8Array> {
  const zip = new JSZip();
  const known = new Map<string, string>();
  const extensions: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
    'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/bmp': 'bmp',
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
    'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/webm': 'webm',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogv',
    'font/woff': 'woff', 'font/woff2': 'woff2', 'font/ttf': 'ttf', 'font/otf': 'otf',
    'application/font-woff': 'woff', 'application/x-font-ttf': 'ttf',
    'application/x-font-opentype': 'otf', 'application/vnd.ms-fontobject': 'eot',
  };
  const original = exportHTML(project);
  const resources: string[] = JSON.parse(original.match(/<script type="application\/json" id="resources">([\s\S]*?)<\/script>/)![1]);
  const bridgeSources = new Set<string>();
  // Reading GIF bytes / uploading video frames to WebGL needs an origin-clean source on file://.
  for (const match of original.matchAll(/data-component="([^"]+)"/g)) {
    if (!match[1].includes('panoramaResources')) continue;
    const config = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    const tour = config.values?.tour;
    for (const scene of tour?.scenes ?? []) {
      const ids=[scene.assetId,...scene.hotspots.flatMap((h:any)=>[h,...(h.events??[])].filter(a=>a.action==='background').map(a=>a.assetId))];
      for(const id of ids) {
        const src=resources[config.panoramaResources[id]];
        if(/^data:(image\/gif|video\/)/.test(src)) bridgeSources.add(src);
      }
    }
  }
  for (const match of original.matchAll(/data-teaching-widget="([^"]+)"/g)) {
    const config = JSON.parse(match[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    for (const index of Object.values(config.bridgeResources ?? {})) bridgeSources.add(resources[index as number]);
  }
  const projectsSlides = original.includes('<script type="application/json" id="slide-projection-pages">');
  const bridgeFiles: Record<string, string> = {};
  let html = original.replace(
    /data:((?:image|audio|video|font)\/[a-z0-9.+-]+|application\/(?:font-woff|x-font-ttf|x-font-opentype|vnd.ms-fontobject))(?:;charset=[a-z0-9_-]+)?;base64,([a-z0-9+/]+={0,2})/gi,
    (src, mime: string, base64: string) => {
      const existing = known.get(src);
      if (existing) return existing;
      const name = `assets/media-${String(known.size + 1).padStart(5, '0')}.${extensions[mime.toLowerCase()] ?? mime.split('/')[1].replace(/[^a-z0-9]/gi, '')}`;
      known.set(src, './' + name);
      zip.file(name, base64, { base64: true });
      if (projectsSlides || bridgeSources.has(src)) {
        const bridge = name + '.js';
        bridgeFiles['./' + name] = './' + bridge;
        zip.file(bridge, `window.__openclassBundleReceive(${JSON.stringify('./' + name)},${JSON.stringify(src)});`);
      }
      return './' + name;
    },
  );
  // Only media/font directives gain access to the sibling assets directory.
  html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/, (_,start,policy,end) => start + policy.replace(/(img-src|media-src|font-src) data:/g, "$1 'self' file: data:") + end);
  if (Object.keys(bridgeFiles).length) {
    html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)(")/, (_,start,policy,end) => start + policy.replace("script-src 'unsafe-inline'", "script-src 'self' file: 'unsafe-inline'") + end);
    // Classic local scripts work under file://; fetch(file://) and sandboxed frame
    // image reads do not. Load only assets requested by the active HTML widget.
    const loader = `<script>(()=>{const files=${JSON.stringify(bridgeFiles)},pending=new Map();window.__openclassBundleReceive=(key,value)=>{const job=pending.get(key);if(job){job.resolve(value);job.script.remove();}};window.openclassLoadResource=src=>{const key=Object.keys(files).find(k=>new URL(k,document.baseURI).href===src);if(!key)return Promise.resolve(src);if(pending.has(key))return pending.get(key).promise;let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b}),script=document.createElement('script');pending.set(key,{promise,resolve,reject,script});script.src=files[key];script.onerror=()=>{script.remove();pending.delete(key);reject(Error('素材读取失败，请完整解压课件'));};document.head.append(script);return promise;};})();</script>`;
    html = html.replace('</head>', loader + '</head>');
  }
  zip.file('index.html', html);
  zip.file('使用说明.txt', '请先完整解压，再打开 index.html。\r\n移动或发送课件时，请保留 index.html 与 assets 文件夹的相对位置，不要只复制 HTML。\r\n图片、音视频及字体已单独保存；内嵌网页仍保留其原有封装。原有外链资源仍需要网络。\r\n此方式降低主 HTML 的加载体积，不会补齐旧浏览器缺失的功能或媒体解码器。\r\n');
  // Media is already compressed; avoid another expensive deflate pass.
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
}
