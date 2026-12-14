import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function ToolbarMenu({
  label,
  children,
  wide = false,
  closeOnAction = true,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
  closeOnAction?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [position, setPosition] = useState({ left: 8, top: 8 });
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = trigger.current!.getBoundingClientRect();
      const height = Math.min(panel.current?.scrollHeight ?? 300, innerHeight - 16);
      const below = innerHeight - box.bottom - 14;
      setPosition({
        left: Math.max(8, Math.min(box.left, innerWidth - (wide ? 420 : 280) - 8)),
        top: below >= Math.min(height, 240) ? box.bottom + 6 : Math.max(8, box.top - height - 6),
      });
    };
    const outside = (e: PointerEvent) => {
      if (
        !panel.current?.contains(e.target as Node) &&
        !trigger.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    place();
    panel.current?.querySelector<HTMLElement>('button:not(:disabled),input,select')?.focus();
    // Observe outside presses before canvas gestures stop event propagation.
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', place);
    const scroll = (e: Event) => {
      if (!panel.current?.contains(e.target as Node)) place();
    };
    document.addEventListener('scroll', scroll, true);
    const observer = new ResizeObserver(place);
    if (panel.current) observer.observe(panel.current);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', scroll, true);
      observer.disconnect();
    };
  }, [open, wide]);
  return (
    <>
      <button
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {label}
        <span aria-hidden="true"> ▾</span>
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={panel}
            role="region"
            aria-label={label}
            className={`toolbar-popover ${wide ? 'wide' : ''}`}
            style={{ ...position, maxHeight: `calc(100vh - ${position.top + 8}px)` }}
            onClick={(e) => {
              if (closeOnAction && (e.target as HTMLElement).closest('button')) setOpen(false);
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
