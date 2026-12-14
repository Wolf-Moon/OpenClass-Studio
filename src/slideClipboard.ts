import { cloneElements } from './store';
import { pasteSequences, sequenceClipboard } from './sequenceClipboard';
import { pruneSequences, reference } from './sequences';
import { boundAnimationIds } from './animationOperations';
import { insertAnimationOrders } from './animationOrder';
import { syncConnectors } from './connectors';
import type { CanvasElement, Project, Slide } from './model';
import { definitions } from './components/resolve';
import { definitionKey, type ComponentDefinition } from './components/model';
import { instanceData, validateDefinition } from './components/validation';
import { editorFields, type EditorField } from './components/editorSchema';
import { assertProject } from './projectValidation';
import { instanceSlide } from './templates';

export const slidePrefix = 'openclass-slide:v1\n';
export const elementsPrefix = 'openclass-elements:v1\n';
type Translate = (id: string) => string;

function walk(value: unknown, visit: (record: Record<string, unknown>) => void) {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const child of value) walk(child, visit);
    return;
  }
  const record = value as Record<string, unknown>;
  visit(record);
  for (const child of Object.values(record)) walk(child, visit);
}

function mapFields(
  fields: EditorField[],
  values: Record<string, unknown>,
  asset: Translate,
  object: Translate,
  page: Translate,
) {
  for (const field of fields) {
    const value = values[field.key];
    if (typeof value === 'string') {
      const translate =
        field.kind === 'asset'
          ? asset
          : field.kind === 'videoObject'
            ? object
            : field.kind === 'slide'
              ? page
              : undefined;
      if (translate) values[field.key] = translate(value);
    } else if (field.fields) {
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item && typeof item === 'object')
          mapFields(field.fields, item as Record<string, unknown>, asset, object, page);
      }
    }
  }
}

const identity: Translate = (id) => id;
function mapParameters(
  d: ComponentDefinition,
  values: Record<string, unknown>,
  asset: Translate,
  object = identity,
  page = identity,
) {
  for (const p of d.parameters) {
    const value = values[p.key];
    if (typeof value === 'string' && p.type === 'slideTarget') values[p.key] = page(value);
    if (typeof value === 'string' && ['image', 'media', 'scratchProject'].includes(p.type))
      values[p.key] = asset(value);
  }
  mapFields(editorFields(d.editor), values, asset, object, page);
}
function mapInstance(
  e: CanvasElement,
  defs: Record<string, ComponentDefinition>,
  asset: Translate,
  object = identity,
  page = identity,
) {
  if (e.type !== 'component') return;
  const i = instanceData(e),
    d = defs[i.definitionId];
  if (!d) throw Error('缺少组件定义 ' + i.definitionId);
  if (i.overrides) mapParameters(d, i.overrides, asset, object, page);
}
function mapDefinition(d: ComponentDefinition, asset: Translate, page = identity) {
  const values = Object.fromEntries(d.parameters.map((p) => [p.key, p.default]));
  mapParameters(d, values, asset, identity, page);
  for (const p of d.parameters) p.default = values[p.key] as typeof p.default;
  for (const e of d.elements) mapInstance(e, d.definitions ?? {}, asset, identity, page);
  for (const child of Object.values(d.definitions ?? {})) mapDefinition(child, asset, page);
}
function mapAssetKeys(record: Record<string, unknown>, asset: Translate) {
  for (const [key, v] of Object.entries(record)) {
    if (/assetId$/i.test(key) && typeof v === 'string') record[key] = asset(v);
    if (key === 'assetReferences' && Array.isArray(v))
      record[key] = v.map((id) => (typeof id === 'string' ? asset(id) : id));
  }
  if (
    typeof record.path === 'string' &&
    /assetId$/i.test(record.path) &&
    typeof record.value === 'string'
  )
    record.value = asset(record.value);
}
export function copySlide(project: Project, source: Slide | Slide[]) {
  return encode(project, Array.isArray(source) ? source : [source], slidePrefix);
}

