import type { CanvasElement, Project } from '../model.js';
import type { ComponentDefinition, ComponentInstance } from './model.js';

export const modelViewerId = 'user.model-viewer';
export interface ModelViewLabel {
  id: string;
  name: string;
}
export const playbackCommands = [
  {id:'scene:play',name:'播放场景运动'},
  {id:'scene:pause',name:'暂停场景运动'},
  {id:'scene:reset',name:'复位场景'},
];
export function withPlaybackCommands(views:ModelViewLabel[]){
  return [...views,...playbackCommands.filter(c=>!views.some(v=>v.id===c.id))];
}
export function modelActionsFor(project:Project, element?:CanvasElement){
  const views=modelViewsFor(project,element);
  const id=(element?.props.component as ComponentInstance|undefined)?.definitionId;
  // These shipped runtimes already implement scene commands, even when old metadata only lists cameras.
  if(views.length && id && /^user\.model-viewer@1\.(?:3|4)\.\d+$/.test(id))return withPlaybackCommands(views);
  return views;
}
// Only retire an editor-generated copy when every remaining project reference is gone.
export function modelAssetStillUsed(project: Project, id: string) {
  const { assets, assetNames, ...content } = project;
  function contains(value: unknown): boolean {
    if (typeof value === 'string') return value === id;
    if (!value || typeof value !== 'object') return false;
    return Object.entries(value).some(([key, child]) => key === id || contains(child));
  }
  return contains(content);
}
export function modelViewsFor(project: Project, element?: CanvasElement): ModelViewLabel[] {
  const instance = element?.props.component as ComponentInstance | undefined;
  if (!instance) return [];
  const definition = (
    project.componentDefinitions as Record<string, ComponentDefinition> | undefined
  )?.[instance.definitionId];
  if (definition?.componentId !== modelViewerId) return [];
  const views =
    instance.overrides.modelViews ??
    definition.parameters.find((p) => p.key === 'modelViews')?.default;
  return Array.isArray(views)
    ? views.filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string')
    : [];
}
