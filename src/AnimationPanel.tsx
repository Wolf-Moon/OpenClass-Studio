import {AnimationEffectFields} from './AnimationEffectFields';
import {LegacyRevealProperties} from './LegacyRevealProperties';
import { EffectControls } from './transitions/EffectControls';
import { effectNames, effectDefaults } from './transitions/catalog';
import { useAnimationPackages } from './libraries/useAnimationPackages';
import { customTransition } from './libraries/animations';
import { animationLabel } from './displayNames';
import { mediaEndAnimationBindings } from './mediaEnd';
import { ToolbarMenu } from './ToolbarMenu';
import { panoramaAnimationBindings } from './panorama/animationBindings';
import { textInteractionsOf, interactionHotspots } from './interactions';
import { animationEditPatches } from './animationOperations';
import { loadAnimationPresets, instantiatePreset, type UserPreset } from './animationLibrary';
import { useState, useRef, useEffect, type Dispatch } from 'react';
import { createPortal } from 'react-dom';
import { animationPresets, makeAnimation } from './animationPresets';
import {
  animationCore,
  easingNames,
  transitionNames,
  type AnimationConfig,
  type Transition,
} from './animationCore';
import { currentSlide, type EditorState, type Action } from './store';
import { NumberField } from './NumberField';
import { AnimationPreview } from './AnimationPreview';
import { previousVisibleSlide, uniqueMorphObjects } from './morph';
import { AnimationEditor } from './AnimationEditor';
import { TextAnimationFields } from './TextAnimationFields';
export function AnimationPanel({
  state,
  dispatch,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const packages = useAnimationPackages();
  const slide = currentSlide(state),
    object = slide.elements.find((e) => e.id === state.selection[0]);
  const [preset, setPreset] = useState('fade-in'),
    [direction, setDirection] = useState('left'),
    [amplitude, setAmplitude] = useState(400),
    [selected, setSelected] = useState(''),
    [advanced, setAdvanced] = useState(false),
    [preview, setPreview] = useState<'one' | 'page' | undefined>(),
    [message, setMessage] = useState('');
  const all = slide.elements.flatMap((e) => e.animations ?? []),
    list = object?.animations ?? [],
    a = list.find((a) => a?.id === selected) ?? list[0];
  const update = (next: AnimationConfig[]) => {
    if (object)
      dispatch({ type: 'elements.patch', patches: [{ id: object.id, animations: next }] });
  };
  const patch = (p: Partial<AnimationConfig>) => {
    if (a) update(list.map((x) => (x.id === a.id ? { ...x, ...p } : x)));
  };
  let userPresets: UserPreset[] = [];
  let libraryError = '';
  try {
    userPresets = loadAnimationPresets();
  } catch (e) {
    libraryError = String(e);
  }
  const add = (blank = false) => {
    if (!object) return;
    const pack = blank ? undefined : packages.rows.find((r) => 'package:' + r.id === preset)?.item;
    if (pack?.kind === 'object') {
      if (object.type !== 'text' && pack.animations?.some(a=>a.textEffect)) {
        setMessage('文字动画需要选中文本框');
        return;
      }
      if (object.locked || list.length + (pack.animations?.length ?? 0) > 100) {
        setMessage('对象已锁定或动画超过100段');
        return;
      }
      if (
        pack.animations!.some((a) => a.mediaAction && !(a.mediaAction==='popup' && object.type==='image')) &&
        !['audio', 'video'].includes(object.type)
      ) {
        setMessage('媒体动画仅适用于音视频');
        return;
      }
      if (!colorOK && pack.animations!.some((a) => a.tracks.some((t) => t.property === 'color'))) {
        setMessage('当前对象不支持颜色轨道');
        return;
      }
      let order = Math.max(-1, ...all.map((a) => a.order)) + 1;
      const added = pack.animations!.map((a) => ({
        ...structuredClone(a),
        id: crypto.randomUUID(),
        targetId: object.id,
        order: order++,
      }));
      update([...list, ...added]);
      setSelected(added[0].id);
      return;
    }
    const user = userPresets.find((p) => 'user:' + p.id === preset);
    const next =
      !blank && user
        ? instantiatePreset(user, object.id, Math.max(-1, ...all.map((a) => a?.order ?? 0)) + 1)
        : makeAnimation(
            blank ? 'custom' : preset,
            object.id,
            Math.max(-1, ...all.map((a) => a?.order ?? 0)) + 1,
            direction,
            amplitude,
          );
    if (next.mediaAction && !(next.mediaAction==='popup' && object.type==='image') && !['audio', 'video'].includes(object.type)) return;
    if(next.textEffect && object.type!=='text'){setMessage('文字动画需要选中文本框');return;}
    update([...list, next]);
    setSelected(next.id);
  };
  if (!object) return null;
  try {
    list.forEach((x) => animationCore.validate(x));
  } catch (e) {
    return <p role="alert">动画配置无法识别，原数据保留：{String(e)}</p>;
  }
  const triggered = slide.elements
    .flatMap((e) => [
      ...textInteractionsOf(e),
      ...panoramaAnimationBindings(e),
      ...mediaEndAnimationBindings(e),
    ])
    .filter((b) => b.mode === 'animation' && b.targetId === object.id);
  const triggeredIds = new Set(
    triggered.flatMap(
      (b) =>
        b.animationIds ?? [
          b.animationId!,
          ...(b.alternateAnimationId ? [b.alternateAnimationId] : []),
        ],
    ),
  );
  const colorOK =
    ['rectangle', 'ellipse'].includes(object.type) &&
    !object.props.gradient &&
    !object.props.outline;
  return (
    <details className="animation-panel">
      <summary>对象动画</summary>
      <LegacyRevealProperties items={[object]} patch={patches=>dispatch({type:'elements.patch',patches})}/>
      {triggered.length > 0 && (
        <p>
          已绑定的动画由点击触发器控制，其余动画保留普通播放顺序。触发绑定：
          {triggered
            .map(
              (b) =>
                `“${b.word ?? (b.hotspotId ? (interactionHotspots(state.project, object).find((h) => h.id === b.hotspotId)?.label ?? '热点') : '整个对象')}” → ${(b.animationIds ?? [b.animationId]).map((id) => list.find((a) => a.id === id)?.name ?? '动画已删除或停用').join(' → ')}`,
            )
            .join('；')}
          。普通动画的“同时/之后”只参照普通动画序列。
        </p>
      )}
      {packages.error && <p role="alert">动画库读取失败：{packages.error}</p>}
      {libraryError && <p role="alert">本地预设库无法读取，数据保留：{libraryError}</p>}
      <label>
        内置动画
        <select aria-label="内置动画" value={preset} onChange={(e) => setPreset(e.target.value)}>
          {(['enter', 'emphasis', 'exit', 'path'] as const).map((c, i) => (
            <optgroup key={c} label={['进入', '强调', '退出', '动作路径'][i]}>
              {animationPresets
                .filter(
                  (p) =>
                    p[2] === c &&
                    (!p[0].startsWith('media-') || (p[0]==='media-popup' && object.type==='image') || ['audio', 'video'].includes(object.type)),
                )
                .map((p) => (
                  <option key={p[0]} value={p[0]} disabled={p[0] === 'color' && !colorOK}>
                    {p[1]}
                  </option>
                ))}
            </optgroup>
          ))}
          {(['imported', 'mine'] as const).map((source) => (
            <optgroup key={source} label={source === 'mine' ? '我的动画' : '导入动画'}>
              {packages.rows
                .filter((r) => r.source === source && r.item.kind === 'object')
                .map((r) => (
                  <option key={r.id} value={'package:' + r.id}>
                    {r.item.name}
                  </option>
                ))}
            </optgroup>
          ))}
          <optgroup label="自定义（本机）">
            {userPresets.map((p) => (
              <option
                key={p.id}
                value={'user:' + p.id}
                disabled={!colorOK && p.animation.tracks.some((t) => t.property === 'color')}
              >
                {p.name}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      {object.type==='text' && <TextAnimationFields object={object} order={Math.max(-1,...all.map(a=>a.order))+1} onAdd={next=>{update([...list,next]);setSelected(next.id);}}/>}
      <label>
        新建动画方向
        <select
          aria-label="动画方向"
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
        >
          {['left', 'right', 'up', 'down'].map((v, i) => (
            <option key={v} value={v}>
              {['左', '右', '上', '下'][i]}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label="动画幅度 (px)"
        value={amplitude}
        min={1}
        max={5000}
        onChange={setAmplitude}
      />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button onClick={() => add()}>添加动画</button>
        {a && (
          <>
            {' '}
            {a.category === 'path' && (
              <button onClick={() => setAdvanced(true)}>编辑运动路径</button>
            )}
            <ToolbarMenu label="动画操作">
              <button
                disabled={!!a.mediaAction || !animationPresets.some((p) => p[0] === a.presetId)}
                onClick={() => {
                  const p = makeAnimation(
                    a.presetId ?? preset,
                    a.targetId,
                    a.order,
                    direction,
                    amplitude,
                  );
                  patch({ tracks: p.tracks, direction });
                }}
              >
                用方向/幅度重新生成轨道
              </button>
              <button disabled={!!a.mediaAction || !!a.textEffect} onClick={() => setAdvanced(true)}>
                高级编辑
              </button>
              <button onClick={() => setPreview('one')}>预览当前动画</button>
            </ToolbarMenu>{' '}
            <button
              onClick={() => {
                try {
                  dispatch({
                    type: 'elements.patch',
                    patches: animationEditPatches(slide, [object.id], {
                      kind: 'delete',
                      animationId: a.id,
                    }),
                  });
                } catch (error) {
                  setMessage(String(error));
                }
              }}
            >
              删除动画
            </button>
          </>
        )}
      </div>
      <ToolbarMenu label="新建动画选项">
        <button onClick={() => add(true)}>从零创建动画</button>
      </ToolbarMenu>
      {[false, true].map((isTrigger) => (
        <section key={String(isTrigger)} aria-label={isTrigger ? '触发器动画列表' : '普通动画列表'}>
          <h4>{isTrigger ? '触发器动画' : '普通动画（单击 / 同时 / 之后）'}</h4>
          <ol>
            {[...list]
              .filter((x) => triggeredIds.has(x.id) === isTrigger)
              .sort((a, b) => a.order - b.order)
              .map((x) => (
                <li key={x.id}>
                  <button aria-pressed={x.id === a?.id} onClick={() => setSelected(x.id)}>
                    {x.order + 1}. {animationLabel(x, list)}
                  </button>
                </li>
              ))}
          </ol>
        </section>
      ))}
      {a && (
        <>
          <AnimationEffectFields slide={slide} animations={[a]} dispatch={dispatch}/>
          <label>
            动画名称
            <input
              aria-label="动画名称"
              value={a.name}
              maxLength={100}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
          <NumberField
            label="动画时长 (ms)"
            value={a.duration}
            min={1}
            max={60000}
            onChange={(duration) => patch({ duration })}
          />
          <NumberField
            label="动画延迟 (ms)"
            value={a.delay}
            min={0}
            max={60000}
            onChange={(delay) => patch({ delay })}
          />
          {!a.mediaAction && (
            <label>
              <input
                type="checkbox"
                checked={!!a.autoReverse}
                onChange={(e) => patch({ autoReverse: e.target.checked })}
              />
              播放后自动反向
            </label>
          )}
          {object?.type === 'text' && !a.textEffect && (
            <label>
              动画目标段落
              <select
                aria-label="动画目标段落"
                value={a.textParagraph ?? ''}
                onChange={(e) =>
                  patch({
                    textParagraph: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
              >
                <option value="">整个文本框</option>
                {(
                  object.props.paragraphs ??
                  (object.props.text ?? '').split('\n').map((text) => ({ text }))
                ).map((p, i) => (
                  <option key={i} value={i}>
                    第 {i + 1} 段：{p.text.slice(0, 20)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!a.mediaAction && (
            <label>
              <input
                type="checkbox"
                checked={!!a.repeatForever}
                onChange={(e) => patch({ repeatForever: e.target.checked })}
              />
              无限重复
            </label>
          )}
          {a.repeatForever && (
            <small>
              主序列：下次单击结束循环；子序列：重启或离页时结束。不能在无限循环后使用“之后”。
            </small>
          )}
          {!a.repeatForever && (
            <NumberField
              label="动画重复次数"
              value={a.repeat}
              min={1}
              max={100}
              onChange={(repeat) => patch({ repeat: Math.round(repeat) })}
            />
          )}
          <NumberField
            label="全页动画顺序"
            commitOnBlur
            value={a.order + 1}
            min={1}
            max={10000}
            onChange={(order) => patch({ order: order - 1 })}
          />
          <label>
            触发方式
            <select
              aria-label="触发方式"
              disabled={triggeredIds.has(a.id)}
              value={a.trigger}
              onChange={(e) => patch({ trigger: e.target.value as AnimationConfig['trigger'] })}
            >
              <option value="click">单击时</option>
              <option value="with">与上一动画同时</option>
              <option value="after">上一动画之后</option>
            </select>
          </label>
          <label>
            整体缓动
            <select
              aria-label="整体缓动"
              disabled={!a.tracks.length}
              value=""
              onChange={(e) =>
                patch({
                  tracks: a.tracks.map((t) => ({
                    ...t,
                    keys: t.keys.map((k) => ({
                      ...k,
                      easing: { type: 'preset', name: e.target.value },
                    })),
                  })),
                })
              }
            >
              <option value="">选择后应用所有区间</option>
              {easingNames.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={a.enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
            />
            启用动画
          </label>
        </>
      )}
      <ToolbarMenu label="播放与检查">
        <button onClick={() => setPreview('page')}>预览本页全部动画</button>
        <button
          onClick={() => {
            const errors: string[] = [];
            animationCore.schedule(all, (s) => errors.push(s));
            setMessage(errors.join('；') || '动画调度检查通过');
          }}
        >
          检查动画冲突
        </button>
      </ToolbarMenu>
      <p role="status">{message}</p>
      {preview &&
        createPortal(
          <AnimationDialog onClose={() => setPreview(undefined)}>
            <button onClick={() => setPreview(undefined)}>关闭动画预览</button>
            <AnimationPreview
              project={state.project}
              slideId={slide.id}
              animation={preview === 'one' ? a : undefined}
            />
          </AnimationDialog>,
          document.body,
        )}
      {advanced &&
        a &&
        createPortal(
          <AnimationEditor
            key={a.id}
            animation={a}
            project={state.project}
            slideId={slide.id}
            onClose={() => setAdvanced(false)}
            onApply={(next) => {
              if (!colorOK && next.tracks.some((t) => t.property === 'color')) {
                setMessage('当前对象不支持颜色轨道');
                return;
              }
              patch(next);
              setAdvanced(false);
            }}
          />,
          document.body,
        )}
    </details>
  );
}
export function TransitionControls({
  state,
  dispatch,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const [show, setShow] = useState(false);
  const packages = useAnimationPackages();
  const slide = currentSlide(state),
    t = slide.transition ?? { type: 'none', duration: 300 };
  const previous = t.type === 'morph' ? previousVisibleSlide(state.project, slide.id) : undefined;
  const sources = uniqueMorphObjects(previous);
  const pairs = previous ? Array.from(uniqueMorphObjects(slide)).filter(
    ([key, item]) => item && sources.get(key)?.type === item.type,
  ).length : 0;
  const patch = (p: Partial<Transition>) =>
    dispatch({ type: 'slide.patch', patch: { transition: { ...t, ...p } } });
  return (
    <>
      <button disabled={t.type === 'morph' && !previous} onClick={() => setShow(true)}>预览切换</button>
      {show &&
        createPortal(
          <AnimationDialog onClose={() => setShow(false)}>
            <button onClick={() => setShow(false)}>关闭切换预览</button>
            <AnimationPreview project={state.project} slideId={slide.id} transition />
          </AnimationDialog>,
          document.body,
        )}
      <label>
        页面切换
        <select
          aria-label="页面切换"
          value={
            packages.rows.find(
              (r) =>
                r.item.kind === 'transition' &&
                JSON.stringify(r.item.transition) === JSON.stringify(t),
            )
              ? 'package:' +
                packages.rows.find(
                  (r) =>
                    r.item.kind === 'transition' &&
                    JSON.stringify(r.item.transition) === JSON.stringify(t),
                )!.id
              : t.type === 'effect'
                ? 'effect:' + t.effect?.kind
                : t.type
          }
          onChange={(e) => {
            const pack = packages.rows.find((r) => 'package:' + r.id === e.target.value)?.item;
            if (pack?.transition)
              dispatch({
                type: 'slide.patch',
                patch: { transition: structuredClone(pack.transition) },
              });
            else if (e.target.value === 'morph')
              patch({ type: 'morph', duration: slide.transition && t.type !== 'none' ? t.duration : 1000,
                easing: t.easing ?? { type: 'preset', name: 'ease-in-out' } });
            else
              patch(
                e.target.value.startsWith('effect:')
                  ? {
                      type: 'effect',
                      effect: effectDefaults(e.target.value.slice(7) as keyof typeof effectNames),
                    }
                  : e.target.value === 'custom'
                    ? customTransition()
                    : { type: e.target.value as Transition['type'] },
              );
          }}
        >
          {(['imported', 'mine'] as const).map((source) => (
            <optgroup key={source} label={source === 'mine' ? '我的动画' : '导入动画'}>
              {packages.rows
                .filter((r) => r.source === source && r.item.kind === 'transition')
                .map((r) => (
                  <option key={r.id} value={'package:' + r.id}>
                    {r.item.name}
                  </option>
                ))}
            </optgroup>
          ))}
          {Object.entries(effectNames).map(([id, name]) => (
            <option key={id} value={'effect:' + id}>
              {name}
            </option>
          ))}
          {Object.entries(transitionNames)
            .filter(([id]) => id !== 'effect')
            .map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </select>
      </label>
      {t.type === 'morph' && <p className="hint">
        {previous ? `与上一可见页「${previous.name}」匹配 ${pairs} 个对象。` : '首张可见页没有前页可供预览。'}
        复制幻灯片后移动、缩放或旋转对象即可。也可选中对象，在“位置与尺寸”中关联上一页对象。未匹配的内容淡入淡出。
      </p>}
      {t.type === 'effect' && t.effect && (
        <EffectControls value={t.effect} onChange={(effect) => patch({ effect })} />
      )}
      {t.type !== 'none' && (
        <>
          <NumberField
            label="切换时长 (ms)"
            min={100}
            max={10000}
            value={t.duration}
            onChange={(duration) => patch({ duration })}
          />
          {t.type !== 'effect' && (
            <>
              {t.type !== 'morph' && <label>
                切换方向
                <select
                  aria-label="切换方向"
                  value={t.direction ?? 'left'}
                  onChange={(e) => patch({ direction: e.target.value as Transition['direction'] })}
                >
                  {['left', 'right', 'up', 'down'].map((d, i) => (
                    <option key={d} value={d}>
                      {['左', '右', '上', '下'][i]}
                    </option>
                  ))}
                </select>
              </label>}
              <label>
                切换缓动
                <select
                  value={t.easing?.type === 'preset' ? t.easing.name : 'linear'}
                  onChange={(e) => patch({ easing: { type: 'preset', name: e.target.value } })}
                >
                  {easingNames.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <button onClick={() => patch({ type: 'none' })}>清除切换</button>
        </>
      )}
    </>
  );
}

function AnimationDialog({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="animation-modal"
      aria-label="动画播放预览"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </dialog>
  );
}