export function copyElements(project: Project, source: Slide, selected: CanvasElement[]) {
  if (!selected.length) throw Error('请先选中要复制的对象');
  const payload = sequenceClipboard(source, selected);
  const elements = payload.elements.map((e, zIndex) => ({ ...e, zIndex }));
  const seq = pruneSequences(source.sequences, elements);
  const variables = new Set<string>();
  walk(elements, (r) => {
    for (const v of Object.values(r))
      if (typeof v === 'string' && v.startsWith('page.')) variables.add(v.slice(5));
  });
  const fragment: Slide = {
    id: source.id,
    name: source.name,
    background: '#ffffff',
    elements,
    variables: source.variables?.filter((v) => variables.has(v.name)),
    sequences: seq && { ...seq, sub: payload.sequences },
  };
  return encode(project, [fragment], elementsPrefix);
}

function encode(project: Project, source: Slide[], prefix: string) {
  const ids = new Set<string>(),
    families = new Set<string>(),
    globals = new Set<string>();
  const remember: Translate = (id) => {
    ids.add(id);
    return id;
  };
  const defs: Record<string, ComponentDefinition> = Object.create(null);
  const slides = structuredClone(source);
  const elements = slides.flatMap((slide) => slide.elements);
  for (const e of elements) {
    if (e.type === 'component') {
      const key = instanceData(e).definitionId;
      if (!defs[key]) {
        defs[key] = structuredClone(definitions(project)[key]);
        if (!defs[key]) throw Error('缺少组件定义 ' + key);
        mapDefinition(defs[key], remember);
      }
      mapInstance(e, defs, remember);
    }
  }
  walk([slides, defs], (record) => {
    mapAssetKeys(record, remember);
    if (typeof record.fontFamily === 'string') families.add(record.fontFamily);
    for (const v of Object.values(record))
      if (typeof v === 'string' && v.startsWith('global.')) globals.add(v.slice(7));
  });
  // Older documents can store an element source without its resource identifier.
  const mediaSources = new Set(elements.map((e) => e.props.src).filter(Boolean));
  for (const [id, src] of Object.entries(project.assets)) if (mediaSources.has(src)) ids.add(id);
  const fonts = project.fonts?.filter((f) => families.has(f.family));
  for (const f of fonts ?? []) ids.add(f.assetId);
  const assets = Object.fromEntries(
    [...ids]
      .filter((id) => Object.hasOwn(project.assets, id))
      .map((id) => [id, project.assets[id]]),
  );
  // Keep each large media payload once. Restore the element source before validation on paste.
  for (const e of elements)
    if (
      ['image', 'video', 'audio'].includes(e.type) &&
      e.props.assetId &&
      e.props.src === assets[e.props.assetId]
    )
      delete e.props.src;
  return (
    prefix +
    JSON.stringify({
      ...(prefix === elementsPrefix ? { clipboardId: crypto.randomUUID() } : {}),
      schemaVersion: project.schemaVersion,
      projectId: project.projectId,
      canvas: project.canvas,
      slides,
      assets,
      assetNames: Object.fromEntries(
        Object.entries(project.assetNames ?? {}).filter(([id]) => ids.has(id)),
      ),
      componentDefinitions: defs,
      fonts,
      variables: project.variables?.filter((v) => globals.has(v.name)),
    })
  );
}

function decode(text: string, prefix: string): Project {
  if (!text.startsWith(prefix)) throw Error('剪贴板中没有 OpenClass 页面');
  const source: Project = JSON.parse(text.slice(prefix.length));
  if (
    !Array.isArray(source?.slides) ||
    !source.slides.length ||
    (prefix === elementsPrefix && source.slides.length !== 1)
  )
    throw Error('剪贴板页面格式无效');
  for (const original of source.slides)
    for (const e of original.elements)
      if (['image', 'audio', 'video'].includes(e.type) && !e.props.src && e.props.assetId)
        e.props.src = source.assets[e.props.assetId];
  assertProject(source);
  return source;
}

