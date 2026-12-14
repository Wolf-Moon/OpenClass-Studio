import { SlideAnimationPane } from './SlideAnimationPane';
import { ToolbarMenu } from './ToolbarMenu';
import { useState } from 'react';
import type { CanvasElement } from './model';
import { canPaintFormat, formatPatch } from './formatting';
import { arrangementUnits } from './arrangement';
import type { Dispatch } from 'react';
import { currentSlide, type Action, type Alignment, type EditorState } from './store';
export function EditorToolbar({
  state,
  dispatch,
  canUndo = false,
  canRedo = false,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  canUndo?: boolean;
  canRedo?: boolean;
}) {
  const [showAnimations, setShowAnimations] = useState(false);
  const [format, setFormat] = useState<CanvasElement>();
  const items = currentSlide(state).elements.filter((e) => state.selection.includes(e.id)),
    empty = !items.length || items.some((e) => e.locked),
    oneGroup = items.length > 1 && items.every((e) => e.groupId && e.groupId === items[0].groupId);
  return (
    <nav className="edit-toolbar" aria-label="编辑与排列">
      <button onClick={() => setShowAnimations(true)}>动画窗格</button>
      {showAnimations && (
        <SlideAnimationPane
          state={state}
          dispatch={dispatch}
          onClose={() => setShowAnimations(false)}
        />
      )}
      <button disabled={!canUndo} onClick={() => dispatch({ type: 'history.undo' })}>
        撤销
      </button>
      <button disabled={!canRedo} onClick={() => dispatch({ type: 'history.redo' })}>
        重做
      </button>
      <ToolbarMenu label="格式刷">
        <button disabled={items.length !== 1} onClick={() => setFormat(structuredClone(items[0]))}>
          复制格式
        </button>
        <button
          disabled={!format || !items.length || !items.every((e) => canPaintFormat(format, e))}
          onClick={() => {
            if (format)
              dispatch({
                type: 'elements.patch',
                patches: items.map((e) => formatPatch(format, e)),
              });
          }}
        >
          应用格式
        </button>
      </ToolbarMenu>
      <button
        disabled={
          empty ||
          items.length !== 2 ||
          items.some((e) => e.connector || ['line', 'arrow'].includes(e.type))
        }
        onClick={() => dispatch({ type: 'connector.create' })}
      >
        连接所选对象
      </button>
      <span className="separator" />
      <button title="剪切 Ctrl+X" disabled={empty} onClick={() => dispatch({type:'elements.cut'})}>剪切</button>
      <button title="复制 Ctrl+C" disabled={empty} onClick={() => dispatch({ type: 'elements.copy' })}>
        复制
      </button>
      <button
        onClick={() => dispatch({ type: 'elements.paste' })}
      >
        粘贴
      </button>
      <button disabled={empty} onClick={() => dispatch({ type: 'elements.delete' })}>
        删除对象
      </button>
      <span className="separator" />
      <ToolbarMenu label="图层顺序">
        {(['top', 'up', 'down', 'bottom'] as const).map((direction, index) => (
          <button
            key={direction}
            disabled={empty}
            onClick={() => dispatch({ type: 'elements.layer', direction })}
          >
            {['置顶', '上移', '下移', '置底'][index]}
          </button>
        ))}
      </ToolbarMenu>
      <select
        aria-label="对象对齐"
        disabled={empty}
        value=""
        onChange={(event) => {
          if (event.target.value)
            dispatch({ type: 'elements.align', alignment: event.target.value as Alignment });
        }}
      >
        <option value="">对齐…</option>
        {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as const).map((value, i) => (
          <option key={value} value={value}>
            {['左对齐', '水平居中', '右对齐', '顶对齐', '垂直居中', '底对齐'][i]}
          </option>
        ))}
      </select>
      <ToolbarMenu label="分布与组合">
        {(['x', 'y'] as const).map((axis) => (
          <button
            key={axis}
            disabled={arrangementUnits(items).length < 3 || items.some((e) => e.locked)}
            onClick={() => dispatch({ type: 'elements.distribute', axis })}
          >
            {axis === 'x' ? '水平分布' : '垂直分布'}
          </button>
        ))}
        <button
          disabled={empty || items.length < 2 || oneGroup}
          onClick={() => dispatch({ type: 'elements.group' })}
        >
          组合
        </button>
        <button
          disabled={empty || !items.some((e) => e.groupId)}
          onClick={() => dispatch({ type: 'elements.ungroup' })}
        >
          取消组合
        </button>
      </ToolbarMenu>
    </nav>
  );
}
