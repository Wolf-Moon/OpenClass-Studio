import { outlineStyle } from './outline';
import { OutlineProperties } from './OutlineProperties';
import { NumberField } from './NumberField';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { CanvasElement } from './model';
import { createPortal } from 'react-dom';
import { handles, type Handle } from './geometry';
import { effectiveCrop, imageStyle, panCrop, resizeCropWindow } from './imageCrop';
export function CropEditor({
  element,
  scale,
  onFinish,
}: {
  element: CanvasElement;
  scale: number;
  onFinish: (element?: CanvasElement) => void;
}) {
  const [shown, setShown] = useState<CanvasElement>(),
    [error, setError] = useState('');
  const latest = useRef(shown);
  latest.current = shown;
  const finish = useRef(onFinish);
  finish.current = onFinish;
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.src = element.props.src!;
    void img
      .decode()
      .then(() => {
        if (!active) return;
        const e = {
          ...element,
          props: {
            ...element.props,
            sourceWidth: img.naturalWidth,
            sourceHeight: img.naturalHeight,
            fit: 'cover' as const,
          },
        };
        if (element.props.fit === 'contain') {
          const ratio = Math.min(
            element.width / img.naturalWidth,
            element.height / img.naturalHeight,
          );
          e.width = img.naturalWidth * ratio;
          e.height = img.naturalHeight * ratio;
          e.x = element.x + (element.width - e.width) / 2;
          e.y = element.y + (element.height - e.height) / 2;
          e.props = { ...e.props, crop: undefined };
        }
        e.props.crop = effectiveCrop(e);
        setShown(e);
      })
      .catch(() => setError('图片无法解码，请取消后重新插入'));
    return () => {
      active = false;
    };
  }, [element]);
  const commit = () => {
    if (latest.current) finish.current(latest.current);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('[data-crop-controls]') && !['Escape'].includes(e.key))
        return;
      if (e.key === 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') finish.current();
      if (e.key === 'Enter') commit();
    };
    const outside = (e: globalThis.PointerEvent) => {
      if (!(e.target as HTMLElement).closest('[data-crop-editor],[data-crop-controls]')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        commit();
      }
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, []);
  const drag = useRef<
    { x: number; y: number; element: CanvasElement; handle?: Handle } | undefined
  >(undefined);
  function start(e: PointerEvent, handle?: Handle) {
    if (!shown || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, element: shown, handle };
  }
  return (
    <>
      {createPortal(
        <div data-crop-controls className="crop-controls" role="dialog" aria-label="图片裁剪">
          <strong>图片裁剪</strong>
          <span>
            拖动边缘或角点调整裁剪框，不缩放原图；拖动图片调整取景。Enter 完成，Esc 取消。
          </span>
          <button disabled={!shown} onClick={commit}>
            完成裁剪
          </button>
          <button aria-label="取消裁剪" title="取消裁剪" onClick={() => onFinish()}>×</button>
          {shown && (
            <details>
              <summary>裁剪外形与圆角</summary>
              <OutlineProperties
                element={shown}
                patch={(props) => setShown({ ...shown, props: { ...shown.props, ...props } })}
              />
              {(!shown.props.outline || shown.props.outline.type === 'rectangle') && (
                <NumberField
                  label="裁剪圆角半径"
                  value={shown.props.cornerRadius ?? 0}
                  min={0}
                  max={Math.min(shown.width, shown.height) / 2}
                  onChange={(cornerRadius) =>
                    setShown({ ...shown, props: { ...shown.props, cornerRadius } })
                  }
                />
              )}
            </details>
          )}
          {error && <span role="alert">{error}</span>}
        </div>,
        document.body,
      )}
      {shown && (
        <div
          data-crop-editor
          className="crop-editor"
          style={{
            left: shown.x,
            top: shown.y,
            width: shown.width,
            height: shown.height,
            transform: `rotate(${element.rotation}deg)`,
          }}
          onPointerDown={(e) => start(e)}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = (e.clientX - d.x) / scale,
              dy = (e.clientY - d.y) / scale;
            if (d.handle) setShown(resizeCropWindow(d.element, d.handle, dx, dy));
            else
              setShown({
                ...d.element,
                props: {
                  ...d.element.props,
                  crop: panCrop(effectiveCrop(d.element), dx, dy, d.element),
                },
              });
          }}
          onPointerUp={() => {
            drag.current = undefined;
          }}
          onPointerCancel={() => {
            if (drag.current) setShown(drag.current.element);
            drag.current = undefined;
          }}
        >
          <img
            className="crop-ghost"
            src={element.props.src}
            style={imageStyle(shown)}
            draggable={false}
          />
          <div className="image-window" style={outlineStyle(shown)}>
            <img src={element.props.src} style={imageStyle(shown)} draggable={false} />
          </div>
          {handles.map((handle) => (
            <button
              key={handle}
              aria-label={`裁剪边界 ${handle}`}
              className={`crop-handle crop-${handle}`}
              style={{ width: 12 / scale, height: 12 / scale }}
              onPointerDown={(e) => start(e, handle)}
            />
          ))}
        </div>
      )}
    </>
  );
}
