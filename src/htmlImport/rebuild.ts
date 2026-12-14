import { createElement, createProject, type CanvasElement, type Slide } from '../model';
import { assertProject } from '../projectValidation';
import { exportProblems } from '../actions';
import { remapEventConfig } from '../mediaEnd';
import { analyze, type Analysis } from './source';
import { auditFeatures, type FeatureStep } from './featureAudit';
import type { ConversionCatalog, ConversionResult } from './native';
import { buildImportedProject } from './build';
import type { ComponentDefinition } from '../components/model';
import { definitionKey } from '../components/model';
import { conversionComponents, conversionDefinition, validateConversionDefinitions, isNetworkConversionComponent } from './components';
import { definitionAssetIds, declaredAssetIds, resourceParameterValues } from '../components/resourceReferences';
import { resolveComponent } from '../components/resolve';
import { assistantColor } from '../components/assistantColors';

export type RebuildObject = Pick<CanvasElement, 'id' | 'type' | 'x' | 'y' | 'width' | 'height'> & {
  props: Partial<CanvasElement['props']>;
  pointerEvents?: 'auto' | 'none';
  component?: { definitionId: string; overrides: Record<string, unknown> };
} & Partial<
    Pick<
      CanvasElement,
      | 'name'
      | 'rotation'
      | 'opacity'
      | 'visible'
      | 'zIndex'
      | 'eventBindings'
      | 'playbackDrag'
      | 'animations'
    >
  >;
export interface RebuildPlan {
  version: 2;
  contextId: string;
  componentDefinitions?: ComponentDefinition[];
  variables: NonNullable<import('../model').Project['variables']>;
  pages: {
    id: string;
    name: string;
    background: string;
    variables: NonNullable<Slide['variables']>;
    objects: RebuildObject[];
    htmlRegions?: {
      id: string;
      name: string;
      x: number;
      y: number;
      width: number;
      height: number;
      html: string;
    }[];
    features: {
      source: string;
      status: 'rebuilt' | 'approximate' | 'unsupported';
      objectIds: string[];
      note: string;
      steps?: FeatureStep[];
    }[];
  }[];
  includeOriginal: boolean;
  notes: string[];
}
const fail = (where: string, message: string): never => {
  throw Error(`原生重建 ${where}：${message}`);
};
function fields(value: any, allowed: string[], where: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(where, '需要对象');
  for (const key of Object.keys(value))
    if (!allowed.includes(key)) fail(where, `不支持字段 ${key}`);
}
function list(value: any, max: number, where: string): asserts value is any[] {
  if (!Array.isArray(value)) fail(where, `需要数组，实际收到${value===null?'null':typeof value}；单项也请放入[]`);
  if (value.length > max) fail(where, `实际 ${value.length} 项，最多允许 ${max} 项`+(where.endsWith('.eventBindings')?'；不要展开所有答案组合为独立事件，请用变量/列表表达式或带参数组件表达判断':''));
}
function text(value: any, max: number, where: string) {
  if (typeof value !== 'string' || value.length > max) fail(where, '文字格式或长度无效');
}
const props = [
  'text',
  'fill',
  'stroke',
  'strokeWidth',
  'color',
  'fontFamily',
  'fontSize',
  'bold',
  'italic',
  'underline',
  'align',
  'textLayout',
  'cornerRadius',
  'assetId',
  'fit',
  'variableText',
];

/** Deliberately bounded output language, compiled into the existing host runtime, never eval. */
function normalizeLogic(value: any, depth = 0): any {
  if (!value || typeof value !== 'object' || !value.op || !Array.isArray(value.args)) return value;
  if (depth > 24 || value.args.length > 64) fail('条件', '表达式过于复杂');
  const args = value.args.map((arg: any) => normalizeLogic(arg, depth + 1));
  if (['and', 'or'].includes(value.op) && args.length > 2)
    return args
      .slice(1)
      .reduce((left: any, right: any) => ({ op: value.op, args: [left, right] }), args[0]);
  return { ...value, args };
}

