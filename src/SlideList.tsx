import { useRef, useState, type Dispatch, type PointerEvent } from 'react';
import type { Action, EditorState } from './store';
import { ElementView } from './ElementView';
import { BackgroundView } from './BackgroundView';
export function SlideList({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const dragged = useRef<string | undefined>(undefined),
    [over, setOver] = useState<string>();
  const { project } = state,
    index = project.slides.findIndex((s) => s.id === state.slideId),
    thumbScale = Math.min(140 / project.canvas.width, 96 / project.canvas.height);
  const selected = state.selectedSlideIds ?? [state.slideId];
  const anchor = useRef(state.slideId);
  const drag = useRef<{ x: number; y: number; base: string[]; moved: boolean } | null>(null);
  const [box, setBox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ids: string[];
  } | null>(null);
  function choose(id: string, toggle: boolean, range: boolean) {
    let ids = [id];
    if (range) {
      const start = project.slides.findIndex((s) => s.id === anchor.current);
      const end = project.slides.findIndex((s) => s.id === id);
      const from = start < 0 ? index : start;
      const interval = project.slides
        .slice(Math.min(from, end), Math.max(from, end) + 1)
        .map((s) => s.id);
      ids = toggle ? [...new Set([...selected, ...interval])] : interval;
    } else {
      if (toggle)
        ids = selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id];
      if (!ids.length) ids = [id];
      anchor.current = id;
    }
    dispatch({ type: 'slide.select', id: ids.includes(id) ? id : ids[ids.length - 1], ids });
  }
  function updateBox(e: PointerEvent<HTMLOListElement>, finish = false) {
    const start = drag.current;
    if (!start) return;
    const list = e.currentTarget,
      bounds = list.getBoundingClientRect();
    if (!finish && (e.clientY < bounds.top + 18 || e.clientY > bounds.bottom - 18))
      list.scrollTop += e.clientY < bounds.top + 18 ? -18 : 18;
    const x = e.clientX - bounds.left,
      y = e.clientY - bounds.top + list.scrollTop;
    if (Math.abs(x - start.x) + Math.abs(y - start.y) > 4) start.moved = true;
    const left = Math.min(start.x, x),
      top = Math.min(start.y, y);
    const width = Math.abs(start.x - x),
      height = Math.abs(start.y - y);
    const ids = new Set(start.base);
    for (const row of list.querySelectorAll<HTMLElement>('.page')) {
      const r = row.getBoundingClientRect(),
        rx = r.left - bounds.left,
        ry = r.top - bounds.top + list.scrollTop;
      if (rx <= left + width && rx + r.width >= left && ry <= top + height && ry + r.height >= top)
        ids.add(row.closest<HTMLElement>('.slide-row')!.dataset.slideId!);
    }
    if (finish) {
      if (start.moved && ids.size) {
        const matches = project.slides.filter((s) => ids.has(s.id)).map((s) => s.id);
        anchor.current = matches[0];
        dispatch({ type: 'slide.select', id: matches[0], ids: matches });
      }
      drag.current = null;
      setBox(null);
    } else if (start.moved) setBox({ left, top, width, height, ids: [...ids] });
  }
  return (
    <aside className="slides-panel">
      <h3>页面</h3>
      <div className="slide-actions">
        <button onClick={() => dispatch({ type: 'slide.add' })}>新增页</button>
        <button
          title="在本课件中就地创建副本；跨课件复制请右键页面"
          onClick={() => dispatch({ type: 'slide.duplicate' })}
        >
          复制页
        </button>
        <button onClick={() => dispatch({ type: 'slide.remove' })}>删除页</button>
        <button
          aria-label="页面上移"
          disabled={index === 0}
          onClick={() => dispatch({ type: 'slide.move', id: state.slideId, index: index - 1 })}
        >
          ↑
        </button>
        <button
          aria-label="页面下移"
          disabled={index === project.slides.length - 1}
          onClick={() => dispatch({ type: 'slide.move', id: state.slideId, index: index + 1 })}
        >
          ↓
        </button>
      </div>
      <button
        aria-pressed={!!project.slides[index].hidden}
        onClick={() =>
          dispatch({ type: 'slide.patch', patch: { hidden: !project.slides[index].hidden } })
        }
      >
        {project.slides[index].hidden ? '取消隐藏幻灯片' : '隐藏幻灯片'}
      </button>
      <ol
        className="slide-list"
        tabIndex={0}
        aria-label="幻灯片列表"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
            e.preventDefault();
            e.stopPropagation();
            dispatch({
              type: 'slide.select',
              id: state.slideId,
              ids: project.slides.map((s) => s.id),
            });
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('.page')) return;
          if (
            e.clientX - e.currentTarget.getBoundingClientRect().left >=
            e.currentTarget.clientWidth
          )
            return;
          const r = e.currentTarget.getBoundingClientRect();
          drag.current = {
            x: e.clientX - r.left,
            y: e.clientY - r.top + e.currentTarget.scrollTop,
            base: e.ctrlKey || e.metaKey ? selected : [],
            moved: false,
          };
          e.preventDefault();
          e.currentTarget.focus();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => updateBox(e)}
        onPointerUp={(e) => updateBox(e, true)}
        onLostPointerCapture={() => {
          drag.current = null;
          setBox(null);
        }}
      >
        {project.slides.map((slide, i) => (
          <li
            key={slide.id}
            data-slide-id={slide.id}
            className={`slide-row ${over === slide.id ? 'drop-target' : ''}`}
            draggable
            onDragStart={(event) => {
              dragged.current = slide.id;
              event.dataTransfer.setData('text/plain', slide.id);
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(slide.id);
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged.current) dispatch({ type: 'slide.move', id: dragged.current, index: i });
              dragged.current = undefined;
              setOver(undefined);
            }}
            onDragEnd={() => {
              dragged.current = undefined;
              setOver(undefined);
            }}
          >
            <button
              className={`page ${(box?.ids ?? selected).includes(slide.id) ? 'active' : ''}`}
              aria-pressed={(box?.ids ?? selected).includes(slide.id)}
              title={slide.hidden ? '隐藏页：顺序播放跳过，显式跳转仍可进入' : slide.name}
              aria-label={`选择第 ${i + 1} 页`}
              aria-current={slide.id === state.slideId ? 'page' : undefined}
              onClick={(e) => choose(slide.id, e.ctrlKey || e.metaKey, e.shiftKey)}
            >
              <div
                className="thumbnail"
                style={{
                  width: project.canvas.width * thumbScale,
                  height: project.canvas.height * thumbScale,
                  maxWidth: '100%',
                }}
              >
                <div
                  className="thumbnail-scene"
                  style={{
                    width: project.canvas.width,
                    height: project.canvas.height,
                    background: slide.background,
                    transform: `scale(${thumbScale})`,
                  }}
                >
                  <BackgroundView project={project} slide={slide} />
                  {slide.elements.map((e) => (
                    <ElementView key={e.id} element={e} preview />
                  ))}
                </div>
              </div>
              <span>
                {i + 1}. {slide.hidden ? '〔隐藏〕' : ''}
                {slide.name}
              </span>
            </button>
          </li>
        ))}
        {box && (
          <li
            aria-hidden="true"
            className="slide-selection-box"
            style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          />
        )}
      </ol>
      <p className="hint">
        拖动缩略图可排序。
        <br />
        Ctrl 点选，Shift 连选，空白处拖动框选，Ctrl+A 全选。
      </p>
    </aside>
  );
}
