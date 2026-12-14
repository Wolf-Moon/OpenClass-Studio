import { FontSelect, fontDisplayName, useLocalFonts } from './LocalFonts';
import { validFontFamily } from './fontNames';
import { textFonts } from './textRuns.js';
import { useState, type Dispatch } from 'react';
import type { Project } from './model';
import type { Action } from './store';
export const themes = {
  blue: { background: '#ffffff', text: '#17233d', accent: '#315fcb' },
  earth: { background: '#fff7ed', text: '#431407', accent: '#c2410c' },
  chalk: { background: '#142c25', text: '#f0fdf4', accent: '#4ade80' },
};
export function BulkStyleControls({
  project,
  dispatch,
}: {
  project: Project;
  dispatch: Dispatch<Action>;
}) {
  useLocalFonts();
  const [from, setFrom] = useState('*'),
    [to, setTo] = useState('Arial'),
    [theme, setTheme] = useState<keyof typeof themes>('blue');
  const fonts = [
    ...new Set(
      project.slides.flatMap((s) => s.elements.filter((e) => e.type === 'text').flatMap(textFonts)),
    ),
  ];
  return (
    <details>
      <summary>批量字体与主题</summary>
      <p className="hint">作用于全部页面（包含隐藏页及锁定对象），一次撤销可恢复。</p>
      <label>
        原字体
<FontSelect label="原字体" value={from} extra={["*",...fonts]} only onChange={setFrom}/>
      </label>
      <label>
        替换为字体
        <FontSelect
          label="替换为字体"
          value={to}
          extra={project.fonts?.map((f) => f.family)}
          onChange={setTo}
        />
      </label>
      <button
        disabled={!validFontFamily(to) || !to.trim()}
        onClick={() => dispatch({ type: 'project.font', from, to: to.trim() })}
      >
        批量替换字体
      </button>
      <label>
        颜色主题
        <select
          aria-label="颜色主题"
          value={theme}
          onChange={(e) => setTheme(e.target.value as keyof typeof themes)}
        >
          <option value="blue">蓝白课堂</option>
          <option value="earth">暖色课堂</option>
          <option value="chalk">深绿黑板</option>
        </select>
      </label>
      <button onClick={() => dispatch({ type: 'project.theme', theme: themes[theme] })}>
        应用颜色主题
      </button>
    </details>
  );
}
