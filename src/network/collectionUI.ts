/** Self-contained for export; permission changes are available only in the trusted host window. */
export function createCollectionUI(
  host: HTMLElement,
  request: (op: string, p?: any) => Promise<any>,
  save: (p: any) => Promise<unknown>,
  configure?: (p: any) => Promise<any>,
) {
  const rows = new Map<string, any>();
  let stopped = false,
    busy = false;
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  host.append(status);
  const run = async (action: () => Promise<any>) => {
    try {
      status.textContent = '处理中…';
      const message = await action();
      status.textContent = typeof message === 'string' ? message : '操作完成';
    } catch (e) {
      status.textContent = String(e);
    }
  };
  async function refresh() {
    if (stopped || busy || !host.getClientRects().length) return;
    busy = true;
    try {
      const list = await request('collection.list', {});
      if (stopped) return;
      for (const [key, row] of rows)
        if (!list.some((r: any) => r.key === key)) {
          row.section.remove();
          rows.delete(key);
        }
      for (const data of list) {
        let row = rows.get(data.key);
        if (!row) {
          const section = document.createElement('details'),
            title = document.createElement('summary'),
            label = document.createElement('label'),
            check = document.createElement('input'),
            all = document.createElement('button'),
            selected = document.createElement('button'),
            items = document.createElement('div');
          section.style.cssText = 'border:1px solid #bbc6d6;padding:10px;margin:8px 0';
          label.style.cssText = 'display:flex;align-items:center;gap:8px;margin:8px 0';
          check.type = 'checkbox';
          check.style.cssText = 'width:18px;height:18px;min-height:0;margin:0';
          check.setAttribute('aria-label', data.title + ' 允许保存数据');
          label.append(check, document.createTextNode('允许保存数据'));
          check.disabled = !configure;
          check.onchange = () =>
            void run(async () => {
              try {
                await configure!({ key: data.key, allowSaveData: check.checked });
              } finally {
                await refresh();
              }
            });
          all.textContent = '下载全部 ZIP';
          selected.textContent = '下载选中 ZIP';
          all.type = selected.type = 'button';
          all.style.marginRight = '8px';
          all.onclick = () => void run(() => save({ key: data.key }));
          selected.onclick = () =>
            void run(async () => {
              const entryKeys = [...items.querySelectorAll<HTMLInputElement>('input:checked')].map(
                (e) => e.value,
              );
              if (!entryKeys.length) throw Error('请先勾选作品');
              await save({ key: data.key, entryKeys });
            });
          section.append(title, label, all, selected, items);
          if(!configure){label.style.display='none';section.open=true;}
          host.append(section);
          row = { section, title, check, all, selected, items, signature: '' };
          rows.set(data.key, row);
        }
        row.title.textContent = data.title + ' · ' + data.entries.length + '项';
        row.check.checked = data.allowSaveData;
        row.all.disabled = row.selected.disabled = !data.allowSaveData || !data.entries.length;
        const signature = JSON.stringify([data.allowSaveData, data.entries]);
        if (row.signature !== signature) {
          const checked = new Set(
            [...row.items.querySelectorAll('input:checked')].map((e: any) => e.value),
          );
          row.items.replaceChildren();
          row.signature = signature;
          for (const entry of data.entries) {
            const line = document.createElement('div'),
              label = document.createElement('label'),
              check = document.createElement('input'),
              button = document.createElement('button');
            line.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0';
            label.style.cssText =
              'display:flex;align-items:center;gap:8px;flex:1;overflow-wrap:anywhere';
            check.type = 'checkbox';
            check.value = entry.key;
            check.checked = checked.has(entry.key);
            check.disabled = !data.allowSaveData;
            check.style.cssText = 'width:18px;height:18px;min-height:0;flex-shrink:0';
            label.append(check, document.createTextNode(entry.name));
            button.type = 'button';
            button.textContent = '下载此项';
            button.disabled = !data.allowSaveData;
            button.onclick = () =>
              void run(() => save({ key: data.key, entryKeys: [entry.key], single: true }));
            line.append(label, button);
            row.items.append(line);
          }
        }
      }
      if (!configure) status.textContent = '此处仅保存本组件声明的数据。';
    } catch (e) {
      for (const row of rows.values()) row.section.remove();
      rows.clear();
      status.textContent = String(e);
    } finally {
      busy = false;
    }
  }
  void refresh();
  const timer = setInterval(() => void refresh(), 3000);
  return {
    refresh,
    dispose() {
      stopped = true;
      clearInterval(timer);
      host.replaceChildren();
    },
  };
}
