import { useState, useRef, useEffect } from 'react';
import type { AnimationConfig } from './animationCore';
import { animationCore } from './animationCore';
import type { Project } from './model';
import { ElementView } from './ElementView';
import { ComponentProjectContext } from './components/ComponentView';
export function PathAnimationEditor({
  animation,
  project,
  slideId,
  onApply,
}: {
  animation: AnimationConfig;
  project: Project;
  slideId: string;
  onApply: (a: AnimationConfig) => void;
}) {
  const slide = project.slides.find((s) => s.id === slideId)!;
  const object = slide.elements.find((e) => e.id === animation.targetId);
  const base = { x: object?.x ?? 0, y: object?.y ?? 0 };
  const pos = (t: number) => {
    const v = animationCore.sample(animation, t);
    if (!animation.tracks.some((r) => r.property === 'x' || r.property === 'y'))
      return { x: base.x + (t * project.canvas.width) / 4, y: base.y };
    return {
      x:
        (v.x ?? (animation.mode === 'absolute' ? base.x : 0)) +
        (animation.mode === 'relative' ? base.x : 0),
      y:
        (v.y ?? (animation.mode === 'absolute' ? base.y : 0)) +
        (animation.mode === 'relative' ? base.y : 0),
    };
  };
  const [start, setStart] = useState(() => pos(0)),
    [end, setEnd] = useState(() => pos(1)),
    [control, setControl] = useState(() => {
      const a = pos(0),
        b = pos(1),
        m = pos(0.5);
      return { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
    });
  const [curve, setCurve] = useState(
    animation.tracks.some((t) => ['x', 'y'].includes(t.property) && t.keys.length > 2),
  );
  const [duration, setDuration] = useState(animation.duration),
    [ease, setEase] = useState('linear');
  const drag = useRef<string | undefined>(undefined);
  useEffect(() => {
    const a = pos(0),
      b = pos(1),
      m = pos(0.5);
    setStart(a);
    setEnd(b);
    setControl({ x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 });
    setDuration(animation.duration);
  }, [animation]);
  if (!object) return null;
  const { width: w, height: h } = project.canvas,
    pad = Math.max(w, h) * 0.15;
  const actual = Array.from({ length: 81 }, (_, i) => pos(i / 80))
    .map((p) => `${p.x},${p.y}`)
    .join(' ');
  const apply = () => {
    // Bake the shared timing function into both axes so speed stays synchronized.
    const count = curve || ease !== 'linear' ? 65 : 2;
    const points = Array.from({ length: count }, (_, i) => {
      const time = i / (count - 1),
        t = animationCore.ease({ type: 'preset', name: ease }, time);
      return {
        time,
        x: curve
          ? (1 - t) ** 2 * start.x + 2 * (1 - t) * t * control.x + t * t * end.x
          : start.x + (end.x - start.x) * t,
        y: curve
          ? (1 - t) ** 2 * start.y + 2 * (1 - t) * t * control.y + t * t * end.y
          : start.y + (end.y - start.y) * t,
      };
    });
    onApply({
      ...animation,
      category: 'path',
      duration,
      tracks: [
        ...animation.tracks.filter((t) => !['x', 'y'].includes(t.property)),
        ...(['x', 'y'] as const).map((property) => ({
          property,
          keys: points.map((p) => ({
            time: p.time,
            value: p[property] - (animation.mode === 'relative' ? base[property] : 0),
          })),
        })),
      ],
    });
  };
  return (
    <fieldset>
      <legend>可视化路径</legend>
      <p>
        拖动绿色起点、红色终点；曲线模式下拖动橙色控制点。灰线为原路径，蓝线为待应用路径。定位点对应对象左上角。
      </p>
      <label>
        <input type="checkbox" checked={curve} onChange={(e) => setCurve(e.target.checked)} />
        使用曲线
      </label>
      <svg
        aria-label="路径画布"
        viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`}
        style={{ width: '100%', maxHeight: 360, background: '#e8edf5', touchAction: 'none' }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const m = e.currentTarget.getScreenCTM();
          if (!m) return;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
          const v = { x: Math.round(p.x), y: Math.round(p.y) };
          if (drag.current === 'start') setStart(v);
          else if (drag.current === 'end') setEnd(v);
          else setControl(v);
        }}
        onPointerUp={() => (drag.current = undefined)}
        onPointerCancel={() => (drag.current = undefined)}
      >
        <foreignObject x={0} y={0} width={w} height={h} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              position: 'relative',
              width: w,
              height: h,
              background: slide.background,
              overflow: 'hidden',
              opacity: 0.45,
            }}
          >
            <ComponentProjectContext.Provider value={project}>
              {slide.elements.map((e) => (
                <ElementView key={e.id} element={e} preview />
              ))}
            </ComponentProjectContext.Provider>
          </div>
        </foreignObject>
        <polyline
          points={actual}
          fill="none"
          stroke="#777"
          strokeWidth={w / 500}
          strokeDasharray={`${w / 100} ${w / 100}`}
        />
        <path
          d={`M${start.x} ${start.y} ${curve ? `Q${control.x} ${control.y} ${end.x} ${end.y}` : `L${end.x} ${end.y}`}`}
          fill="none"
          stroke="#2468df"
          strokeWidth={w / 350}
        />
        {[
          ['start', start, '#179559', '起点'],
          ['end', end, '#d74848', '终点'],
          ...(curve ? [['control', control, '#de8b12', '控制点']] : []),
        ].map(([id, p, color, label]) => {
          const point = p as { x: number; y: number };
          return (
            <g key={String(id)}>
              <circle
                aria-label={'路径' + label}
                cx={point.x}
                cy={point.y}
                r={w / 65}
                fill={String(color)}
                stroke="white"
                strokeWidth={w / 600}
                style={{ cursor: 'grab' }}
                onPointerDown={(e) => {
                  drag.current = String(id);
                  e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
                }}
              />
              <text x={point.x + w / 40} y={point.y} fontSize={w / 45}>
                {String(label)}
              </text>
            </g>
          );
        })}
      </svg>
      <label>
        播放速度（慢 ← → 快）
        <input
          aria-label="路径播放速度"
          type="range"
          min={100}
          max={10000}
          step={100}
          value={10100 - Math.min(10000, duration)}
          onChange={(e) => setDuration(10100 - Number(e.target.value))}
        />
      </label>
      <output>{(duration / 1000).toFixed(1)} 秒</output>
      <label>
        速度变化
        <select aria-label="路径速度变化" value={ease} onChange={(e) => setEase(e.target.value)}>
          <option value="linear">匀速时间推进</option>
          <option value="ease-in">逐渐加速</option>
          <option value="ease-out">逐渐减速</option>
          <option value="ease-in-out">先加速后减速</option>
        </select>
      </label>
      <button onClick={apply}>应用路径到预览</button>
      <small>
        替换当前动画的位置轨道，保留其他轨道；可用动画撤销恢复。曲线的匀速时间推进不等于沿弧长匀速。
      </small>
    </fieldset>
  );
}