export function validateRebuildPlan(value: unknown, catalog: ConversionCatalog): RebuildPlan {
  const v = structuredClone(value) as RebuildPlan;
  fields(v, ['version', 'contextId', 'variables', 'pages', 'includeOriginal', 'notes', 'componentDefinitions'], '方案');
  validateConversionDefinitions(v.componentDefinitions);
  if (v.version !== 2 || v.contextId !== catalog.contextId)
    fail('方案', '版本或上下文不匹配，请使用当前提示词');
  if (typeof v.includeOriginal !== 'boolean') fail('方案', 'includeOriginal 需要布尔值');
  list(v.variables, 64, '全局变量');
  list(v.pages, 80, '页面');
  list(v.notes, 80, '说明');
  v.notes.forEach((n) => text(n, 2000, '说明'));
  const pageIds = new Set<string>();
  let total = 0;
  for (const p of v.pages) {
    const objectIds = new Set<string>();
    const pageNote = (p as any).featuresNote;
    if (pageNote !== undefined) {
      text(pageNote, 2000, p.id + '.featuresNote');
      if (pageNote.trim()) v.notes.push(p.name + '：' + pageNote);
      delete (p as any).featuresNote;
    }
    fields(
      p,
      ['id', 'name', 'background', 'variables', 'objects', 'features', 'htmlRegions'],
      '页面',
    );
    if (!catalog.pages.some((c) => c.id === p.id) || pageIds.has(p.id))
      fail(String(p.id), '页段不存在或重复');
    pageIds.add(p.id);
    text(p.name, 100, p.id);
    p.background=assistantColor(p.background,p.id+'.background');
    if (!p.name.trim() || !/^#[0-9a-f]{6}$/i.test(p.background)) fail(p.id, '名称或背景颜色无效');
    list(p.variables, 64, p.id + '.variables');
    list(p.objects, 1000, p.id + '.objects');
    list(p.features, 150, p.id + '.features');
    if (!p.features.length) fail(p.id, '需要逐项功能对照，不能以空数组表示全部完成');
    total += p.objects.length;
    if (total > 3000) fail('方案', '对象总数超过3000');
    for (const e of p.objects) {
      const at = `${p.id}/${e.id}`;
      fields(
        e,
        [
          'id',
          'type',
          'name',
          'x',
          'y',
          'width',
          'height',
          'rotation',
          'opacity',
          'visible',
          'zIndex',
          'props',
          'eventBindings',
          'playbackDrag',
          'animations',
          'pointerEvents',
          'component',
        ],
        at,
      );
      if (typeof e.id !== 'string' || !/^[a-zA-Z][\w-]{0,90}$/.test(e.id) || objectIds.has(e.id))
        fail(at, '对象id需要本页唯一的英文、数字、横线或下划线');
      objectIds.add(e.id);
      if (e.pointerEvents !== undefined && !['auto', 'none'].includes(e.pointerEvents))
        fail(at, 'pointerEvents仅支持auto/none');
      if (e.zIndex !== undefined && (!Number.isInteger(e.zIndex) || Math.abs(e.zIndex) > 100000))
        fail(at, '层级须为有限整数');
      if (
        !['text', 'image', 'audio', 'video', 'rectangle', 'ellipse', 'line', 'arrow', 'component'].includes(
          e.type,
        )
      )
        fail(at, '不支持此重建对象类型');
      for (const k of ['x', 'y', 'width', 'height'] as const)
        if (
          !Number.isFinite(e[k]) ||
          Math.abs(e[k]) > 30000 ||
          (['width', 'height'].includes(k) && e[k] <= 0)
        )
          fail(at, `几何属性 ${k} 无效`);
      fields(e.props, props, at + '.props');
      for(const key of ['fill','stroke','color'] as const)if(e.props[key]!==undefined)
        e.props[key]=assistantColor(e.props[key],at+'.props.'+key);
      if (e.type === 'component') {
        fields(e.component, ['definitionId', 'overrides'], at + '.component');
        const d = conversionDefinition(e.component!.definitionId, v.componentDefinitions);
        const overrides = e.component!.overrides;
        fields(overrides, d.parameters.map(p => p.key), at + '.component.overrides');
      } else if (e.component !== undefined) fail(at, '只有component对象可以声明组件实例');
      if (e.props.textLayout !== undefined) {
        const layout = e.props.textLayout;
        fields(layout, ['top', 'right', 'bottom', 'left', 'vertical'], at + '.props.textLayout');
        for (const key of ['top', 'right', 'bottom', 'left'] as const)
          if (layout[key] !== undefined && (!Number.isFinite(layout[key]) || layout[key] < 0 || layout[key] > 500))
            fail(at, `文本内边距 ${key} 须为0至500的数值`);
        if (layout.vertical !== undefined && !['top', 'middle', 'bottom'].includes(layout.vertical))
          fail(at, '垂直对齐须为top/middle/bottom');
      }
      if (e.eventBindings) {
        if(!Array.isArray(e.eventBindings) && typeof e.eventBindings==='object' && 'trigger' in e.eventBindings)
          e.eventBindings=[e.eventBindings] as typeof e.eventBindings;
        list(e.eventBindings, 128, at + '.eventBindings');
        for (const b of e.eventBindings) {
          if (b.condition) b.condition = normalizeLogic(b.condition);
          if (b.actions === undefined && Array.isArray(b.rounds)) b.actions = [];
          fields(
            b,
            [
              'version',
              'trigger',
              'sourceId',
              'condition',
              'actions',
              'rounds',
              'completion',
              'word',
              'occurrence',
            ],
            at + '.eventBindings',
          );
          if (!['click', 'drop', 'ended'].includes(b.trigger!))
            fail(at, '触发方式仅支持 click/drop/ended');
          for (const actions of [b.actions, ...(b.rounds ?? [])]) {
            list(actions, 256, at + '.actions');
            for (const action of actions)
              if (action.type === 'updateData') {
                for (const key of ['value', 'index', 'key'] as const)
                  if (action[key]) action[key] = normalizeLogic(action[key]);
              }
            for (const action of actions)
              fields(
                action,
                [
                  'type',
                  'targetId',
                  'animationIds',
                  'assetId',
                  'url',
                  'popup',
                  'variable',
                  'operation',
                  'value',
                  'index',
                  'key',
                ],
                at + '.action',
              );
          }
        }
      }
    }
    if (p.htmlRegions) {
      list(p.htmlRegions, 20, p.id + '.htmlRegions');
      for (const r of p.htmlRegions) {
        fields(r, ['id', 'name', 'x', 'y', 'width', 'height', 'html'], p.id + '.htmlRegions');
        if (typeof r.id !== 'string' || !/^[a-zA-Z][\w-]{0,90}$/.test(r.id) || objectIds.has(r.id))
          fail(p.id, 'HTML区域id无效或重复');
        objectIds.add(r.id);
        text(r.name, 100, r.id);
        text(r.html, 200000, r.id);
        if (!r.html.trim()) fail(r.id, 'HTML区域不能为空');
        for (const k of ['x', 'y', 'width', 'height'] as const)
          if (
            !Number.isFinite(r[k]) ||
            Math.abs(r[k]) > 30000 ||
            (['width', 'height'].includes(k) && r[k] <= 0)
          )
            fail(r.id, 'HTML区域尺寸或位置无效');
      }
    }
    for (const f of p.features) {
      fields(f, ['source', 'status', 'objectIds', 'note', 'steps'], p.id + '.features');
      text(f.source, 1000, p.id);
      text(f.note, 2000, p.id);
      list(f.objectIds, 1000, p.id);
      if (
        !f.source.trim() ||
        !['rebuilt', 'approximate', 'unsupported'].includes(f.status) ||
        f.objectIds.some((id) => !objectIds.has(id))
      )
        fail(p.id, '功能对照状态或对象引用无效');
      if (f.status !== 'unsupported' && !f.objectIds.length) {
        f.status = 'unsupported';
        f.note = '模型未提供此功能的对象映射，按未实现记录。' + f.note;
      }
      if (f.status !== 'rebuilt' && !f.note.trim()) fail(p.id, '未完全重建的功能需要说明差异');
      if (f.steps) {
        list(f.steps, 30, p.id + '.steps');
        for (const s of f.steps) {
          fields(
            s,
            ['mode', 'description', 'objectId', 'partId', 'trigger', 'action', 'targetId', 'variable', 'expected'],
            p.id + '.steps',
          );
          // Accept explicit legacy manual sentinels, never infer implementation from prose.
          if((s as any).trigger==='manual' || ['manual','verify'].includes(s.action||'')) {
            s.mode='manual';delete s.trigger;delete s.action;
          }
          if(s.mode!==undefined && !['event','manual'].includes(s.mode))fail(p.id,'步骤mode仅支持event或manual');
          for (const k of ['description', 'expected'] as const) {
            text(s[k], 1000, p.id + '.steps');
            if (!s[k].trim()) fail(p.id, '步骤字段不能为空');
          }
          if(s.mode==='manual'){
            for(const k of ['objectId','partId','action','targetId','variable'] as const)if(s[k]!==undefined)text(s[k],1000,p.id+'.steps');
            if(s.objectId && !objectIds.has(s.objectId))fail(p.id,'人工验收步骤引用的对象不存在');
            continue;
          }
          for(const k of ['objectId','action'] as const){text(s[k],1000,p.id+'.steps');if(!s[k]?.trim())fail(p.id,'事件验收步骤需要对象和动作；综合操作请使用mode:"manual"');}
          if (!['click', 'drop', 'ended'].includes(s.trigger || '')) fail(p.id, '步骤触发类型无效');
          if (s.targetId !== undefined) text(s.targetId, 100, p.id);
          if (s.variable !== undefined) text(s.variable, 100, p.id);
          if (s.partId !== undefined) text(s.partId, 100, p.id);
        }
      }
    }
  }
  if (catalog.pages.some((p) => !pageIds.has(p.id))) fail('方案', '遗漏来源页段');
  return v;
}

export function buildRebuiltProject(
  a: Analysis,
  catalog: ConversionCatalog,
  raw: RebuildPlan,
  options: { name: string; width: number; height: number; incomplete: boolean },
): ConversionResult {
  const plan = validateRebuildPlan(raw, catalog);
  if (![options.width, options.height].every((v) => Number.isInteger(v) && v >= 320 && v <= 7680))
    fail('画布', '尺寸须为320至7680整数');
  if (a.issues.length && !options.incomplete) fail('资源', '请补齐资源，或明确允许不完整导入');
  const project = createProject();
  project.schemaVersion = 16;
  project.canvas = { width: options.width, height: options.height };
  project.variables = plan.variables;
  const usedAssets = new Set<string>();
  const adaptations: ConversionResult['issues'] = [];
  project.slides = plan.pages
    .filter((p) => p.objects.length || p.htmlRegions?.length)
    .map((p) => ({
      id: p.id,
      name: p.name,
      background: p.background,
      variables: p.variables,
      elements: p.objects.map((e, i) => {
        const base = createElement(e.type, i);
        const element: CanvasElement = {
          ...base,
          ...e,
          zIndex: e.zIndex ?? 0,
          props: {
            ...base.props,
            fill: 'transparent',
            stroke: 'transparent',
            strokeWidth: 0,
            ...e.props,
            textLayout: { top: 0, right: 0, bottom: 0, left: 0, vertical: 'top' as const, ...e.props.textLayout },
          },
        };
        // Conversion-only metadata belongs in props.component in the saved project.
        delete (element as CanvasElement & {component?:unknown}).component;
        if (e.component) {
          const d = conversionDefinition(e.component.definitionId, plan.componentDefinitions);
          project.componentDefinitions = { ...(project.componentDefinitions as object ?? {}), [definitionKey(d)]: structuredClone(d) };
          element.props.component = { version: '1.0.0', ...structuredClone(e.component) };
          element.name ||= d.name;
          const refs = new Set([...definitionAssetIds(d), ...declaredAssetIds(resourceParameterValues(d, {
            ...Object.fromEntries(d.parameters.map(p => [p.key,p.default])), ...e.component.overrides,
          }))]);
          for (const id of refs) usedAssets.add(id);
        }
        if (String(element.props.align) === 'justify') {
          element.props.align = 'left';
          adaptations.push({
            page: p.name,
            target: e.id,
            message: '当前原生文字不支持两端对齐，近似为左对齐',
          });
        }
        if (e.props.assetId) usedAssets.add(String(e.props.assetId));
        for (const b of e.eventBindings ?? [])
          for (const action of [...b.actions, ...(b.rounds ?? []).flat()])
            if (action.type === 'media') usedAssets.add(action.assetId);
        if (e.playbackDrag) {
          if (e.playbackDrag.assetId) usedAssets.add(e.playbackDrag.assetId);
          for (const r of e.playbackDrag.regions ?? []) if (r.assetId) usedAssets.add(r.assetId);
        }
        // Native shape renderer does not render props.text; rectangular text panels use the text renderer.
        if (e.type === 'rectangle' && e.props.text) element.type = 'text';
        else if (!['text', 'rectangle'].includes(e.type) && e.props.text)
          fail(e.id, '图形/媒体中的文字请另建文字对象');
        if (element.type === 'text') element.props.nativeTextPanel = true;
        if (
          e.pointerEvents === 'none' ||
          (e.pointerEvents !== 'auto' &&
            ['rectangle', 'ellipse', 'line', 'arrow'].includes(e.type) &&
            e.props.fill === 'transparent' &&
            !e.eventBindings?.length &&
            !e.playbackDrag)
        )
          element.props.presentationPointerEvents = 'none';
        return element;
      }),
    }));
  for (const slide of project.slides) {
    const ids = new Map(slide.elements.map((e) => [e.id, slide.id + '__' + e.id]));
    const animations = new Map(
      slide.elements.flatMap((e) =>
        (e.animations ?? []).map((a) => [a.id, slide.id + '__' + a.id] as const),
      ),
    );
    for (const e of slide.elements) {
      e.id = ids.get(e.id)!;
      e.name ||= String(e.props.text || e.type).slice(0, 60);
      e.eventBindings = e.eventBindings?.map((b) => remapEventConfig(b, ids, animations)!);
      e.animations = e.animations?.map((a) => ({
        ...a,
        id: animations.get(a.id)!,
        targetId: ids.get(a.targetId) || a.targetId,
      }));
      if (e.playbackDrag)
        e.playbackDrag = {
          ...e.playbackDrag,
          targetId: e.playbackDrag.targetId
            ? ids.get(e.playbackDrag.targetId) || e.playbackDrag.targetId
            : undefined,
          pathId: e.playbackDrag.pathId
            ? ids.get(e.playbackDrag.pathId) || e.playbackDrag.pathId
            : undefined,
          regions: e.playbackDrag.regions?.map((r) => ({
            ...r,
            targetId: ids.get(r.targetId) || r.targetId,
          })),
        };
    }
    slide.elements.sort((a, b) => a.zIndex - b.zIndex);
    slide.elements.forEach((e, i) => {
      e.zIndex = i;
    });
  }
  for (const id of usedAssets) {
    const asset = catalog.assets?.find((r) => r.id === id);
    const builtinAsset = conversionComponents().find(entry =>
      Object.keys(project.componentDefinitions ?? {}).includes(definitionKey(entry.definition)) && entry.assets[id])?.assets[id];
    const src =
      asset &&
      (asset.inline
        ? a.source.files[asset.inline.page]?.text?.slice(asset.inline.start, asset.inline.end)
        : a.source.files[asset.file]?.src) || builtinAsset;
    if (!src || (src !== builtinAsset && !/^data:(image|audio|video)\//.test(src)))
      fail(id, '素材未补齐或不是可用媒体；不能发明素材ID');
    project.assets[id] = src!;
    (project.assetNames ??= {})[id] = asset?.file.split('/').pop() || id;
  }
  for (const slide of project.slides)
    for (const e of slide.elements)
      if (e.type === 'component') resolveComponent(project, e, undefined, true);
  for (const slide of project.slides)
    for (const e of slide.elements)
      if (['image', 'audio', 'video'].includes(e.type)) {
        const src = project.assets[e.props.assetId || ''];
        if (!src) fail(e.id, '媒体对象需要有效的assetId');
        e.props.src = src;
      }
  for (const p of plan.pages) {
    const slide = project.slides.find((s) => s.id === p.id);
    for (const r of p.htmlRegions || []) {
      const entry = 'oc-region-' + p.id + '-' + r.id + '.html';
      // Retain only packaged dependencies. Source scripts get no host bridge.
      const file = catalog.pages.find((c) => c.id === p.id)!.file;
      const region = analyze(
        {
          name: r.name,
          files: {
            ...a.source.files,
            [entry]: {
              mime: 'text/html',
              text: r.html,
              baseUrl: a.source.files[file]?.baseUrl || 'https://offline.invalid/' + file,
            },
          },
          pages: [entry],
        },
        entry,
      );
      const wrapped = buildImportedProject(region, {
        name: r.name || '局部HTML',
        width: Math.max(320, Math.min(7680, Math.round(r.width))),
        height: Math.max(320, Math.min(7680, Math.round(r.height))),
        enabled: region.parts.map((x) => x.key),
        navigation: false,
        incomplete: options.incomplete,
      });
      Object.assign(project.assets, wrapped.assets);
      project.assetNames = { ...project.assetNames, ...wrapped.assetNames };
      project.componentDefinitions = {
        ...((project.componentDefinitions as object) || {}),
        ...(wrapped.componentDefinitions as object),
      };
      const element = wrapped.slides[0].elements[0];
      Object.assign(element, {
        id: p.id + '__' + r.id,
        name: r.name,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        zIndex: slide!.elements.length,
      });
      slide!.elements.push(element);
      adaptations.push({
        page: p.name,
        target: r.name,
        message:
          '此区域保留为隔离HTML组件，并非原生对象；可编辑已识别文字/图片参数，需核验内部交互。不与原生变量自动同步。',
      });
      for (const issue of region.issues)
        adaptations.push({
          page: p.name,
          target: r.name,
          message: issue.message + '：' + issue.url,
        });
    }
  }
  const issues = plan.pages.flatMap((p) =>
    p.features
      .filter((f) => f.status !== 'rebuilt')
      .map((f) => ({ page: p.name, target: f.source, message: f.note })),
  );
  issues.push(...adaptations);
  for (const p of plan.pages)
    for (const e of p.objects)
      if (e.component && isNetworkConversionComponent(conversionDefinition(e.component.definitionId, plan.componentDefinitions)))
        issues.push({page:p.name,target:e.name || e.id,message:'联网组件需要连接课堂服务器、开启课堂及相应活动；转换仅验证配置，学生加入、提交与结果同步须实际验收。摄像头/麦克风功能还需HTTPS与设备授权。'});

  // Conservative geometry diagnostics, not a claim of visual equivalence or an automatic layout rewrite.
  for (const slide of project.slides) {
    const visible = slide.elements.filter((e) => e.visible && e.opacity > 0.5 && e.rotation === 0);
    let warnings = 0;
    for (const lower of visible) {
      if (!['image', 'text'].includes(lower.type) || warnings >= 30) continue;
      const cover = visible.find(
        (upper) =>
          upper.zIndex > lower.zIndex &&
          upper.type === 'rectangle' &&
          upper.props.fill !== 'transparent' &&
          upper.opacity === 1 &&
          upper.x <= lower.x &&
          upper.y <= lower.y &&
          upper.x + upper.width >= lower.x + lower.width &&
          upper.y + upper.height >= lower.y + lower.height,
      );
      if (cover) {
        issues.push({
          page: slide.name,
          target: lower.name || lower.id,
          message: `初始画面可能被 ${cover.name || cover.id} 完全遮住，请核验层级与显隐`,
        });
        warnings++;
      }
    }
    const texts = visible.filter(
      (e) => e.type === 'text' && (e.props.text || e.props.variableText),
    );
    for (let i = 0; i < texts.length && warnings < 30; i++)
      for (let j = i + 1; j < texts.length && warnings < 30; j++) {
        const a = texts[i],
          b = texts[j];
        const overlap =
          Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
          Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
        if (overlap > Math.min(a.width * a.height, b.width * b.height) * 0.6) {
          issues.push({
            page: slide.name,
            target: a.id + ' / ' + b.id,
            message: '初始可见文本区域大量重叠，请核验是否应先隐藏非当前面板内容',
          });
          warnings++;
        }
      }
  }
  for (const note of plan.notes)
    issues.push({ page: '转换说明', target: '模型建议', message: note });
  for (const warning of catalog.evidence?.warnings ?? [])
    issues.push({ page: '来源分析', target: '证据范围', message: warning });
  for (const issue of a.issues)
    issues.push({ page: issue.from, target: issue.url, message: issue.message });
  const nativePages = plan.pages.filter((p) => p.objects.length > 0).length,
    objects = plan.pages.reduce((n, p) => n + p.objects.length, 0);
  if (plan.includeOriginal) {
    const original = buildImportedProject(a, {
      ...options,
      enabled: a.parts.map((p) => p.key),
      navigation: a.source.pages.length > 1,
    });
    Object.assign(project.assets, original.assets);
    project.assetNames = { ...project.assetNames, ...original.assetNames };
    project.componentDefinitions = {
      ...((project.componentDefinitions as object) || {}),
      ...(original.componentDefinitions as object),
    };
    original.slides[0].name = '原网页（对照与回退，不计入原生重建）';
    project.slides.push(...original.slides);
  }
  if (!project.slides.length) fail('方案', '没有原生对象，也未提供原网页回退');
  const status = nativePages
    ? issues.length
      ? 'partial'
      : 'generated-unverified'
    : plan.pages.some((p) => p.htmlRegions?.length)
      ? 'partial'
      : 'fallback-only';
  project.htmlImportReport = {
    version: 3,
    mode: 'ai-rebuild',
    status,
    nativePages,
    nativeObjects: objects,
    htmlRegions: plan.pages.reduce((n, p) => n + (p.htmlRegions?.length || 0), 0),
    plan,
    featureAudit: auditFeatures(plan),
    issues,
    source: a.source.name,
  };
  // Reuse save/export validation: bad targets, variables, tracks and overlapping drop zones fail atomically.
  assertProject(project);
  const problems = exportProblems(project);
  if (problems.errors.length) fail('引用/交互', problems.errors.join('；'));
  return { project, issues, objects, nativePages, status };
}
