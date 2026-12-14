import { panoramaAnimationBindings } from './panorama/animationBindings.js';
import { textInteractionsOf } from './interactions.js';
import { animationCore } from './animationCore.js';
import { migrateProject } from './migration.js';
import JSZip from 'jszip';
import type { AssetMetadata, Project, Slide } from './model.js';
import { KNOWN_ELEMENT_TYPES } from './model.js';
import {
  LIMITS,
  assertProject,
  locatedProjectError,
  assertJson,
  record,
  string,
  number,
  safeKey,
  safeAssetPath,
  parseDataURL,
  dataURL,
  sha256,
} from './projectValidation.js';
export { LIMITS, assertProject } from './projectValidation.js';
const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });
const FORMAT = 'OpenClass Studio';
interface Entry {
  size: number;
  crc: number;
}
interface EntryStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): EntryStream;
  on(event: 'error', callback: (error: unknown) => void): EntryStream;
  on(event: 'end', callback: () => void): EntryStream;
  pause(): EntryStream;
  resume(): EntryStream;
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// Check directory sizes/paths before any decompression. No archive entries are extracted to disk.
export function inspectArchive(
  bytes: Uint8Array,
  kind: 'project' | 'component' | 'pptx' = 'project',
): Map<string, Entry> {
  if (bytes.byteLength > LIMITS.archive || bytes.byteLength < 22)
    throw Error('工程文件过大或不是有效 ZIP');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    u16 = (o: number) => view.getUint16(o, true),
    u32 = (o: number) => view.getUint32(o, true);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (u32(i) === 0x06054b50 && i + 22 + u16(i + 20) === bytes.length) {
      end = i;
      break;
    }
  if (end < 0 || u32(0) !== 0x04034b50) throw Error('工程 ZIP 目录损坏');
  const count = u16(end + 10),
    offset = u32(end + 16),
    directorySize = u32(end + 12);
  if (
    u16(end + 4) ||
    u16(end + 6) ||
    u16(end + 8) !== count ||
    count === 65535 ||
    offset === 0xffffffff ||
    directorySize === 0xffffffff
  )
    throw Error('不支持分卷或 ZIP64 工程');
  if (count < 2 || count > LIMITS.entries || offset + directorySize !== end)
    throw Error('工程目录数量或尺寸无效');
  const entries = new Map<string, Entry>(),
    folded = new Set<string>();
  let cursor = offset,
    total = 0;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw Error('工程 ZIP 条目损坏');
    const flags = u16(cursor + 8),
      method = u16(cursor + 10),
      compressed = u32(cursor + 20),
      size = u32(cursor + 24),
      nameLength = u16(cursor + 28),
      extra = u16(cursor + 30),
      comment = u16(cursor + 32),
      local = u32(cursor + 42);
    if (kind === 'component' || kind === 'pptx') {
      const mode = (u32(cursor + 38) >>> 16) & 0xf000;
      if (mode && ![0x8000, 0x4000].includes(mode)) throw Error('组件包不允许软链接或特殊文件');
      if (size > 1024 * 1024 && size / Math.max(1, compressed) > 200)
        throw Error('组件包压缩比过高');
    }
    const next = cursor + 46 + nameLength + extra + comment;
    if (next > end || local + 30 > offset) throw Error('工程 ZIP 偏移无效');
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (
      name !== 'manifest.json' &&
      name !== (kind === 'project' ? 'slides.json' : 'definition.json') &&
      name !== 'assets/' &&
      !(kind === 'component' && ['preview.png', 'README.md'].includes(name))
    )
      if (kind === 'pptx') {
        if (
          !name ||
          name.includes('\\') ||
          name.startsWith('/') ||
          name.split('/').some((p) => p === '..' || p === '.') ||
          /[\x00-\x1f]/.test(name)
        )
          throw Error('PPTX包含不安全路径');
      } else safeAssetPath(name);
    if (entries.has(name) || folded.has(name.toLowerCase())) throw Error('工程 ZIP 包含重名条目');
    if (flags & 1 || ![0, 8].includes(method) || u16(cursor + 34) !== 0)
      throw Error('不支持加密或此压缩方式的工程');
    const limit = name.endsWith('/')
      ? 0
      : (kind === 'pptx' && !/\.(xml|rels)$/i.test(name)) || name.startsWith('assets/')
        ? LIMITS.total
        : LIMITS.json;
    if (size > limit || compressed > LIMITS.archive || size === 0xffffffff || local === 0xffffffff)
      throw Error('工程条目超过解压限额');
    if (u32(local) !== 0x04034b50 || u16(local + 8) !== method) throw Error('工程本地条目损坏');
    const localName = u16(local + 26),
      localExtra = u16(local + 28),
      start = local + 30 + localName + localExtra;
    if (
      start + compressed > offset ||
      decoder.decode(bytes.subarray(local + 30, local + 30 + localName)) !== name
    )
      throw Error('工程条目名称或长度不一致');
    total += size;
    if (total > LIMITS.total) throw Error('工程解压后总量超过 1024 MB');
    entries.set(name, { size, crc: u32(cursor + 16) });
    folded.add(name.toLowerCase());
    cursor = next;
  }
  if (
    cursor !== end ||
    (kind === 'pptx'
      ? !entries.has('[Content_Types].xml')
      : !entries.has('manifest.json') ||
        !entries.has(kind === 'project' ? 'slides.json' : 'definition.json'))
  )
    throw Error('工程缺少 manifest.json 或 slides.json');
  return entries;
}
export async function readEntry(zip: JSZip, name: string, entry: Entry) {
  const file = zip.file(name);
  if (!file) throw Error(`工程缺少资源 ${name}`);
  return new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0,
      failed = false;
    // JSZip documents internalStream, but its distributed declaration omits the method.
    const stream = (
      file as unknown as { internalStream: (type: 'uint8array') => EntryStream }
    ).internalStream('uint8array');
    stream.on('data', (chunk: Uint8Array) => {
      size += chunk.length;
      if (size > entry.size || size > LIMITS.total) {
        failed = true;
        stream.pause();
        reject(Error('工程实际解压量超过声明或限额'));
      } else chunks.push(chunk);
    });
    stream.on('error', (error) => {
      failed = true;
      reject(Error(`工程条目解压失败：${String(error)}`));
    });
    stream.on('end', () => {
      if (failed) return;
      if (size !== entry.size) {
        reject(Error('工程资源长度不符'));
        return;
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, at);
        at += chunk.length;
      }
      if (crc32(bytes) !== entry.crc) {
        reject(Error('工程 CRC 校验失败，文件可能已损坏'));
        return;
      }
      resolve(bytes);
    });
    stream.resume();
  });
}
export async function packProject(project: Project): Promise<Uint8Array> {
  assertProject(project);
  const zip = new JSZip(),
    assets: Record<string, AssetMetadata> = {},
    resources = new Map<string, string>(),
    usedPaths = new Set<string>();
  let total = 0;
  const add = async (id: string, url: string) => {
    safeKey(id);
    if (resources.has(id)) {
      if (resources.get(id) !== url) throw Error('资源 id 冲突');
      return;
    }
    const { mimeType, bytes } = parseDataURL(url),
      hash = await sha256(bytes),
      existing = project.assetMetadata?.[id];
    const extension =
      (
        {
          'image/png': 'png',
          'image/jpeg': 'jpg',
          'image/webp': 'webp',
          'image/gif': 'gif',
        } as Record<string, string>
      )[mimeType] ?? 'bin';
    const path = existing?.path ?? `assets/${hash}-${resources.size}.${extension}`;
    safeAssetPath(path);
    if (usedPaths.has(path.toLowerCase())) throw Error('资源文件路径冲突');
    usedPaths.add(path.toLowerCase());
    total += bytes.length;
    if (total > LIMITS.total) throw Error('工程资源总量超过 1024 MB');
    resources.set(id, url);
    assets[id] = { ...existing, path, mimeType, sha256: hash, byteLength: bytes.length };
    zip.file(path, bytes, {
      createFolders: false,
      date: new Date('1980-01-01T00:00:00Z'),
      compression: 'STORE',
    });
  };
  for (const [id, url] of Object.entries(project.assets)) await add(id, url);
  const slides = structuredClone(project.slides);
  for (const slide of slides)
    for (const element of slide.elements)
      if (['image', 'audio', 'video'].includes(element.type)) {
        const src = element.props.src!;
        let id = element.props.assetId;
        if (!id || resources.get(id) !== src)
          id = [...resources].find(([, url]) => url === src)?.[0];
        if (!id) {
          const hash = await sha256(parseDataURL(src, element.type === 'image').bytes);
          id = `asset-${hash}`;
          if (resources.has(id) && resources.get(id) !== src) throw Error('资源哈希冲突');
          await add(id, src);
        }
        element.props.assetId = id;
        delete element.props.src;
      }
  const {
    slides: ignoredSlides,
    assets: ignoredAssets,
    assetMetadata: ignoredMetadata,
    ...rest
  } = project;
  const manifest = { ...rest, format: FORMAT, assets },
    manifestBytes = encoder.encode(JSON.stringify(manifest)),
    slidesBytes = encoder.encode(JSON.stringify(slides));
  if (
    manifestBytes.length > LIMITS.json ||
    slidesBytes.length > LIMITS.json ||
    Object.keys(assets).length + 2 > LIMITS.entries ||
    total + manifestBytes.length + slidesBytes.length > LIMITS.total
  )
    throw Error('工程 JSON、资源数量或总量超过限额');
  zip.file('manifest.json', manifestBytes, { date: new Date('1980-01-01T00:00:00Z') });
  zip.file('slides.json', slidesBytes, { date: new Date('1980-01-01T00:00:00Z') });
  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  if (bytes.length > LIMITS.archive) throw Error('工程文件超过 1024 MB');
  return bytes;
}
export async function unpackProject(
  input: Uint8Array,
): Promise<{ project: Project; warnings: string[]; migratedFrom?: number }> {
  try {
    const entries = inspectArchive(input),
      zip = await JSZip.loadAsync(input, { checkCRC32: false, createFolders: false });
    if (Object.keys(zip.files).length !== entries.size) throw Error('ZIP 条目映射不一致');
    const read = async (name: string) => {
      const entry = entries.get(name);
      if (!entry) throw Error(`工程缺失资源 ${name}`);
      return readEntry(zip, name, entry);
    };
    const manifest = record(JSON.parse(decoder.decode(await read('manifest.json'))), 'manifest');
    assertJson(manifest);
    if (manifest.format !== FORMAT) throw Error('不是 OpenClass Studio 工程');
    if (Object.hasOwn(manifest, 'slides') || Object.hasOwn(manifest, 'assetMetadata'))
      throw Error('manifest 包含保留字段，拒绝静默覆盖');
    if (
      ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(
        manifest.schemaVersion as number,
      )
    )
      throw Error(`不支持工程版本 ${String(manifest.schemaVersion)}，当前支持 schemaVersion 1–16`);
    const rawAssets = record(manifest.assets, '资源索引'),
      assets: Record<string, string> = {},
      metadata: Record<string, AssetMetadata> = {},
      referencedPaths = new Set<string>();
    for (const [id, value] of Object.entries(rawAssets)) {
      safeKey(id);
      const info = record(value, '资源索引项');
      safeAssetPath(info.path);
      string(info.mimeType, '资源 MIME', 100);
      if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(info.mimeType)) throw Error('资源 MIME 无效');
      number(info.byteLength, '资源字节数', 0, LIMITS.total);
      if (
        !Number.isInteger(info.byteLength) ||
        typeof info.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(info.sha256)
      )
        throw Error('资源校验信息无效');
      if (referencedPaths.has(info.path)) throw Error('资源索引包含重用路径');
      referencedPaths.add(info.path);
      const bytes = await read(info.path);
      if (bytes.length !== info.byteLength || (await sha256(bytes)) !== info.sha256)
        throw Error(`资源 ${id} 的长度或 SHA-256 校验失败`);
      assets[id] = dataURL(bytes, info.mimeType);
      parseDataURL(assets[id]);
      metadata[id] = info as AssetMetadata;
    }
    if (
      [...entries.keys()].some(
        (path) => path.startsWith('assets/') && path !== 'assets/' && !referencedPaths.has(path),
      )
    )
      throw Error('工程包含未登记资源，拒绝静默丢弃');
    const rawSlides = JSON.parse(decoder.decode(await read('slides.json')));
    assertJson(rawSlides);
    if (!Array.isArray(rawSlides)) throw Error('slides.json 必须是页面数组');
    for (const [si,rawSlide] of rawSlides.entries()) {
      const slide = record(rawSlide, '页面');
      if (!Array.isArray(slide.elements)) throw Error('对象列表无效');
      for (const [ei,raw] of slide.elements.entries()) {
        const e = record(raw, '对象'),
          props = record(e.props, '对象 props');
        if (['image', 'audio', 'video'].includes(String(e.type))) {
          if (props.src !== undefined) throw locatedProjectError('工程媒体必须使用 assetId，不能引用外部路径',si,slide,ei,e,'props.src');
          if(typeof props.assetId!=='string'||props.assetId.length>128||!Object.hasOwn(assets,props.assetId))throw locatedProjectError('媒体缺失资源 '+String(props.assetId),si,slide,ei,e,'props.assetId');
          props.src = assets[props.assetId];
        }
      }
    }
    const { format: ignoredFormat, assets: ignoredAssets, ...rest } = manifest;
    const project = { ...rest, slides: rawSlides as Slide[], assets, assetMetadata: metadata };
    assertProject(project);
    const types = [
      ...new Set(
        project.slides.flatMap((slide) =>
          slide.elements.filter((e) => !KNOWN_ELEMENT_TYPES.includes(e.type)).map((e) => e.type),
        ),
      ),
    ];
    const animationWarnings: string[] = [];
    for (const slide of project.slides) {
      const bindings = slide.elements
        .flatMap((e) => [...textInteractionsOf(e), ...panoramaAnimationBindings(e)])
        .filter((b) => b.mode === 'animation');
      const bound = new Set(
        bindings.flatMap(
          (b) =>
            b.animationIds ?? [
              b.animationId!,
              ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
            ],
        ),
      );
      const animations = slide.elements.flatMap((e) => e.animations ?? []);
      const report = (message: string) => {
        if (animationWarnings.length < 20)
          animationWarnings.push('动画配置保留，播放时跳过或降级：' + message);
      };
      animationCore.schedule(
        animations.filter((a) => !bound.has(a?.id)),
        report,
      );
      for (const a of animations.filter((a) => bound.has(a?.id)))
        animationCore.schedule([a], report);
    }
    return {
      ...migrateProject(project),
      warnings: [
        ...animationWarnings,
        ...(types.length
          ? [
              `含未知对象类型 ${types.join('、')}：占位显示，保存保留原数据，含此类型的页面暂不能导出`,
            ]
          : []),
      ],
    };
  } catch (error) {
    if(error instanceof Error && 'path' in error)throw error;
    throw Error(`无法打开工程：${error instanceof Error ? error.message : String(error)}`);
  }
}
