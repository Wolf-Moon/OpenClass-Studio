import {GradientEditor} from './GradientEditor';
import {ColorInput} from './ColorInput';
import { linePatterns, defaultLinePattern, defaultRepeatUnit } from './linePattern';
import { NumberField } from './NumberField';
import type { CanvasElement } from './model';
export function ShapeProperties({
  element,
  onChange,
}: {
  element: CanvasElement;
  onChange: (props: CanvasElement['props']) => void;
}) {
  const filled = element.type === 'text' || element.type === 'rectangle' || element.type === 'ellipse';
  return (
    <>
      {['line', 'arrow'].includes(element.type) && (
        <fieldset>
          <legend>线条样式</legend>
          <label>
            重复图案
            <select
              value={element.props.linePattern?.kind ?? 'solid'}
              onChange={(e) =>
                onChange({
                  ...element.props,
                  linePattern: {
                    ...defaultLinePattern,
                    ...element.props.linePattern,
                    kind: e.target.value as any,
                    ...(e.target.value === 'repeat'
                      ? {
                          unit:
                            element.props.linePattern?.unit ?? structuredClone(defaultRepeatUnit),
                        }
                      : {}),
                  },
                })
              }
            >
              {Object.entries(linePatterns).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {element.props.linePattern?.kind === 'repeat' && element.props.linePattern.unit && (
            <>
              {(['width', 'height', 'spacing'] as const).map((key, i) => (
                <NumberField
                  key={key}
                  label={['单元宽度', '单元高度', '单元间距'][i]}
                  min={key === 'spacing' ? 0 : 1}
                  max={500}
                  value={element.props.linePattern!.unit![key]}
                  onChange={(value) =>
                    onChange({
                      ...element.props,
                      linePattern: {
                        ...element.props.linePattern!,
                        unit: { ...element.props.linePattern!.unit!, [key]: value },
                      },
                    })
                  }
                />
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={element.props.linePattern.unit.filled}
                  disabled={!element.props.linePattern.unit.closed}
                  onChange={(e) =>
                    onChange({
                      ...element.props,
                      linePattern: {
                        ...element.props.linePattern!,
                        unit: { ...element.props.linePattern!.unit!, filled: e.target.checked },
                      },
                    })
                  }
                />
                填充重复单元
              </label>
              <p>单元按原尺寸排列，仅显示完整单元；请让线条高度容纳单元高度。</p>
            </>
          )}
          {element.props.linePattern && (
            <>
              {(['period', 'amplitude', 'gap', 'headSize'] as const).map(
                (key, i) =>
                  (element.props.linePattern!.kind !== 'repeat' || key === 'headSize') && (
                    <NumberField
                      key={key}
                      label={['节距 / 波长', '波幅', '双线间距', '端点大小'][i]}
                      min={[4, 0, 0, 2][i]}
                      max={[500, 250, 100, 100][i]}
                      value={element.props.linePattern![key]}
                      onChange={(value) =>
                        onChange({
                          ...element.props,
                          linePattern: { ...element.props.linePattern!, [key]: value },
                        })
                      }
                    />
                  ),
              )}
              {(['start', 'end'] as const).map((key, i) => (
                <label key={key}>
                  {i ? '终点装饰' : '起点装饰'}
                  <select
                    value={element.props.linePattern![key]}
                    onChange={(e) =>
                      onChange({
                        ...element.props,
                        linePattern: {
                          ...element.props.linePattern!,
                          [key]: e.target.value as any,
                        },
                      })
                    }
                  >
                    <option value="none">无</option>
                    <option value="arrow">箭头</option>
                    <option value="circle">圆点</option>
                  </select>
                </label>
              ))}
              <p>调整长度会增加或减少重复单元，保留节距、线宽与端点大小。</p>
            </>
          )}
        </fieldset>
      )}

      {filled && (
        <>
          <label>
            <input
              type="checkbox"
              checked={!!element.props.outlineOnly}
              onChange={(e) => onChange({ ...element.props, outlineOnly: e.target.checked })}
            />
            仅显示轮廓
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!element.props.dashed}
              onChange={(e) => onChange({ ...element.props, dashed: e.target.checked })}
            />
            虚线边框
          </label>
          <label>
            渐变填充
            <input
              type="checkbox"
              checked={!!element.props.gradient}
              onChange={(e) =>
                onChange({
                  ...element.props,
                  gradient: e.target.checked
                    ? {
                        start:
                          element.props.fill === 'transparent' ? '#ffffff' : element.props.fill,
                        end: '#ffffff',
                        angle: 90,
                      }
                    : undefined,
                })
              }
            />
          </label>
          {element.props.gradient && <GradientEditor value={element.props.gradient} onChange={gradient=>onChange({...element.props,gradient})}/>}
        </>
      )}
      {element.connector && (
        <p className="hint">连接线跟随起终点对象；删除目标后保留最后位置并解除绑定。</p>
      )}

      {filled && (
        <label>
          填充
          <ColorInput
            type="color"
            value={element.props.fill}
            onChange={(event) => onChange({ ...element.props, fill: event.target.value })}
          />
        </label>
      )}
      {(['fill', 'stroke'] as const)
        .filter((key) => key === 'stroke' || filled)
        .map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={element.props[key] === 'transparent'}
              onChange={(e) =>
                onChange({
                  ...element.props,
                  [key]: e.target.checked ? 'transparent' : key === 'fill' ? '#ffffff' : '#000000',
                  ...(key === 'fill' && e.target.checked
                    ? { gradient: undefined, imageFill: undefined }
                    : {}),
                })
              }
            />
            {key === 'fill' ? '透明填充（空心）' : '透明边框（无边框）'}
          </label>
        ))}
      <label>
        {filled ? '边框颜色' : '线条颜色'}
        <ColorInput
          type="color"
          value={element.props.stroke}
          onChange={(event) => onChange({ ...element.props, stroke: event.target.value })}
        />
      </label>
      <label>
        {filled ? '边框宽度' : '线条宽度'}
        <input
          type="number"
          min="0"
          max="24"
          value={element.props.strokeWidth}
          onChange={(event) => {
            const width = Number(event.target.value);
            if (Number.isFinite(width))
              onChange({ ...element.props, strokeWidth: Math.max(0, Math.min(24, width)) });
          }}
        />
      </label>
    </>
  );
}
