import {ColorInput} from './ColorInput';
import { FontSelect } from './LocalFonts';
import { NumberField } from './NumberField';
import type { TextStyle } from './textRuns';
export function TextStyleFields({
  value,
  onChange,
  label,
  fonts = [],
}: {
  value: TextStyle;
  onChange: (p: TextStyle) => void;
  label: string;
  fonts?: string[];
}) {
  return (
    <details>
      <summary>{label}</summary>
      <label>
        {label}字体
        <FontSelect
          label={label + '字体'}
          value={value.fontFamily ?? 'Arial'}
          extra={fonts}
          onChange={(fontFamily) => onChange({ fontFamily })}
        />
      </label>
      <NumberField
        label={label + '字号'}
        value={value.fontSize ?? 24}
        min={8}
        max={240}
        onChange={(fontSize) => onChange({ fontSize })}
      />
      <label>
        {label}颜色
        <ColorInput
          aria-label={label + '颜色'}
          type="color"
          value={value.color ?? '#183047'}
          onChange={(e) => onChange({ color: e.target.value })}
        />
      </label>
      {(['bold', 'italic', 'underline'] as const).map((key, i) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={!!value[key]}
            onChange={(e) => onChange({ [key]: e.target.checked })}
          />
          {label + ['加粗', '倾斜', '下划线'][i]}
        </label>
      ))}
    </details>
  );
}
