import { objectLabel } from './displayNames';
import type { Dispatch } from 'react';
import { currentSlide, type EditorState, type Action } from './store';
import type { CanvasElement } from './model';
export function SelectionPane({
  coverCount, avoiding, toggleCovers,
  state,
  dispatch,
}: {
  coverCount: number; avoiding: boolean; toggleCovers: () => void;
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const elements = currentSlide(state).elements;
  const groups = new Map<string, CanvasElement[]>();
  for (const e of [...elements].reverse())
    groups.set(e.groupId ?? e.id, [...(groups.get(e.groupId ?? e.id) ?? []), e]);
  const row = (e: CanvasElement) => {
    const name = objectLabel(e, elements);
    return (
      <div
        className="selection-row"
        key={e.id}
        draggable={!e.locked}
        onDragStart={(event) => {
          event.dataTransfer.setData('application/openclass-layer', e.id);
          event.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('application/openclass-layer'))
            event.preventDefault();
        }}
        onDrop={(event) => {
          const sourceId = event.dataTransfer.getData('application/openclass-layer');
          if (sourceId) {
            event.preventDefault();
            dispatch({ type: 'elements.reorder', sourceId, targetId: e.id });
          }
        }}
      >
        <button
          aria-pressed={state.selection.includes(e.id)}
          aria-label={`选择对象 ${name}`}
          onClick={(event) =>
            dispatch({
              type: 'selection.manage',
              ids: event.shiftKey
                ? state.selection.includes(e.id)
                  ? state.selection.filter((id) => id !== e.id)
                  : [...state.selection, e.id]
                : [e.id],
            })
          }
        >
          {name}
        </button>
        <input
          aria-label={`重命名 ${name}`}
          defaultValue={name}
          key={`${e.id}-${e.name}`}
          maxLength={60}
          disabled={e.locked}
          onFocus={() => dispatch({ type: 'history.begin', key: 'rename' })}
          onBlur={(event) => {
            const entered = event.target.value.trim();
            if (entered && entered !== name)
              dispatch({ type: 'element.manage', id: e.id, name: entered });
            else event.target.value = name;
            dispatch({ type: 'history.commit' });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              event.currentTarget.value = name;
              event.currentTarget.blur();
            }
          }}
        />
        <button
          disabled={e.locked}
          aria-label={`${e.visible ? '隐藏' : '显示'} ${name}`}
          onClick={() => dispatch({ type: 'element.manage', id: e.id, visible: !e.visible })}
        >
          {e.visible ? '隐藏' : '显示'}
        </button>
        <button
          aria-label={`${e.locked ? '解锁' : '锁定'} ${name}`}
          onClick={() => dispatch({ type: 'element.manage', id: e.id, locked: !e.locked })}
        >
          {e.locked ? '解锁' : '锁定'}
        </button>
      </div>
    );
  };
  return (
    <section className="selection-pane" aria-label="选择窗格">
      <h3>选择窗格</h3>
      <button disabled={!avoiding && !coverCount} aria-pressed={avoiding} onClick={toggleCovers}>
        {avoiding ? '恢复遮挡对象' : '临时隐藏遮挡对象'}（{coverCount}）
      </button>
      <button
        disabled={
          !state.selection.length ||
          currentSlide(state).elements.some((e) => state.selection.includes(e.id) && e.locked)
        }
        onClick={() => dispatch({ type: 'elements.layer', direction: 'up' })}
      >
        所选图层上移
      </button>
      <button
        disabled={
          !state.selection.length ||
          currentSlide(state).elements.some((e) => state.selection.includes(e.id) && e.locked)
        }
        onClick={() => dispatch({ type: 'elements.layer', direction: 'down' })}
      >
        所选图层下移
      </button>
      <p className="hint">拖动行可调整图层顺序（放在目标上方）；组合整体移动。Shift 多选。</p>
      {[...groups.values()].map((items) =>
        items[0].groupId ? (
          <details key={items[0].groupId} open>
            <summary>组合（{items.length}）</summary>
            {items.map(row)}
          </details>
        ) : (
          row(items[0])
        ),
      )}
    </section>
  );
}
