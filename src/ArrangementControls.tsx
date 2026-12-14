import { NumberField } from './NumberField';
import type { SnapSettings } from './arrangement';
export function ArrangementControls({
  settings,
  onChange,
}: {
  settings: SnapSettings;
  onChange: (value: SnapSettings) => void;
}) {
  return (
    <div className="arrangement-controls" aria-label="画布辅助">
      {(['showGrid', 'grid', 'objects'] as const).map((key, i) => (
        <label key={key}>
          <input
            type="checkbox"
            checked={settings[key]}
            onChange={(e) => onChange({ ...settings, [key]: e.target.checked })}
          />
          {['显示网格', '网格吸附', '对象吸附'][i]}
        </label>
      ))}
      <NumberField
        label="网格间距"
        value={settings.spacing}
        min={2}
        max={200}
        onChange={(spacing) => onChange({ ...settings, spacing })}
      />
      <span className="hint">Alt 临时关闭吸附</span>
    </div>
  );
}
