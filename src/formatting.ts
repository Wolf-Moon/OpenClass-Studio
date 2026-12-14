import type { CanvasElement } from './model.js';
import { paragraphsOf, paragraphPatch } from './paragraphs.js';
const family = (e: CanvasElement) =>
  ['rectangle', 'ellipse'].includes(e.type)
    ? 'shape'
    : ['line', 'arrow'].includes(e.type)
      ? 'line'
      : e.type;
export const canPaintFormat = (source: CanvasElement, target: CanvasElement) =>
  family(source) === family(target) && !target.locked;
export function formatPatch(source: CanvasElement, target: CanvasElement) {
  const keys = ['shadow', 'cornerRadius', 'gradient', 'fill', 'stroke', 'strokeWidth'];
  if (target.type === 'text')
    keys.push(
      'fontFamily',
      'fontSize',
      'color',
      'bold',
      'italic',
      'underline',
      'align',
      'textLayout',
    );
  const props = Object.fromEntries(keys.map((k) => [k, structuredClone(source.props[k])]));
  if (target.type === 'text' && source.props.paragraphs) {
    const { text: _, runs: _runs, ...style } = paragraphsOf(source)[0];
    Object.assign(
      props,
      paragraphPatch(paragraphsOf(target).map((p) => ({ ...style, text: p.text, runs: p.runs }))),
    );
  }
  return { id: target.id, opacity: source.opacity, props };
}
