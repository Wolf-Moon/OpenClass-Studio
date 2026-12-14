import { useEffect, useState, type Dispatch } from 'react';
import type { Action } from './store';
export function CanvasSizeControls({
  canvas,
  dispatch,
}: {
  canvas: { width: number; height: number };
  dispatch: Dispatch<Action>;
}) {
  const [width, setWidth] = useState(String(canvas.width)),
    [height, setHeight] = useState(String(canvas.height)),
    [error, setError] = useState('');
  useEffect(() => {
    setWidth(String(canvas.width));
    setHeight(String(canvas.height));
    setError('');
  }, [canvas.width, canvas.height]);
  return (
    <fieldset>
      <legend>自定义画布尺寸</legend>
      <label>
        宽度（px）
        <input
          aria-label="画布宽度"
          type="number"
          min="1"
          max="10000"
          value={width}
          onChange={(e) => setWidth(e.target.value)}
        />
      </label>
      <label>
        高度（px）
        <input
          aria-label="画布高度"
          type="number"
          min="1"
          max="10000"
          value={height}
          onChange={(e) => setHeight(e.target.value)}
        />
      </label>
      <p>
        全工程页面共用尺寸。对象保持原坐标和大小；缩小后超出画布的部分在放映时不可见，可撤销恢复。范围：1–10000
        px。
      </p>
      <button
        onClick={() => {
          const w = Number(width),
            h = Number(height);
          if (![w, h].every((v) => Number.isFinite(v) && v >= 1 && v <= 10000)) {
            setError('宽高须在1–10000 px之间');
            return;
          }
          dispatch({ type: 'project.canvas', width: w, height: h });
          setError('');
        }}
      >
        应用画布尺寸
      </button>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
