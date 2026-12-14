import {ColorInput} from '../ColorInput';
import { EffectControls } from '../transitions/EffectControls';
import { ConditionEditor } from '../ConditionEditor';
import { VREffectPicker } from './VREffectPicker';
import { useState } from 'react';
import type { Project } from '../model';
import type { Tour, PanoHotspot } from './model';
import {
  defaultVisual,
  defaultEffect,
  type PanoEffect,
  type PanoVisual,
  type PanoAdvanced,
} from './advancedModel';
import { resourceLabel } from '../displayNames';
export function VRNumber({
  label,
  value,
  min,
  max,
  onChange,
  clamp = false,
}: {
  clamp?: boolean;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        aria-label={label}
        key={value}
        type="number"
        min={min}
        max={max}
        step="any"
        defaultValue={value}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={(e) => {
          const input = e.currentTarget, raw = input.valueAsNumber;
          const n = clamp ? Math.max(min, Math.min(max, raw)) : raw;
          if (Number.isFinite(n) && n >= min && n <= max) {
            input.value = String(n);
            if (n !== value) onChange(n);
          } else input.value = String(value);
        }}
      />
    </label>
  );
}
export function VREffectFields({
  value,
  onChange,
}: {
  value: PanoEffect;
  onChange: (v: PanoEffect) => void;
}) {
  const patch = (p: Partial<PanoEffect>) => onChange({ ...value, ...p });
  return (
    <fieldset>
      <legend>全景场景切换</legend>
      <VREffectPicker
        value={value}
        onChange={(v) => {
          if (v) onChange(v);
        }}
      />
      {value.style === 'effect' && value.effect && (
        <EffectControls value={value.effect} onChange={(effect) => patch({ effect })} />
      )}
      <small>
        参数模板沿用已有转场类型；导入及我的全景动画可在此直接选择。调整参数后显示为当前设置。
      </small>
      {(value.style === 'portal' || value.style === 'tunnel') && (
        <fieldset>
          <legend>光门外观</legend>
          <label>
            入口外形
            <select
              aria-label="入口外形"
              value={value.contour ?? 'circle'}
              onChange={(e) => patch({ contour: e.target.value as PanoEffect['contour'] })}
            >
              <option value="circle">圆形</option>
              <option value="ellipse">椭圆</option>
              <option value="diamond">菱形</option>
            </select>
          </label>
          {(
            [
              ['waveCount', '边缘波瓣', 7, 24],
              ['waveAmplitude', '边缘起伏', 1.75, 10],
              ['waveSpeed', '边缘流动速度', 5, 20],
              ['glowWidth', '辉光宽度', 1.2, 10],
              ['glowStrength', '辉光强度', 1, 3],
            ] as const
          )
            .filter(([k]) => value.style === 'portal' || k.startsWith('glow'))
            .map(([key, label, fallback, max]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={label}
                  type="range"
                  min={0}
                  max={max}
                  step={key === 'waveCount' ? 1 : 0.05}
                  value={value[key] ?? fallback}
                  onChange={(e) => patch({ [key]: Number(e.target.value) })}
                />
                <output>{value[key] ?? fallback}</output>
              </label>
            ))}
          <label>
            切换速度（慢 ← → 快）
            <input
              aria-label="全景切换速度"
              type="range"
              min={100}
              max={10000}
              step={100}
              value={10100 - value.duration}
              onChange={(e) => patch({ duration: 10100 - Number(e.target.value) })}
            />
          </label>
        </fieldset>
      )}
      {value.style !== 'effect' && (
        <label>
          效果颜色
          <ColorInput
            aria-label="效果颜色"
            type="color"
            value={value.color}
            onChange={(e) => patch({ color: e.target.value })}
          />
        </label>
      )}
      <label>
        效果中心
        <select
          value={value.center}
          onChange={(e) => patch({ center: e.target.value as 'screen' | 'hotspot' })}
        >
          <option value="screen">指定画面位置</option>
          <option value="hotspot">被点击的热点</option>
        </select>
      </label>
      {value.style !== 'effect' && (
        <svg
          aria-label="拖动效果中心"
          viewBox="0 0 320 180"
          style={{ width: '100%', background: '#17233d', touchAction: 'none' }}
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            patch({
              x: Math.round(((e.clientX - r.left) / r.width) * 100),
              y: Math.round(((e.clientY - r.top) / r.height) * 100),
              center: 'screen',
            });
          }}
        >
          <circle
            cx={value.x * 3.2}
            cy={value.y * 1.8}
            r={value.radius / 2}
            fill="none"
            stroke={value.color}
            strokeWidth="4"
          />
        </svg>
      )}
      {(
        [
          ['duration', '总时长（毫秒）', 100, 10000],
          ['radius', '光环大小', 1, 100],
          ['rings', '光环层数', 1, 12],
          ['zoom', '推进视角幅度', 0, 50],
        ] as const
      )
        .filter(([k]) => value.style !== 'effect' || k === 'duration')
        .map(([k, l, min, max]) => (
          <VRNumber
            key={k}
            label={l}
            value={value[k]}
            min={min}
            max={max}
            onChange={(n) => patch({ [k]: n })}
          />
        ))}
      <VRNumber
        label="交接点（占总时长比例）"
        value={value.handoff ?? 0.5}
        min={0.1}
        max={0.9}
        onChange={(handoff) => patch({ handoff })}
      />
      <div style={{ display: 'flex', height: 24, background: '#335b95', color: 'white' }}>
        <span style={{ width: (value.handoff ?? 0.5) * 100 + '%' }}>退场</span>
        <span style={{ flex: 1, background: '#644993' }}>入场</span>
      </div>
      <label>
        拖动交接点
        <input
          type="range"
          min={10}
          max={90}
          value={(value.handoff ?? 0.5) * 100}
          onChange={(e) => patch({ handoff: Number(e.target.value) / 100 })}
        />
      </label>
      <p>
        点击上方示意图设置效果中心。星门为波动光门；穿越光环为从中心连续迎面扩大的多层光环。自定义图层按交接点分为退场和入场，叠加在场景与光效上方。光门目标加载期间保留原场景。
      </p>
      <details>
        <summary>自定义效果图层</summary>
        <button
          onClick={() =>
            patch({
              layers: [
                ...(value.layers ?? []),
                {
                  id: crypto.randomUUID(),
                  name: '光环',
                  shape: 'circle',
                  color: value.color,
                  phase: 'exit',
                  from: { x: 50, y: 50, scale: 0, opacity: 1, rotation: 0 },
                  to: { x: 50, y: 50, scale: 10, opacity: 0, rotation: 180 },
                },
              ],
            })
          }
        >
          添加效果图层
        </button>
        {value.layers?.map((l, i) => {
          const update = (p: Partial<typeof l>) =>
            patch({ layers: value.layers!.map((x, j) => (i === j ? { ...x, ...p } : x)) });
          return (
            <fieldset key={l.id}>
              <legend>{l.name}</legend>
              <label>
                图层名称
                <input
                  value={l.name}
                  maxLength={60}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <label>
                图层形状
                <select
                  value={l.shape}
                  onChange={(e) => update({ shape: e.target.value as typeof l.shape })}
                >
                  <option value="circle">圆形</option>
                  <option value="rectangle">矩形</option>
                </select>
              </label>
              <label>
                播放阶段
                <select
                  value={l.phase}
                  onChange={(e) => update({ phase: e.target.value as typeof l.phase })}
                >
                  <option value="exit">旧场景退场</option>
                  <option value="enter">新场景入场</option>
                </select>
              </label>
              <label>
                图层颜色
                <ColorInput
                  type="color"
                  value={l.color}
                  onChange={(e) => update({ color: e.target.value })}
                />
              </label>
              {(['from', 'to'] as const).map((k) => (
                <fieldset key={k}>
                  <legend>{k === 'from' ? '起始关键帧' : '结束关键帧'}</legend>
                  <svg
                    viewBox="0 0 320 180"
                    aria-label={k === 'from' ? '拖动起始位置' : '拖动结束位置'}
                    style={{ width: '100%', background: '#eee' }}
                    onPointerDown={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      update({
                        [k]: {
                          ...l[k],
                          x: Math.round(((e.clientX - r.left) / r.width) * 100),
                          y: Math.round(((e.clientY - r.top) / r.height) * 100),
                        },
                      });
                    }}
                  >
                    <circle cx={l[k].x * 3.2} cy={l[k].y * 1.8} r="8" fill={l.color} />
                  </svg>
                  {(
                    [
                      ['scale', '缩放', 0, 20],
                      ['opacity', '不透明度', 0, 1],
                      ['rotation', '旋转', -1080, 1080],
                    ] as const
                  ).map(([prop, label, min, max]) => (
                    <VRNumber
                      key={prop}
                      label={(k === 'from' ? '起始' : '结束') + label}
                      value={l[k][prop]}
                      min={min}
                      max={max}
                      onChange={(n) => update({ [k]: { ...l[k], [prop]: n } })}
                    />
                  ))}
                </fieldset>
              ))}
              <button onClick={() => patch({ layers: value.layers!.filter((_, j) => j !== i) })}>
                删除效果图层
              </button>
            </fieldset>
          );
        })}
      </details>
    </fieldset>
  );
}
export function VRAdvancedFields({
  tour,
  onChange,
  sceneId,
  mark,
}: {
  tour: Tour;
  sceneId?: string;
  mark?: { yaw: number; pitch: number };
  onChange: (a: PanoAdvanced) => void;
}) {
  const a = tour.advanced ?? {},
    patch = (p: Partial<PanoAdvanced>) => onChange({ ...a, ...p });
  return (
    <details>
      <summary>场景特效与VR设备</summary>
      <details>
        <summary>场景遮挡区域</summary>
        <p>
          先启用全景标记模式，在画面上依次标记轮廓顶点，再点击“加入当前标记”。至少3点生效；遮挡只作用于进阶场景内容。取消勾选可暂时查看被遮住的内容。
        </p>
        <button
          onClick={() =>
            patch({
              occlusions: [
                ...(a.occlusions ?? []),
                {
                  sceneId: sceneId ?? tour.initialSceneId,
                  name: '遮挡区域',
                  enabled: true,
                  points: [],
                },
              ],
            })
          }
        >
          新建遮挡区域
        </button>
        {(a.occlusions ?? []).map(
          (m, i) =>
            m.sceneId === sceneId && (
              <fieldset key={i}>
                <legend>
                  {m.name}（{m.points.length}点）
                </legend>
                <label>
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    onChange={(e) =>
                      patch({
                        occlusions: a.occlusions!.map((x, j) =>
                          j === i ? { ...x, enabled: e.target.checked } : x,
                        ),
                      })
                    }
                  />
                  启用遮挡
                </label>
                <button
                  disabled={!mark || m.points.length >= 64}
                  onClick={() =>
                    patch({
                      occlusions: a.occlusions!.map((x, j) =>
                        j === i ? { ...x, points: [...x.points, [mark!.yaw, mark!.pitch]] } : x,
                      ),
                    })
                  }
                >
                  加入当前标记
                </button>
                <button
                  onClick={() =>
                    patch({
                      occlusions: a.occlusions!.map((x, j) =>
                        j === i ? { ...x, points: x.points.slice(0, -1) } : x,
                      ),
                    })
                  }
                >
                  撤销最后一点
                </button>
                <button
                  onClick={() => patch({ occlusions: a.occlusions!.filter((_, j) => j !== i) })}
                >
                  删除遮挡区域
                </button>
              </fieldset>
            ),
        )}
      </details>
      <label>
        <input
          type="checkbox"
          checked={!!a.effect}
          onChange={(e) => {
            const n = { ...a };
            if (e.target.checked) n.effect = defaultEffect();
            else delete n.effect;
            onChange(n);
          }}
        />
        自定义场景切换
      </label>
      {a.effect && <VREffectFields value={a.effect} onChange={(effect) => patch({ effect })} />}
      <label>
        <ColorInput
          type="checkbox"
          checked={!!a.particles}
          onChange={(e) => {
            const n = { ...a };
            if (e.target.checked)
              n.particles = { kind: 'fireflies', count: 90, size: 4, speed: 1, color: '#ffd173' };
            else delete n.particles;
            onChange(n);
          }}
        />
        显示粒子层
      </label>
      {a.particles && (
        <fieldset>
          <legend>粒子外观</legend>
          <VRNumber
            label="粒子运动方向（度）"
            value={a.particles.direction ?? 90}
            min={0}
            max={360}
            onChange={(direction) => patch({ particles: { ...a.particles!, direction } })}
          />
          <label>
            粒子类型
            <select
              value={a.particles.kind}
              onChange={(e) =>
                patch({ particles: { ...a.particles!, kind: e.target.value as 'stars' } })
              }
            >
              <option value="stars">星光</option>
              <option value="snow">飘雪</option>
              <option value="fireflies">萤火</option>
            </select>
          </label>
          <label>
            粒子颜色
            <ColorInput
              type="color"
              value={a.particles.color}
              onChange={(e) => patch({ particles: { ...a.particles!, color: e.target.value } })}
            />
          </label>
          {(
            [
              ['count', '数量', 1, 150],
              ['size', '大小', 1, 30],
              ['speed', '速度', 0, 5],
            ] as const
          ).map(([k, l, min, max]) => (
            <VRNumber
              key={k}
              label={'粒子' + l}
              value={a.particles![k]}
              min={min}
              max={max}
              onChange={(n) =>
                patch({ particles: { ...a.particles!, [k]: k === 'count' ? Math.round(n) : n } })
              }
            />
          ))}
        </fieldset>
      )}
      <fieldset>
        <legend>放映中的设备入口</legend>
        {(
          [
            ['stereo', '允许双目分屏'],
            ['orientation', '允许陀螺仪'],
            ['gaze', '允许凝视点击'],
          ] as const
        ).map(([k, l]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={a.devices?.[k] ?? false}
              onChange={(e) =>
                patch({
                  devices: {
                    stereo: false,
                    orientation: false,
                    gaze: false,
                    gazeDelay: 1500,
                    ...a.devices,
                    [k]: e.target.checked,
                  },
                })
              }
            />
            {l}
          </label>
        ))}
        {a.devices?.gaze && (
          <VRNumber
            label="凝视停留（毫秒）"
            value={a.devices.gazeDelay}
            min={500}
            max={10000}
            onChange={(gazeDelay) => patch({ devices: { ...a.devices!, gazeDelay } })}
          />
        )}
        <p>传感器需用户开启并由设备授权。单张全景的双目分屏不产生真实立体深度。</p>
      </fieldset>
    </details>
  );
}
export function hotspotVisual(h: PanoHotspot): PanoVisual {
  return h.visual ?? { ...defaultVisual(), placement: 'billboard', width: h.size, height: h.size };
}
export function VRHotspotBasics({hotspot, onChange}: {
  hotspot: PanoHotspot; onChange: (v: Partial<PanoVisual>) => void;
}) {
  const v = hotspotVisual(hotspot);
  const crop = v.crop ?? {zoom: 1, x: 0, y: 0, fit: 'contain'};
  return <>
    <VRNumber clamp label="热点宽度" min={0} max={2000} value={v.width} onChange={width => onChange({width})}/>
    <VRNumber clamp label="热点高度" min={0} max={2000} value={v.height} onChange={height => onChange({height})}/>
    <label>放置方式<select value={v.placement} onChange={e => onChange({placement: e.target.value as PanoVisual['placement']})}>
      <option value="sphere">贴合球面</option><option value="billboard">场景定位，始终朝向观众</option>
      <option value="screen">固定在屏幕</option><option value="plane">固定朝向的空间平面</option>
    </select></label>
          {v.placement === 'screen' && (
            <>
              <svg
                viewBox="0 0 320 180"
                aria-label="拖动屏幕内容位置"
                style={{ width: '100%', background: '#dae3ec', touchAction: 'none' }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerUp={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onChange({
                    screenX: Math.max(
                      0,
                      Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)),
                    ),
                    screenY: Math.max(
                      0,
                      Math.min(100, Math.round(((e.clientY - r.top) / r.height) * 100)),
                    ),
                  });
                }}
              >
                <rect
                  x={v.screenX * 3.2 - 20}
                  y={v.screenY * 1.8 - 15}
                  width="40"
                  height="30"
                  fill="#397ac5"
                />
                <text x="5" y="16" fontSize="10">
                  拖动蓝色块定位
                </text>
              </svg>
              <VRNumber
                label="画面横向位置（%）"
                value={v.screenX}
                min={0}
                max={100}
                onChange={(screenX) => onChange({ screenX })}
              />
              <VRNumber
                label="画面纵向位置（%）"
                value={v.screenY}
                min={0}
                max={100}
                onChange={(screenY) => onChange({ screenY })}
              />
            </>
          )}
    <label>图标适配方式<select value={crop.fit} onChange={e => onChange({crop: {...crop, fit: e.target.value as typeof crop.fit}})}>
      <option value="fill">拉伸</option><option value="contain">完整匹配</option><option value="cover">裁剪匹配</option>
    </select></label>
    <VRNumber label="旋转角度" min={-180} max={180} value={v.rotation} onChange={rotation => onChange({rotation})}/>
  </>;
}
export function VRVisualFields({
  hotspot: h,
  project,
  variables,
  onChange,
  onImport,
}: {
  hotspot: PanoHotspot;
  project: Project;
  variables: { name: string; label: string }[];
  onImport?: (file: File) => void;
  onChange: (p: Partial<PanoHotspot>) => void;
}) {
  const [state, setState] = useState<'hover' | 'pressed' | 'selected' | 'visited' | 'disabled'>(
    'visited',
  );
  const v = h.visual,
    patch = (p: Partial<PanoVisual>) => onChange({ visual: { ...v!, ...p } });
  return (
    <details>
      <summary>内容放置、动画与状态外观</summary>
      {h.action === 'scene' && (
        <>
          <label>
            <input
              type="checkbox"
              checked={!!h.effect}
              onChange={(e) => onChange({ effect: e.target.checked ? defaultEffect() : undefined })}
            />
            为此跳转单独设置切换效果
          </label>
          {h.effect && (
            <VREffectFields value={h.effect} onChange={(effect) => onChange({ effect })} />
          )}
        </>
      )}
      {!v ? (
        <button onClick={() => onChange({ visual: hotspotVisual(h) })}>启用进阶内容编辑</button>
      ) : (
        <>
          <label>
            <input
              type="checkbox"
              checked={v.decorative ?? false}
              onChange={(e) => patch({ decorative: e.target.checked })}
            />
            仅展示内容，不作为热点
          </label>
          <label>
            导入内容素材
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onImport?.(f);
              }}
            />
          </label>
          <label>
            展示素材（图片/GIF/视频）
            <select
              value={h.iconAssetId ?? ''}
              onChange={(e) =>
                onChange({
                  iconAssetId: e.target.value || undefined,
                  appearance: e.target.value ? 'image' : 'text',
                })
              }
            >
              <option value="">文字</option>
              {Object.entries(project.assets)
                .filter(([, s]) => /^data:(image|video)\//.test(s))
                .map(([id]) => (
                  <option key={id} value={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
            </select>
          </label>
          {(
            [
              ['distance', '距离（越大越远）', 1, 100],
              ['tiltX', '上下倾斜', -180, 180],
              ['tiltY', '左右倾斜', -180, 180],
            ] as const
          ).map(([k, l, min, max]) => (
            <VRNumber
              key={k}
              label={l}
              value={v[k]}
              min={min}
              max={max}
              onChange={(n) => patch({ [k]: n })}
            />
          ))}
          <fieldset>
            <legend>素材裁剪区域</legend>

            {(
              [
                ['zoom', '素材缩放（1为原比例）', 0.01, 10, 1],
                ['x', '裁剪横向偏移（%）', -100, 100, 0],
                ['y', '裁剪纵向偏移（%）', -100, 100, 0],
              ] as const
            ).map(([k, l, min, max, d]) => (
              <VRNumber
                key={k}
                label={l}
                min={min}
                max={max}
                value={v.crop?.[k] ?? d}
                onChange={(n) =>
                  patch({ crop: { zoom: 1, x: 0, y: 0, fit: 'contain', ...v.crop, [k]: n } })
                }
              />
            ))}
          </fieldset>
          <label>
            裁剪遮罩
            <select
              value={v.mask}
              onChange={(e) => patch({ mask: e.target.value as PanoVisual['mask'] })}
            >
              <option value="none">无</option>
              <option value="ellipse">椭圆</option>
              <option value="rounded">圆角</option>
              <option value="polygon">自定义轮廓</option>
            </select>
          </label>
          {v.mask === 'polygon' && (
            <>
              <p>拖动圆点调整轮廓；点击空白添加顶点。</p>
              <svg
                aria-label="遮罩轮廓编辑"
                viewBox="0 0 100 100"
                style={{
                  width: '100%',
                  maxHeight: 200,
                  background: '#e1e9f3',
                  touchAction: 'none',
                }}
                onPointerDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const r = e.currentTarget.getBoundingClientRect();
                  if (v.points.length < 64)
                    patch({
                      points: [
                        ...v.points,
                        [
                          Math.round(((e.clientX - r.left) / r.width) * 100),
                          Math.round(((e.clientY - r.top) / r.height) * 100),
                        ],
                      ],
                    });
                }}
              >
                <polygon
                  points={v.points.map((p) => p.join(',')).join(' ')}
                  fill="#6aa4ff66"
                  stroke="#315fcb"
                />
                {v.points.map((p, i) => (
                  <circle
                    key={i}
                    cx={p[0]}
                    cy={p[1]}
                    r="3"
                    fill="#174db0"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerUp={(e) => {
                      const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
                      patch({
                        points: v.points.map((p, j) =>
                          i === j
                            ? [
                                Math.max(
                                  0,
                                  Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)),
                                ),
                                Math.max(
                                  0,
                                  Math.min(100, Math.round(((e.clientY - r.top) / r.height) * 100)),
                                ),
                              ]
                            : p,
                        ),
                      });
                    }}
                  />
                ))}
              </svg>
              <button onClick={() => patch({ points: defaultVisual().points })}>重置轮廓</button>
            </>
          )}
          <VRNumber
            label="边缘羽化"
            value={v.feather}
            min={0}
            max={50}
            onChange={(feather) => patch({ feather })}
          />
          <label>
            装饰动画
            <select
              value={v.animation}
              onChange={(e) => patch({ animation: e.target.value as PanoVisual['animation'] })}
            >
              <option value="none">无</option>
              <option value="float">上下浮动</option>
              <option value="pulse">呼吸缩放</option>
              <option value="spin">旋转</option>
              <option value="blink">闪烁</option>
            </select>
          </label>
          <VRNumber
            label="装饰动画周期（毫秒）"
            value={v.duration}
            min={100}
            max={60000}
            onChange={(duration) => patch({ duration })}
          />
          {(['videoAutoplay', 'videoLoop', 'videoMuted'] as const).map((k, i) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={v[k]}
                onChange={(e) => patch({ [k]: e.target.checked })}
              />
              {['自动播放视频', '循环视频', '静音视频'][i]}
            </label>
          ))}
          <p>带声音的自动播放可能需要观众先点击播放按钮。</p>
          <label>
            <input
              type="checkbox"
              checked={v.toggle ?? false}
              onChange={(e) => patch({ toggle: e.target.checked })}
            />
            点击切换选中状态
          </label>
          <label>
            <input
              type="checkbox"
              checked={v.disabled ?? false}
              onChange={(e) => patch({ disabled: e.target.checked })}
            />
            禁用交互
          </label>
          <fieldset>
            <legend>状态外观（默认外观使用上方设置）</legend>
            <details>
              <summary>用变量控制是否可用</summary>
              <ConditionEditor
                value={v.enabledWhen}
                variables={variables}
                onChange={(enabledWhen) => {
                  const next = { ...v };
                  if (enabledWhen) next.enabledWhen = enabledWhen;
                  else delete next.enabledWhen;
                  onChange({ visual: next });
                }}
              />
            </details>
            <details>
              <summary>用变量控制选中外观</summary>
              <ConditionEditor
                value={v.selectedWhen}
                variables={variables}
                onChange={(selectedWhen) => {
                  const next = { ...v };
                  if (selectedWhen) next.selectedWhen = selectedWhen;
                  else delete next.selectedWhen;
                  onChange({ visual: next });
                }}
              />
            </details>
            <label>
              编辑状态
              <select value={state} onChange={(e) => setState(e.target.value as typeof state)}>
                {Object.entries({
                  hover: '悬停',
                  pressed: '按下',
                  selected: '选中',
                  visited: '已访问',
                  disabled: '禁用',
                }).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              状态底色
              <ColorInput
                type="color"
                value={v.states?.[state]?.color ?? h.color}
                onChange={(e) =>
                  patch({
                    states: {
                      ...v.states,
                      [state]: { ...v.states?.[state], color: e.target.value },
                    },
                  })
                }
              />
            </label>
            {(
              [
                ['opacity', '状态不透明度', 0, 1, 1],
                ['scale', '状态缩放', 0.1, 3, 1],
                ['radius', '状态圆角（%）', 0, 100, 0],
              ] as const
            ).map(([k, l, min, max, d]) => (
              <VRNumber
                key={state + k}
                label={l}
                min={min}
                max={max}
                value={v.states?.[state]?.[k] ?? d}
                onChange={(n) =>
                  patch({ states: { ...v.states, [state]: { ...v.states?.[state], [k]: n } } })
                }
              />
            ))}
            <label>
              状态图片
              <select
                value={v.states?.[state]?.assetId ?? ''}
                onChange={(e) => {
                  const st = { ...v.states?.[state] };
                  if (e.target.value) st.assetId = e.target.value;
                  else delete st.assetId;
                  patch({ states: { ...v.states, [state]: st } });
                }}
              >
                <option value="">沿用默认素材</option>
                {Object.entries(project.assets)
                  .filter(([, s]) => s.startsWith('data:image/'))
                  .map(([id]) => (
                    <option key={id} value={id}>
                      {resourceLabel(project, id)}
                    </option>
                  ))}
              </select>
            </label>
            <button
              onClick={() => {
                const states = { ...v.states };
                delete states[state];
                patch({ states });
              }}
            >
              恢复此状态默认外观
            </button>
          </fieldset>
        </>
      )}
    </details>
  );
}
