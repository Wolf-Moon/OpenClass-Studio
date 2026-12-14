import { useEffect, useRef } from 'react';
import { panoramaJS, panoramaCSS } from './vendor';
import { mountPanorama, type PanoHooks } from './runtime';
import type { Tour, View } from './model';
import { tourAssets } from './model';
export function ensurePanorama() {
  if (!(window as any).pannellum) {
    const s = document.createElement('script');
    s.textContent = panoramaJS;
    document.head.append(s);
    s.remove();
  }
  if (!document.getElementById('oc-pano-css')) {
    const s = document.createElement('style');
    s.id = 'oc-pano-css';
    s.textContent = panoramaCSS;
    document.head.append(s);
  }
}
export function PanoramaSurface({
  tour,
  assets,
  hooks = {},
  control,
}: {
  tour: Tour;
  assets: Record<string, string>;
  hooks?: PanoHooks;
  control?: (v: ReturnType<typeof mountPanorama> | undefined) => void;
}) {
  const ref = useRef<HTMLDivElement>(null),
    latest = useRef(hooks);
  latest.current = hooks;
  // Parameter resolution returns a fresh clone even for focus/history updates.
  // Keep the viewer alive until the actual tour data changes, including across
  // pointerdown -> focus/blur -> pointerup while placing or dragging a hotspot.
  const tourKey = JSON.stringify(tour);
  // Adding an unrelated picture must not decode and upload the panorama again.
  const relevantAssets = useRef<Record<string, string>>({});
  const ids = tourAssets(tour);
  if (
    Object.keys(relevantAssets.current).length !== ids.length ||
    ids.some((id) => relevantAssets.current[id] !== assets[id])
  ) {
    relevantAssets.current = Object.fromEntries(ids.map((id) => [id, assets[id]]));
  }
  const panoAssets = relevantAssets.current;
  const camera = useRef<{ sceneId: string; view: View } | undefined>(undefined);
  useEffect(() => {
    ensurePanorama();
    const view = mountPanorama(ref.current!, tour, panoAssets, () => {}, {
      ...hooks,
      initialView:
        camera.current?.sceneId === (hooks.sceneId ?? tour.initialSceneId)
          ? camera.current.view
          : undefined,
      onSelectHotspot: (id) => latest.current.onSelectHotspot?.(id),
      onMark: (...args) => latest.current.onMark?.(...args),
      onMove: hooks.onMove ? (...args) => latest.current.onMove?.(...args) : undefined,
      onScene: (...args) => latest.current.onScene?.(...args),
      onView: (v) => latest.current.onView?.(v),
    });
    control?.(view);
    return () => {
      camera.current = { sceneId: hooks.sceneId ?? tour.initialSceneId, view: view.view() };
      control?.(undefined);
      view.dispose();
    };
  }, [tourKey, panoAssets, hooks.sceneId, hooks.placing, hooks.interactive]);
  return <div ref={ref} className="panorama-surface" style={{ width: '100%', height: '100%' }} />;
}
