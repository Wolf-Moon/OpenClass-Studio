import type { Project } from './model';
import type { PartAppearance } from './componentAppearance';
import { resourceLabel } from './displayNames';
import { NumberField } from './NumberField';
import { readLocalAsset } from './media';
import { useState } from 'react';
export function PartDecorationFields({
  project,
  part,
  patch,
  addResource,
}: {
  project: Project;
  part: PartAppearance;
  patch: (p: Partial<PartAppearance>) => void;
  addResource: (id: string, src: string, name: string) => void;
}) {
  const [error, setError] = useState('');
  return (
    <>
      <label>
        部件外形
        <select
          aria-label="部件外形"
          value={part.shape ?? 'rectangle'}
          onChange={(e) =>
            patch({
              shape: e.target.value as PartAppearance['shape'],
              ...(e.target.value === 'custom' && !part.points
                ? {
                    points: [
                      { x: 10, y: 10 },
                      { x: 90, y: 10 },
                      { x: 90, y: 90 },
                      { x: 10, y: 90 },
                    ],
                  }
                : {}),
            })
          }
        >
          {['rectangle', 'ellipse', 'pill', 'diamond', 'hexagon', 'triangle', 'custom'].map(
            (s, i) => (
              <option key={s} value={s}>
                {['矩形', '椭圆', '胶囊', '菱形', '六边形', '三角形', '自定义多边形'][i]}
              </option>
            ),
          )}
        </select>
      </label>
      {part.shape === 'custom' && (
        <div>
          <p>点击空白处添加顶点，拖动顶点调整外形；双击顶点删除（至少保留3点）。</p>
          <svg
            aria-label="部件外形画布"
            viewBox="0 0 100 100"
            style={{ width: '100%', height: 180, background: '#edf4ff', touchAction: 'none' }}
            onPointerDown={(e) => {
              if (e.target !== e.currentTarget || (part.points?.length ?? 0) >= 64) return;
              const r = e.currentTarget.getBoundingClientRect();
              patch({
                points: [
                  ...(part.points ?? []),
                  {
                    x: ((e.clientX - r.left) / r.width) * 100,
                    y: ((e.clientY - r.top) / r.height) * 100,
                  },
                ],
              });
            }}
            preserveAspectRatio="none"
          >
            <polygon
              points={part.points?.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="#aacbee"
              stroke="#315fcb"
              strokeWidth="1"
              pointerEvents="none"
            />
            {part.points?.map((p, i) => (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r="3"
                fill="#315fcb"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                  patch({
                    points: part.points!.map((q, j) =>
                      j === i
                        ? {
                            x: Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)),
                            y: Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100)),
                          }
                        : q,
                    ),
                  });
                }}
                onDoubleClick={() => {
                  if (part.points!.length > 3)
                    patch({ points: part.points!.filter((_, j) => j !== i) });
                }}
              />
            ))}
          </svg>
        </div>
      )}
      <NumberField
        label="部件旋转角度"
        value={part.rotation ?? 0}
        min={-360}
        max={360}
        onChange={(rotation) => patch({ rotation })}
      />
      <NumberField
        label="部件层级"
        value={part.zIndex ?? 0}
        min={-1000}
        max={1000}
        onChange={(zIndex) => patch({ zIndex })}
      />
      <details open>
        <summary>图片 / GIF / 视频装饰</summary>
        <label>
          装饰素材
          <select
            aria-label="装饰素材"
            value={part.media?.assetId ?? ''}
            onChange={(e) =>
              patch({
                media: e.target.value
                  ? {
                      assetId: e.target.value,
                      fit: part.media?.fit ?? 'cover',
                      opacity: part.media?.opacity ?? 1,
                    }
                  : null,
              })
            }
          >
            <option value="">无装饰素材</option>
            {Object.keys(project.assets)
              .filter((id) => /^data:(image|video)\//.test(project.assets[id]))
              .map((id) => (
                <option key={id} value={id}>
                  {resourceLabel(project, id)}
                </option>
              ))}
          </select>
        </label>
        <label>
          导入装饰素材
          <input
            aria-label="导入装饰素材"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const { src } = await readLocalAsset(f);
                const id =
                  Object.keys(project.assets).find((id) => project.assets[id] === src) ??
                  'decoration-' + crypto.randomUUID();
                addResource(id, src, f.name);
                patch({ media: { assetId: id, fit: 'cover', opacity: 1 } });
                setError('');
              } catch (error) {
                setError(String(error));
              }
              e.target.value = '';
            }}
          />
        </label>
        {part.media && (
          <>
            <label>
              装饰适配
              <select
                aria-label="装饰适配"
                value={part.media.fit}
                onChange={(e) =>
                  patch({ media: { ...part.media!, fit: e.target.value as 'cover' } })
                }
              >
                <option value="cover">填满裁边</option>
                <option value="contain">完整显示</option>
                <option value="stretch">拉伸</option>
              </select>
            </label>
            <NumberField
              label="装饰不透明度"
              value={part.media.opacity}
              min={0}
              max={1}
              step={0.05}
              onChange={(opacity) => patch({ media: { ...part.media!, opacity } })}
            />
          </>
        )}
        <p>装饰位于内容后方，不拦截点击。视频在放映中静音循环；编辑时显示静帧。</p>
        {error && <p role="alert">{error}</p>}
      </details>
    </>
  );
}
