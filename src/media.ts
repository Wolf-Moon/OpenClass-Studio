import { dataURL, parseDataURL, LIMITS } from './projectValidation';
import { readLocalImage } from './localFiles';
import { prepareImportedFile } from './importCompression';
const formats: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};
export async function readLocalAsset(file: File) {
  if (file.type.startsWith('image/')) return { ...(await readLocalImage(file)), name: file.name };
  file = await prepareImportedFile(file);
  const mime = ['audio/webm','video/webm','video/mp4'].includes(file.type) ? file.type : formats[file.name.split('.').at(-1)!.toLowerCase()];
  if (!mime) throw Error('支持 PNG/JPEG/WebP、MP3/WAV/OGG、MP4/WebM、WOFF/WOFF2/TTF/OTF');
  if (mime.startsWith('font/') && file.size > LIMITS.font) throw Error(`单个字体上限 ${LIMITS.font / 1048576} MB`);
  if (file.size > LIMITS.total) throw Error('文件超过当前工程资源总量上限1024 MB');
  const src = dataURL(new Uint8Array(await file.arrayBuffer()), mime);
  parseDataURL(src);
  if (mime.startsWith('font/')) {
    const face = new FontFace('OpenClassImportCheck', `url(${src})`);
    await face.load();
    return {
      src,
      name: file.name,
      family:
        file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[^a-zA-Z0-9 \u3400-\u9fff-]/g, '-')
          .slice(0, 80) || 'OpenClassFont',
    };
  }
  const kind = mime.startsWith('audio/') ? 'audio' : 'video',
    el = document.createElement(kind);
  el.preload = 'metadata';
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('媒体解码超时')), 10000);
      el.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(Error('当前浏览器无法解码此媒体，请使用兼容编码的文件'));
      };
      el.src = src;
    });
    return {
      src,
      name: file.name,
      width: kind === 'video' ? (el as HTMLVideoElement).videoWidth : 480,
      height: kind === 'video' ? (el as HTMLVideoElement).videoHeight : 100,
    };
  } finally {
    el.removeAttribute('src');
    el.load();
  }
}
