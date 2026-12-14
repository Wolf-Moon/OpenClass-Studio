import { useState } from 'react';
import type { Dispatch } from 'react';
import type { Action } from './store';
import type { Slide } from './model';
import { type AnimationConfig, type Property, easingNames } from './animationCore';
import { NumberField } from './NumberField';
import {
  editEffectParameters,
  effectScale,
  hasAnimationDirection,
  hasEffectColor,
  motionDistance,
  setMotionDistance,
  setAnimationDirection,
  setEffectScale,
  setFrameValue,
} from './animationEffectParameters';
import { PopupFields } from './PopupFields';
import { defaultPopup, validatePopup } from './popup';
import { textEffectNames, type TextEffectKind } from './textAnimation';

const names: Record<Property, string> = {
  x: '水平位置（px）',
  y: '垂直位置（px）',
  scaleX: '水平缩放倍数',
  scaleY: '垂直缩放倍数',
  rotation: '旋转角度（°）',
  opacity: '不透明度（0～1）',
  glow: '发光半径（px）',
  blur: '模糊半径（px）',
  color: '颜色混合比例（0～1）',
  clip: '裁切比例（%）',
};
export function AnimationEffectFields({
  slide,
  animations,
  dispatch,
}: {
  slide: Slide;
  animations: AnimationConfig[];
  dispatch: Dispatch<Action>;
}) {
  const [property, setProperty] = useState<Property>('x'),
    [time, setTime] = useState(0),
    [error, setError] = useState('');
  if (!animations.length) return null;
  function apply(edit: (a: AnimationConfig) => AnimationConfig) {
    try {
      const patches = editEffectParameters(slide, new Set(animations.map((a) => a.id)), edit);
      if (patches.length) dispatch({ type: 'elements.patch', patches });
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }
  const directions = animations.filter(hasAnimationDirection).map((a) => a.direction ?? 'left');
  const colored = animations.filter(hasEffectColor);
  const colors = colored.map((a) => a.color ?? (a.textEffect ? '#d43b30' : '#ff8800'));
  const scales = animations.map(effectScale).filter((s): s is number => s !== undefined);
  const distances = animations
    .map(motionDistance)
    .filter((s): s is number => s !== undefined && s > 0);
  const tracks = animations.flatMap((a) => a.tracks);
  const properties = [...new Set(tracks.map((t) => t.property))];
  const prop = properties.includes(property) ? property : properties[0];
  const matching = tracks.filter((t) => t.property === prop);
  const times = [...new Set(matching.flatMap((t) => t.keys.map((k) => k.time)))].sort(
    (a, b) => a - b,
  );
  const at = times.includes(time) ? time : times[0];
  const values = matching.flatMap((t) => t.keys.filter((k) => k.time === at).map((k) => k.value));
  const mixed = (v: unknown[]) => new Set(v).size > 1;
  const tint = (color: string) =>
    apply((a) => (hasEffectColor(a) && a.color !== color ? { ...a, color } : a));
  const textStyle = (label: string, kinds: TextEffectKind[]) => {
    const current = animations.flatMap((a) =>
      a.textEffect && kinds.includes(a.textEffect.kind) ? [a.textEffect.kind] : [],
    );
    return (
      !!current.length && (
        <label>
          {label}
          <select
            aria-label={label}
            value={mixed(current) ? '' : current[0]}
            onChange={(e) => {
              const kind = e.target.value as TextEffectKind;
              apply((a) => {
                const fx = a.textEffect;
                if (!fx || !kinds.includes(fx.kind) || fx.kind === kind) return a;
                const oldName = textEffectNames[fx.kind] + ' · ';
                return {
                  ...a,
                  name: a.name.startsWith(oldName)
                    ? textEffectNames[kind] + ' · ' + a.name.slice(oldName.length)
                    : a.name,
                  textEffect: { ...fx, kind },
                };
              });
            }}
          >
            {mixed(current) && <option value="">多个值</option>}
            {kinds.map((k) => (
              <option key={k} value={k}>
                {textEffectNames[k]}
              </option>
            ))}
          </select>
        </label>
      )
    );
  };
  const popups = animations.filter((a) => a.mediaAction === 'popup');
  const typing = textStyle('打字机方式', ['characters', 'words']);
  if (!tracks.length && !scales.length && !colors.length && !popups.length && !typing) return null;
  return (
    <fieldset>
      <legend>{animations.length === 1 ? '效果参数' : '批量效果参数'}</legend>
      {animations.length > 1 && <small>每项修改只应用到支持该参数的所选动画。</small>}
      {typing}
      {textStyle('下划线样式', ['underline', 'double', 'wavy'])}
      {!!directions.length && (
        <label>
          效果方向
          <select
            aria-label="效果方向"
            value={mixed(directions) ? '' : directions[0]}
            onChange={(e) => apply((a) => setAnimationDirection(a, e.target.value))}
          >
            {mixed(directions) && <option value="">多个方向</option>}
            {['左', '右', '上', '下'].map((name, i) => (
              <option key={name} value={['left', 'right', 'up', 'down'][i]}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!scales.length && (
        <NumberField
          label="缩放倍数"
          commitOnBlur
          value={scales[0]}
          mixed={mixed(scales)}
          min={0.01}
          max={100}
          step={0.05}
          onChange={(v) => apply((a) => setEffectScale(a, v))}
        />
      )}
      {!!distances.length && (
        <NumberField
          label="移动幅度（px）"
          commitOnBlur
          value={distances[0]}
          mixed={mixed(distances)}
          min={0.01}
          max={100000}
          step={1}
          onChange={(v) => apply((a) => setMotionDistance(a, v))}
        />
      )}
      {!!colors.length && (
        <label>
          动画颜色
          <input
            type="color"
            aria-label="动画颜色"
            value={colors[0] === 'transparent' ? '#000000' : colors[0]}
            onChange={(e) => tint(e.target.value)}
          />
          {mixed(colors) && (
            <button
              type="button"
              onClick={() => tint(colors[0] === 'transparent' ? '#000000' : colors[0])}
            >
              统一为当前色
            </button>
          )}
          {colored.every((a) => !a.textEffect) && (
            <button type="button" onClick={() => tint('transparent')}>
              透明
            </button>
          )}
        </label>
      )}
      {!!properties.length && (
        <details>
          <summary>关键帧参数</summary>
          <label>
            动画属性
            <select
              aria-label="关键帧属性"
              value={prop}
              onChange={(e) => {
                setProperty(e.target.value as Property);
                setTime(0);
              }}
            >
              {properties.map((p) => (
                <option key={p} value={p}>
                  {names[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            动画进度
            <select
              aria-label="关键帧进度"
              value={at}
              onChange={(e) => setTime(Number(e.target.value))}
            >
              {times.map((t) => (
                <option key={t} value={t}>
                  {Number((100 * t).toFixed(3))}%
                </option>
              ))}
            </select>
          </label>
          <NumberField
            label={names[prop]}
            value={values[0]}
            mixed={mixed(values)}
            commitOnBlur
            step={0.01}
            min={['opacity','color','clip','glow','blur'].includes(prop)?0:-100000}
            max={prop==='opacity'||prop==='color'?1:prop==='clip'?100:100000}
            onChange={(v) => apply((a) => setFrameValue(a, prop, at, v))}
          />
          {animations.length > 1 && (
            <small>此处有 {values.length} 个动画包含相同属性和进度的关键帧。</small>
          )}
          {matching.some((t) => t.keys.some((k, i) => k.time === at && i < t.keys.length - 1)) && (
            <label>
              到下一帧的缓动
              <select
                aria-label="到下一帧的缓动"
                value=""
                onChange={(e) => {
                  const name = e.target.value;
                  apply((a) =>
                    !a.tracks.some(
                      (t) =>
                        t.property === prop &&
                        t.keys.some((k, i) => k.time === at && i < t.keys.length - 1),
                    )
                      ? a
                      : {
                          ...a,
                          tracks: a.tracks.map((t) =>
                            t.property !== prop
                              ? t
                              : {
                                  ...t,
                                  keys: t.keys.map((k, i) =>
                                    k.time !== at || i === t.keys.length - 1
                                      ? k
                                      : {
                                          ...k,
                                          interpolation: name === 'hold' ? 'hold' : 'linear',
                                          easing: {
                                            type: 'preset',
                                            name: name === 'hold' ? 'linear' : name,
                                          },
                                        },
                                  ),
                                },
                          ),
                        },
                  );
                }}
              >
                <option value="">选择缓动</option>
                <option value="hold">保持到下一帧</option>
                {easingNames.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          )}
        </details>
      )}
      {!!popups.length && (
        <PopupFields
          value={popups[0].popup}
          onChange={(value) => {
            const original = popups[0].popup ?? defaultPopup;
            const changed =
              value &&
              Object.fromEntries(
                Object.entries(value).filter(
                  ([k, v]) => original[k as keyof typeof original] !== v,
                ),
              );
            apply((a) => {
              if (a.mediaAction !== 'popup') return a;
              const popup = value ? { ...(a.popup ?? defaultPopup), ...changed } : undefined;
              if (popup) validatePopup(popup);
              return { ...a, popup };
            });
          }}
        />
      )}
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
}
