import { createTransitionRenderer } from '../transitions/renderer.js';
import type { Tour, PanoHotspot } from './model.js';
import type { PanoHooks } from './runtime.js';
/** Self-contained: also serialized into the offline player. */
export function advancedPanorama(
  root: HTMLElement,
  container: HTMLElement,
  tour: Tour,
  assets: Record<string, string>,
  hooks: PanoHooks,
  getViewer: () => any,
  effects = createTransitionRenderer(),
) {
  let effectPlayer: ReturnType<typeof effects.play> | undefined;
  let portalViewer: any;
  let portalFrame = 0;
  let cancelLoad: (() => void) | undefined;
  let disposed = false,
    frame = 0,
    last = 0,
    nextConditions = 0,
    serial = 0,
    second: any,
    stereo = false;
  let occlusionPolygons: number[][][] = [];
  const pointMasked = (clientX: number, clientY: number) => {
    const r = root.getBoundingClientRect(),
      x = ((clientX - r.left) / r.width) * root.clientWidth,
      y = ((clientY - r.top) / r.height) * root.clientHeight;
    return occlusionPolygons.some((points) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[i],
          b = points[j];
        if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
          inside = !inside;
      }
      return inside;
    });
  };
  type Geometry = Pick<NonNullable<PanoHotspot['visual']>, 'width'|'height'|'rotation'>;
  let draft: {node: HTMLElement; geometry: Geometry} | undefined;
  const stateRefresh: (() => void)[] = [];
  const stateMemory = new Map<PanoHotspot, { selected: boolean; visited: boolean }>();
  const sphereTiles = new Map<
    HTMLElement,
    { el: HTMLElement; u: number; v: number; canvas?: HTMLCanvasElement }[]
  >();
  const cleanups: (() => void)[] = [],
    nodes: {
      h: PanoHotspot;
      source: HTMLElement;
      node: HTMLElement;
      content: HTMLElement;
      base: string;
      selected: boolean;
      visited: boolean;
    }[] = [];
  const style = document.createElement('style');
  style.textContent =
    '@keyframes ocPanoFloat{50%{translate:0 -12px}}@keyframes ocPanoPulse{50%{scale:1.15}}@keyframes ocPanoSpin{to{rotate:360deg}}@keyframes ocPanoBlink{50%{opacity:.25}}';
  root.append(style);
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;overflow:hidden';
  root.append(overlay);
  const screenLayer = document.createElement('div');
  screenLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:3';
  root.append(screenLayer);
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg');
  svg.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  const defs = document.createElementNS(ns, 'defs'),
    clip = document.createElementNS(ns, 'mask'),
    path = document.createElementNS(ns, 'path'),
    outline = document.createElementNS(ns, 'path');
  const clipId = 'pano-mask-' + Math.random().toString(36).slice(2);
  clip.id = clipId;
  clip.setAttribute('x','0');
  clip.setAttribute('y','0');
  clip.setAttribute('maskUnits', 'userSpaceOnUse');
  path.setAttribute('fill', 'white');
  clip.append(path);
  const masks = (tour.advanced?.occlusions ?? []).map(() => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('fill', 'black');
    clip.append(p);
    return p;
  });
  defs.append(clip);
  svg.append(defs, outline);
  outline.setAttribute('fill', 'none');
  outline.setAttribute('stroke', '#ffcc33');
  outline.setAttribute('stroke-width', '2');
  root.append(svg);
  const mirror = document.createElement('div');
  mirror.style.cssText =
    'position:absolute;left:50%;top:0;width:50%;height:100%;pointer-events:none;z-index:2;overflow:hidden;display:none';
  root.append(mirror);
  const mirrorScreen = mirror.cloneNode() as HTMLElement;
  mirrorScreen.style.zIndex = '3';
  root.append(mirrorScreen);
  const mirrored = new Map<HTMLElement, HTMLElement>();
  const message = document.createElement('p');
  if (!hooks.onMove) message.role = 'status';
  message.style.cssText =
    'position:absolute;top:48px;left:10px;z-index:9;background:#fff;color:#17233d';
  root.append(message);
  function register(h: PanoHotspot, source: HTMLElement) {
    const v = h.visual;
    if (!v) return;
    for (let i = nodes.length - 1; i >= 0; i--)
      if (nodes[i].h === h) {
        const old = nodes[i];
        old.content.querySelectorAll('video').forEach((v) => {
          v.pause();
          v.removeAttribute('src');
          v.load();
        });
        old.node.remove();
        sphereTiles.get(old.node)?.forEach((t) => t.el.remove());
        sphereTiles.delete(old.node);
        nodes.splice(i, 1);
      }

    const node = source.cloneNode(true) as HTMLElement;
    source.dataset.panoZero = 'true';
    source.removeAttribute('data-pano-hotspot');
    source.removeAttribute('role');
    source.tabIndex = -1;
    let drag: { x: number; y: number } | undefined,
      moved = false;
    node.addEventListener('pointerdown', (e) => {
      if (!hooks.onMove) return;
      e.stopPropagation();
      drag = { x: e.clientX, y: e.clientY };
      moved = false;
      node.setPointerCapture(e.pointerId);
    });
    node.addEventListener('pointermove', (e) => {
      if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) moved = true;
    });
    node.addEventListener('pointerup', (e) => {
      if (!drag) return;
      e.stopPropagation();
      if (moved) {
        if (v.placement === 'screen') {
          message.textContent = '屏幕固定内容请使用位置设置；场景内容可直接拖动。';
        } else {
          const [pitch, yaw] = getViewer().mouseEventToCoords(e);
          hooks.onMove?.(
            getViewer().getScene(),
            h.id,
            ((((yaw + 180) % 360) + 360) % 360) - 180,
            Math.max(-90, Math.min(90, pitch)),
          );
        }
      }
      drag = undefined;
    });
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      if (moved) {
        moved = false;
        return;
      }
      source.click();
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        node.click();
      }
    });
    const content = document.createElement('div');
    content.style.cssText = node.style.cssText;
    content.style.position = 'relative';
    content.style.width = '100%';
    content.style.height = '100%';
    content.style.boxSizing = 'border-box';
    // The base hotspot is circular. Advanced masks own the content shape.
    if (v.mask !== 'none' || h.appearance === 'image') content.style.borderRadius = '0';
    content.style.clipPath = 'none';
    content.style.maskImage = 'none';
    content.style.minWidth = '0';
    content.style.minHeight = '0';
    content.style.maxWidth = 'none';
    while (node.firstChild) content.append(node.firstChild);
    node.append(content);
    node.style.background = 'transparent';
    node.style.border = '0';
    node.style.padding = '0';
    node.style.borderRadius = '0';
    if (!h.size || !v.width || !v.height) {
      node.dataset.panoZero = 'true';
      node.tabIndex = -1;
    }
    node.style.width = (h.size ? v.width : 0) + 'px';
    node.style.height = (h.size ? v.height : 0) + 'px';
    content.style.overflow = 'hidden';
    if (v.mask === 'ellipse') content.style.clipPath = 'ellipse(50% 50% at 50% 50%)';
    if (v.mask === 'rounded') content.style.borderRadius = '18%';
    if (v.mask === 'polygon')
      content.style.clipPath = `polygon(${v.points.map((p) => p.join('% ') + '%').join(',')})`;
    if (v.feather) {
      const mask = document.createElement('canvas'),
        scale = Math.min(1, 512 / Math.max(v.width, v.height));
      mask.width = Math.ceil(v.width * scale);
      mask.height = Math.ceil(v.height * scale);
      const ctx = mask.getContext('2d')!;
      ctx.scale(scale, scale);
      ctx.filter = `blur(${v.feather / 2}px)`;
      ctx.fillStyle = 'white';
      ctx.beginPath();
      if (v.mask === 'ellipse')
        ctx.ellipse(
          v.width / 2,
          v.height / 2,
          Math.max(1, v.width / 2 - v.feather / 2),
          Math.max(1, v.height / 2 - v.feather / 2),
          0,
          0,
          Math.PI * 2,
        );
      else if (v.mask === 'polygon') {
        v.points.forEach((p, i) =>
          i
            ? ctx.lineTo((p[0] / 100) * v.width, (p[1] / 100) * v.height)
            : ctx.moveTo((p[0] / 100) * v.width, (p[1] / 100) * v.height),
        );
        ctx.closePath();
      } else if (v.mask === 'rounded')
        ctx.roundRect(
          v.feather / 2,
          v.feather / 2,
          Math.max(1, v.width - v.feather),
          Math.max(1, v.height - v.feather),
          Math.min(v.width, v.height) * 0.18,
        );
      else
        ctx.rect(
          v.feather / 2,
          v.feather / 2,
          Math.max(1, v.width - v.feather),
          Math.max(1, v.height - v.feather),
        );
      ctx.fill();
      content.style.clipPath = 'none';
      content.style.maskImage = `url(${mask.toDataURL()})`;
      content.style.maskSize = '100% 100%';
    }
    const anim = {
      float: 'ocPanoFloat',
      pulse: 'ocPanoPulse',
      spin: 'ocPanoSpin',
      blink: 'ocPanoBlink',
      none: '',
    }[v.animation];
    if (anim && !hooks.onMove)
      content.style.animation = `${anim} ${v.duration}ms ease-in-out infinite`;
    if (h.iconAssetId && /^data:video\//.test(assets[h.iconAssetId] ?? '')) {
      content.replaceChildren();
      const video = document.createElement('video');
      video.src = assets[h.iconAssetId];
      video.loop = v.videoLoop;
      video.muted = v.videoMuted;
      video.playsInline = true;
      video.controls = true;
      video.style.cssText = 'width:100%;height:100%;object-fit:contain';
      content.append(video);
      if (v.videoAutoplay && !hooks.onMove)
        void video.play().catch(() => {
          video.controls = true;
        });
      cleanups.push(() => {
        video.pause();
        video.removeAttribute('src');
        video.load();
      });
    }
    for (const media of content.querySelectorAll<HTMLElement>('img,video')) {
      // Explicit media bounds avoid grid intrinsic sizing overriding the crop viewport.
      media.style.position = 'absolute';
      media.style.left = '0';
      media.style.top = '0';
      media.style.width = '100%';
      media.style.height = '100%';
      media.style.minWidth = '0';
      media.style.minHeight = '0';
      media.style.maxWidth = 'none';
      media.style.maxHeight = 'none';
      media.style.borderRadius = '0';
      media.style.objectPosition = 'center';
      media.style.transformOrigin = 'center';
      media.style.objectFit = v.crop?.fit ?? 'contain';
      media.style.transform = `translate(${v.crop?.x ?? 0}%,${v.crop?.y ?? 0}%) scale(${v.crop?.zoom ?? 1})`;
    }
    const item = {
      h,
      source,
      node,
      content,
      base: content.style.cssText,
      selected: stateMemory.get(h)?.selected ?? false,
      visited: stateMemory.get(h)?.visited ?? false,
    };
    nodes.push(item);
    const apply = (state: string) => {
      content.style.cssText = item.base;
      const value = v.states?.[state as keyof NonNullable<typeof v.states>];
      if (value) {
        if (value.color) content.style.background = value.color;
        if (value.opacity !== undefined) content.style.opacity = String(value.opacity);
        if (value.scale !== undefined) content.style.scale = String(value.scale);
        if (value.radius !== undefined) content.style.borderRadius = value.radius + '%';
        const img = content.querySelector('img');
        if (img && value.assetId) img.src = assets[value.assetId];
      }
      const img = content.querySelector('img');
      if (img && !value?.assetId && h.iconAssetId) img.src = assets[h.iconAssetId];
      for (const tile of sphereTiles.get(node) ?? []) {
        const c = tile.el.firstElementChild as HTMLElement;
        c.style.background = content.style.background;
        c.style.borderRadius = content.style.borderRadius;
        c.style.opacity = String(value?.opacity ?? 1);
        const image = c.querySelector('img');
        if (image && h.iconAssetId) image.src = assets[value?.assetId ?? h.iconAssetId];
      }
      node.dataset.panoState = state;
    };
    const isDisabled = () =>
      v.disabled || (!hooks.onMove && !!v.enabledWhen && !hooks.evaluateCondition?.(v.enabledWhen));
    const isSelected = () =>
      v.selectedWhen ? (hooks.evaluateCondition?.(v.selectedWhen) ?? false) : item.selected;
    const rest = () =>
      apply(
        isDisabled()
          ? 'disabled'
          : isSelected()
            ? 'selected'
            : item.visited
              ? 'visited'
              : 'default',
      );
    rest();
    if (v.enabledWhen || v.selectedWhen) {
      let lastDisabled = isDisabled(),
        lastSelected = isSelected();
      stateRefresh.push(() => {
        const d = isDisabled(),
          s = isSelected();
        if (d !== lastDisabled || s !== lastSelected) {
          rest();
          lastDisabled = d;
          lastSelected = s;
        }
      });
    }
    node.addEventListener('pointerenter', () => {
      if (!isDisabled()) apply('hover');
    });
    node.addEventListener('pointerleave', rest);
    node.addEventListener('pointerdown', () => {
      if (!isDisabled()) apply('pressed');
    });
    node.addEventListener('pointerup', rest);
    node.addEventListener(
      'click',
      (e) => {
        if (hooks.onMove) return;
        const rect = node.getBoundingClientRect();
        if (
          isDisabled() ||
          v.decorative ||
          (v.placement !== 'screen' &&
            pointMasked(
              e.clientX || rect.left + rect.width / 2,
              e.clientY || rect.top + rect.height / 2,
            ))
        ) {
          e.stopImmediatePropagation();
          return;
        }
        item.visited = true;
        if (v.toggle) item.selected = !item.selected;
        stateMemory.set(h, { selected: item.selected, visited: item.visited });
        rest();
      },
      true,
    );
    if (v.decorative && !hooks.onMove) {
      node.removeAttribute('role');
      node.removeAttribute('tabindex');
      node.style.cursor = 'default';
    }
    node.style.visibility = 'visible';
    node.style.position = 'absolute';
    node.style.left = '0';
    node.style.top = '0';
    node.style.margin = '0';
    node.style.transformOrigin = '0 0';
    node.style.pointerEvents = hooks.interactive === false ? 'none' : 'auto';
    queueMicrotask(() => {
      if (!disposed) (v.placement === 'screen' ? screenLayer : overlay).append(node);
    });
    if (v.placement === 'sphere') {
      const tiles: { el: HTMLElement; u: number; v: number; canvas?: HTMLCanvasElement }[] = [];
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 8; i++) {
          const tile = document.createElement('div');
          tile.style.cssText = `position:absolute;left:0;top:0;width:${v.width / 8 + 0.5}px;height:${v.height / 4 + 0.5}px;overflow:hidden;transform-origin:0 0;pointer-events:none;`;
          const copy = content.cloneNode(true) as HTMLElement;
          copy.style.position = 'absolute';
          copy.style.width = v.width + 'px';
          copy.style.height = v.height + 'px';
          copy.style.left = (-i * v.width) / 8 + 'px';
          copy.style.top = (-j * v.height) / 4 + 'px';
          copy.style.animation = 'none';
          let canvas: HTMLCanvasElement | undefined;
          const video = copy.querySelector('video');
          if (video) {
            canvas = document.createElement('canvas');
            canvas.width = Math.min(640, v.width);
            canvas.height = Math.min(360, v.height);
            canvas.style.cssText = video.style.cssText;
            video.replaceWith(canvas);
          }
          tile.append(copy);
          overlay.append(tile);
          tiles.push({ el: tile, u: i, v: j, canvas });
        }
      sphereTiles.set(node, tiles);
      content.style.opacity = '0';
      item.base = content.style.cssText;
    }
  }
  const transition = document.createElement('div');
  transition.dataset.panoTransition = '';
  transition.style.cssText =
    'position:absolute;inset:0;z-index:20;display:none;pointer-events:auto;background:#000;overflow:hidden';
  root.append(transition);
  const lastViews=new Map<string,{yaw:number;pitch:number;hfov:number}>();
  const switchScene = async (
    id: string,
    view?: { pitch: number; yaw: number; hfov: number },
    effect = tour.advanced?.effect,
    origin?: { x: number; y: number },
  ) => {
    const viewer = getViewer();
    if (!viewer || disposed || transition.style.display !== 'none') return;
    if(!tour.scenes.some(s=>s.id===id))return;
    if(!hooks.onMove && id!==viewer.getScene()){
      lastViews.set(viewer.getScene(),{yaw:viewer.getYaw(),pitch:viewer.getPitch(),hfov:viewer.getHfov()});
      if(tour.restoreLastView && lastViews.has(id))view=lastViews.get(id);
    }
    if (!effect || hooks.onMove) {
      viewer.loadScene(id, view?.pitch, view?.yaw, view?.hfov);
      return;
    }
    if (transition.style.display !== 'none') return;
    const playLayers = (
      phase: 'exit' | 'enter',
      ms: number,
      delay = 0,
      fill: FillMode = 'both',
    ) => {
      for (const l of effect.layers ?? []) {
        if (l.phase !== phase) continue;
        const el = document.createElement('div');
        el.dataset.panoEffectLayer = l.id;
        el.dataset.panoEffectPhase = phase;
        el.style.cssText = `position:absolute;z-index:2;width:10%;aspect-ratio:1;pointer-events:none;opacity:0;background:${l.color};border-radius:${l.shape === 'circle' ? '50%' : '0'};`;
        transition.append(el);
        const pose = (p: typeof l.from) => ({
          left: p.x + '%',
          top: p.y + '%',
          transform: `translate(-50%,-50%) scale(${p.scale}) rotate(${p.rotation}deg)`,
          opacity: p.opacity,
        });
        el.animate([pose(l.from), pose(l.to)], { duration: ms, delay, fill });
      }
    };
    // Portal / iris transitions composite two live scenes. Never cover the
    // aperture with an opaque glow: the destination must remain visible inside.
    if (effect.style !== 'fade') {
      const target = tour.scenes.find((s) => s.id === id);
      if (!target || !assets[target.assetId]) return;
      const ticket = ++serial;
      transition.replaceChildren();
      transition.style.display = 'block';
      transition.style.background = 'transparent';
      transition.style.opacity = '1';
      const destination = document.createElement('div');
      destination.dataset.panoPortalDestination = id;
      destination.style.cssText = 'position:absolute;inset:0;visibility:hidden;pointer-events:none';
      transition.append(destination);
      const center = effect.center === 'hotspot' && origin ? origin : { x: effect.x, y: effect.y };
      const x = (root.clientWidth * center.x) / 100,
        y = (root.clientHeight * center.y) / 100;
      const maxRadius =
        Math.hypot(Math.max(x, root.clientWidth - x), Math.max(y, root.clientHeight - y)) + 4;
      const waitLoad = (v: any, start?: () => void) =>
        new Promise<void>((resolve, reject) => {
          const cleanup = () => {
            clearTimeout(timer);
            v.off('load', done);
            v.off('error', fail);
            cancelLoad = undefined;
          };
          const done = () => {
            cleanup();
            resolve();
          };
          const fail = () => {
            cleanup();
            reject(Error('目标场景加载失败，原场景已保留'));
          };
          const timer = setTimeout(fail, 20000);
          cancelLoad = () => {
            cleanup();
            reject(Error('全景已关闭'));
          };
          v.on('load', done);
          v.on('error', fail);
          start?.();
        });
      try {
        let oldEffectFrame: Promise<CanvasImageSource> | undefined;
        if (effect.style === 'effect') {
          const src = viewer
            .getRenderer()
            .render(
              (viewer.getPitch() * Math.PI) / 180,
              (viewer.getYaw() * Math.PI) / 180,
              (viewer.getHfov() * Math.PI) / 180,
              { returnImage: true },
            );
          oldEffectFrame = new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(Error('场景画面读取失败'));
            image.src = src;
          });
          oldEffectFrame.catch(() => {});
        }
        const endView = view ?? target.view;
        portalViewer = (window as any).pannellum.viewer(destination, {
          type: 'equirectangular',
          panorama: assets[target.assetId],
          yaw: endView.yaw,
          pitch: endView.pitch,
          hfov: endView.hfov,
          minHfov: tour.minHfov,
          maxHfov: tour.maxHfov,
          autoLoad: true,
          showControls: false,
          draggable: false,
          mouseZoom: false,
          disableKeyboardCtrl: true,
          hotSpots: [],
          escapeHTML: true,
        });
        await waitLoad(portalViewer);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        if (disposed || ticket !== serial) return;
        destination.style.visibility = 'visible';
        if (effect.style === 'effect' && effect.effect) {
          const src = portalViewer
            .getRenderer()
            .render(
              (endView.pitch * Math.PI) / 180,
              (endView.yaw * Math.PI) / 180,
              (endView.hfov * Math.PI) / 180,
              { returnImage: true },
            );
          const nextFrame = new Promise<CanvasImageSource>((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(Error('目标画面读取失败'));
            image.src = src;
          });
          const settings = { ...effect.effect, ...(effect.center === 'hotspot' ? center : {}) };
          effectPlayer = effects.play(
            transition,
            oldEffectFrame!,
            nextFrame,
            settings,
            effect.duration,
          );
          transition.dataset.panoEffectStyle = effect.effect.kind;
          transition.dataset.panoTransitionPhase = 'composite';
          // Keep original visible until both textures are ready.
          destination.style.visibility = 'hidden';
          while (!effectPlayer.ready && !effectPlayer.failure && !disposed && ticket === serial)
            await new Promise((r) => setTimeout(r, 16));
          if (disposed || ticket !== serial) return;
          const split = effect.duration * (effect.handoff ?? 0.5);
          playLayers('exit', split, 0, 'none');
          playLayers('enter', effect.duration - split, split, 'none');
          transition
            .querySelectorAll<HTMLElement>('[data-pano-effect-layer]')
            .forEach((n) => (n.style.zIndex = '40'));
          await effectPlayer.finished;
          if (disposed || ticket !== serial) return;
          if (effectPlayer.failure) {
            message.textContent = '此设备使用兼容淡入淡出：' + effectPlayer.failure;
            destination.style.visibility = 'visible';
            await destination.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 300,
              fill: 'forwards',
            }).finished;
          }
          destination.style.visibility = 'visible';
          await waitLoad(viewer, () =>
            viewer.loadScene(id, endView.pitch, endView.yaw, endView.hfov),
          );
          return;
        }
        destination.style.clipPath = `circle(0px at ${x}px ${y}px)`;
        transition.dataset.panoTransitionPhase = 'composite';
        transition.dataset.panoEffectStyle = effect.style;
        const split = effect.duration * (effect.handoff ?? 0.5);
        playLayers('exit', split, 0, 'none');
        playLayers('enter', effect.duration - split, split, 'none');
        const aperture = destination.animate(
          [
            { clipPath: `circle(0px at ${x}px ${y}px)` },
            { clipPath: `circle(${maxRadius}px at ${x}px ${y}px)` },
          ],
          { duration: effect.duration, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' },
        );
        if (effect.style === 'portal' || effect.style === 'tunnel') {
          const glow = document.createElement('canvas');
          glow.dataset.panoPortalGlow = '';
          glow.width = root.clientWidth;
          glow.height = root.clientHeight;
          glow.style.cssText =
            'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen';
          transition.append(glow);
          const g = glow.getContext('2d')!;
          const oldFov = viewer.getHfov();
          const paint = () => {
            if (disposed || ticket !== serial) return;
            const k = Math.min(1, Math.max(0, Number(aperture.currentTime ?? 0) / effect.duration));
            const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
            const radius =
              e *
              maxRadius *
              (effect.contour === 'ellipse' ? 1.65 : effect.contour === 'diamond' ? Math.SQRT2 : 1);
            const points: [number, number][] = [];
            for (let i = 0; i < 192; i++) {
              const a = (i / 192) * Math.PI * 2;
              const r = Math.max(
                0,
                radius -
                  (effect.style === 'portal'
                    ? Math.sin(
                        a * (effect.waveCount ?? 7) +
                          ((k * effect.duration) / 1000) * (effect.waveSpeed ?? 5),
                      ) *
                      root.clientHeight *
                      ((effect.waveAmplitude ?? 1.75) / 100) *
                      Math.sin(Math.PI * k)
                    : 0),
              );
              const shape =
                effect.contour === 'diamond'
                  ? 1 / (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)))
                  : 1;
              points.push([
                x + Math.cos(a) * r * shape,
                y + Math.sin(a) * r * shape * (effect.contour === 'ellipse' ? 0.62 : 1),
              ]);
            }
            // The same wavy contour clips the destination and carries the glow.
            destination.style.clipPath =
              'polygon(' + points.map((p) => p[0] + 'px ' + p[1] + 'px').join(',') + ')';
            g.clearRect(0, 0, glow.width, glow.height);
            g.globalCompositeOperation = 'lighter';
            const path = () => {
              g.beginPath();
              points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
              g.closePath();
            };
            const fade =
              Math.min(1, k * 12) * Math.min(1, (1 - k) * 7) * (effect.glowStrength ?? 1);
            // Gaussian-like broad halo plus bright core, never an opaque fill.
            for (let j = 6; j >= 1; j--) {
              path();
              g.lineWidth = Math.max(2, root.clientHeight * ((effect.glowWidth ?? 1.2) / 100) * j);
              g.strokeStyle = effect.color;
              g.globalAlpha = Math.min(1, fade * (j === 1 ? 0.85 : 0.12));
              g.stroke();
            }
            path();
            g.lineWidth = Math.max(1.5, root.clientHeight * 0.005);
            g.strokeStyle = '#fff6dc';
            g.globalAlpha = Math.min(1, fade);
            g.stroke();
            if (effect.style === 'tunnel') {
              // Rings approach from the vanishing point instead of sitting
              // outside the aperture (where they immediately left the viewport).
              const reach = maxRadius * (0.65 + effect.radius / 100);
              for (let i = 0; i < effect.rings; i++) {
                const depth = (i / effect.rings + k * 1.8) % 1;
                const r = Math.max(2, reach * depth * depth);
                const alpha = fade * Math.sin(depth * Math.PI);
                g.beginPath();
                g.ellipse(x, y, r, r, 0, 0, Math.PI * 2);
                g.strokeStyle = effect.color;
                g.lineWidth = 12;
                g.globalAlpha = Math.min(1, alpha * 0.2);
                g.stroke();
                g.lineWidth = 4;
                g.globalAlpha = Math.min(1, alpha * 0.9);
                g.stroke();
                g.strokeStyle = '#fff6dc';
                g.lineWidth = 1.5;
                g.globalAlpha = Math.min(1, alpha);
                g.stroke();
              }
            }
            const advance = Math.sin(k * Math.PI) * effect.zoom;
            viewer.setHfov(Math.max(tour.minHfov, oldFov - advance), false);
            portalViewer?.setHfov(Math.max(tour.minHfov, endView.hfov - advance), false);
            portalFrame = requestAnimationFrame(paint);
          };
          // Cancel the circular CSS mask: the live contour above is authoritative.
          (aperture.effect as KeyframeEffect)?.setKeyframes([{ opacity: 1 }, { opacity: 1 }]);
          paint();
        }
        await aperture.finished;
        if (disposed || ticket !== serial) return;
        // Stop the outgoing camera animation before loading the destination.
        // Otherwise its RAF keeps writing oldFov into the newly loaded scene.
        cancelAnimationFrame(portalFrame);
        portalFrame = 0;
        viewer.stopMovement();
        portalViewer?.stopMovement();
        portalViewer?.lookAt(endView.pitch, endView.yaw, endView.hfov, false);
        transition.dataset.panoTransitionPhase = 'handoff';
        // Keep the fully revealed destination above the main renderer while it
        // loads, so there is no blank frame or opaque cover during handoff.
        await waitLoad(viewer, () =>
          viewer.loadScene(id, endView.pitch, endView.yaw, endView.hfov),
        );
      } catch (e) {
        if (!disposed) message.textContent = String(e);
      } finally {
        cancelAnimationFrame(portalFrame);
        portalViewer?.destroy();
        portalViewer = undefined;
        if (!disposed && ticket === serial) {
          transition.getAnimations({ subtree: true }).forEach((a) => a.cancel());
          transition.replaceChildren();
          transition.style.display = 'none';
          delete transition.dataset.panoTransitionPhase;
        }
      }
      return;
    }
    transition.style.background = '#000';
    const ticket = ++serial,
      duration = effect.duration * (effect.handoff ?? 0.5);
    transition.style.display = 'block';
    transition.replaceChildren();
    transition.style.opacity = '1';
    const center = effect.center === 'hotspot' && origin ? origin : { x: effect.x, y: effect.y };
    const veil = document.createElement('div');
    veil.style.cssText = `position:absolute;inset:-50%;background:${effect.style === 'fade' ? '#000' : `radial-gradient(circle at ${center.x}% ${center.y}%,#fff 0%,${effect.color} 15%,#000 50%)`}`;
    transition.append(veil);
    if (effect.zoom)
      viewer.setHfov(Math.max(tour.minHfov, viewer.getHfov() - effect.zoom), duration);
    playLayers('exit', duration);
    const animation = transition.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration,
      fill: 'forwards',
    });
    try {
      await animation.finished;
      if (disposed || ticket !== serial) return;
      await new Promise<void>((resolve, reject) => {
        const done = () => {
            cleanup();
            resolve();
          },
          fail = () => {
            cleanup();
            reject(Error('目标场景加载失败'));
          },
          timer = setTimeout(fail, 20000);
        const cleanup = () => {
          clearTimeout(timer);
          viewer.off('load', done);
          viewer.off('error', fail);
          cancelLoad = undefined;
        };
        cancelLoad = () => {
          cleanup();
          reject(Error('全景已关闭'));
        };
        viewer.on('load', done);
        viewer.on('error', fail);
        viewer.loadScene(id, view?.pitch, view?.yaw, view?.hfov);
      });
      if (disposed || ticket !== serial) return;
      animation.cancel();
      playLayers('enter', effect.duration - duration);
      await transition.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: effect.duration - duration,
        fill: 'forwards',
      }).finished;
    } catch (e) {
      if (!disposed) message.textContent = String(e);
    } finally {
      if (!disposed && ticket === serial) {
        transition.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        transition.style.display = 'none';
        transition.replaceChildren();
      }
    }
  };
  const devices = tour.advanced?.devices;
  const controls = document.createElement('div');
  controls.style.cssText = 'position:absolute;right:8px;bottom:8px;z-index:8;display:flex;gap:6px';
  if (!hooks.onMove) root.append(controls);
  const button = (name: string, run: () => void) => {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = (e) => {
      e.stopPropagation();
      run();
    };
    controls.append(b);
    return b;
  };
  let gaze = false,
    focused: HTMLElement | undefined,
    gazeAt = 0,
    fired = false;
  if (devices?.gaze) {
    const b = button('开启凝视', () => {
      gaze = !gaze;
      b.textContent = gaze ? '关闭凝视' : '开启凝视';
      focused = undefined;
      reticle.hidden = !gaze;
      reticle2.hidden = !gaze || !stereo;
    });
  }
  const reticle = document.createElement('div');
  reticle.hidden = true;
  reticle.style.cssText =
    'position:absolute;left:50%;top:50%;width:22px;height:22px;translate:-50% -50%;border:3px solid white;border-radius:50%;pointer-events:none;z-index:10;background:#0004';
  root.append(reticle);
  const reticle2 = reticle.cloneNode() as HTMLElement;
  reticle2.style.left = '75%';
  root.append(reticle2);
  if (devices?.orientation) {
    const b = button('开启体感', () => {
      void (async () => {
        try {
          const ev = (window as any).DeviceOrientationEvent;
          if (!ev) throw Error('当前设备不支持方向传感器');
          if (ev.requestPermission && (await ev.requestPermission()) !== 'granted')
            throw Error('未获得传感器授权');
          const v = getViewer();
          if (v.isOrientationActive()) {
            v.stopOrientation();
            b.textContent = '开启体感';
          } else if (v.isOrientationSupported()) {
            v.startOrientation();
            b.textContent = '关闭体感';
          } else throw Error('未检测到方向数据，请使用支持传感器的设备和安全来源');
        } catch (e) {
          message.textContent = String(e);
        }
      })();
    });
  }
  const right = document.createElement('div');
  right.style.cssText =
    'position:absolute;left:50%;top:0;width:50%;height:100%;display:none;pointer-events:none';
  root.append(right);
  const refreshSecond = () => {
    second?.destroy();
    second = undefined;
    if (stereo) {
      const v = getViewer();
      second = (window as any).pannellum.viewer(right, {
        ...v.getConfig(),
        ...(v.getMotionCanvas?.() ? { panorama:v.getMotionCanvas(), dynamic:true, dynamicUpdate:true } : {}),
        ocSound:false,
        ocAudioControls:false,
        autoLoad: true,
        showControls: false,
        draggable: false,
        mouseZoom: false,
        autoRotate: 0,
        hotSpots: [],
      });
    }
  };
  if (devices?.stereo) {
    const b = button('双目分屏', () => {
      stereo = !stereo;
      b.textContent = stereo ? '退出分屏' : '双目分屏';
      container.style.width = stereo ? '50%' : '100%';
      overlay.style.width = stereo ? '50%' : '100%';
      right.style.display = stereo ? 'block' : 'none';
      mirror.style.display = stereo ? 'block' : 'none';
      mirrorScreen.style.display = mirror.style.display;
      reticle.style.left = stereo ? '25%' : '50%';
      reticle2.hidden = !gaze || !stereo;
      focused = undefined;
      if (!stereo) {
        mirror.replaceChildren();
        mirrorScreen.replaceChildren();
        mirrored.clear();
      }
      getViewer()?.resize();
      refreshSecond();
    });
  }
  const particles = tour.advanced?.particles,
    canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d');
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:21;mix-blend-mode:screen';
  canvas.dataset.panoParticles = '';
  if (particles && !hooks.onMove) root.append(canvas);
  const rad = Math.PI / 180;
  function tick(now: number) {
    if (disposed) return;
    frame = requestAnimationFrame(tick);
    if (document.hidden || now - last < 33) return;
    last = now;
    const viewer = getViewer();
    if (!viewer?.isLoaded()) return;
    const w = container.clientWidth,
      h = root.clientHeight,
      yaw = viewer.getYaw(),
      pitch = viewer.getPitch(),
      f = w / (2 * Math.tan((viewer.getHfov() * rad) / 2));
    if (now >= nextConditions) {
      nextConditions = now + 200;
      stateRefresh.forEach((fn) => fn());
    }
    const yr = yaw * rad,
      pr = pitch * rad;
    const cam = (p: number[]) => [
      p[0] * Math.cos(yr) - p[2] * Math.sin(yr),
      -p[0] * Math.sin(pr) * Math.sin(yr) +
        p[1] * Math.cos(pr) -
        p[2] * Math.sin(pr) * Math.cos(yr),
      p[0] * Math.cos(pr) * Math.sin(yr) + p[1] * Math.sin(pr) + p[2] * Math.cos(pr) * Math.cos(yr),
    ];
    let maskPath = `M0 0H${w}V${h}H0Z`,
      outlinePath = '';
    occlusionPolygons = [];
    masks.forEach((p) => p.setAttribute('d', ''));
    for (const [maskIndex, m] of (tour.advanced?.occlusions ?? []).entries()) {
      if (m.sceneId !== viewer.getScene() || !m.enabled || m.points.length < 3) continue;
      let points = m.points.map(([a, b]) =>
        cam([
          Math.cos(b * rad) * Math.sin(a * rad),
          Math.sin(b * rad),
          Math.cos(b * rad) * Math.cos(a * rad),
        ]),
      );
      const clipped: number[][] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length],
          inside = a[2] > 0.05,
          other = b[2] > 0.05;
        if (inside) clipped.push(a);
        if (inside !== other) {
          const t = (0.05 - a[2]) / (b[2] - a[2]);
          clipped.push(a.map((v, j) => v + (b[j] - v) * t));
        }
      }
      points = clipped;
      if (points.length < 3) continue;
      occlusionPolygons.push(
        points.map((p) => [w / 2 + (f * p[0]) / p[2], h / 2 - (f * p[1]) / p[2]]),
      );
      const contour =
        points
          .map(
            (p, i) =>
              (i ? 'L' : 'M') + (w / 2 + (f * p[0]) / p[2]) + ' ' + (h / 2 - (f * p[1]) / p[2]),
          )
          .join(' ') + 'Z';
      masks[maskIndex].setAttribute('d', contour);
      outlinePath += contour;
    }
    path.setAttribute('d', maskPath);
    clip.setAttribute('width', String(w));
    clip.setAttribute('height', String(h));
    overlay.style.mask = occlusionPolygons.length ? `url(#${clipId})` : 'none';
    outline.setAttribute('d', hooks.onMove ? outlinePath : '');
    const basis = (a: number, b: number, d: number) => ({
      c: [d * Math.cos(b) * Math.sin(a), d * Math.sin(b), d * Math.cos(b) * Math.cos(a)],
      u: [Math.cos(a) * 0.02, 0, -Math.sin(a) * 0.02],
      v: [Math.sin(b) * Math.sin(a) * 0.02, -Math.cos(b) * 0.02, Math.sin(b) * Math.cos(a) * 0.02],
    });
    const matrix = (
      node: HTMLElement,
      c: number[],
      u: number[],
      v: number[],
      width: number,
      height: number,
    ) => {
      const origin = c.map((x, i) => x - (u[i] * width) / 2 - (v[i] * height) / 2),
        C = cam(origin),
        U = cam(u),
        V = cam(v),
        front = cam(c)[2];
      node.style.visibility = front > 0.05 ? 'visible' : 'hidden';
      const col = (p: number[]) => [f * p[0] + (w / 2) * p[2], -f * p[1] + (h / 2) * p[2], 0, p[2]];
      node.style.transform =
        'matrix3d(' + [...col(U), ...col(V), 0, 0, 1, 0, ...col(C)].join(',') + ')';
    };
    for (const item of nodes) {
      const v = draft?.node === item.node ? {...item.h.visual!, ...draft.geometry} : item.h.visual!;
      if (!item.node.isConnected) continue;
      const active = !!(item.h.size && v.width && v.height) &&
        tour.scenes.find((s) => s.id === viewer.getScene())?.hotspots.includes(item.h) === true &&
        item.source.style.display !== 'none';
      item.node.style.display = active ? 'grid' : 'none';
      item.node.style.zIndex = String(10000 - Math.round(v.distance * 100));
      const tiles = sphereTiles.get(item.node);
      tiles?.forEach((t) => (t.el.style.zIndex = item.node.style.zIndex));
      if (tiles) tiles.forEach((t) => (t.el.style.display = active ? 'block' : 'none'));
      if (!active) {
        item.content.querySelectorAll('video').forEach((v) => v.pause());
        continue;
      }
      if (v.placement === 'screen') {
        item.node.style.transform = `translate(${(w * v.screenX) / 100}px,${(h * v.screenY) / 100}px) rotate(${v.rotation}deg) translate(-50%,-50%)`;
      } else {
        let { c, u, v: vertical } = basis(item.h.yaw * rad, item.h.pitch * rad, v.distance);
        if (v.placement === 'billboard') {
          u = [Math.cos(yr) * 0.02, 0, -Math.sin(yr) * 0.02];
          vertical = [
            Math.sin(pr) * Math.sin(yr) * 0.02,
            -Math.cos(pr) * 0.02,
            Math.sin(pr) * Math.cos(yr) * 0.02,
          ];
        } else {
          const normal = c.map((x) => (x / v.distance) * 0.02),
            tx = v.tiltX * rad,
            ty = v.tiltY * rad;
          vertical = vertical.map((x, i) => x * Math.cos(tx) + normal[i] * Math.sin(tx));
          u = u.map((x, i) => x * Math.cos(ty) + normal[i] * Math.sin(ty));
        }
        // Keep a fixed-size target in viewport pixels when the author turns off zoom scaling.
        const unitScale = item.h.scaleWithZoom === false ? Math.max(0.001,cam(c)[2]) / (f * 0.02) : 1;
        u = u.map(x => x * unitScale);
        vertical = vertical.map(x => x * unitScale);
        const r = v.rotation * rad,
          ru = u.map((x, i) => x * Math.cos(r) + vertical[i] * Math.sin(r)),
          rv = vertical.map((x, i) => x * Math.cos(r) - u[i] * Math.sin(r));
        matrix(item.node, c, ru, rv, v.width, v.height);
        if (tiles) {
          const video = item.content.querySelector('video');
          for (const tile of tiles) {
            const dx = (((tile.u + 0.5) / 8 - 0.5) * v.width * 0.02 * unitScale) / v.distance,
              dy = (((tile.v + 0.5) / 4 - 0.5) * v.height * 0.02 * unitScale) / v.distance,
              rx = dx * Math.cos(r) - dy * Math.sin(r),
              ry = dy * Math.cos(r) + dx * Math.sin(r);
            const b = basis(item.h.yaw * rad + rx, item.h.pitch * rad - ry, v.distance);
            matrix(
              tile.el,
              b.c,
              b.u.map((x, i) => (x * Math.cos(r) + b.v[i] * Math.sin(r)) * unitScale),
              b.v.map((x, i) => (x * Math.cos(r) - b.u[i] * Math.sin(r)) * unitScale),
              v.width / 8,
              v.height / 4,
            );
            if (tile.canvas && video && video.readyState >= 2 && video.videoWidth) {
              const width = Math.min(640, video.videoWidth);
              const height = Math.max(1, Math.round(width * video.videoHeight / video.videoWidth));
              if (tile.canvas.width !== width || tile.canvas.height !== height) {
                tile.canvas.width = width;
                tile.canvas.height = height;
              }
              tile.canvas
                .getContext('2d')
                ?.drawImage(video, 0, 0, tile.canvas.width, tile.canvas.height);
            }
          }
        }
      }
    }
    if (stereo) {
      mirror.style.mask = overlay.style.mask;
      for (const child of [
        ...Array.from(overlay.children),
        ...Array.from(screenLayer.children),
      ] as HTMLElement[]) {
        let copy = mirrored.get(child);
        if (!copy) {
          copy = child.cloneNode(true) as HTMLElement;
          copy.removeAttribute('data-pano-hotspot');
          copy.removeAttribute('role');
          copy.querySelectorAll('video').forEach((v) => {
            const c = document.createElement('canvas');
            c.width = 320;
            c.height = 240;
            c.style.cssText = v.style.cssText;
            v.replaceWith(c);
          });
          mirrored.set(child, copy);
          (child.parentElement === screenLayer ? mirrorScreen : mirror).append(copy);
        }
        copy.style.cssText = child.style.cssText;
        const video = child.querySelector('video'),
          canvas = copy.querySelector('canvas');
        if (video && canvas && video.readyState >= 2)
          canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      for (const [original, copy] of mirrored)
        if (!original.isConnected) {
          copy.remove();
          mirrored.delete(original);
        }
    }
    if (second?.isLoaded()) second.lookAt(pitch, yaw, viewer.getHfov(), false);
    if (particles && ctx && !hooks.onMove) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = particles.color;
      const count =
        root.dataset.panoQuality === 'low' ? Math.min(40, particles.count) : particles.count;
      for (let i = 0; i < count; i++) {
        const x =
            (((i * 0.6180339 * w -
              yaw * 3 +
              now * 0.02 * particles.speed * Math.cos((particles.direction ?? 90) * rad)) %
              w) +
              w) %
            w,
          y =
            (((i * 0.414213 * h +
              now * 0.02 * particles.speed * Math.sin((particles.direction ?? 90) * rad)) %
              h) +
              h) %
            h;
        ctx.globalAlpha =
          particles.kind === 'snow'
            ? 0.8
            : 0.4 + 0.6 * Math.abs(Math.sin((now / 1000) * (1 + (i % 3)) + i));
        const alpha = ctx.globalAlpha;
        const halo = Math.max(6, particles.size * 3.5);
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, halo);
        gradient.addColorStop(0, '#fff8e8');
        gradient.addColorStop(0.12, particles.color);
        gradient.addColorStop(1, 'transparent');
        ctx.fillStyle = gradient;
        ctx.fillRect(x - halo, y - halo, halo * 2, halo * 2);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = particles.color;
        ctx.beginPath();
        if (particles.kind === 'stars') {
          for (let k = 0; k < 10; k++) {
            const r = k % 2 ? particles.size * 0.4 : particles.size;
            ctx.lineTo(x + Math.sin((k * Math.PI) / 5) * r, y + Math.cos((k * Math.PI) / 5) * r);
          }
        } else ctx.arc(x, y, particles.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (gaze) {
      const r = root.getBoundingClientRect(),
        x = r.left + r.width / (stereo ? 4 : 2),
        y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-pano-hotspot]');
      const target =
        hit &&
        root.contains(hit) &&
        hit.getAttribute('role') === 'button' &&
        hit.dataset.panoState !== 'disabled' &&
        !pointMasked(x, y)
          ? hit
          : undefined;
      if (target !== focused) {
        focused = target;
        gazeAt = now;
        fired = false;
      }
      reticle.style.borderColor = target ? '#33dd88' : 'white';
      reticle2.style.borderColor = reticle.style.borderColor;
      if (target && !fired && now - gazeAt >= (devices?.gazeDelay ?? 1500)) {
        fired = true;
        target.click();
      }
    }
  }
  if (tour.advanced || tour.scenes.some((s) => s.hotspots.some((h) => h.visual)))
    frame = requestAnimationFrame(tick);
  return {
    register,
    previewGeometry(id: string, geometry?: Geometry) {
      if (!hooks.onMove) return;
      const item = nodes.find(n => n.h.id === id && n.node.isConnected &&
        tour.scenes.find(s => s.id === getViewer()?.getScene())?.hotspots.includes(n.h));
      if (!item) return;
      draft = geometry ? {node:item.node, geometry} : undefined;
      const {width, height} = geometry ?? item.h.visual!;
      item.node.style.width = width + 'px';
      item.node.style.height = height + 'px';
      for (const tile of sphereTiles.get(item.node) ?? []) {
        tile.el.style.width = (width / 8 + 0.5) + 'px';
        tile.el.style.height = (height / 4 + 0.5) + 'px';
        const copy = tile.el.firstElementChild as HTMLElement;
        Object.assign(copy.style, {width: width+'px', height: height+'px',
          left: (-tile.u * width / 8)+'px', top: (-tile.v * height / 4)+'px'});
      }
    },
    refreshPicture(source: HTMLElement) {
      const item = nodes.find(n => n.source === source);
      if (!item) return;
      const img = source.querySelector('img');
      if (!img) return;
      for (const content of [item.content, ...(sphereTiles.get(item.node) ?? []).map(tile => tile.el.firstElementChild!)]) {
        const copy = img.cloneNode() as HTMLImageElement;
        copy.style.objectFit = item.h.visual?.crop?.fit ?? 'contain';
        content.replaceChildren(copy);
      }
    },
    animationSurfaces(source:HTMLElement):HTMLElement[] {
      const item=nodes.find(n=>n.source===source);
      if(!item)return [source];
      return [item.node,...(sphereTiles.get(item.node)??[]).map(t=>t.el)];
    },
    hotspotOrigin(source:HTMLElement){
      const visible=nodes.find(item=>item.source===source)?.node??source;
      const rect=visible.getBoundingClientRect(),box=root.getBoundingClientRect();
      return {x:((rect.left+rect.width/2-box.left)/box.width)*100,y:((rect.top+rect.height/2-box.top)/box.height)*100};
    },
    switchScene,
    onScene: () => {
      for (const n of nodes)
        if (n.h.visual?.placement === 'screen')
          n.node.style.display = tour.scenes
            .find((s) => s.id === getViewer()?.getScene())
            ?.hotspots.includes(n.h)
            ? 'grid'
            : 'none';
      refreshSecond();
    },
    dispose: () => {
      disposed = true;
      cancelLoad?.();
      serial++;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(portalFrame);
      effectPlayer?.cancel();
      second?.destroy();
      portalViewer?.destroy();
      portalViewer = undefined;
      transition.getAnimations({ subtree: true }).forEach((a) => a.cancel());
      cleanups.forEach((f) => f());
      overlay.remove();
      screenLayer.remove();
      mirror.remove();
      mirrorScreen.remove();
      svg.remove();
      transition.remove();
      style.remove();
      sphereTiles.forEach((ts) => ts.forEach((t) => t.el.remove()));
      controls.remove();
      right.remove();
      canvas.remove();
      message.remove();
      reticle.remove();
      reticle2.remove();
    },
  };
}
