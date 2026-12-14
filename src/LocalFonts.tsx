import {FontPicker,splitFontFamilies,joinFontFamilies} from './FontPicker';
import { chineseFontFamily, fallbackFontDisplayName } from './fontDisplayNames';
import { embeddableFont } from './fontEmbedding';
import { projectFontFamilies } from './fontUsage';
import { projectCharacters, subsetProjectFonts } from './fontSubset';
import { useEffect, useSyncExternalStore } from 'react';
import type { Project } from './model';
import { dataURL, LIMITS, validateDataURL } from './projectValidation';
import { validFontFamily } from './fontNames';
type Face = {
  family: string;
  style: string;
  fullName: string;
  postscriptName: string;
  blob: () => Promise<Blob>;
};
let faces: Face[] = [];
const displayNames = new Map<string, string>();
let fontGeneration = 0;
let names: string[] = [];
let pending: Promise<void> | undefined;
let error = '';
const listeners = new Set<() => void>();
export async function loadLocalFonts() {
  if (pending) return pending;
  pending = (async () => {
    await Promise.resolve();
    try {
      const query = (window as any).queryLocalFonts;
      if (!query) throw Error('此环境不支持读取本机字体，可在素材管理中导入字体文件');
      faces = await query.call(window);
      names = [...new Set(faces.map((f) => f.family).filter(validFontFamily))].sort((a, b) =>
        a.localeCompare(b),
      );
      error = '';
      const generation = ++fontGeneration;
      // Process one face per family in the background; never block the editor on all font files.
      void (async () => {
        for (const family of names) {
          if (generation !== fontGeneration) return;
          const face =
            faces.find((f) => f.family === family && /regular|normal|常规/i.test(f.style)) ??
            faces.find((f) => f.family === family);
          if (!face) continue;
          try {
            const label = chineseFontFamily(await (await face.blob()).arrayBuffer(), face);
            if (label) {
              displayNames.set(family, label);
              names = [...names];
              listeners.forEach((f) => f());
            }
          } catch {
            /* Font access may be unavailable; preserve its original label. */
          }
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      })();
    } catch (e) {
      error = String(e);
    } finally {
      pending = undefined;
      names = [...names];
      listeners.forEach((f) => f());
    }
  })();
  return pending;
}
export const fontDisplayName = (family: string) => displayNames.get(family) ?? fallbackFontDisplayName(family);
export function matchingFontFaces(family: string) {
  const key = family.trim().toLowerCase();
  return faces.filter(face => face.family.toLowerCase() === key || fontDisplayName(face.family).toLowerCase() === key);
}
export function useLocalFonts() {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => names,
  );
  useEffect(() => {
    if (!names.length && !error) void loadLocalFonts();
  }, []);
  return value;
}
export function FontSelect({value,onChange,label='字体',extra=[],disabled=false,only=false}:{value:string;onChange:(v:string)=>void;label?:string;extra?:string[];disabled?:boolean;only?:boolean}) {
 const local=useLocalFonts();
 return <FontPicker value={[value]} options={only?extra:[...extra,...local,'Arial','Microsoft YaHei','SimSun','SimHei','Times New Roman','sans-serif']} label={label} onChange={v=>onChange(v[0])} displayName={fontDisplayName} disabled={disabled}/>;
}
export function FontFamilySelect({value,onChange,label='文字字体'}:{value:string;onChange:(v:string)=>void;label?:string}) {
 const local=useLocalFonts();
 return <FontPicker value={splitFontFamilies(value)} options={[...local,'Microsoft YaHei','SimSun','Arial','sans-serif','serif','monospace','system-ui']} label={label} onChange={v=>onChange(joinFontFamilies(v))} displayName={fontDisplayName} multiple/>;
}
export function LocalFontsStatus() {
  const names = useLocalFonts();
  return (
    <div>
      <button onClick={() => void loadLocalFonts()}>刷新本机字体</button>
      <small role="status">{error || `已读取 ${names.length} 种本机字体`}</small>
    </div>
  );
}
export async function prepareFontExport(input: Project, embed: boolean, onlyUsed=false): Promise<Project> {
  if (!embed) return { ...input, assets: { ...input.assets }, fonts: [] };
  const subset = onlyUsed ? window.openclass?.subsetFont : undefined;
  if (onlyUsed && !subset)
    throw Error('仅嵌入使用文字需要新版 Electron 应用，请取消该选项或使用桌面版导出');
  const text = subset ? projectCharacters(input) : '';
  const prepared = subset ? await subsetProjectFonts(input, subset, text) : input;
  const p = { ...prepared, assets: { ...prepared.assets }, fonts: [...(prepared.fonts ?? [])] };
  // Local font files are transient inputs. Only the final, embeddable face belongs in assets.
  async function addFace(face: Face) {
    const bytes = new Uint8Array(await (await face.blob()).arrayBuffer());
    const normalized = embeddableFont(bytes, face);
    if (normalized.bytes.length > LIMITS.font)
      throw Error(`单个字体上限 ${LIMITS.font / 1048576} MB`);
    const source = dataURL(normalized.bytes, normalized.mime);
    const src = subset ? await subset({ src: source, text }) : source;
    validateDataURL(src);
    const id = Object.keys(p.assets).find((k) => p.assets[k] === src) ?? 'font-' + crypto.randomUUID();
    p.assets[id] = src;
    return id;
  }
  if (!faces.length) await loadLocalFonts();
  const missing: string[] = [];
  for (const family of projectFontFamilies(input)) {
    if (
      ['sans-serif', 'serif', 'monospace', 'system-ui'].includes(family) ||
      p.fonts.some((f) => f.family === family)
    )
      continue;
    const candidates = faces.filter((f) => f.family === family);
    const face =
      candidates.find((f) => /^(regular|normal|book|常规)$/i.test(f.style)) ?? candidates[0];
    if (!face) {
      missing.push(family);
      continue;
    }
    try {
      p.fonts.push({ family, assetId: await addFace(face) });
      // Include actual bold/italic faces where installed; otherwise browser synthesis remains available.
      for (const [weight, style] of [
        [700, 'normal'],
        [400, 'italic'],
        [700, 'italic'],
      ] as const) {
        const variant = candidates.find(
          (f) =>
            /bold/i.test(f.style) === (weight === 700) &&
            /italic|oblique/i.test(f.style) === (style === 'italic'),
        );
        if (!variant || variant === face) continue;
        p.fonts.push({ family, assetId: await addFace(variant), weight, style });
      }
    } catch (e) {
      missing.push(family + '（' + String(e) + '）');
    }
  }
  if (missing.length)
    throw Error(
      '以下字体无法嵌入：' + missing.join('、') + '。请导入字体文件或取消“嵌入字体”后导出。',
    );
  return p;
}
