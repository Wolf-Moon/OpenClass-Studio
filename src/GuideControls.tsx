import { useRef, type Dispatch } from 'react';
import type { Slide } from './model';
import type { Action } from './store';
import { NumberField } from './NumberField';
export function GuideControls({ slide, dispatch }: { slide: Slide; dispatch: Dispatch<Action> }) {
  const g = slide.guides ?? { x: [], y: [] };
  return (
    <details>
      <summary>标尺与参考线</summary>
      <label>
        <input
          type="checkbox"
          checked={slide.rulers ?? false}
          onChange={(e) => dispatch({ type: 'slide.patch', patch: { rulers: e.target.checked } })}
        />
        显示标尺
      </label>
      {(['x', 'y'] as const).map((axis) => (
        <section key={axis}>
          <button
            disabled={g[axis].length >= 32}
            onClick={() =>
              dispatch({
                type: 'slide.patch',
                patch: { guides: { ...g, [axis]: [...g[axis], 200] } },
              })
            }
          >
            添加{axis === 'x' ? '垂直' : '水平'}参考线
          </button>
          {g[axis].map((v, i) => (
            <div key={i}>
              <NumberField
                label={`${axis.toUpperCase()}参考线 ${i + 1}`}
                value={v}
                min={0}
                max={10000}
                onChange={(v) =>
                  dispatch({
                    type: 'slide.patch',
                    patch: { guides: { ...g, [axis]: g[axis].map((a, j) => (i === j ? v : a)) } },
                  })
                }
              />
              <button
                aria-label={`删除${axis}参考线 ${i + 1}`}
                onClick={() =>
                  dispatch({
                    type: 'slide.patch',
                    patch: { guides: { ...g, [axis]: g[axis].filter((_, j) => j !== i) } },
                  })
                }
              >
                删除
              </button>
            </div>
          ))}
        </section>
      ))}
      <p className="hint">
        拖动参考线调整位置；开启对象吸附后可吸附到手动参考线。标尺与参考线不导出。
      </p>
    </details>
  );
}
export function Rulers({ width, height, scale }: { width: number; height: number; scale: number }) {
  return (
    <>
      <svg
        className="ruler horizontal-ruler"
        width={width * scale}
        height="22"
        aria-label="水平标尺"
      >
        {Array.from({ length: Math.floor(width / 100) + 1 }, (_, i) => (
          <g key={i}>
            <line x1={i * 100 * scale} x2={i * 100 * scale} y1="16" y2="22" />
            <text x={i * 100 * scale + 2} y="12">
              {i * 100}
            </text>
          </g>
        ))}
      </svg>
      <svg
        className="ruler vertical-ruler"
        width="28"
        height={height * scale}
        aria-label="垂直标尺"
      >
        {Array.from({ length: Math.floor(height / 100) + 1 }, (_, i) => (
          <g key={i}>
            <line x1="22" x2="28" y1={i * 100 * scale} y2={i * 100 * scale} />
            <text x="1" y={i * 100 * scale + 10}>
              {i * 100}
            </text>
          </g>
        ))}
      </svg>
    </>
  );
}
export function ManualGuides({
  slide,
  scale,
  dispatch,
}: {
  slide: Slide;
  scale: number;
  dispatch: Dispatch<Action>;
}) {
  const drag = useRef<{ axis: 'x' | 'y'; index: number; start: number; value: number } | undefined>(
    undefined,
  );
  const g = slide.guides ?? { x: [], y: [] };
  return (
    <>
      {(['x', 'y'] as const).flatMap((axis) =>
        g[axis].map((v, i) => (
          <div
            key={`${axis}${i}`}
            className={`manual-guide ${axis}`}
            aria-label={`${axis}参考线 ${i + 1}`}
            style={
              axis === 'x'
                ? { left: v, width: 6 / scale, borderLeftWidth: 1 / scale }
                : { top: v, height: 6 / scale, borderTopWidth: 1 / scale }
            }
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {
                axis,
                index: i,
                start: axis === 'x' ? e.clientX : e.clientY,
                value: v,
              };
              dispatch({ type: 'history.begin', key: 'guide' });
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              const value = Math.max(
                0,
                Math.min(
                  10000,
                  d.value + ((d.axis === 'x' ? e.clientX : e.clientY) - d.start) / scale,
                ),
              );
              dispatch({
                type: 'slide.patch',
                patch: {
                  guides: { ...g, [d.axis]: g[d.axis].map((v, j) => (j === d.index ? value : v)) },
                },
              });
            }}
            onPointerUp={() => {
              drag.current = undefined;
              dispatch({ type: 'history.commit' });
            }}
            onPointerCancel={() => {
              drag.current = undefined;
              dispatch({ type: 'history.cancel' });
            }}
          />
        )),
      )}
    </>
  );
}
