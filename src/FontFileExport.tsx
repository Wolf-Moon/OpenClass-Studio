import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from './model';
import { projectFontFamilies } from './fontUsage';
import { embeddableFont } from './fontEmbedding';
import { fontDisplayName, matchingFontFaces, useLocalFonts, loadLocalFonts } from './LocalFonts';
import { parseDataURL } from './projectValidation';
import { splitFontFamilies } from './FontPicker';

type FontFile = {
  id: string;
  family: string;
  style: string;
  source: string;
  read?: () => Promise<ReturnType<typeof embeddableFont>>;
};
function collectFiles(project: Project): FontFile[] {
  const files: FontFile[] = [];
  const families = new Set(projectFontFamilies(project).flatMap(splitFontFamilies));
  for (const family of families) {
    if (
      ['serif', 'sans-serif', 'system-ui', 'monospace', 'cursive', 'fantasy'].includes(
        family.toLowerCase(),
      )
    )
      continue;
    const embedded = (project.fonts ?? []).filter(
      (f) => f.family.toLowerCase() === family.toLowerCase(),
    );
    if (embedded.length) {
      for (const f of embedded) {
        files.push({
          id: JSON.stringify([family, f.assetId, f.weight, f.style]),
          family,
          style:
            [f.weight === 700 ? '粗体' : '', f.style === 'italic' ? '斜体' : '']
              .filter(Boolean)
              .join(' ') || '常规',
          source: '课件内置',
          read: async () =>
            embeddableFont(parseDataURL(project.assets[f.assetId]).bytes, { family }),
        });
      }
    } else {
      const faces = matchingFontFaces(family);
      if (!faces.length) files.push({ id: family, family, style: '', source: '缺少字体文件' });
      for (const face of faces) {
        files.push({
          id: JSON.stringify([family, face.postscriptName]),
          family,
          style: face.style,
          source: '本机',
          read: async () =>
            embeddableFont(new Uint8Array(await (await face.blob()).arrayBuffer()), face),
        });
      }
    }
  }
  return files;
}
function safeName(name: string) {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 120) || '字体'
  );
}
export function FontFileExport({ project, onClose }: { project: Project; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const fonts = useLocalFonts();
  const [chosen, setChosen] = useState(new Set<string>()),
    [filter, setFilter] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const inventory = useMemo(() => {
    try {
      return { rows: collectFiles(project), error: '' };
    } catch (error) {
      return { rows: [], error: String(error) };
    }
  }, [project, fonts]);
  const rows = inventory.rows.filter((f) =>
    [f.family, fontDisplayName(f.family), f.style]
      .join(' ')
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  const selected = inventory.rows.filter((f) => f.read && chosen.has(f.id));
  async function save() {
    if (!selected.length || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const files = new Map<string, Blob>(),
        used = new Set<string>();
      for (const f of selected) {
        try {
          const { bytes, mime } = await f.read!();
          const base = safeName(fontDisplayName(f.family) + '-' + f.style),
            ext = mime.split('/')[1];
          let name = base + '.' + ext,
            number = 2;
          while (used.has(name.toLowerCase())) {
            name = base + '-' + number + '.' + ext;
            number += 1;
          }
          used.add(name.toLowerCase());
          files.set(name, new Blob([new Uint8Array(bytes)], { type: mime }));
        } catch (e) {
          throw Error(fontDisplayName(f.family) + ' ' + f.style + '：' + String(e));
        }
      }
      let [name, blob] = files.entries().next().value!;
      if (files.size > 1) {
        const { default: JSZip } = await import('jszip'),
          zip = new JSZip();
        for (const [key, file] of files) zip.file(key, await file.arrayBuffer());
        blob = await zip.generateAsync({ type: 'blob' });
        name = '课件所选字体.zip';
      }
      const url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage('已发起下载：' + name);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="导出课件字体文件"
      style={{ width: 'min(540px,90vw)' }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2>导出课件字体文件</h2>
      <p>勾选需要的字体和字形。单项直接下载，多项打包为 ZIP。</p>
      <input
        aria-label="筛选课件字体"
        placeholder="搜索中文名、字体名或字形"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        style={{ width: '100%' }}
      />
      <div style={{ maxHeight: '48vh', overflow: 'auto', margin: '12px 0' }}>
        {rows.map((f) => (
          <label
            key={f.id}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0' }}
          >
            <input
              type="checkbox"
              disabled={!f.read || busy}
              checked={chosen.has(f.id)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(f.id);
                else next.delete(f.id);
                setChosen(next);
              }}
            />
            <span>
              {fontDisplayName(f.family)} {f.style}
            </span>
            <small style={{ marginLeft: 'auto' }}>{f.source}</small>
          </label>
        ))}
        {!rows.length && (
          <p>{inventory.error || (filter ? '没有匹配的字体' : '课件中未识别到可导出的字体。')}</p>
        )}
      </div>
      <button disabled={busy} onClick={() => void loadLocalFonts()}>
        刷新本机字体
      </button>
      <button disabled={!selected.length || busy} onClick={() => void save()}>
        {busy ? '正在准备…' : '导出所选字体（' + selected.length + '）'}
      </button>
      <button disabled={busy} onClick={onClose}>
        关闭
      </button>
      <p role="status">{message}</p>
    </dialog>,
    document.body,
  );
}
