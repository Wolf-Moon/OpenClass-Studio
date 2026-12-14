import { defaultImageEffects, type ImageEffects } from './imageEffects';
import { chooseLocalFile, readLocalImage } from './localFiles';
import { useState, useRef, useEffect } from 'react';
import type { CanvasElement } from './model';
import { fullCrop } from './imageCrop';
export function ImageProperties({
  element,
  patch,
  onCrop,
  onReplace,
}: {
  element: CanvasElement;
  patch: (props: Partial<CanvasElement['props']>) => void;
  onCrop: () => void;
  onReplace: (props: Partial<CanvasElement['props']>, name: string) => void;
}) {
  const effects = element.props.imageEffects ?? defaultImageEffects;
  const updateEffects = (value: Partial<ImageEffects>) =>
    patch({ imageEffects: { ...effects, ...value } });
  const [error, setError] = useState('');
  const active = useRef(element.id);
  active.current = element.id;
  useEffect(
    () => () => {
      active.current = '';
    },
    [],
  );
  const replace = () => {
    const id = element.id;
    chooseLocalFile('image/png,image/jpeg,image/webp', async (file) => {
      try {
        const img = await readLocalImage(file);
        if (active.current !== id) return;
        onReplace(
          {
            src: img.src,
            assetId: undefined,
            sourceWidth: img.width,
            sourceHeight: img.height,
            fit: 'contain',
            crop: fullCrop,
          },
          file.name,
        );
        setError('');
      } catch (e) {
        setError(String(e));
      }
    });
  };
  async function change(fit: 'contain' | 'cover' | 'stretch') {
    try {
      const img = new Image();
      img.src = element.props.src!;
      await img.decode();
      patch({
        fit,
        crop: fullCrop,
        sourceWidth: img.naturalWidth,
        sourceHeight: img.naturalHeight,
      });
    } catch {
      setError('图片无法解码，请重新插入有效图片');
    }
  }
  return (
    <div className="image-properties">
      <button onClick={onCrop}>裁剪</button>
      <button onClick={replace}>替换图片（保持视窗）</button>
      <button onClick={() => void change('cover')}>填充</button>
      <button onClick={() => void change('contain')}>适应</button>
      <button aria-pressed={element.props.fit === 'stretch'} onClick={() => void change('stretch')}>拉伸（不保持比例）</button>
      <button onClick={() => void change('contain')}>重置裁剪</button>
      <details>
        <summary>图片编辑与效果</summary>
        <button onClick={() => updateEffects({ rotation: (effects.rotation + 90) % 360 })}>
          向右旋转90°
        </button>
        <button onClick={() => updateEffects({ rotation: (effects.rotation - 90) % 360 })}>
          向左旋转90°
        </button>
        <label>
          <input
            type="checkbox"
            checked={effects.flipX}
            onChange={(e) => updateEffects({ flipX: e.target.checked })}
          />
          水平镜像
        </label>
        <label>
          <input
            type="checkbox"
            checked={effects.flipY}
            onChange={(e) => updateEffects({ flipY: e.target.checked })}
          />
          垂直镜像
        </label>
        {(
          [
            ['rotation', '图片旋转', -360, 360, '°'],
            ['hue', '色调', -180, 180, '°'],
            ['saturation', '饱和度', 0, 300, '%'],
            ['brightness', '亮度', 0, 300, '%'],
            ['contrast', '对比度', 0, 300, '%'],
            ['blur', '高斯模糊', 0, 50, 'px'],
            ['feather', '边缘羽化', 0, 50, '%'],
          ] as const
        ).map(([key, label, min, max, unit]) => (
          <label key={key}>
            {label} {effects[key]}
            {unit}
            <input
              aria-label={label}
              type="range"
              min={min}
              max={max}
              value={effects[key]}
              onChange={(e) => updateEffects({ [key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <button onClick={() => patch({ imageEffects: undefined })}>重置图片效果</button>
        <p className="hint">保留原图，可撤销。旋转及镜像作用于图片内容；裁剪视窗保持不变。</p>
      </details>
      {error && <p role="alert">{error}</p>}
      <p className="hint">拖动裁剪边界改变视窗，原图不缩放；外形设置支持预设和自定义顶点。</p>
    </div>
  );
}
