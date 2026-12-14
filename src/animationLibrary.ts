import { animationCore, type AnimationConfig } from './animationCore';
export interface UserPreset {
  id: string;
  name: string;
  animation: AnimationConfig;
}
const key = 'openclass.animation-presets.v1';
export function loadAnimationPresets(): UserPreset[] {
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  if (raw.length > 2000000) throw Error('预设库超过容量限制');
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || list.length > 100) throw Error('预设库结构无效');
  for (const p of list) {
    if (typeof p.id !== 'string' || typeof p.name !== 'string') throw Error('预设元数据无效');
    animationCore.validate(p.animation);
  }
  return list;
}
export function saveAnimationPresets(list: UserPreset[]) {
  if (list.length > 100) throw Error('本地预设最多100个');
  list.forEach((p) => animationCore.validate(p.animation));
  const json = JSON.stringify(list);
  if (json.length > 2000000) throw Error('预设库超过容量限制');
  localStorage.setItem(key, json);
}
export function instantiatePreset(p: UserPreset, targetId: string, order: number): AnimationConfig {
  return {
    ...structuredClone(p.animation),
    id: crypto.randomUUID(),
    targetId,
    order,
    name: p.name,
    presetId: p.id,
  };
}
