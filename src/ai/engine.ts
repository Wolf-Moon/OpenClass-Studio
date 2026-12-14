import { validateSequences } from '../sequences';
import { validateHostVariables } from '../hostData';
import { mediaEndProblems, allEventActions } from '../mediaEnd';
import { declaredAssetIds } from '../components/resourceReferences';
import { formatPatch, canPaintFormat } from '../formatting';
import { resourceLabel, objectLabel } from '../displayNames';
import { panoramaAnimationBindings } from '../panorama/animationBindings';
import { isPanorama, tourAssets, editTour, type Tour, type PanoEdit } from '../panorama/model';
import { resolveComponent } from '../components/resolve';
import { paragraphsOf, paragraphPatch } from '../paragraphs';
import { formatText, type TextStyle } from '../textRuns';
import { editorReducer, type EditorState, type Patch } from '../store';
import { assertProject, parseDataURL, sha256 } from '../projectValidation';
import { builtInComponents } from '../components/builtins';
import { definitionKey } from '../components/model';
import { definitionFor, definitions } from '../components/resolve';
import { executeComponentCommand } from '../components/commands';
import { animationPresets, makeAnimation } from '../animationPresets';
import { animationCore, type AnimationConfig } from '../animationCore';
import {
  animationEditPatches,
  type AnimationFilter,
  type AnimationProperties,
} from '../animationOperations';
import { resourceKind, applyResource } from '../resources';
import type { CanvasElement, Project } from '../model';
import {
  interactionProblem,
  textInteractionsOf,
  unifyTextInteractions,
  interactionHotspots,
} from '../interactions';
import {
  capabilities,
  fail,
  validatePlan,
  type Grant,
  type PlanInput,
  type Operation,
} from './contract';

