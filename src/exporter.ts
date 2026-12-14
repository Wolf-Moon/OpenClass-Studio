import {fidelityOrigins} from './htmlImport/externalOrigins.js';
import {mountPopupChrome,popupChromeCSS} from './popupChrome.js';
import {popupUICSS} from './commonUI.js';
import { skinMediaMarkup } from './appearanceSkin.js';
import { classroomCSS, classroomScript } from './network/exportClassroom.js';
import {collectionSpec} from './components/collection.js';
import { pathWorldPoints } from './outline.js';
import { imageFeatherStyle } from './imageEffects.js';
import { playbackDataScript } from './dataWidgets/playback.js';
import { dataMarkup } from './dataWidgets/render.js';
import {
  declaredAssetIds,
  definitionAssetIds,
  resourceParameterValues,
} from './components/resourceReferences.js';
import { componentTypography } from './componentTypography.js';
import { voskJS } from './teaching/vendor/vosk.js';
import { resolveComponent } from './components/resolve.js';
import { panoramaJS, panoramaCSS } from './panorama/vendor.js';
import { isPanorama, tourAssets, type Tour } from './panorama/model.js';
import type { Hotspot } from './components/model.js';
import { fontCSS } from './resources.js';
import { wrapTextMarkup } from './textLayout.js';
import { outlineStyle, isPolygonShape, polygonShapeMarkup } from './outline.js';
import { KNOWN_ELEMENT_TYPES, type CanvasElement, type Project } from './model.js';
import { elementStyle, escapeHTML, linearShapeMarkup, sceneCSS } from './render.js';
import { assertProject } from './projectValidation.js';
import { imageStyle } from './imageCrop.js';
import { paragraphMarkup, paragraphsOf } from './paragraphs.js';
import { effectiveAction, exportProblems } from './actions.js';
import { cssText } from './render.js';
import { runtimeCSS, runtimeScript } from './runtime.js';

// Explicit visual metadata only: never serialize resource payloads, component settings or URLs.
function aiObjectMetadata(e: CanvasElement): string {
  const keys = ['fill', 'stroke', 'strokeWidth', 'color', 'fontFamily', 'fontSize',
    'bold', 'italic', 'underline', 'align', 'verticalAlign', 'lineHeight',
    'padding', 'textPadding', 'gradient', 'shadow', 'borderRadius', 'radius',
    'fit', 'crop', 'flipX', 'flipY', 'shape', 'outline', 'paragraphs',
    'textLayout', 'cornerRadius', 'linePattern', 'outlineOnly', 'dashed', 'controlStyle'];
  const props = e.props as Record<string, unknown>;
  return ' data-ai-object="' + escapeHTML(JSON.stringify({
    name: e.name ?? e.type,
    geometry: { x: e.x, y: e.y, width: e.width, height: e.height, rotation: e.rotation, zIndex: e.zIndex },
    style: Object.fromEntries(keys.filter(k => props[k] !== undefined).map(k => [k, props[k]])),
  })) + '"';
}

