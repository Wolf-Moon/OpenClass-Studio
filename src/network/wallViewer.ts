/** Self-contained, shared by exported photo and live walls. */
export function createWallViewer(title: string) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', title);
  dialog.dataset.wallViewer = 'true';
  dialog.style.cssText =
    'position:fixed;inset:0;margin:auto;width:92vw;height:88vh;max-width:1400px;max-height:94vh;padding:0;border:0;border-radius:12px;background:#101827;color:white;overflow:hidden';
  const style = document.createElement('style');
  style.textContent =
    '[data-wall-viewer]::backdrop{background:rgba(0,0,0,.75)}[data-wall-viewer] button{min-width:48px;min-height:48px;border:1px solid #8092ae;border-radius:8px;background:#24344e;color:white;font:24px sans-serif;cursor:pointer}[data-wall-viewer] button:disabled{opacity:.3;cursor:default}';
  const shell = document.createElement('div');
  shell.style.cssText =
    'display:flex;flex-direction:column;height:100%;padding:12px;box-sizing:border-box;gap:8px';
  const header = document.createElement('header');
  header.style.cssText =
    'display:flex;align-items:center;justify-content:space-between;flex:0 0 auto';
  const label = document.createElement('span');
  label.style.cssText = 'font:20px sans-serif';
  label.setAttribute('aria-live', 'polite');
  const button = (text: string, name: string, run: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', name);
    b.title = name;
    b.onclick = run;
    return b;
  };
  const closeButton = button('×', '关闭放大窗口', () => close());
  header.append(label, closeButton);
  const body = document.createElement('div');
  body.style.cssText = 'display:flex;align-items:center;gap:8px;flex:1;min-height:0';
  const content = document.createElement('div');
  content.style.cssText =
    'flex:1;min-width:0;height:100%;display:flex;align-items:center;justify-content:center;overflow:hidden';
  const prevGroup = button('«', '上一组', () => moveGroup(-1)),
    nextGroup = button('»', '下一组', () => moveGroup(1));
  body.append(prevGroup, content, nextGroup);
  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;justify-content:center;gap:20px;flex:0 0 auto';
  const prevImage = button('‹', '本组上一张', () => moveImage(-1)),
    nextImage = button('›', '本组下一张', () => moveImage(1));
  footer.append(prevImage, nextImage);
  shell.append(header, body, footer);
  dialog.append(style, shell);
  let items: {
    group: number;
    label?: string;
    count: number;
    key: string;
    render: (index: number, host: HTMLElement) => void | (() => void);
  }[] = [];
  let group = 0,
    index = 0,
    cleanup: undefined | (() => void),
    opener: HTMLElement | null = null;
  function clear() {
    cleanup?.();
    cleanup = undefined;
    content.replaceChildren();
  }
  function draw() {
    if (!dialog.open) return;
    const row = items.find((r) => r.group === group);
    if (!row) {
      close();
      return;
    }
    index = Math.min(index, Math.max(0, row.count - 1));
    clear();
    label.textContent =
      (row.label || `第 ${group} 组`) + (row.count > 1 ? ` · ${index + 1} / ${row.count}` : '');
    const pos = items.indexOf(row);
    prevGroup.disabled = pos === 0;
    nextGroup.disabled = pos === items.length - 1;
    footer.style.display = row.count > 1 ? 'flex' : 'none';
    prevImage.disabled = index === 0;
    nextImage.disabled = index >= row.count - 1;
    cleanup = row.render(index, content) || undefined;
  }
  function moveGroup(step: number) {
    const row = items[items.findIndex((r) => r.group === group) + step];
    if (row) {
      group = row.group;
      index = 0;
      draw();
    }
  }
  function moveImage(step: number) {
    const row = items.find((r) => r.group === group);
    if (row && index + step >= 0 && index + step < row.count) {
      index += step;
      draw();
    }
  }
  function close() {
    clear();
    if (dialog.open) dialog.close();
    dialog.remove();
    opener?.focus();
  }
  dialog.addEventListener('cancel', (e) => {
      if (e.target !== e.currentTarget) return;
    e.preventDefault();
    close();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  for (const event of [
    'click',
    'dblclick',
    'pointerdown',
    'pointerup',
    'keydown',
    'keyup',
    'wheel',
  ])
    dialog.addEventListener(event, (e) => e.stopPropagation());
  window.addEventListener('pagehide', close);
  return {
    layout(
      container: HTMLElement,
      items: { node: HTMLElement; ratio: number }[],
      gap: number,
      columns: number,
    ) {
      if (!items.length) return;
      const width = Math.max(1, container.clientWidth - 8),
        height = Math.max(1, container.clientHeight - 8);
      const ratios = items.map((i) => Math.max(0.15, Math.min(6, i.ratio || 1)));
      const fits = (h: number) => {
        let x = 0,
          y = h,
          count = 0;
        for (const r of ratios) {
          const w = h * r;
          if (w > width) return false;
          if (count && ((columns > 0 && count >= columns) || x + gap + w > width)) {
            y += h + gap;
            x = 0;
            count = 0;
          }
          x += (count ? gap : 0) + w;
          count++;
        }
        return y <= height;
      };
      let lo = 0,
        hi = height;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      const h = Math.max(1, lo);
      Object.assign(container.style, {
        display: 'flex',
        flexWrap: 'wrap',
        alignContent: 'center',
        justifyContent: 'center',
        gap: gap + 'px',
      });
      items.forEach((item, i) =>
        Object.assign(item.node.style, {
          width: h * ratios[i] + 'px',
          height: h + 'px',
          flex: '0 0 auto',
        }),
      );
    },
    setItems(next: typeof items) {
      const before = items.find((r) => r.group === group);
      items = next.slice().sort((a, b) => a.group - b.group);
      const after = items.find((r) => r.group === group);
      if (!after && dialog.open) {
        if (items.length) {
          group = items[0].group;
          index = 0;
        } else {
          close();
          return;
        }
      }
      if (
        before?.key !== after?.key ||
        before?.count !== after?.count ||
        before?.label !== after?.label
      )
        draw();
      else if (dialog.open) {
        const pos = items.findIndex((r) => r.group === group);
        prevGroup.disabled = pos === 0;
        nextGroup.disabled = pos === items.length - 1;
      }
    },
    open(selected: number) {
      group = selected;
      index = 0;
      opener = document.activeElement as HTMLElement;
      document.body.append(dialog);
      if (!dialog.open) {
        if (window.OpenClassPopups) window.OpenClassPopups.showModal(dialog);
        else dialog.showModal();
      }
      draw();
    },
    close,
    dispose() {
      close();
      window.removeEventListener('pagehide', close);
    },
  };
}
