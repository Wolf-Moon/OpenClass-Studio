import { wrapTextMarkup } from './textLayout';
import type { CanvasElement } from './model';
import { cssText, elementStyle, escapeHTML } from './render';
import { paragraphMarkup, paragraphsOf } from './paragraphs';
export function textOverflows(element: CanvasElement): boolean {
  if (element.type !== 'text') return false;
  const node = document.createElement('div');
  node.className = 'object';
  node.style.cssText = cssText({
    ...elementStyle(element),
    left: 0,
    top: 0,
    transform: 'none',
    visibility: 'hidden',
    position: 'fixed',
    zIndex: -1,
  });
  node.innerHTML =
    element.props.paragraphs || element.props.legacyTextLayout === false
      ? paragraphMarkup(paragraphsOf(element), element.props.underline)
      : escapeHTML(element.props.text ?? '');
  node.innerHTML = wrapTextMarkup(element, node.innerHTML);
  document.body.append(node);
  try {
    const content = node.querySelector<HTMLElement>('.text-content');
    const layout = node.querySelector<HTMLElement>('.text-layout');
    return content && layout
      ? content.scrollHeight >
          layout.clientHeight -
            parseFloat(getComputedStyle(layout).paddingTop) -
            parseFloat(getComputedStyle(layout).paddingBottom) +
            0.5
      : node.scrollHeight > element.height + 0.5;
  } finally {
    node.remove();
  }
}