function objectMarkup(e: CanvasElement, resources: Map<string, number>, project?: Project): string {
  const appearance = e.props.componentAppearance ?? (e.type === 'component' ? (project?.componentDefinitions as Record<string, import('./components/model').ComponentDefinition> | undefined)?.[(e.props.component as any)?.definitionId]?.defaultAppearance : undefined);
  if (appearance?.surface) e = { ...e, props: { ...e.props, appearanceSkin: appearance.surface } };
  const skin = e.props.appearanceSkin;
  const skinSource = skin?.media ? project?.assets[skin.media.assetId] : undefined;
  if (skin?.media && (!skinSource || !/^data:(image|video)\//.test(skinSource))) throw Error('组件装饰需要有效的图片或视频资源');
  if (skinSource && !resources.has(skinSource)) resources.set(skinSource, resources.size);
  const skinMarkup = skinMediaMarkup(skin, skinSource, skinSource ? resources.get(skinSource) : undefined);
  let endAttribute = e.props.initiallyHidden ? ' data-initial-hidden="true"' : '';
  for (const [attribute, config] of [
    ['data-media-end', e.mediaEnd],
    ['data-drop-actions', e.dropActions],
    ['data-event-actions', e.eventActions],
  ] as const) {
    if (!config) continue;
    const convert = (a: import('./mediaEnd.js').MediaEndAction) => {
      if (a.type !== 'media') return a;
      const src = project!.assets[a.assetId];
      if (!resources.has(src)) resources.set(src, resources.size);
      return { ...a, resource: resources.get(src) };
    };
    const actions = config.actions.map(convert),
      rounds = config.rounds?.map((r) => r.map(convert));
    endAttribute +=
      ' ' + attribute + '="' + escapeHTML(JSON.stringify({ ...config, actions, rounds })) + '"';
  }
  if (e.eventBindings?.length) {
    const convert = (a: import('./mediaEnd.js').MediaEndAction) => {
      if (a.type !== 'media') return a;
      const src = project!.assets[a.assetId];
      if (!resources.has(src)) resources.set(src, resources.size);
      return { ...a, resource: resources.get(src) };
    };
    endAttribute +=
      ' data-event-bindings="' +
      escapeHTML(
        JSON.stringify(
          e.eventBindings.map((c) => ({
            ...c,
            actions: c.actions.map(convert),
            rounds: c.rounds?.map((r) => r.map(convert)),
          })),
        ),
      ) +
      '"';
  }
  if (e.type === 'component') {
    if (!project) throw Error('组件缺少工程上下文');
    const { definition: d, elements, values } = resolveComponent(project, e, undefined, true);
    const responsive = isPanorama(d) || (elements.length === 1 && elements[0].type === 'teaching');
    const contentScale = Math.min(e.width / d.size.width, e.height / d.size.height);
    if (elements.length === 1 && elements[0].type === 'teaching')
      Object.assign(elements[0], { x: 0, y: 0, width: e.width, height: e.height });
    const runtimeElements = structuredClone(elements);
    const panoramaResources: Record<string, number> = {};
    for (const id of new Set([
      ...definitionAssetIds(d),
      ...declaredAssetIds(resourceParameterValues(d, values)),
      ...(isPanorama(d) ? tourAssets(values.tour as Tour) : []),
    ])) {
      const src = project.assets[id];
      if (!resources.has(src)) resources.set(src, resources.size);
      panoramaResources[id] = resources.get(src)!;
    }
    const children = elements
      .map((child) => {
        const local = child.id;
        child.id = e.id + '--' + local;
        child.animations = child.animations?.map((a) => ({ ...a, targetId: child.id }));
        return objectMarkup(child, resources, project).replace(
          'class="object"',
          'class="object" data-local="' + escapeHTML(local) + '"',
        );
      })
      .join('');
    const points = d.hotspot
      ? (values[d.hotspot.parameter] as Hotspot[])
          .map(
            (h) =>
              '<button type="button" data-hotspot="' +
              escapeHTML(JSON.stringify(h)) +
              '" style="position:absolute;left:' +
              h.x * d.size.width +
              'px;top:' +
              h.y * d.size.height +
              'px;transform:translate(-50%,-50%);border-radius:20px;padding:8px;background:#315fcb;color:white;z-index:999;' +
              escapeHTML(cssText(componentTypography(e.props.componentTextStyles?.$hotspot))) +
              '">' +
              escapeHTML(h.label) +
              '</button>',
          )
          .join('')
      : '';
    const config = escapeHTML(
      JSON.stringify({
        definition: { ...d, elements: runtimeElements },
        sharedActivity: e.props.sharedActivity,
        ...(d.requiredCapabilities?.includes('network.htmlProjection.v1') && (values.widget as any)?.assetId && project.assets[(values.widget as any).assetId] ? {projectionResource:(()=>{const src=project.assets[(values.widget as any).assetId];if(!resources.has(src))resources.set(src,resources.size);return resources.get(src)})()} : {}),
        collection: collectionSpec(d),
        studentTask: collectionSpec(d) ?? collectionSpec({...d, collection: undefined}),
        values,
        panoramaResources,
        ...(d.requiredCapabilities?.includes('network.stickyWall.v1') && typeof values.backgroundImage==='string' && project.assets[values.backgroundImage] ? {stickyResource:(()=>{const src=project.assets[values.backgroundImage as string];if(!resources.has(src))resources.set(src,resources.size);return resources.get(src)})()} : {}),
        ...(d.requiredCapabilities?.includes('network.scratch.v1') && typeof values.starter==='string' && project.assets[values.starter] ? {scratchResource:(()=>{const src=project.assets[values.starter as string];if(!resources.has(src))resources.set(src,resources.size);return resources.get(src)})()} : {}),
      }),
    );
    return (
      '<div class="object" data-type="component" data-object="' +
      escapeHTML(e.id) +
      '" data-morph="' + escapeHTML(e.morphId ?? e.id) + '"' +
      endAttribute + aiObjectMetadata(e) +
      ' data-base="' +
      escapeHTML(JSON.stringify({ x: e.x, y: e.y, rotation: e.rotation, opacity: e.opacity })) +
      '" data-animations="' +
      escapeHTML(JSON.stringify(e.animations ?? [])) +
      '" data-step="' +
      (e.reveal?.step ?? 0) +
      '" data-effect="' +
      (e.reveal?.effect ?? 'appear') +
      '" data-reveal-duration="' +
      (e.reveal?.duration ?? 300) +
      '"' +
      (e.textInteractions
        ? ' data-click-behavior="' + escapeHTML(JSON.stringify(e.textInteractions)) + '"'
        : '') +
      ' data-component="' +
      config +
      '" style="' +
      escapeHTML(
        cssText({
          ...elementStyle(e),
          ...(e.props.initiallyHidden || e.teachingState?.initiallyHidden
            ? { visibility: 'hidden' }
            : {}),
        }),
      ) +
      '">' + skinMarkup + '<div style="position:relative;width:' +
      (responsive ? e.width : d.size.width) +
      'px;height:' +
      (responsive ? e.height : d.size.height) +
      'px;left:' +
      (responsive ? 0 : (e.width - d.size.width * contentScale) / 2) +
      'px;top:' +
      (responsive ? 0 : (e.height - d.size.height * contentScale) / 2) +
      'px;transform-origin:0 0;transform:scale(' +
      (responsive ? 1 : contentScale) +
      ',' +
      (responsive ? 1 : contentScale) +
      ')">' +
      children +
      (isPanorama(d)
        ? '<div data-panorama-host style="width:100%;height:100%;position:absolute;inset:0"></div>'
        : '') +
      points +
      '<div data-hotspot-popup hidden style="position:absolute;left:15px;bottom:15px;background:white;color:#17233d;padding:16px;z-index:1000;max-width:90%;font:24px Arial;white-space:pre-wrap;' +
      escapeHTML(cssText(componentTypography(e.props.componentTextStyles?.$popup))) +
      '"></div></div></div>'
    );
  }
  if (!KNOWN_ELEMENT_TYPES.includes(e.type))
    throw Error(`无法导出未知对象类型 ${e.type}；工程数据仍可保存`);
  // Keep initially hidden teaching objects hidden even before scripts/transition finish.
  const styles = Object.entries({
    ...elementStyle(e),
    ...(e.props.presentationPointerEvents === 'none' ? {pointerEvents:'none'} : {}),
    ...(e.teachingState?.initiallyHidden || e.props.initiallyHidden
      ? { visibility: 'hidden' }
      : {}),
  })
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const name = key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
      const unit =
        typeof value === 'number' && !['opacity', 'zIndex', 'fontWeight'].includes(key) ? 'px' : '';
      return `${name}:${value}${unit}`;
    })
    .join(';');
  if (['image', 'audio', 'video'].includes(e.type) && !resources.has(e.props.src!))
    resources.set(e.props.src!, resources.size);
  const widget = e.props.teachingWidget;
  let widgetResource: number | undefined;
  if (e.type === 'teaching' && widget?.assetId && project) {
    const src = project.assets[widget.assetId];
    if (!resources.has(src)) resources.set(src, resources.size);
    widgetResource = resources.get(src);
  }
  const bridgeResources: Record<string, number> = {};
  for (const id of new Set([...(widget?.assetReferences ?? []), ...declaredAssetIds(widget?.appearance)])) {
    const src = project?.assets[id];
    if (src) {
      if (!resources.has(src)) resources.set(src, resources.size);
      bridgeResources[id] = resources.get(src)!;
    }
  }
  let speechResource: number | undefined;
  if (widget?.speechModelAssetId && project) {
    const src = project.assets[widget.speechModelAssetId];
    if (!resources.has(src)) resources.set(src, resources.size);
    speechResource = resources.get(src);
  }
  const widgetAttribute =
    e.type === 'teaching'
      ? ` data-teaching-widget="${escapeHTML(JSON.stringify({ widget, resource: widgetResource, speechResource, bridgeResources }))}"`
      : '';
  let fillMarkup = '';
  if (e.props.imageFill && project) {
    const src = project.assets[e.props.imageFill.assetId];
    if (!resources.has(src)) resources.set(src, resources.size);
    fillMarkup = `<div data-image-fill style="${escapeHTML(cssText({ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', ...outlineStyle(e) }))}"><img alt="" data-resource="${resources.get(src)}" style="width:100%;height:100%;object-fit:${e.props.imageFill.fit === 'stretch' ? 'fill' : e.props.imageFill.fit}"></div>`;
  }
  const content =
    e.type === 'teaching' && widget && ['table', 'chart'].includes(widget.kind)
      ? dataMarkup(widget, project, (a) => {
          if (a.type !== 'media') return a;
          const src = project!.assets[a.assetId];
          if (!resources.has(src)) resources.set(src, resources.size);
          return { ...a, resource: resources.get(src) };
        })
      : e.type === 'audio' || e.type === 'video'
        ? `<div class="media-content" style="${escapeHTML(cssText(outlineStyle(e)))}">${e.type === 'video' && e.props.showVideoCaption === false ? '' : `<div class="media-caption">${escapeHTML(e.name ?? (e.type === 'audio' ? '音频' : '视频'))}</div>`}<${e.type} ${e.type==='video' ? `style="object-fit:${e.props.fit==='stretch'?'fill':e.props.fit==='cover'?'cover':'contain'}"` : ''} ${e.props.mediaControls==='hidden'?'':'controls'} data-background-audio="${e.type === 'audio' && !!e.props.backgroundAudio}" data-background-auto="${!!e.props.backgroundAudio?.autoStart}" data-segment="${escapeHTML(JSON.stringify(e.props.mediaSegment ?? null))}" data-volume="${e.props.mediaVolume??1}" data-playback-rate="${e.props.mediaPlaybackRate??1}" data-controls="${e.props.mediaControls ?? 'hover'}" preload="metadata" data-resource="${resources.get(e.props.src!)}"></${e.type}></div>${(e.props.outline && e.props.outline.type!=='rectangle') || e.props.cornerRadius ? '<button class="media-crop-toggle" hidden aria-label="播放或暂停媒体" title="播放或暂停媒体">播放 / 暂停</button>' : ''}`
        : e.type === 'image'
          ? `<div class="image-window" style="${escapeHTML(cssText({ ...outlineStyle(e), ...imageFeatherStyle(e.props.imageEffects) }))}"><img alt="" style="${escapeHTML(cssText(imageStyle(e)))}" data-resource="${resources.get(e.props.src!)}"></div>`
          : e.type === 'text'
            ? wrapTextMarkup(
                e,
                e.props.paragraphs || e.props.legacyTextLayout === false
                  ? paragraphMarkup(paragraphsOf(e), e.props.underline)
                  : e.animations?.some(a=>a?.textEffect)
                    ? '<span data-paragraph-text>'+escapeHTML(e.props.text ?? '')+'</span>'
                    : escapeHTML(e.props.text ?? ''),
              )
            : isPolygonShape(e)
              ? `<span class="shape-art">${polygonShapeMarkup(e)}</span>`
              : e.type === 'line' || e.type === 'arrow'
                ? `<span class="shape-art">${linearShapeMarkup(e)}</span>`
                : '';
  let action: any = effectiveAction(e);
  if (action?.type === 'media') {
    const src = project!.assets[action.assetId];
    if (!resources.has(src)) resources.set(src, resources.size);
    action = { ...action, resource: resources.get(src) };
  }
  const clickBehavior =
    (e.textInteractions ?? e.clickBehavior)
      ? ` data-click-behavior="${escapeHTML(JSON.stringify(e.textInteractions ?? e.clickBehavior))}"`
      : '';
  const interactive =
    action && action.type !== 'none'
      ? ` role="button" tabindex="0" aria-label="${escapeHTML(e.name ?? e.props.text?.slice(0, 80) ?? '课件动作')}" data-action="${escapeHTML(JSON.stringify(action))}"`
      : '';
  return `<div class="object" data-object="${escapeHTML(e.id)}" data-morph="${escapeHTML(e.morphId ?? e.id)}" data-name="${escapeHTML(e.name ?? e.type)}"${aiObjectMetadata(e)} data-base="${escapeHTML(JSON.stringify({ x: e.x, y: e.y, rotation: e.rotation, opacity: e.opacity }))}" data-animations="${escapeHTML(JSON.stringify(e.animations ?? []))}" data-type="${e.type}" data-step="${e.visible ? (e.reveal?.step ?? 0) : 0}" data-effect="${e.reveal?.effect ?? 'appear'}" data-reveal-duration="${e.reveal?.duration ?? 300}"${interactive}${clickBehavior}${widgetAttribute}${endAttribute}${e.props.variableText ? ' data-variable-text="' + escapeHTML(e.props.variableText) + '"' : ''} style="${escapeHTML(styles)}">${skinMarkup}${fillMarkup}${content}</div>`;
}

