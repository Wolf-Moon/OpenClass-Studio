import type { CanvasElement } from './model';
import { NumberField } from './NumberField';
import { paragraphsOf, paragraphPatch, type Paragraph } from './paragraphs';
export function ParagraphProperties({
  element,
  range,
  patch,
}: {
  element: CanvasElement;
  range?: { start: number; end: number };
  patch: (props: Partial<CanvasElement['props']>) => void;
}) {
  const paragraphs = paragraphsOf(element),
    indices = paragraphs
      .map((_, i) => i)
      .filter((i) => !range || (i >= range.start && i <= range.end)),
    chosen = indices.map((i) => paragraphs[i]);
  const change = (values: Partial<Paragraph>) =>
    patch(
      paragraphPatch(paragraphs.map((p, i) => (indices.includes(i) ? { ...p, ...values } : p))),
    );
  return (
    <div>
      <h4>段落排版</h4>
      <p className="hint">
        {range ? '应用于文字选区所在段落' : '应用于全部段落'}；文本超出边界时导出裁切。
      </p>
      <label>
        行距预设
        <select value="" onChange={(e) => change({ lineHeight: Number(e.target.value),lineHeightMode:'multiple' })}>
          <option value="" disabled>
            选择行距
          </option>
          {[1, 1.2, 1.5, 2].map((v) => (
            <option key={v} value={v}>
              {v} 倍
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label="段落字号"
        value={chosen[0]?.fontSize ?? element.props.fontSize}
        min={8}
        max={240}
        mixed={chosen.some(
          (p) =>
            (p.fontSize ?? element.props.fontSize) !==
            (chosen[0]?.fontSize ?? element.props.fontSize),
        )}
        onChange={(fontSize) => change({ fontSize })}
      />
      <label>行距类型<select aria-label="行距类型" value={chosen[0]?.lineHeightMode??'multiple'} onChange={e=>{
        const mode=e.target.value as 'multiple'|'fixed';const first=chosen[0];
        if(mode===(first?.lineHeightMode??'multiple'))return;
        const size=first?.fontSize??element.props.fontSize;
        change({lineHeightMode:mode,lineHeight:mode==='fixed'?Math.max(1,Math.min(2000,(first?.lineHeight??1.2)*size)):Math.max(.1,Math.min(20,(first?.lineHeight??24)/size))});
      }}><option value="multiple">倍数行距</option><option value="fixed">固定行距（像素）</option></select></label>
      <NumberField commitOnBlur label={chosen[0]?.lineHeightMode==='fixed'?'固定行距 px':'行距倍率'} value={chosen[0]?.lineHeight??1.2} min={chosen[0]?.lineHeightMode==='fixed'?1:.1} max={chosen[0]?.lineHeightMode==='fixed'?2000:20} step={.1} onChange={lineHeight=>change({lineHeight})}/>
      <NumberField commitOnBlur label="段落字间距 px" value={chosen[0]?.letterSpacing??0} min={-100} max={1000} step={.1} onChange={letterSpacing=>change({letterSpacing})}/>
      <label>特殊缩进<select aria-label="特殊缩进" value={(chosen[0]?.firstLineIndent??0)<0?'hanging':(chosen[0]?.firstLineIndent??0)>0?'first':'none'} onChange={e=>change({firstLineIndent:e.target.value==='none'?0:(e.target.value==='hanging'?-1:1)*(Math.abs(chosen[0]?.firstLineIndent??0)||2*(chosen[0]?.fontSize??element.props.fontSize))})}><option value="none">无</option><option value="first">首行缩进</option><option value="hanging">悬挂缩进</option></select></label>
      <NumberField commitOnBlur label="缩进距离 px（负值为悬挂）" value={chosen[0]?.firstLineIndent??0} min={-2000} max={2000} step={1} onChange={firstLineIndent=>change({firstLineIndent})}/>
      {(['before','after'] as const).map(key=><NumberField key={key} label={key==='before'?'段前间距':'段后间距'} value={chosen[0]?.[key]??0} min={0} max={120} onChange={v=>change({[key]:v})}/>)}
      <label>
        列表类型
        <select
          value={
            chosen.some((p) => p.list !== chosen[0].list) ? 'mixed' : (chosen[0]?.list ?? 'none')
          }
          onChange={(e) => change({ list: e.target.value as Paragraph['list'] })}
        >
          <option value="mixed" disabled>
            多个值
          </option>
          <option value="none">无列表</option>
          <option value="bullet">圆点列表</option>
          <option value="number">编号列表</option>
        </select>
      </label>
      <label>
        列表级别
        <select
          value={
            chosen.some((p) => p.level !== chosen[0].level) ? 'mixed' : (chosen[0]?.level ?? 0)
          }
          onChange={(e) => change({ level: Number(e.target.value) })}
        >
          <option value="mixed" disabled>
            多个值
          </option>
          {[0, 1, 2].map((i) => (
            <option key={i} value={i}>
              第 {i + 1} 级
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
