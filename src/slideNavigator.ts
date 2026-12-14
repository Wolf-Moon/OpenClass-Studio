/** Static, lazy page previews. Never mount component players in thumbnails. */
export function mountSlideNavigator(
  slides: HTMLElement[],
  resources: string[],
  counter: HTMLButtonElement,
  current: () => number,
  jump: (index: number) => void,
) {
  const templates = slides.map((scene, pageIndex) => {
    const clone = scene.cloneNode(true) as HTMLElement;
    clone.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      const config = JSON.parse(root.dataset.component!);
      if (config.definition?.requiredCapabilities?.includes('panorama.v1')) {
        const tour = config.values?.tour;
        const first = tour?.scenes?.find((s: any) => s.id === tour.initialSceneId);
        const resource = config.panoramaResources?.[first?.assetId];
        if (Number.isInteger(resource)) {
          const img = document.createElement('img');
          img.dataset.resource = String(resource);
          img.style.cssText = 'width:100%;height:100%;object-fit:cover';
          root.replaceChildren(img);
        }
      }
    });
    clone
      .querySelectorAll('audio,video,iframe,canvas,button,input,textarea,select')
      .forEach((node) => {
        const label = document.createElement('span');
        label.textContent =
          node.tagName === 'VIDEO'
            ? '▶ 视频'
            : node.tagName === 'AUDIO'
              ? '♫ 音频'
              : node.tagName === 'IFRAME'
                ? '嵌入网页'
                : '';
        node.replaceWith(label);
      });
    const ids = new Map(
      Array.from(clone.querySelectorAll('[id]')).map((n, i) => [n.id, `nav-${pageIndex}-${i}`]),
    );
    for (const node of [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))]) {
      for (const attr of Array.from(node.attributes))
        if (
          attr.name === 'tabindex' ||
          attr.name === 'role' ||
          attr.name.startsWith('on') ||
          (attr.name.startsWith('data-') && !['data-resource', 'data-type'].includes(attr.name))
        )
          node.removeAttribute(attr.name);
      if (node.id && ids.has(node.id)) node.id = ids.get(node.id)!;
      for (const attr of Array.from(node.attributes)) {
        let value = attr.value;
        for (const [oldId, newId] of ids) {
          value = value.split(`url(#${oldId})`).join(`url(#${newId})`);
          if ((attr.name === 'href' || attr.name === 'xlink:href') && value === '#' + oldId)
            value = '#' + newId;
        }
        if (value !== attr.value) node.setAttribute(attr.name, value);
      }
    }
    clone.classList.remove('scene');
    clone.classList.add('slide-nav-preview');
    clone.removeAttribute('hidden');
    clone.inert = true;
    clone.setAttribute('aria-hidden', 'true');
    clone.style.position = 'absolute';
    clone.style.transformOrigin = 'top left';
    clone.style.pointerEvents = 'none';
    return clone;
  });
  const panel = document.createElement('section');
  panel.id = 'slide-navigator';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '页面导航');
  const header = document.createElement('header');
  const title = document.createElement('strong');
  title.textContent = '选择页面';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.textContent = '×';
  closeButton.setAttribute('aria-label', '关闭页面导航');
  header.append(title, closeButton);
  const strip = document.createElement('div');
  strip.className = 'slide-nav-strip';
  panel.append(header, strip);
  document.body.append(panel);
  strip.addEventListener(
    'wheel',
    (event) => {
      if (
        Math.abs(event.deltaY) > Math.abs(event.deltaX) &&
        strip.scrollWidth > strip.clientWidth &&
        strip.scrollHeight <= strip.clientHeight
      ) {
        event.preventDefault();
        strip.scrollLeft += event.deltaY;
      }
    },
    { passive: false },
  );
  counter.title = '点击选择页面';
  counter.setAttribute('aria-label', '页面导航');
  counter.setAttribute('aria-haspopup', 'dialog');
  counter.setAttribute('aria-controls', panel.id);
  counter.setAttribute('aria-expanded', 'false');
  let drag: { id: number; x: number; scroll: number; moved: boolean } | undefined;
  let suppressClick = false;
  strip.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    drag = { id: event.pointerId, x: event.clientX, scroll: strip.scrollLeft, moved: false };
  });
  strip.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (event.buttons === 0) {
      endDrag();
      return;
    }
    const distance = event.clientX - drag.x;
    if (!drag.moved && Math.abs(distance) < 6) return;
    if (!drag.moved) {
      drag.moved = true;
      suppressClick = true;
      strip.setPointerCapture(event.pointerId);
      strip.classList.add('dragging');
    }
    event.preventDefault();
    strip.scrollLeft = drag.scroll - distance;
  });
  const endDrag = () => {
    const id = drag?.id;
    drag = undefined;
    strip.classList.remove('dragging');
    if (id !== undefined && strip.hasPointerCapture(id)) strip.releasePointerCapture(id);
  };
  strip.addEventListener('pointerup', endDrag);
  strip.addEventListener('pointercancel', endDrag);
  strip.addEventListener('pointerleave', () => {
    if (!drag?.moved) endDrag();
  });
  strip.addEventListener('lostpointercapture', endDrag);
  strip.addEventListener('dragstart', (event) => event.preventDefault());
  strip.addEventListener(
    'click',
    (event) => {
      if (suppressClick && event.detail !== 0) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressClick = false;
      }
    },
    true,
  );
  let observer: IntersectionObserver | undefined;
  function close(focus = true) {
    endDrag();
    suppressClick = false;
    panel.hidden = true;
    counter.setAttribute('aria-expanded', 'false');
    observer?.disconnect();
    strip.replaceChildren();
    if (focus) counter.focus({ preventScroll: true });
  }
  function open() {
    panel.hidden = false;
    counter.setAttribute('aria-expanded', 'true');
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            const frame = entry.target as HTMLElement;
            const i = Number(frame.dataset.pageIndex),
              clone = templates[i].cloneNode(true) as HTMLElement;
            clone.style.transform = `scale(${176 / Number(slides[i].dataset.width)})`;
            clone.querySelectorAll<HTMLImageElement>('img[data-resource]').forEach((img) => {
              img.src = resources[Number(img.dataset.resource)];
              img.decoding = 'async';
            });
            frame.append(clone);
            observer?.unobserve(frame);
          }
      },
      { root: strip, rootMargin: '180px' },
    );
    slides.forEach((slide, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'slide-nav-item';
      const name = slide.getAttribute('aria-label') || `第 ${i + 1} 页`,
        hidden = slide.dataset.hidden === 'true';
      button.setAttribute('aria-label', `第 ${i + 1} 页：${name}${hidden ? '（隐藏）' : ''}`);
      button.setAttribute('aria-current', i === current() ? 'page' : 'false');
      const frame = document.createElement('span');
      frame.className = 'slide-nav-frame';
      frame.dataset.pageIndex = String(i);
      frame.style.height = `${(176 * Number(slide.dataset.height)) / Number(slide.dataset.width)}px`;
      const label = document.createElement('span');
      label.className = 'slide-nav-label';
      label.textContent = `${i + 1}. ${name}${hidden ? ' · 隐藏' : ''}`;
      button.append(frame, label);
      strip.append(button);
      observer!.observe(frame);
      button.onclick = () => {
        close(false);
        if (i !== current()) jump(i);
        else counter.focus({ preventScroll: true });
      };
    });
    const active = strip.children[current()] as HTMLElement;
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  counter.onclick = () => (panel.hidden ? open() : close());
  closeButton.onclick = () => close();
  document.addEventListener(
    'click',
    (event) => {
      if (
        !panel.hidden &&
        !panel.contains(event.target as Node) &&
        !counter.contains(event.target as Node)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      }
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (panel.hidden) return;
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      const buttons = Array.from(strip.querySelectorAll('button')),
        at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const target =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? buttons.length - 1
            : ['ArrowRight', 'ArrowDown', 'PageDown'].includes(event.key)
              ? Math.min(buttons.length - 1, at + 1)
              : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)
                ? Math.max(0, at - 1)
                : -1;
      if (target >= 0) {
        event.preventDefault();
        buttons[target].focus();
        buttons[target].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        if (document.activeElement === closeButton) buttons[current()]?.focus();
        else closeButton.focus();
      }
    },
    true,
  );
  return { close: () => close(false) };
}

