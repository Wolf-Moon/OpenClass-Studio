/** Canonicalize opaque colors at the AI input boundary; never silently discard alpha. */
export function assistantColor(value: unknown, path: string): string {
  const names: Record<string, string> = {
    black: '#000000',
    white: '#ffffff',
    red: '#ff0000',
    green: '#008000',
    blue: '#0000ff',
    yellow: '#ffff00',
    cyan: '#00ffff',
    aqua: '#00ffff',
    magenta: '#ff00ff',
    fuchsia: '#ff00ff',
    gray: '#808080',
    grey: '#808080',
    silver: '#c0c0c0',
    maroon: '#800000',
    olive: '#808000',
    lime: '#00ff00',
    teal: '#008080',
    navy: '#000080',
    purple: '#800080',
    orange: '#ffa500',
    pink: '#ffc0cb',
    brown: '#a52a2a',
    gold: '#ffd700',
    rebeccapurple: '#663399',
  };
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if(s==='transparent'||s==='透明')return 'transparent';
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map((c) => c + c).join('');
  if (Object.hasOwn(names, s)) return names[s];
  if (/^#[0-9a-f]{8}$/.test(s) && s.endsWith('ff')) return s.slice(0, 7);
  if (/^#[0-9a-f]{4}$/.test(s) && s.endsWith('f'))
    return '#' + [...s.slice(1, 4)].map((c) => c + c).join('');
  const m = /^rgba?\((.*)\)$/.exec(s);
  if (m) {
    const parts = m[1].split(/[,\s/]+/).filter(Boolean);
    if (parts.length === 3 || parts.length === 4) {
      const alpha =
        parts[3] === undefined
          ? 1
          : parts[3].endsWith('%')
            ? Number(parts[3].slice(0, -1)) / 100
            : Number(parts[3]);
      const values = parts
        .slice(0, 3)
        .map((c) => (c.endsWith('%') ? (Number(c.slice(0, -1)) * 255) / 100 : Number(c)));
      if (
        alpha === 1 &&
        values.every(
          (v, i) =>
            /^(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(parts[i]) &&
            Number.isFinite(v) &&
            v >= 0 &&
            v <= 255,
        )
      )
        return '#' + values.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    }
  }
  throw Error(
    `${path} 颜色无效：${JSON.stringify(value)}。请使用六位颜色（如#ffffff）；半透明颜色不能直接写入此字段，请用对应透明度设置或HTML方案。`,
  );
}
