import { ShapeThumbnail } from './libraries/ShapeThumbnail';
import { defaultCurve, type Outline } from './outline';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ShapeType } from './model';
import { builtInShapes, type ShapePackage } from './libraries/shapes';
import { libraryRead, type LibraryEntry } from './libraries/storage';
const shapes: { type: ShapeType; name: string; icon: string; outline?: Outline }[] = [
  { type: 'rectangle', name: '矩形', icon: '▭' },
  { type: 'ellipse', name: '椭圆', icon: '◯' },
  { type: 'rectangle', name: '三角形', icon: '△', outline: { type: 'triangle' } },
  { type: 'rectangle', name: '菱形', icon: '◇', outline: { type: 'diamond' } },
  { type: 'rectangle', name: '正多边形', icon: '⬡', outline: { type: 'polygon', sides: 6 } },
  {
    type: 'rectangle',
    name: '星形',
    icon: '☆',
    outline: { type: 'star', sides: 5, innerRatio: 0.45 },
  },
  {
    type: 'rectangle',
    name: '自定义多边形',
    icon: '⬠',
    outline: {
      type: 'custom',
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
    },
  },
  {
    type: 'rectangle',
    name: '自由曲线',
    icon: '〰',
    outline: { type: 'freehand', points: defaultCurve },
  },
  {
    type: 'rectangle',
    name: '贝塞尔曲线',
    icon: '∿',
    outline: { type: 'bezier', points: defaultCurve },
  },
  { type: 'line', name: '直线', icon: '╱' },
  { type: 'arrow', name: '箭头', icon: '➜' },
];
export function ShapeMenu({
  onInsert,
  onInsertPackage,
}: {
  onInsert: (type: ShapeType, outline?: Outline) => void;
  onInsertPackage?: (item: ShapePackage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<LibraryEntry<ShapePackage>[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let active = true;
    libraryRead<ShapePackage>('shapes')
      .then((rows) => {
        if (active) {
          setSaved(rows);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [open]);
  const root = useRef<HTMLDivElement>(null),
    menu = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      if (!trigger.current || !menu.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const bounds = menu.current.getBoundingClientRect();
      setPosition({
        left: Math.max(
          8,
          Math.min(anchor.right - bounds.width, window.innerWidth - bounds.width - 8),
        ),
        top: Math.max(
          8,
          anchor.bottom + 8 + bounds.height <= window.innerHeight - 8
            ? anchor.bottom + 8
            : anchor.top - bounds.height - 8,
        ),
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    menu.current
      ?.querySelector<HTMLButtonElement>('[role=menuitem]')
      ?.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      if (
        !root.current?.contains(event.target as Node) &&
        !menu.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    // Observe outside presses before canvas gestures stop event propagation.
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  return (
    <div
      ref={root}
      className="shape-picker"
      onBlur={(event) => {
        if (
          !root.current?.contains(event.relatedTarget as Node) &&
          !menu.current?.contains(event.relatedTarget as Node)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="shape-menu"
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        插入图形 <span aria-hidden="true">▾</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            className="shape-menu"
            style={{ ...position, maxHeight: '70vh', overflowY: 'auto' }}
            id="shape-menu"
            role="menu"
            aria-label="插入形状"
            onKeyDown={(event) => {
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=menuitem]'),
              );
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
              if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(false);
                trigger.current?.focus();
              }
              if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? buttons.length - 1
                      : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                        buttons.length;
                buttons[next]?.focus();
              }
            }}
          >
            {shapes.map((shape) => (
              <button
                role="menuitem"
                key={shape.name}
                onClick={() => {
                  onInsert(shape.type, shape.outline);
                  setOpen(false);
                  trigger.current?.focus();
                }}
              >
                <span aria-hidden="true">{shape.icon}</span>
                {shape.name}
              </button>
            ))}
            {onInsertPackage &&
              (
                [
                  [
                    '内置图形库',
                    builtInShapes().filter((item) => !shapes.some((s) => s.name === item.name)),
                  ],
                  ['导入图形', saved.filter((r) => r.source === 'imported').map((r) => r.item)],
                  ['我的图形', saved.filter((r) => r.source === 'mine').map((r) => r.item)],
                ] as [string, ShapePackage[]][]
              ).map(
                ([label, items]) =>
                  items.length > 0 && (
                    <div key={label} style={{ gridColumn: '1 / -1' }}>
                      <strong>{label}</strong>
                      {items.map((item) => (
                        <button
                          role="menuitem"
                          key={item.id}
                          aria-label={item.name}
                          onClick={() => {
                            onInsertPackage(item);
                            setOpen(false);
                            trigger.current?.focus();
                          }}
                        >
                          <ShapeThumbnail item={item} />
                          {item.name}
                        </button>
                      ))}
                    </div>
                  ),
              )}
            {error && <p role="alert">{error}</p>}
          </div>,
          document.body,
        )}
    </div>
  );
}
