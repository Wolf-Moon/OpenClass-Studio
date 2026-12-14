import type { Project } from '../model';
import { tourAssets, validateTour, type Tour } from './model';
import { mountPanorama } from './runtime';
import { advancedPanorama } from './advancedRuntime';
import { panoramaJS, panoramaCSS } from './vendor';
import { configurePopup } from '../popup';
import { popupChromeCSS, mountPopupChrome } from '../popupChrome';
import { popupUICSS } from '../commonUI';
import { applyMediaVolume } from '../mediaVolume';
import { mountMediaSegment } from '../mediaSegment';
import { createTransitionRenderer } from '../transitions/renderer';
import { transitionShader } from '../transitions/shader';

export function standalonePanoramaWarnings(tour: Tour, project: Project, elementId: string) {
  const warnings = new Set<string>();
  const element = project.slides.flatMap((s) => s.elements).find((e) => e.id === elementId);
  if (element?.eventBindings?.length) warnings.add('组件的宿主触发动作不会导出');
  for (const scene of tour.scenes)
    for (const h of scene.hotspots) {
      for (const a of h.events?.length ? h.events : [h])
        if (['slide', 'pagePopup', 'animation'].includes(a.action))
          warnings.add('“' + h.name + '”包含依赖课件页面或对象动画的动作，将在独立版中跳过');
      if (h.visual?.enabledWhen || h.visual?.selectedWhen)
        warnings.add('“' + h.name + '”的宿主变量条件不会导出，改用其静态外观设置');
      if (h.appearance === 'placeholder')
        warnings.add('图片占位符可本地替换，但独立版不连接联网课堂');
    }
  return [...warnings];
}
export function exportStandalonePanorama(tour: Tour, project: Project, title = 'VR全景') {
  validateTour(tour, project, true);
  const copy: Tour = JSON.parse(JSON.stringify(tour));
  for (const s of copy.scenes)
    for (const h of s.hotspots) {
      for (const a of [h, ...(h.events ?? [])])
        if (['slide', 'pagePopup', 'animation'].includes(a.action)) a.action = 'none';
      if (h.visual) {
        delete h.visual.enabledWhen;
        delete h.visual.selectedWhen;
      }
    }
  const assets = Object.fromEntries(tourAssets(copy).map((id) => [id, project.assets[id]]));
  const json = JSON.stringify({ tour: copy, assets }).replace(/</g, '\\u003c');
  const script =
    `(()=>{const data=JSON.parse(document.getElementById('vr-data').textContent);const effects=(${createTransitionRenderer.toString()})(${transitionShader.toString()});const advanced=(...args)=>(${advancedPanorama.toString()})(...args,effects);(${mountPopupChrome.toString()})();const controller=(${mountPanorama.toString()})(document.getElementById('vr'),data.tour,data.assets,()=>{},{},${configurePopup.toString()},advanced,${applyMediaVolume.toString()},${mountMediaSegment.toString()});window.addEventListener('pagehide',()=>controller.dispose(),{once:true});})();`.replace(
      /<\/script/gi,
      '<\\/script',
    );
  const escaped = title.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escaped}</title><style>${panoramaCSS}${popupChromeCSS}${popupUICSS(project.popupUI)}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#101827;font-family:Arial,"Microsoft YaHei",sans-serif}#vr{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%}</style></head><body><main id="vr" aria-label="${escaped}"></main><noscript>请启用 JavaScript 以查看全景。</noscript><script type="application/json" id="vr-data">${json}</script><script>${panoramaJS.replace(/<\/script/gi, '<\\/script')}</script><script>${script}</script></body></html>`;
}
