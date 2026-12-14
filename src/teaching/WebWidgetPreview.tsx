import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { skinMediaMarkup, skinStyle } from '../appearanceSkin';
import { applyWidgetSkins } from '../widgetSkins';
import { HtmlFirstFrame } from './HtmlFirstFrame';
import { mountTeachingWidgets } from './widgetRuntime';
import { webFrameLayout } from './webFrame';
import type { TeachingWidget } from './widgets';

interface Props {
  widget: TeachingWidget;
  assets?: Record<string, string>;
  width: number;
  height: number;
}

export function WebWidgetPreview({ widget, assets, width, height }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ slot: HTMLElement; width: number; height: number }>();
  const hidden = webFrameLayout(widget).hidden;
  useLayoutEffect(() => {
    if (hidden) return;
    // Use the player's layout in a detached tree. Only the editor's sandboxed
    // preview is ever attached, so the page cannot start a live classroom.
    const scene = document.createElement('div');
    const container = document.createElement('div');
    const resources: string[] = [];
    const bridgeResources: Record<string, number> = Object.create(null);
    const skin = widget.appearance;
    for (const part of [skin?.surface, ...Object.values(skin?.parts ?? {})]) {
      const id = part?.media?.assetId;
      if (id && assets?.[id]) bridgeResources[id] = resources.push(assets[id]) - 1;
    }
    container.dataset.teachingWidget = JSON.stringify({ widget, bridgeResources });
    scene.append(container);
    const dispose = mountTeachingWidgets(scene, resources, { previewWeb: true });
    applyWidgetSkins(scene, resources, skinStyle, skinMediaMarkup);
    const frame = container.querySelector('iframe')!;
    const slot = document.createElement('div');
    slot.style.cssText = frame.style.cssText;
    slot.hidden = frame.hidden;
    frame.replaceWith(slot);
    host.current!.replaceChildren(...container.childNodes);
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setViewport({ slot, width, height });
    });
    observer.observe(slot);
    return () => {
      observer.disconnect();
      dispose();
    };
  }, [hidden, widget, assets]);

  const preview = (w: number, h: number) => (
    <HtmlFirstFrame
      hideScrollbars={widget.hideScrollbars}
      autoFit={widget.autoFitWeb}
      src={assets?.[widget.assetId ?? ''] || widget.url}
      width={w}
      height={h}
      assets={Object.fromEntries((widget.assetReferences ?? [])
        .filter(id => assets?.[id]).map(id => [id, assets![id]]))}
    />
  );
  if (hidden) return preview(width, height);
  return (
    <div ref={host} style={{ width: '100%', height: '100%', pointerEvents: 'none' }}>
      {viewport && viewport.width > 0 && viewport.height > 0 &&
        createPortal(preview(viewport.width, viewport.height), viewport.slot)}
    </div>
  );
}
