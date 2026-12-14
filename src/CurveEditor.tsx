import { useRef, useState } from 'react';
import { defaultCurve, outlinePoints, type Outline, type Point } from './outline';
export function CurveEditor({
  outline,
  onChange,
}: {
  outline: Outline;
  onChange: (v: Outline) => void;
}) {
  const [draft, setDraft] = useState<Point[]>(),
    drag = useRef<{ index: number; points: Point[] } | null>(null);
  const points = draft ?? outline.points ?? defaultCurve;
  const locate = (e: React.PointerEvent<SVGSVGElement>) => {
    const m = e.currentTarget.getScreenCTM()!;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: Math.max(0, Math.min(1, p.x / 100)), y: Math.max(0, Math.min(1, p.y / 100)) };
  };
  return (
    <div>
      <p>
        {outline.type === 'freehand'
          ? '在下方按住鼠标绘制新曲线。'
          : '拖动节点及控制点调整曲线；每三个点构成一段三次贝塞尔曲线。'}
      </p>
      <svg
        aria-label="曲线可视化编辑器"
        viewBox="-5 -5 110 110"
        style={{ width: '100%', height: 240, touchAction: 'none', background: '#edf2ff' }}
        onPointerDown={(e) => {
          if (outline.type !== 'freehand' || e.button !== 0) return;
          const p = locate(e);
          drag.current = { index: -1, points: [p] };
          setDraft([p]);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const p = locate(e),
            d = drag.current;
          if (d.index < 0) {
            if (
              d.points.length < 256 &&
              Math.hypot(p.x - d.points.at(-1)!.x, p.y - d.points.at(-1)!.y) > 0.008
            )
              d.points = [...d.points, p];
          } else d.points = d.points.map((x, i) => (i === d.index ? p : x));
          setDraft(d.points);
        }}
        onPointerUp={() => {
          if (drag.current && drag.current.points.length >= 2)
            onChange({ ...outline, points: drag.current.points });
          drag.current = null;
          setDraft(undefined);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDraft(undefined);
        }}
      >
        <polyline
          points={outlinePoints({ ...outline, points })
            .map((p) => `${p.x * 100},${p.y * 100}`)
            .join(' ')}
          fill="none"
          stroke="#2563eb"
          strokeWidth="1.5"
        />
        {outline.type === 'bezier' && (
          <>
            <polyline
              points={points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              fill="none"
              stroke="#94a3b8"
              strokeDasharray="2 2"
            />
            {points.map((p, i) => (
              <circle
                key={i}
                aria-label={'曲线节点 ' + (i + 1)}
                cx={p.x * 100}
                cy={p.y * 100}
                r="3"
                fill={i % 3 === 0 ? '#e11d48' : '#475569'}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { index: i, points };
                }}
              />
            ))}
          </>
        )}
      </svg>
      <label>
        <input
          type="checkbox"
          checked={!!outline.closed}
          onChange={(e) => onChange({ ...outline, closed: e.target.checked })}
        />
        闭合外形并允许填充
      </label>
      {outline.type === 'bezier' && (
        <>
          <button
            disabled={points.length > 61}
            onClick={() =>
              onChange({
                ...outline,
                points: [...points, { x: 0.7, y: 0.8 }, { x: 0.4, y: 0.8 }, { x: 0.1, y: 0.9 }],
              })
            }
          >
            增加曲线段
          </button>
          <button
            disabled={points.length <= 4}
            onClick={() => onChange({ ...outline, points: points.slice(0, -3) })}
          >
            删除末段
          </button>
        </>
      )}
    </div>
  );
}
