/** Self-contained runtime shared by preview and offline HTML. */
export function mountPlaybackDrag(
  scene: HTMLElement,
  navigate: (id: string) => void,
  announce: (text: string) => void,
  teaching?: { canDrop: (id: string, targetId?: string) => boolean; dropped: (id: string) => void },
  geometry?: ReturnType<typeof import('./dropRegions').dropGeometry>,
) {
  const configs: {
    id: string;
    targetId: string;
    pathPoints?: { x: number; y: number }[];
    success?: 'stay' | 'return' | 'hide';
    successRule?: 'region' | 'endpoint';
    snap: boolean;
    once: boolean;
    action: string;
    pageId?: string;
    resource?: number;
    popup?: unknown;
    regions?: {
      targetId: string;
      snap: boolean;
      once: boolean;
      success?: 'stay' | 'return' | 'hide';
      action: string;
      pageId?: string;
      resource?: number;
      popup?: unknown;
    }[];
  }[] = JSON.parse(scene.dataset.dragRules ?? '[]');
  const abort = new AbortController();
  let suppressClickUntil = 0;
  // A fresh pointer gesture is intentional; only swallow the click synthesized by the drop.
  scene.addEventListener(
    'pointerdown',
    () => {
      suppressClickUntil = 0;
    },
    { capture: true, signal: abort.signal },
  );
  scene.addEventListener(
    'click',
    (e) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    { capture: true, signal: abort.signal },
  );
  const cleanups: (() => void)[] = [];
  let cancel: (() => void) | undefined;
  let navigationTimer: ReturnType<typeof setTimeout> | undefined;
  const find = (id: string) =>
    Array.from(scene.querySelectorAll<HTMLElement>('[data-object]')).find(
      (n) => n.dataset.object === id,
    );
  const visible = (n: HTMLElement) =>
    !n.closest('[hidden],[inert]') &&
    getComputedStyle(n).visibility !== 'hidden' &&
    getComputedStyle(n).display !== 'none' &&
    Number(getComputedStyle(n).opacity) > 0;
  for (const d of configs) {
    const node = find(d.id),
      regions = d.regions ?? [d];
    const targets = regions.map((r) => find(r.targetId));
    if (!node || !targets.some(Boolean)) continue;
    const outlines = targets.map((t) => t?.style.outline),
      completed = new Set<string>();
    let target = targets.find(Boolean)!;
    const polygon = (t: HTMLElement) => {
      const box = t.getBoundingClientRect(),
        scale = scene.getBoundingClientRect().width / Number(scene.dataset.width);
      const matrix = new DOMMatrix(
        getComputedStyle(t).transform === 'none' ? undefined : getComputedStyle(t).transform,
      );
      return [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) => ({
        x:
          box.x +
          box.width / 2 +
          scale * ((matrix.a * x * t.offsetWidth) / 2 + (matrix.c * y * t.offsetHeight) / 2),
        y:
          box.y +
          box.height / 2 +
          scale * ((matrix.b * x * t.offsetWidth) / 2 + (matrix.d * y * t.offsetHeight) / 2),
      }));
    };
    const initialVisibility = node.style.visibility,
      initialInert = node.inert;
    const original = node.style.translate,
      touch = node.style.touchAction,
      cursor = node.style.cursor;
    let done = false,
      active = false,
      startX = 0,
      startY = 0,
      dx = 0,
      dy = 0,
      oldX = 0,
      oldY = 0,
      pointer = 0;
    let originX = 0,
      originY = 0;
    let originalZ = node.style.zIndex;
    const restoreLayer = () => {
      node.style.zIndex = originalZ;
      delete node.dataset.dragLayer;
    };
    node.style.touchAction = 'none';
    node.style.cursor = 'grab';
    node.dataset.playbackDrag = 'true';
    const draw = () => {
      node.dataset.dragTranslate = `${dx}px ${dy}px`;
      node.style.translate = node.dataset.dragTranslate;
    };
    const finish = () => {
      active = false;
      restoreLayer();
      targets.forEach((t, i) => {
        if (t) t.style.outline = outlines[i] ?? '';
      });
      node.style.cursor = done ? 'default' : 'grab';
      if (node.hasPointerCapture(pointer)) node.releasePointerCapture(pointer);
      cancel = undefined;
    };
    const rollback = () => {
      suppressClickUntil = performance.now() + 500;
      dx = oldX;
      dy = oldY;
      draw();
      finish();
      announce('已回到拖动前位置');
    };
    node.addEventListener(
      'pointerdown',
      (e) => {
        if (
          e.button !== 0 ||
          !e.isPrimary ||
          done ||
          !visible(node) ||
          !targets.some((t) => t && visible(t))
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        cancel?.();
        // Raise only the live DOM object; never change the saved layer order.
        originalZ = node.style.zIndex;
        const top = Array.from(scene.querySelectorAll<HTMLElement>('[data-object]')).reduce(
          (max, object) => Math.max(max, Number.parseInt(getComputedStyle(object).zIndex) || 0),
          0,
        );
        node.style.zIndex = String(top + 1);
        node.dataset.dragLayer = node.style.zIndex;
        const sceneRect = scene.getBoundingClientRect(),
          scale = sceneRect.width / Number(scene.dataset.width),
          box = node.getBoundingClientRect();
        originX = (box.x + box.width / 2 - sceneRect.x) / scale - dx;
        originY = (box.y + box.height / 2 - sceneRect.y) / scale - dy;
        oldX = dx;
        oldY = dy;
        startX = e.clientX;
        startY = e.clientY;
        pointer = e.pointerId;
        active = true;
        cancel = rollback;
        node.setPointerCapture(pointer);
        node.style.cursor = 'grabbing';
        // Do not reveal configured answers during a teaching drag exercise.
        // Target appearance remains as authored; evaluate only after release.
      },
      { signal: abort.signal },
    );
    node.addEventListener(
      'pointermove',
      (e) => {
        if (!active || e.pointerId !== pointer) return;
        e.preventDefault();
        e.stopPropagation();
        const scale = scene.getBoundingClientRect().width / Number(scene.dataset.width);
        if (scale <= 0) return;
        dx = oldX + (e.clientX - startX) / scale;
        dy = oldY + (e.clientY - startY) / scale;
        if (d.pathPoints?.length) {
          let nearest = { x: originX + dx, y: originY + dy },
            best = Infinity;
          const x = originX + dx,
            y = originY + dy;
          for (let i = 1; i < d.pathPoints.length; i++) {
            const a = d.pathPoints[i - 1],
              b = d.pathPoints[i],
              vx = b.x - a.x,
              vy = b.y - a.y,
              t = Math.max(
                0,
                Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / (vx * vx + vy * vy || 1)),
              ),
              p = { x: a.x + t * vx, y: a.y + t * vy },
              dist = Math.hypot(x - p.x, y - p.y);
            if (dist < best) {
              best = dist;
              nearest = p;
            }
          }
          dx = nearest.x - originX;
          dy = nearest.y - originY;
        }
        draw();
      },
      { signal: abort.signal },
    );
    node.addEventListener(
      'pointerup',
      (e) => {
        if (!active || e.pointerId !== pointer) return;
        e.preventDefault();
        e.stopPropagation();
        if (Math.hypot(e.clientX - startX, e.clientY - startY) < 4) {
          dx = oldX;
          dy = oldY;
          draw();
          finish();
          return;
        }
        suppressClickUntil = performance.now() + 500;
        const n = node.getBoundingClientRect(),
          x = n.x + n.width / 2,
          y = n.y + n.height / 2;
        const liveTargets = targets.filter((t): t is HTMLElement => !!t && visible(t));
        if (
          geometry &&
          liveTargets.some((a, i) =>
            liveTargets.slice(i + 1).some((b) => geometry.overlap(polygon(a), polygon(b))),
          )
        ) {
          rollback();
          announce('投放区域发生重叠，请调整后重试');
          return;
        }
        const hits = regions.filter((r, i) => {
          const t = targets[i];
          if (!t || !visible(t) || completed.has(r.targetId)) return false;
          if (d.successRule === 'endpoint' && d.pathPoints?.length)
            return (
              Math.hypot(
                originX + dx - d.pathPoints.at(-1)!.x,
                originY + dy - d.pathPoints.at(-1)!.y,
              ) <= 24
            );
          if (geometry) return geometry.contains(polygon(t), { x, y });
          const b = t.getBoundingClientRect();
          return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
        });
        if (hits.length !== 1) {
          rollback();
          return;
        }
        const region = hits[0];
        target = find(region.targetId)!;
        const t = target.getBoundingClientRect();
        if (
          Math.hypot(e.clientX - startX, e.clientY - startY) < 4 ||
          !visible(target) ||
          teaching?.canDrop(d.id, region.targetId) === false ||
          (d.successRule === 'endpoint' && d.pathPoints?.length
            ? Math.hypot(
                originX + dx - d.pathPoints.at(-1)!.x,
                originY + dy - d.pathPoints.at(-1)!.y,
              ) > 24
            : false)
        ) {
          rollback();
          return;
        }
        if (region.snap && !d.pathPoints?.length) {
          const scale = scene.getBoundingClientRect().width / Number(scene.dataset.width);
          dx += (t.x + t.width / 2 - x) / scale;
          dy += (t.y + t.height / 2 - y) / scale;
          draw();
        }
        if (region.once) completed.add(region.targetId);
        done = regions.every((r) => completed.has(r.targetId));
        finish();
        if (region.success === 'return') {
          dx = 0;
          dy = 0;
          draw();
        }
        if (region.success === 'hide') {
          node.style.visibility = 'hidden';
          node.inert = true;
        }
        teaching?.dropped(d.id);
        node.dispatchEvent(
          new CustomEvent('openclass-drop', { detail: { targetId: region.targetId } }),
        );
        if (region.action === 'media' || region.action === 'pagePopup')
          scene.dispatchEvent(
            new CustomEvent('openclass-popup', {
              bubbles: true,
              detail: {
                type: region.action,
                resource: region.resource,
                target: region.pageId,
                popup: region.popup,
              },
            }),
          );
        if (region.action === 'page' && region.pageId) {
          // Let the pointer-generated click be consumed before replacing the scene.
          navigationTimer = setTimeout(() => {
            navigationTimer = undefined;
            navigate(region.pageId!);
          }, 0);
        }
      },
      { signal: abort.signal },
    );
    node.addEventListener(
      'pointercancel',
      () => {
        if (active) rollback();
      },
      { signal: abort.signal },
    );
    node.addEventListener(
      'lostpointercapture',
      () => {
        if (active) rollback();
      },
      { signal: abort.signal },
    );
    node.addEventListener(
      'click',
      (e) => {
        if (performance.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      { capture: true, signal: abort.signal },
    );
    cleanups.push(() => {
      restoreLayer();
      node.style.translate = original;
      node.style.visibility = initialVisibility;
      node.inert = initialInert;
      node.style.touchAction = touch;
      node.style.cursor = cursor;
      targets.forEach((t, i) => {
        if (t) t.style.outline = outlines[i] ?? '';
      });
      delete node.dataset.playbackDrag;
      delete node.dataset.dragTranslate;
    });
  }
  const escape = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && cancel) {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };
  document.addEventListener('keydown', escape, { capture: true, signal: abort.signal });
  return () => {
    cancel?.();
    clearTimeout(navigationTimer);
    abort.abort();
    cleanups.forEach((fn) => fn());
  };
}
