import { appearanceTokens } from '../appearancePresets.js';
import type { DataWidget } from './model.js';

export function applyDataAppearancePreset(
  source: DataWidget,
  designId: string,
  paletteId: string,
): DataWidget {
  const { design, palette: c } = appearanceTokens(designId, paletteId);
  const d = structuredClone(source);
  const outlined = design.id === 'outline';
  const padding = design.id === 'minimal' ? 4 : design.id === 'playful' ? 12 : 8;
  d.header = {
    ...d.header,
    background: outlined ? c.panel : c.accent,
    color: outlined ? c.ink : c.onAccent,
    bold: true,
    padding,
  };
  d.body = { ...d.body, background: c.panel, color: c.ink, padding };
  d.title = { ...d.title, background: c.paper, color: c.ink, bold: true };
  d.borderColor =
    design.id === 'minimal'
      ? c.accent
      : ['playful', 'paper'].includes(design.id)
        ? c.ink
        : c.border;
  if (design.id === 'minimal') {
    d.body.background = c.accent;
    d.body.color = c.onAccent;
    d.title.background = c.accent;
    d.title.color = c.onAccent;
  }
  if (design.id === 'paper') {
    d.body.background = c.paper;
    d.header.background = c.paper;
    d.header.color = c.ink;
    d.body.padding = 12;
    d.header.padding = 12;
  }
  if (design.id === 'playful') {
    d.header.padding = 16;
    d.title.background = c.accent;
    d.title.color = c.onAccent;
  }

  d.palette = [c.accent, c.secondary, c.muted, c.border, c.ink];
  // Keep intentional per-cell formatting, source bindings, series, data and actions.
  return d;
}
