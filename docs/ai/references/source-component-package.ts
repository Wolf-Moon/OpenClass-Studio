import { editorAssetIds } from './editorSchema.js';
import JSZip from 'jszip';
import { inspectArchive, readEntry } from '../projectIO.js';
import { assertJson, parseDataURL, dataURL, sha256, record, string } from '../projectValidation.js';
import { createProject } from '../model.js';
import { validateDefinition } from './validation.js';
import type { ComponentEntry, ComponentDefinition } from './model.js';
export { definitionAssetIds as referencedAssets } from './resourceReferences.js';
import { definitionAssetIds as referencedAssets } from './resourceReferences.js';
function imageOnlyResource(d: ComponentDefinition, id: string): boolean {
  if (editorAssetIds(d.editor,Object.fromEntries(d.parameters.map(p=>[p.key,p.default]))).has(id)) return false;
  if (isPanorama(d) || d.requiredCapabilities?.includes('teaching.v1')) return false;
  let decoration = d.parameters.some((p) => ['media','scratchProject'].includes(p.type) && p.default === id);
  const visit = (v: any) => {
    if (!v || typeof v !== 'object') return;
    if (v.media?.assetId === id) decoration = true;
    for (const child of Object.values(v)) visit(child);
  };
  visit(d.elements);
  visit(d.defaultAppearance);
  return !decoration;
}
export async function packComponent(entry: ComponentEntry): Promise<Uint8Array> {
  // Export trusted built-ins as independent user copies. Import must still reject
  // packages claiming the reserved namespace; never mutate the library definition.
  if (entry.source === 'built-in' && entry.definition.componentId.startsWith('org.openclass.builtin.')) {
    entry = structuredClone(entry);
    entry.definition.componentId = 'user.' + crypto.randomUUID();
    entry.definition.componentKind = 'composite';
  }
  const d = entry.definition,
    p = createProject();
  p.assets = entry.assets;
  validateDefinition(d, p);
  const zip = new JSZip(),
    assets = [];
  for (const id of referencedAssets(d)) {
    const { bytes, mimeType } = parseDataURL(entry.assets[id], imageOnlyResource(d, id)),
      hash = await sha256(bytes),
      path = 'assets/' + hash + '.bin';
    zip.file(path, bytes, { createFolders: false, compression: 'STORE' });
    assets.push({ id, path, mimeType, size: bytes.length, sha256: hash });
  }
  const manifest = {
    packageFormatVersion: '1.0.0',
    componentId: d.componentId,
    componentVersion: d.componentVersion,
    minAppVersion: d.requiredCapabilities?.some((c) =>
      [
        'network.activities.v1',
        'network.files.v1',
        'network.streams.v1',
        'network.rtc.v1',
      ].includes(c),
    )
      ? '0.8.0'
      : d.requiredCapabilities?.includes('panorama.guide.v1') ||
          d.requiredCapabilities?.includes('panorama.advanced.v1') ||
          d.requiredCapabilities?.includes('editor.media.v1')
        ? '0.7.1'
        : d.requiredCapabilities?.includes('teaching.v1') ||
            d.requiredCapabilities?.includes('timer.v1') ||
            d.requiredCapabilities?.includes('data.v1')
          ? '0.7.0'
          : isPanorama(d)
            ? '0.6.0'
            : '0.4.0',
    componentKind: d.componentKind,
    name: d.name,
    description: d.description,
    entry: 'definition.json',
    requiredCapabilities: d.requiredCapabilities ?? [],
    assets,
  };
  zip.file('manifest.json', JSON.stringify(manifest));
  zip.file('definition.json', JSON.stringify(d));
  zip.file('README.md', d.description);
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  await unpackComponent(bytes);
  return bytes;
}
export async function unpackComponent(bytes: Uint8Array): Promise<ComponentEntry> {
  const directory = inspectArchive(bytes, 'component'),
    zip = await JSZip.loadAsync(bytes, { createFolders: false });
  if (Object.keys(zip.files).length !== directory.size) throw Error('组件包条目映射不一致');
  const read = async (name: string) => {
    const entry = directory.get(name);
    if (!entry) throw Error('缺少 ' + name);
    return readEntry(zip, name, entry);
  };
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const m = record(JSON.parse(decoder.decode(await read('manifest.json'))), '组件清单');
  assertJson(m);
  if (
    m.packageFormatVersion !== '1.0.0' ||
    !['0.4.0', '0.6.0', '0.7.0', '0.7.1', '0.8.0'].includes(String(m.minAppVersion)) ||
    m.entry !== 'definition.json'
  )
    throw Error('不支持组件包版本或最低应用版本');
  const d = JSON.parse(decoder.decode(await read('definition.json'))) as ComponentDefinition;
  validateDefinition(d);
  if (
    d.requiredCapabilities?.some((c) =>
      ['panorama.guide.v1', 'panorama.advanced.v1', 'editor.media.v1'].includes(c),
    ) &&
    !['0.7.1', '0.8.0'].includes(String(m.minAppVersion))
  )
    throw Error('进阶组件需要宿主0.7.1');
  if (
    d.requiredCapabilities?.includes('data.v1') &&
    !['0.7.0', '0.7.1', '0.8.0'].includes(String(m.minAppVersion))
  )
    throw Error('数据组件需要宿主0.7.0');
  if (
    d.requiredCapabilities?.includes('timer.v1') &&
    !['0.7.0', '0.7.1', '0.8.0'].includes(String(m.minAppVersion))
  )
    throw Error('倒计时组件需要宿主0.7.0');
  if (
    d.requiredCapabilities?.includes('teaching.v1') &&
    !['0.7.0', '0.7.1', '0.8.0'].includes(String(m.minAppVersion))
  )
    throw Error('教学组件包须声明最低宿主0.7.0');
  if (isPanorama(d) && !['0.6.0', '0.7.0', '0.7.1', '0.8.0'].includes(String(m.minAppVersion)))
    throw Error('全景包须声明最低宿主0.6.0');
  if (JSON.stringify(m.requiredCapabilities ?? []) !== JSON.stringify(d.requiredCapabilities ?? []))
    throw Error('包与定义能力声明不一致');
  if (d.componentId.startsWith('org.openclass.builtin.')) throw Error('不能覆盖内置组件命名空间');
  if (
    m.componentId !== d.componentId ||
    m.componentVersion !== d.componentVersion ||
    m.componentKind !== d.componentKind
  )
    throw Error('组件身份不一致');
  if (!Array.isArray(m.assets) || m.assets.length > 512) throw Error('组件资源清单无效');
  const assets: Record<string, string> = {},
    allowed = new Set(['manifest.json', 'definition.json', 'README.md', 'preview.png', 'assets/']);
  for (const raw of m.assets) {
    const a = record(raw, '组件资源');
    string(a.id, '资源 ID');
    string(a.path, '资源路径');
    string(a.mimeType, 'MIME');
    if (!a.path.startsWith('assets/')) throw Error('资源路径无效');
    if (Object.hasOwn(assets, a.id)) throw Error('资源ID重复');
    const b = await read(a.path);
    if (b.length !== a.size || (await sha256(b)) !== a.sha256)
      throw Error('组件资源摘要或长度不符');
    const src = dataURL(b, a.mimeType);
    parseDataURL(src, imageOnlyResource(d, a.id));
    if (
      !imageOnlyResource(d, a.id) &&
      !isPanorama(d) &&
      !d.requiredCapabilities?.includes('teaching.v1') &&
      !/^data:(image|video)\//.test(src) &&
      !(d.parameters.some(p=>p.type==='scratchProject'&&p.default===a.id) && /^data:application\/x\.scratch\.sb[23];base64,UEs/.test(src)) &&
      !(editorAssetIds(d.editor,Object.fromEntries(d.parameters.map(p=>[p.key,p.default]))).has(a.id) && /^data:audio\//.test(src))
    )
      throw Error('装饰素材仅支持图片或视频');
    assets[a.id] = src;
    allowed.add(a.path);
  }
  for (const name of directory.keys())
    if (!allowed.has(name)) throw Error('组件包包含未登记或可执行条目 ' + name);
  if (directory.has('README.md')) {
    const b = await read('README.md');
    if (b.length > 65536) throw Error('说明过大');
    decoder.decode(b);
  }
  if (directory.has('preview.png')) {
    const b = await read('preview.png');
    if (b.length > 1024 * 1024) throw Error('预览图过大');
    parseDataURL(dataURL(b, 'image/png'), true);
  }
  const p = createProject();
  p.assets = assets;
  validateDefinition(d, p);
  return { definition: d, assets, source: 'imported' };
}
import { isPanorama, tourAssets, type Tour } from '../panorama/model.js';


