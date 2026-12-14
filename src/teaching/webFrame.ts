import type { TeachingWidget } from './widgets.js';

// Also embedded in the offline player. Keep this function self-contained.
export function webFrameLayout(widget: TeachingWidget) {
  const plain = widget.showTitle === false && widget.showDescription === false;
  const hidden = widget.hideWebFrame ?? (!widget.appearance && (plain || !!widget.autoFitWeb));
  const compact = hidden || (widget.hideWebFrame === undefined && !!widget.autoFitWeb);
  const skin = widget.appearance?.surface;
  const padding = widget.webFramePadding ?? skin?.padding?.top ?? (widget.appearance || compact ? 0 : 22);
  const border = widget.webFrameBorder ?? skin?.borderWidth ?? (compact ? 0 : 2);
  const surface = {
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: compact ? '0' : '12px',
    background: compact ? 'transparent' : '#f7fbff',
    color: '#183047',
    border: hidden ? '0' : border + 'px solid #78a6c8',
    borderRadius: hidden || !border ? '0' : '18px',
    padding: hidden ? '0' : padding + 'px',
    overflow: compact ? 'hidden' : 'auto',
    font: '24px Arial,"Microsoft YaHei",sans-serif',
    textAlign: 'left',
    whiteSpace: 'pre-wrap',
  } as const;
  return {
    hidden, surface, padding, border,
    title: !compact && widget.showTitle !== false,
    description: !compact && widget.showDescription !== false,
    help: '离开本页前，请在嵌入应用中下载保存作品。重新进入会重新加载。',
    warning: '外部网页需要网络，部分网站禁止嵌入。',
  };
}