export function pasteSlide(text: string, target: Project, after: string) {
  const source = decode(text, slidePrefix);
  const taken = new Set(target.slides.flatMap((s) => [s.id, ...s.elements.map((e) => e.id)]));
  const copies = source.slides.map((original) =>
    taken.has(original.id) || original.elements.some((e) => taken.has(e.id))
      ? instanceSlide(original)
      : original,
  );
  const merged = mergeDependencies(source, target, copies);
  const index = target.slides.findIndex((s) => s.id === after);
  if (index < 0) throw Error('目标页面已切换');
  const slides = target.slides.slice();
  slides.splice(index + 1, 0, ...copies);
  const project: Project = {
    ...target,
    schemaVersion: Math.max(source.schemaVersion, target.schemaVersion) as Project['schemaVersion'],
    slides,
    ...merged.resources,
  };
  assertProject(project);
  return {
    project,
    slideId: copies[0].id,
    slideIds: copies.map((s) => s.id),
    missingPages: merged.missingPages,
  };
}

function mergeDependencies(source: Project, target: Project, slides: Slide[]) {
  const pageIds = new Map(source.slides.map((s, i) => [s.id, slides[i].id]));
  const missingPages = new Set<string>();
  const page: Translate = (id) => {
    if (pageIds.has(id)) return pageIds.get(id)!;
    if (id && !target.slides.some((s) => s.id === id)) missingPages.add(id);
    return id;
  };
  const assets = { ...target.assets },
    assetNames = { ...target.assetNames },
    mapping = new Map<string, string>();
  for (const [id, src] of Object.entries(source.assets)) {
    const key =
      Object.hasOwn(assets, id) && assets[id] !== src
        ? (Object.keys(assets).find(
            (other) => assets[other] === src && !Object.hasOwn(source.assets, other),
          ) ?? crypto.randomUUID())
        : id;
    mapping.set(id, key);
    assets[key] = src;
    if (!assetNames[key] && source.assetNames?.[id]) assetNames[key] = source.assetNames[id];
  }
  const asset: Translate = (id) => mapping.get(id) ?? id;
  const fonts = [...(target.fonts ?? [])],
    familyMap = new Map<string, string>();
  for (const face of source.fonts ?? []) {
    let family = familyMap.get(face.family);
    if (!family) {
      family = face.family;
      const conflict = (source.fonts ?? []).some(
        (f) =>
          f.family === family &&
          fonts.some(
            (g) =>
              g.family === family &&
              (f.weight ?? 400) === (g.weight ?? 400) &&
              (f.style ?? 'normal') === (g.style ?? 'normal') &&
              g.assetId !== asset(f.assetId),
          ),
      );
      if (conflict) {
        let n = 2;
        while (fonts.some((g) => g.family === family))
          family = face.family.slice(0, 85) + '-' + n++;
      }
      familyMap.set(face.family, family);
    }
    if (
      !fonts.some(
        (g) =>
          g.family === family &&
          (g.weight ?? 400) === (face.weight ?? 400) &&
          (g.style ?? 'normal') === (face.style ?? 'normal'),
      )
    )
      fonts.push({ ...face, family, assetId: asset(face.assetId) });
  }
  const defs = { ...definitions(target) },
    incoming = definitions(source);
  const defKeys = new Map<string, string>();
  function register(d: ComponentDefinition): string {
    // The renderer resolves nested instances from the project registry too.
    if (d.definitions) {
      const children: Record<string, ComponentDefinition> = Object.create(null);
      for (const [old, child] of Object.entries(d.definitions)) {
        const key = register(child);
        children[key] = defs[key];
        for (const e of d.elements)
          if (e.type === 'component' && instanceData(e).definitionId === old)
            instanceData(e).definitionId = key;
      }
      d.definitions = children;
    }
    let key = definitionKey(d);
    if (defs[key] && JSON.stringify(defs[key]) !== JSON.stringify(d)) {
      const existing = Object.values(defs).find(
        (other) =>
          other.componentId.startsWith('user.clip-') &&
          JSON.stringify({ ...other, componentId: d.componentId }) === JSON.stringify(d),
      );
      if (existing) return definitionKey(existing);
      d.componentId = 'user.clip-' + crypto.randomUUID();
      key = definitionKey(d);
    }
    defs[key] = d;
    return key;
  }
  for (const [key, d] of Object.entries(incoming)) {
    if (key !== definitionKey(d)) throw Error('组件编号与定义不一致');
    validateDefinition(d);
    mapDefinition(d, asset, page);
    walk(d, (record) => {
      mapAssetKeys(record, asset);
      if (typeof record.targetSlideId === 'string')
        record.targetSlideId = page(record.targetSlideId);
      if (typeof record.fontFamily === 'string')
        record.fontFamily = familyMap.get(record.fontFamily) ?? record.fontFamily;
    });
    defKeys.set(key, register(d));
  }
  for (const [index, slide] of slides.entries()) {
    const objects = new Map(
      source.slides[index].elements.map((e, i) => [e.id, slide.elements[i].id]),
    );
    const object: Translate = (id) => objects.get(id) ?? id;
    for (const e of slide.elements) {
      mapInstance(e, incoming, asset, object, page);
      if (e.type === 'component') {
        const i = instanceData(e);
        i.definitionId = defKeys.get(i.definitionId) ?? i.definitionId;
      }
    }
    walk(slide, (record) => {
      mapAssetKeys(record, asset);
      if (typeof record.fontFamily === 'string')
        record.fontFamily = familyMap.get(record.fontFamily) ?? record.fontFamily;
      if (typeof record.sourceTableId === 'string')
        record.sourceTableId = object(record.sourceTableId);
      if (typeof record.targetSlideId === 'string' && record.targetSlideId !== slide.id)
        record.targetSlideId = page(record.targetSlideId);
      if (typeof record.pageId === 'string' && record.pageId !== slide.id)
        record.pageId = page(record.pageId);
      if (record.type === 'page' || record.type === 'pagePopup')
        for (const key of ['target', 'targetId'])
          if (typeof record[key] === 'string' && record[key] !== slide.id)
            record[key] = page(record[key]);
    });
  }
  const variables = [...(target.variables ?? [])];
  for (const v of source.variables ?? []) {
    const existing = variables.find((other) => other.name === v.name);
    if (existing && existing.type !== v.type)
      throw Error('两个课件中的全局变量「' + v.name + '」类型不同，请先重命名。');
    if (!existing) variables.push(v);
  }
  return {
    resources: {
      assets,
      assetNames,
      componentDefinitions: defs,
      fonts,
      ...(variables.length ? { variables } : {}),
    },
    missingPages: missingPages.size,
  };
}

