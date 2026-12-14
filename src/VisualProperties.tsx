import {ColorInput} from './ColorInput';
import { outlineOf } from './outline';
import type { CanvasElement } from './model';
import type { Patch } from './store';
import { NumberField } from './NumberField';
import { shadowOf, supportsShadow, type Shadow } from './visualEffects';

export function VisualProperties({
  items,
  patch,
}: {
  items: CanvasElement[];
  patch: (patches: Patch[]) => void;
}) {
  const shadows = items.map(shadowOf),
    first = shadows[0];
  const mixed = (key: keyof Shadow) => shadows.some((s) => s[key] !== first[key]);
  const update = (value: Partial<Shadow>) =>
    patch(items.map((e) => ({ id: e.id, props: { shadow: { ...shadowOf(e), ...value } } })));
  return (
    <section aria-label="圆角与阴影">
      {items.every(
        (e) =>
          ['rectangle', 'ellipse', 'image'].includes(e.type) && outlineOf(e).type === 'rectangle',
      ) && (
        <NumberField
          label="圆角半径"
          min={0}
          max={Math.min(...items.map((e) => Math.min(e.width, e.height) / 2))}
          value={items[0].props.cornerRadius ?? 0}
          mixed={items.some(
            (e) => (e.props.cornerRadius ?? 0) !== (items[0].props.cornerRadius ?? 0),
          )}
          onChange={(cornerRadius) =>
            patch(items.map((e) => ({ id: e.id, props: { cornerRadius } })))
          }
        />
      )}
      {!items.every((e) => supportsShadow(e.type)) ? (
        <p className="hint">阴影仅支持文本、图片、矩形和椭圆；请单独选择支持的对象。</p>
      ) : (
        <>
          <label>
            对象阴影
            <select
              aria-label="对象阴影"
              value={mixed('enabled') ? 'mixed' : String(first.enabled)}
              onChange={(e) => update({ enabled: e.target.value === 'true' })}
            >
              <option value="mixed" disabled>
                多个值
              </option>
              <option value="false">关闭</option>
              <option value="true">开启</option>
            </select>
          </label>
          {shadows.some((s) => s.enabled) && (
            <>
              <label>
                阴影颜色{mixed('color') && <span>多个值</span>}
                <ColorInput
                  aria-label="阴影颜色"
                  type="color"
                  value={first.color}
                  onChange={(e) => update({ color: e.target.value })}
                />
              </label>
              {(['opacity', 'offsetX', 'offsetY', 'blur'] as const).map((key) => (
                <NumberField
                  key={key}
                  label={
                    {
                      opacity: '阴影透明度 (%)',
                      offsetX: '阴影 X 偏移',
                      offsetY: '阴影 Y 偏移',
                      blur: '阴影模糊',
                    }[key]
                  }
                  value={key === 'opacity' ? (1 - first.opacity) * 100 : first[key]}
                  mixed={mixed(key)}
                  min={key.startsWith('offset') ? -200 : 0}
                  max={key === 'opacity' || key === 'blur' ? 100 : 200}
                  step={1}
                  onChange={(value) =>
                    update({ [key]: key === 'opacity' ? 1 - value / 100 : value })
                  }
                />
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
