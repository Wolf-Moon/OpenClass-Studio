import { useState } from 'react';
import { appearanceDesigns, appearancePalettes, appearanceTokens } from './appearancePresets';

export function AppearancePresetPicker({
  onSelect,
}: {
  onSelect: (design: string, palette: string) => void;
}) {
  const [design, setDesign] = useState('soft');
  const [palette, setPalette] = useState('ocean');
  const [applied, setApplied] = useState(false);
  const { palette: c } = appearanceTokens(design, palette);
  return (
    <details aria-label="组件样式预设" open>
      <summary>样式预设与配色</summary>
      <p>选择设计和颜色后，点击预览。内容、交互、位置和大小保持不变，可继续微调。</p>
      <div role="group" aria-label="设计样式" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {appearanceDesigns.map((d) => (
          <button
            key={d.id}
            type="button"
            aria-pressed={design === d.id}
            aria-label={`设计：${d.name}`}
            title={d.description}
            onClick={() => {
              setDesign(d.id);
              setApplied(false);
            }}
            style={{
              width: 152,
              padding: 8,
              border: `2px solid ${design === d.id ? '#315fcb' : '#cbd5e1'}`,
              background: '#fff',
              color: '#17233d',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                display: 'block',
                padding: 9,
                marginBottom: 5,
                background: d.id === 'minimal' ? c.accent : c.paper,
                borderRadius: d.radius / 2,
              }}
            >
              <span
                style={{
                  display: 'block',
                  height: 9,
                  width: '65%',
                  background: d.id === 'minimal' ? c.onAccent : c.accent,
                  borderRadius: d.radius / 2,
                  marginBottom: 5,
                }}
              />
              <span
                style={{
                  display: 'block',
                  height: 22,
                  background:
                    d.id === 'outline'
                      ? 'transparent'
                      : d.id === 'minimal'
                        ? c.accent
                        : d.id === 'paper'
                          ? c.paper
                          : c.panel,
                  border: `${d.border}px ${d.id === 'outline' ? 'dashed' : d.id === 'paper' ? 'double' : 'solid'} ${d.id === 'playful' || d.id === 'paper' ? c.ink : c.border}`,
                  boxShadow:
                    d.id === 'soft'
                      ? '0 4px 8px #17233d33'
                      : ['playful', 'paper'].includes(d.id)
                        ? `4px 4px 0 ${c.ink}`
                        : undefined,
                  borderRadius: d.radius / 2,
                }}
              />
            </span>
            {d.name}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label="颜色方案"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}
      >
        {appearancePalettes.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-label={`配色：${p.name}`}
            aria-pressed={palette === p.id}
            onClick={() => {
              setPalette(p.id);
              setApplied(false);
            }}
            style={{
              padding: '6px 10px',
              border: `2px solid ${palette === p.id ? '#315fcb' : '#cbd5e1'}`,
              background: p.paper,
              color: p.ink,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: p.accent,
                marginRight: 5,
              }}
            />
            {p.name}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => {
          onSelect(design, palette);
          setApplied(true);
        }}
        style={{ marginTop: 10 }}
      >
        预览所选样式
      </button>
      <span role="status" style={{ marginLeft: 10 }}>
        {applied ? '已更新预览，点击编辑器的应用按钮保存' : '选择后预览，不会立即保存'}
      </span>
    </details>
  );
}
