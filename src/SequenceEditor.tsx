import {AnimationTimeline} from './AnimationTimeline';
import { allEventActions } from './mediaEnd';
import { useState } from 'react';
import type { Slide } from './model';
import { boundAnimationIds } from './animationOperations';
import {
  reference,
  validateSequences,
  type SequenceSet,
  type AnimationReference,
} from './sequences';
import { objectLabel, animationLabel } from './displayNames';
export function SequenceEditor({
  slide,
  selected,
  onDefinitionDelay,
  onChange,
}: {
  slide: Slide;
  selected: string[];
  onDefinitionDelay:(id:string,delay:number)=>void;
  onChange: (v: SequenceSet) => void;
}) {
  const [tab, setTab] = useState('main'),
    [error, setError] = useState('');
  const all = slide.elements
    .flatMap((e) => (e.animations ?? []).map((a) => ({ e, a })))
    .sort((x, y) => x.a.order - y.a.order);
  const bound = boundAnimationIds(slide);
  const value: SequenceSet = slide.sequences ?? {
    version: 1,
    main: all.filter((x) => !bound.has(x.a.id)).map(({a})=>({id:a.id,animationId:a.id,trigger:a.trigger,delay:a.delay,duration:a.duration})),
    sub: [],
  };
  const seq = value.sub.find((s) => s.id === tab),
    entries = tab === 'main' ? value.main : (seq?.entries ?? []);
  function commit(v: SequenceSet) {
    try {
      validateSequences(v, slide);
      onChange(v);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }
  function update(next: AnimationReference[]) {
    commit(
      tab === 'main'
        ? { ...value, main: next }
        : { ...value, sub: value.sub.map((s) => (s.id === tab ? { ...s, entries: next } : s)) },
    );
  }
  return (
    <section className="sequence-editor" aria-label="序列引用编辑器">
      <h3>序列与独立时序</h3>
      <p>
        下方全部动画表编辑效果定义；此处编辑序列引用。引用不会改变其他序列。子序列一经触发会自动执行。
      </p>
      <div className="sequence-controls">
        <div role="tablist">
          <button role="tab" aria-selected={tab === 'main'} onClick={() => setTab('main')}>
            主要序列
          </button>
          {value.sub.map((s) => (
            <button role="tab" aria-selected={tab === s.id} key={s.id} onClick={() => setTab(s.id)}>
              {s.name}
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            const id = crypto.randomUUID();
            commit({
              ...value,
              sub: [
                ...value.sub,
                { id, name: '子序列 ' + (value.sub.length + 1), entries: [], conflict: 'ignore' },
              ],
            });
            setTab(id);
          }}
        >
          新建子序列
        </button>
      </div>
      <AnimationTimeline entries={entries} all={all} main={tab==='main'} onDelay={(index,delay)=>{
        const next=entries.map((entry,i)=>i===index?{...entry,delay}:entry);
        if(slide.sequences) update(next);
        else {
          try{validateSequences({...value,main:next},slide);onDefinitionDelay(entries[index].animationId,delay);setError('');}
          catch(e){setError(String(e));}
        }
      }}/>
      {seq && (
        <>
          <button
            onClick={() => {
              if (
                slide.elements.some((e) =>
                  allEventActions(e).some((a) => a.type === 'sequence' && a.sequenceId === seq.id),
                )
              ) {
                setError('此子序列仍被事件引用，请先修改对应事件');
                return;
              }
              commit({ ...value, sub: value.sub.filter((s) => s.id !== seq.id) });
              setTab('main');
            }}
          >
            删除子序列
          </button>
          <div className="sequence-meta">
            <label>
              序列名称
              <input
                value={seq.name}
                onChange={(e) =>
                  commit({
                    ...value,
                    sub: value.sub.map((s) => (s.id === tab ? { ...s, name: e.target.value } : s)),
                  })
                }
              />
            </label>
            <label>
              重复触发
              <select
                value={seq.conflict}
                onChange={(e) =>
                  commit({
                    ...value,
                    sub: value.sub.map((s) =>
                      s.id === tab ? { ...s, conflict: e.target.value as typeof s.conflict } : s,
                    ),
                  })
                }
              >
                <option value="ignore">运行时忽略</option>
                <option value="restart">从头重启</option>
                <option value="queue">排队（最多32次）</option>
              </select>
            </label>
          </div>
        </>
      )}
      <button
        disabled={!selected.length}
        onClick={() =>
          update([
            ...entries,
            ...all
              .filter((x) => selected.includes(x.a.id))
              .map((x) => ({
                ...reference(x.a),
                trigger: tab === 'main' ? x.a.trigger : ('after' as const),
              })),
          ])
        }
      >
        引用所选动画
      </button>
      {seq && (
        <button
          disabled={!selected.length}
          onClick={() => {
            const added = all
              .filter((x) => selected.includes(x.a.id))
              .map((x) => ({ ...reference(x.a), trigger: 'after' as const }));
            commit({
              ...value,
              main: value.main.filter((r) => !selected.includes(r.animationId)),
              sub: value.sub.map((s) =>
                s.id === tab ? { ...s, entries: [...s.entries, ...added] } : s,
              ),
            });
          }}
        >
          将所选移出主要序列并加入此序列
        </button>
      )}
      {entries.map((r, i) => {
        const item = all.find((x) => x.a.id === r.animationId);
        return (
          <div
            key={r.id}
            className="sequence-reference-row"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/openclass-sequence'))
                e.preventDefault();
            }}
            onDrop={(e) => {
              const id = e.dataTransfer.getData('application/openclass-sequence');
              const from = entries.findIndex((x) => x.id === id);
              if (from < 0 || from === i) return;
              e.preventDefault();
              const next = [...entries];
              const [entry] = next.splice(from, 1);
              next.splice(i, 0, entry);
              update(next);
            }}
          >
            <span draggable title="拖动调整序列顺序" style={{cursor:'grab'}} onDragStart={e=>e.dataTransfer.setData('application/openclass-sequence',r.id)}>⠿</span>
            <span className="sequence-reference-name" title={item ? objectLabel(item.e, slide.elements)+' / '+animationLabel(item.a,item.e.animations!) : '动画已删除'}>
              {i + 1}.{' '}
              {item
                ? objectLabel(item.e, slide.elements) +
                  ' / ' +
                  animationLabel(item.a, item.e.animations!)
                : '动画已删除'}
            </span>
            <select
              aria-label={'引用触发 ' + (i + 1)}
              value={r.trigger}
              onChange={(e) =>
                update(
                  entries.map((x, j) =>
                    j === i ? { ...x, trigger: e.target.value as typeof x.trigger } : x,
                  ),
                )
              }
            >
              {tab === 'main' && <option value="click">单击</option>}
              <option value="with">与上一动画同时</option>
              <option value="after">上一动画之后</option>
            </select>
            <label>
              延时 ms
              <input
                type="number"
                min="0"
                max="60000"
                value={r.delay}
                onChange={(e) =>
                  update(
                    entries.map((x, j) => (j === i ? { ...x, delay: Number(e.target.value) } : x)),
                  )
                }
              />
            </label>
            <label>
              时长 ms
              <input
                type="number"
                min="1"
                max="60000"
                value={r.duration ?? item?.a.duration ?? 1000}
                onChange={(e) =>
                  update(
                    entries.map((x, j) =>
                      j === i ? { ...x, duration: Number(e.target.value) } : x,
                    ),
                  )
                }
              />
            </label>
            <button
              disabled={!i}
              onClick={() => {
                const n = [...entries];
                [n[i - 1], n[i]] = [n[i], n[i - 1]];
                update(n);
              }}
            >
              上移引用
            </button>
            <button onClick={() => update(entries.filter((_, j) => j !== i))}>移除引用</button>
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
