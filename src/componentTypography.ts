import type { TextStyle } from './textRuns.js';
import { cssFontFamily } from './fontNames.js';
export function componentTypography(s?: TextStyle) {
  return Object.fromEntries(
    Object.entries({
      fontFamily: s?.fontFamily ? cssFontFamily(s.fontFamily) : undefined,
      fontSize: s?.fontSize,
      color: s?.color,
      fontWeight: s?.bold === undefined ? undefined : s.bold ? 'bold' : 'normal',
      fontStyle: s?.italic === undefined ? undefined : s.italic ? 'italic' : 'normal',
      textDecoration: s?.underline === undefined ? undefined : s.underline ? 'underline' : 'none',
    }).filter(([, value]) => value !== undefined),
  );
}
