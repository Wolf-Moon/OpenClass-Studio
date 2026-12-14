import type { Project } from '../model';
import type { Tour, PanoHotspot, PanoEvent } from './model';
import { NumberField } from '../NumberField';
import { PopupFields } from '../PopupFields';
import { resourceLabel } from '../displayNames';
import {TimelineSelect} from './PanoTimelines';
export function PanoEventFields({
  value,
  onChange,
  project,
  tour,
  sceneId,
  elementId,
  onImport,
}: {
  value: PanoEvent;
  onChange: (v: PanoEvent) => void;
  project: Project;
  tour: Tour;
  sceneId: string;
  elementId: string;
  onImport?: (file: File, field?: 'assetId' | 'narrationAssetId') => void;
}) {
  const patch = (v: Partial<PanoEvent>) => onChange({ ...value, ...v });
  const slide = project.slides.find((s) => s.elements.some((e) => e.id === elementId));
  return (
    <>
      <label>
        事件类型
        <select
          value={value.action}
          onChange={(e) =>
            onChange({
              id: value.id,
              start: value.start,
              delayMs: value.delayMs,
              action: e.target.value as PanoHotspot['action'],
              text: '',
            })
          }
        >
          {[
            ['none', '无动作'],
            ['info', '信息提示'],
            ['media', '播放媒体'],
            ['background', '替换当前场景背景'],
            ['hotspots', '显示/隐藏热点'],
            ['animation', '对象动画'],
            ['timeline','播放场景时间轴'],
            ['scene', '跳转场景'],
            ['pagePopup', '弹窗显示幻灯片'],
            ['slide', '跳转幻灯片'],
            ['url', '外部链接'],
          ].map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      {value.action==='timeline'&&<TimelineSelect scene={tour.scenes.find(s=>s.id===sceneId)!} value={value.targetId} change={targetId=>patch({targetId})}/>}
      {value.action === 'info' && (
        <label>
          提示内容
          <textarea value={value.text} onChange={(e) => patch({ text: e.target.value })} />
        </label>
      )}
      {['media', 'background', 'info'].includes(value.action) && (
        <>
          <label>
            {value.action === 'background'
              ? '新背景图片'
              : value.action === 'info'
                ? '头像图片'
                : '媒体素材'}
            <select
              value={value.assetId ?? ''}
              onChange={(e) => patch({ assetId: e.target.value || undefined })}
            >
              <option value="">请选择</option>
              {Object.entries(project.assets)
                .filter(([, src]) =>
                  (value.action === 'background' ? /^data:(image|video)\// : value.action !== 'media' ? /^data:image\// : /^data:(image|audio|video)\//).test(
                    src,
                  ),
                )
                .map(([id]) => (
                  <option key={id} value={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
            </select>
          </label>
          {onImport && (
            <label>
              导入素材
              <input
                type="file"
                accept={value.action === 'background' ? 'image/*,video/mp4,video/webm' : value.action !== 'media' ? 'image/*' : 'image/*,audio/*,video/*'}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onImport(f);
                }}
              />
            </label>
          )}
        </>
      )}
      {value.action === 'info' && (
        <>
          <label>
            <input
              type="checkbox"
              checked={value.typewriter ?? false}
              onChange={(e) => patch({ typewriter: e.target.checked })}
            />
            信息逐字出现
          </label>
          {value.typewriter && (
            <NumberField
              commitOnBlur
              label="逐字间隔（毫秒）"
              min={10}
              max={1000}
              value={value.characterDelay ?? 50}
              onChange={(characterDelay) => patch({ characterDelay })}
            />
          )}
          <label>
            信息配音
            <select
              value={value.narrationAssetId ?? ''}
              onChange={(e) => patch({ narrationAssetId: e.target.value || undefined })}
            >
              <option value="">无配音</option>
              {Object.entries(project.assets)
                .filter(([, src]) => src.startsWith('data:audio/'))
                .map(([id]) => (
                  <option key={id} value={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
            </select>
          </label>
          {onImport && (
            <label>
              导入配音
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) onImport(f, 'narrationAssetId');
                }}
              />
            </label>
          )}
          <NumberField
            commitOnBlur
            label="头像宽度"
            min={16}
            max={512}
            value={value.portraitWidth ?? 120}
            onChange={(portraitWidth) => patch({ portraitWidth })}
          />
          <NumberField
            commitOnBlur
            label="头像高度"
            min={16}
            max={512}
            value={value.portraitHeight ?? 120}
            onChange={(portraitHeight) => patch({ portraitHeight })}
          />
          <small>配音自动播放；关闭说明或离开场景时停止。后续事件等待说明关闭。</small>
        </>
      )}
      {value.action === 'media' && (
        <>
          <label>
            <input
              type="checkbox"
              checked={value.autoplay ?? true}
              onChange={(e) => patch({ autoplay: e.target.checked })}
            />
            自动播放
          </label>
          <PopupFields
            mediaVolumeEnabled
            value={value.popup}
            onChange={(popup) => patch({ popup })}
          />
        </>
      )}
      {value.action === 'background' && (
        <>
          <label>
            转换效果
            <select
              value={value.backgroundEffect ?? 'fade'}
              onChange={(e) =>
                patch({ backgroundEffect: e.target.value as PanoEvent['backgroundEffect'] })
              }
            >
              {[
                ['none', '直接替换'],
                ['fade', '淡入淡出'],
                ['crossfade', '叠化淡入（保留原背景）'],
                ['zoom', '缩放'],
                ['slide-left', '向左滑动'],
                ['slide-right', '向右滑动'],
              ].map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <NumberField
            commitOnBlur
            label="转换时长（毫秒）"
            min={0}
            max={10000}
            value={value.backgroundDuration ?? 600}
            onChange={(backgroundDuration) => patch({ backgroundDuration })}
          />
        </>
      )}
      {['scene', 'slide', 'pagePopup'].includes(value.action) && (
        <label>
          目标
          <select
            value={value.targetId ?? ''}
            onChange={(e) => patch({ targetId: e.target.value || undefined })}
          >
            <option value="">请选择</option>
            {(value.action === 'scene' ? tour.scenes : project.slides).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {value.action === 'scene' && (
        <NumberField
          commitOnBlur
          label="场景过渡时长（毫秒）"
          min={0}
          max={10000}
          value={value.sceneTransitionMs ?? value.effect?.duration ?? 600}
          onChange={(sceneTransitionMs) => patch({ sceneTransitionMs })}
        />
      )}
      {value.action === 'pagePopup' && (
        <PopupFields value={value.popup} onChange={(popup) => patch({ popup })} />
      )}
      {value.action === 'url' && (
        <label>
          网址
          <input
            type="url"
            defaultValue={value.url ?? ''}
            onBlur={(e) => patch({ url: e.target.value || undefined })}
          />
        </label>
      )}
      {value.action === 'animation' && (
        <>
          <label>
            目标对象
            <select
              value={value.targetId ?? ''}
              onChange={(e) =>
                patch({ targetId: e.target.value || undefined, animationId: undefined })
              }
            >
              <option value="">请选择</option>
              {slide?.elements
                .filter((e) => e.animations?.length)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name ?? e.type}
                  </option>
                ))}
            </select>
          </label>
          <label>
            目标动画
            <select
              value={value.animationId ?? ''}
              onChange={(e) => patch({ animationId: e.target.value || undefined })}
            >
              <option value="">请选择</option>
              {slide?.elements
                .find((e) => e.id === value.targetId)
                ?.animations?.map((a, i) => (
                  <option key={a.id} value={a.id}>
                    {i + 1}. {a.name ?? a.presetId}
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
      {value.action === 'hotspots' && (
        <>
          <label>
            显示方式
            <select
              value={value.visibility ?? 'toggle'}
              onChange={(e) => patch({ visibility: e.target.value as PanoEvent['visibility'] })}
            >
              <option value="show">显示</option>
              <option value="hide">隐藏</option>
              <option value="toggle">切换</option>
            </select>
          </label>
          {tour.scenes
            .find((s) => s.id === sceneId)
            ?.hotspots.map((h) => (
              <label key={h.id}>
                <input
                  type="checkbox"
                  checked={value.hotspotIds?.includes(h.id) ?? false}
                  onChange={(e) =>
                    patch({
                      hotspotIds: e.target.checked
                        ? [...(value.hotspotIds ?? []), h.id]
                        : (value.hotspotIds ?? []).filter((id) => id !== h.id),
                    })
                  }
                />
                {h.name}
              </label>
            ))}
        </>
      )}
    </>
  );
}
export function PanoSequenceFields({
  hotspot,
  onChange,
  ...props
}: {
  hotspot: PanoHotspot;
  onChange: (v: Partial<PanoHotspot>) => void;
  project: Project;
  tour: Tour;
  sceneId: string;
  elementId: string;
  onImport: (file: File, eventId: string, field?: 'assetId' | 'narrationAssetId') => void;
}) {
  const events = hotspot.events ?? [];
  return (
    <details open>
      <summary>热点延迟与事件序列</summary>
      <NumberField
        commitOnBlur
        label="点击后延迟（秒）"
        value={(hotspot.triggerDelayMs ?? 0) / 1000}
        min={0}
        max={600}
        step={0.1}
        onChange={(v) => onChange({ triggerDelayMs: v * 1000 })}
      />
      <label>
        <input
          type="checkbox"
          checked={events.length > 0}
          onChange={(e) =>
            onChange({
              events: e.target.checked
                ? [
                    {
                      id: crypto.randomUUID(),
                      start: 'with',
                      delayMs: 0,
                      action: hotspot.action,
                      text: hotspot.text,
                      typewriter: hotspot.typewriter,
                      characterDelay: hotspot.characterDelay,
                      narrationAssetId: hotspot.narrationAssetId,
                      portraitWidth: hotspot.portraitWidth,
                      portraitHeight: hotspot.portraitHeight,
                      assetId: hotspot.assetId,
                      targetId: hotspot.targetId,
                      animationId: hotspot.animationId,
                      hotspotIds: hotspot.hotspotIds,
                      visibility: hotspot.visibility,
                      popup: hotspot.popup,
                      url: hotspot.url,
                      autoplay: hotspot.autoplay,
                      view: hotspot.view,
                      effect: hotspot.effect,
                      backgroundEffect: hotspot.backgroundEffect,
                      backgroundDuration: hotspot.backgroundDuration,
                      sceneTransitionMs: hotspot.sceneTransitionMs,
                    },
                  ]
                : undefined,
            })
          }
        />
        使用多个事件代替单个热点动作
      </label>
      {!!events.length && (
        <>
          <small>
            同时开始以“上一项开始”为基准；结束后开始等待动画、媒体播放或弹窗关闭。离开场景会取消未执行的事件。
          </small>
          {events.map((event, i) => (
            <fieldset key={event.id}>
              <legend>事件 {i + 1}</legend>
              <label>
                开始方式
                <select
                  value={event.start}
                  onChange={(e) =>
                    onChange({
                      events: events.map((x) =>
                        x.id === event.id
                          ? { ...x, start: e.target.value as PanoEvent['start'] }
                          : x,
                      ),
                    })
                  }
                >
                  <option value="with">与上一项同时开始</option>
                  <option value="after">上一项结束后开始</option>
                </select>
              </label>
              <NumberField
                commitOnBlur
                label="延迟（秒）"
                value={event.delayMs / 1000}
                min={0}
                max={600}
                step={0.1}
                onChange={(v) =>
                  onChange({
                    events: events.map((x) =>
                      x.id === event.id ? { ...x, delayMs: v * 1000 } : x,
                    ),
                  })
                }
              />
              <PanoEventFields
                {...props}
                value={event}
                onChange={(value) =>
                  onChange({ events: events.map((x) => (x.id === value.id ? value : x)) })
                }
                onImport={(file, field) => props.onImport(file, event.id, field)}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  disabled={!i}
                  onClick={() => {
                    const next = [...events];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    onChange({ events: next });
                  }}
                >
                  上移
                </button>
                <button
                  disabled={i === events.length - 1}
                  onClick={() => {
                    const next = [...events];
                    [next[i + 1], next[i]] = [next[i], next[i + 1]];
                    onChange({ events: next });
                  }}
                >
                  下移
                </button>
                <button
                  onClick={() => onChange({ events: events.filter((x) => x.id !== event.id) })}
                >
                  删除
                </button>
              </div>
            </fieldset>
          ))}
          <button
            disabled={events.length >= 64}
            onClick={() =>
              onChange({
                events: [
                  ...events,
                  { id: crypto.randomUUID(), start: 'after', delayMs: 0, action: 'none', text: '' },
                ],
              })
            }
          >
            添加事件
          </button>
        </>
      )}
    </details>
  );
}
