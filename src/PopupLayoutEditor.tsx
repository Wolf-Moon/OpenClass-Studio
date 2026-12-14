import { NumberField } from './NumberField';
import { useRef, useState } from 'react';
import type { PopupOptions } from './popup';
export function PopupLayoutEditor({
  value,
  onChange,
}: {
  value: PopupOptions;
  onChange: (v: PopupOptions) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<PopupOptions>();
  const drag = useRef<
    { x: number; y: number; start: PopupOptions; resize: boolean; w: number; h: number } | undefined
  >(undefined);
  const p = draft ?? value;
  const begin = (event: React.PointerEvent, resize: boolean) => {
    event.preventDefault();
    event.stopPropagation();
    const box = area.current!.getBoundingClientRect();
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      start: value,
      resize,
      w: box.width,
      h: box.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = ((event.clientX - d.x) / d.w) * 100,
      dy = ((event.clientY - d.y) / d.h) * 100;
    const n = d.resize
      ? {
          ...d.start,
          width: Math.max(10, Math.min(100 - d.start.x, d.start.width + dx)),
          height: Math.max(10, Math.min(100 - d.start.y, d.start.height + dy)),
        }
      : {
          ...d.start,
          x: Math.max(0, Math.min(d.start.fitMediaSize ? 90 : 100 - d.start.width, d.start.x + dx)),
          y: Math.max(0, Math.min(d.start.fitMediaSize ? 90 : 100 - d.start.height, d.start.y + dy)),
        };
    setDraft(n);
  };
  const finish = () => {
    if (!drag.current) return;
    if (draft) onChange(draft);
    drag.current = undefined;
    setDraft(undefined);
  };
  return (
    <section>
      <p>拖动弹窗移动位置，拖动右下角调整大小。</p>
      <div
        ref={area}
        aria-label="弹窗布局画布"
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16/9',
          background: '#e2e8f0',
          border: '1px solid #64748b',
          touchAction: 'none',
        }}
      >
        <div
          role="button"
          tabIndex={0}
          aria-label="拖动弹窗位置"
          onPointerDown={(e) => begin(e, false)}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={() => {
            drag.current = undefined;
            setDraft(undefined);
          }}
          onKeyDown={(e) => {
            const d: Record<string, [number, number]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
            };
            if (d[e.key]) {
              e.preventDefault();
              onChange({
                ...value,
                x: Math.max(0, Math.min(value.fitMediaSize ? 90 : 100 - value.width, value.x + d[e.key][0])),
                y: Math.max(0, Math.min(value.fitMediaSize ? 90 : 100 - value.height, value.y + d[e.key][1])),
              });
            }
          }}
          style={{
            position: 'absolute',
            left: p.x + '%',
            top: p.y + '%',
            width: Math.min(p.width,100-p.x) + '%',
            height: Math.min(p.height,100-p.y) + '%',
            background: '#fff',
            border: '2px solid #2563eb',
            boxSizing: 'border-box',
            cursor: 'move',
            display: 'grid',
            placeItems: 'center',
            fontSize: 12,
          }}
        >
          弹窗内容
          <button
            aria-label="拖动调整弹窗大小"
            onPointerDown={(e) => begin(e, true)}
            onPointerMove={move}
            onPointerUp={finish}
            style={{
              position: 'absolute',
              right: -6,
              bottom: -6,
              width: 20,
              height: 20,
              padding: 0,
              cursor: 'nwse-resize',
              background: '#2563eb',
              border: '2px solid white',
            }}
          />
        </div>
      </div>
      {(['x','y'] as const).map(key=><NumberField key={key} commitOnBlur label={key==='x'?'距左侧 %':'距顶部 %'} value={p[key]} min={0} max={p.fitMediaSize?90:100-(key==='x'?p.width:p.height)} onChange={n=>onChange({...value,[key]:n})}/>)}
      {p.fitMediaSize && <p className="hint">位置按弹窗左上角计算；播放时按媒体尺寸自动调整大小，超出画面的部分会等比缩小。</p>}
      <output>
        位置 {p.x.toFixed(1)}%, {p.y.toFixed(1)}% · 大小 {p.width.toFixed(1)}% ×{' '}
        {p.height.toFixed(1)}%
      </output>
      <button
        onClick={() =>
          onChange({ ...value, x: (100 - value.width) / 2, y: (100 - value.height) / 2 })
        }
      >
        居中弹窗
      </button>
    </section>
  );
}
