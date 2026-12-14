import type { ComponentAppearance, PartAppearance } from './componentAppearance.js';

export const appearanceDesigns = [
  {
    id: 'soft',
    name: '柔和圆角',
    description: '浮起卡片、大圆角与柔和投影',
    radius: 28,
    border: 0,
  },
  {
    id: 'outline',
    name: '清爽线框',
    description: '透明底、虚线框与直角标签',
    radius: 0,
    border: 2,
  },
  {
    id: 'playful',
    name: '活力课堂',
    description: '漫画粗框、高对比色块与硬边投影',
    radius: 12,
    border: 4,
  },
  {
    id: 'minimal',
    name: '极简平面',
    description: '整块主题色、反白文字与无框直角',
    radius: 0,
    border: 0,
  },
  {
    id: 'paper',
    name: '手账纸卡',
    description: '纸色卡片、双线边框与叠纸投影',
    radius: 2,
    border: 3,
  },
] as const;
export const appearancePalettes = [
  {
    id: 'ocean',
    name: '海洋蓝',
    paper: '#edf5ff',
    panel: '#ffffff',
    ink: '#173454',
    muted: '#476480',
    accent: '#245b92',
    onAccent: '#ffffff',
    border: '#a9c6e2',
    secondary: '#dc8738',
  },
  {
    id: 'forest',
    name: '森林绿',
    paper: '#edf8f2',
    panel: '#ffffff',
    ink: '#163f32',
    muted: '#426859',
    accent: '#23705c',
    onAccent: '#ffffff',
    border: '#a6cdbb',
    secondary: '#c28d26',
  },
  {
    id: 'sunshine',
    name: '暖阳橙',
    paper: '#fff4db',
    panel: '#fffdf5',
    ink: '#523416',
    muted: '#78532f',
    accent: '#ad4b12',
    onAccent: '#ffffff',
    border: '#d8ae70',
    secondary: '#347c87',
  },
  {
    id: 'berry',
    name: '莓果粉',
    paper: '#fff0f5',
    panel: '#fffafd',
    ink: '#55243b',
    muted: '#82516b',
    accent: '#a52e65',
    onAccent: '#ffffff',
    border: '#d6a3bb',
    secondary: '#427a93',
  },
  {
    id: 'lavender',
    name: '梦幻紫',
    paper: '#f3efff',
    panel: '#ffffff',
    ink: '#34254e',
    muted: '#665383',
    accent: '#6d46a6',
    onAccent: '#ffffff',
    border: '#bcadd7',
    secondary: '#ae7231',
  },
  {
    id: 'chalk',
    name: '黑板绿',
    paper: '#16392f',
    panel: '#234c3f',
    ink: '#fff9e6',
    muted: '#c9dfd0',
    accent: '#f3d47a',
    onAccent: '#283522',
    border: '#789d89',
    secondary: '#8bd4cc',
  },
  {
    id: 'night',
    name: '星空深蓝',
    paper: '#16233c',
    panel: '#243653',
    ink: '#f5f8ff',
    muted: '#c1cfe2',
    accent: '#9bc5ff',
    onAccent: '#142b49',
    border: '#6b86aa',
    secondary: '#ebbf74',
  },
  {
    id: 'ink',
    name: '水墨灰',
    paper: '#f2f0eb',
    panel: '#fffefa',
    ink: '#262b30',
    muted: '#595f64',
    accent: '#414950',
    onAccent: '#ffffff',
    border: '#a9adae',
    secondary: '#9a643b',
  },
] as const;
export function appearanceTokens(designId: string, paletteId: string) {
  const design = appearanceDesigns.find((d) => d.id === designId);
  const palette = appearancePalettes.find((p) => p.id === paletteId);
  if (!design || !palette) throw Error('未知的组件样式或配色');
  return { design, palette };
}

/** Change presentation only: geometry, hidden answers, media, fonts and actions remain intact. */
export function applyAppearancePreset(
  source: ComponentAppearance,
  designId: string,
  paletteId: string,
  options: { mediaIds?: string[]; surface?: boolean } = {},
): ComponentAppearance {
  const { design: d, palette: c } = appearanceTokens(designId, paletteId);
  const result = structuredClone(source);
  for (const [id, p] of Object.entries(result.parts)) {
    if (options.mediaIds?.includes(id)) continue;
    const button =
      /button|send|next|restart|submit|start|reset|voice|stop|openMedia|confirm|cancel/i.test(id);
    const title = /title|heading/i.test(id);
    const background = /^(background|bg|surface)$/i.test(id);
    const outlined = d.id === 'outline';
    p.background = background ? c.paper : button && !outlined ? c.accent : c.panel;
    p.borderColor = button || title ? c.accent : c.border;
    p.borderWidth = background ? 0 : d.border;
    p.radius = button && d.id === 'soft' ? 120 : d.radius;
    p.text = {
      ...p.text,
      color: button && !outlined ? c.onAccent : /description/i.test(id) ? c.muted : c.ink,
    };
    if (title || button) p.text.bold = true;
    p.borderStyle = d.id === 'outline' ? 'dashed' : d.id === 'paper' ? 'double' : 'solid';
    p.shadow = background
      ? 'none'
      : d.id === 'soft'
        ? 'soft'
        : ['playful', 'paper'].includes(d.id)
          ? 'offset'
          : 'none';
    p.padding = {
      top: 4,
      right: d.id === 'paper' ? 12 : 8,
      bottom: 4,
      left: d.id === 'paper' ? 12 : 8,
    };
    if (d.id === 'outline') {
      p.background = 'transparent';
      p.text.color = c.ink;
    }
    if (d.id === 'playful') {
      p.borderColor = c.ink;
      p.radius = button ? 4 : d.radius;
    }
    if (d.id === 'minimal') {
      p.background = c.accent;
      p.text.color = c.onAccent;
      p.padding = { top: 2, right: 6, bottom: 2, left: 6 };
    }
    if (d.id === 'paper') {
      p.background = button ? c.accent : c.paper;
      p.borderColor = c.ink;
    }

    if (title && d.id === 'playful') {
      p.background = c.accent;
      p.text.color = c.onAccent;
    }
  }
  if (options.surface) {
    const a = result as ComponentAppearance & { surface?: PartAppearance };
    a.surface = {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      ...a.surface,
      background: c.paper,
      borderColor: c.border,
      borderWidth: d.border,
      radius: d.radius,
    };
  }
  return result;
}
