import type { AnimationConfig } from './animationCore.js';
import { makeAnimation } from './animationPresets.js';

export type TextEffectKind = NonNullable<AnimationConfig['textEffect']>['kind'];
export const textEffectNames: Record<TextEffectKind, string> = {
  ink: '渐变字色',
  enlarge: '逐渐放大',
  underline: '单下划线',
  double: '双下划线',
  wavy: '波浪下划线',
  characters: '逐字打字机',
  words: '逐词打字机',
  fade: '文字淡入',
  highlight: '渐显底纹',
};
export function makeTextAnimation(
  targetId: string,
  order: number,
  kind: TextEffectKind,
  range?: { start: number; text: string },
  color = '#d43b30',
  scale = 1.35,
): AnimationConfig {
  return {
    ...makeAnimation('custom', targetId, order),
    name: textEffectNames[kind] + ' · ' + (range ? range.text.slice(0, 16) : '全文'),
    color,
    tracks: [],
    duration: 1200,
    end: 'hold',
    category: ['fade', 'characters', 'words'].includes(kind) ? 'enter' : 'emphasis',
    textEffect: { kind, range, ...(kind==='enlarge' && scale!==1.35 ? {scale} : {}) },
  };
}
