import type { createStickyWallUI } from './stickyWallUI.js';
export function createStickyWallRuntime(
  makeUI: typeof createStickyWallUI,
  client: any,
  connect: () => void,
) {
  const mounted = new Map<HTMLElement, any>();
  const visible = (el: HTMLElement) =>
    el.isConnected &&
    el.getBoundingClientRect().width > 0 &&
    getComputedStyle(el).visibility !== 'hidden';
  function mount() {
    for (const [el, v] of mounted)
      if (!el.isConnected) {
        v.dispose();
        mounted.delete(el);
      }
    for (const root of document.querySelectorAll<HTMLElement>('[data-component]')) {
      if (mounted.has(root) || !visible(root)) continue;
      const c = JSON.parse(root.dataset.component!);
      if (!c.definition.requiredCapabilities?.includes('network.stickyWall.v1')) continue;
      const v = {
        ...Object.fromEntries(c.definition.parameters.map((p: any) => [p.key, p.default])),
        ...c.values,
      };
      v.id = v.wallId;
      v.backgroundImage =
        c.stickyResource === undefined
          ? ''
          : JSON.parse(document.getElementById('resources')!.textContent!)[c.stickyResource];
      const area = root.querySelector<HTMLElement>('[data-local="gallery"]')!,
        status = root.querySelector<HTMLElement>('[data-local="connection"]')!,
        connection = root.querySelector<HTMLElement>('[data-local="connect"]')!;
      if (!area || !status || !connection) continue;
      const chrome = [
        status,
        connection,
        root.querySelector<HTMLElement>('[data-local="title"]'),
      ].filter(Boolean) as HTMLElement[];
      const chromeDisplay = chrome.map((el) => el.style.display),
        areaStyle = area.style.cssText;
      const b = document.createElement('button');
      b.textContent = '连接 / 二维码';
      b.style.cssText = 'width:100%;height:100%';
      b.onclick = connect;
      connection.replaceChildren(b);
      let session = '',
        ui: any,
        busy = false;
      for (const event of ['click', 'pointerdown', 'pointerup', 'keydown', 'wheel'])
        root.addEventListener(event, (e) => e.stopPropagation());
      mounted.set(root, {
        dispose() {
          ui?.dispose();
        },
        async update(next: string) {
          if (!visible(root) || !next) {
            ui?.dispose();
            ui = null;
            session = '';
            chrome.forEach((el, i) => (el.style.display = chromeDisplay[i]));
            area.style.cssText = areaStyle;
            return;
          }
          if (busy || session === next) return;
          busy = true;
          try {
            await client.request('stickyWall.configure', v);
            area.replaceChildren();
            const host = document.createElement('div');
            host.style.cssText = 'position:absolute;inset:0;overflow:auto;font:16px sans-serif';
            area.append(host);
            ui = makeUI(host, (op, p) => client.request(op, p), true, v);
            chrome.forEach((el) => (el.style.display = 'none'));
            area.style.top = '0';
            area.style.height = '100%';
            session = next;
            status.textContent = '便签墙已连接';
          } catch (e) {
            status.textContent = String(e);
          } finally {
            busy = false;
          }
        },
      });
    }
  }
  return {
    update(session: string) {
      mount();
      for (const item of mounted.values()) void item.update(session);
    },
    hasVisible() {
      mount();
      return [...mounted.keys()].some(visible);
    },
  };
}
