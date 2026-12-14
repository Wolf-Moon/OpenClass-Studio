import { createPortal } from 'react-dom';
import {makeTextAnimation} from './textAnimation';
import { ManualGuides, Rulers } from './GuideControls';
import { snapMove, defaultSnap, type SnapSettings } from './arrangement';
import { CropEditor } from './CropEditor';
import { BackgroundView } from './BackgroundView';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { currentSlide, expandedSelection, type EditorState, type Action } from './store';
import {
  elementBounds,
  handles,
  intersects,
  resizeElement,
  resizeSelection,
  rotateSelection,
  selectionBounds,
  type Bounds,
  type Handle,
} from './geometry';
import type { CanvasElement } from './model';
import { ElementView } from './ElementView';
type Gesture = 'move' | 'rotate' | Handle;
export function CanvasEditor({
  hiddenCovers = [],
  state,
  dispatch,
  zoom,
  onScale,
  onDropMedia,
  snap = defaultSnap,
  cropId,
  onCropFinish,
}: {
  hiddenCovers?: string[];
  state: EditorState;
  dispatch: Dispatch<Action>;
  zoom: number | 'fit';
  onScale: (scale: number) => void;
  onDropMedia: (files: File[], center: {x:number; y:number}) => void;
  snap?: SnapSettings;
  cropId?: string;
  onCropFinish?: (element?: CanvasElement) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    scene = useRef<HTMLElement>(null),
    cleanup = useRef<() => void>(() => {});
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [fit, setFit] = useState(0.4),
    [marquee, setMarquee] = useState<Bounds>();
  const slide = currentSlide(state),
    selected = slide.elements.filter(
      (e) => state.selection.includes(e.id) && e.visible && !e.locked,
    ),
    scale = zoom === 'fit' ? fit : zoom;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setFit(
        Math.max(
          0.001,
          Math.min(
            (entry.contentRect.width - 64) / state.project.canvas.width,
            (entry.contentRect.height - 64) / state.project.canvas.height,
          ),
        ),
      ),
    );
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [state.project.canvas.width, state.project.canvas.height]);
  useEffect(() => onScale(scale), [scale, onScale]);
  useEffect(() => () => cleanup.current(), []);
  useEffect(() => {
    cleanup.current();
    setMarquee(undefined);
    setGuides({});
    dispatch({ type: 'history.commit' });
  }, [state.slideId]);
  function track(
    event: ReactPointerEvent,
    onMove: (event: PointerEvent) => void,
    onEnd: (cancel: boolean) => void,
  ) {
    cleanup.current();
    const target = event.currentTarget,
      pointerId = event.pointerId;
    target.setPointerCapture(pointerId);
    const move = (ev: Event) => {
      if ((ev as PointerEvent).pointerId === pointerId) onMove(ev as PointerEvent);
    };
    const end = (ev: Event) => {
      if ((ev as PointerEvent).pointerId !== pointerId) return;
      finish();
      onEnd(ev.type === 'pointercancel');
    };
    const finish = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      target.removeEventListener('lostpointercapture', end);
      if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
      cleanup.current = () => {};
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener('lostpointercapture', end);
    cleanup.current = finish;
  }
  function transform(event: ReactPointerEvent, items: CanvasElement[], mode: Gesture, onClick?: () => void) {
    if (event.button !== 0 || !items.length || items.some((e) => e.locked)) return;
    event.preventDefault();
    event.stopPropagation();
    host.current?.focus({ preventScroll: true });
    const start = { x: event.clientX, y: event.clientY },
      box = items.length === 1 ? items[0] : selectionBounds(items),
      rect = scene.current!.getBoundingClientRect();
    const center = {
      x: rect.left + (box.x + box.width / 2) * scale,
      y: rect.top + (box.y + box.height / 2) * scale,
    };
    const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
    let moved = false;
    dispatch({ type: 'history.begin', key: 'pointer-transform' });
    track(
      event,
      (p) => {
        if (!moved && Math.hypot(p.clientX - start.x, p.clientY - start.y) < 3) return;
        moved = true;
        const dx = (p.clientX - start.x) / scale,
          dy = (p.clientY - start.y) / scale;
        if (mode === 'move') {
          const aligned = p.altKey
            ? { dx, dy }
            : snapMove(
                selectionBounds(items),
                slide.elements.filter((e) => !items.some((item) => item.id === e.id)),
                { ...state.project.canvas, guides: slide.guides },
                dx,
                dy,
                scale,
                snap,
              );
          setGuides(aligned);
          dispatch({
            type: 'elements.patch',
            patches: items.map((e) => ({ id: e.id, x: e.x + aligned.dx, y: e.y + aligned.dy })),
          });
        } else if (mode === 'rotate') {
          let delta =
            ((Math.atan2(p.clientY - center.y, p.clientX - center.x) - startAngle) * 180) / Math.PI;
          if (p.shiftKey)
            delta =
              items.length === 1
                ? Math.round((items[0].rotation + delta) / 15) * 15 - items[0].rotation
                : Math.round(delta / 15) * 15;
          dispatch({ type: 'elements.patch', patches: rotateSelection(items, box, delta) });
        } else
          dispatch({
            type: 'elements.patch',
            patches:
              items.length === 1
                ? [{ id: items[0].id, ...resizeElement(items[0], dx, dy, p.shiftKey, mode) }]
                : resizeSelection(items, box, dx, dy, mode),
          });
      },
      (cancel) => {
        setGuides({});
        dispatch({ type: cancel ? 'history.cancel' : 'history.commit' });
        if(!cancel&&!moved)onClick?.();
      },
    );
  }
  function choose(event: ReactPointerEvent, e: CanvasElement) {
    event.stopPropagation();
    if (state.editingId === e.id) return;
    if (e.locked || event.button !== 0) return;
    const ids = expandedSelection(slide.elements, [e.id]);
    const selection = event.shiftKey || state.selection.includes(e.id)
      ? [...new Set([...state.selection, ...ids])]
      : ids;
    const clickSelection = event.shiftKey ? (state.selection.includes(e.id) ? state.selection.filter(id=>!ids.includes(id)) : selection) : (state.selection.includes(e.id) ? state.selection : ids);
    dispatch({ type: 'selection.set', ids: selection });
    transform(
      event,
      slide.elements.filter((item) => selection.includes(item.id)),
      'move',
      () => dispatch({type:'selection.set',ids:clickSelection}),
    );
  }
  function startMarquee(event: ReactPointerEvent) {
    if (event.target !== event.currentTarget || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    host.current?.focus({ preventScroll: true });
    const rect = scene.current!.getBoundingClientRect(),
      x = (event.clientX - rect.left) / scale,
      y = (event.clientY - rect.top) / scale,
      existing = event.shiftKey ? state.selection : [];
    dispatch({ type: 'selection.set', ids: existing });
    let area: Bounds | undefined;
    track(
      event,
      (p) => {
        const px = (p.clientX - rect.left) / scale,
          py = (p.clientY - rect.top) / scale;
        area = {
          x: Math.min(px, x),
          y: Math.min(py, y),
          width: Math.abs(px - x),
          height: Math.abs(py - y),
        };
        setMarquee(area);
      },
      (cancel) => {
        if (!cancel && area)
          dispatch({
            type: 'selection.set',
            ids: [
              ...existing,
              ...slide.elements
                .filter((e) => !hiddenCovers.includes(e.id) && e.visible && !e.locked && intersects(elementBounds(e), area!))
                .map((e) => e.id),
            ],
          });
        setMarquee(undefined);
      },
    );
  }
  const box =
    selected.length === 1 ? selected[0] : selected.length ? selectionBounds(selected) : undefined;
  // Space the handles in screen pixels, without changing the artwork or drag origin.
  const handleWidth = Math.max(box?.width ?? 0, 28 / scale);
  const handleHeight = Math.max(box?.height ?? 0, 28 / scale);
  const [edgeHandles, setEdgeHandles] = useState<{ handle: Handle; x: number; y: number }[]>([]);
  const [edgeDragging, setEdgeDragging] = useState(false);
  useEffect(() => {
    if (edgeDragging) return;
    const update = () => {
      if (!box || !host.current || !scene.current) {
        setEdgeHandles([]);
        return;
      }
      const h = host.current.getBoundingClientRect(),
        s = scene.current.getBoundingClientRect();
      const left = Math.max(h.left, s.left) + 14,
        right = Math.min(h.right, s.right) - 14,
        top = Math.max(h.top, s.top) + 14,
        bottom = Math.min(h.bottom, s.bottom) - 14;
      if (right < left || bottom < top) {
        setEdgeHandles([]);
        return;
      }
      const angle = ((selected.length === 1 ? selected[0].rotation : 0) * Math.PI) / 180,
        cx = box.x + box.width / 2,
        cy = box.y + box.height / 2;
      const mapped = handles.flatMap((handle) => {
        const dx = (handle.includes('w') ? -0.5 : handle.includes('e') ? 0.5 : 0) * handleWidth,
          dy = (handle.includes('n') ? -0.5 : handle.includes('s') ? 0.5 : 0) * handleHeight;
        const x = s.left + (cx + dx * Math.cos(angle) - dy * Math.sin(angle)) * scale,
          y = s.top + (cy + dx * Math.sin(angle) + dy * Math.cos(angle)) * scale;
        return x < left || x > right || y < top || y > bottom
          ? [
              {
                handle,
                x: Math.max(left, Math.min(right, x)),
                y: Math.max(top, Math.min(bottom, y)),
              },
            ]
          : [];
      });
      const placed: typeof mapped = [];
      for (const point of mapped) {
        let candidate = { ...point };
        for (let n = 0; n < 20; n++) {
          const delta = Math.ceil(n / 2) * 22 * (n % 2 ? 1 : -1);
          candidate =
            point.x === left || point.x === right
              ? { ...point, y: Math.max(top, Math.min(bottom, point.y + delta)) }
              : { ...point, x: Math.max(left, Math.min(right, point.x + delta)) };
          if (!placed.some((p) => Math.hypot(p.x - candidate.x, p.y - candidate.y) < 20)) break;
        }
        placed.push(candidate);
      }
      setEdgeHandles(placed);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host.current!);
    window.addEventListener('resize', update);
    document.addEventListener('scroll', update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', update, true);
    };
  }, [box?.x, box?.y, box?.width, box?.height, selected[0]?.rotation, scale, edgeDragging]);
  useEffect(() => {
    const end = () => setEdgeDragging(false);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []);
  const boxStyle = box
    ? {
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        transform: `rotate(${selected.length === 1 ? selected[0].rotation : 0}deg)`,
        '--handle-size': `${10 / scale}px`,
        '--handle-offset': `${32 / scale}px`,
        '--handle-x': `${(handleWidth - box.width) / 2}px`,
        '--handle-y': `${(handleHeight - box.height) / 2}px`,
        outlineWidth: `${1.5 / scale}px`,
      }
    : undefined;
  return (
    <div
      className="canvas-host"
      ref={host}
      tabIndex={0}
      aria-label="编辑画布"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = cropId ? 'none' : 'copy';
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        event.stopPropagation();
        if (cropId || !scene.current) return;
        const rect = scene.current.getBoundingClientRect();
        onDropMedia(Array.from(event.dataTransfer.files), {
          x: (event.clientX - rect.left) / scale,
          y: (event.clientY - rect.top) / scale,
        });
      }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) dispatch({ type: 'selection.set', ids: [] });
      }}
    >
      {!state.editingId &&
        !cropId &&
        createPortal(
          edgeHandles.map(({ handle, x, y }) => (
            <button
              key={handle}
              aria-label={'视窗边缘缩放 ' + handle}
              title="原手柄在视窗外；拖动仍可缩放，Shift保持比例"
              style={{
                position: 'fixed',
                left: x - 7,
                top: y - 7,
                width: 14,
                height: 14,
                padding: 0,
                background: '#fff',
                border: '2px solid #1768d0',
                zIndex: 50,
                cursor: handle + '-resize',
              }}
              onPointerDown={(event) => {
                setEdgeDragging(true);
                transform(event, selected, handle);
              }}
            />
          )),
          document.body,
        )}
      <div
        className="canvas-stage"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            host.current?.focus({ preventScroll: true });
            dispatch({ type: 'selection.set', ids: [] });
          }
        }}
      >
        <div
          className="scene-wrap"
          style={{
            width: state.project.canvas.width * scale,
            height: state.project.canvas.height * scale,
          }}
        >
          {slide.rulers && <Rulers {...state.project.canvas} scale={scale} />}
          <main
            ref={scene}
            className="scene"
            style={{
              ...state.project.canvas,
              background: slide.background,
              transform: `scale(${scale})`,
            }}
            onPointerDown={startMarquee}
          >
            <BackgroundView project={state.project} slide={slide} />
            {snap.showGrid && (
              <div
                className="canvas-grid"
                style={{ backgroundSize: `${snap.spacing}px ${snap.spacing}px` }}
              />
            )}
            {guides.x !== undefined && (
              <div className="snap-guide vertical" style={{ left: guides.x, width: 1 / scale }} />
            )}
            {guides.y !== undefined && (
              <div className="snap-guide horizontal" style={{ top: guides.y, height: 1 / scale }} />
            )}
            {!cropId && <ManualGuides slide={slide} scale={scale} dispatch={dispatch} />}
            {slide.elements.filter(e => !hiddenCovers.includes(e.id)).map((e) => (
              <ElementView
                key={e.id}
                fonts={state.project.fonts?.map((f) => f.family)}
                element={cropId === e.id ? { ...e, visible: false } : e}
                selected={state.selection.includes(e.id)}
                editing={state.editingId === e.id}
                onPointerDown={(event) => choose(event, e)}
                onEdit={() => dispatch({ type: 'editing.start', id: e.id })}
                onText={(text) =>
                  dispatch({ type: 'elements.patch', patches: [{ id: e.id, props: { text } }] })
                }
                onFinish={() => dispatch({ type: 'editing.finish', id: e.id })}
                onProps={(props) =>
                  dispatch({ type: 'elements.patch', patches: [{ id: e.id, props }] })
                }
                onRange={(start, end) => dispatch({ type: 'text.range', start, end })}
                onTextAnimation={(kind,range)=>{
                  if(e.locked||(e.animations?.length??0)>=100)return;
                  const order=Math.max(-1,...slide.elements.flatMap(x=>(x.animations??[]).map(a=>a.order)))+1;
                  dispatch({type:'elements.patch',patches:[{id:e.id,animations:[...(e.animations??[]),makeTextAnimation(e.id,order,kind,range)]}]});
                }}
                onUndo={(redo) => dispatch({ type: redo ? 'history.redo' : 'history.undo' })}
              />
            ))}
            {cropId && slide.elements.find((e) => e.id === cropId) && (
              <CropEditor
                element={slide.elements.find((e) => e.id === cropId)!}
                scale={scale}
                onFinish={(props) => onCropFinish?.(props)}
              />
            )}
            {box && !state.editingId && !cropId && (
              <div
                className="transform-box"
                data-testid="transform-box"
                style={boxStyle as CSSProperties}
              >
                {selected.length === 1 && Math.min(box.width, box.height) * scale < 12 && (
                  <div className="tiny-object-move" onPointerDown={(event) => choose(event, selected[0])} />
                )}
                {handles.map((handle) => (
                  <button
                    key={handle}
                    className={`resize handle-${handle}`}
                    data-handle={handle}
                    aria-label={`缩放 ${handle}`}
                    title="拖动缩放；Shift 约束比例"
                    onPointerDown={(event) => transform(event, selected, handle)}
                  />
                ))}
                <button
                  className="rotate-handle"
                  aria-label="旋转手柄"
                  title="拖动旋转；Shift 按 15° 吸附"
                  onPointerDown={(event) => transform(event, selected, 'rotate')}
                />
              </div>
            )}
            {marquee && (
              <div
                className="marquee"
                style={{
                  left: marquee.x,
                  top: marquee.y,
                  width: marquee.width,
                  height: marquee.height,
                }}
              />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
