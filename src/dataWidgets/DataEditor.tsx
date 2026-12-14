import { ColorInput } from '../ColorInput';
import { AppearancePresetPicker } from '../AppearancePresetPicker';
import { applyDataAppearancePreset } from './appearancePreset';
import { objectLabel } from '../displayNames';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { CanvasElement, Project } from '../model';
import type { TeachingWidget } from '../teaching/widgets';
import { TextStyleFields } from '../TextStyleFields';
import { MediaEndProperties } from '../MediaEndProperties';
import {
  defaultData,
  dataRows,
  widgetOf,
  validateData,
  validateDataSource,
  dataPresets,
  type DataStyle,
} from './model';
import { dataMarkup } from './render';
import { importWorkbook, type ImportedSheet } from './import';
export function DataEditor({
  element,
  project,
  onApply,
}: {
  element: CanvasElement;
  project: Project;
  onApply: (w: TeachingWidget) => void;
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState(element.props.teachingWidget!),
    [error, setError] = useState(''),
    [cell, setCell] = useState('1:1'),
    [scope, setScope] = useState('body'),
    [sheets, setSheets] = useState<ImportedSheet[]>([]);
  const d = draft.data ?? defaultData(),
    change = (v: Partial<typeof d>) => setDraft({ ...draft, data: { ...d, ...v } });
  let rows = d.rows;
  try {
    rows = dataRows(project, draft);
  } catch {}
  const activities = new Map<string, { id: string; label: string }[]>();
  for (const slide of project.slides)
    for (const obj of slide.elements) {
      const inst = obj.props.component as
        import('../components/model').ComponentInstance | undefined;
      const def =
        inst &&
        (
          project.componentDefinitions as
            Record<string, import('../components/model').ComponentDefinition> | undefined
        )?.[inst.definitionId];
      if (!inst || !def) continue;
      const params = Object.fromEntries(
        def.parameters.map((p) => [p.key, inst.overrides?.[p.key] ?? p.default]),
      );
      if (typeof params.activityId !== 'string') continue;
      const fields = Array.isArray(params.fields)
        ? params.fields.filter((f) => f && ['choice', 'multiple'].includes(f.type))
        : def.componentId === 'org.openclass.network.vote'
          ? [{ id: 'answer', label: '请选择' }]
          : [];
      activities.set(params.activityId, fields);
    }
  const style: DataStyle =
    scope === 'cell'
      ? { ...d.body, ...d.cellStyles?.[cell] }
      : d[scope as 'body' | 'header' | 'title'];
  const setStyle = (v: Partial<DataStyle>) =>
    scope === 'cell'
      ? change({ cellStyles: { ...d.cellStyles, [cell]: { ...style, ...v } } })
      : change({ [scope]: { ...style, ...v } });
  const resizeRows = (next: typeof rows) =>
    change({
      rows: next,
      events: Object.fromEntries(
        Object.entries(d.events).filter(([k]) => {
          const [r, c] = k.split(':').map(Number);
          return r < next.length && c < next[0].length;
        }),
      ),
      cellStyles: Object.fromEntries(
        Object.entries(d.cellStyles ?? {}).filter(([k]) => {
          const [r, c] = k.split(':').map(Number);
          return r < next.length && c < next[0].length;
        }),
      ),
      series: d.series.filter((c) => c < next[0].length).length
        ? d.series.filter((c) => c < next[0].length)
        : [1],
    });
  const tables = project.slides
    .flatMap((s) => s.elements)
    .filter((e) => e.id !== element.id && widgetOf(project, e)?.kind === 'table');
  return (
    <>
      <button
        onClick={() => {
          setDraft(structuredClone(element.props.teachingWidget!));
          setError('');
          setOpen(true);
        }}
      >
        编辑数据与样式
      </button>
      {open &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: '#0008',
              display: 'grid',
              placeItems: 'center',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setOpen(false);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label="数据与图表编辑器"
              style={{
                background: 'white',
                color: '#17233d',
                width: '94vw',
                height: '90vh',
                padding: 20,
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <header style={{ display: 'flex', gap: 12 }}>
                <strong>数据与图表编辑器</strong>
                <button
                  onClick={() => setOpen(false)}
                  aria-label="关闭数据编辑器"
                  style={{ marginLeft: 'auto' }}
                >
                  ×
                </button>
              </header>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0,1fr) 330px',
                  gap: 16,
                  overflow: 'auto',
                  flex: 1,
                }}
              >
                <div>
                  <label>
                    标题
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.showTitle !== false}
                      onChange={(e) => setDraft({ ...draft, showTitle: e.target.checked })}
                    />
                    显示标题
                  </label>
                  {draft.kind === 'table' && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!d.playbackEditable}
                        onChange={(e) => change({ playbackEditable: e.target.checked })}
                      />
                      放映时允许修改表格数据
                    </label>
                  )}
                  {draft.kind === 'chart' && (
                    <label>
                      数据来源
                      <select
                        value={d.activitySource ? 'activity' : 'local'}
                        onChange={(e) =>
                          change({
                            activitySource:
                              e.target.value === 'activity'
                                ? { activityId: '', fieldId: '' }
                                : undefined,
                            sourceTableId: undefined,
                          })
                        }
                      >
                        <option value="local">内置数据或绑定表格</option>
                        <option value="activity">课堂活动</option>
                      </select>
                    </label>
                  )}
                  {draft.kind === 'chart' && d.activitySource && (
                    <>
                      <label>
                        活动编号
                        <input
                          list="chart-activities"
                          value={d.activitySource.activityId}
                          onChange={(e) =>
                            change({ activitySource: { activityId: e.target.value, fieldId: '' } })
                          }
                        />
                      </label>
                      <datalist id="chart-activities">
                        {Array.from(activities.keys(), (id) => (
                          <option key={id} value={id} />
                        ))}
                      </datalist>
                      <label>
                        选择题编号
                        <input
                          list="chart-fields"
                          value={d.activitySource.fieldId}
                          onChange={(e) =>
                            change({
                              activitySource: { ...d.activitySource!, fieldId: e.target.value },
                            })
                          }
                        />
                      </label>
                      <datalist id="chart-fields">
                        {activities.get(d.activitySource.activityId)?.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </datalist>
                    </>
                  )}
                  {draft.kind === 'chart' && !d.activitySource && (
                    <label>
                      绑定表格
                      <select
                        aria-label="绑定表格"
                        value={d.sourceTableId ?? ''}
                        onChange={(e) => change({ sourceTableId: e.target.value || undefined })}
                      >
                        <option value="">使用内置数据</option>
                        {tables.map((e) => (
                          <option key={e.id} value={e.id}>
                            {objectLabel(e, tables)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!d.activitySource && (
                    <>
                      <label>
                        导入数据
                        <input
                          aria-label="导入电子表格"
                          type="file"
                          accept=".xls,.xlsx,.xlsm,.xlsb,.ods,.et,.csv,.tsv,.dbf,.json"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const list = await importWorkbook(file);
                              setSheets(list);
                              change({
                                rows: list[0].rows,
                                series: [1],
                                sourceTableId: undefined,
                                sourceName: file.name,
                                sheetName: list[0].name,
                                events: {},
                                cellStyles: {},
                              });
                              setError('');
                            } catch (e) {
                              setError(String(e));
                            }
                          }}
                        />
                      </label>
                      {sheets.length > 1 && (
                        <label>
                          工作表
                          <select
                            value={d.sheetName}
                            onChange={(e) => {
                              const s = sheets.find((s) => s.name === e.target.value)!;
                              change({
                                rows: s.rows,
                                series: [1],
                                sheetName: s.name,
                                events: {},
                                cellStyles: {},
                              });
                            }}
                          >
                            {sheets.map((s) => (
                              <option key={s.name}>{s.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <small>
                        首行为表头，首列为分类。导入后数据保存在工程内；更换文件请重新导入。最多201行、32列。原生ET请另存XLSX。公式只读取缓存结果。重新导入会替换数据并清除原单元格样式及点击动作。
                      </small>
                      {d.sourceName && (
                        <p>
                          来源：{d.sourceName} / {d.sheetName}
                        </p>
                      )}
                      <div style={{ display: 'flex', gap: 8, margin: '8px 0' }}>
                        {!d.sourceTableId && (
                          <>
                            <button
                              disabled={rows.length >= 201}
                              onClick={() => change({ rows: [...rows, rows[0].map(() => null)] })}
                            >
                              增加行
                            </button>
                            <button
                              disabled={rows[0].length >= 32}
                              onClick={() => change({ rows: rows.map((r) => [...r, null]) })}
                            >
                              增加列
                            </button>
                            <button
                              disabled={rows.length <= 1}
                              onClick={() => resizeRows(rows.slice(0, -1))}
                            >
                              删除末行
                            </button>
                            <button
                              disabled={rows[0].length <= 1}
                              onClick={() => resizeRows(rows.map((r) => r.slice(0, -1)))}
                            >
                              删除末列
                            </button>
                          </>
                        )}
                      </div>
                      {!d.sourceTableId && <small>单元格内按 Enter 换行，按 Tab 移到下一格。</small>}
                      <div style={{ overflow: 'auto', maxHeight: 280 }}>
                        <table>
                          <tbody>
                            {rows.map((r, ri) => (
                              <tr key={ri}>
                                {r.map((v, ci) => (
                                  <td
                                    key={ci}
                                    style={{
                                      outline:
                                        cell === `${ri}:${ci}` ? '2px solid #367cc1' : undefined,
                                    }}
                                  >
                                    <textarea
                                      rows={Math.min(5, String(v ?? '').split(/\r\n?|\n/).length)}
                                      maxLength={5000}
                                      style={{ width: 110, height: 'auto', margin: 0, padding: 4, lineHeight: 1.4 }}
                                      aria-label={`单元格 ${ri + 1},${ci + 1}`}
                                      value={String(v ?? '')}
                                      readOnly={!!d.sourceTableId}
                                      onFocus={() => setCell(`${ri}:${ci}`)}
                                      onBlur={(e) => {
                                        const value = e.target.value;
                                        if (
                                          !d.sourceTableId &&
                                          ri > 0 &&
                                          ci > 0 &&
                                          !/[\r\n]/.test(value) &&
                                          value.trim() !== '' &&
                                          Number.isFinite(Number(value))
                                        )
                                          change({
                                            rows: rows.map((r, i) =>
                                              i === ri
                                                ? r.map((v, j) => (j === ci ? Number(value) : v))
                                                : r,
                                            ),
                                          });
                                      }}
                                      onChange={(e) => {
                                        const value = e.target.value;
                                        change({
                                          rows: rows.map((r, i) =>
                                            i === ri ? r.map((v, j) => (j === ci ? value : v)) : r,
                                          ),
                                        });
                                      }}
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                  <h3>预览</h3>
                  <div
                    style={{ height: 360, border: '1px solid #ddd' }}
                    dangerouslySetInnerHTML={{ __html: dataMarkup(draft, project) }}
                  />
                </div>
                <aside style={{ overflow: 'auto' }}>
                  <AppearancePresetPicker
                    onSelect={(design, palette) =>
                      change(applyDataAppearancePreset(d, design, palette))
                    }
                  />
                  {draft.kind === 'chart' ? (
                    <>
                      <label>
                        图表类型
                        <select
                          aria-label="图表类型"
                          value={d.chartType}
                          onChange={(e) =>
                            change({ chartType: e.target.value as typeof d.chartType })
                          }
                        >
                          {[
                            ['bar', '柱状图'],
                            ['line', '折线图'],
                            ['pie', '饼图'],
                            ['doughnut', '圆环图'],
                          ].map(([v, n]) => (
                            <option key={v} value={v}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset disabled={!!d.activitySource}>
                        <legend>数值系列（饼图/圆环使用首个系列）</legend>
                        {rows[0].slice(1).map((v, i) => (
                          <label key={i}>
                            <input
                              type="checkbox"
                              checked={d.series.includes(i + 1)}
                              onChange={(e) =>
                                change({
                                  series: e.target.checked
                                    ? [...d.series, i + 1]
                                    : d.series.filter((c) => c !== i + 1),
                                })
                              }
                            />
                            {String(v ?? i + 1)}
                          </label>
                        ))}
                      </fieldset>
                      {(
                        ['showLegend', 'showValues', 'showYAxisLabels', 'showXAxisLabels'] as const
                      ).map((k, i) => (
                        <label key={k}>
                          <input
                            type="checkbox"
                            checked={d[k] !== false}
                            onChange={(e) => change({ [k]: e.target.checked })}
                          />
                          {['显示图例', '显示数值', '显示纵轴数字', '显示横轴分类名称'][i]}
                        </label>
                      ))}
                      {d.palette.map((v, i) => (
                        <ColorInput
                          key={i}
                          aria-label={`图表配色 ${i + 1}`}
                          type="color"
                          value={v}
                          onChange={(e) =>
                            change({
                              palette: d.palette.map((v, j) => (j === i ? e.target.value : v)),
                            })
                          }
                        />
                      ))}
                    </>
                  ) : (
                    <>
                      <label>
                        表格预设
                        <select
                          aria-label="表格预设"
                          value={d.preset}
                          onChange={(e) => {
                            const preset = e.target.value as typeof d.preset;
                            change({ preset, borderColor: dataPresets[preset].border });
                          }}
                        >
                          <option value="blue">清爽蓝</option>
                          <option value="green">自然绿</option>
                          <option value="plain">简洁灰</option>
                        </select>
                      </label>
                      <label>
                        行高
                        <input
                          type="number"
                          min={20}
                          max={300}
                          value={d.rowHeight}
                          onChange={(e) => change({ rowHeight: Number(e.target.value) })}
                        />
                      </label>
                      <label>
                        边框颜色
                        <ColorInput
                          type="color"
                          value={d.borderColor}
                          onChange={(e) => change({ borderColor: e.target.value })}
                        />
                      </label>
                    </>
                  )}
                  <label>
                    样式作用范围
                    <select value={scope} onChange={(e) => setScope(e.target.value)}>
                      <option value="body">数据文字</option>
                      <option value="title">标题</option>
                      {draft.kind === 'table' && (
                        <>
                          <option value="header">表头</option>
                          <option value="cell">选中单元格</option>
                        </>
                      )}
                    </select>
                  </label>
                  <TextStyleFields label="数据文字" value={style} onChange={setStyle} />
                  <label>
                    对齐
                    <select
                      value={style.align ?? 'left'}
                      onChange={(e) => setStyle({ align: e.target.value as DataStyle['align'] })}
                    >
                      <option value="left">左对齐</option>
                      <option value="center">居中</option>
                      <option value="right">右对齐</option>
                    </select>
                  </label>
                  <label>
                    行距
                    <input
                      type="number"
                      min={0.5}
                      max={4}
                      step={0.1}
                      value={style.lineHeight ?? 1.4}
                      onChange={(e) => setStyle({ lineHeight: Number(e.target.value) })}
                    />
                  </label>
                  {(['spaceBefore', 'spaceAfter'] as const).map((k, i) => (
                    <label key={k}>
                      {i ? '段后间距' : '段前间距'}
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={style[k] ?? 0}
                        onChange={(e) => setStyle({ [k]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                  <label>
                    内边距
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={style.padding ?? 8}
                      onChange={(e) => setStyle({ padding: Number(e.target.value) })}
                    />
                  </label>
                  {draft.kind === 'table' && (
                    <label>
                      背景颜色
                      <ColorInput
                        type="color"
                        value={style.background ?? '#ffffff'}
                        onChange={(e) => setStyle({ background: e.target.value })}
                      />
                    </label>
                  )}
                  <p>
                    当前动作坐标：第{Number(cell.split(':')[0]) + 1}行，第
                    {Number(cell.split(':')[1]) + 1}
                    列。点击数据网格选择；图表的数据点对应数值单元格。
                  </p>
                  <MediaEndProperties
                    clickTrigger
                    element={{
                      ...element,
                      mediaEnd: { version: 1, actions: d.events[cell] ?? [] },
                    }}
                    project={project}
                    onChange={(actions) => change({ events: { ...d.events, [cell]: actions } })}
                  />
                </aside>
              </div>
              {error && <p role="alert">{error}</p>}
              <footer>
                <button onClick={() => setOpen(false)}>取消</button>
                <button
                  onClick={() => {
                    try {
                      validateData(d);
                      validateDataSource(draft, project);
                      onApply(draft);
                      setOpen(false);
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  应用数据与样式
                </button>
              </footer>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
