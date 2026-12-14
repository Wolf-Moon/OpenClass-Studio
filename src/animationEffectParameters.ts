import { animationCore, type AnimationConfig, type Property, type Track } from './animationCore.js';
import type { Slide } from './model.js';
import type { Patch } from './store';

const movingPresets = [
  'fly-in',
  'fly-out',
  'shake',
  'float-in',
  'line',
  'polyline',
  'arc',
  'circle',
];
const axisScalePresets = ['expand', 'collapse'];
const isMotion = (track: Track) => track.property === 'x' || track.property === 'y';
const isScale = (track: Track) => track.property === 'scaleX' || track.property === 'scaleY';

export function hasAnimationDirection(a: AnimationConfig) {
  return (
    a.tracks.some((t) => t.property === 'clip') ||
    (movingPresets.includes(a.presetId ?? '') && a.tracks.some(isMotion)) ||
    (axisScalePresets.includes(a.presetId ?? '') && a.tracks.some(isScale))
  );
}
export function setAnimationDirection(a: AnimationConfig, direction: string): AnimationConfig {
  if (!hasAnimationDirection(a) || direction === (a.direction ?? 'left')) return a;
  const vertical = (d: string) => d === 'up' || d === 'down';
  const sign = (d: string) => (d === 'left' || d === 'up' ? -1 : 1);
  const from = a.direction ?? 'left',
    swap = vertical(direction) !== vertical(from);
  const tracks = a.tracks.map((t) => {
    if (isScale(t) && swap && axisScalePresets.includes(a.presetId ?? ''))
      return {
        ...t,
        property: t.property === 'scaleX' ? ('scaleY' as const) : ('scaleX' as const),
      };
    if (!isMotion(t) || !movingPresets.includes(a.presetId ?? '')) return t;
    const primary = t.property === (vertical(from) ? 'y' : 'x');
    const property = swap ? (t.property === 'x' ? 'y' : 'x') : t.property;
    return {
      ...t,
      property,
      keys:
        primary && sign(from) !== sign(direction)
          ? t.keys.map((k) => ({ ...k, value: -k.value }))
          : t.keys,
    };
  });
  return { ...a, direction, tracks };
}

export function hasEffectColor(a: AnimationConfig) {
  return (
    ['ink', 'highlight', 'underline', 'double', 'wavy'].includes(a.textEffect?.kind ?? '') ||
    a.tracks.some((t) => t.property === 'glow' || t.property === 'color')
  );
}

export function motionDistance(a: AnimationConfig) {
  if (a.mode !== 'relative' || !movingPresets.includes(a.presetId ?? '')) return;
  const primary = a.direction === 'up' || a.direction === 'down' ? 'y' : 'x';
  const keys = a.tracks.find((t) => t.property === primary)?.keys;
  if (keys?.length) return Math.max(...keys.map((k) => Math.abs(k.value)));
}
export function setMotionDistance(a: AnimationConfig, distance: number): AnimationConfig {
  const old = motionDistance(a);
  if (!old || old === distance) return a;
  return {
    ...a,
    tracks: a.tracks.map((t) =>
      !isMotion(t)
        ? t
        : { ...t, keys: t.keys.map((k) => ({ ...k, value: (k.value / old) * distance })) },
    ),
  };
}

// Keep the neutral pose and other keyframes intact (e.g. the rebound after a bounce).
function scaleKey(a: AnimationConfig, t: Track) {
  switch (a.presetId) {
    case 'zoom-in':
    case 'expand':
      return 0;
    case 'grow-out':
    case 'shrink-out':
    case 'collapse':
      return t.keys.length - 1;
    case 'pulse':
    case 'grow':
    case 'bounce-in':
      return Math.min(1, t.keys.length - 1);
    default:
      return -1;
  }
}
export function effectScale(a: AnimationConfig) {
  if (a.textEffect?.kind === 'enlarge') return a.textEffect.scale ?? 1.35;
  const t = a.tracks.find(isScale);
  return t?.keys[scaleKey(a, t)]?.value;
}
export function setEffectScale(a: AnimationConfig, scale: number): AnimationConfig {
  if (a.textEffect?.kind === 'enlarge') return { ...a, textEffect: { ...a.textEffect, scale } };
  if (effectScale(a) === undefined) return a;
  return {
    ...a,
    tracks: a.tracks.map((t) => {
      if (!isScale(t)) return t;
      const index = scaleKey(a, t);
      return { ...t, keys: t.keys.map((k, i) => (i === index ? { ...k, value: scale } : k)) };
    }),
  };
}
export function setFrameValue(a: AnimationConfig, property: Property, time: number, value: number) {
  if (
    !a.tracks.some(
      (t) => t.property === property && t.keys.some((k) => k.time === time && k.value !== value),
    )
  )
    return a;
  return {
    ...a,
    tracks: a.tracks.map((t) =>
      t.property !== property
        ? t
        : { ...t, keys: t.keys.map((k) => (k.time === time ? { ...k, value } : k)) },
    ),
  };
}

export function editEffectParameters(
  slide: Slide,
  ids: Set<string>,
  edit: (a: AnimationConfig) => AnimationConfig,
): Patch[] {
  const patches: Patch[] = [];
  for (const e of slide.elements) {
    let changed = false;
    const animations = e.animations?.map((a) => {
      if (!a || !ids.has(a.id)) return a;
      const next = edit(a);
      if (next !== a) {
        if (e.locked) throw Error('所选动画包含锁定对象');
        animationCore.validate(next);
        changed = true;
      }
      return next;
    });
    if (changed) patches.push({ id: e.id, animations });
  }
  return patches;
}
