import { namedItemLabel } from '../displayNames';
import { useEffect, useState } from 'react';
import type { EditorState } from '../store';
import { resolveComponent } from '../components/resolve';
import { isPanorama, type Tour } from '../panorama/model';
import { lastPanoMark, panoMarkEvent } from '../panorama/PanoramaEditor';
export function usePanoramaScope(state: EditorState) {
  const [hotspotId, setHotspotId] = useState('');
  const [sceneId, setSceneId] = useState(''),
    [tick, setTick] = useState(0);
  useEffect(() => {
    const f = () => setTick((v) => v + 1);
    window.addEventListener(panoMarkEvent, f);
    return () => window.removeEventListener(panoMarkEvent, f);
  }, []);
  const e =
    state.selection.length === 1
      ? state.project.slides
          .find((s) => s.id === state.slideId)
          ?.elements.find((e) => e.id === state.selection[0])
      : undefined;
  let tour: Tour | undefined;
  try {
    if (e?.type === 'component') {
      const r = resolveComponent(state.project, e);
      if (isPanorama(r.definition)) tour = r.values.tour as Tour;
    }
  } catch {}
  const active = !!tour?.scenes.some((s) => s.id === sceneId),
    mark =
      lastPanoMark?.projectId === state.project.projectId &&
      lastPanoMark.elementId === e?.id &&
      (!active || lastPanoMark.sceneId === sceneId)
        ? lastPanoMark
        : undefined;
  return {
    sceneId: active ? sceneId : '',
    mark,
    hotspotId: tour?.scenes.find((s) => s.id === sceneId)?.hotspots.some((h) => h.id === hotspotId)
      ? hotspotId
      : undefined,
    bindingControl: active ? (
      <label>
        全景资源绑定位置
        <select
          aria-label="AI全景资源位置"
          value={hotspotId}
          onChange={(e) => setHotspotId(e.target.value)}
        >
          <option value="">场景全景背景（图片或视频）</option>
          {tour?.scenes
            .find((s) => s.id === sceneId)
            ?.hotspots.filter((h) => h.action === 'info' || h.action === 'media')
            .map((h) => (
              <option key={h.id} value={h.id}>
                {namedItemLabel(h, tour!.scenes.find((s) => s.id === sceneId)!.hotspots, '热点')}
              </option>
            ))}
        </select>
      </label>
    ) : null,
    key: JSON.stringify([e?.id, sceneId, mark, tick]),
    control: tour ? (
      <label>
        全景场景授权（选择后仅修改该场景）
        <select
          aria-label="AI全景场景范围"
          value={active ? sceneId : ''}
          onChange={(e) => setSceneId(e.target.value)}
        >
          <option value="">沿用上方授权范围</option>
          {tour.scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {namedItemLabel(s, tour.scenes, '场景')}
            </option>
          ))}
        </select>
        {mark && (
          <small>
            用户标记：yaw {mark.yaw.toFixed(2)}°，pitch {mark.pitch.toFixed(2)}°
          </small>
        )}
      </label>
    ) : null,
  };
}
