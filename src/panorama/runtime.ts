import {applyMediaVolume} from '../mediaVolume.js';
import {mountMediaSegment} from '../mediaSegment.js';
import { advancedPanorama } from './advancedRuntime.js';
import { configurePopup, type PopupOptions } from '../popup.js';
import type { Tour, View, PanoHotspot } from './model.js';
export type PanoHooks = {
  evaluateCondition?: (expression: import('../components/data.js').DataExpression) => boolean;
  sceneId?: string;
  initialView?: View;
  interactive?: boolean;
  placing?: boolean;
  onMark?: (sceneId: string, view: View) => void;
  onMove?: (sceneId: string, id: string, yaw: number, pitch: number) => void;
  onSelectHotspot?: (id: string) => void;
  onScene?: (id: string) => void;
  onView?: (v: View) => void;
  triggerAnimation?: (id: string) => boolean;
  animationRunning?: (id:string)=>boolean;
  popupPage?: (id: string, host: HTMLElement) => (() => void) | undefined;
};
/** Host-only code serialized into exported HTML. Never evaluates component content. */
export function mountPanorama(
  root: HTMLElement,
  tour: Tour,
  assets: Record<string, string>,
  navigate: (id: string) => void,
  hooks: PanoHooks = {},
  popupUI: typeof configurePopup = configurePopup,
  advancedUI: typeof advancedPanorama = advancedPanorama,
  volumeUI=applyMediaVolume,
  segmentUI=mountMediaSegment,
) {
  let disposed = false,
    viewer: any;
  let disposePopup: (() => void) | undefined;
  let disposeSegment:(()=>void)|undefined;
  let eventEpoch=0,ownedSceneSwitch=0,replacingBackground=false,backgroundQueue=Promise.resolve();
  const eventCleanups=new Set<()=>void>(),busyHotspots=new Set<string>();
  const timelineStops=new Set<()=>void>();
  const hidden = new Set<string>();
  const pictures = new Map<string,string>();
  const displayPicture=(el:HTMLElement,key:string)=>{
    el.style.borderRadius='8px';
    el.style.overflow='hidden';
    el.style.fontSize='14px';
    const src=pictures.get(key);
    if(!src){el.textContent='＋ 图片';return;}
    const img=document.createElement('img');
    img.alt='课堂图片';img.src=src;
    img.style.cssText='width:100%;height:100%;object-fit:contain;pointer-events:none';
    el.replaceChildren(img);
  };
  let legacyPreview: {node:HTMLElement; width:string; height:string; image?:HTMLImageElement; rotation:string} | undefined;
  function clearLegacyPreview() {
    if (!legacyPreview) return;
    const {node,width,height,image,rotation}=legacyPreview;
    Object.assign(node.style,{width,height});
    if (image) image.style.rotate=rotation;
    legacyPreview=undefined;
  }
  const hotspotNodes = new Map<string, HTMLElement>();
  for (const s of tour.scenes)
    for (const h of s.hotspots) if (h.hidden) hidden.add(s.id + '/' + h.id);
  root.replaceChildren();
  const zeroStyle = document.createElement('style');
  zeroStyle.textContent =
    '[data-pano-zero="true"]{visibility:hidden!important;pointer-events:none!important}';
  root.append(zeroStyle);
  root.style.position = 'relative';
  root.style.overflow = 'hidden';
  const container = document.createElement('div');
  container.style.cssText = 'width:100%;height:100%;position:absolute;inset:0';
  root.append(container);
  root.dataset.panoQuality = 'auto';
  const quality = document.createElement('select');
  quality.setAttribute('aria-label', '全景画质');
  quality.title = '自动画质根据设备性能、全景显示尺寸和屏幕像素密度选择流畅、均衡或高清；只调整显示精度，不修改原图';
  quality.style.cssText =
    'position:absolute;right:8px;top:8px;z-index:3;max-width:110px;padding:4px;background:#fff;color:#17233d;border:1px solid #aaa;border-radius:4px';
  for (const [value, label] of [
    ['auto', '自动画质'],
    ['low', '流畅'],
    ['balanced', '均衡'],
    ['high', '高清'],
    ['custom', '高级选项'],
  ]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    quality.append(option);
  }
  const qualityPanel=document.createElement('div');
  qualityPanel.hidden=true;
  qualityPanel.style.cssText='position:absolute;right:8px;top:44px;z-index:5;width:min(290px,90%);max-height:70%;overflow:auto;box-sizing:border-box;padding:12px;background:white;color:#17233d;border:1px solid #aaa;border-radius:6px;font:14px/1.5 sans-serif';
  const texture=document.createElement('input'),viewport=document.createElement('input');
  for(const [input,label,value,max] of [[texture,'全景图最长边（像素）',8192,16384],[viewport,'渲染最长边（像素）',3840,7680]] as const){
    const field=document.createElement('label');field.textContent=label;field.style.display='block';
    input.type='number';input.min='512';input.max=String(max);input.step='1';input.value=String(value);input.style.cssText='width:100%;box-sizing:border-box';field.append(input);qualityPanel.append(field);
  }
  const hint=document.createElement('p');hint.textContent='数值越大越清晰，显存占用也越高。仅调整本次播放，不修改原图；已在导入时压缩的细节无法恢复。';qualityPanel.append(hint);
  const apply=document.createElement('button');apply.textContent='应用画质';qualityPanel.append(apply);
  const reloadQuality=()=>{
    root.dataset.panoQuality=quality.value;
    if(viewer?.isLoaded()){
      const v=current();viewer.loadScene(viewer.getScene(),v.pitch,v.yaw,v.hfov);viewer.resize();
    }
  };
  apply.onclick=()=>{
    if(!texture.reportValidity()||!viewport.reportValidity())return;
    root.dataset.panoTexture=texture.value;root.dataset.panoViewport=viewport.value;reloadQuality();
  };
  quality.onchange=()=>{qualityPanel.hidden=quality.value!=='custom';if(quality.value!=='custom')reloadQuality();};
  if (hooks.interactive !== false) root.append(quality,qualityPanel);
  const advanced = advancedUI(root, container, tour, assets, hooks, () => viewer);
  const visited = new Set<string>();
  const guide = tour.guide;
  const guidePanel = document.createElement('details');
  guidePanel.open = true;
  guidePanel.style.cssText = `position:absolute;left:8px;bottom:8px;z-index:4;background:#fffffff0;color:#17233d;padding:10px;border-radius:8px;max-height:60%;overflow:auto;width:min(${guide?.panelWidth ?? 240}px,85%);font-size:${guide?.fontSize ?? 16}px`;
  if (guide?.position) {
    guidePanel.style.left = guide.position.endsWith('left') ? '8px' : 'auto';
    guidePanel.style.right = guide.position.endsWith('right') ? '8px' : 'auto';
    guidePanel.style.top = guide.position.startsWith('top') ? '48px' : 'auto';
    guidePanel.style.bottom = guide.position.startsWith('bottom') ? '8px' : 'auto';
  }
  if (guide?.background) guidePanel.style.background = guide.background;
  if (guide?.color) guidePanel.style.color = guide.color;
  const heading = document.createElement('summary');
  heading.textContent = '场景与任务';
  guidePanel.append(heading);
  const navigation = document.createElement('select');
  navigation.setAttribute('aria-label', '场景导航');
  navigation.style.cssText = 'font:inherit;max-width:100%;margin-top:8px';
  for (const scene of tour.scenes) {
    const o = document.createElement('option');
    o.value = scene.id;
    o.textContent = scene.name;
    navigation.append(o);
  }
  navigation.onchange = () => void advanced.switchScene(navigation.value);
  if (guide?.navigation) guidePanel.append(navigation);
  const progress = document.createElement('p');
  progress.setAttribute('aria-label', '热点进度');
  const updateProgress = () => {
    progress.textContent = `已访问热点 ${visited.size} / ${tour.scenes.reduce((n, s) => n + s.hotspots.filter((h) => !h.visual?.decorative && h.size > 0).length, 0)}`;
  };
  updateProgress();
  if (guide?.progress) guidePanel.append(progress);
  for (const task of (guide?.tasks ?? '').split('\n').filter((t) => t.trim())) {
    const label = document.createElement('label');
    label.style.cssText = 'display:flex;gap:8px;align-items:center';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.style.cssText = 'width:18px;height:18px;flex:none';
    label.append(box, document.createTextNode(task));
    guidePanel.append(label);
  }
  let rotating = guide?.autoStart ?? !!guide?.autoRotate;
  const rotate = document.createElement('button');
  rotate.textContent = rotating ? '暂停环视' : '开始环视';
  rotate.style.cssText = 'font:inherit;padding:6px 12px;min-height:32px';
  rotate.onclick = () => {
    rotating = !rotating;
    rotate.textContent = rotating ? '暂停环视' : '开始环视';
    if (rotating) viewer?.startAutoRotate(guide?.autoRotate || 2);
    else viewer?.stopAutoRotate();
  };
  if (guide) guidePanel.append(rotate);
  guidePanel.addEventListener('click', (e) => e.stopPropagation());
  guidePanel.addEventListener('pointerdown', (e) => e.stopPropagation());
  if (guide && hooks.interactive !== false && !hooks.onMove) root.append(guidePanel);
  const popup = document.createElement('div');
  popup.dataset.panoPopup = 'true';
  popup.hidden = true;
  popup.style.cssText =
    'position:absolute;z-index:10000;inset:10% 8%;overflow:auto;background:white;color:#17233d;padding:18px;border:2px solid #315fcb;border-radius:8px;font:18px Arial;white-space:pre-wrap';
  root.append(popup);
  const dialogue = document.createElement('div');
  dialogue.hidden = true;
  dialogue.setAttribute('role', 'region');
  dialogue.setAttribute('aria-label', '全景对话框');
  dialogue.style.cssText =
    'position:absolute;z-index:10000;left:4%;right:4%;bottom:4%;max-height:38%;overflow:auto;padding:18px 24px;border:3px double #dce6ff;border-radius:12px;background:rgba(12,22,48,.94);color:#fff;box-shadow:0 4px 18px #0008;font:20px/1.6 Arial;white-space:pre-wrap;overflow-wrap:anywhere';
  root.append(dialogue);
  let disposeDialogue: (()=>void)|undefined;
  const close = () => {
    disposeSegment?.();disposeSegment=undefined;
    disposeDialogue?.();disposeDialogue=undefined;
    dialogue.querySelectorAll('audio').forEach((m) => {
      m.pause();
      m.removeAttribute('src');
      m.load();
    });
    disposePopup?.();
    disposePopup = undefined;
    popup.querySelectorAll('audio,video').forEach((m) => {
      (m as HTMLMediaElement).pause();volumeUI(m as HTMLMediaElement,0,true);
      m.removeAttribute('src');
      (m as HTMLMediaElement).load();
    });
    popup.replaceChildren();
    popup.hidden = true;
    dialogue.replaceChildren();
    dialogue.hidden = true;
  };
  const show = (
    title: string,
    body: string,
    assetId?: string,
    mediaOnly = false,
    autoplay = false,
    options?: PopupOptions,
  ) => {
    close();
    popup.hidden = false;
    popup.style.inset = '10% 8%';
    popup.style.width = 'auto';
    popup.style.height = 'auto';
    popup.style.transform = 'none';
    popup.style.padding = '48px 18px 18px';
    const b = document.createElement('button');
    b.textContent = '关闭';
    b.setAttribute('aria-label', '关闭说明');
    b.onclick = close;
    b.style.cssText =
      'position:absolute;top:8px;right:10px;width:auto;margin:0;padding:4px 12px;z-index:1';

    const h = document.createElement('h3');
    h.textContent = title;
    if (!mediaOnly) popup.append(h);
    const p = document.createElement('p');
    p.textContent = body;
    if (!mediaOnly) popup.append(p);
    if (assetId && assets[assetId]) {
      const src = assets[assetId];
      const kind = src.startsWith('data:image/')
        ? 'img'
        : src.startsWith('data:audio/')
          ? 'audio'
          : 'video';
      const m = document.createElement(kind) as HTMLMediaElement;
      m.src = src;
      m.style.cssText =
        'display:block;max-width:100%;max-height:60vh;object-fit:contain;margin:auto';
      if (kind === 'audio') {
        popup.style.inset = '50% auto auto 50%';
        popup.style.width = 'min(360px, 85%)';
        popup.style.transform = 'translate(-50%,-50%)';
        popup.style.boxSizing = 'border-box';
        m.style.width = '100%';
        m.style.height = '54px';
      }
      if (kind !== 'img') {
        m.controls = true;
        volumeUI(m,options?.mediaVolume??1);disposeSegment=segmentUI(m,options?.mediaSegment);
        m.preload = 'metadata';
        m.onerror = () => {
          p.textContent = '媒体无法播放，请检查格式';
          popup.append(p);
        };
      }
      popup.append(m);
      if (autoplay && kind !== 'img') {
        void m.play().catch(() => {
          if (popup.contains(m) && !m.error) {
            p.textContent = '请点击播放按钮播放媒体';
            popup.append(p);
          }
        });
      }
    }
    popupUI(popup, close, options);
    popup.querySelector('[aria-label="关闭弹窗"]')?.setAttribute('aria-label', '关闭说明');
  };
  const renderDialogue = (h: PanoHotspot, dialogue:HTMLElement, dismissDialogue:()=>void) => {
    let typingTimer:ReturnType<typeof setInterval>|undefined;
    const body = h.text,
      assetId = h.assetId;
    dialogue.hidden = false;
    const dismiss = document.createElement('button');
    dismiss.textContent = '×';
    dismiss.setAttribute('aria-label', '关闭说明');
    dismiss.style.cssText =
      'position:absolute;right:6px;top:6px;width:40px;height:40px;font-size:26px;background:#13213c;color:white;border:1px solid #ccd5e3;border-radius:5px;cursor:pointer';
    dismiss.onclick = dismissDialogue;
    dialogue.append(dismiss);
    dialogue.style.paddingRight = '54px';
    if (assetId && assets[assetId]?.startsWith('data:image/')) {
      const portrait = document.createElement('img');
      portrait.src = assets[assetId];
      portrait.alt = '';
      portrait.dataset.panoPortrait = 'true';
      portrait.style.cssText = `float:left;width:${h.portraitWidth ?? 120}px;height:${h.portraitHeight ?? 120}px;max-width:40%;object-fit:contain;margin:0 16px 8px 0`;
      dialogue.append(portrait);
    }
    const text = document.createElement('div');
    text.textContent = body;
    text.dataset.dialogueText = 'true';
    dialogue.append(text);
    if (h.typewriter && body) {
      const chars = Array.from(body);
      let count = 0;
      text.textContent = '';
      const skip = document.createElement('button');
      skip.textContent = '显示全部';
      const finish = () => {
        clearInterval(typingTimer);
        typingTimer = undefined;
        text.textContent = body;
        skip.remove();
      };
      skip.onclick = finish;
      dialogue.append(skip);
      typingTimer = setInterval(() => {
        text.textContent = chars.slice(0, ++count).join('');
        if (count >= chars.length) finish();
      }, h.characterDelay ?? 50);
    }
    if (h.narrationAssetId && assets[h.narrationAssetId]) {
      const audio = document.createElement('audio');
      audio.src = assets[h.narrationAssetId];
      audio.controls = true;
      audio.setAttribute('aria-label', '信息配音');
      audio.style.cssText = 'display:block;width:100%;height:32px;margin-top:8px';
      dialogue.append(audio);
      const notice = document.createElement('span');
      audio.onerror = () => {
        notice.textContent = '配音无法播放，请检查音频格式';
        dialogue.append(notice);
      };
      void audio.play().catch(() => {
        if (dialogue.contains(audio)) {
          notice.textContent = '请点击播放按钮播放配音';
          dialogue.append(notice);
        }
      });
    }
    return ()=>{clearInterval(typingTimer);dialogue.querySelectorAll('audio').forEach(m=>{m.pause();m.removeAttribute('src');m.load();});};
  };
  const showDialogue=(h:PanoHotspot)=>{close();disposeDialogue=renderDialogue(h,dialogue,close);};
  const dismissOnEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  root.addEventListener('keydown', dismissOnEscape);
  const stop = (e: Event) => e.stopPropagation();
  ['click', 'dblclick', 'wheel', 'pointerdown', 'keydown', 'keyup', 'touchstart'].forEach((k) =>
    root.addEventListener(k, stop),
  );
  const emit = (type: string, detail: Record<string, unknown> = {}) =>
    root.dispatchEvent(
      new CustomEvent('openclass-panorama-event', {
        bubbles: true,
        detail: { type, sceneId: viewer?.getScene(), ...detail },
      }),
    );
  let viewTimer: ReturnType<typeof setTimeout> | undefined;
  const command = (event: Event) => {
    const request = (event as CustomEvent).detail;
    if (!request || disposed) return;
    try {
      if (!viewer) throw Error('全景尚未加载');
      const p = request.payload ?? {};
      if (request.command === 'look') {
        const yaw = Number(p.yaw ?? viewer.getYaw()),
          pitch = Number(p.pitch ?? viewer.getPitch()),
          hfov = Number(p.hfov ?? viewer.getHfov()),
          duration = Number(p.duration ?? 1000);
        if (
          ![yaw, pitch, hfov, duration].every(Number.isFinite) ||
          Math.abs(yaw) > 360 ||
          Math.abs(pitch) > 90 ||
          hfov < 10 ||
          hfov > 150 ||
          duration < 0 ||
          duration > 60000
        )
          throw Error('全景视角参数无效');
        viewer.lookAt(pitch, yaw, hfov, duration || false);
        clearTimeout(viewTimer);
        viewTimer = setTimeout(() => emit('viewComplete', { yaw, pitch, hfov }), duration);
      } else if (request.command === 'rotate') {
        const speed = Number(p.speed ?? 0);
        if (!Number.isFinite(speed) || Math.abs(speed) > 90) throw Error('旋转速度须在-90至90之间');
        speed ? viewer.startAutoRotate(speed) : viewer.stopAutoRotate();
        emit('rotationChange', { speed });
      } else if (request.command === 'scene') {
        if (!tour.scenes.some((s) => s.id === p.sceneId)) throw Error('场景不存在');
        void advanced.switchScene(p.sceneId);
      } else if (request.command === 'hotspot') {
        const sid = p.sceneId ?? viewer.getScene();
        if (
          !tour.scenes.find((s) => s.id === sid)?.hotspots.some((h) => h.id === p.hotspotId) ||
          typeof p.visible !== 'boolean'
        )
          throw Error('热点参数无效');
        const key = sid + '/' + p.hotspotId;
        if (p.visible) hidden.delete(key);
        else hidden.add(key);
        const node = hotspotNodes.get(key);
        if (node) node.style.display = p.visible ? 'grid' : 'none';
        emit('hotspotState', { hotspotId: p.hotspotId, visible: p.visible });
      } else if (request.command === 'read')
        request.result = { sceneId: viewer.getScene(), view: current(), hidden: [...hidden] };
      else throw Error('不支持的全景命令');
      request.handled = true;
    } catch (e) {
      request.error = String(e);
    }
  };
  root.addEventListener('openclass-panorama-command', command);
  const current = () => ({
    yaw: (((((viewer?.getYaw() ?? 0) + 180) % 360) + 360) % 360) - 180,
    pitch: viewer?.getPitch() ?? 0,
    hfov: viewer?.getHfov() ?? 90,
  });
  const scenes: Record<string, any> = {};
  const setView = (v: View) => viewer?.lookAt(v.pitch, v.yaw, v.hfov, false);
  for (const s of tour.scenes) {
    scenes[s.id] = {
      type: 'equirectangular',
      panorama: assets[s.assetId],
      ocSound: s.backgroundSound === true && hooks.interactive !== false,
      ocAudioControls: hooks.interactive !== false,
      ocVolume: s.backgroundVolume ?? 1,
      yaw: s.view.yaw,
      pitch: s.view.pitch,
      hfov: s.view.hfov,
      title: tour.showTitle === false ? '' : s.name,
      escapeHTML: true,
      hotSpots: s.hotspots.map((h) => ({
        scale: h.scaleWithZoom ?? false,
        id: h.id,
        yaw: h.yaw,
        pitch: h.pitch,
        type: 'info',
        cssClass: 'oc-pano-hotspot',
        createTooltipFunc: (el: HTMLElement) => {
          el.textContent = h.icon === 'arrow' ? '➜' : h.icon === 'media' ? '▶' : 'ⓘ';
          el.title = h.name;
          el.setAttribute('aria-label', h.name);
          el.setAttribute('role', 'button');
          el.tabIndex = 0;
          el.dataset.panoHotspot = h.id;
          el.style.touchAction='none';
          el.style.cssText = `width:${h.size}px;height:${h.size}px;border-radius:50%;background:${h.color};color:white;display:grid;place-items:center;font-size:${h.size * 0.65}px;cursor:pointer;border:2px solid white;`;
          if (h.appearance === 'text') {
            el.textContent = h.label || h.name;
            el.style.width = 'max-content';
            const sizeScale = h.size / 32;
            el.style.maxWidth = 320 * sizeScale + 'px';
            el.style.height = 'auto';
            el.style.padding = `${6 * sizeScale}px ${12 * sizeScale}px`;
            const st = h.textStyle;
            el.style.borderRadius =
              st?.shape === 'rectangle'
                ? '0'
                : st?.shape === 'pill'
                  ? '999px'
                  : st?.shape === 'ellipse'
                    ? '50%'
                    : '8px';
            if (st) {
              const rgb = [1, 3, 5].map((i) => parseInt(h.color.slice(i, i + 2), 16));
              el.style.background = h.color==='transparent'?'transparent':`rgba(${rgb.join(',')},${st.opacity})`;
              el.style.color = st.color;
              if (st.fontFamily) el.style.fontFamily = JSON.stringify(st.fontFamily);
              el.style.fontSize = st.fontSize * sizeScale + 'px';
              el.style.fontWeight = st.bold ? 'bold' : 'normal';
              el.style.border = `${st.borderWidth * sizeScale}px solid ${st.borderColor}`;
              if (st.shape === 'ellipse')
                el.style.padding = `${12 * sizeScale}px ${24 * sizeScale}px`;
            }
            el.style.whiteSpace = 'pre-wrap';
            el.style.overflowWrap = 'anywhere';
          } else if (h.appearance === 'image' && h.iconAssetId && assets[h.iconAssetId]) {
            el.replaceChildren();
            el.style.border = 'none';
            el.style.background = 'transparent';
            const img = document.createElement('img');
            img.src = assets[h.iconAssetId];
            img.alt = h.name;
            img.draggable = false;
            img.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none';
            el.append(img);
          }
          if(h.appearance==='placeholder')displayPicture(el,s.id+'/'+h.id);
          advanced.register(h, el);
          // Zero is a valid size: no residual border, text, or keyboard/click target.
          if (h.size === 0) {
            el.dataset.panoZero = 'true';
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText +=
              ';width:0;height:0;padding:0;border:0;overflow:hidden;visibility:hidden;pointer-events:none';
            el.tabIndex = -1;
          }
          const key = s.id + '/' + h.id;
          hotspotNodes.set(key, el);
          if (hidden.has(key)) {
            if (hooks.onMove) el.style.opacity = '0.4';
            else el.style.display = 'none';
          }
          let start: { x: number; y: number } | undefined,
            moved = false;
          el.addEventListener('pointerdown', (e) => {
            if (!hooks.onMove) return;
            e.preventDefault();
            e.stopPropagation();
            start = { x: e.clientX, y: e.clientY };
            moved = false;
            el.setPointerCapture(e.pointerId);
          });
          el.addEventListener('pointermove', (e) => {
            if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) moved = true;
          });
          el.addEventListener('pointerup', (e) => {
            if (start) {
              e.stopPropagation();
              if (moved) {
                const [pitch, yaw] = viewer.mouseEventToCoords(e);
                hooks.onMove?.(
                  s.id,
                  h.id,
                  ((((yaw + 180) % 360) + 360) % 360) - 180,
                  Math.max(-90, Math.min(90, pitch)),
                );
              }
              start = undefined;
            }
          });
          el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              el.click();
            }
          });
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            if (moved) {
              moved = false;
              return;
            }
            if (hooks.onMove) {
              hooks.onSelectHotspot?.(h.id);
              hooks.onMark?.(s.id, { yaw: h.yaw, pitch: h.pitch, hfov: viewer.getHfov() });
              return;
            }
            if(h.appearance==='placeholder'){
              const key=s.id+'/'+h.id;
              show(h.name,'选择本机图片，或选择已在课件照片墙中收到的课堂作品。图片保留至此次放映结束。');
              const host=popup.querySelector('[data-popup-content]')??popup;
              const status=document.createElement('p');
              const replace=async(file:Blob)=>{
                if(!file.type.startsWith('image/'))throw Error('请选择图片文件');
                const url=URL.createObjectURL(file);
                try{
                  const probe=new Image();probe.src=url;await probe.decode();
                  if(disposed||!host.isConnected||popup.hidden){URL.revokeObjectURL(url);return;}
                  const old=pictures.get(key);pictures.set(key,url);
                  displayPicture(el,key);advanced.refreshPicture(el);if(old)URL.revokeObjectURL(old);close();
                }catch(error){URL.revokeObjectURL(url);throw error;}
              };
              const input=document.createElement('input');
              input.type='file';input.accept='image/*';input.ariaLabel='替换占位图片';
              input.onchange=()=>{const file=input.files?.[0];if(file)void replace(file).catch(e=>status.textContent=String(e));};
              host.append(input,status);
              for(const photo of document.querySelectorAll<HTMLImageElement & {readClassroomPhoto?:()=>Promise<Blob>}>('[data-network-photo-wall] img')){
                if(!photo.readClassroomPhoto)continue;
                const button=document.createElement('button');button.textContent=photo.alt;
                button.onclick=async()=>{try{await replace(await photo.readClassroomPhoto!());}catch(e){status.textContent=String(e);}};
                host.append(button);
              }
              return;
            }
            if(h.events?.length){void runHotspot(s,h,el);return;}
            void runHotspot(s,h,el);

          });
        },
        clickHandlerFunc: () => {},
      })),
    };
  }
  const waitEvent=(ms:number,epoch:number)=>new Promise<void>((resolve,reject)=>{
    let timer:ReturnType<typeof setTimeout>;
    const cancel=()=>{clearTimeout(timer);eventCleanups.delete(cancel);reject(Error('事件已取消'));};eventCleanups.add(cancel);
    timer=setTimeout(()=>{eventCleanups.delete(cancel);if(disposed||epoch!==eventEpoch)reject(Error('事件已取消'));else resolve();},ms);
  });
  const cancelEvents=()=>{eventEpoch++;for(const cancel of [...eventCleanups])cancel();busyHotspots.clear();};
  const interruptCue=new WeakMap<HTMLElement,()=>void>();
  const appearances=new Map<HTMLElement,{opacity:string;shadow:string}>();
  function stopTimelines(){
    for(const stop of [...timelineStops])stop();
    for(const [node,base] of appearances){node.style.opacity=base.opacity;node.style.boxShadow=base.shadow;}
    appearances.clear();
  }
  function playTimeline(s:Tour['scenes'][number],id:string):Promise<void>{
    type Cue=import('./model').PanoCue;
    const entries:{cue:Cue;at:number}[]=[];
    const expand=(lineId:string,offset:number,path:string[])=>{
      if(path.includes(lineId))return;
      for(const cue of s.timelines?.find(t=>t.id===lineId)?.cues??[]){
        if(cue.effect==='sequence')expand(cue.targetId,offset+cue.at,[...path,lineId]);
        else entries.push({cue,at:offset+cue.at});
      }
    };
    expand(id,0,[]);entries.sort((a,b)=>a.at-b.at);
    if(!entries.length)return Promise.resolve();
    return new Promise(resolve=>{
      let raf=0,index=0;
      const start=performance.now();
      const active=new Set<(time:number,stop:boolean)=>boolean>();
      const finish=()=>{cancelAnimationFrame(raf);for(const run of active)run(0,true);active.clear();timelineStops.delete(finish);resolve();};
      timelineStops.add(finish);
      function begin(cue:Cue,at:number){
        const key=s.id+'/'+cue.targetId,source=hotspotNodes.get(key);
        if(!source)return;
        interruptCue.get(source)?.();
        const nodes=advanced.animationSurfaces(source);
        const entering=cue.effect==='fadeIn'||cue.effect==='wipeIn';
        const exiting=cue.effect==='fadeOut'||cue.effect==='wipeOut';
        if(entering){hidden.delete(key);source.style.display='grid';}
        // All effects leave the viewer's projection/rotation transform intact.
        const frames=nodes.map(node=>{
          if(!appearances.has(node))appearances.set(node,{opacity:node.style.opacity,shadow:node.style.boxShadow});
          return {node,opacity:Number(getComputedStyle(node).opacity),inlineOpacity:node.style.opacity,clip:node.style.clipPath};
        });
        const run=(time:number,cancel:boolean)=>{
          const p=cue.duration?Math.max(0,Math.min(1,(time-at)/cue.duration)):1;
          for(const {node,opacity,clip,inlineOpacity} of frames){
            const base=appearances.get(node)!;
            if(cancel){node.style.clipPath=clip;if(entering||exiting)node.style.opacity=inlineOpacity;continue;}
            if(cue.effect==='fadeIn'||cue.effect==='fadeOut')node.style.opacity=String((entering?p:1-p)*opacity);
            if(cue.effect==='wipeIn'||cue.effect==='wipeOut')node.style.clipPath='inset(0 '+(100*(entering?1-p:p))+'% 0 0)';
            if(cue.effect==='accent')node.style.boxShadow='inset 0 0 0 '+(5*p)+'px '+(cue.color??'#ffd54f')+', 0 0 '+(12*p)+'px '+(cue.color??'#ffd54f');
            if(cue.effect==='dim')node.style.opacity=String(opacity+(0.35-opacity)*p);
            if(cue.effect==='restore'){
              node.style.opacity=String(opacity+((base.opacity===''?1:Number(base.opacity))-opacity)*p);
              if(p===1){node.style.opacity=base.opacity;node.style.boxShadow=base.shadow;}
            }
            if(p===1&&(entering||exiting)){
              node.style.clipPath=clip;
              if(cue.effect==='fadeOut'||cue.effect==='fadeIn')node.style.opacity=inlineOpacity;
            }
          }
          if(!cancel&&p===1&&exiting){hidden.add(key);source.style.display='none';}
          if(cancel||p===1)interruptCue.delete(source);
          return cancel||p===1;
        };
        interruptCue.set(source,()=>{run(0,true);active.delete(run);});
        active.add(run);
      }
      const tick=(now:number)=>{
        if(disposed||viewer.getScene()!==s.id){finish();return;}
        const time=Math.max(0,now-start);
        while(index<entries.length&&entries[index].at<=time){
          const entry=entries[index++];
          for(const run of active)if(run(entry.at,false))active.delete(run);
          begin(entry.cue,entry.at);
        }
        for(const run of active)if(run(time,false))active.delete(run);
        if(index===entries.length&&!active.size)finish();else raf=requestAnimationFrame(tick);
      };
      raf=requestAnimationFrame(tick);
    });
  }
  async function replaceBackground(id:string,h:PanoHotspot,epoch:number){
    const job=backgroundQueue.catch(()=>{}).then(async()=>{
      if(disposed||epoch!==eventEpoch||viewer.getScene()!==id)return;
      const src=assets[h.assetId??''];if(!src)throw Error('背景图片不存在');
      if(!/^data:video\/|\.(?:mp4|webm)(?:$|[?#])/i.test(src)){const probe=new Image();probe.src=src;await probe.decode();}
      if(disposed||epoch!==eventEpoch)return;
      const view=current(),effect=h.backgroundEffect??'fade',duration=h.backgroundDuration??600;
      const overlay=document.createElement('img');overlay.dataset.panoBackgroundOverlay='true';overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:fill;z-index:5000;pointer-events:none';
      try{
        overlay.src=viewer.getRenderer().render(view.pitch*Math.PI/180,view.yaw*Math.PI/180,view.hfov*Math.PI/180,{returnImage:true});
        await overlay.decode();
        if(disposed||epoch!==eventEpoch)return;
        root.append(overlay);
      }catch{throw Error('无法保留当前全景画面，已取消背景替换，请重试');}
      replacingBackground=true;
      try{
        await new Promise<void>((resolve,reject)=>{
          const cleanup=()=>{clearTimeout(timer);viewer.off('load',done);viewer.off('error',failed);eventCleanups.delete(cancel);};
          const done=()=>{cleanup();resolve();},failed=(e:unknown)=>{cleanup();reject(Error(String(e)));},cancel=()=>failed('事件已取消');
          const timer=setTimeout(()=>failed('背景图片加载超时'),15000);eventCleanups.add(cancel);viewer.on('load',done);viewer.on('error',failed);
          scenes[id]={...scenes[id],panorama:src};viewer.addScene(id,{...scenes[id],sceneFadeDuration:0});viewer.loadScene(id,view.pitch,view.yaw,view.hfov);
        });
        if(disposed||epoch!==eventEpoch)return;
        viewer.lookAt(view.pitch,view.yaw,view.hfov,false);
        if(effect!=='none'&&duration>0&&overlay.isConnected){
          const end:Keyframe=effect==='zoom'?{opacity:0,transform:'scale(1.35)'}:effect==='slide-left'?{transform:'translateX(-100%)'}:effect==='slide-right'?{transform:'translateX(100%)'}:{opacity:0};
          const animation=overlay.animate([{opacity:1,transform:'none'},end],{duration,fill:'forwards',easing:'ease-in-out'});const cancel=()=>animation.cancel();eventCleanups.add(cancel);try{await animation.finished;}finally{eventCleanups.delete(cancel);}
        }
        root.dataset.panoBackgroundAsset=h.assetId;
      }finally{replacingBackground=false;overlay.remove();}
    });backgroundQueue=job;await job;
  }
  function sequencePopup(h:PanoHotspot,epoch:number):Promise<void>{
    return new Promise(resolve=>{
      const box=document.createElement('div');box.dataset.panoEventPopup='true';box.style.cssText='position:absolute;inset:10%;z-index:10001;background:white;color:#17233d;padding:18px;overflow:auto';root.append(box);
      let releasePage:(()=>void)|undefined,releaseSegment:(()=>void)|undefined,done=false;
      const finish=()=>{if(done)return;done=true;eventCleanups.delete(finish);releaseSegment?.();releasePage?.();box.querySelectorAll<HTMLMediaElement>('audio,video').forEach(m=>{m.pause();volumeUI(m,0,true);});box.remove();resolve();};eventCleanups.add(finish);
      if(h.action==='pagePopup'){const host=document.createElement('div');host.style.cssText='position:relative;width:100%;height:100%';box.append(host);releasePage=hooks.popupPage?.(h.targetId??'',host);}

      else{
        const src=assets[h.assetId??''];if(!src){finish();return;}
        const tag=src.startsWith('data:image/')?'img':src.startsWith('data:audio/')?'audio':'video';const media=document.createElement(tag);media.src=src;media.style.cssText='width:100%;height:100%;object-fit:contain';box.append(media);
        if(media instanceof HTMLMediaElement){media.controls=true;volumeUI(media,h.popup?.mediaVolume??1);releaseSegment=segmentUI(media,h.popup?.mediaSegment);if(!h.popup?.mediaSegment?.loop)media.addEventListener('ended',finish,{once:true});if(h.autoplay!==false)void media.play().catch(()=>{});}
      }
      popupUI(box,finish,h.popup);
      if(disposed||epoch!==eventEpoch)finish();
    });
  }
  async function performAction(s:Tour['scenes'][number],h:PanoHotspot,el:HTMLElement,epoch:number,sequence=false){
    if(disposed||epoch!==eventEpoch)return;
    if(h.action==='timeline'){await playTimeline(s,h.targetId??'');return;}
    if(sequence&&h.action==='info'){
      await new Promise<void>(resolve=>{
        const box=document.createElement('div');box.dataset.panoEventPopup='true';box.style.cssText=dialogue.style.cssText;box.setAttribute('role','region');box.setAttribute('aria-label','全景对话框');root.append(box);
        let release:(()=>void)|undefined,done=false;
        const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')finish();};
        const finish=()=>{if(done)return;done=true;release?.();root.removeEventListener('keydown',escape);eventCleanups.delete(finish);box.remove();resolve();};
        release=renderDialogue(h,box,finish);eventCleanups.add(finish);root.addEventListener('keydown',escape);
        if(disposed||epoch!==eventEpoch)finish();
      });return;
    }
    if(sequence&&['media','pagePopup'].includes(h.action)){await sequencePopup(h,epoch);return;}
    if(sequence&&h.action==='animation'){
      const id=h.animationId??'';if(!hooks.triggerAnimation?.(id))throw Error('动画无法触发，请检查目标或并发设置');
      while(hooks.animationRunning?.(id))await waitEvent(16,epoch);return;
    }
            if (h.action === 'none') return;
            if (h.action === 'scene') {
              if (!tour.scenes.some((s) => s.id === h.targetId)) {
                show('目标失效', '请在编辑器修复场景引用');
                return;
              }
              close();
              let effect=h.effect??tour.advanced?.effect;
              if(h.sceneTransitionMs!==undefined)effect={...(effect??{style:'fade',color:'#000000',radius:80,rings:3,center:'screen',x:50,y:50,zoom:1}),duration:h.sceneTransitionMs};
              if(sequence&&!effect)effect={style:'fade',color:'#000000',radius:80,rings:3,center:'screen',x:50,y:50,zoom:1,duration:tour.transition==='fade'?600:0};
              if(effect)viewer.addScene(h.targetId!,{...scenes[h.targetId!],sceneFadeDuration:0});
              ownedSceneSwitch++;
              try{await advanced.switchScene(h.targetId!, h.view, effect, advanced.hotspotOrigin(el));}finally{ownedSceneSwitch--;if(effect&&viewer&&!disposed)viewer.addScene(h.targetId!,scenes[h.targetId!]); }
            } else if(h.action==='background'){await replaceBackground(viewer.getScene(),h,epoch);
            } else if (h.action === 'slide') {
              close();
              navigate(h.targetId ?? '');
            } else if (h.action === 'url') {
              if (h.url && /^https?:\/\//i.test(h.url))
                window.open(h.url, '_blank', 'noopener,noreferrer');
            } else if (h.action === 'animation') {
              if (!hooks.triggerAnimation?.(h.animationId ?? ''))
                show('动画未播放', '请检查目标动画是否存在、对象是否可见，或等待当前动画结束。');
            } else if (h.action === 'pagePopup') {
              show(h.name, '', undefined, false, false, h.popup);
              const host = document.createElement('div');
              host.style.cssText = 'position:relative;width:100%;height:45vh;overflow:hidden';
              popup.append(host);
              disposePopup = hooks.popupPage?.(h.targetId ?? '', host);
              if (!disposePopup) host.textContent = '页面不存在或当前环境不支持此页面预览';
            } else if (h.action === 'hotspots') {
              for (const id of h.hotspotIds ?? []) {
                const key = s.id + '/' + id;
                const hide =
                  h.visibility === 'hide' || (h.visibility !== 'show' && !hidden.has(key));
                if (hide) hidden.add(key);
                else hidden.delete(key);
                const node = hotspotNodes.get(key);
                if (node) node.style.display = hide ? 'none' : 'grid';
              }
            } else if (h.action === 'info') showDialogue(h);
            else show('', '', h.assetId, true, h.autoplay ?? false, h.popup);
  }
  async function runHotspot(s:Tour['scenes'][number],h:PanoHotspot,el:HTMLElement){
    const key=s.id+'/'+h.id;if(busyHotspots.has(key))return;busyHotspots.add(key);const epoch=eventEpoch;
    try{
      if(h.triggerDelayMs)await waitEvent(h.triggerDelayMs,epoch);
      if(disposed||epoch!==eventEpoch)return;
      visited.add(key);updateProgress();emit('hotspot',{hotspotId:h.id});
      if(!h.events?.length){await performAction(s,h,el,epoch);return;}
      let previousStart:Promise<void>=Promise.resolve(),previousEnd:Promise<void>=previousStart;const jobs:Promise<void>[]=[];
      for(const event of h.events){
        const start=(event.start==='after'?previousEnd:previousStart).then(()=>waitEvent(event.delayMs,epoch));
        const end=start.then(()=>performAction(s,{...h,events:undefined,...event},el,epoch,true));
        jobs.push(end);previousStart=start;previousEnd=end;
      }
      await Promise.all(jobs);
    }catch(error){if(!disposed&&epoch===eventEpoch)show('热点事件未完成',String(error));}
    finally{busyHotspots.delete(key);}
  }
  const first = hooks.sceneId ?? tour.initialSceneId;
  try {
    if (!assets[tour.scenes.find((s) => s.id === first)?.assetId ?? ''])
      throw Error('请为当前场景选择全景图片');
    viewer = (window as any).pannellum.viewer(container, {
      default: {
        strings: {
          genericWebGLError:
            '无法创建 WebGL 全景渲染器或初始化全景纹理。请运行 outputs/诊断全景WebGL.ps1 检查具体原因。场景和热点数据仍保留。',
          loadingLabel: '正在加载全景…',
        },
        firstScene: first,
        autoLoad: true,
        showControls: true,
        showFullscreenCtrl: false,
        mouseZoom: tour.zoom && hooks.interactive !== false,
        draggable: tour.drag && hooks.interactive !== false,
        disableKeyboardCtrl: hooks.interactive === false,
        keyboardZoom: false,
        minYaw: tour.minYaw,
        maxYaw: tour.maxYaw,
        minPitch: tour.minPitch,
        maxPitch: tour.maxPitch,
        minHfov: tour.minHfov,
        maxHfov: tour.maxHfov,
        sceneFadeDuration: tour.transition === 'fade' ? 300 : 0,
        escapeHTML: true,
      },
      scenes,
    });
    let restore = hooks.initialView;
    viewer.on('load', () => {
      if (!disposed) {
        if (restore) {
          setView(restore);
          restore = undefined;
        }
        root.dataset.panoLoaded = 'true';
        root.dataset.panoScene = viewer.getScene();
        navigation.value = viewer.getScene();
        advanced.onScene();
        if(!hooks.onMove&&!replacingBackground){
          const scene=tour.scenes.find(s=>s.id===viewer.getScene());
          if(scene)for(const line of scene.timelines??[])if(line.onEnter)void playTimeline(scene,line.id);
        }
        if (rotating && !hooks.onMove) viewer.startAutoRotate(guide?.autoRotate || 2);
        if(!replacingBackground){hooks.onScene?.(viewer.getScene());emit('sceneEnter');}
      }
    });
    viewer.on('scenechange', () => {
      stopTimelines();
      if(!replacingBackground){if(!ownedSceneSwitch)cancelEvents();clearTimeout(viewTimer);emit('sceneLeave', { sceneId: root.dataset.panoScene ?? first });close();}
      root.dataset.panoLoaded = 'false';
    });
    viewer.on('error', (err: any) => {
      if (!disposed) show('全景加载失败', String(err));
    });
    viewer.on('mouseup', () => hooks.onView?.(current()));
  } catch (e) {
    show('全景暂不可用', String(e));
  }
  // Hotspots in advanced layers sit outside Pannellum's drag surface.
  // Route playback drags to the camera; edit mode keeps its hotspot handles.
  let hotspotDrag: {id:number;x:number;y:number;yaw:number;pitch:number;hfov:number;node:HTMLElement;moved:boolean}|undefined;
  let suppressHotspotClick=false;
  const hotspotDown=(e:PointerEvent)=>{
    if(hooks.onMove||hooks.interactive===false||!tour.drag||!viewer?.isLoaded()||!e.isPrimary||e.button!==0)return;
    const hotspot=(e.target as HTMLElement).closest<HTMLElement>('[data-pano-hotspot]');
    if(!hotspot||!root.contains(hotspot))return;
    e.preventDefault();
    viewer.stopMovement();
    suppressHotspotClick=false;
    hotspotDrag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:viewer.getYaw(),pitch:viewer.getPitch(),hfov:viewer.getHfov(),node:hotspot,moved:false};
    hotspot.setPointerCapture(e.pointerId);
  };
  const hotspotMove=(e:PointerEvent)=>{
    const d=hotspotDrag;if(!d||d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(Math.hypot(dx,dy)>4)d.moved=true;
    if(!d.moved)return;
    e.preventDefault();
    const box=container.getBoundingClientRect();
    const scale=d.hfov/Math.max(1,box.width);
    viewer.lookAt(Math.max(tour.minPitch,Math.min(tour.maxPitch,d.pitch+dy*scale)),d.yaw-dx*scale,d.hfov,false);
  };
  const hotspotUp=(e:PointerEvent)=>{
    const d=hotspotDrag;if(!d||d.id!==e.pointerId)return;
    suppressHotspotClick=d.moved||e.type==='pointercancel';
    if(d.node.hasPointerCapture(e.pointerId))d.node.releasePointerCapture(e.pointerId);
    hotspotDrag=undefined;
  };
  const hotspotClick=(e:MouseEvent)=>{
    if(suppressHotspotClick&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();suppressHotspotClick=false;}
  };
  root.addEventListener('pointerdown',hotspotDown,true);
  root.addEventListener('pointermove',hotspotMove,true);
  root.addEventListener('pointerup',hotspotUp,true);
  root.addEventListener('pointercancel',hotspotUp,true);
  root.addEventListener('click',hotspotClick,true);
  const mark = (e: MouseEvent) => {
    if (
      !viewer ||
      !hooks.placing ||
      (e.target as HTMLElement).closest('button,select,[data-pano-hotspot],.pnlm-controls')
    )
      return;
    const [pitch, yaw] = viewer.mouseEventToCoords(e);
    hooks.onMark?.(viewer.getScene(), {
      yaw: ((((yaw + 180) % 360) + 360) % 360) - 180,
      pitch: Math.max(-90, Math.min(90, pitch)),
      hfov: viewer.getHfov(),
    });
  };
  // The panorama drag layer can suppress click; distinguish a tap from a drag
  // using pointer capture-phase events instead of relying on a bubbling click.
  let markStart: { x: number; y: number; id: number } | undefined;
  const markDown = (e: PointerEvent) => {
    if (e.isPrimary && e.button === 0) markStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const markUp = (e: PointerEvent) => {
    if (
      markStart?.id === e.pointerId &&
      Math.hypot(e.clientX - markStart.x, e.clientY - markStart.y) < 5
    )
      mark(e);
    markStart = undefined;
  };
  container.addEventListener('pointerdown', markDown, true);
  container.addEventListener('pointerup', markUp, true);
  const resize = new ResizeObserver(() => viewer?.resize());
  resize.observe(root);
  return {
    previewGeometry(id:string, geometry?: Pick<NonNullable<PanoHotspot['visual']>,'width'|'height'|'rotation'>) {
      const scene=tour.scenes.find(s=>s.id===viewer?.getScene());
      const spot=scene?.hotspots.find(h=>h.id===id);
      if (!scene || !spot || !hooks.onMove) return;
      if (spot.visual) { advanced.previewGeometry(id,geometry); return; }
      if (!geometry) { clearLegacyPreview(); return; }
      const node=hotspotNodes.get(scene.id+'/'+id);
      if (!node) return;
      if (legacyPreview?.node !== node) {
        clearLegacyPreview();
        const image=node.querySelector('img') ?? undefined;
        legacyPreview={node,width:node.style.width,height:node.style.height,image,rotation:image?.style.rotate ?? ''};
      }
      node.style.width=geometry.width+'px';
      node.style.height=geometry.height+'px';
      if (legacyPreview.image) legacyPreview.image.style.rotate=geometry.rotation+'deg';
    },
    previewTimeline:(id:string)=>{
      const scene=tour.scenes.find(s=>s.id===viewer?.getScene());
      if(scene){stopTimelines();void playTimeline(scene,id);}
    },
    view: current,
    look: setView,
    scene: (id: string) => {
      close();
      viewer?.loadScene(id);
    },
    dispose: () => {
      disposed = true;cancelEvents();stopTimelines();
      root.removeEventListener('pointerdown',hotspotDown,true);
      root.removeEventListener('pointermove',hotspotMove,true);
      root.removeEventListener('pointerup',hotspotUp,true);
      root.removeEventListener('pointercancel',hotspotUp,true);
      root.removeEventListener('click',hotspotClick,true);
      for(const url of pictures.values())URL.revokeObjectURL(url);pictures.clear();
      clearTimeout(viewTimer);
      root.removeEventListener('openclass-panorama-command', command);
      resize.disconnect();
      root.removeEventListener('keydown', dismissOnEscape);
      container.removeEventListener('pointerdown', markDown, true);
      container.removeEventListener('pointerup', markUp, true);
      close();
      advanced.dispose();
      viewer?.destroy();
      ['click', 'dblclick', 'wheel', 'pointerdown', 'keydown', 'keyup', 'touchstart'].forEach((k) =>
        root.removeEventListener(k, stop),
      );
      root.replaceChildren();
      const zeroStyle = document.createElement('style');
      zeroStyle.textContent =
        '[data-pano-zero="true"]{visibility:hidden!important;pointer-events:none!important}';
      root.append(zeroStyle);
      delete root.dataset.panoLoaded;
    },
  };
}
