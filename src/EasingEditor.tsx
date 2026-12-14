import { useState } from 'react';
import { animationCore, easingNames, type Ease } from './animationCore';
export function EasingEditor({
  value,
  onChange,
  progress,
}: {
  value: Ease;
  onChange: (e: Ease) => void;
  progress: number;
}) {
  const [source, setSource] = useState(value.type === 'expression' ? value.expression : 't'),
    [message, setMessage] = useState('');
  const points =
    value.type === 'cubicBezier'
      ? value.points
      : ([0.25, 0.1, 0.25, 1] as [number, number, number, number]);
  const y = (v: number) => 150 - v * 80,
    x = (v: number) => 20 + v * 260;
  let d = '';
  for (let i = 0; i <= 100; i++) {
    const t = i / 100,
      v = animationCore.ease(value, t);
    d += (i ? 'L' : 'M') + x(t) + ',' + Math.max(5, Math.min(235, y(v))) + ' ';
  }
  const updatePoint = (i: number, px: number, py: number) => {
    const p = [...points] as [number, number, number, number];
    p[i * 2] = Math.max(0, Math.min(1, px));
    p[i * 2 + 1] = Math.max(-10, Math.min(10, py));
    onChange({ type: 'cubicBezier', points: p });
  };
  return (
    <section>
      <h4>当前关键帧到下一帧的缓动</h4>
      <label>
        缓动模式
        <select
          aria-label="缓动模式"
          value={value.type === 'linear' || value.type === 'preset' ? 'preset' : value.type}
          onChange={(e) => {
            setMessage('切换会替换当前区间配置，可用动画撤销恢复。');
            if (e.target.value === 'expression') {
              try {
                animationCore.checkExpression(source);
              } catch (error) {
                setMessage(String(error) + '；保留上一份有效配置');
                return;
              }
            }
            onChange(
              e.target.value === 'expression'
                ? { type: 'expression', expression: source }
                : e.target.value === 'cubicBezier'
                  ? { type: 'cubicBezier', points: [0.25, 0.1, 0.25, 1] }
                  : { type: 'linear' },
            );
          }}
        >
          <option value="preset">预设</option>
          <option value="cubicBezier">曲线</option>
          <option value="expression">函数</option>
        </select>
      </label>
      {(value.type === 'linear' || value.type === 'preset') && (
        <select
          aria-label="区间缓动预设"
          value={value.type === 'preset' ? value.name : 'linear'}
          onChange={(e) => onChange({ type: 'preset', name: e.target.value })}
        >
          {easingNames.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      )}
      {value.type === 'cubicBezier' && (
        <div>
          {points.map((p, i) => (
            <label key={i}>
              {['X1', 'Y1', 'X2', 'Y2'][i]}
              <input
                aria-label={['X1', 'Y1', 'X2', 'Y2'][i]}
                type="number"
                step=".01"
                min={i % 2 ? -10 : 0}
                max={i % 2 ? 10 : 1}
                value={p}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isFinite(n)) return;
                  const a = [...points] as [number, number, number, number];
                  a[i] = Math.max(i % 2 ? -10 : 0, Math.min(i % 2 ? 10 : 1, n));
                  onChange({ type: 'cubicBezier', points: a });
                }}
              />
            </label>
          ))}
        </div>
      )}
      {value.type === 'expression' && (
        <>
          <label>
            数学表达式
            <input
              type="text"
              inputMode="text"
              spellCheck={false}
              placeholder="例如 t^2 或 sin(pi*t/2)"
              aria-describedby="animation-expression-help"
              aria-label="数学表达式"
              maxLength={512}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <div id="animation-expression-help" className="hint">
            <p>
              变量只有 t（当前关键帧区间的时间进度，0～1）。X、Y
              是属性轨道，不是函数变量；关键帧值只填写数字。
            </p>
            <p>
              直接输入 t^2，不要写 y=、f(t)=；乘法需写 *（例如 2*t），不是
              2t。函数输出控制两帧之间的插值，允许超调与反向。
            </p>
            <p>
              运算符：+ - * / ^
              和括号；常量：pi、e。函数：sin、cos、tan、abs、sqrt、pow、min、max、floor、ceil、exp、log。三角函数使用弧度。
            </p>
            <p>点击“验证并应用表达式”后曲线与预览才更新；无效输入不会替换已应用配置。</p>
          </div>
          <div aria-label="表达式示例">
            {['t', 't^2', '1-(1-t)^3', 'sin(pi*t/2)'].map((example) => (
              <button
                key={example}
                onClick={() => {
                  setSource(example);
                  setMessage('示例已填入，请验证并应用');
                }}
              >
                填入 {example}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              try {
                const result = animationCore.checkExpression(source);
                onChange({ type: 'expression', expression: source });
                setMessage(result.warning || '表达式有效');
              } catch (e) {
                setMessage(String(e) + '；保留上一份有效配置');
              }
            }}
          >
            验证并应用表达式
          </button>
        </>
      )}
      <svg className="easing-graph" viewBox="0 0 300 240" aria-label="缓动曲线">
        <path d="M20 70H280M20 150H280M20 10V230M280 10V230" stroke="#bac5d8" fill="none" />
        <path d={d} stroke="#315fcb" fill="none" strokeWidth={2} />
        <line x1={x(progress)} x2={x(progress)} y1={10} y2={230} stroke="#f90" />
        {value.type === 'cubicBezier' &&
          [0, 1].map((i) => (
            <circle
              key={i}
              aria-label={'控制点' + (i + 1)}
              cx={x(points[i * 2])}
              cy={y(points[i * 2 + 1])}
              r={7}
              fill="#ff8800"
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                updatePoint(
                  i,
                  (((e.clientX - box.left) / box.width) * 300 - 20) / 260,
                  (150 - ((e.clientY - box.top) / box.height) * 240) / 80,
                );
              }}
              onPointerUp={(e) => e.currentTarget.releasePointerCapture(e.pointerId)}
            />
          ))}
      </svg>
      <output>
        t={progress.toFixed(3)}，f(t)={animationCore.ease(value, progress).toFixed(3)}
      </output>
      <p role="status">{message}</p>
    </section>
  );
}
