import { objectLabel, animationLabel } from './displayNames';
import { useState, useEffect } from 'react';
import type { CanvasElement, Project, TextInteraction } from './model';
import type { Patch } from './store';
import {
  interactionProblem,
  textInteractionsOf,
  unifyTextInteractions,
  interactionHotspots,
} from './interactions';
export function ClickInteractionProperties({
  element,
  project,
  patch,
}: {
  element: CanvasElement;
  project: Project;
  patch: (p: Patch[]) => void;
}) {
  const [error, setError] = useState(''),
    [index, setIndex] = useState(0),
    [draftWord, setDraftWord] = useState(''),
    [draftHotspot, setDraftHotspot] = useState('');
  const slide = project.slides.find((s) => s.elements.some((e) => e.id === element.id))!;
  const list = textInteractionsOf(element),
    b = list[index];
  const hotspots = interactionHotspots(project, element);
  const target = slide.elements.find((e) => e.id === b?.targetId);
  useEffect(() => {
    if (index > list.length) setIndex(list.length);
  }, [index, list.length]);
  const commit = (next: TextInteraction[]) => {
    const candidate = unifyTextInteractions(
      {
        ...slide,
        elements: slide.elements.map((e) =>
          e.id === element.id
            ? { ...e, clickBehavior: undefined, textInteractions: next.length ? next : undefined }
            : e,
        ),
      },
      new Set(next.map((b) => b.targetId)),
    );
    const patches: Patch[] = [];
    for (const e of candidate.elements) {
      if (e === slide.elements.find((t) => t.id === e.id)) continue;
      if (e.locked) {
        setError('统一动画触发器需要先解锁相关对象');
        return;
      }
      const problem = interactionProblem(e, candidate, project);
      if (problem) {
        setError(problem);
        return;
      }
      patches.push({
        id: e.id,
        clickBehavior: e.clickBehavior,
        textInteractions: e.textInteractions,
        animations: e.animations,
      });
    }
    setError('');
    patch(patches);
  };
  const update = (value: TextInteraction) => {
    const next = [...list];
    next[index] = value;
    commit(next);
  };
  return (
    <fieldset>
      <legend>点击动画序列</legend>
      <p>
        统一使用动画触发器。点击指定词语播放目标动画；没有动画的目标会自动创建“出现”。仅已绑定的动画由触发器控制，未绑定动画仍按普通时间线播放。
      </p>
      {list.length > 0 && (
        <>
          <label>
            正在编辑交互
            <select
              aria-label="正在编辑交互"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {list.map((r, i) => (
                <option key={i} value={i}>
                  {i + 1}.{' '}
                  {r.word ?? hotspots.find((h) => h.id === r.hotspotId)?.label ?? '整个对象'}
                </option>
              ))}
              {index === list.length && <option value={index}>新增交互</option>}
            </select>
          </label>
          <button
            onClick={() => {
              setIndex(list.length);
              setDraftWord('');
            }}
          >
            {element.type === 'text' ? '添加词语交互' : '添加热点交互'}
          </button>
        </>
      )}
      {element.type === 'component' && (
        <label>
          触发热点
          <select
            aria-label="触发热点"
            value={b?.hotspotId ?? (draftHotspot || hotspots[0]?.id || '')}
            onChange={(e) =>
              b ? update({ ...b, hotspotId: e.target.value }) : setDraftHotspot(e.target.value)
            }
          >
            {hotspots.map((h) => (
              <option key={h.id} value={h.id}>
                {h.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!b && element.type === 'text' && (
        <label>
          新增触发词语
          <input
            aria-label="新增触发词语"
            value={draftWord}
            onChange={(e) => setDraftWord(e.target.value)}
            placeholder="先填词语，再选择目标"
          />
        </label>
      )}
      <label>
        点击交互目标
        <select
          aria-label="点击交互目标"
          value={b?.targetId ?? ''}
          onChange={(e) => {
            if (!e.target.value) {
              commit(list.filter((_, i) => i !== index));
              setIndex(0);
              return;
            }
            const a = slide.elements
              .find((t) => t.id === e.target.value)
              ?.animations?.find((a) => a.enabled);
            update({
              version: 1,
              targetId: e.target.value,
              mode: a ? 'animation' : 'show',
              initialHidden: !a,
              animationId: a?.id,
              ...(element.type === 'text' ? { word: b?.word ?? (draftWord || undefined) } : {}),
              ...(element.type === 'component'
                ? { hotspotId: b?.hotspotId ?? (draftHotspot || hotspots[0]?.id) }
                : {}),
              occurrence: b?.occurrence ?? 1,
            });
          }}
        >
          <option value="">无</option>
          {slide.elements
            .filter((e) => e.id !== element.id && e.type !== 'component')
            .map((e) => (
              <option key={e.id} value={e.id}>
                {objectLabel(e, slide.elements)}
              </option>
            ))}
        </select>
      </label>
      {b && (
        <>
          {b.mode !== 'animation' && <button onClick={() => commit(list)}>统一为动画触发器</button>}
          {element.type === 'text' && (
            <>
              <label>
                触发词语
                <input
                  aria-label="触发词语"
                  key={element.id + ':' + b.word}
                  defaultValue={b.word ?? ''}
                  maxLength={200}
                  onBlur={(e) => {
                    if (e.target.value !== (b.word ?? ''))
                      update({ ...b, word: e.target.value || undefined, occurrence: 1 });
                  }}
                />
              </label>
              <label>
                词语出现次数
                <input
                  aria-label="词语出现次数"
                  key={element.id + ':' + b.occurrence}
                  type="number"
                  min={1}
                  max={1000}
                  defaultValue={b.occurrence ?? 1}
                  onBlur={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isInteger(n) && n >= 1 && n <= 1000) {
                      if (n !== (b.occurrence ?? 1)) update({ ...b, occurrence: n });
                    } else setError('出现次数需要1–1000的整数');
                  }}
                />
              </label>
            </>
          )}
          {b.mode === 'animation' && (
            <>
              <label>
                交互效果
                <select aria-label="交互效果" value="animation" disabled>
                  <option value="animation">播放目标动画（触发器）</option>
                </select>
              </label>
              {(
                b.animationIds ?? [
                  b.animationId!,
                  ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
                ]
              ).map((id, step, ids) => {
                const change = (next: string[]) =>
                  update({
                    ...b,
                    animationId: next[0],
                    alternateAnimationId: undefined,
                    animationIds: next,
                    completion: b.completion ?? 'restart',
                  });
                return (
                  <div key={step} className="trigger-step-row">
                    <label>
                      第 {step + 1} 次点击
                      <select
                        aria-label={step === 0 ? '触发动画' : `第${step + 1}步动画`}
                        value={id}
                        onChange={(e) =>
                          change(ids.map((v, i) => (i === step ? e.target.value : v)))
                        }
                      >
                        {target?.animations
                          ?.filter((a) => a.enabled)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {animationLabel(a, target.animations!)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      aria-label={`上移步骤${step + 1}`}
                      disabled={step === 0}
                      onClick={() => {
                        const next = [...ids];
                        [next[step - 1], next[step]] = [next[step], next[step - 1]];
                        change(next);
                      }}
                    >
                      上移
                    </button>
                    <button
                      aria-label={`下移步骤${step + 1}`}
                      disabled={step === ids.length - 1}
                      onClick={() => {
                        const next = [...ids];
                        [next[step + 1], next[step]] = [next[step], next[step + 1]];
                        change(next);
                      }}
                    >
                      下移
                    </button>
                    <button
                      aria-label={`删除步骤${step + 1}`}
                      disabled={ids.length === 1}
                      onClick={() => change(ids.filter((_, i) => i !== step))}
                    >
                      删除
                    </button>
                  </div>
                );
              })}
              <button
                disabled={(b.animationIds?.length ?? (b.alternateAnimationId ? 2 : 1)) >= 32}
                onClick={() => {
                  const ids = b.animationIds ?? [
                    b.animationId!,
                    ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
                  ];
                  update({
                    ...b,
                    animationIds: [...ids, ids.at(-1)!],
                    alternateAnimationId: undefined,
                    completion: b.completion ?? 'stop',
                  });
                }}
              >
                添加动画步骤
              </button>
              <label>
                序列完成后
                <select
                  aria-label="序列完成后"
                  value={b.completion ?? 'restart'}
                  onChange={(e) =>
                    update({
                      ...b,
                      animationIds: b.animationIds ?? [
                        b.animationId!,
                        ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
                      ],
                      alternateAnimationId: undefined,
                      completion: e.target.value as 'stop' | 'restart',
                    })
                  }
                >
                  <option value="stop">无动作</option>
                  <option value="restart">从头开始序列</option>
                </select>
              </label>
              <p>
                每次点击播放一步；播放中重复点击忽略。返回页面后序列复位。热点绑定后替代其原弹出或跳转动作。
              </p>
            </>
          )}
          <p>在目标的“对象动画”中添加预设或修改关键帧、方向和时长，然后在这里选择。</p>
        </>
      )}
      {(error || interactionProblem(element, slide, project)) && (
        <p role="alert">{error || interactionProblem(element, slide, project)}</p>
      )}
    </fieldset>
  );
}