export const slideNavigatorCSS = `
#slide-navigator[hidden]{display:none}
#slide-navigator{position:fixed;left:50%;transform:translateX(-50%);bottom:58px;width:min(960px,calc(100vw - 24px));max-height:calc(100vh - 80px);z-index:2147480000;background:#202e45;color:#fff;border:1px solid #7187a5;border-radius:12px;box-shadow:0 12px 40px #0008;display:flex;flex-direction:column;box-sizing:border-box}
#slide-navigator header{display:flex;align-items:center;justify-content:space-between;padding:4px 14px;flex-shrink:0}
#slide-navigator button{font:inherit;color:inherit;cursor:pointer}
#slide-navigator header button{border:0;background:transparent;font-size:28px;min-width:44px;min-height:44px}
.slide-nav-strip{display:flex;gap:12px;overflow:auto;padding:4px 14px 16px;min-height:0;overscroll-behavior:contain;touch-action:pan-y;user-select:none}
#slide-navigator .slide-nav-item{cursor:grab}
#slide-navigator .slide-nav-strip.dragging,#slide-navigator .slide-nav-strip.dragging *{cursor:grabbing}
.slide-nav-item{flex:0 0 188px;align-self:flex-start;background:#152033;border:2px solid transparent;border-radius:8px;padding:4px;box-sizing:border-box;text-align:left}
.slide-nav-item[aria-current=page]{border-color:#61b5ff;background:#24466b}
#slide-navigator button:focus-visible{outline:2px solid #ffd36c;outline-offset:2px}
.slide-nav-frame{display:block;width:176px;position:relative;overflow:hidden;background:#fff;color:#000;border-radius:3px;pointer-events:none}
.slide-nav-preview{margin:0;left:0;top:0;overflow:hidden}
.slide-nav-label{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px;padding:7px 2px 3px}
`;
