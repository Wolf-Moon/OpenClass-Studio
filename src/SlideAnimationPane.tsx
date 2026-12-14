import { upgradeClickSequences } from './sequences';
import { SequenceEditor } from './SequenceEditor';
import { objectLabel, animationLabel } from './displayNames';
import { delaySequence } from './animationDelay';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { createPortal } from 'react-dom';
import { currentSlide, type EditorState, type Action } from './store';
import { boundAnimationIds, animationEditPatches } from './animationOperations';
import { NumberField } from './NumberField';
import {AnimationEffectFields} from './AnimationEffectFields';
import type { AnimationConfig } from './animationCore';
import { AnimationPreview } from './AnimationPreview';
export function SlideAnimationPane({
  state,
  dispatch,
  onClose,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const slide = currentSlide(state),
    bound = boundAnimationIds(slide),
    rows = slide.elements
      .flatMap((e) => (e.animations ?? []).map((a) => ({ e, a })))
      .sort((x, y) => x.a.order - y.a.order);
  const [selected, setSelected] = useState<string[]>([]),
    [message, setMessage] = useState(''),
    [preview, setPreview] = useState(false);
  const [delayFormula, setDelayFormula] = useState('i');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const patch = (id: string, value: Partial<AnimationConfig>) => {
    const row = rows.find((r) => r.a.id === id);
    if (row && Object.entries(value).some(([k, v]) => (row.a as any)[k] !== v))
      dispatch({
        type: 'elements.patch',
        patches: [
          {
            id: row.e.id,
            animations: row.e.animations!.map((a) => (a.id === id ? { ...a, ...value } : a)),
          },
        ],
      });
  };
  const batch = (value?: Partial<AnimationConfig>) => {
    try {
      let patches: any[] = [];
      let working = slide;
      for (const id of selected) {
        const row = rows.find((r) => r.a.id === id);
        if (!row) continue;
        const next = animationEditPatches(working, [row.e.id], {
          kind: value ? 'update' : 'delete',
          animationId: id,
          patch: value,
        });
        working = {
          ...working,
          elements: working.elements.map((e) => {
            const p = next.find((p) => p.id === e.id);
            return p ? { ...e, ...p, props: { ...e.props, ...p.props } } : e;
          }),
        };
      }
      patches = working.elements
        .filter((e, i) => e !== slide.elements[i])
        .map((e) => ({
          id: e.id,
          animations: e.animations,
          textInteractions: e.textInteractions,
          clickBehavior: e.clickBehavior,
          mediaEnd: e.mediaEnd,
          dropActions: e.dropActions,
          eventActions: e.eventActions,
          eventBindings: e.eventBindings,
          props: e.props,
        }));
      if (JSON.stringify(working.elements) !== JSON.stringify(slide.elements))
        dispatch({ type: 'elements.patch', patches });
      if (!value) setSelected([]);
      setMessage('已应用，可一步撤销');
    } catch (e) {
      setMessage(String(e));
    }
  };
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="页面动画窗格"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      style={{ width: 1100, maxWidth: '95vw', maxHeight: '90vh', overflow: 'hidden' }}
    >
      <header>
        <h2>{slide.name} · 动画窗格</h2>
        <button onClick={onClose} aria-label="关闭动画窗格" title="关闭动画窗格">
          ×
        </button>
      </header>
      <div className="panel-actions">
        <button onClick={() => setSelected(rows.filter((r) => !r.e.locked).map((r) => r.a.id))}>
          全选动画
        </button>
        <button onClick={() => setSelected([])}>取消选择</button>
        <button disabled={!selected.length} onClick={() => batch()}>
          删除所选动画
        </button>
        <button onClick={() => setPreview(true)}>预览整页动画</button>
      </div>
      <div className="panel-scroll-body">
        <p>修改序号将占用原位置，原序号及后续序号自动后移。触发器动画单独标识，保留原绑定。</p>

        <details>
          <summary>批量调整所选动画</summary>
          <NumberField
            commitOnBlur
            label="批量延时 ms"
            value={rows.find((r) => selected.includes(r.a.id))?.a.delay ?? 0}
            min={0}
            max={60000}
            onChange={(delay) => batch({ delay })}
          />
          <label>
            延时函数预设
            <select
              aria-label="延时函数预设"
              value=""
              onChange={(e) => setDelayFormula(e.target.value)}
            >
              <option value="">请选择</option>
              <option value="i">等差：1、2、3…秒</option>
              <option value="(i-1)*0.5">半秒错开：0、0.5、1…</option>
              <option value="i^2">平方：1、4、9…</option>
              <option value="2^(i-1)">倍增：1、2、4…</option>
              <option value="(n-i)">倒序：n-1…0</option>
              <option value="1">固定1秒</option>
            </select>
          </label>
          <label>
            延时表达式（秒）
            <input
              aria-label="延时表达式"
              value={delayFormula}
              onChange={(e) => setDelayFormula(e.target.value)}
            />
          </label>
          <p>
            i为按动画序号排列的所选项位置（从1开始），n为所选数量。支持+ - * /
            ^、min/max、sin/cos、floor/ceil等。结果须为0～60秒；单击后开始计延时，与上一动画同时从上一动画开始计时，之后从上一动画结束计时。
          </p>
          <button
            disabled={!selected.length}
            onClick={() => {
              try {
                const chosen = rows.filter((r) => selected.includes(r.a.id) && !r.e.locked);
                const values = delaySequence(delayFormula, chosen.length);
                const byId = new Map(chosen.map((r, i) => [r.a.id, values[i]]));
                dispatch({
                  type: 'elements.patch',
                  patches: slide.elements
                    .filter((e) => e.animations?.some((a) => byId.has(a.id)))
                    .map((e) => ({
                      id: e.id,
                      animations: e.animations!.map((a) =>
                        byId.has(a.id) ? { ...a, delay: byId.get(a.id)! } : a,
                      ),
                    })),
                });
                setMessage(
                  '已按秒应用延时：' + values.map((v) => v / 1000).join('、') + '；可一步撤销',
                );
              } catch (e) {
                setMessage(String(e));
              }
            }}
          >
            应用延时序列
          </button>
          <NumberField
            commitOnBlur
            label="批量时长 ms"
            value={rows.find((r) => selected.includes(r.a.id))?.a.duration ?? 1000}
            mixed={
              new Set(rows.filter((r) => selected.includes(r.a.id)).map((r) => r.a.duration)).size >
              1
            }
            min={1}
            max={60000}
            onChange={(duration) => batch({ duration })}
          />
          <label>
            批量触发方式
            <select
              value=""
              aria-label="窗格批量触发方式"
              onChange={(e) => batch({ trigger: e.target.value as AnimationConfig['trigger'] })}
            >
              <option value="">请选择</option>
              <option value="click">单击</option>
              <option value="with">与上一动画同时</option>
              <option value="after">上一动画之后</option>
            </select>
          </label>
        </details>
        <SequenceEditor
          onDefinitionDelay={(id,delay)=>patch(id,{delay})}
          slide={slide}
          selected={selected}
          onChange={(sequences) => dispatch({ type: 'slide.patch', patch: { sequences } })}
        />
        <button
          onClick={() => {
            try {
              upgradeClickSequences(slide);
              dispatch({ type: 'events.upgrade' });
              setMessage('旧点击触发器已合并到事件与子序列，可一步撤销');
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          将本页旧点击触发器合并到子序列
        </button>
        <h3>全部动画定义</h3>
        {!selected.length&&rows.length>0&&<p>勾选下方动画，即可修改单个或多个动画的效果参数。</p>}
        <AnimationEffectFields slide={slide} animations={rows.filter(r=>selected.includes(r.a.id)).map(r=>r.a)} dispatch={dispatch}/>
        <table style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>选择</th>
              <th>对象 / 动画</th>
              <th>序号</th>
              <th>时长 ms</th>
              <th>延时 ms</th>
              <th>触发方式</th>
              <th>定位</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, a }) => (
              <tr
                key={a.id}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes('application/openclass-animation'))
                    event.preventDefault();
                }}
                onDrop={(event) => {
                  const id = event.dataTransfer.getData('application/openclass-animation');
                  if (rows.some((r) => r.a.id === id && !r.e.locked)) {
                    event.preventDefault();
                    patch(id, { order: a.order });
                  }
                }}
              >
                <td>
                  <input
                    type="checkbox"
                    aria-label={'选择动画 ' + a.name}
                    disabled={e.locked}
                    checked={selected.includes(a.id)}
                    onChange={(v) =>
                      setSelected((old) =>
                        v.target.checked ? [...old, a.id] : old.filter((id) => id !== a.id),
                      )
                    }
                  />
                </td>
                <td>
                  <span title="拖动调整动画顺序" draggable={!e.locked} style={{cursor:'grab',padding:'0 6px'}} onDragStart={event=>event.dataTransfer.setData('application/openclass-animation',a.id)}>⠿</span>
                  {objectLabel(e, slide.elements)} / {animationLabel(a, e.animations!)}
                  {bound.has(a.id) ? '（触发器）' : ''}
                </td>
                <td>
                  <fieldset disabled={e.locked}>
                    <NumberField
                      commitOnBlur
                      label={'序号 ' + a.name}
                      value={a.order + 1}
                      min={1}
                      max={10000}
                      onChange={(n) => patch(a.id, { order: n - 1 })}
                    />
                  </fieldset>
                </td>
                <td>
                  <fieldset disabled={e.locked}>
                    <NumberField
                      commitOnBlur
                      label={'时长 ' + a.name}
                      value={a.duration}
                      min={1}
                      max={60000}
                      onChange={(duration) => patch(a.id, { duration })}
                    />
                  </fieldset>
                </td>
                <td>
                  <fieldset disabled={e.locked}>
                    <NumberField
                      commitOnBlur
                      label={'延时 ' + a.name}
                      value={a.delay}
                      min={0}
                      max={60000}
                      onChange={(delay) => patch(a.id, { delay })}
                    />
                  </fieldset>
                </td>
                <td>
                  <select
                    aria-label={'触发 ' + a.name}
                    disabled={e.locked || bound.has(a.id)}
                    value={a.trigger}
                    onChange={(v) =>
                      patch(a.id, { trigger: v.target.value as AnimationConfig['trigger'] })
                    }
                  >
                    <option value="click">单击</option>
                    <option value="with">同时</option>
                    <option value="after">之后</option>
                  </select>
                </td>
                <td>
                  <button
                    onClick={() => {
                      dispatch({ type: 'selection.set', ids: [e.id] });
                      onClose();
                    }}
                  >
                    定位对象
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>此页尚无对象动画。</p>}
        <p role="status">{message}</p>
        {preview && (
          <section>
            <button onClick={() => setPreview(false)}>关闭动画预览</button>
            <AnimationPreview project={state.project} slideId={slide.id} />
          </section>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
