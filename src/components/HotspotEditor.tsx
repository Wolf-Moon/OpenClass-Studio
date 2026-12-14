import { useState } from 'react';
import type { Hotspot } from './model';
export function HotspotEditor({
  src,
  fit,
  rows,
  onChange,
}: {
  src: string;
  fit: string;
  rows: Hotspot[];
  onChange: (rows: Hotspot[]) => void;
}) {
  const [size, setSize] = useState({ width: 1, height: 1 });
  const scale = (fit === 'cover' ? Math.max : Math.min)(300 / size.width, 180 / size.height),
    w = size.width * scale,
    h = size.height * scale,
    left = (300 - w) / 2,
    top = (180 - h) / 2;
  return (
    <div
      aria-label="热点位置编辑"
      style={{
        position: 'relative',
        width: 300,
        height: 180,
        overflow: 'hidden',
        background: '#ddd',
        touchAction: 'none',
      }}
    >
      <img
        alt="热点背景"
        src={src}
        onLoad={(e) =>
          setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
        }
        style={{ position: 'absolute', left, top, width: w, height: h, pointerEvents: 'none' }}
      />
      {rows.map((point, i) => (
        <button
          key={point.id}
          aria-label={'拖动热点 ' + (i + 1)}
          style={{
            position: 'absolute',
            left: left + point.x * w,
            top: top + point.y * h,
            transform: 'translate(-50%,-50%)',
            touchAction: 'none',
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            e.currentTarget.releasePointerCapture(e.pointerId);
            const box = e.currentTarget.parentElement!.getBoundingClientRect();
            onChange(
              rows.map((p) =>
                p.id === point.id
                  ? {
                      ...p,
                      x: Math.max(0, Math.min(1, (e.clientX - box.left - left) / w)),
                      y: Math.max(0, Math.min(1, (e.clientY - box.top - top) / h)),
                    }
                  : p,
              ),
            );
          }}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}
