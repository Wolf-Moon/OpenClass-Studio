import { PopupLayoutEditor } from './PopupLayoutEditor';
import { defaultPopup, validatePopup, type PopupOptions } from './popup';
import { NumberField } from './NumberField';
import { useRef, useState } from 'react';
export function PopupFields({
  value,
  onChange,
  mediaVolumeEnabled = false,
}: {
  value?: PopupOptions;
  mediaVolumeEnabled?: boolean;
  onChange: (v: PopupOptions | undefined) => void;
}) {
  const large = useRef<HTMLDialogElement>(null);
  const p = value ?? defaultPopup;
  const [error, setError] = useState('');
  const patch = (v: Partial<PopupOptions>) => {
    try {
      const n = { ...p, ...v };
      if (n.borderless) n.closeOutside = true;
      validatePopup(n);
      onChange(n);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <details>
      <summary>弹窗尺寸、位置与动画</summary>
      <label>
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked ? { ...defaultPopup } : undefined)}
        />
        自定义弹窗
      </label>
      {value && (
        <>
          {mediaVolumeEnabled && <NumberField commitOnBlur label="弹窗音量（%，0 为静音）" value={Math.round((p.mediaVolume ?? 1)*100)} min={0} max={500} onChange={v=>patch({mediaVolume:v/100})}/> }
          {mediaVolumeEnabled && <>
            <small>100% 为原音量；放大可能产生失真。</small>
            <label><input type="checkbox" checked={!!p.mediaSegment} onChange={e=>patch({mediaSegment:e.target.checked?{start:0}:undefined})}/>指定弹窗播放片段</label>
            {p.mediaSegment && <><NumberField commitOnBlur label="片段开始（秒）" value={p.mediaSegment.start} min={0} max={86400} step={0.1} onChange={start=>patch({mediaSegment:{...p.mediaSegment!,start}})}/><NumberField commitOnBlur label="片段结束（秒，0为结尾）" value={p.mediaSegment.end??0} min={0} max={86400} step={0.1} onChange={end=>patch({mediaSegment:{...p.mediaSegment!,end:end||undefined}})}/><label><input type="checkbox" checked={p.mediaSegment.loop??false} onChange={e=>patch({mediaSegment:{...p.mediaSegment!,loop:e.target.checked}})}/>循环播放片段</label></>}
          </>}
          <button type="button" onClick={()=>large.current?.showModal()}>放大布局编辑区</button>
          <dialog ref={large} style={{width:'min(780px,90vw)',maxHeight:'88vh',overflow:'auto'}} onCancel={e=>e.stopPropagation()}>
            <h3>弹窗布局</h3><PopupLayoutEditor value={p} onChange={patch}/><button onClick={()=>large.current?.close()}>完成</button>
          </dialog>
          <label><input type="checkbox" checked={!!p.fitMediaSize} onChange={e=>patch({fitMediaSize:e.target.checked})}/>弹窗适应图片或视频尺寸</label>
          <PopupLayoutEditor value={p} onChange={(v) => patch(v)} />
          <label>图片与视频显示方式<select value={p.mediaFit ?? 'contain'} onChange={e=>patch({mediaFit:e.target.value as PopupOptions['mediaFit']})}><option value="contain">完整显示（保持比例）</option><option value="fill">拉伸铺满（不保持比例）</option><option value="cover">裁剪铺满（保持比例）</option></select></label>
          {(['fitContent', 'borderless', 'closeOutside'] as const).map((key, i) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={key === 'closeOutside' && p.borderless ? true : (p[key] ?? false)}
                disabled={key === 'closeOutside' && !!p.borderless}
                onChange={(e) => patch({ [key]: e.target.checked })}
              />
              {['内容适应弹窗', '无边框弹窗', '点击弹窗外关闭'][i]}
            </label>
          ))}
          {p.borderless && (
            <p className="hint">无边框模式仅隐藏窗口控件栏，保留背景；必须点击窗口外部关闭。</p>
          )}
          <label>
            <input
              type="checkbox"
              checked={p.closeAfterMs !== undefined}
              onChange={(e) => patch({ closeAfterMs: e.target.checked ? 5000 : undefined })}
            />
            弹出后定时关闭
          </label>
          {p.closeAfterMs !== undefined && (
            <NumberField
              commitOnBlur
              label="弹出后关闭延时 ms"
              value={p.closeAfterMs}
              min={0}
              max={600000}
              onChange={(closeAfterMs) => patch({ closeAfterMs })}
            />
          )}
          <label>
            <input
              type="checkbox"
              checked={p.closeAfterMediaMs !== undefined}
              onChange={(e) => patch({ closeAfterMediaMs: e.target.checked ? 1000 : undefined })}
            />
            媒体播放结束后自动关闭
          </label>
          {p.closeAfterMediaMs !== undefined && (
            <NumberField
              commitOnBlur
              label="播放结束后关闭延时 ms"
              value={p.closeAfterMediaMs}
              min={0}
              max={600000}
              onChange={(closeAfterMediaMs) => patch({ closeAfterMediaMs })}
            />
          )}
          {(['enter', 'exit', 'resize'] as const).map((key, i) => (
            <label key={key}>
              {['进入效果', '退出效果', '放大缩小效果'][i]}
              <select value={p[key]} onChange={(e) => patch({ [key]: e.target.value })}>
                <option value="none">无</option>
                <option value="fade">淡入淡出</option>
                <option value="zoom">缩放</option>
                <option value="slide">滑动</option>
              </select>
            </label>
          ))}
          <NumberField
            commitOnBlur
            label="弹窗动画时长 ms"
            value={p.duration}
            min={0}
            max={5000}
            onChange={(duration) => patch({ duration })}
          />
        </>
      )}
      <span role="status">{error}</span>
    </details>
  );
}
