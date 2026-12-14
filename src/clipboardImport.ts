import { readLocalAsset } from './media';
export const clipboardMediaTypes: Record<string, string> = {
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
export async function clipboardAssets(files: File[]) {
  if (files.length > 32) throw Error('一次最多插入32个媒体文件');
  if (files.reduce((sum,f)=>sum+f.size,0)>1024*1024*1024) throw Error('一次插入的媒体文件总量不能超过1024 MB');
  const result = [];
  for (const [i, file] of files.entries()) {
    const type =
      Object.values(clipboardMediaTypes).includes(file.type) || file.type === 'audio/webm'
        ? file.type
        : clipboardMediaTypes[file.name.split('.').at(-1)!.toLowerCase()];
    if (!Object.values(clipboardMediaTypes).includes(type) && type !== 'audio/webm')
      throw Error('不支持此文件类型：' + file.name + '。请使用 PNG、JPEG、WebP、GIF、MP3、WAV、OGG、MP4 或 WebM');
    const extension =
      Object.entries(clipboardMediaTypes).find(([, mime]) => mime === type)?.[0] || 'webm';
    const name =
      file.name && file.name.includes('.') ? file.name : `剪贴板素材${i + 1}.${extension}`;
    try {
      result.push(await readLocalAsset(new File([file], name, { type })));
    } catch (e) {
      throw Error(name + '：' + String(e));
    }
  }
  return result;
}