export type Context = { state: EditorState; revision: number; sessionId: string; grant: Grant };
function buildAIAnimation(
  op: Record<string, unknown>,
  target: CanvasElement,
  order: number,
): AnimationConfig {
  if (Number(!!op.preset) + Number(!!op.custom) !== 1)
    fail('invalid_arguments', '动画必须指定 preset 或 custom，且只能选一个');
  if (op.preset && !animationPresets.some((a) => a[0] === op.preset))
    fail('unsupported_capability', '动画预设不存在；自定义动画请使用 custom 字段');
  const a = makeAnimation(
    String(op.preset ?? 'custom'),
    target.id,
    order,
    String(op.direction ?? 'left'),
    Number(op.amplitude ?? 400),
  );
  if (op.custom)
    Object.assign(a, structuredClone(op.custom), {
      end: (op.custom as Partial<AnimationConfig>).end ?? 'hold',
    });
  if (op.duration !== undefined) a.duration = Number(op.duration);
  if (a.duration < 100) fail('invalid_arguments', '动画时长至少100毫秒');
  if (op.trigger !== undefined) a.trigger = op.trigger as AnimationConfig['trigger'];
  try {
    animationCore.validate(a);
  } catch (error) {
    fail('invalid_arguments', '自定义动画配置无效：' + String(error));
  }
  if (
    a.tracks.some((t) => t.property === 'color') &&
    (!['rectangle', 'ellipse'].includes(target.type) ||
      target.props.gradient ||
      target.props.outline)
  )
    fail('unsupported_capability', '颜色轨道仅支持无渐变及自定义外形的矩形、椭圆');
  return a;
}
export type Change = {
  slideId: string;
  elementId?: string;
  kind: 'create' | 'update' | 'delete';
  summary?: string;
  before?: unknown;
  after?: unknown;
};
function check(ctx: Context, permission: string) {
  const g = ctx.grant;
  if (g.expiresAt <= Date.now()) fail('not_connected', '授权已过期，请重新启用');
  if (g.projectId !== ctx.state.project.projectId || g.sessionId !== ctx.sessionId)
    fail('stale_revision', '已切换工程，请重新授权');
  if (!g.permissions.includes(permission as never))
    fail('permission_denied', '未授予 ' + permission + ' 权限');
}
function allowed(g: Grant, slideId: string, elementId?: string) {
  return (
    g.scope.kind === 'project' ||
    (g.scope.slideId === slideId &&
      (g.scope.kind === 'slide' || (!!elementId && !!g.scope.elementIds?.includes(elementId))))
  );
}
function elementData(e: CanvasElement) {
  const { src: _src, ...props } = e.props;
  const data = e;
  return { ...data, props };
}
function catalog(p: Project) {
  return [
    ...builtInComponents().map((entry) => ({ id: definitionKey(entry.definition), ...entry })),
    ...Object.entries(definitions(p)).map(([id, definition]) => ({ id, definition, assets: {} })),
  ];
}
function assetReferences(p: Project, e: CanvasElement): string[] {
  if (e.type !== 'component') return [...declaredAssetIds(e)];
  const d = definitionFor(p, e),
    overrides = (e.props.component as any).overrides;
  return [
    ...declaredAssetIds(e),
    ...declaredAssetIds(resolveComponent(p, e).elements),
    ...d.parameters
      .flatMap((v) =>
        v.type === 'panoramaTour'
          ? tourAssets(overrides[v.key] ?? v.default)
          : ['image', 'media'].includes(v.type)
            ? [String(overrides[v.key] ?? v.default)]
            : [],
      )
      .filter(Boolean),
  ];
}
function availableAssets(ctx: Context) {
  const p = ctx.state.project,
    ids = new Set(ctx.grant.scope.kind === 'project' ? Object.keys(p.assets) : []);
  for (const s of p.slides) {
    if (allowed(ctx.grant, s.id) && s.backgroundImage) ids.add(s.backgroundImage.assetId);
    for (const e of s.elements)
      if (allowed(ctx.grant, s.id, e.id)) {
        if (ctx.grant.scope.kind === 'parameter') {
          const d = definitionFor(p, e),
            param = d.parameters.find((v) => v.key === ctx.grant.scope.parameterKey);
          if (param && ['image', 'media'].includes(param.type))
            ids.add(String((e.props.component as any).overrides[param.key] ?? param.default));
        } else if (
          ctx.grant.scope.panoramaSceneId &&
          e.type === 'component' &&
          isPanorama(definitionFor(p, e))
        ) {
          const t = resolveComponent(p, e).values.tour as Tour;
          const scene = t.scenes.find((s) => s.id === ctx.grant.scope.panoramaSceneId);
          if (scene) tourAssets({ ...t, scenes: [scene] }).forEach((id) => ids.add(id));
        } else assetReferences(p, e).forEach((id) => ids.add(id));
      }
  }
  for (const b of ctx.grant.bindings) if (b.policy !== 'excluded') ids.add(b.assetId);
  for (const b of ctx.grant.bindings) if (b.policy === 'excluded') ids.delete(b.assetId);
  return ids;
}
export function inspect(ctx: Context) {
  check(ctx, 'read');
  const p = ctx.state.project,
    permittedAssets = availableAssets(ctx),
    excluded = new Set(
      ctx.grant.bindings.filter((b) => b.policy === 'excluded').map((b) => b.assetId),
    );
  return {
    projectId: p.projectId,
    canvas: { ...p.canvas },
    variables: p.variables,
    destinations: p.slides.map((s) => ({ id: s.id, name: s.name })),
    fonts: p.fonts?.map((f) => f.family),
    revision: ctx.revision,
    scope: ctx.grant.scope,
    permissions: ctx.grant.permissions,
    panoramaMark: ctx.grant.panoramaMark,
    slides: p.slides
      .filter((s) => allowed(ctx.grant, s.id) || ctx.grant.scope.slideId === s.id)
      .map((s) => ({
        id: s.id,
        name: s.name,
        background: s.background,
        hidden: s.hidden,
        transition: s.transition,
        guides: s.guides,
        variables: s.variables,
        sequences: s.sequences,
        backgroundImage: s.backgroundImage,
        elements: s.elements
          .filter((e) => allowed(ctx.grant, s.id, e.id))
          .map((e) => {
            const data = { ...elementData(e), displayName: objectLabel(e, s.elements) };
            if (
              ctx.grant.scope.panoramaSceneId &&
              e.type === 'component' &&
              isPanorama(definitionFor(p, e))
            ) {
              const t = resolveComponent(p, e).values.tour as Tour;
              return {
                id: e.id,
                type: e.type,
                panoramaScene: t.scenes.find((s) => s.id === ctx.grant.scope.panoramaSceneId),
              };
            }
            if (ctx.grant.scope.kind === 'parameter') {
              const key = ctx.grant.scope.parameterKey!;
              const d = definitionFor(p, e),
                parameter = d.parameters.find((v) => v.key === key);
              return {
                id: e.id,
                type: e.type,
                parameter,
                value: (e.props.component as any)?.overrides?.[key] ?? parameter?.default,
              };
            }
            return e.type === 'component' ? { ...data, hotspots: interactionHotspots(p, e) } : data;
          }),
      })),
    assets: Object.entries(p.assets)
      .filter(([id]) => !excluded.has(id) && permittedAssets.has(id))
      .map(([id, src]) => ({
        id,
        name: resourceLabel(p, id),
        kind: resourceKind(src),
        encodedLength: src.length,
        mimeType: src.slice(5, src.indexOf(';')),
      })),
    bindings: ctx.grant.bindings.filter((b) => b.policy !== 'excluded'),
    components: catalog(p)
      .filter(
        (c) =>
          builtInComponents().some((b) => definitionKey(b.definition) === c.id) ||
          p.slides.some((s) =>
            s.elements.some(
              (e) =>
                e.type === 'component' &&
                allowed(ctx.grant, s.id, e.id) &&
                (e.props.component as any)?.definitionId === c.id,
            ),
          ),
      )
      .map((c) => ({
        id: c.id,
        name: c.definition.name,
        description: c.definition.description,
        ai: c.definition.ai,
        parts: c.definition.elements.map((e) => ({
          id: e.id,
          name: objectLabel(e, c.definition.elements),
          type: e.type,
        })),
        parameters: c.definition.parameters
          .filter(
            (p) => ctx.grant.scope.kind !== 'parameter' || p.key === ctx.grant.scope.parameterKey,
          )
          .map((p) =>
            ctx.grant.scope.panoramaSceneId && p.type === 'panoramaTour'
              ? { ...p, default: undefined }
              : p,
          ),
      })),
    animations: animationPresets.map(([id, name]) => ({ id, name })),
    capabilities,
  };
}
const digestCache = new WeakMap<Project['assets'], Map<string, Promise<string>>>();
export async function inspectWithAssets(ctx: Context) {
  const data = inspect(ctx),
    assets = ctx.state.project.assets;
  let cache = digestCache.get(assets);
  if (!cache) {
    cache = new Map();
    digestCache.set(assets, cache);
  }
  return {
    ...data,
    assets: await Promise.all(
      data.assets.map(async (asset) => {
        let digest = cache!.get(asset.id);
        if (!digest) {
          digest = sha256(parseDataURL(assets[asset.id]).bytes);
          cache!.set(asset.id, digest);
        }
        const src = assets[asset.id],
          base = src.slice(src.indexOf(',') + 1);
        return {
          ...asset,
          source: 'local-project',
          mimeType: src.slice(5, src.indexOf(';')),
          byteLength:
            Math.floor((base.length * 3) / 4) -
            (base.endsWith('==') ? 2 : base.endsWith('=') ? 1 : 0),
          sha256: await digest,
        };
      }),
    ),
  };
}
export function validateBindings(ctx: Context) {
  const strict = new Set<string>();
  for (const b of ctx.grant.bindings) {
    const p = ctx.state.project;
    if (!p.assets[b.assetId]) fail('target_not_found', '绑定素材不存在');
    if (
      !['required', 'optional', 'reference-only', 'excluded'].includes(b.policy) ||
      !['insert', 'replace', 'component-parameter', 'reference'].includes(b.usage)
    )
      fail('invalid_arguments', '未知绑定政策');
    if (!allowed(ctx.grant, b.slideId, b.elementId)) fail('permission_denied', '绑定目标超出范围');
    const slide = p.slides.find((s) => s.id === b.slideId);
    if (!slide) fail('target_not_found', '绑定页面不存在');
    const e = b.elementId ? slide.elements.find((e) => e.id === b.elementId) : undefined;
    if (b.elementId && !e) fail('target_not_found', '绑定对象不存在');
    if (b.policy === 'reference-only' || b.policy === 'excluded') continue;
    const kind = resourceKind(p.assets[b.assetId]);
    if (!['image', 'audio', 'video', 'font', 'other'].includes(kind))
      fail('unsupported_media', '绑定仅支持图片、音频与视频');
    if (b.sceneId) {
      if (e?.type !== 'component' || !isPanorama(definitionFor(p, e)))
        fail('binding_conflict', '全景绑定必须指定全景组件');
      const t = resolveComponent(p, e!).values.tour as Tour,
        scene = t.scenes.find((s) => s.id === b.sceneId);
      if (
        !scene ||
        (ctx.grant.scope.panoramaSceneId && ctx.grant.scope.panoramaSceneId !== b.sceneId)
      )
        fail('binding_conflict', '绑定场景不存在或超出范围');
      const hotspot = b.hotspotId ? scene!.hotspots.find((h) => h.id === b.hotspotId) : undefined;
      if (b.hotspotId && !hotspot) fail('binding_conflict', '绑定热点不存在');
      if (
        (!hotspot && !['image','video'].includes(kind)) ||
        (hotspot?.action === 'info' && !['image', 'audio'].includes(kind))
      )
        fail('resource_type_mismatch', '全景背景需要图片或视频，信息热点支持图片或配音音频');
    } else if (b.usage === 'component-parameter') {
      if (
        e?.type !== 'component' ||
        !b.parameterKey ||
        !['image', 'media'].includes(
          definitionFor(p, e).parameters.find((v) => v.key === b.parameterKey)?.type ?? '',
        ) ||
        !(
          kind === 'image' ||
          (kind === 'video' &&
            definitionFor(p, e).parameters.find((v) => v.key === b.parameterKey)?.type === 'media')
        )
      )
        fail(
          'resource_type_mismatch',
          '组件参数素材类型不匹配：image接受图片，media接受图片或视频',
        );
    } else if (b.usage === 'replace') {
      if (!e || e.type !== kind) fail('resource_type_mismatch', '资源与替换对象类型不匹配');
    } else if (b.usage === 'insert' && e) fail('binding_conflict', '插入绑定应指向页面');
    if (b.policy === 'required' && b.elementId) {
      const key = `${b.slideId}/${b.elementId}/${b.parameterKey ?? ''}/${b.sceneId ?? ''}/${b.hotspotId ?? ''}${b.hotspotId ? '/' + b.assetId : ''}`;
      if (strict.has(key)) fail('binding_conflict', '同一目标不能绑定多个必须使用的资源');
      strict.add(key);
    }
  }
}
function allowedAsset(ctx: Context, id: string) {
  if (
    ctx.grant.bindings.some(
      (b) => b.assetId === id && ['excluded', 'reference-only'].includes(b.policy),
    )
  )
    fail('permission_denied', '禁止将排除或仅参考资源嵌入作品');
  if (!ctx.state.project.assets[id]) fail('target_not_found', '资源不存在');
  if (!availableAssets(ctx).has(id)) fail('permission_denied', '资源未在此范围授权，请先绑定');
}
function component(
  ctx: Context,
  state: EditorState,
  command: Parameters<typeof executeComponentCommand>[0],
) {
  const r = executeComponentCommand(command, {
    project: state.project,
    permissions: ctx.grant.permissions,
    revision: ctx.revision,
  });
  if (!r.ok) fail('invalid_arguments', r.error.message);
  for (const slide of r.project.slides) for (const element of slide.elements) {
    if (allowed(ctx.grant, slide.id, element.id)) continue;
    const before = state.project.slides.find(s=>s.id===slide.id)?.elements.find(e=>e.id===element.id);
    if (JSON.stringify(before)!==JSON.stringify(element)) fail('permission_denied','共享活动会修改授权范围外的组件，请扩大授权或解除共享');
  }
  return { ...state, project: r.project };
}
function operate(ctx: Context, state: EditorState, op: Operation): EditorState {
  if (['animation.set', 'animation.update', 'animation.delete'].includes(op.id)) {
    if (!!op.elementId === !!op.elementIds)
      fail('invalid_arguments', '指定 elementId 或 elementIds，且只能选一个');
    if (op.elementIds) {
      const ids = op.elementIds as string[];
      if (new Set(ids).size !== ids.length) fail('invalid_arguments', '批量对象不能重复');
      let next = state;
      const { elementIds: _, ...single } = op;
      for (const elementId of ids) next = operate(ctx, next, { ...single, elementId } as Operation);
      return next;
    }
  }
  const id = String(op.id),
    sid = String(op.slideId ?? state.slideId),
    eid = op.elementId as string | undefined;
  if (id.endsWith('.delete')) check(ctx, 'delete');
  if (
    ['slide.add', 'slide.duplicate', 'slide.move', 'slide.delete'].includes(id) &&
    ctx.grant.scope.kind !== 'project'
  )
    fail('permission_denied', '页面结构变化需要工程范围授权');
  if (!allowed(ctx.grant, sid, eid)) fail('permission_denied', '目标不在授权范围');
  const slide = state.project.slides.find((s) => s.id === sid);
  if (!slide) fail('target_not_found', '页面不存在');
  const e = eid ? slide.elements.find((e) => e.id === eid) : undefined;
  if (eid && !e) fail('target_not_found', '对象不存在');
  if (e?.locked && !(id === 'element.manage' && op.locked === false))
    fail('permission_denied', '对象已锁定');
  if (
    ctx.grant.scope.panoramaSceneId &&
    (!id.startsWith('panorama.') ||
      op.sceneId !== ctx.grant.scope.panoramaSceneId ||
      ![
        'panorama.scene.update',
        'panorama.hotspot.add',
        'panorama.hotspot.update',
        'panorama.hotspot.delete',
      ].includes(id))
  )
    fail('permission_denied', '操作超出指定全景场景');
  if (ctx.grant.scope.kind === 'parameter' && !['component.update', 'asset.assign'].includes(id))
    fail('permission_denied', '只允许修改授权的组件参数');
  let s: EditorState = {
    ...state,
    slideId: sid,
    selection: eid ? [eid] : [],
    editingId: undefined,
  };
  const reduce = (action: Parameters<typeof editorReducer>[1]) => editorReducer(s, action);
  for (const assetId of declaredAssetIds(op)) allowedAsset(ctx, assetId);
  const imageSlots: [string, unknown][] = [
    ...(id === 'slide.update'
      ? [['slide.backgroundImage', (op.backgroundImage as any)?.assetId] as [string, unknown]]
      : []),
    ['props.imageFill', (op.patch as any)?.props?.imageFill?.assetId],
  ];
  const appearance = (op.patch as any)?.props?.componentAppearance;
  if (appearance && typeof appearance === 'object') {
    for (const [part, look] of Object.entries({
      ...(appearance.parts ?? {}),
      ...(appearance.surface ? { surface: appearance.surface } : {}),
    }))
      imageSlots.push([
        'componentAppearance.' + part + '.imageFill',
        (look as any)?.imageFill?.assetId,
      ]);
  }
  for (const [slot, asset] of imageSlots) {
    if (typeof asset === 'string' && resourceKind(s.project.assets[asset] ?? '') === 'video')
      fail(
        'resource_type_mismatch',
        slot +
          ' 是图片专用字段，不能绑定视频。组件背景视频请使用 element.update.patch.props.componentAppearance.surface.media={assetId,fit:"cover",opacity:1}，surface同时含x:0,y:0,width:100,height:100；局部部件用parts[真实部件ID].media。保留version:1和其他已有外观。教学组件使用widget.appearance对应字段。若需求是整页视频背景，不能使用slide.backgroundImage；可用asset.assign插入视频对象再调整尺寸/层级，并按需求配置播放。不要删除授权视频或改成图片。',
      );
  }

  if (op.patch) {
    for (const a of allEventActions(op.patch as CanvasElement)) {
      if (
        a.type === 'updateData' &&
        a.variable.startsWith('global.') &&
        ctx.grant.scope.kind !== 'project'
      )
        fail('permission_denied', '设置全局变量动作需要工程授权');
      const targets =
        a.type === 'sequence'
          ? (slide.sequences?.sub
              .find((s) => s.id === a.sequenceId)
              ?.entries.flatMap((r) =>
                slide.elements
                  .filter((e) => e.animations?.some((a) => a.id === r.animationId))
                  .map((e) => e.id),
              ) ?? [])
          : 'targetId' in a && !['page', 'pagePopup'].includes(a.type)
            ? [a.targetId]
            : [];
      if (targets.some((id) => !allowed(ctx.grant, sid, id)))
        fail('permission_denied', '事件目标超出授权范围');
    }
  }
  if (id === 'host.sequences') {
    if (!['project', 'slide'].includes(ctx.grant.scope.kind))
      fail('permission_denied', '序列修改需要页面授权');
    validateSequences(op.sequences, slide);
    return reduce({
      type: 'slide.patch',
      patch: { sequences: op.sequences as import('../sequences').SequenceSet },
    });
  }
  if (id === 'host.variables') {
    const scope = op.scope as 'global' | 'page';
    if (scope === 'global' && ctx.grant.scope.kind !== 'project')
      fail('permission_denied', '全局变量需要工程授权');
    if (!['project', 'slide'].includes(ctx.grant.scope.kind))
      fail('permission_denied', '变量修改需要页面授权');
    validateHostVariables(op.variables as any);
    return reduce({ type: 'variables.set', scope, variables: op.variables as any });
  }
  if (id === 'project.theme') {
    if (ctx.grant.scope.kind !== 'project') fail('permission_denied', '主题替换需要工程授权');
    return reduce({
      type: 'project.theme',
      theme: {
        background: String(op.background),
        text: String(op.text),
        accent: String(op.accent),
      },
    });
  }
  if (id === 'element.clear') {
    const patch: Patch = { id: eid!, props: {} };
    for (const field of op.fields as string[])
      if (['mediaEnd', 'dropActions', 'playbackDrag', 'teachingState', 'reveal'].includes(field))
        (patch as any)[field] = undefined;
      else patch.props![field] = undefined;
    return reduce({ type: 'elements.patch', patches: [patch] });
  }
  if (id === 'element.manage')
    return reduce({
      type: 'element.manage',
      id: eid!,
      ...(op.name !== undefined ? { name: String(op.name) } : {}),
      ...(op.visible !== undefined ? { visible: Boolean(op.visible) } : {}),
      ...(op.locked !== undefined ? { locked: Boolean(op.locked) } : {}),
    });
  if (id === 'project.font') {
    if (ctx.grant.scope.kind !== 'project') fail('permission_denied', '批量字体需要工程授权');
    return reduce({ type: 'project.font', from: String(op.from), to: String(op.to) });
  }
  if (id === 'project.canvas') {
    if (ctx.grant.scope.kind !== 'project') fail('permission_denied', '修改画布需要工程授权');
    return reduce({ type: 'project.canvas', width: Number(op.width), height: Number(op.height) });
  }
  if (id === 'elements.arrange') {
    const ids = op.elementIds as string[];
    for (const elementId of ids) {
      const item = slide.elements.find((e) => e.id === elementId);
      if (!item || item.locked || !allowed(ctx.grant, sid, elementId))
        fail('permission_denied', '排列对象缺失、锁定或未授权');
    }
    s = { ...s, selection: ids };
    const operation = String(op.operation),
      value = String(op.value);
    const action: any =
      operation === 'connector'
        ? { type: 'connector.create' }
        : operation === 'align'
          ? { type: 'elements.align', alignment: value }
          : operation === 'distribute'
            ? { type: 'elements.distribute', axis: value }
            : operation === 'layer'
              ? { type: 'elements.layer', direction: value }
              : { type: 'elements.' + operation };
    if (
      (operation === 'align' &&
        !['left', 'center', 'right', 'top', 'middle', 'bottom'].includes(value)) ||
      (operation === 'distribute' && !['x', 'y'].includes(value)) ||
      (operation === 'layer' && !['top', 'up', 'down', 'bottom'].includes(value))
    )
      fail('invalid_arguments', '排列选项无效');
    return reduce(action);
  }
  if (id === 'element.copyToSlide') {
    if (!allowed(ctx.grant, String(op.targetSlideId))) fail('permission_denied', '目标页未授权');
    const copied = reduce({ type: 'elements.copy' });
    return editorReducer(
      { ...copied, slideId: String(op.targetSlideId) },
      { type: 'elements.paste' },
    );
  }
  if (id === 'element.copyFormat') {
    const source = slide.elements.find((e) => e.id === op.sourceId);
    if (!source || !allowed(ctx.grant, sid, source.id) || !canPaintFormat(source, e!))
      fail('permission_denied', '格式来源未授权或不兼容');
    return reduce({ type: 'elements.patch', patches: [formatPatch(source, e!)] });
  }
  if (id === 'slide.add') {
    s = reduce({ type: 'slide.add' });
    if (op.name) s = editorReducer(s, { type: 'slide.patch', patch: { name: String(op.name) } });
    return s;
  }
  if (id === 'slide.duplicate') return reduce({ type: 'slide.duplicate' });
  if (id === 'slide.move') return reduce({ type: 'slide.move', id: sid, index: Number(op.index) });
  if (id === 'slide.delete') {
    if (state.project.slides.length === 1) fail('invalid_arguments', '不能删除最后一页');
    return reduce({ type: 'slide.remove' });
  }
  if (id === 'slide.update') {
    const { id: _, slideId: __, ...patch } = op;
    return reduce({ type: 'slide.patch', patch });
  }
  if (id === 'element.delete') return reduce({ type: 'elements.delete' });
  if (id === 'animation.update' || id === 'animation.delete') {
    let patches: Patch[];
    try {
      patches = animationEditPatches(slide, [eid!], {
        kind: id === 'animation.delete' ? 'delete' : 'update',
        animationId: op.animationId as string | undefined,
        filter: op.filter as AnimationFilter | undefined,
        patch: op.patch as Partial<AnimationProperties> | undefined,
      });
    } catch (error) {
      fail('invalid_arguments', String(error));
    }
    for (const p of patches)
      if (!allowed(ctx.grant, sid, p.id))
        fail('permission_denied', '删除动画会修改未授权的触发源；请把相关源对象纳入授权');
    return reduce({ type: 'elements.patch', patches });
  }
  if (id === 'element.duplicate') {
    if (!allowed(ctx.grant, sid)) fail('permission_denied', '复制对象需要页面范围');
    return editorReducer(reduce({ type: 'elements.copy' }), { type: 'elements.paste' });
  }
  if (id === 'element.update')
    return reduce({ type: 'elements.patch', patches: [{ ...(op.patch as Patch), id: eid! }] });
  if (id === 'element.add') {
    s = reduce({ type: 'element.insert', kind: String(op.kind) });
    if (op.patch)
      s = editorReducer(s, {
        type: 'elements.patch',
        patches: [{ ...(op.patch as Patch), id: s.selection[0] }],
      });
    return s;
  }
  if (id === 'text.style') {
    if (e?.type !== 'text') fail('invalid_arguments', '局部样式只支持普通文本框');
    if (op.occurrence !== undefined && op.all !== undefined)
      fail('invalid_arguments', 'occurrence 与 all 不能同时提供');
    const clear = op.mode === 'clear',
      style = op.style as TextStyle | undefined;
    if (clear ? style !== undefined : !style || !Object.keys(style).length)
      fail(
        'invalid_arguments',
        clear ? '清除局部格式时不要提供 style' : '请提供至少一项局部文字样式',
      );
    const text = e.props.text ?? '',
      needle = String(op.text),
      hits: number[] = [];
    for (
      let from = 0, index: number;
      (index = text.indexOf(needle, from)) !== -1;
      from = index + needle.length
    )
      hits.push(index);
    if (!hits.length) fail('target_not_found', '文本框中找不到精确文字：' + needle);
    if (hits.length > 1 && op.occurrence === undefined && op.all !== true)
      fail(
        'invalid_arguments',
        `文字“${needle}”出现 ${hits.length} 次，请明确 occurrence 或 all:true；未修改工程`,
      );
    const indices = op.all === true ? hits : [hits[Number(op.occurrence ?? 1) - 1]];
    if (indices.some((i) => i === undefined)) fail('target_not_found', '指定的文字出现次数不存在');
    let offset = 0,
      affected = false;
    const paragraphs = paragraphsOf(e).map((p) => {
      let next = p;
      for (const i of indices) {
        const start = Math.max(0, i - offset),
          end = Math.min(p.text.length, i + needle.length - offset);
        if (start < end) {
          affected = true;
          next = formatText(next, start, end, clear ? null : style!);
        }
      }
      offset += p.text.length + 1;
      return next;
    });
    if (!affected) fail('invalid_arguments', '不能只对段落分隔符设置文字样式');
    return reduce({
      type: 'elements.patch',
      patches: [{ id: eid!, props: paragraphPatch(paragraphs) }],
    });
  }
  if (id === 'animation.set') {
    const bindings = slide.elements
      .flatMap((e) => [...textInteractionsOf(e), ...panoramaAnimationBindings(e)])
      .filter((b) => b.targetId === eid);
    if (bindings.some((b) => b.mode !== 'animation'))
      fail('invalid_arguments', '请先将旧显示/移动交互统一为动画触发器');
    const boundIds = new Set(
      bindings.flatMap(
        (b) =>
          b.animationIds ?? [
            b.animationId!,
            ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
          ],
      ),
    );
    const order =
      Math.max(
        -1,
        ...slide.elements.flatMap((item) => (item.animations ?? []).map((a) => a.order)),
      ) + 1;
    const animation = buildAIAnimation(op, e!, order);
    const animations =
      op.mode === 'append'
        ? [...(e!.animations ?? []), animation]
        : [...(e!.animations ?? []).filter((a) => boundIds.has(a.id)), animation];
    return reduce({ type: 'elements.patch', patches: [{ id: eid!, animations }] });
  }
  if (id === 'interaction.set') {
    const target = slide.elements.find((v) => v.id === op.targetId);
    if (!target) fail('target_not_found', '点击交互目标不存在');
    if (!allowed(ctx.grant, sid, target.id) || target.locked)
      fail('permission_denied', '点击交互目标未授权或已锁定');
    const animated = op.mode === 'animation';
    if (op.custom && !animated) fail('invalid_arguments', 'custom 需要 mode:animation');
    let animations = target.animations;
    let animationId = op.animationId as string | undefined;
    if (animated && !op.sequence) {
      if (Number(!!op.preset) + Number(!!op.custom) + Number(!!op.animationId) !== 1)
        fail('invalid_arguments', '动画触发器必须指定 preset、custom 或 animationId，且只能选一个');
      if (op.preset || op.custom) {
        const a = buildAIAnimation(
          op,
          target,
          Math.max(-1, ...(animations ?? []).map((a) => a.order)) + 1,
        );
        animationId = a.id;
        animations = [...(animations ?? []), a];
      }
    }
    let alternateAnimationId = op.alternateAnimationId as string | undefined;
    if (op.exitPreset) {
      if (
        !animated ||
        alternateAnimationId ||
        !animationPresets.some((a) => a[0] === op.exitPreset && a[2] === 'exit')
      )
        fail(
          'invalid_arguments',
          'exitPreset 需要有效退出预设，不能与 alternateAnimationId 同时使用',
        );
      const exit = makeAnimation(
        String(op.exitPreset),
        target.id,
        Math.max(-1, ...(animations ?? []).map((a) => a.order)) + 1,
      );
      if (op.duration !== undefined) exit.duration = Math.max(100, Number(op.duration));
      animations = [...(animations ?? []), exit];
      alternateAnimationId = exit.id;
    }
    let animationIds: string[] | undefined;
    if (op.sequence) {
      if (
        !animated ||
        op.preset ||
        op.custom ||
        op.animationId ||
        op.exitPreset ||
        op.alternateAnimationId
      )
        fail('invalid_arguments', 'sequence 不能与单动画或退出配对字段混用');
      animationIds = (op.sequence as Record<string, unknown>[]).map((step) => {
        if (Number(!!step.preset) + Number(!!step.custom) + Number(!!step.animationId) !== 1)
          fail('invalid_arguments', '序列每步需要 preset、custom 或 animationId 三选一');
        if (step.animationId) return String(step.animationId);
        const a = buildAIAnimation(
          step,
          target,
          Math.max(-1, ...(animations ?? []).map((a) => a.order)) + 1,
        );
        animations = [...(animations ?? []), a];
        return a.id;
      });
      animationId = animationIds[0];
    } else if (op.completion !== undefined) fail('invalid_arguments', '结束策略需要 sequence');
    const moving = op.mode === 'move';
    if (moving && op.dx === undefined && op.dy === undefined)
      fail('invalid_arguments', '移动交互需要指定 dx 或 dy');
    const behavior = {
      version: 1 as const,
      targetId: target.id,
      mode: op.mode as 'show' | 'toggle' | 'move' | 'animation',
      initialHidden: !moving && !animated,
      ...(op.hotspotId ? { hotspotId: String(op.hotspotId) } : {}),
      ...(animationIds
        ? { animationIds, completion: (op.completion ?? 'stop') as 'stop' | 'restart' }
        : {}),
      ...(animated
        ? { animationId, ...(alternateAnimationId ? { alternateAnimationId } : {}) }
        : {}),
      ...(op.word ? { word: String(op.word), occurrence: Number(op.occurrence ?? 1) } : {}),
      ...(moving
        ? { dx: Number(op.dx ?? 0), dy: Number(op.dy ?? 0), duration: Number(op.duration ?? 500) }
        : {}),
    };
    const existing = op.append === true ? textInteractionsOf(e!) : [];
    const list = [...existing, behavior];
    const fields =
      !moving && !animated && !existing.length && !e!.textInteractions
        ? {
            clickBehavior: {
              ...behavior,
              mode: behavior.mode as 'show' | 'toggle',
              initialHidden: true as const,
            },
            textInteractions: undefined,
          }
        : { clickBehavior: undefined, textInteractions: list };
    const candidate = unifyTextInteractions(
      {
        ...slide,
        elements: slide.elements.map((t) =>
          t.id === eid ? { ...t, ...fields } : t.id === target.id ? { ...t, animations } : t,
        ),
      },
      new Set([target.id]),
    );
    const patches: Patch[] = [];
    for (const t of candidate.elements) {
      const original = slide.elements.find((e) => e.id === t.id)!;
      if (t === original) continue;
      if (!allowed(ctx.grant, sid, t.id) || t.locked)
        fail('permission_denied', '统一动画触发器会修改未授权或锁定对象，请扩大授权或解锁');
      const problem = interactionProblem(t, candidate, state.project);
      if (problem) fail('invalid_arguments', problem);
      patches.push({
        id: t.id,
        clickBehavior: t.clickBehavior,
        textInteractions: t.textInteractions,
        animations: t.animations,
      });
    }
    return reduce({ type: 'elements.patch', patches });
  }
  if (id.startsWith('panorama.')) {
    if (!e || e.type !== 'component' || !isPanorama(definitionFor(s.project, e)))
      fail('invalid_arguments', '目标不是全景组件');
    const tour = resolveComponent(s.project, e!).values.tour as Tour;
    const patch = { ...((op.patch ?? {}) as Record<string, unknown>) };
    if (op.useMarkedPosition) {
      const mark = ctx.grant.panoramaMark;
      if (!mark || mark.elementId !== eid || mark.sceneId !== op.sceneId)
        fail('invalid_arguments', '请先在当前场景点击标记位置');
      patch.yaw = mark!.yaw;
      patch.pitch = mark!.pitch;
    }
    const next = editTour(
      tour,
      {
        action: id.slice(9) as PanoEdit['action'],
        sceneId: op.sceneId as string,
        hotspotId: op.hotspotId as string,
        patch,
        index: op.index as number,
      },
      s.project,
    );
    for (const asset of tourAssets(next))
      if (!tourAssets(tour).includes(asset)) allowedAsset(ctx, asset);
    return component(ctx, s, {
      id: 'component.updateParameters',
      slideId: sid,
      instanceId: eid,
      overrides: { tour: next },
    });
  }
  if (id === 'component.bindActivity') return component(ctx,s,{id,slideId:sid,instanceId:eid,sourceInstanceId:op.sourceInstanceId as string|undefined});
  if (id === 'component.add' || id === 'component.update') {
    if (id === 'component.add' && !inspect(ctx).components.some((c) => c.id === op.definitionId))
      fail('permission_denied', '组件定义不在当前可用目录中');
    const entry =
      id === 'component.add'
        ? catalog(state.project).find((c) => c.id === op.definitionId)
        : undefined;
    if (id === 'component.add' && !entry) fail('target_not_found', '组件定义不存在');
    if (id === 'component.update' && e?.type !== 'component')
      fail('invalid_arguments', '目标不是组件');
    const d = entry?.definition ?? definitionFor(state.project, e!);
    const overrides = (op.overrides ?? {}) as Record<string, unknown>;
    if (entry)
      for (const parameter of d.parameters)
        if (['image', 'media'].includes(parameter.type)) {
          const value = Object.hasOwn(overrides, parameter.key)
            ? overrides[parameter.key]
            : parameter.default;
          if (
            value &&
            ctx.grant.bindings.some(
              (b) => b.assetId === value && ['excluded', 'reference-only'].includes(b.policy),
            )
          )
            fail('permission_denied', '组件默认图片属于禁止嵌入资源');
        }
    if (
      ctx.grant.scope.kind === 'parameter' &&
      Object.keys(overrides).some((k) => k !== ctx.grant.scope.parameterKey)
    )
      fail('permission_denied', '参数超出授权');
    for (const [key, value] of Object.entries(overrides))
      if (d.parameters.find((p) => p.key === key)?.type === 'panoramaTour')
        for (const asset of tourAssets(value as Tour)) allowedAsset(ctx, asset);
    for (const [key, value] of Object.entries(overrides))
      if (['image', 'media'].includes(d.parameters.find((p) => p.key === key)?.type ?? '') && value)
        allowedAsset(ctx, String(value));
    return component(ctx, s, {
      id: entry ? 'component.instantiate' : 'component.updateParameters',
      slideId: sid,
      ...(entry ? { definition: entry.definition, assets: entry.assets } : { instanceId: eid }),
      overrides,
    });
  }
  if (id === 'asset.assign') {
    const assetId = String(op.assetId);
    allowedAsset(ctx, assetId);
    const src = s.project.assets[assetId],
      kind = resourceKind(src);
    if (!['image', 'audio', 'video', 'font', 'other'].includes(kind))
      fail('unsupported_media', '不支持绑定此资源格式');
    if (op.parameterKey) {
      if (
        e?.type !== 'component' ||
        kind !== 'image' ||
        definitionFor(s.project, e).parameters.find((v) => v.key === op.parameterKey)?.type !==
          'image'
      )
        fail('resource_type_mismatch', '参数与资源不匹配');
      if (ctx.grant.scope.kind === 'parameter' && op.parameterKey !== ctx.grant.scope.parameterKey)
        fail('permission_denied', '参数超出授权');
      return component(ctx, s, {
        id: 'component.updateParameters',
        slideId: sid,
        instanceId: eid,
        overrides: { [String(op.parameterKey)]: assetId },
      });
    }
    if (ctx.grant.scope.kind === 'parameter') fail('permission_denied', '需要指定参数');
    if (e) {
      if (e.type !== kind) fail('resource_type_mismatch', '资源与对象类型不匹配');
      return reduce({
        type: 'elements.patch',
        patches: [
          {
            id: e.id,
            props: {
              src,
              assetId,
              ...(kind === 'image'
                ? {
                    fit: 'contain' as const,
                    crop: undefined,
                    sourceWidth: undefined,
                    sourceHeight: undefined,
                  }
                : {}),
            },
          },
        ],
      });
    }
    return {
      ...s,
      project: applyResource(
        s.project,
        { kind: 'insert', src, name: resourceLabel(s.project, assetId), slideId: sid },
        s.clipboard,
      ),
    };
  }
  return fail('unsupported_capability', '命令未实现');
}
function diff(before: Project, after: Project): Change[] {
  const changes: Change[] = [];
  if (JSON.stringify(before.variables) !== JSON.stringify(after.variables))
    changes.push({
      slideId: 'project-variables',
      kind: 'update',
      before: before.variables,
      after: after.variables,
    });
  if (JSON.stringify(before.canvas) !== JSON.stringify(after.canvas))
    changes.push({
      slideId: 'project-canvas',
      kind: 'update',
      before: before.canvas,
      after: after.canvas,
    });
  for (const sid of new Set([...before.slides, ...after.slides].map((s) => s.id))) {
    const a = before.slides.find((s) => s.id === sid),
      b = after.slides.find((s) => s.id === sid);
    const meta = (s: typeof a) => {
      if (!s) return s;
      const { elements, ...data } = s;
      return data;
    };
    if (!a || !b || JSON.stringify(meta(a)) !== JSON.stringify(meta(b)))
      changes.push({
        slideId: sid,
        kind: !a ? 'create' : !b ? 'delete' : 'update',
        before: meta(a),
        after: meta(b),
      });
    for (const eid of new Set([...(a?.elements ?? []), ...(b?.elements ?? [])].map((e) => e.id))) {
      const x = a?.elements.find((e) => e.id === eid),
        y = b?.elements.find((e) => e.id === eid);
      if (JSON.stringify(x && elementData(x)) !== JSON.stringify(y && elementData(y)))
        changes.push({
          slideId: sid,
          elementId: eid,
          kind: !x ? 'create' : !y ? 'delete' : 'update',
          before: x && elementData(x),
          after: y && elementData(y),
        });
    }
  }
  if (before.slides.map((s) => s.id).join() !== after.slides.map((s) => s.id).join())
    changes.push({
      slideId: 'page-order',
      kind: 'update',
      before: before.slides.map((s) => s.id),
      after: after.slides.map((s) => s.id),
    });
  return changes;
}
export function preview(input: PlanInput, ctx: Context) {
  check(ctx, 'edit');
  validatePlan(input);
  validateBindings(ctx);
  if (input.expectedRevision !== ctx.revision) fail('stale_revision', '工程已改变，请重新生成计划');
  let next = { ...ctx.state, project: structuredClone(ctx.state.project) };
  const refs = new Map<string, string>();
  const summaries = new Map<string, string>();
  const aliasName = (value: string) => {
    const text = value.trim();
    const match =
      /^\$(?:ref:([A-Za-z][A-Za-z0-9_-]*)|\{([A-Za-z][A-Za-z0-9_-]*)\}|([A-Za-z][A-Za-z0-9_-]*))(?:\.id)?$/.exec(
        text,
      );
    return match?.[1] ?? match?.[2] ?? match?.[3] ?? text;
  };
  for (const [index, raw] of input.operations.entries()) {
    const op = { ...raw };
    for (const key of ['elementId', 'targetId', 'sourceId', 'animationId']) {
      if (typeof op[key] === 'string') {
        const value = op[key].trim();
        // Accept only unambiguous spellings of an explicitly declared alias.
        // Never infer a target from its name, position, or the last selection.
        const alias = aliasName(value);
        const real = next.project.slides.flatMap((s) => s.elements).some((e) => e.id === value);
        if (real) op[key] = value;
        else if (refs.has(alias)) op[key] = refs.get(alias)!;
        else if (value.startsWith('$'))
          fail(
            'invalid_reference',
            `第 ${index + 1} 项 ${op.id} 的 ${key} 引用 ${value} 未定义。已创建别名：${[...refs.keys()].join('、') || '无'}。请先在 element.add 或插入媒体的 asset.assign 中用 ref 声明别名，再使用 $别名；未修改工程。`,
          );
      }
    }
    if (op.ref) op.ref = aliasName(String(op.ref));
    if (Array.isArray(op.elementIds))
      op.elementIds = op.elementIds.map((value) => {
        const text = String(value).trim(),
          alias = aliasName(text);
        if (next.project.slides.some((s) => s.elements.some((e) => e.id === text))) return text;
        if (refs.has(alias)) return refs.get(alias)!;
        if (text.startsWith('$')) fail('invalid_reference', '批量对象引用未定义：' + text);
        return text;
      });
    if (
      op.ref &&
      (refs.has(String(op.ref)) || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(String(op.ref)))
    )
      fail('invalid_arguments', '对象 ref 必须唯一且使用字母、数字、下划线或连字符');
    if (op.ref && op.id === 'asset.assign' && (op.elementId || op.parameterKey))
      fail(
        'invalid_reference',
        'asset.assign 的 ref 只能用于插入新媒体，不能用于替换或组件参数；未修改工程',
      );
    if (op.patch || op.sequences) {
      const resolveNested = (v: any): any =>
        Array.isArray(v)
          ? v.map(resolveNested)
          : v && typeof v === 'object'
            ? Object.fromEntries(
                Object.entries(v).map(([k, x]) => [
                  k,
                  typeof x === 'string' &&
                  ['targetId', 'sourceId', 'animationId', 'pathId', 'from', 'to'].includes(k) &&
                  x.startsWith('$')
                    ? (refs.get(aliasName(x)) ??
                      fail('invalid_reference', '嵌套对象引用不存在：' + x))
                    : k === 'animationIds' && Array.isArray(x)
                      ? x.map((id) =>
                          typeof id === 'string' && id.startsWith('$')
                            ? (refs.get(aliasName(id)) ??
                              fail('invalid_reference', '动画引用不存在：' + id))
                            : id,
                        )
                      : resolveNested(x),
                ]),
              )
            : v;
      if (op.patch) op.patch = resolveNested(op.patch);
      if (op.sequences) op.sequences = resolveNested(op.sequences);
    }
    const beforeIds = op.ref
      ? new Set(
          next.project.slides.flatMap((s) =>
            s.elements.flatMap((e) =>
              op.id === 'animation.set' ? (e.animations ?? []).map((a) => a.id) : [e.id],
            ),
          ),
        )
      : undefined;
    next = operate(ctx, next, op);
    if (op.id === 'animation.update' || op.id === 'animation.delete') {
      const note = `${op.id === 'animation.delete' ? '删除动画（保留对象）' : '修改动画属性'}：${op.animationId ?? op.filter}${op.patch ? '；' + JSON.stringify(op.patch) : ''}`;
      for (const id of (op.elementIds as string[] | undefined) ?? [String(op.elementId)])
        summaries.set(id, [summaries.get(id), note].filter(Boolean).join('；'));
    }
    if (op.id === 'text.style') {
      const labels: Record<string, string> = {
        fontFamily: '字体',
        fontSize: '字号',
        color: '颜色',
        bold: '加粗',
        italic: '斜体',
        underline: '下划线',
      };
      const values =
        op.mode === 'clear'
          ? '清除局部格式'
          : Object.entries((op.style ?? {}) as object)
              .map(([k, v]) => `${labels[k]}=${typeof v === 'boolean' ? (v ? '是' : '否') : v}`)
              .join('、');
      const note = `局部文字“${op.text}”${op.all === true ? '（全部匹配）' : op.occurrence ? `（第 ${op.occurrence} 处）` : ''}：${values}`;
      summaries.set(
        String(op.elementId),
        [summaries.get(String(op.elementId)), note].filter(Boolean).join('；'),
      );
    }
    if (op.id === 'interaction.set') {
      const note = `点击“${op.word ?? '整个文本框'}”：播放目标动画：${op.mode === 'animation' ? (op.preset ?? (op.custom ? '自定义动画' : op.animationId)) : op.mode === 'move' ? `位移（${op.dx ?? 0}, ${op.dy ?? 0}）` : op.mode === 'toggle' ? '出现/消失切换' : '出现'}${op.exitPreset || op.alternateAnimationId ? '，再次点击播放退出动画' : ''}${op.append ? '（保留已有交互）' : ''}`;
      summaries.set(
        String(op.elementId),
        [summaries.get(String(op.elementId)), note].filter(Boolean).join('；'),
      );
    }
    if (op.ref) {
      const created = next.project.slides
        .flatMap((s) =>
          s.elements.flatMap((e) =>
            op.id === 'animation.set'
              ? (e.animations ?? []).map((a) => ({ id: a.id }))
              : [{ id: e.id }],
          ),
        )
        .filter((e) => !beforeIds!.has(e.id));
      if (created.length !== 1)
        fail('invalid_reference', '声明 ref 的操作必须恰好创建一个对象；未修改工程');
      refs.set(String(op.ref), created[0].id);
    }
  }
  assertProject(next.project);
  const previousMediaProblems = new Set(mediaEndProblems(ctx.state.project));
  const newMediaProblem = mediaEndProblems(next.project).find((p) => !previousMediaProblems.has(p));
  if (newMediaProblem) fail('invalid_arguments', newMediaProblem);
  const changes = diff(ctx.state.project, next.project);
  for (const c of changes)
    if (!allowed(ctx.grant, c.slideId, c.elementId))
      fail('permission_denied', '操作会连带改变范围外对象，请调整计划');
  for (const c of changes.filter((c) => c.elementId && c.kind !== 'delete')) {
    const before = ctx.state.project.slides
      .find((s) => s.id === c.slideId)
      ?.elements.find((e) => e.id === c.elementId);
    const after = next.project.slides
      .find((s) => s.id === c.slideId)!
      .elements.find((e) => e.id === c.elementId)!;
    const old = before ? assetReferences(ctx.state.project, before) : [];
    for (const id of assetReferences(next.project, after))
      if (
        !old.includes(id) &&
        ctx.grant.bindings.some(
          (b) => b.assetId === id && ['excluded', 'reference-only'].includes(b.policy),
        )
      )
        fail('permission_denied', '不能通过复制或组件默认值使用排除资源');
  }
  for (const b of ctx.grant.bindings.filter((b) => b.policy === 'required')) {
    const es = next.project.slides.find((s) => s.id === b.slideId)?.elements ?? [];
    const used = es.some(
      (e) =>
        (!b.elementId || e.id === b.elementId) &&
        (b.sceneId
          ? (() => {
              if (e.type !== 'component') return false;
              const scene = (resolveComponent(next.project, e).values.tour as Tour)?.scenes.find(
                (s) => s.id === b.sceneId,
              );
              return b.hotspotId
                ? (() => {
                    const h = scene?.hotspots.find((h) => h.id === b.hotspotId);
                    return (
                      !!h && [h.assetId, h.iconAssetId, h.narrationAssetId].includes(b.assetId)
                    );
                  })()
                : scene?.assetId === b.assetId;
            })()
          : b.parameterKey
            ? (e.props.component as any)?.overrides?.[b.parameterKey] === b.assetId
            : b.usage === 'insert' && !b.elementId
              ? assetReferences(next.project, e).includes(b.assetId)
              : e.props.assetId === b.assetId),
    );
    if (!used)
      fail(
        'binding_conflict',
        `计划未在指定目标使用必须资源：${resourceLabel(next.project, b.assetId)}（页面：${next.project.slides.find((s) => s.id === b.slideId)?.name ?? '指定页面'}${b.sceneId ? '；指定全景场景' : ''}${b.hotspotId ? '；指定热点' : ''}）。请检查资源用途与目标绑定。`,
      );
  }
  const visibleChanges =
    ctx.grant.scope.kind === 'parameter' || ctx.grant.scope.panoramaSceneId
      ? changes.map((c) => ({
          ...c,
          before: inspect(ctx)
            .slides.flatMap((s) => s.elements)
            .find((e) => e.id === c.elementId),
          after: inspect({ ...ctx, state: next })
            .slides.flatMap((s) => s.elements)
            .find((e) => e.id === c.elementId),
        }))
      : changes;
  return {
    next,
    changes: visibleChanges.map((c) => ({ ...c, summary: summaries.get(c.elementId ?? '') })),
    requiresDelete: input.operations.some((o) => o.id.endsWith('.delete')),
  };
}

