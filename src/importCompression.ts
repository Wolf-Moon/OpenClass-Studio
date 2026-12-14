import { dataURL, LIMITS } from './projectValidation';
export const importCompressionThresholds = { image: 8 * 1024 * 1024, media: 20 * 1024 * 1024 };
const thresholdKey = 'openclass-import-compression-thresholds';
export function readImportCompressionThresholds() {
  try {
    const saved = JSON.parse(localStorage.getItem(thresholdKey) || '{}');
    const valid = (n: unknown) =>
      typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1024;
    return {
      image: valid(saved.image) ? saved.image * 1048576 : importCompressionThresholds.image,
      media: valid(saved.media) ? saved.media * 1048576 : importCompressionThresholds.media,
    };
  } catch {
    return { ...importCompressionThresholds };
  }
}
export function showImportCompressionSettings() {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', '导入压缩设置');
  dialog.style.cssText =
    'width:min(460px,90vw);border:1px solid #ccd5e3;border-radius:12px;padding:20px;color:#17233d';
  dialog.innerHTML = `<form><header style="display:flex;align-items:center;justify-content:space-between"><h2>导入压缩设置</h2><button type="button" data-close aria-label="关闭导入压缩设置" style="min-width:40px;min-height:40px">×</button></header>
    <p>素材超过以下大小时询问是否压缩。0 表示每次导入都询问。</p>
    <label>图片询问阈值（MB）<input name="image" type="number" min="0" max="1024" step="any" required></label>
    <label>音视频询问阈值（MB）<input name="media" type="number" min="0" max="1024" step="any" required></label>
    <p>此设置保存在本机，不改变工程内容或素材大小上限。超过图片上限时仍需压缩。</p>
    <p role="status"></p><footer style="display:flex;gap:8px"><button type="button" data-reset>恢复默认</button><button type="submit">保存设置</button></footer></form>`;
  const inputs = ['image', 'media'].map((name) =>
    dialog.querySelector<HTMLInputElement>(`[name=${name}]`)!,
  );
  const values = readImportCompressionThresholds();
  inputs[0].value = String(values.image / 1048576);
  inputs[1].value = String(values.media / 1048576);
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = close;
  dialog.oncancel = (e) => {
      if (e.target !== e.currentTarget) return;
    e.preventDefault();
    close();
  };
  dialog.querySelector<HTMLButtonElement>('[data-reset]')!.onclick = () => {
    inputs[0].value = '8';
    inputs[1].value = '20';
  };
  dialog.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault();
    if (!inputs.every((input) => input.checkValidity())) return;
    try {
      localStorage.setItem(
        thresholdKey,
        JSON.stringify({ image: Number(inputs[0].value), media: Number(inputs[1].value) }),
      );
      close();
    } catch {
      dialog.querySelector('[role=status]')!.textContent = '设置保存失败，请检查本机存储是否可用。';
    }
  };
  document.body.append(dialog);
  dialog.showModal();
}
/** Explicit approval before compression; disk source is never modified. */
export async function prepareImportedFile(file: File): Promise<File> {
  const image = ['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  const media = /\.(mp3|wav|ogg|mp4|webm)$/i.test(file.name);
  if (!image && !media) return file;
  if (file.size > LIMITS.total) throw Error('文件超过当前资源上限1024 MB');
  const thresholds = readImportCompressionThresholds();
  if (
    file.size <= (image ? thresholds.image : thresholds.media) &&
    !(image && file.size > LIMITS.image)
  )
    return file;
  return new Promise<File>((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', '大素材导入');
    dialog.style.cssText =
      'width:min(520px,90vw);max-height:80vh;border:1px solid #ccd5e3;border-radius:12px;padding:20px;color:#17233d';
    dialog.innerHTML =
      '<h2>导入前压缩素材</h2><p data-info></p><label>压缩等级 <select><option value="light">轻度（较清晰）</option><option value="balanced" selected>均衡</option><option value="small">较小体积</option></select></label><p role="status"></p><footer style="display:flex;gap:8px;flex-wrap:wrap"><button data-compress>压缩后插入</button><button data-original>使用原文件</button><button data-cancel>取消导入</button></footer>';
    dialog.querySelector('[data-info]')!.textContent =
      `${file.name}（${(file.size / 1048576).toFixed(1)} MB）。原文件不会被改写。`;
    const level = dialog.querySelector('select')!;
    const notice = dialog.querySelector('[role=status]')!;
    const compress = dialog.querySelector<HTMLButtonElement>('[data-compress]')!;
    const original = dialog.querySelector<HTMLButtonElement>('[data-original]')!;
    const cancel = dialog.querySelector<HTMLButtonElement>('[data-cancel]')!;
    const abort = new AbortController();
    let settled = false;
    const finish = (result?: File) => {
      if (settled) return;
      settled = true;
      abort.abort();
      dialog.close();
      dialog.remove();
      result ? resolve(result) : reject(Error('已取消素材导入'));
    };
    const overImageLimit = image && file.size > LIMITS.image;
    original.disabled = overImageLimit;
    if (overImageLimit) notice.textContent = `图片超过 ${LIMITS.image / 1048576} MB，需要压缩到限制内才能插入。`;
    original.onclick = () => finish(file);
    cancel.onclick = () => finish();
    dialog.oncancel = (e) => {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      finish();
    };
    compress.onclick = async () => {
      compress.disabled = true;
      original.disabled = true;
      level.disabled = true;
      notice.textContent = '正在读取素材…';
      try {
        const mime = image
          ? file.type
          : (
              {
                mp3: 'audio/mpeg',
                wav: 'audio/wav',
                ogg: 'audio/ogg',
                mp4: 'video/mp4',
                webm: file.type.startsWith('audio/') ? 'audio/webm' : 'video/webm',
              } as Record<string, string>
            )[file.name.split('.').at(-1)!.toLowerCase()];
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (image) {
          const binary = new TextDecoder('latin1').decode(bytes);
          if (binary.includes('acTL') || binary.includes('ANIM'))
            throw Error('动态图像不进行静态压缩，请使用原文件或取消');
        }
        const { transcode } = await import('./exportCompression');
        const src = await transcode(
          dataURL(bytes, mime),
          level.value as 'light' | 'balanced' | 'small',
          abort.signal,
          (n) => {
            if (!settled) notice.textContent = `正在压缩 ${Math.round(n * 100)}%`;
          },
        );
        if (settled) return;
        const blob = await (await fetch(src)).blob();
        if (image && blob.size > LIMITS.image)
          throw Error(`压缩后仍超过 ${LIMITS.image / 1048576} MB，请选择更小体积等级`);
        finish(
          blob.size < file.size
            ? new File([blob], file.name, { type: blob.type, lastModified: file.lastModified })
            : file,
        );
      } catch (error) {
        if (settled) return;
        notice.textContent = String(error);
        compress.disabled = false;
        level.disabled = false;
        original.disabled = overImageLimit;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
  });
}
