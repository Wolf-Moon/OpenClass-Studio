import type { CanvasElement } from './model';
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const handles: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const rotate = (x: number, y: number, angle: number) => {
  const r = (angle * Math.PI) / 180;
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
};
export function elementBounds(e: CanvasElement): Bounds {
  const r = (e.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r));
  const width = e.width * c + e.height * s,
    height = e.width * s + e.height * c;
  return { x: e.x + (e.width - width) / 2, y: e.y + (e.height - height) / 2, width, height };
}
export function unionBounds(items: Bounds[]): Bounds {
  if (!items.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...items.map((e) => e.x)),
    y = Math.min(...items.map((e) => e.y));
  return {
    x,
    y,
    width: Math.max(...items.map((e) => e.x + e.width)) - x,
    height: Math.max(...items.map((e) => e.y + e.height)) - y,
  };
}
export function selectionBounds(items: CanvasElement[]) {
  return unionBounds(items.map(elementBounds));
}

export const MIN_OBJECT_SIZE = 0.001;
export const MAX_OBJECT_SIZE = 100000;
const validSize = (value: number) => Math.min(MAX_OBJECT_SIZE, Math.max(MIN_OBJECT_SIZE, value));

// Scale the entire selection uniformly. Imported details may be subpixel-sized.
function scaleFactor(items: CanvasElement[], requested: number) {
  let lower = 0, upper = Infinity;
  for (const e of items) {
    lower = Math.max(lower, MIN_OBJECT_SIZE / Math.min(e.width, e.height));
    upper = Math.min(upper, MAX_OBJECT_SIZE / Math.max(e.width, e.height));
  }
  return Math.min(upper, Math.max(lower, requested));
}

// Solve in local axes, then move the center to keep the opposite anchor fixed.
export function resizeElement(
  e: CanvasElement,
  dx: number,
  dy: number,
  constrain: boolean,
  handle: Handle = 'se',
) {
  const delta = rotate(dx, dy, -e.rotation);
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  let width = validSize(e.width + delta.x * sx);
  let height = validSize(e.height + delta.y * sy);
  if (constrain) {
    const fx = sx * delta.x / e.width, fy = sy * delta.y / e.height;
    const factor = scaleFactor([e], 1 + (Math.abs(fx) >= Math.abs(fy) ? fx : fy));
    width = validSize(e.width * factor);
    height = validSize(e.height * factor);
  }
  const dw = width - e.width,
    dh = height - e.height,
    center = rotate((sx * dw) / 2, (sy * dh) / 2, e.rotation);
  return { width, height, x: e.x + center.x - dw / 2, y: e.y + center.y - dh / 2 };
}
export function resizeSelection(
  items: CanvasElement[],
  box: Bounds,
  dx: number,
  dy: number,
  handle: Handle,
) {
  // Uniform scaling preserves rotated children without introducing shear.
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  const fx = sx ? 1 + (sx * dx) / box.width : 1,
    fy = sy ? 1 + (sy * dy) / box.height : 1;
  const factor = scaleFactor(items, Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy);
  const anchorX = sx === 1 ? box.x : sx === -1 ? box.x + box.width : box.x + box.width / 2;
  const anchorY = sy === 1 ? box.y : sy === -1 ? box.y + box.height : box.y + box.height / 2;
  return items.map((e) => ({
    id: e.id,
    width: validSize(e.width * factor),
    height: validSize(e.height * factor),
    x: e.x + (e.x - anchorX) * (factor - 1),
    y: e.y + (e.y - anchorY) * (factor - 1),
  }));
}
export function rotateSelection(items: CanvasElement[], box: Bounds, delta: number) {
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  return items.map((e) => {
    const p = rotate(e.x + e.width / 2 - cx, e.y + e.height / 2 - cy, delta);
    return {
      id: e.id,
      x: cx + p.x - e.width / 2,
      y: cy + p.y - e.height / 2,
      rotation: (((e.rotation + delta) % 360) + 360) % 360,
    };
  });
}
export function intersects(a: Bounds, b: Bounds) {
  return (
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y
  );
}

// Separate the rotated object frames along each of their local axes.
// Edge contact alone leaves the selected frame unobstructed.
export function framesOverlap(a: CanvasElement, b: CanvasElement) {
  const axes = (e: CanvasElement) => {
    const angle = e.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    return [[cos,sin],[-sin,cos]];
  };
  const [ax,ay] = axes(a), [bx,by] = axes(b);
  const dx = b.x + b.width/2 - a.x - a.width/2, dy = b.y + b.height/2 - a.y - a.height/2;
  for (const [x,y] of [ax,ay,bx,by]) {
    const projection = (v: number[]) => Math.abs(v[0]*x + v[1]*y);
    const extent = (a.width*projection(ax) + a.height*projection(ay) + b.width*projection(bx) + b.height*projection(by))/2;
    if (Math.abs(dx*x + dy*y) >= extent - 1e-7) return false;
  }
  return true;
}
