import type { createCollectionUI } from './collectionUI.js';
export function createComponentCollections(makeUI: typeof createCollectionUI, client: any) {
  const mounted = new Map<HTMLElement, any>();
  function mount() {
    for (const root of document.querySelectorAll<HTMLElement>('[data-component]')) {
      if (mounted.has(root)) continue;
      const config = JSON.parse(root.dataset.component!),
        spec = config.collection;
      if (!spec) continue;
      const instanceId = root.dataset.object!;
      const sourceKey =
        spec.source +
        ':' +
        (spec.source === 'chat' ? 'classroom' : config.values[spec.idParameter]);
      const enabled = config.values.allowSaveData === true,
        key = 'component:' + instanceId;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '保存数据';
      button.setAttribute('aria-label', '保存 ' + spec.label);
      button.hidden = !enabled;
      button.style.cssText =
        'position:absolute;right:8px;top:8px;z-index:1000;font:16px sans-serif;padding:8px 12px;border:1px solid #9eb5cf;border-radius:6px;background:#fff;color:#234d82';
      root.append(button);
      let session = '',
        pending = false,
        dialog: HTMLDialogElement | undefined,
        ui: ReturnType<typeof makeUI> | undefined;
      const close = () => {
        ui?.dispose();
        ui = undefined;
        dialog?.remove();
        dialog = undefined;
      };
      const bind = () =>
        client.request('collection.bind', {
          instanceId,
          sourceKey,
          label: spec.label,
          fields: spec.fields,
          allowSaveData: enabled,
        });
      button.onclick = async (e) => {
        e.stopPropagation();
        if (dialog) return;
        dialog = document.createElement('dialog');
        dialog.dataset.noShare = 'true';
        dialog.setAttribute('aria-label', spec.label + ' · 保存数据');
        dialog.style.cssText =
          'width:min(720px,92vw);max-height:88vh;padding:0;border:1px solid #abc;border-radius:10px';
        const head = document.createElement('header'),
          title = document.createElement('strong'),
          x = document.createElement('button'),
          body = document.createElement('div');
        title.textContent = spec.label;
        x.textContent = '×';
        x.setAttribute('aria-label', '关闭保存数据');
        x.style.cssText = 'font-size:26px;min-width:44px;min-height:44px';
        head.style.cssText =
          'position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;background:#eef4ff;padding:8px;z-index:2';
        body.style.padding = '12px';
        head.append(title, x);
        dialog.append(head, body);
        document.body.append(dialog);
        x.onclick = close;
        dialog.oncancel = (e) => {
      if (e.target !== e.currentTarget) return;
          e.preventDefault();
          close();
        };
        for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup'])
          dialog.addEventListener(type, (e) => e.stopPropagation());
        dialog.showModal();
        try {
          await bind();
          if (!dialog) return;
          ui = makeUI(
            body,
            async () => {
              const list = await client.request('collection.list', {});
              const item = list.find((r: any) => r.key === key);
              return item ? [item] : [];
            },
            async (p) => {
              const result = await client.request('collection.export', { ...p, key });
              try {
                const blob = await client.download(result.fileId),
                  url = URL.createObjectURL(blob),
                  a = document.createElement('a');
                a.href = url;
                a.download = result.name;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 30000);
              } finally {
                await client.request('file.remove', { id: result.fileId }).catch(() => {});
              }
            },
          );
        } catch (error) {
          body.textContent = String(error);
        }
      };
      for (const type of ['pointerdown', 'pointerup'])
        button.addEventListener(type, (e) => e.stopPropagation());
      mounted.set(root, {
        close,
        async update(next: string) {
          button.disabled = !next;
          if (!next) {
            session = '';
            close();
            return;
          }
          if (session === next || pending) return;
          pending = true;
          try {
            await bind();
            session = next;
          } catch {
          } finally {
            pending = false;
          }
        },
      });
    }
  }
  return {
    update(session: string) {
      mount();
      for (const [root, item] of mounted) {
        if (!root.isConnected) {
          item.close();
          mounted.delete(root);
        } else void item.update(session);
      }
    },
  };
}
