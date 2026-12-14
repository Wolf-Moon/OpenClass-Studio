import { useState } from 'react';
import { NumberField } from '../NumberField';
import type { PanoCue, PanoTimeline, PanoScene } from './model';
import '../animationTimeline.css';

const labels: Record<PanoCue['effect'], string> = {
  fadeIn: '淡入',
  fadeOut: '淡出',
  wipeIn: '擦除进入',
  wipeOut: '擦除退出',
  accent: '描边发光',
  dim: '降低不透明度',
  restore: '恢复外观',
  sequence: '播放另一条时间轴',
};
export function TimelineSelect({
  scene,
  value,
  change,
}: {
  scene: PanoScene;
  value?: string;
  change: (id: string) => void;
}) {
  return (
    <label>
      目标时间轴
      <select value={value ?? ''} onChange={(e) => change(e.target.value)}>
        <option value="">请选择</option>
        {scene.timelines?.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function PanoTimelines({
  scene,
  change,
  preview,
}: {
  scene: PanoScene;
  change: (v: PanoTimeline[]) => void;
  preview: (id: string) => void;
}) {
  const [selected, select] = useState(''),
    lines = scene.timelines ?? [],
    line = lines.find((t) => t.id === selected) ?? lines[0];
  const update = (patch: Partial<PanoTimeline>) =>
    change(lines.map((t) => (t === line ? { ...t, ...patch } : t)));
  const patchCue = (cue: PanoCue, patch: Partial<PanoCue>) =>
    update({ cues: line.cues.map((c) => (c === cue ? { ...c, ...patch } : c)) });
  const others = lines.filter((t) => t !== line);
  function duration(c: PanoCue, seen: string[] = []): number {
    if (c.effect !== 'sequence') return c.duration;
    const sub = lines.find((t) => t.id === c.targetId);
    return !sub || seen.includes(sub.id)
      ? 0
      : Math.max(0, ...sub.cues.map((child) => child.at + duration(child, [...seen, sub.id])));
  }
  const range = Math.max(1000, ...(line?.cues ?? []).map((c) => c.at + duration(c)));
  return (
    <details className="oc-timeline">
      <summary>场景动画时间轴</summary>
      <button
        disabled={lines.length >= 32}
        onClick={() => {
          const id = crypto.randomUUID();
          change([...lines, { id, name: '时间轴 ' + (lines.length + 1), cues: [] }]);
          select(id);
        }}
      >
        新建时间轴
      </button>
      {line && (
        <>
          <TimelineSelect scene={scene} value={line.id} change={select} />
          <label>
            时间轴名称
            <input
              key={line.id + line.name}
              defaultValue={line.name}
              maxLength={120}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== line.name) update({ name });
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!line.onEnter}
              onChange={(e) => update({ onEnter: e.target.checked })}
            />
            进入场景时播放
          </label>
          <div>
            <button disabled={!line.cues.length} onClick={() => preview(line.id)}>
              试播时间轴
            </button>
            <button onClick={() => change(lines.filter((t) => t !== line))}>删除时间轴</button>
          </div>
          <div className="oc-time-ruler">
            <span>0 秒</span>
            <span>{range / 1000} 秒</span>
          </div>
          {line.cues.map((c, i) => {
            const targets = c.effect === 'sequence' ? others : scene.hotspots;
            return (
              <fieldset key={c.id}>
                <legend>
                  {i + 1} · {targets.find((t) => t.id === c.targetId)?.name}
                </legend>
                <div className="oc-time-track">
                  <button
                    type="button"
                    className="oc-time-bar"
                    aria-label={'调整第 ' + (i + 1) + ' 项开始时间'}
                    style={{
                      left: (100 * c.at) / range + '%',
                      width: Math.max(1, (100 * duration(c)) / range) + '%',
                    }}
                    onPointerDown={(e) => {
                      const bar = e.currentTarget,
                        x = e.clientX,
                        width = bar.parentElement!.clientWidth;
                      bar.setPointerCapture(e.pointerId);
                      const clear = () => {
                        bar.style.translate = '';
                        bar.onpointermove = bar.onpointerup = bar.onpointercancel = null;
                      };
                      bar.onpointermove = (p) => {
                        bar.style.translate =
                          Math.max((-c.at / range) * width, p.clientX - x) + 'px 0';
                      };
                      bar.onpointercancel = clear;
                      bar.onpointerup = (p) => {
                        clear();
                        patchCue(c, {
                          at: Math.min(
                            600000,
                            Math.max(
                              0,
                              Math.round((c.at + ((p.clientX - x) / width) * range) / 50) * 50,
                            ),
                          ),
                        });
                      };
                    }}
                  >
                    {labels[c.effect]}
                  </button>
                </div>
                <label>
                  效果
                  <select
                    value={c.effect}
                    onChange={(e) => {
                      const effect = e.target.value as PanoCue['effect'];
                      const targetId =
                        effect === 'sequence'
                          ? others[0].id
                          : c.effect === 'sequence'
                            ? scene.hotspots[0].id
                            : c.targetId;
                      patchCue(c, { effect, targetId });
                    }}
                  >
                    {Object.entries(labels).map(([v, t]) => (
                      <option
                        key={v}
                        value={v}
                        disabled={v === 'sequence' ? !others.length : !scene.hotspots.length}
                      >
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {c.effect === 'sequence' ? '播放时间轴' : '目标热点或装饰素材'}
                  <select
                    value={c.targetId}
                    onChange={(e) => patchCue(c, { targetId: e.target.value })}
                  >
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberField
                  commitOnBlur
                  label="开始（秒）"
                  value={c.at / 1000}
                  min={0}
                  max={600}
                  step={0.1}
                  onChange={(v) => patchCue(c, { at: Math.round(v * 1000) })}
                />
                {c.effect !== 'sequence' && (
                  <NumberField
                    commitOnBlur
                    label="持续（秒）"
                    value={c.duration / 1000}
                    min={0}
                    max={60}
                    step={0.1}
                    onChange={(v) => patchCue(c, { duration: Math.round(v * 1000) })}
                  />
                )}
                {c.effect === 'accent' && (
                  <label>
                    描边颜色
                    <input
                      type="color"
                      value={c.color ?? '#ffd54f'}
                      onChange={(e) => patchCue(c, { color: e.target.value })}
                    />
                  </label>
                )}
                <button onClick={() => update({ cues: line.cues.filter((x) => x !== c) })}>
                  移除此项
                </button>
              </fieldset>
            );
          })}
          <button
            disabled={line.cues.length >= 64 || (!scene.hotspots.length && !others.length)}
            onClick={() =>
              update({
                cues: [
                  ...line.cues,
                  {
                    id: crypto.randomUUID(),
                    effect: scene.hotspots.length ? 'fadeIn' : 'sequence',
                    targetId: (scene.hotspots[0] ?? others[0]).id,
                    at: Math.min(600000, Math.max(0, ...line.cues.map((c) => c.at + duration(c)))),
                    duration: 800,
                  },
                ],
              })
            }
          >
            添加时间轴动作
          </button>
        </>
      )}
    </details>
  );
}
