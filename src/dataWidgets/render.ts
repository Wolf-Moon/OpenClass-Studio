import { dataRows, dataPresets, type DataStyle } from './model.js';
import type { TeachingWidget } from '../teaching/widgets';
import type { Project } from '../model';
export function dataMarkup(
  w: TeachingWidget,
  p?: Project,
  mapAction: (a: any) => any = (a) => a,
): string {
  try {
    if (w.kind === 'chart' && w.data?.activitySource) {
      const label = w.title.replace(
        /[&<>]/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!,
      );
      return (
        '<div class="data-widget" style="display:flex;flex-direction:column;height:100%">' +
        (w.showTitle !== false ? '<div>' + label + '</div>' : '') +
        '<div data-chart-notice>等待连接课堂并发布活动</div></div>'
      );
    }
    return renderDataRows(w, dataRows(p, w), dataPresets[w.data!.preset], mapAction);
  } catch (e) {
    return '<div role="alert">' + String(e).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>';
  }
}
export function renderDataRows(
  w: TeachingWidget,
  rows: import('./model').Rows,
  preset: typeof dataPresets.blue,
  mapAction: (a: any) => any = (a) => a,
) {
  const esc = (v: unknown) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
    );
  function dataStyle(s: DataStyle) {
    return `white-space:pre-wrap;font-family:${esc(s.fontFamily ?? 'sans-serif')};font-size:${s.fontSize ?? 20}px;color:${s.color ?? '#17233d'};font-weight:${s.bold ? 'bold' : 'normal'};font-style:${s.italic ? 'italic' : 'normal'};text-decoration:${s.underline ? 'underline' : 'none'};text-align:${s.align ?? 'left'};line-height:${s.lineHeight ?? 1.4};padding:${s.padding ?? 8}px;margin-top:${s.spaceBefore ?? 0}px;margin-bottom:${s.spaceAfter ?? 0}px;${s.background ? 'background:' + s.background + ';' : ''}`;
  }
  try {
    const d = w.data!;
    const event = (r: number, c: number) => {
      const actions = d.events[`${r}:${c}`];
      return actions?.length
        ? ` tabindex="0" role="button" style="cursor:pointer" data-trigger-actions="${esc(JSON.stringify({ actions: actions.map(mapAction) }))}"`
        : '';
    };
    const title =
      w.showTitle !== false ? `<div style="${dataStyle(d.title)}">${esc(w.title)}</div>` : '';
    let content = '';
    if (w.kind === 'table')
      content = `<div style="overflow:auto;flex:1"><table style="width:100%;border-collapse:collapse;table-layout:fixed">${rows
        .map(
          (row, r) =>
            `<tr>${row
              .map((v, c) => {
                const s = { ...(r === 0 ? d.header : d.body), ...d.cellStyles?.[`${r}:${c}`] };
                const spacing = (s.spaceBefore ?? 0) + (s.spaceAfter ?? 0);
                return `<${r ? 'td' : 'th'}${event(r, c)} height="${d.rowHeight}" data-cell="${r}:${c}" aria-label="${esc(v)}"><div style="box-sizing:border-box;height:calc(100% - ${spacing}px);min-height:${d.rowHeight}px;border:1px solid ${d.borderColor};overflow-wrap:anywhere;background:${s.background ?? (r === 0 ? preset.header : r % 2 ? preset.background : '#ffffff')};${dataStyle(s)}">${esc(v)}</div></${r ? 'td' : 'th'}>`;
              })
              .join('')}</tr>`,
        )
        .join('')}</table></div>`;
    else {
      const series = d.series.filter((c) => c < rows[0].length),
        body = rows.slice(1);
      if (!series.length || !body.length) throw Error('图表需要表头、至少一行数据和一个数值系列');
      const values = series.map((c) =>
        body.map((row) => {
          const v = row[c];
          if (v === null || v === '') return 0;
          const n = Number(v);
          if (!Number.isFinite(n)) throw Error('图表系列包含非数值，请修改数据或选择其他列');
          return n;
        }),
      );
      let svg = '';
      const color = (i: number) => d.palette[i % d.palette.length];
      const label = (x: number, y: number, v: unknown, anchor = 'middle') =>
        `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${d.body.color}" font-size="${d.body.fontSize ?? 20}" font-family="${esc(d.body.fontFamily)}" font-weight="${d.body.bold ? 'bold' : 'normal'}" font-style="${d.body.italic ? 'italic' : 'normal'}" text-decoration="${d.body.underline ? 'underline' : 'none'}">${String(
          v ?? '',
        )
          .split('\n')
          .map(
            (line, i) =>
              `<tspan x="${x}" dy="${i ? (d.body.fontSize ?? 20) * (d.body.lineHeight ?? 1.4) : 0}">${esc(line)}</tspan>`,
          )
          .join('')}</text>`;
      if (d.chartType === 'pie' || d.chartType === 'doughnut') {
        const vv = values[0];
        if (vv.some((v) => v < 0)) throw Error('饼图和圆环图不支持负数');
        const total = vv.reduce((a, b) => a + b, 0);
        if (total <= 0) throw Error('饼图需要大于零的总数');
        let angle = -Math.PI / 2;
        vv.forEach((v, i) => {
          if (v === 0) return;
          const end = angle + (v / total) * Math.PI * 2,
            rad = 135,
            cx = 320,
            cy = 175,
            point = (a: number) => `${cx + rad * Math.cos(a)} ${cy + rad * Math.sin(a)}`;
          const shape =
            v === total
              ? `<circle cx="${cx}" cy="${cy}" r="${rad}"/>`
              : `<path d="M ${cx} ${cy} L ${point(angle)} A ${rad} ${rad} 0 ${end - angle > Math.PI ? 1 : 0} 1 ${point(end)} Z"/>`;
          svg += `<g${event(i + 1, series[0])} data-point="${i + 1}:${series[0]}" aria-label="${esc(body[i][0])}: ${v}" fill="${color(i)}">${shape}<title>${esc(body[i][0])}: ${v}</title></g>`;
          if (d.showValues)
            svg += label(
              cx + 100 * Math.cos((angle + end) / 2),
              cy + 100 * Math.sin((angle + end) / 2),
              v,
            );
          angle = end;
        });
        if (d.chartType === 'doughnut')
          svg += `<circle cx="320" cy="175" r="70" fill="${d.body.background ?? '#ffffff'}" pointer-events="none"/>`;
        if (d.showLegend)
          body.forEach((r, i) => {
            svg +=
              `<rect x="510" y="${25 + i * 25}" width="14" height="14" fill="${color(i)}"/>` +
              label(532, 38 + i * 25, r[0], 'start');
          });
      } else {
        const all = values.flat(),
          low = Math.min(0, ...all),
          high = Math.max(1, ...all),
          y = (v: number) => 300 - ((v - low) / (high - low)) * 255,
          step = 610 / body.length;
        svg += `<path d="M 60 30 V 300 H 680 M 60 ${y(0)} H 680" fill="none" stroke="${d.borderColor}"/>`;
        if (d.showYAxisLabels !== false)
          for (let tick = 0; tick <= 4; tick++) {
            const v = low + ((high - low) * tick) / 4;
            svg += `<g data-axis="y">${label(53, y(v) + 6, Math.round(v * 100) / 100, 'end')}</g>`;
          }
        if (d.showXAxisLabels !== false)
          body.forEach(
            (r, i) => (svg += `<g data-axis="x">${label(60 + step * (i + 0.5), 330, r[0])}</g>`),
          );
        values.forEach((vv, j) => {
          if (d.chartType === 'line')
            svg += `<polyline fill="none" stroke="${color(j)}" stroke-width="3" points="${vv.map((v, i) => `${60 + step * (i + 0.5)},${y(v)}`).join(' ')}"/>`;
          vv.forEach((v, i) => {
            const x = 60 + step * (i + 0.5),
              width = (step * 0.7) / series.length;
            svg += `<g${event(i + 1, series[j])} data-point="${i + 1}:${series[j]}" aria-label="${esc(body[i][0])}: ${v}" fill="${color(j)}">${d.chartType === 'line' ? `<circle cx="${x}" cy="${y(v)}" r="7"/>` : `<rect x="${x - step * 0.35 + j * width}" y="${Math.min(y(0), y(v))}" width="${width * 0.9}" height="${Math.max(2, Math.abs(y(v) - y(0)))}"/>`}<title>${esc(body[i][0])} / ${esc(rows[0][series[j]])}: ${v}</title></g>`;
            if (d.showValues)
              svg += label(
                d.chartType === 'line' ? x : x - step * 0.35 + (j + 0.45) * width,
                y(v) - 8,
                v,
              );
          });
          if (d.showLegend)
            svg +=
              `<rect x="${80 + j * 180}" y="365" width="14" height="14" fill="${color(j)}"/>` +
              label(100 + j * 180, 378, rows[0][series[j]], 'start');
        });
      }
      content = `<svg viewBox="0 0 720 400" style="width:100%;min-height:0;flex:1" aria-label="${esc(w.title)}">${svg}</svg>`;
    }
    return `<div class="data-widget" style="display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;background:${d.body.background ?? '#ffffff'};white-space:normal">${title}${content}</div>`;
  } catch (e) {
    return `<div role="alert">${esc(String(e))}</div>`;
  }
}
