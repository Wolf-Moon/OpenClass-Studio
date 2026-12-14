import { dataPresets, type Rows } from './model.js';
import { renderDataRows } from './render.js';
import type { TeachingWidget } from '../teaching/widgets';

function mountDataWidgets(render: typeof renderDataRows, presets: typeof dataPresets) {
  const widgets = Array.from(
    document.querySelectorAll<HTMLElement>('[data-teaching-widget]'),
  ).flatMap((root) => {
    const widget: TeachingWidget = JSON.parse(root.dataset.teachingWidget!).widget;
    const view = root.querySelector<HTMLElement>('.data-widget');
    return widget.data && view && ['table', 'chart'].includes(widget.kind)
      ? [{ root, widget, view }]
      : [];
  });
  function draw(chart: (typeof widgets)[number], rows: Rows, activity = false) {
    const { widget, view } = chart,
      data = widget.data!;
    const temp = document.createElement('div');
    temp.innerHTML = render(
      { ...widget, data: { ...data, series: activity ? [1] : data.series } },
      rows,
      presets[data.preset],
    );
    const next = temp.querySelector('svg');
    if (!next) {
      notice(chart, temp.textContent || '数据无法绘图');
      return;
    }
    // Keep existing point nodes so that their presentation click actions survive a redraw.
    for (const g of next.querySelectorAll('g[data-point]')) {
      const old = view.querySelector('g[data-point="' + g.getAttribute('data-point') + '"]');
      if (!old) continue;
      for (const attr of ['fill', 'aria-label'])
        if (g.hasAttribute(attr)) old.setAttribute(attr, g.getAttribute(attr)!);
      old.replaceChildren(...Array.from(g.childNodes));
      g.replaceWith(old);
    }
    view.querySelector('[data-chart-notice]')?.remove();
    const previous = view.querySelector('svg');
    if (previous) previous.replaceWith(next);
    else {
      const rendered = temp.querySelector<HTMLElement>('.data-widget')!;
      view.style.cssText = rendered.style.cssText;
      view.replaceChildren(...Array.from(rendered.childNodes));
    }
  }
  function notice(chart: (typeof widgets)[number], message: string) {
    const svg = chart.view.querySelector('svg');
    if (svg) svg.style.display = 'none';
    let node = chart.view.querySelector<HTMLElement>('[data-chart-notice]');
    if (!node) {
      node = document.createElement('div');
      node.dataset.chartNotice = '';
      chart.view.append(node);
    }
    node.textContent = message;
  }
  for (const item of widgets) {
    const { widget, root, view } = item,
      data = widget.data!;
    if (widget.kind === 'chart' && data.activitySource) {
      const source = data.activitySource;
      root.dataset.chartActivity = source.activityId;
      notice(item, '等待连接课堂并发布活动');
      let previous = '';
      root.addEventListener('openclass-chart-counts', (event) => {
        const activity = (event as CustomEvent).detail;
        const field = activity?.fields?.find((f: { id: string }) => f.id === source.fieldId);
        const counts = activity?.counts?.[source.fieldId];
        const rows: Rows = [
          ['选项', '票数'],
          ...(field?.options ?? []).map((o: { label: string; id: string }) => [
            o.label,
            counts?.[o.id] ?? 0,
          ]),
        ];
        const message = !activity
          ? '等待连接课堂并发布活动'
          : !field?.options
            ? '未找到指定选择题'
            : rows.slice(1).every((r) => !r[1])
              ? '等待作答'
              : '';
        const signature = JSON.stringify([rows, message]);
        if (previous === signature) return;
        previous = signature;
        if (message) notice(item, message);
        else draw(item, rows, true);
      });
    }
    if (widget.kind !== 'table' || !data.playbackEditable) continue;
    const edit = document.createElement('button');
    edit.textContent = '修改数据';
    edit.style.cssText = 'align-self:flex-end;pointer-events:auto';
    view.prepend(edit);
    edit.onclick = (e) => {
      e.stopPropagation();
      const modal = document.createElement('dialog'),
        form = document.createElement('form'),
        table = document.createElement('table');
      modal.setAttribute('aria-label', '修改表格数据');
      modal.style.cssText = 'max-width:90vw;max-height:85vh;overflow:auto';
      form.method = 'dialog';
      form.append('单元格内按 Enter 换行，按 Tab 移到下一格。', table);
      const inputs = data.rows.map((row, r) => {
        const tr = table.insertRow();
        return row.map((value, c) => {
          const input = document.createElement('textarea');
          input.setAttribute('aria-label', `单元格 ${r + 1},${c + 1}`);
          input.value = String(value ?? '');
          input.maxLength = 5000;
          input.style.cssText = 'font:inherit;width:10em;resize:vertical;line-height:1.4';
          const fitLines = () => { input.rows = Math.min(5, input.value.split('\n').length); };
          fitLines();
          input.addEventListener('input', fitLines);
          tr.insertCell().append(input);
          return input;
        });
      });
      const save = document.createElement('button'),
        cancel = document.createElement('button');
      save.textContent = '应用';
      cancel.textContent = '取消';
      cancel.type = 'button';
      cancel.onclick = () => modal.close();
      form.append(save, cancel);
      modal.append(form);
      document.body.append(modal);
      modal.addEventListener('keydown', (key) => key.stopPropagation());
      modal.addEventListener('close', () => modal.remove(), { once: true });
      form.onsubmit = (ev) => {
        ev.preventDefault();
        data.rows = inputs.map((row, r) =>
          row.map((input, c) =>
            String(data.rows[r][c] ?? '').replace(/\r\n?/g, '\n') === input.value ? data.rows[r][c] : input.value,
          ),
        );
        for (const cell of view.querySelectorAll<HTMLElement>('[data-cell]')) {
          const [r, c] = cell.dataset.cell!.split(':').map(Number),
            value = String(data.rows[r][c] ?? '');
          cell.firstElementChild!.textContent = value;
          cell.setAttribute('aria-label', value);
        }
        const ids = [
          root.dataset.object,
          root.parentElement?.closest<HTMLElement>('[data-component]')?.dataset.object,
        ].filter(Boolean);
        for (const chart of widgets)
          if (
            chart.widget.kind === 'chart' &&
            chart.widget.data!.sourceTableId &&
            ids.includes(chart.widget.data!.sourceTableId)
          )
            draw(chart, data.rows);
        modal.close();
      };
      if (window.OpenClassPopups) window.OpenClassPopups.showModal(modal);
      else modal.showModal();
    };
  }
}
export const playbackDataScript =
  '(' +
  mountDataWidgets.toString() +
  ')(' +
  renderDataRows.toString() +
  ',' +
  JSON.stringify(dataPresets) +
  ');';
