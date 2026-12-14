import { CurveEditor } from './CurveEditor';
import { defaultCurve } from './outline';
import { useRef, useState } from 'react';
import type { CanvasElement } from './model';
import { NumberField } from './NumberField';
import { outlineNames, outlineOf, outlinePoints, type Outline, type Point } from './outline';
export function OutlineProperties({
  element,
  patch,
}: {
  element: CanvasElement;
  patch: (props: Partial<CanvasElement['props']>) => void;
}) {
  const o = outlineOf(element),
    [selected, setSelected] = useState(0),
    [draft, setDraft] = useState<Point[]>();
  const drag = useRef<{ index: number; points: Point[] } | undefined>(undefined);
  const points = draft ?? outlinePoints(o);
  const update = (value: Partial<Outline>) => patch({ outline: { ...o, ...value } });
  const index = Math.min(selected, points.length - 1);
  return (
    <section className="outline-properties" aria-label="外形设置">
      <label>
        {['image','audio','video'].includes(element.type) ? '裁剪外形' : '图形外形'}
        <select
          aria-label="外形"
          value={o.type}
          onChange={(e) => {
            const type = e.target.value as Outline['type'];
            patch({
              outline: {
                type,
                ...(['freehand', 'bezier'].includes(type)
                  ? { points: defaultCurve, closed: false }
                  : {}),
                sides: 5,
                innerRatio: 0.45,
                ...(type === 'custom'
                  ? {
                      points: ['rectangle', 'ellipse'].includes(o.type)
                        ? [
                            { x: 0, y: 0 },
                            { x: 1, y: 0 },
                            { x: 1, y: 1 },
                            { x: 0, y: 1 },
                          ]
                        : outlinePoints(o),
                    }
                  : {}),
              },
            });
            setSelected(0);
          }}
        >
          {Object.entries(outlineNames).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {['polygon', 'star'].includes(o.type) && (
        <NumberField
          label={o.type === 'star' ? '星角数量' : '多边形边数'}
          value={o.sides ?? 5}
          min={3}
          max={32}
          onChange={(sides) => update({ sides: Math.round(sides) })}
        />
      )}
      {o.type === 'star' && (
        <NumberField
          label="星形内径 (%)"
          value={(o.innerRatio ?? 0.45) * 100}
          min={5}
          max={95}
          onChange={(v) => update({ innerRatio: v / 100 })}
        />
      )}
      {['freehand', 'bezier'].includes(o.type) && (
        <CurveEditor outline={o} onChange={(outline) => patch({ outline })} />
      )}
      {o.type === 'custom' && (
        <>
          <p className="hint">拖动顶点自定义外形；选中顶点后可添加或删除。坐标按视窗百分比保存。</p>
          <svg
            className="outline-editor"
            viewBox="-10 -10 120 120"
            aria-label="外形顶点编辑"
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const svg = e.currentTarget,
                matrix = svg.getScreenCTM();
              if (!matrix) return;
              const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
              const next = d.points.map((v, i) =>
                i === d.index
                  ? {
                      x: Math.max(0, Math.min(1, p.x / 100)),
                      y: Math.max(0, Math.min(1, p.y / 100)),
                    }
                  : v,
              );
              d.points = next;
              setDraft(next);
            }}
            onPointerUp={() => {
              if (drag.current) update({ points: drag.current.points });
              drag.current = undefined;
              setDraft(undefined);
            }}
            onPointerCancel={() => {
              drag.current = undefined;
              setDraft(undefined);
            }}
          >
            <rect width="100" height="100" fill="#eef2ff" />
            <polygon
              points={points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              fill="#93c5fd"
              stroke="#2563eb"
              strokeWidth="1"
            />
            {points.map((p, i) => (
              <circle
                key={i}
                aria-label={`顶点 ${i + 1}`}
                cx={p.x * 100}
                cy={p.y * 100}
                r="3"
                fill={index === i ? '#e11d48' : '#1d4ed8'}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setSelected(i);
                  drag.current = { index: i, points };
                }}
              />
            ))}
          </svg>
          <label>
            选中顶点
            <select
              aria-label="选中顶点"
              value={index}
              onChange={(e) => setSelected(Number(e.target.value))}
            >
              {points.map((_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          {(['x', 'y'] as const).map((axis) => (
            <NumberField
              key={axis}
              label={`顶点 ${axis.toUpperCase()} (%)`}
              min={0}
              max={100}
              value={points[index][axis] * 100}
              onChange={(v) =>
                update({
                  points: points.map((p, i) => (i === index ? { ...p, [axis]: v / 100 } : p)),
                })
              }
            />
          ))}
          <button
            disabled={points.length >= 64}
            onClick={() => {
              const a = points[index],
                b = points[(index + 1) % points.length];
              const next = [...points];
              next.splice(index + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
              update({ points: next });
              setSelected(index + 1);
            }}
          >
            添加顶点
          </button>
          <button
            disabled={points.length <= 3}
            onClick={() => {
              update({ points: points.filter((_, i) => i !== index) });
              setSelected(Math.max(0, index - 1));
            }}
          >
            删除顶点
          </button>
        </>
      )}
    </section>
  );
}