export function pasteElements(text: string, target: Project, slideId: string, offset = 24) {
  const source = decode(text, elementsPrefix),
    fragment = source.slides[0];
  const dest = target.slides.find((s) => s.id === slideId);
  if (!dest || !fragment.elements.length) throw Error('剪贴板对象或目标页面无效');
  const local = source.projectId === target.projectId && fragment.id === dest.id;
  const from =
    !local && fragment.id === dest.id ? { ...fragment, id: crypto.randomUUID() } : fragment;
  // A legacy slide has implicit main-sequence entries; retain them on an explicit timeline.
  if (!from.sequences && dest.sequences) {
    const bound = boundAnimationIds(from);
    from.sequences = {
      version: 1,
      main: from.elements
        .flatMap((e) => e.animations ?? [])
        .filter((a) => !bound.has(a.id))
        .sort((a, b) => a.order - b.order)
        .map(reference),
      sub: [],
    };
  }
  const { items, sequences, variables } = pasteSequences(
    from,
    from.elements,
    dest,
    cloneElements,
    offset,
  );
  const merged = mergeDependencies(source, target, [{ ...fragment, id: dest.id, elements: items }]);
  const elements = syncConnectors(
    insertAnimationOrders(dest.elements, [
      ...dest.elements,
      ...items.map((e, i) => ({ ...e, zIndex: dest.elements.length + i })),
    ]),
  );
  const slide = { ...dest, elements, sequences, ...(variables.length ? { variables } : {}) };
  const project = {
    ...target,
    ...merged.resources,
    schemaVersion: Math.max(source.schemaVersion, target.schemaVersion) as Project['schemaVersion'],
    slides: target.slides.map((s) => (s === dest ? slide : s)),
  };
  assertProject(project);
  return { project, selection: items.map((e) => e.id), missingPages: merged.missingPages };
}
