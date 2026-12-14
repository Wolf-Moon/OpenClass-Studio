import { dataURL, parseDataURL, LIMITS } from './projectValidation';
import { prepareImportedFile } from './importCompression';
export async function readLocalImage(file: File) {
  file = await prepareImportedFile(file);
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type))
    throw Error('仅支持 PNG、JPEG、WebP、GIF');
  if (file.size > LIMITS.image) throw Error(`单张图片上限 ${LIMITS.image / 1048576} MB`);
  const src = dataURL(new Uint8Array(await file.arrayBuffer()), file.type);
  parseDataURL(src, true);
  const img = new Image();
  img.src = src;
  await img.decode();
  return { src, width: img.naturalWidth, height: img.naturalHeight };
}
export function chooseLocalFile(accept: string, selected: (file: File) => void) {
  chooseLocalFiles(accept, files => selected(files[0]), false);
}
export function chooseLocalFiles(accept: string, selected: (files: File[]) => void, multiple=true) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => {
    if (input.files?.length) selected(Array.from(input.files));
  };
  input.click();
}
