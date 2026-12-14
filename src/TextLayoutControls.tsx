import type { ReactNode } from 'react';
import type { CanvasElement } from './model';
import { textLayoutStyle, textContentStyle, defaultTextLayout } from './textLayout';
import { NumberField } from './NumberField';
export function TextLayout({ element, children }: { element: CanvasElement; children: ReactNode }) {
  return element.props.textLayout ? (
    <div className="text-layout" style={textLayoutStyle(element)}>
      <div className="text-content" style={textContentStyle(element)}>
        {children}
      </div>
    </div>
  ) : (
    children
  );
}
export function TextLayoutProperties({
  element,
  patch,
}: {
  element: CanvasElement;
  patch: (p: Partial<CanvasElement['props']>) => void;
}) {
  const v = element.props.textLayout ?? defaultTextLayout;
  return (
    <section aria-label="文本框布局">
      <h4>文本框布局</h4>
      {(['top', 'right', 'bottom', 'left'] as const).map((key, i) => (
        <NumberField
          key={key}
          label={`${['上', '右', '下', '左'][i]}内边距`}
          min={0}
          max={500}
          value={v[key]}
          onChange={(value) => patch({ textLayout: { ...v, [key]: value } })}
        />
      ))}
      <label>
        垂直对齐
        <select
          aria-label="垂直对齐"
          value={v.vertical}
          onChange={(e) =>
            patch({ textLayout: { ...v, vertical: e.target.value as typeof v.vertical } })
          }
        >
          <option value="top">顶部</option>
          <option value="middle">居中</option>
          <option value="bottom">底部</option>
        </select>
      </label>
    </section>
  );
}
