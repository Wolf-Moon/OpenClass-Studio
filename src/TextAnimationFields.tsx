import { useRef, useState } from 'react';
import {
  makeTextAnimation,
  textEffectNames as labels,
  type TextEffectKind as Kind,
} from './textAnimation';
import type { AnimationConfig } from './animationCore';
import type { CanvasElement } from './model';
import { paragraphsOf } from './paragraphs';
import {NumberField} from './NumberField';

export function TextAnimationFields({
  object,
  order,
  onAdd,
}: {
  object: CanvasElement;
  order: number;
  onAdd: (a: AnimationConfig) => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null),
    [kind, setKind] = useState<Kind>('ink'),
    [color, setColor] = useState('#d43b30'), [scale,setScale]=useState(1.35);
  const text = paragraphsOf(object)
    .map((p) => p.text)
    .join('\n');
  return (
    <details>
      <summary>文字与局部文字动画</summary>
      <label>
        拖选要播放的字词（不选则使用全文）
        <textarea
          key={object.id}
          ref={box}
          readOnly
          value={text}
          rows={3}
          aria-label="动画文字范围"
          style={{ width: '100%', boxSizing: 'border-box' }}
        />
      </label>
      <label>
        文字效果
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {Object.entries(labels).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      {['ink', 'highlight', 'underline', 'double', 'wavy'].includes(kind) && (
        <label>
          效果颜色
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      )}
      {kind==='enlarge'&&<NumberField label="新建文字动画缩放倍数" value={scale} onChange={setScale} min={0.01} max={100} step={0.05}/>}
      <button
        disabled={!text || object.locked || (object.animations?.length ?? 0) >= 100}
        onClick={() => {
          const { selectionStart: start, selectionEnd: end } = box.current!;
          const range = end > start ? { start, text: text.slice(start, end) } : undefined;
          onAdd(makeTextAnimation(object.id, order, kind, range, color, scale));
        }}
      >
        添加文字动画
      </button>
    </details>
  );
}
