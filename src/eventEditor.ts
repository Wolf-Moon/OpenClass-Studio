import type { CanvasElement, Project } from './model';
import type { MediaEnd } from './mediaEnd';
import { resolveComponent } from './components/resolve.js';
import type { Tour } from './panorama/model';
import { modelViewsFor } from './components/modelViews.js';
export const panoramaTriggers = ['sceneEnter','sceneLeave','hotspot','viewComplete'];
export function eventTour(project: Project, element: CanvasElement): Tour | undefined {
  if(element.type !== 'component') return;
  try {
    const resolved = resolveComponent(project, element);
    const tour = resolved.values.tour as Tour | undefined;
    if(resolved.definition.requiredCapabilities?.includes('panorama.v1') && Array.isArray(tour?.scenes)) return tour;
  } catch {}
}
export function eventTriggerSupported(project: Project, element: CanvasElement, trigger: string) {
  if(trigger === 'modelPoint') return modelViewsFor(project,element).length > 0;
  if(panoramaTriggers.includes(trigger)) return !!eventTour(project,element);
  if(trigger === 'ended') return ['audio','video'].includes(element.type);
  return ['click','drop'].includes(trigger);
}
export type EventEditorRequest = {elementId: string; trigger: NonNullable<MediaEnd['trigger']>; sourceId?: string; hotspotId?: string};
export function openEventEditor(request: EventEditorRequest) {
  window.dispatchEvent(new CustomEvent('openclass-edit-event',{detail:request}));
}
