import {ColorInput} from './ColorInput';
import { PathAnimationEditor } from './PathAnimationEditor';
import { useState, useEffect, useRef } from 'react';
import {
  animationCore,
  editableProperties,
  type AnimationConfig,
  type Track,
  type Property,
} from './animationCore';
import type { Project } from './model';
import { AnimationPreview } from './AnimationPreview';
import { EasingEditor } from './EasingEditor';
import {
  loadAnimationPresets,
  saveAnimationPresets,
  instantiatePreset,
  type UserPreset,
} from './animationLibrary';
export function AnimationEditor({
  animation,
  project,
  slideId,
  onClose,
  onApply,
  transitionTracks = false,
}: {
  animation: AnimationConfig;
  transitionTracks?: boolean;
  project: Project;
  slideId: string;
  onClose: () => void;
  onApply: (a: AnimationConfig) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keyDrag = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    svgX: number;
    time: number;
    property: Property;
  } | null>(null);
  useEffect(() => {
    dialog.current?.showModal();
    try {
      loadAnimationPresets();
    } catch (e) {
      setMessage('本地预设库无法读取，禁止覆盖：' + String(e));
    }
  }, []);
  const [draft, setDraft] = useState(() => structuredClone(animation)),
    [past, setPast] = useState<AnimationConfig[]>([]),
    [future, setFuture] = useState<AnimationConfig[]>([]),
    [property, setProperty] = useState<Property>(() => animation.tracks[0]?.property ?? 'x'),
    [index, setIndex] = useState(0),
    [time, setTime] = useState(0.5),
    [message, setMessage] = useState(''),
    [presetName, setPresetName] = useState(animation.name),
    [presetId, setPresetId] = useState(''),
    [presets, setPresets] = useState<UserPreset[]>(() => {
      try {
        return loadAnimationPresets();
      } catch {
        return [];
      }
    });
  const edit = (next: AnimationConfig) => {
    setPast([...past.slice(-99), structuredClone(draft)]);
    setFuture([]);
    setDraft(next);
  };
  const track = draft.tracks.find((t) => t.property === property),
    key = track?.keys[index];
  const changeTrack = (next: Track) =>
    edit({ ...draft, tracks: draft.tracks.map((t) => (t.property === property ? next : t)) });
  const keyPatch = (patch: Partial<NonNullable<typeof key>>) => {
    if (!track || !key) return;
    const keys = track.keys
      .map((k, i) => (i === index ? { ...k, ...patch } : k))
      .sort((a, b) => a.time - b.time);
    if (keys.some((k, i) => i > 0 && k.time === keys[i - 1].time)) {
      setMessage('同一轨道不能有重复时间');
      return;
    }
    changeTrack({ ...track, keys });
    setIndex(keys.findIndex((k) => k.time === (patch.time ?? key.time)));
  };
  const addKey = (copy = false) => {
    if (!track) return;
    const t = Math.round(time * 1000) / 1000;
    if (track.keys.some((k) => k.time === t)) {
      setMessage('该时间已存在关键帧，请移动时间指针');
      return;
    }
    if (track.keys.length >= 128) {
      setMessage('每轨道最多128关键帧');
      return;
    }
    const keys = [
      ...track.keys,
      {
        time: t,
        value: copy && key ? key.value : (animationCore.sample(draft, t)[property] ?? 0),
        easing: copy && key ? key.easing : undefined,
      },
    ].sort((a, b) => a.time - b.time);
    changeTrack({ ...track, keys });
    setIndex(keys.findIndex((k) => k.time === t));
  };
  const persist = (next: UserPreset[]) => {
    try {
      loadAnimationPresets();
      saveAnimationPresets(next);
      setPresets(next);
      setMessage('本地预设已保存，既有工程实例不变');
    } catch (e) {
      setMessage(String(e));
    }
  };
  const savePreset = (replace = false) => {
    try {
      animationCore.validate(draft);
      const a = structuredClone(draft),
        base = project.slides.flatMap((s) => s.elements).find((e) => e.id === a.targetId)!;
      if (a.mode === 'absolute') {
        for (const t of a.tracks)
          for (const k of t.keys) {
            if (t.property === 'x') k.value -= base.x;
            if (t.property === 'y') k.value -= base.y;
            if (t.property === 'rotation') k.value -= base.rotation;
            if (t.property === 'opacity') {
              if (base.opacity === 0)
                throw Error('基础透明度为0，无法转换为相对预设；请先使用相对模式');
              k.value /= base.opacity;
            }
          }
        a.mode = 'relative';
      }
      a.targetId = 'preset-target';
      a.id = 'preset-instance';
      a.order = 0;
      const id = replace ? presetId : crypto.randomUUID();
      if (!id) throw Error('请选择用户预设');
      const item = { id, name: presetName.trim() || '自定义动画', animation: a };
      persist(replace ? presets.map((p) => (p.id === id ? item : p)) : [...presets, item]);
      setPresetId(id);
    } catch (e) {
      setMessage(String(e));
    }
  };
  return (
    <dialog
      ref={dialog}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      className="animation-modal"
      role="dialog"
      aria-modal="true"
      aria-label="高级动画编辑"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <h3>高级动画编辑 · {draft.name}</h3>
        <button
          onClick={() => {
            try {
              animationCore.validate(draft);
              onApply(draft);
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          应用动画编辑
        </button>
        <button onClick={onClose} aria-label="取消动画编辑" title="取消动画编辑">
          ×
        </button>
      </header>
      <div className="panel-scroll-body">
        <div className="animation-editor-grid">
          <div>
            <AnimationPreview
              project={project}
              slideId={slideId}
              animation={draft}
              seekTime={time * draft.duration}
            />
            {!transitionTracks && (
              <details open={draft.category === 'path' ? true : undefined}>
                <summary>拖动画面编辑路径和速度</summary>
                <PathAnimationEditor
                  key={draft.id}
                  animation={draft}
                  project={project}
                  slideId={slideId}
                  onApply={edit}
                />
              </details>
            )}
            <p>
              轨道：clip 为裁切百分比（0–100），blur 为模糊像素，glow 为辉光像素，color
              为目标颜色混合比例（0–1）。颜色轨道仅适用于纯色矩形和椭圆。
            </p>
            <label>
              辉光/变化目标颜色
              <ColorInput
                aria-label="动画目标颜色"
                type="color"
                value={draft.color ?? '#ff8800'}
                onChange={(e) => edit({ ...draft, color: e.target.value })}
              />
            </label>
            <label>
              裁切方向
              <select
                aria-label="高级裁切方向"
                value={draft.direction ?? 'left'}
                onChange={(e) => edit({ ...draft, direction: e.target.value })}
              >
                {['left', 'right', 'up', 'down'].map((d, i) => (
                  <option key={d} value={d}>
                    {['左', '右', '上', '下'][i]}
                  </option>
                ))}
              </select>
            </label>
            <div className="animation-history">
              <button
                disabled={!past.length}
                onClick={() => {
                  setFuture([structuredClone(draft), ...future]);
                  setDraft(past.at(-1)!);
                  setPast(past.slice(0, -1));
                }}
              >
                动画撤销
              </button>
              <button
                disabled={!future.length}
                onClick={() => {
                  setPast([...past, structuredClone(draft)]);
                  setDraft(future[0]);
                  setFuture(future.slice(1));
                }}
              >
                动画重做
              </button>
            </div>
            <label>
              坐标模式
              <select
                aria-label="坐标模式"
                value={draft.mode}
                onChange={(e) => {
                  setMessage('模式已改变，数值按新模式解释；可撤销恢复');
                  edit({ ...draft, mode: e.target.value as AnimationConfig['mode'] });
                }}
              >
                <option value="relative">相对基础属性</option>
                <option value="absolute">绝对值（缩放仍为倍率）</option>
              </select>
            </label>
            <label>
              结束行为
              <select
                value={draft.end}
                onChange={(e) => edit({ ...draft, end: e.target.value as AnimationConfig['end'] })}
              >
                <option value="hold">保留结束状态</option>
                <option value="restore">恢复基础状态</option>
              </select>
            </label>
            <label>
              动画类别
              <select
                aria-label="动画类别"
                value={draft.category}
                onChange={(e) =>
                  edit({ ...draft, category: e.target.value as AnimationConfig['category'] })
                }
              >
                {['enter', 'emphasis', 'exit', 'path'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              属性轨道
              <select
                aria-label="属性轨道"
                value={property}
                onChange={(e) => {
                  setProperty(e.target.value as Property);
                  setIndex(0);
                }}
              >
                {[...new Set([...editableProperties, ...draft.tracks.map((t) => t.property)])]
                  .filter((p) => !transitionTracks || !['glow', 'color'].includes(p))
                  .map((p) => (
                    <option key={p} value={p}>
                      {p}
                      {draft.tracks.some((t) => t.property === p) ? '（已有关键帧）' : '（未添加）'}
                    </option>
                  ))}
              </select>
            </label>
            <button
              disabled={!!track}
              onClick={() =>
                edit({
                  ...draft,
                  direction: draft.direction ?? 'left',
                  tracks: [
                    ...draft.tracks,
                    {
                      property,
                      keys: [
                        {
                          time: 0,
                          value: ['scaleX', 'scaleY', 'opacity'].includes(property) ? 1 : 0,
                        },
                        {
                          time: 1,
                          value: ['scaleX', 'scaleY', 'opacity'].includes(property) ? 1 : 0,
                        },
                      ],
                    },
                  ],
                })
              }
            >
              添加属性轨道
            </button>
            <button
              disabled={!track}
              onClick={() =>
                edit({ ...draft, tracks: draft.tracks.filter((t) => t.property !== property) })
              }
            >
              删除属性轨道
            </button>
            <label>
              关键帧时间指针
              <input
                aria-label="关键帧时间指针"
                type="range"
                min={0}
                max={1}
                step={0.001}
                value={time}
                onChange={(e) => setTime(Number(e.target.value))}
              />
            </label>
            <output>
              {time.toFixed(3)} / {((time * draft.duration) / 1000).toFixed(3)}秒
            </output>
            <p className="hint">
              单击关键帧只选择；拖动改变时间。关键帧值填写属性数值，缓动函数在右侧单独设置。
            </p>
            {!track && (
              <p role="status">
                当前属性尚未添加轨道，请选择标有“已有关键帧”的属性，或添加属性轨道。
              </p>
            )}
            <svg className="keyframe-timeline" viewBox="0 0 800 70" aria-label="关键帧时间轴">
              <line x1={20} x2={780} y1={35} y2={35} stroke="#789" />
              <line x1={20 + time * 760} x2={20 + time * 760} y1={0} y2={70} stroke="#f90" />
              {track?.keys.map((k, i) => (
                <circle
                  key={i}
                  aria-label={'关键帧' + i}
                  cx={20 + k.time * 760}
                  cy={35}
                  r={i === index ? 9 : 6}
                  fill={i === index ? '#f90' : '#315fcb'}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    setIndex(i);
                    const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM();
                    if (!matrix) return;
                    keyDrag.current = {
                      pointerId: e.pointerId,
                      clientX: e.clientX,
                      clientY: e.clientY,
                      svgX: new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x,
                      time: k.time,
                      property,
                    };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerCancel={() => {
                    keyDrag.current = null;
                  }}
                  onLostPointerCapture={() => {
                    keyDrag.current = null;
                  }}
                  onPointerUp={(e) => {
                    const drag = keyDrag.current;
                    keyDrag.current = null;
                    if (!drag || drag.pointerId !== e.pointerId) return;
                    if (e.currentTarget.hasPointerCapture(e.pointerId))
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    // Selection and small hand jitter must not change time or create an undo entry.
                    if (drag.property !== property || Math.abs(e.clientX - drag.clientX) < 4)
                      return;
                    const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM();
                    if (!matrix) return;
                    const dx =
                      new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x -
                      drag.svgX;
                    const t =
                      Math.round(Math.max(0, Math.min(1, drag.time + dx / 760)) * 1000) / 1000;
                    if (t !== drag.time) keyPatch({ time: t });
                  }}
                />
              ))}
            </svg>
            <button disabled={!track} onClick={() => addKey()}>
              新增关键帧
            </button>
            <button disabled={!key} onClick={() => addKey(true)}>
              复制关键帧到指针
            </button>
            <button
              disabled={!track || track.keys.length < 2}
              onClick={() => {
                if (track) {
                  changeTrack({ ...track, keys: track.keys.filter((_, i) => i !== index) });
                  setIndex(0);
                }
              }}
            >
              删除关键帧
            </button>
          </div>
          <div>
            {key && (
              <>
                <label>
                  关键帧时间
                  <input
                    aria-label="关键帧时间"
                    type="number"
                    min={0}
                    max={1}
                    step={0.001}
                    value={key.time}
                    onChange={(e) => {
                      const t = Number(e.target.value);
                      if (Number.isFinite(t) && t >= 0 && t <= 1) keyPatch({ time: t });
                    }}
                  />
                </label>
                <label>
                  关键帧值
                  <input
                    aria-label="关键帧值"
                    type="number"
                    min={-100000}
                    max={100000}
                    value={key.value}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && Math.abs(v) <= 100000) keyPatch({ value: v });
                    }}
                  />
                </label>
                <label>
                  区间插值
                  <select
                    aria-label="区间插值"
                    value={key.interpolation ?? 'linear'}
                    onChange={(e) =>
                      keyPatch({ interpolation: e.target.value as 'linear' | 'hold' })
                    }
                  >
                    <option value="linear">插值</option>
                    <option value="hold">保持直到下一帧</option>
                  </select>
                </label>
                <EasingEditor
                  key={property + index}
                  value={key.easing ?? { type: 'linear' }}
                  progress={time}
                  onChange={(easing) => keyPatch({ easing })}
                />
              </>
            )}
            <details className="compact-actions">
              <summary>用户预设库（本机，跨工程）</summary>
              <label>
                预设名称
                <input
                  aria-label="预设名称"
                  maxLength={100}
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                />
              </label>
              <button onClick={() => savePreset()}>保存为新预设</button>
              <label>
                用户预设
                <select
                  aria-label="用户预设"
                  value={presetId}
                  onChange={(e) => setPresetId(e.target.value)}
                >
                  <option value="">请选择</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={!presetId} onClick={() => savePreset(true)}>
                更新所选预设
              </button>
              <button
                disabled={!presetId}
                onClick={() => {
                  const p = presets.find((p) => p.id === presetId);
                  if (p) {
                    const next = {
                      ...instantiatePreset(p, draft.targetId, draft.order),
                      id: draft.id,
                    };
                    edit(next);
                    setProperty(next.tracks[0]?.property ?? 'x');
                    setIndex(0);
                  }
                }}
              >
                应用所选预设
              </button>
              <button
                disabled={!presetId}
                onClick={() => {
                  const p = presets.find((p) => p.id === presetId);
                  if (p)
                    persist([
                      ...presets,
                      { ...structuredClone(p), id: crypto.randomUUID(), name: p.name + ' 副本' },
                    ]);
                }}
              >
                复制预设
              </button>
              <button
                disabled={!presetId}
                onClick={() =>
                  persist(
                    presets.map((p) =>
                      p.id === presetId ? { ...p, name: presetName.trim() || p.name } : p,
                    ),
                  )
                }
              >
                重命名预设
              </button>
              <button
                disabled={!presetId}
                onClick={() => {
                  persist(presets.filter((p) => p.id !== presetId));
                  setPresetId('');
                }}
              >
                删除预设
              </button>
            </details>
          </div>
        </div>
        <p role="alert">{message}</p>
      </div>
    </dialog>
  );
}