/** Complete deck by default. Optional slideId is retained for isolated rendering/tests. */
export function exportHTML(
  project: Project,
  slideId?: string,
  options?: { startSlideId?: string },
): string {
  assertProject(project);
  const problems = exportProblems(project);
  if (problems.errors.length) throw Error(problems.errors.join('；'));
  const slides = slideId ? project.slides.filter((s) => s.id === slideId) : project.slides;
  if (!slides.length) throw Error('导出页面不存在');
  const { width, height } = project.canvas;
  // Only referenced resources are exported. Equal image contents share one payload across pages.
  const resources = new Map<string, number>();
  function renderSlide(slide: Project['slides'][number], index: number, resources: Map<string,number>) {
    const popupResource = (a: any) => {
      if (a?.assetId && project.assets[a.assetId]) {
        const src = project.assets[a.assetId];
        if (!resources.has(src)) resources.set(src, resources.size);
        return { ...a, resource: resources.get(src) };
      }
      return a;
    };
    const backgroundMarkup = (slide: Project['slides'][number]) => {
      if (!slide.backgroundImage) return '';
      const src = project.assets[slide.backgroundImage.assetId];
      if (!resources.has(src)) resources.set(src, resources.size);
      return `<img class="page-background" alt="" data-resource="${resources.get(src)}" style="object-fit:${slide.backgroundImage.fit}">`;
    };
    return `<section class="scene" tabindex="-1" data-slide="${escapeHTML(slide.id)}" data-sequences="${escapeHTML(JSON.stringify(slide.sequences ?? null))}" data-variables="${escapeHTML(JSON.stringify(slide.variables ?? []))}" data-teaching-rules="${escapeHTML(JSON.stringify(slide.elements.filter((e) => e.teachingState).map((e) => ({ id: e.id, state: { ...e.teachingState, actions: e.teachingState!.actions.map(popupResource) } }))))}" data-drag-rules="${escapeHTML(JSON.stringify(slide.elements.filter((e) => e.playbackDrag).map((e) => ({ id: e.id, ...popupResource(e.playbackDrag), regions: e.playbackDrag?.regions?.map(popupResource), ...(e.playbackDrag?.pathId ? { pathPoints: pathWorldPoints(slide.elements.find((p) => p.id === e.playbackDrag!.pathId)!) } : {}) }))))}" data-hidden="${Boolean(slide.hidden)}" data-effect-transition="${escapeHTML(JSON.stringify(slide.transition?.effect ?? null))}" data-custom-transition="${escapeHTML(JSON.stringify(slide.transition?.custom ?? null))}" data-transition="${slide.transition?.type ?? 'none'}" data-duration="${slide.transition?.duration ?? 300}" data-direction="${slide.transition?.direction ?? 'left'}" data-easing="${escapeHTML(JSON.stringify(slide.transition?.easing ?? { type: 'linear' }))}" aria-label="${escapeHTML(slide.name)}" data-width="${width}" data-height="${height}"${index ? ' hidden' : ''} style="width:${width}px;height:${height}px;background:${escapeHTML(slide.background)}">${backgroundMarkup(slide)}${slide.elements.map((element) => objectMarkup(element, resources, project)).join('')}</section>`;
  }
  const markup = slides.map((slide,i)=>renderSlide(slide,i,resources)).join('');
  const fidelityExternalOrigins=[...new Set(Object.values(project.assets).flatMap(src=>{if(!src.startsWith('data:text/html;base64,'))return [];try{return fidelityOrigins(new TextDecoder().decode(Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0))));}catch{return [];}}))].join(' ');
  const resourceData = JSON.stringify([...resources.keys()]).replace(/</g, '\\u003c');
  const navigation=`<nav class="navigation" aria-label="幻灯片导航"><button id="previous" type="button" disabled aria-label="上一页">上一页</button><button id="counter" type="button" aria-label="页面导航" aria-live="polite">1 / ${slides.length}</button><button id="next" type="button"${slides.length === 1 ? ' disabled' : ''} aria-label="下一页">下一页</button><button id="fullscreen" type="button">全屏</button><label class="motion-control"><input type="checkbox" id="disable-motion">关闭动画效果</label><span id="status" role="alert"></span></nav>`;

  const pages = markup.includes('network.slideProjection.v1') ? slides.map((slide,i)=>{
    const used = new Set<number>();
    class PageResources extends Map<string,number> {
      override get(src:string) { const id=resources.get(src); if(id!==undefined)used.add(id); return id; }
    }
    const elements=slide.elements.filter(e=>{
      if(e.props.teachingWidget?.networkCapabilities?.length)return false;
      if(e.type!=='component')return true;
      const {definition, elements}=resolveComponent(project,e,undefined,true);
      return !definition.requiredCapabilities?.some(c=>c.startsWith('network.')) &&
        !elements.some(child=>child.props.teachingWidget?.networkCapabilities?.length);
    });
    const html=renderSlide({...slide,elements,hidden:false},0,new PageResources());
    // Explicitly referenced popup pages travel as inert templates, never as navigation targets.
    const popups=new Set<string>();
    function collect(value:unknown, values:Record<string,unknown>={}){
      if(!value||typeof value!=='object')return;
      const a=value as Record<string,unknown>;
      if([a.type,a.action].some(v=>v==='showPage'||v==='pagePopup')){
        for(const id of [a.target,a.targetId,a.slideId,a.pageId,a.targetSlideId,values[String(a.parameter)]])if(typeof id==='string')popups.add(id);
      }
      Object.values(a).forEach(v=>collect(v,values));
    }
    collect(elements);
    for(const e of elements)if(e.type==='component'){const c=resolveComponent(project,e,undefined,true);collect(c.definition,c.values);collect(c.values);for(const p of c.definition.parameters)if(p.type==='slideTarget'&&typeof c.values[p.key]==='string')popups.add(c.values[p.key] as string);}
    return {slideId:slide.id,title:slide.name,pageNumber:i+1,html,resources:[...used],popups:[...popups]};
  }) : null;
  const manifest=pages?'<script type="application/json" id="slide-projection-pages">'+JSON.stringify(pages).replace(/</g,'\\u003c')+'</script>':'';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: ${fidelityExternalOrigins}; connect-src data: blob: http://127.0.0.1:*; media-src data: blob: ${fidelityExternalOrigins}; font-src data: ${fidelityExternalOrigins}; style-src 'unsafe-inline' ${fidelityExternalOrigins}; script-src 'unsafe-inline' ${fidelityExternalOrigins}${(markup.includes('data-teaching-widget')||markup.includes('network.scratch.v1')) ? " 'unsafe-eval' data: blob:" : ''}; worker-src blob: data:; frame-src data: blob:${markup.includes('&quot;url&quot;') || markup.includes('&quot;allowNavigation&quot;:true') ? ' https: http:' : ''}; base-uri 'none'; form-action ${markup.includes('&quot;allowNavigation&quot;:true') ? 'https: http:' : "'none'"}"><title>OpenClass 课件</title><style data-player-style>${markup.includes('data-panorama-host') ? panoramaCSS : ''}${popupUICSS(project.popupUI)}${popupChromeCSS}${sceneCSS}${runtimeCSS}${classroomCSS}[data-interaction-hidden="true"]{visibility:hidden!important;pointer-events:none!important;}${fontCSS(project)}</style></head><body data-project="${escapeHTML(project.projectId)}" data-start-slide="${escapeHTML(options?.startSlideId ?? '')}"><main id="viewport">${markup}</main>${navigation}<noscript>请启用 JavaScript 以浏览全部页面。</noscript><script type="application/json" id="global-variables">${JSON.stringify(project.variables ?? []).replace(/</g, '\\u003c')}</script><script type="application/json" id="resources">${resourceData}</script><script data-slide-player>${markup.includes('data-panorama-host') ? panoramaJS : ''}</script><script data-slide-player>${markup.includes('&quot;speechResource&quot;') ? voskJS.replace(/<\/script/gi, '<\\/script') : ''}</script><script data-slide-player>(${mountPopupChrome.toString()})();</script><script data-slide-player>${runtimeScript}</script>${markup.includes('class="data-widget"') ? '<script data-slide-player>'+playbackDataScript+'</script>' : ''}${manifest}<script>${classroomScript.replace(/<\/script/gi,'<\\/script')}</script></body></html>`;
}
