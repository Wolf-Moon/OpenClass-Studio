import type { Transition, animationKernel } from './animationCore.js';
/** Does not replace the scene's responsive scale transform. */
export function transitionFrames(
  type: Transition['type'],
  direction: string,
  base: string,
  core: ReturnType<typeof animationKernel>,
  easing: Transition['easing'],
  custom?: Transition['custom'],
) {
  const incoming: Keyframe[] = [],
    outgoing: Keyframe[] = [];
  const vertical = direction === 'up' || direction === 'down',
    sign = direction === 'left' || direction === 'up' ? -1 : 1;
  const translate = (n: number) =>
    base + ' translate' + (vertical ? 'Y' : 'X') + '(' + n * sign + '%)';
  const tiles = (p: number, checker: boolean) => {
    const polygons: string[] = [];
    const rows = checker ? 6 : 10,
      cols = checker ? 8 : 1;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const growth = checker ? Math.max(0, Math.min(1, p * 2 - ((r + c) % 2) * 0.7)) : p;
        const x = (c * 100) / cols,
          y = (r * 100) / rows,
          w = (100 / cols) * growth,
          h = (100 / rows) * growth;
        polygons.push(
          `${x}% ${y}%,${x + w}% ${y}%,${x + w}% ${y + h}%,${x}% ${y + h}%,${x}% ${y}%,0% 0%`,
        );
      }
    return 'polygon(evenodd,0% 0%,' + polygons.join(',') + ')';
  };
  for (let i = 0; i <= 40; i++) {
    const offset = i / 40,
      p = core.ease(easing, offset),
      a: Keyframe = { offset },
      b: Keyframe = { offset };
    switch (type) {
      case 'custom': {
        for(const [tracks,frame] of [[custom?.incoming,a],[custom?.outgoing,b]] as const){
          if(!tracks)continue;
          const v=core.sample({tracks} as any,p);
          frame.transform=base+` translate(${v.x??0}%,${v.y??0}%) rotate(${v.rotation??0}deg) scale(${v.scaleX??1},${v.scaleY??1})`;
          frame.opacity=v.opacity??1;frame.filter=`blur(${Math.max(0,v.blur??0)}px)`;frame.clipPath=`inset(0 ${Math.max(0,Math.min(100,v.clip??0))}% 0 0)`;
        }
        break;
      }
      case 'morph':
        // Keep the source opaque below the incoming page to avoid a dark midpoint.
        a.opacity = Math.min(1, Math.max(0, p));
        break;
      case 'fade':
        a.opacity = p;
        b.opacity = 1 - p;
        break;
      case 'push':
        a.transform = translate((1 - p) * 100);
        b.transform = translate(-p * 100);
        break;
      case 'cover':
        a.transform = translate((1 - p) * 100);
        break;
      case 'uncover':
        b.transform = translate(-p * 100);
        break;
      case 'wipe':
        a.clipPath = vertical
          ? `inset(${direction === 'up' ? 100 * (1 - p) : 0}% 0 ${direction === 'down' ? 100 * (1 - p) : 0}% 0)`
          : `inset(0 ${direction === 'right' ? 100 * (1 - p) : 0}% 0 ${direction === 'left' ? 100 * (1 - p) : 0}%)`;
        break;
      case 'split':
        a.clipPath = vertical ? `inset(${50 * (1 - p)}% 0)` : `inset(0 ${50 * (1 - p)}%)`;
        break;
      case 'zoom':
        a.transform = base + ' scale(' + (0.15 + 0.85 * p) + ')';
        a.opacity = p;
        b.transform = base + ' scale(' + (1 + 0.25 * p) + ')';
        b.opacity = 1 - p;
        break;
      case 'slide':
        a.transform = translate((1 - p) * 100);
        b.transform = base + ' scale(' + (1 - 0.2 * p) + ')';
        b.opacity = 1 - p;
        break;
      case 'checker':
        a.clipPath = tiles(p, true);
        break;
      case 'blinds':
        a.clipPath = tiles(p, false);
        break;
      case 'flip':
        a.transform =
          base +
          ' perspective(1500px) rotate' +
          (vertical ? 'X' : 'Y') +
          '(' +
          90 * (1 - p) * sign +
          'deg)';
        a.opacity = p;
        b.transform =
          base +
          ' perspective(1500px) rotate' +
          (vertical ? 'X' : 'Y') +
          '(' +
          -90 * p * sign +
          'deg)';
        b.opacity = 1 - p;
        break;
    }
    incoming.push(a);
    outgoing.push(b);
  }
  return { incoming, outgoing };
}

/** Serialized into the offline player. Work in unscaled slide coordinates, even during resize. */
export function animateMorph(from: HTMLElement, to: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const index = (scene: HTMLElement) => {
    const map = new Map<string, HTMLElement | null>();
    for (const child of Array.from(scene.children)) {
      if (!(child instanceof HTMLElement) || !child.dataset.morph) continue;
      const key = child.dataset.morph;
      map.set(key, map.has(key) ? null : child);
    }
    return map;
  };
  const read = (node: HTMLElement) => {
    const css = getComputedStyle(node);
    if (css.display === 'none' || css.visibility !== 'visible' || !Number(css.opacity)) return;
    // Include any translation, rotation and scaling left by a completed object animation.
    const matrix = css.transform === 'none' ? [1,0,0,1,0,0] :
      /^matrix\(([^)]+)\)$/.exec(css.transform)?.[1].split(',').map(Number);
    if (!matrix) return;
    const [a,b,c,d,x,y] = matrix;
    const w = parseFloat(css.width), h = parseFloat(css.height);
    const sx = Math.hypot(a,b), sy = Math.hypot(c,d);
    if (!(w*h > 0 && a*d-b*c > 0) || Math.abs(a*c+b*d) > 0.001) return;
    return {
      node, w, h, left: parseFloat(css.left)+w/2, top: parseFloat(css.top)+h/2,
      x, y, width: w*sx, height: h*sy, angle: Math.atan2(b,a)*180/Math.PI,
    };
  };
  const targets = index(to), animations: Animation[] = [];
  for (const [key, source] of index(from)) {
    const target = targets.get(key);
    if (!source || !target || source.dataset.type !== target.dataset.type) continue;
    const start = read(source), end = read(target);
    if (!start || !end) continue;
    const dx = end.left + end.x - start.left - start.x;
    const dy = end.top + end.y - start.top - start.y;
    const dw = end.width - start.width, dh = end.height - start.height;
    const angle = ((end.angle - start.angle + 540) % 360) - 180;
    if (!dx && !dy && !dw && !dh && !angle) continue;
    // Both copies follow the same geometry while the page mix blends their contents.
    for (const box of [start,end]) {
      const keys = frames.map(frame => {
        const p = Number(frame.opacity);
        const x = start.left + start.x + dx*p - box.left;
        const y = start.top + start.y + dy*p - box.top;
        const sx = (start.width + dw*p)/box.w, sy = (start.height + dh*p)/box.h;
        return { offset: frame.offset, transform:
          `translate(${x}px,${y}px) rotate(${start.angle + angle*p}deg) scale(${sx},${sy})` };
      });
      animations.push(box.node.animate(keys, options));
    }
  }
  return animations;
}
