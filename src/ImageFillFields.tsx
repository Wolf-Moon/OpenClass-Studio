import { useState } from 'react';
import type { Project } from './model';
import type { ImageFill } from './imageFill';
import { readLocalImage } from './localFiles';
import { resourceLabel } from './displayNames';
export function ImageFillFields({
  project,
  value,
  onChange,
}: {
  project: Project;
  value?: ImageFill;
  onChange: (
    value: ImageFill | undefined,
    assets?: Record<string, string>,
    names?: Record<string, string>,
  ) => void;
}) {
  const [error, setError] = useState('');
  return (
    <details>
      <summary>图片填充</summary>
      <label>
        填充图片
        <select
          aria-label="填充图片"
          value={value?.assetId ?? ''}
          onChange={(e) =>
            onChange(
              e.target.value ? { assetId: e.target.value, fit: value?.fit ?? 'cover' } : undefined,
            )
          }
        >
          <option value="">无图片填充</option>
          {Object.keys(project.assets)
            .filter((id) => project.assets[id].startsWith('data:image/'))
            .map((id) => (
              <option key={id} value={id}>
                {resourceLabel(project, id)}
              </option>
            ))}
        </select>
      </label>
      <label>
        导入填充图片
        <input
          aria-label="导入填充图片"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              const { src } = await readLocalImage(f);
              const id =
                Object.keys(project.assets).find((id) => project.assets[id] === src) ??
                'fill-' + crypto.randomUUID();
              onChange(
                { assetId: id, fit: value?.fit ?? 'cover' },
                { [id]: src },
                { [id]: f.name },
              );
              setError('');
            } catch (e) {
              setError(String(e));
            }
          }}
        />
      </label>
      {value && (
        <label>
          图片填充方式
          <select
            aria-label="图片填充方式"
            value={value.fit}
            onChange={(e) => onChange({ ...value, fit: e.target.value as ImageFill['fit'] })}
          >
            <option value="cover">铺满并裁边</option>
            <option value="contain">完整显示</option>
            <option value="stretch">拉伸</option>
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
