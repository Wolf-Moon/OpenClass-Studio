import type { CanvasElement } from './model.js';
import { cssText } from './render.js';
export const defaultTextLayout = { top: 0, right: 0, bottom: 0, left: 0, vertical: 'top' as const };
export function textLayoutStyle(e: CanvasElement) {
  const v = e.props.textLayout ?? defaultTextLayout;
  return {
    height: '100%',
    boxSizing: 'border-box' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    overflow: 'hidden',
    paddingTop: Math.min(v.top, e.height / 2),
    paddingBottom: Math.min(v.bottom, e.height / 2),
    paddingLeft: Math.min(v.left, e.width / 2),
    paddingRight: Math.min(v.right, e.width / 2),
  };
}
export function textContentStyle(e: CanvasElement) {
  return {
    flex: '0 0 auto',
    minWidth: 0,
    marginTop: e.props.textLayout?.vertical !== 'top' ? 'auto' : '0',
    marginBottom: e.props.textLayout?.vertical === 'middle' ? 'auto' : '0',
  };
}
export function wrapTextMarkup(e: CanvasElement, html: string) {
  return e.props.textLayout
    ? `<div class="text-layout" style="${cssText(textLayoutStyle(e))}"><div class="text-content" style="${cssText(textContentStyle(e))}">${html}</div></div>`
    : html;
}
