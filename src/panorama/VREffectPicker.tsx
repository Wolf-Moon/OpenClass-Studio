import { effectDefaults, effectNames } from '../transitions/catalog';
import { builtInAnimations } from '../libraries/animations';
import { useAnimationPackages } from '../libraries/useAnimationPackages';
import { defaultEffect, type PanoEffect } from './advancedModel';
const styles = [
  ['fade', '黑场淡化'],
  ['portal', '星门'],
  ['tunnel', '穿越光环'],
  ['iris', '圆形展开'],
] as const;
// Compare values, not JSON key order; saved/reopened packages may reorder fields.
function signature(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(signature).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => JSON.stringify(k) + ':' + signature(v))
        .join(',') +
      '}'
    );
  return JSON.stringify(value) ?? '';
}
export function VREffectPicker({
  value,
  onChange,
  label = '效果',
  allowNone = false,
}: {
  value?: PanoEffect;
  onChange: (value: PanoEffect | undefined) => void;
  label?: string;
  allowNone?: boolean;
}) {
  const { rows, error } = useAnimationPackages();
  const templates = builtInAnimations().filter(
    (p) =>
      p.kind === 'panorama' &&
      !p.id.startsWith('effect-pano-') &&
      !['panorama-portal', 'panorama-tunnel', 'panorama-iris', 'panorama-fade'].includes(p.id),
  );
  const options = [
    ...templates.map((p) => ({
      key: 'builtin:' + p.id,
      name: p.name,
      value: p.panorama!,
      group: '内置参数模板',
    })),
    ...rows
      .filter((r) => r.item.kind === 'panorama')
      .map((r) => ({
        key: 'library:' + r.id,
        name: r.item.name,
        value: r.item.panorama!,
        group: r.source === 'mine' ? '我的动画' : '导入动画',
      })),
  ];
  const selected = value
    ? options.find((p) => signature(p.value) === signature(value))?.key
    : undefined;
  return (
    <>
      <label>
        {label}
        <select
          aria-label={label}
          value={!value ? 'none' : (selected ?? 'current')}
          onChange={(e) => {
            if (e.target.value === 'none') {
              onChange(undefined);
              return;
            }
            const found = options.find((p) => p.key === e.target.value);
            if (found) onChange(structuredClone(found.value));
            else if (e.target.value.startsWith('effect:'))
              onChange({
                ...defaultEffect(),
                style: 'effect',
                effect: effectDefaults(e.target.value.slice(7) as keyof typeof effectNames),
              });
            else if (styles.some(([id]) => id === e.target.value))
              onChange({
                ...(value ?? defaultEffect()),
                style: e.target.value as PanoEffect['style'],
              });
          }}
        >
          {allowNone && <option value="none">直接切换（无特效）</option>}
          {value && !selected && (
            <option value="current">
              当前设置 ·{' '}
              {(value.style === 'effect' && value.effect
                ? effectNames[value.effect.kind]
                : styles.find(([id]) => id === value.style)?.[1]) ?? value.style}
            </option>
          )}
          <optgroup label="新增场景转场">
            {Object.entries(effectNames).map(([id, name]) => (
              <option key={id} value={'effect:' + id}>
                {name}
              </option>
            ))}
          </optgroup>
          <optgroup label="转场类型">
            {styles.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </optgroup>
          {['内置参数模板', '导入动画', '我的动画'].map((group) => (
            <optgroup key={group} label={group}>
              {options
                .filter((p) => p.group === group)
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {error && <p role="alert">全景动画库读取提示：{error}</p>}
    </>
  );
}
