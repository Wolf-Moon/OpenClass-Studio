import {ColorInput} from '../ColorInput';
import { useEffect, useRef, useState } from 'react';
import {
  effectDefaults,
  effectFields,
  effectNames,
  type EffectKind,
  type EffectSettings,
} from './catalog';
import { createTransitionRenderer } from './renderer';
const renderer = createTransitionRenderer();
export function EffectControls({
  value,
  onChange,
  allowKind = false,
}: {
  value: EffectSettings;
  onChange: (v: EffectSettings) => void;
  allowKind?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    controller = useRef<ReturnType<typeof renderer.play> | null>(null);
  const [time, setTime] = useState(50),
    [error, setError] = useState('');
  const patch = (p: Partial<EffectSettings>) => onChange({ ...value, ...p });
  const fields = effectFields(value.kind);
  useEffect(() => {
    const make = (color: string, text: string) => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 225;
      const x = c.getContext('2d')!;
      x.fillStyle = color;
      x.fillRect(0, 0, 400, 225);
      x.fillStyle = '#fff';
      x.font = 'bold 46px sans-serif';
      x.fillText(text, 36, 110);
      x.strokeStyle = '#ffffff88';
      for (let i = 0; i < 8; i++) x.strokeRect(i * 50, 0, 50, 225);
      return c;
    };
    let c: ReturnType<typeof renderer.play> | undefined;
    let alive = true;
    const timer = setTimeout(() => {
      c = renderer.play(
        host.current!,
        Promise.resolve(make('#174d83', '退出画面')),
        Promise.resolve(make('#b64b39', '进入画面')),
        value,
        2000,
      );
      controller.current = c;
      c.pause();
      c.seek(time * 20);
      const active = c;
      void c.finished.then(() => {
        if (alive && active.failure) setError(active.failure);
      });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
      c?.cancel();
    };
  }, [value]);
  return (
    <fieldset className="transition-effect-controls">
      <legend>{effectNames[value.kind]} · 外观</legend>
      {allowKind && (
        <label>
          转场机制
          <select
            aria-label="转场机制"
            value={value.kind}
            onChange={(e) => onChange(effectDefaults(e.target.value as EffectKind))}
          >
            {Object.entries(effectNames).map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
      <div
        ref={host}
        aria-label="转场参数预览"
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          background: '#174d83',
          overflow: 'hidden',
        }}
      />
      <label>
        预览进度
        <input
          aria-label="转场预览进度"
          type="range"
          min={0}
          max={100}
          value={time}
          onChange={(e) => {
            const t = Number(e.target.value);
            setTime(t);
            controller.current?.seek(t * 20);
          }}
        />
      </label>
      <small>
        示意画面用于调整外观；使用“预览切换”检查实际课件。复杂网页或无法读取的视频画面自动使用淡入淡出。
      </small>
      {error && <p role="status">{error}</p>}
      {(fields.center || value.kind === 'brush') && (
        <svg
          aria-label={value.kind === 'brush' ? '绘制笔刷路径' : '拖动转场中心'}
          viewBox="0 0 320 180"
          style={{
            width: '100%',
            maxHeight: 120,
            background: '#e8edf6',
            touchAction: 'none',
            cursor: 'crosshair',
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const r = e.currentTarget.getBoundingClientRect(),
              x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)),
              y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
            patch(
              value.kind === 'brush'
                ? {
                    path: [
                      [x, y],
                      [x, y],
                    ],
                  }
                : { x, y },
            );
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const r = e.currentTarget.getBoundingClientRect(),
              x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)),
              y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
            patch(
              value.kind === 'brush'
                ? { path: [...(value.path ?? []).slice(0, 63), [x, y]] }
                : { x, y },
            );
          }}
        >
          {value.kind === 'brush' ? (
            <polyline
              points={(value.path ?? []).map(([x, y]) => `${x * 3.2},${y * 1.8}`).join(' ')}
              fill="none"
              stroke="#1763bf"
              strokeWidth={8}
            />
          ) : (
            <circle cx={(value.x ?? 50) * 3.2} cy={(value.y ?? 50) * 1.8} r={8} fill="#1763bf" />
          )}
        </svg>
      )}
      {value.kind === 'brush' && (
        <button onClick={() => patch({ path: undefined })}>恢复默认笔刷路径</button>
      )}
      {(
        [
          ['intensity', '强度 / 幅度', 0, 100, 50],
          ['count', '细节数量', 2, 64, 12],
          ['softness', '边缘柔和度', 0, 100, 10],
          ['angle', '方向角度', -180, 180, 0],
          ['stagger', '分组错开比例', 0, 95, 35],
        ] as const
      )
        .filter(([k]) => fields[k])
        .map(([key, label, min, max, fallback]) => (
          <label key={key}>
            {label}
            <input
              aria-label={label}
              type="range"
              min={min}
              max={max}
              value={value[key] ?? fallback}
              onChange={(e) => patch({ [key]: Number(e.target.value) })}
            />
            <output>{value[key] ?? fallback}</output>
          </label>
        ))}
      {fields.color && (
        <label>
          特效颜色
          <ColorInput
            aria-label="特效颜色"
            type="color"
            value={value.color ?? '#ffd173'}
            onChange={(e) => patch({ color: e.target.value })}
          />
        </label>
      )}
      {(fields.angle || value.kind === 'luminance') && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            style={{ width: 'auto' }}
            type="checkbox"
            checked={value.reverse ?? false}
            onChange={(e) => patch({ reverse: e.target.checked })}
          />
          反转方向 / 亮暗顺序
        </label>
      )}
      {fields.seed && (
        <>
          <button onClick={() => patch({ seed: Math.floor(Math.random() * 65536) })}>
            重新随机分布
          </button>
          <small>随机分布随工程保存，重播不会变化。</small>
        </>
      )}
      <label>
        速度变化
        <select
          aria-label="转场速度变化"
          value={value.easing ?? 'linear'}
          onChange={(e) => patch({ easing: e.target.value as EffectSettings['easing'] })}
        >
          <option value="linear">匀速</option>
          <option value="ease-in">逐渐加速</option>
          <option value="ease-out">逐渐减速</option>
          <option value="ease-in-out">先加速后减速</option>
        </select>
      </label>
      <label>
        转场画质
        <select
          aria-label="转场画质"
          value={value.quality ?? 'auto'}
          onChange={(e) => patch({ quality: e.target.value as EffectSettings['quality'] })}
        >
          <option value="auto">自动</option>
          <option value="low">流畅优先</option>
          <option value="high">清晰优先</option>
        </select>
      </label>
      {value.kind === 'shape' && (
        <>
          <label>
            揭示轮廓
            <select
              aria-label="揭示轮廓"
              value={value.shape ?? 'circle'}
              onChange={(e) => patch({ shape: e.target.value as EffectSettings['shape'] })}
            >
              <option value="circle">圆形</option>
              <option value="diamond">菱形</option>
              <option value="star">星形</option>
              <option value="text">文字</option>
              {value.mask && <option value="image">已导入图片</option>}
            </select>
          </label>
          {value.shape === 'text' && (
            <label>
              轮廓文字
              <input
                maxLength={80}
                value={value.text ?? '下一页'}
                onChange={(e) => patch({ text: e.target.value })}
              />
            </label>
          )}
          <label>
            导入轮廓图片（白色区域揭示）
            <input
              aria-label="导入轮廓图片"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  if (f.size > 2000000) throw Error('轮廓图片请控制在2MB以内');
                  const data = await new Promise<string>((resolve, reject) => {
                    const r = new FileReader();
                    r.onload = () => resolve(String(r.result));
                    r.onerror = () => reject(Error('读取失败'));
                    r.readAsDataURL(f);
                  });
                  patch({ shape: 'image', mask: data });
                  setError('');
                } catch (e) {
                  setError(String(e));
                }
              }}
            />
          </label>
        </>
      )}
    </fieldset>
  );
}