// Only the trusted UI can approve plans. Tool callers can propose and apply an already
// approved plan, but cannot manufacture a project snapshot or approve their own request.
export class PlanSession {
  private plans = new Map<
    string,
    {
      base: Project;
      revision: number;
      sessionId: string;
      grant: string;
      selection: string;
      commandIds: string[];
      value: ReturnType<typeof preview>;
      approved: boolean;
    }
  >();
  private results = new Map<
    string,
    { planId: string; result: { operationId: string; revision: number; affectedIds: string[] } }
  >();
  readonly audit: {
    time: string;
    requestId: string;
    commandIds: string[];
    code: string;
    durationMs: number;
  }[] = [];
  clear() {
    this.plans.clear();
    this.results.clear();
    this.audit.length = 0;
  }
  propose(input: PlanInput, ctx: Context) {
    const value = preview(input, ctx),
      id = crypto.randomUUID();
    if (this.plans.size >= 20) this.plans.delete(this.plans.keys().next().value!);
    this.plans.set(id, {
      base: ctx.state.project,
      revision: ctx.revision,
      sessionId: ctx.sessionId,
      grant: JSON.stringify(ctx.grant),
      selection: JSON.stringify([ctx.state.slideId, ctx.state.selection]),
      commandIds: input.operations.map((o) => o.id),
      value,
      approved: false,
    });
    return { planId: id, changes: value.changes, requiresDelete: value.requiresDelete };
  }
  approve(id: string, ctx: Context, deleteConfirmed = false) {
    const p = this.valid(id, ctx);
    if (p.value.requiresDelete && !deleteConfirmed)
      fail('requires_confirmation', '需要额外批准删除');
    p.approved = true;
  }
  cancel(id: string) {
    this.plans.delete(id);
  }
  private valid(id: string, ctx: Context) {
    check(ctx, 'edit');
    const p = this.plans.get(id);
    if (!p) fail('target_not_found', '计划不存在或已取消');
    if (
      p.base !== ctx.state.project ||
      p.revision !== ctx.revision ||
      p.sessionId !== ctx.sessionId ||
      p.grant !== JSON.stringify(ctx.grant) ||
      p.selection !== JSON.stringify([ctx.state.slideId, ctx.state.selection])
    )
      fail('stale_revision', '工程或授权目标已改变，请重新预览');
    return p;
  }
  apply(id: string, requestId: string, ctx: Context, commit: (project: Project) => number) {
    check(ctx, 'edit');
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(requestId))
      fail('invalid_arguments', 'requestId 无效');
    const previous = this.results.get(requestId);
    if (previous) {
      if (previous.planId !== id) fail('invalid_arguments', 'requestId 已用于其他计划');
      return previous.result;
    }
    const p = this.valid(id, ctx);
    if (!p.approved) fail('requires_confirmation', '请在编辑器批准此计划');
    if (this.results.size >= 1000) fail('session_limit', '此会话操作过多，请关闭并重新授权');
    const start = performance.now();
    const revision = commit(p.value.next.project);
    this.audit.push({
      time: new Date().toISOString(),
      requestId,
      commandIds: p.commandIds,
      code: 'ok',
      durationMs: performance.now() - start,
    });
    if (this.audit.length > 100) this.audit.shift();
    const result = {
      operationId: requestId,
      revision,
      affectedIds: p.value.changes.map((c) => c.elementId ?? c.slideId),
    };
    this.results.set(requestId, { planId: id, result });
    this.plans.delete(id);
    return result;
  }
}
