import type { skinStyle, skinMediaMarkup } from './appearanceSkin.js';
import type { PartAppearance } from './componentAppearance.js';
/** Called after host widget controls have been mounted. */
export function applyWidgetSkins(
  scene: HTMLElement,
  resources: string[],
  style: typeof skinStyle,
  media: typeof skinMediaMarkup,
) {
  const apply = (node: HTMLElement, look: PartAppearance, ids: Record<string, number>) => {
    for (const [key, value] of Object.entries(style(look)))
      (node.style as any)[key] = typeof value === 'number' ? value + 'px' : value;
    node.style.transform = `rotate(${look.rotation ?? 0}deg)`;
    if (look.zIndex !== undefined) node.style.zIndex = String(look.zIndex);
    if (look.opacity !== undefined) node.style.opacity = String(look.opacity);
    if (look.media && !node.querySelector(':scope > [data-skin-media]')) {
      node.insertAdjacentHTML('afterbegin', media(look, resources[ids[look.media.assetId]]));
      const video = node.querySelector<HTMLVideoElement>(':scope > video[data-skin-media]');
      if (video) {
        video.muted = true;
        void video.play().catch(() => {});
      }
    }
  };
  scene.querySelectorAll<HTMLElement>('[data-teaching-widget]').forEach((host) => {
    const { widget, bridgeResources = {} } = JSON.parse(host.dataset.teachingWidget!);
    const appearance = widget.appearance;
    if (!appearance) return;
    const root = host.querySelector<HTMLElement>('.teaching-widget');
    if (!root || root.dataset.hideWebFrame === 'true') return;
    if (appearance.surface) apply(root, appearance.surface, bridgeResources);
    if (widget.kind === 'web') {
      if (widget.webFrameBorder !== undefined) {
        root.style.borderWidth = widget.webFrameBorder + 'px';
        root.style.borderStyle = 'solid';
        if (!widget.webFrameBorder) root.style.borderRadius = '0';
      }
      if (widget.webFramePadding !== undefined) {
        root.style.padding = widget.webFramePadding + 'px';
      }
    }
    // Percentage-positioned controls need a containing block inside the padding.
    let controlParent = root;
    if (widget.kind === 'web' && widget.webFramePadding > 0 && appearance.parts.frame) {
      controlParent = document.createElement('div');
      controlParent.style.cssText = 'position:absolute;inset:' + widget.webFramePadding + 'px';
      root.append(controlParent);
    }
    root.querySelectorAll<HTMLElement>('[data-widget-control]').forEach((control) => {
      const p = appearance.parts[control.dataset.widgetControl!];
      if (!p) return;
      const region = document.createElement('div');
      region.dataset.widgetRegion = control.dataset.widgetControl;
      Object.assign(region.style, {
        position: 'absolute',
        boxSizing: 'border-box',
        left: p.x + '%',
        top: p.y + '%',
        width: p.width + '%',
        height: p.height + '%',
        display: p.visible === false ? 'none' : 'block',
      });
      Object.assign(control.style, {
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        margin: '0',
        textAlign: p.align ?? '',
        background: 'transparent',
        border: '0',
      });
      if (p.text) {
        const s = p.text;
        if (s.fontSize) control.style.fontSize = s.fontSize + 'px';
        if (s.fontFamily) control.style.fontFamily = JSON.stringify(s.fontFamily);
        if (s.color) control.style.color = s.color;
        if (s.bold !== undefined) control.style.fontWeight = s.bold ? 'bold' : 'normal';
        if (s.italic !== undefined) control.style.fontStyle = s.italic ? 'italic' : 'normal';
        if (s.underline !== undefined)
          control.style.textDecoration = s.underline ? 'underline' : 'none';
      }
      region.append(control);
      controlParent.append(region);
    });
    root.querySelectorAll<HTMLElement>('[data-widget-region]').forEach((region) => {
      const p = appearance.parts[region.dataset.widgetRegion!];
      if (!p) return;
      apply(region, p, bridgeResources);
      // The region owns the skin; native controls remain transparent and usable.
      for (const control of region.querySelectorAll<HTMLElement>('button,input,textarea,select')) {
        if (p.background !== undefined || p.media) control.style.background = 'transparent';
        if (p.borderWidth !== undefined) control.style.border = '0';
        if (p.padding) control.style.padding = '0';
      }
    });
  });
}
