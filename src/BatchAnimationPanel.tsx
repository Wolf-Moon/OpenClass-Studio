import {LegacyRevealProperties} from './LegacyRevealProperties';
import { useAnimationPackages } from './libraries/useAnimationPackages';
import { useState, type Dispatch } from 'react';
import { animationPresets, makeAnimation } from './animationPresets';
import { animationCore, type AnimationConfig } from './animationCore';
import {
  animationEditPatches,
  boundAnimationIds,
  type AnimationFilter,
  type AnimationProperties,
} from './animationOperations';
import { currentSlide, type EditorState, type Action } from './store';
import { NumberField } from './NumberField';
import {AnimationEffectFields} from './AnimationEffectFields';

export function BatchAnimationPanel({
  state,
  dispatch,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const packages = useAnimationPackages();
  const slide = currentSlide(state),
    objects = slide.elements.filter((e) => state.selection.includes(e.id));
  const [preset, setPreset] = useState('fade-in'),
    [filter, setFilter] = useState<AnimationFilter>('ordinary');
  const [direction,setDirection]=useState("left");
  const [duration, setDuration] = useState(1000),
    [delay, setDelay] = useState(0),
    [repeat, setRepeat] = useState(1);
  const [trigger, setTrigger] = useState<AnimationConfig['trigger']>('click');
  const [end, setEnd] = useState<AnimationConfig['end']>('hold');
  const [fields, setFields] = useState<string[]>(['duration']),
    [message, setMessage] = useState('');
  const bound = boundAnimationIds(slide);
  const matching = objects
    .flatMap((e) => e.animations ?? [])
    .filter((a) => a && (filter === 'all' || bound.has(a.id) === (filter === 'trigger')));
  const count = matching.length;
  const toggle = (field: string) =>
    setFields((v) => (v.includes(field) ? v.filter((k) => k !== field) : [...v, field]));
  function run(kind: 'add' | 'update' | 'delete') {
    try {
      if (objects.some((e) => e.locked)) throw Error('选区含锁定对象，整批未执行');
      if (kind === 'add') {
        if (
          preset.startsWith('media-') &&
          objects.some((e) => !(preset==='media-popup' && e.type==='image') && !['audio', 'video'].includes(e.type))
        )
          throw Error('媒体控制动画只能用于音乐或视频对象');
        let order =
          Math.max(
            -1,
            ...slide.elements.flatMap((e) => (e.animations ?? []).map((a) => a?.order ?? 0)),
          ) + 1;
        const pkg = packages.rows.find((r) => 'package:' + r.id === preset)?.item;
        const patches = objects.map((e) => {
          if (pkg?.kind === 'object') {
            if ((e.animations?.length ?? 0) + pkg.animations!.length > 100)
              throw Error('每个对象最多100段动画');
            const added = pkg.animations!.map((a) => {
              if (a.mediaAction && !(a.mediaAction==='popup' && e.type==='image') && !['audio', 'video'].includes(e.type))
                throw Error('媒体动画仅适用于音视频');
              if (
                a.tracks.some((t) => t.property === 'color') &&
                (!['rectangle', 'ellipse'].includes(e.type) || e.props.gradient || e.props.outline)
              )
                throw Error('部分对象不支持颜色轨道');
              return {
                ...structuredClone(a),
                id: crypto.randomUUID(),
                targetId: e.id,
                order: order++,
              };
            });
            return { id: e.id, animations: [...(e.animations ?? []), ...added] };
          }

          if (
            preset === 'color' &&
            (!['rectangle', 'ellipse'].includes(e.type) || e.props.gradient || e.props.outline)
          )
            throw Error('部分对象不支持颜色轨道，整批未添加');
          const a = {
            ...makeAnimation(preset, e.id, order++,direction),
            duration,
            delay,
            repeat,
            trigger,
            end,
          };
          animationCore.validate(a);
          return { id: e.id, animations: [...(e.animations ?? []), a] };
        });
        dispatch({ type: 'elements.patch', patches });
        setMessage(`已为${objects.length}个对象追加动画（资源包保留原有时序）`);
      } else {
        const values = { direction,duration, delay, repeat, trigger, end };
        const patch = Object.fromEntries(
          Object.entries(values).filter(([key]) => fields.includes(key)),
        ) as Partial<AnimationProperties>;
        const patches = animationEditPatches(
          slide,
          objects.map((e) => e.id),
          { kind, filter, patch },
        );
        if (patches.length) dispatch({ type: 'elements.patch', patches });
        setMessage(
          count
            ? `已${kind === 'delete' ? '删除' : '修改'}${count}个动画，可一步撤销`
            : '所选范围没有动画',
        );
      }
    } catch (e) {
      setMessage(String(e));
    }
  }
  return (
    <details className="batch-animation-panel">
      <summary>批量动画（{objects.length}个对象）</summary>
<LegacyRevealProperties items={objects} patch={patches=>dispatch({type:'elements.patch',patches})}/>
      <p>
        添加时为每个对象追加一个普通动画；修改只应用勾选的属性。顺序按页面对象顺序，单击逐个播放，同时/之后沿用普通时间线规则。
      </p>
      <label>
        批量动画预设
        <select
          aria-label="批量动画预设"
          value={preset}
          onChange={(e) => setPreset(e.target.value)}
        >
          <optgroup label="导入 / 我的动画">
            {packages.rows
              .filter((r) => r.item.kind === 'object')
              .map((r) => (
                <option key={r.id} value={'package:' + r.id}>
                  {r.item.name}
                </option>
              ))}
          </optgroup>
          {animationPresets
            .filter(
              ([id]) =>
                !id.startsWith('media-') ||
                objects.every((e) => (id==='media-popup' && e.type==='image') || ['audio', 'video'].includes(e.type)),
            )
            .map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
        </select>
      </label>
      <label>
        已有动画范围
        <select
          aria-label="已有动画范围"
          value={filter}
          onChange={(e) => setFilter(e.target.value as AnimationFilter)}
        >
          <option value="ordinary">普通动画</option>
          <option value="trigger">触发器动画</option>
          <option value="all">全部动画</option>
        </select>
      </label>
      <p>本次修改/删除匹配 {count} 个动画。删除会同步移除引用步骤，保留剩余步骤；空绑定会移除。</p>
      <label><input type="checkbox" checked={fields.includes('direction')} onChange={()=>toggle('direction')}/>批量修改方向</label>
      <select aria-label="批量动画方向" value={direction} onChange={e=>setDirection(e.target.value)}><option value="left">左</option><option value="right">右</option><option value="up">上</option><option value="down">下</option></select>
      {(['duration', 'delay', 'repeat', 'trigger', 'end'] as const).map((key, i) => (
        <label key={key}>
          <input type="checkbox" checked={fields.includes(key)} onChange={() => toggle(key)} />
          批量修改{['时长', '延迟', '重复次数', '触发方式', '结束状态'][i]}
        </label>
      ))}
      <NumberField
        label="批量动画时长 (ms)"
        value={duration}
        min={1}
        max={60000}
        onChange={setDuration}
      />
      <NumberField
        label="批量动画延迟 (ms)"
        value={delay}
        min={0}
        max={60000}
        onChange={setDelay}
      />
      <NumberField
        label="批量动画重复次数"
        value={repeat}
        min={1}
        max={100}
        onChange={(v) => setRepeat(Math.round(v))}
      />
      <label>
        批量触发方式
        <select
          aria-label="批量触发方式"
          value={trigger}
          onChange={(e) => setTrigger(e.target.value as AnimationConfig['trigger'])}
        >
          <option value="click">单击时</option>
          <option value="with">与上一动画同时</option>
          <option value="after">上一动画之后</option>
        </select>
      </label>
      <label>
        批量结束状态
        <select
          aria-label="批量结束状态"
          value={end}
          onChange={(e) => setEnd(e.target.value as AnimationConfig['end'])}
        >
          <option value="hold">保持结果</option>
          <option value="restore">恢复</option>
        </select>
      </label>
      <button onClick={() => run('add')}>为选中对象添加动画</button>
      <button onClick={() => run('update')}>应用勾选的动画属性</button>
      <button onClick={() => run('delete')}>删除所选范围动画</button>
      <AnimationEffectFields slide={slide} animations={matching} dispatch={dispatch}/>
      <p role="status">{message}</p>
    </details>
  );
}
