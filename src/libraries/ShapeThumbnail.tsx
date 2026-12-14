import { useMemo } from 'react';
import type { ShapePackage } from './shapes';
import { createProject } from '../model';
import { ElementView } from '../ElementView';
import { ComponentProjectContext } from '../components/ComponentView';
export function ShapeThumbnail({ item }: { item: ShapePackage }) {
  const p = useMemo(() => ({ ...createProject(), assets: item.assets }), [item]);
  const boxes = item.elements.map((e) => {
    const a = (e.rotation * Math.PI) / 180,
      w = Math.abs(e.width * Math.cos(a)) + Math.abs(e.height * Math.sin(a)),
      h = Math.abs(e.width * Math.sin(a)) + Math.abs(e.height * Math.cos(a));
    return { x: e.x + e.width / 2 - w / 2, y: e.y + e.height / 2 - h / 2, w, h };
  });
  const x = Math.min(...boxes.map((b) => b.x)) - 4,
    y = Math.min(...boxes.map((b) => b.y)) - 4,
    w = Math.max(...boxes.map((b) => b.x + b.w)) - x + 4,
    h = Math.max(...boxes.map((b) => b.y + b.h)) - y + 4,
    scale = Math.min(64 / w, 44 / h);
  return (
    <span
      role="img"
      aria-label={item.name + '缩略图'}
      style={{
        display: 'inline-block',
        width: 72,
        height: 52,
        position: 'relative',
        overflow: 'hidden',
        pointerEvents: 'none',
        verticalAlign: 'middle',
        background: '#f6f8fc',
      }}
    >
      <span
        style={{
          display: 'block',
          position: 'absolute',
          left: (72 - w * scale) / 2,
          top: (52 - h * scale) / 2,
          width: w,
          height: h,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        <ComponentProjectContext.Provider value={p}>
          {item.elements.map((e) => (
            <ElementView key={e.id} element={{ ...e, x: e.x - x, y: e.y - y }} preview />
          ))}
        </ComponentProjectContext.Provider>
      </span>
    </span>
  );
}
