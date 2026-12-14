const { clipboard } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const types = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
};
function filePaths(formats, readBuffer) {
  if (formats.includes('CF_HDROP')) {
    const b = readBuffer('CF_HDROP');
    if (b.length >= 20) {
      const offset = b.readUInt32LE(0);
      if (offset >= 20 && offset < b.length) {
        return b
          .subarray(offset)
          .toString(b.readUInt32LE(16) ? 'utf16le' : 'latin1')
          .split('\0')
          .filter(Boolean);
      }
    }
  }
  if (formats.includes('FileNameW'))
    return readBuffer('FileNameW').toString('utf16le').split('\0').filter(Boolean);
  return [];
}
async function operate(request) {
  if (request?.operation === 'readSlide') return {text:await clipboard.readText(),files:[]};
  if (request?.operation === 'writeElements') {
    if(typeof request.text!=='string' || !request.text.startsWith('openclass-elements:v1\n')) throw Error('对象剪贴板格式无效');
    await clipboard.writeText(request.text);
    return {text:'',files:[]};
  }
  if (request?.operation === 'writeSlide') {
    if (typeof request.text !== 'string' || !request.text.startsWith('openclass-slide:v1\n')) throw Error('页面剪贴板格式无效');
    await clipboard.writeText(request.text);
    return {text:'',files:[]};
  }
  if (request?.operation === 'mark') {
    if (typeof request.text !== 'string' || !/^openclass-objects:[\w-]+$/.test(request.text))
      throw Error('复制标记无效');
    await clipboard.writeText(request.text);
    return { text: request.text, files: [] };
  }
  if (request?.operation !== 'read') throw Error('剪贴板操作无效');
  let paths = [],
    items;
  if (typeof clipboard.read === 'function') {
    items = await clipboard.read();
    const raw = new Map();
    for (const item of items)
      for (const type of item.types) {
        const match = /^electron application\/osclipboard;\s*format="?(CF_HDROP|FileNameW)"?$/.exec(
          type,
        );
        if (match) raw.set(match[1], Buffer.from(await (await item.getType(type)).arrayBuffer()));
      }
    paths = filePaths([...raw.keys()], (name) => raw.get(name));
  } else {
    paths = filePaths(clipboard.availableFormats(), (name) => clipboard.readBuffer(name));
  }
  const files = [];
  let total = 0;
  if (paths.length > 32) throw Error('一次最多粘贴32个媒体文件');
  for (const file of paths) {
    const type = types[path.extname(file).slice(1).toLowerCase()];
    if (!type) throw Error('剪贴板包含不支持的文件，请复制图片、MP3/WAV/OGG或MP4/WebM文件');
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw Error('不支持粘贴文件夹');
    total += stat.size;
    if (total > 1024 * 1024 * 1024) throw Error('粘贴文件总量超过1024MB');
    files.push({ name: path.basename(file), type, bytes: await fs.readFile(file) });
  }
  if (!files.length) {
    if (items) {
      for (const item of items) {
        const type = item.types.find((type) => Object.values(types).includes(type));
        if (!type) continue;
        const blob = await item.getType(type);
        const ext = Object.keys(types).find((key) => types[key] === type);
        files.push({
          name: '剪贴板素材' + (files.length + 1) + '.' + ext,
          type,
          bytes: Buffer.from(await blob.arrayBuffer()),
        });
      }
    } else {
      const image = clipboard.readImage();
      if (!image.isEmpty())
        files.push({ name: '剪贴板图片.png', type: 'image/png', bytes: image.toPNG() });
    }
  }
  return { text: await clipboard.readText(), files };
}
module.exports = { operate, filePaths };
