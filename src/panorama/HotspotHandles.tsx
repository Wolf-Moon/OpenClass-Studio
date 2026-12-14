import { useEffect, useRef } from 'react';
import type { PanoHotspot } from './model';
import { hotspotVisual } from './AdvancedFields';

type Geometry = Pick<NonNullable<PanoHotspot['visual']>, 'width' | 'height' | 'rotation'>;
type Point = { x: number; y: number };
const directions = {
  nw: [-1, -1, '左上角调整热点宽高'], n: [0, -1, '上边调整热点高度'],
  ne: [1, -1, '右上角调整热点宽高'], e: [1, 0, '右边调整热点宽度'],
  se: [1, 1, '右下角调整热点宽高'], s: [0, 1, '下边调整热点高度'],
  sw: [-1, 1, '左下角调整热点宽高'], w: [-1, 0, '左边调整热点宽度'],
  rotate: [0, 0, '拖动旋转热点'],
} as const;
type Mode = keyof typeof directions;
const modes = Object.keys(directions) as Mode[];
const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (v: number) => Math.min(2000, Math.max(1, Math.round(v)));

// An editor-only overlay. Its controls stay finger-sized even when the hotspot is projected at an angle.
export function HotspotHandles({
  hotspot,
  preview,
  commit,
}: {
  hotspot: PanoHotspot;
  preview: (geometry?: Geometry) => void;
  commit: (geometry: Geometry) => void;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const latest = useRef({ hotspot, preview, commit });
  latest.current = { hotspot, preview, commit };
  useEffect(() => {
    const layer = overlay.current!,
      parent = layer.parentElement!;
    const outline = layer.querySelector('polygon')!;
    const stem = layer.querySelector('line')!;
    const handles = Array.from(layer.querySelectorAll('button'));
    let target: HTMLElement | undefined,
      points: HTMLElement[] = [],
      frame = 0,
      corners: Point[] = [];
    let drag:
      | { id: number; mode: Mode; start: Point; corners: Point[]; base: Geometry; next?: Geometry }
      | undefined;
    function local(x: number, y: number): Point {
      const rect = layer.getBoundingClientRect();
      return {
        x: ((x - rect.left) * layer.clientWidth) / rect.width,
        y: ((y - rect.top) * layer.clientHeight) / rect.height,
      };
    }
    function draw(p: Point[]) {
      const [tl, tr, br, bl] = p,
        right = midpoint(tr, br),
        bottom = midpoint(bl, br),
        top = midpoint(tl, tr);
      const dx = top.x - bottom.x,
        dy = top.y - bottom.y,
        len = Math.hypot(dx, dy) || 1;
      const rotate = { x: top.x + (24 * dx) / len, y: top.y + (24 * dy) / len };
      outline.setAttribute('points', p.map((v) => v.x + ',' + v.y).join(' '));
      stem.setAttribute('x1', String(top.x));
      stem.setAttribute('y1', String(top.y));
      stem.setAttribute('x2', String(rotate.x));
      stem.setAttribute('y2', String(rotate.y));
      const positions: Record<Mode, Point> = {
        nw: tl, n: top, ne: tr, e: right, se: br, s: bottom, sw: bl, w: midpoint(bl, tl), rotate,
      };
      const center = midpoint(top, bottom);
      modes.forEach((mode, i) => {
        const point = positions[mode], style = handles[i].style;
        style.transform = 'translate(' + point.x + 'px,' + point.y + 'px) translate(-50%,-50%)';
        const angle = Math.atan2(point.y - center.y, point.x - center.x);
        style.cursor = mode === 'rotate' ? 'grab' : cursors[(Math.round(angle * 4 / Math.PI) + 4) % 4];
      });
    }
    function track() {
      frame = requestAnimationFrame(track);
      if (!target?.isConnected) {
        points.forEach((p) => p.remove());
        target =
          parent.querySelector<HTMLElement>(
            '.panorama-surface [data-pano-hotspot="' + CSS.escape(hotspot.id) + '"]',
          ) ?? undefined;
        points = target
          ? [
              [0, 0],
              [100, 0],
              [100, 100],
              [0, 100],
            ].map(([x, y]) => {
              const dot = document.createElement('span');
              dot.style.cssText =
                'position:absolute;pointer-events:none;width:0;height:0;left:' +
                x +
                '%;top:' +
                y +
                '%';
              target!.append(dot);
              return dot;
            })
          : [];
      }
      if (!drag) {
        const show =
          target &&
          target.getClientRects().length &&
          getComputedStyle(target).visibility === 'visible';
        layer.style.visibility = show ? 'visible' : 'hidden';
        if (!show) return;
        corners = points.map((p) => {
          const box = p.getBoundingClientRect();
          return local(box.x, box.y);
        });
        draw(corners);
      }
    }
    function down(e: PointerEvent) {
      const mode = (e.target as HTMLElement).closest('button')?.dataset.mode as Mode;
      if (!mode || drag || e.button !== 0 || corners.length !== 4) return;
      e.preventDefault();
      e.stopPropagation();
      const { width, height, rotation } = hotspotVisual(latest.current.hotspot);
      drag = {
        id: e.pointerId,
        mode,
        start: local(e.clientX, e.clientY),
        corners,
        base: { width, height, rotation },
      };
      layer.setPointerCapture(e.pointerId);
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      const {
        mode,
        base,
        start,
        corners: [tl, tr, br, bl],
      } = drag;
      const p = local(e.clientX, e.clientY),
        center = midpoint(midpoint(tl, tr), midpoint(bl, br));
      const right = midpoint(tr, br),
        bottom = midpoint(bl, br);
      const ux = right.x - center.x,
        uy = right.y - center.y,
        vx = bottom.x - center.x,
        vy = bottom.y - center.y;
      const det = ux * vy - uy * vx;
      if (Math.abs(det) < 0.01) return;
      const dx = p.x - start.x,
        dy = p.y - start.y;
      const [horizontal, vertical] = directions[mode];
      const sx = 1 + horizontal * (dx * vy - dy * vx) / det;
      const sy = 1 + vertical * (ux * dy - uy * dx) / det;
      const a =
        mode === 'rotate'
          ? Math.atan2(p.y - center.y, p.x - center.x) -
            Math.atan2(start.y - center.y, start.x - center.x)
          : 0;
      const next = {
        width: horizontal ? distance(base.width * sx) : base.width,
        height: vertical ? distance(base.height * sy) : base.height,
        rotation: mode === 'rotate' ? ((Math.round(base.rotation + (a * 180) / Math.PI) + 540) % 360) - 180 : base.rotation,
      };
      drag.next = next;
      latest.current.preview(next);
      draw(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => {
          const x = (i * ux * next.width) / base.width + (j * vx * next.height) / base.height;
          const y = (i * uy * next.width) / base.width + (j * vy * next.height) / base.height;
          return {
            x: center.x + x * Math.cos(a) - y * Math.sin(a),
            y: center.y + x * Math.sin(a) + y * Math.cos(a),
          };
        }),
      );
    }
    function finish(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      if (e.type === 'pointerup' && drag.next) move(e);
      const next = drag.next;
      drag = undefined;
      if (layer.hasPointerCapture(e.pointerId)) layer.releasePointerCapture(e.pointerId);
      latest.current.preview();
      if (e.type === 'pointerup' && next) latest.current.commit(next);
    }
    layer.addEventListener('pointerdown', down);
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', finish);
    layer.addEventListener('pointercancel', finish);
    layer.addEventListener('lostpointercapture', finish);
    track();
    return () => {
      cancelAnimationFrame(frame);
      points.forEach((p) => p.remove());
      if (drag) latest.current.preview();
      layer.removeEventListener('pointerdown', down);
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', finish);
      layer.removeEventListener('pointercancel', finish);
      layer.removeEventListener('lostpointercapture', finish);
    };
  }, [hotspot.id]);
  return (
    <div
      ref={overlay}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 30,
        pointerEvents: 'none',
        touchAction: 'none',
        overflow: 'hidden',
        visibility: 'hidden',
      }}
    >
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-hidden="true">
        <polygon fill="none" stroke="#2580ff" strokeWidth="1.5" />
        <line stroke="#2580ff" />
      </svg>
      {modes.map(mode => (
        <button
          key={mode}
          type="button"
          data-mode={mode}
          aria-label={directions[mode][2]}
          title={directions[mode][2]}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            pointerEvents: 'auto',
            touchAction: 'none',
            width: 18,
            height: 18,
            minWidth: 0,
            minHeight: 0,
            padding: 0,
            lineHeight: 1,
            background: '#fff',
            color: '#1455a0',
            border: '2px solid #2580ff',
            borderRadius: mode === 'rotate' ? '50%' : 3,
          }}
        >
          {mode === 'rotate' ? '↻' : ''}
        </button>
      ))}
    </div>
  );
}
