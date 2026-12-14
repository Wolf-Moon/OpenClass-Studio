import { padPptxCrop } from './crop';
import {
  createProject,
  createElement,
  type Project,
  type CanvasElement,
  type Slide,
} from '../model';
import { paragraphDefaults, type Paragraph } from '../paragraphs';
import { dataURL, sha256, assertProject } from '../projectValidation';
import { unpackProject } from '../projectIO';
import { defaultWidget } from '../teaching/widgets';
import { defaultData } from '../dataWidgets/model';
import {
  openPackage,
  all,
  first,
  child,
  children,
  attr,
  number,
  rid,
  type Issue,
  type Relation,
} from './xml';
import { importTiming } from './timing';
import { defaultImageEffects } from '../imageEffects';
const PX = 9525;
export interface ImportResult {
  project: Project;
  issues: Issue[];
  restored: boolean;
}
export async function importPptx(bytes: Uint8Array, restore = true): Promise<ImportResult> {
  const pkg = await openPackage(bytes),
    issues: Issue[] = [];
  if (
    restore &&
    pkg.inventory.has('openclass/project.ocproj') &&
    pkg.inventory.has('openclass/fingerprint.json')
  ) {
    const manifest = JSON.parse(
      new TextDecoder().decode(await pkg.read('openclass/fingerprint.json')),
    );
    const names = [...pkg.inventory.keys()]
      .filter((n) => !n.startsWith('openclass/') && !n.endsWith('/'))
      .sort();
    let matches = Array.isArray(manifest) && manifest.length === names.length;
    for (const name of names)
      if (
        !matches ||
        manifest.find((r: any) => r.name === name)?.hash !== (await sha256(await pkg.read(name)))
      ) {
        matches = false;
        break;
      }
    if (matches) {
      const result = await unpackProject(await pkg.read('openclass/project.ocproj'));
      return {
        project: result.project,
        issues: [
          {
            page: 0,
            level: 'info',
            message: 'PPTX标准内容未变化，已从附带工程恢复OpenClass完整功能。',
          },
        ],
        restored: true,
      };
    }
    issues.push({
      page: 0,
      level: 'info',
      message: 'PPTX内容已被外部编辑，忽略恢复附件，按当前PPTX重新转换。',
    });
  }
  const presentation = await pkg.document('ppt/presentation.xml'),
    rels = await pkg.relations('ppt/presentation.xml');
  const p = createProject();
  p.schemaVersion = 16;
  p.slides = [];
  const size = first(presentation, 'sldSz');
  p.canvas = { width: number(size, 'cx', 12192000) / PX, height: number(size, 'cy', 6858000) / PX };
  const paths = all(presentation, 'sldId')
    .map((e) => rels.find((r) => r.id === rid(e) && !r.external)?.target)
    .filter((s): s is string => !!s);
  if (!paths.length || paths.length > 500) throw Error('PPTX幻灯片数量无效');
  const slideIds = new Map(paths.map((f, i) => [f, 'ppt-slide-' + i]));
  const assets = new Map<string, string>();
  const paddedImages = new Map<string, ReturnType<typeof padPptxCrop> & {assetId:string}>();
  async function asset(path: string) {
    if (assets.has(path)) return assets.get(path)!;
    const bytes = await pkg.read(path),
      ext = path.split('.').pop()!.toLowerCase();
    const mime: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      m4a: 'audio/mp4',
      mp4: 'video/mp4',
      webm: 'video/webm',
      ogg: 'audio/ogg',
    };
    if (!mime[ext]) throw Error('素材格式未支持：' + ext);
    if (ext === 'svg') throw Error('SVG素材需转换为PNG后导入');
    const id = 'ppt-' + (await sha256(bytes));
    p.assets[id] = dataURL(bytes, mime[ext]);
    p.assetNames ??= {};
    p.assetNames[id] = path.split('/').pop()!;
    assets.set(path, id);
    return id;
  }
  for (let i = 0; i < paths.length; i++) {
    const path = paths[i],
      doc = await pkg.document(path),
      sr = await pkg.relations(path),
      root = doc.documentElement;
    const s: Slide = {
      id: slideIds.get(path)!,
      name: attr(first(doc, 'cSld'), 'name', '第 ' + (i + 1) + ' 页'),
      background: '#ffffff',
      hidden: attr(root, 'show') === '0',
      elements: [],
    };
    p.slides.push(s);
    const issue = (message: string, object?: string, level: Issue['level'] = 'approximation') =>
      issues.push({ page: i + 1, object, level, message });
    const layoutRel = sr.find((r) => r.type === 'slideLayout' && !r.external),
      layout = layoutRel ? await pkg.document(layoutRel.target) : undefined;
    const lr = layoutRel ? await pkg.relations(layoutRel.target) : [],
      masterRel = lr.find((r) => r.type === 'slideMaster' && !r.external),
      master = masterRel ? await pkg.document(masterRel.target) : undefined;
    const mr = masterRel ? await pkg.relations(masterRel.target) : [],
      themeRel =
        mr.find((r) => r.type === 'theme' && !r.external) ??
        rels.find((r) => r.type === 'theme' && !r.external);
    const theme = themeRel ? await pkg.document(themeRel.target) : undefined;
    const scheme: Record<string, string> = {
      dk1: '000000',
      lt1: 'FFFFFF',
      tx1: '000000',
      bg1: 'FFFFFF',
      accent1: '4472C4',
    };
    for (const c of children(first(theme, 'clrScheme'))) {
      const value = children(c)[0];
      scheme[c.localName] = attr(value, value?.localName === 'sysClr' ? 'lastClr' : 'val', '000000');
    }
    for (const c of Array.from(first(master, 'clrMap')?.attributes ?? []))
      scheme[c.name] = scheme[c.value] ?? '000000';
    function color(n: Element | undefined, fallback = '#000000'): string {
      const c = children(n).find((e) =>
        ['srgbClr', 'schemeClr', 'sysClr', 'prstClr'].includes(e.localName),
      );
      if (!c) return fallback;
      let hex =
        c.localName === 'schemeClr'
          ? scheme[attr(c, 'val')]
          : c.localName === 'sysClr'
            ? attr(c, 'lastClr')
            : attr(c, 'val');
      if (!/^[a-f0-9]{6}$/i.test(hex ?? '')) return fallback;
      const rgb = [0, 2, 4].map((j) => parseInt(hex.slice(j, j + 2), 16));
      for (const t of children(c)) {
        const v = number(t, 'val') / 100000;
        for (let k = 0; k < 3; k++)
          if (t.localName === 'lumMod') rgb[k] *= v;
          else if (t.localName === 'lumOff') rgb[k] += 255 * v;
          else if (t.localName === 'tint') rgb[k] = rgb[k] * v + 255 * (1 - v);
          else if (t.localName === 'shade') rgb[k] *= v;
      }
      return (
        '#' +
        rgb
          .map((x) =>
            Math.round(Math.min(255, Math.max(0, x)))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
      );
    }
    const bg =
      first(first(doc, 'bg'), 'bgPr') ??
      first(first(layout, 'bg'), 'bgPr') ??
      first(first(master, 'bg'), 'bgPr');
    s.background = color(child(bg, 'solidFill'), '#ffffff');
    const bgRels = first(first(doc, 'bg'), 'bgPr')
      ? sr
      : first(first(layout, 'bg'), 'bgPr')
        ? lr
        : mr;
    const bgImage = bgRels.find((r) => r.id === rid(first(bg, 'blip'), 'embed') && !r.external);
    if (bgImage)
      try {
        s.backgroundImage = { assetId: await asset(bgImage.target), fit: 'cover' };
      } catch (error) {
        issue(String(error), '页面背景', 'unsupported');
      }
    const idMap = new Map<string, CanvasElement>();
    const groupMap = new Map<string, CanvasElement[]>();
    function textStyle(n: Element | undefined, base: any = {}) {
      const style = { ...base };
      if (!n) return style;
      if (n.hasAttribute('sz')) style.fontSize = ((number(n, 'sz') / 100) * 96) / 72;
      for (const [key, out] of [
        ['b', 'bold'],
        ['i', 'italic'],
      ] as const)
        if (n.hasAttribute(key)) style[out] = attr(n, key) === '1';
      if (n.hasAttribute('u')) style.underline = attr(n, 'u') !== 'none';
      if (child(n, 'solidFill')) style.color = color(child(n, 'solidFill'));
      let font = attr(child(n, 'ea'), 'typeface') || attr(child(n, 'latin'), 'typeface');
      if (font.startsWith('+'))
        font = attr(
          child(first(theme, font.includes('mj') ? 'majorFont' : 'minorFont'), font.endsWith('-ea') ? 'ea' : 'latin'),
          'typeface',
          'Arial',
        );
      if (font) style.fontFamily = font;
      return style;
    }
    async function shape(
      n: Element,
      relations: Relation[],
      base: { x: number; y: number; sx: number; sy: number; rotation: number; point?: (x: number, y: number) => { x: number; y: number } },
      inherited = false,
      groupId?: string,
    ) {
      if (n.localName === 'grpSp') {
        const t = first(child(n, 'grpSpPr'), 'xfrm'),
          off = child(t, 'off'),
          ext = child(t, 'ext'),
          co = child(t, 'chOff'),
          ce = child(t, 'chExt');
        const sx = (number(ext, 'cx', 1) / Math.max(1, number(ce, 'cx', 1))) * base.sx,
          sy = (number(ext, 'cy', 1) / Math.max(1, number(ce, 'cy', 1))) * base.sy;
        if (['1', 'true'].includes(attr(t, 'flipH')) || ['1', 'true'].includes(attr(t, 'flipV')))
          issue('组合翻转尚未映射，需检查外观');
        if (number(t, 'rot') && Math.abs(base.sx - base.sy) > 0.001)
          issue('非等比缩放下旋转组合包含剪切，宿主不能精确表示，需检查外观');
        const angle = number(t, 'rot') / 60000 * Math.PI / 180;
        const parentPoint = base.point ?? ((x: number, y: number) => ({ x: base.x + x * base.sx, y: base.y + y * base.sy }));
        const next = {
          x: base.x + (number(off, 'x') / PX) * base.sx - (number(co, 'x') / PX) * sx,
          y: base.y + (number(off, 'y') / PX) * base.sy - (number(co, 'y') / PX) * sy,
          sx,
          sy,
          rotation: base.rotation + number(t, 'rot') / 60000,
          point: (x: number, y: number) => {
            const cx = (number(off, 'x') + number(ext, 'cx') / 2) / PX;
            const cy = (number(off, 'y') + number(ext, 'cy') / 2) / PX;
            const dx = number(off, 'x') / PX + (x - number(co, 'x') / PX) * sx / base.sx - cx;
            const dy = number(off, 'y') / PX + (y - number(co, 'y') / PX) * sy / base.sy - cy;
            return parentPoint(cx + dx * Math.cos(angle) - dy * Math.sin(angle), cy + dx * Math.sin(angle) + dy * Math.cos(angle));
          },
        };
        const group = groupId ?? crypto.randomUUID();
        const start = s.elements.length;
        for (const c of children(n).filter((e) =>
          ['sp', 'pic', 'graphicFrame', 'cxnSp', 'grpSp'].includes(e.localName),
        ))
          await shape(c, relations, next, inherited, group);
        if (!inherited) groupMap.set(attr(first(n, 'cNvPr'), 'id'), s.elements.slice(start));
        return;
      }
      const nv = first(n, 'cNvPr'),
        name = attr(nv, 'name', '对象'),
        original = attr(nv, 'id'),
        ph = first(n, 'ph');
      if (inherited && ph) return;
      const match = (source: Document | undefined, byType = false) =>
        all(source, 'sp').find((e) => {
          const q = first(e, 'ph');
          return q && ph && (byType
            ? attr(q, 'type', 'obj') === attr(ph, 'type', 'obj')
            : attr(q, 'idx', '0') === attr(ph, 'idx', '0'));
        });
      const layoutParent = match(layout), masterParent = match(master, true),
        parent = layoutParent ?? masterParent,
        sp = child(n, 'spPr'),
        xfrm = child(sp, 'xfrm') ?? child(n, 'xfrm') ?? first(layoutParent, 'xfrm') ?? first(masterParent, 'xfrm');
      if (!xfrm) {
        issue('对象缺少位置，按默认位置保留', name);
      }
      const off = child(xfrm, 'off'),
        ext = child(xfrm, 'ext'),
        tx = child(n, 'txBody'),
        geometry = child(sp, 'prstGeom'),
        kind = attr(geometry, 'prst', 'rect');
      const hasText =
        all(tx, 't').some((t) => (t.textContent ?? '').length > 0) ||
        attr(first(n, 'cNvSpPr'), 'txBox') === '1';
      let type =
        n.localName === 'pic'
          ? 'image'
          : hasText
            ? 'text'
            : n.localName === 'cxnSp' || kind === 'line'
              ? 'line'
              : kind === 'ellipse'
                ? 'ellipse'
                : 'rectangle';
      const media = first(n, 'audioFile') ?? first(n, 'videoFile') ?? first(n, 'media');
      const link = media && (rid(media, 'link') || rid(media, 'embed'));
      const mediaRel = relations.find((r) => r.id === link && !r.external);
      if (mediaRel) type = /\.(mp3|wav|m4a|ogg)$/i.test(mediaRel.target) ? 'audio' : 'video';
      const e = createElement(type, s.elements.length);
      e.id = crypto.randomUUID();
      e.name = name;
      e.groupId = groupId;
      e.x = base.x + (number(off, 'x') / PX) * base.sx;
      e.y = base.y + (number(off, 'y') / PX) * base.sy;
      e.width = Math.max(1, (number(ext, 'cx', 320 * PX) / PX) * base.sx);
      e.height = Math.max(1, (number(ext, 'cy', 200 * PX) / PX) * base.sy);
      if (base.point) {
        const center = base.point((number(off, 'x') + number(ext, 'cx', 320 * PX) / 2) / PX, (number(off, 'y') + number(ext, 'cy', 200 * PX) / 2) / PX);
        e.x = center.x - e.width / 2;
        e.y = center.y - e.height / 2;
      }
      e.rotation = number(xfrm, 'rot') / 60000 + base.rotation;
      e.props.fill = child(sp, 'noFill')
        ? 'transparent'
        : color(child(sp, 'solidFill'), 'transparent');
      const ln = child(sp, 'ln');
      e.props.stroke = child(ln, 'noFill')
        ? 'transparent'
        : color(child(ln, 'solidFill'), '#000000');
      e.props.strokeWidth = ln ? number(ln, 'w', PX) / PX : 0;
      e.props.dashed = !!child(ln, 'prstDash') && attr(child(ln, 'prstDash'), 'val') !== 'solid';
      const alpha = first(child(sp, 'solidFill'), 'alpha');
      if (alpha) e.opacity = number(alpha, 'val', 100000) / 100000;
      const grad = child(sp, 'gradFill'),
        stops = all(grad, 'gs');
      if (stops.length >= 2)
        e.props.gradient = {
          start: color(stops[0]),
          end: color(stops.at(-1)),
          angle: number(child(grad, 'lin'), 'ang') / 60000,
          version:2, type:child(grad,'path')?'radial':'linear',
          stops:stops.map(stop=>({position:Math.max(0,Math.min(1,number(stop,'pos')/100000)),color:first(stop,'alpha')&&number(first(stop,'alpha'),'val')===0?'transparent':color(stop)})),
          ...(child(grad,'path')?{centerX:number(first(grad,'fillToRect'),'l',50000)/100000,centerY:number(first(grad,'fillToRect'),'t',50000)/100000}:{}),
        };

      if (kind === 'roundRect') e.props.cornerRadius = Math.min(e.width, e.height) * 0.15;
      if (['triangle', 'diamond'].includes(kind))
        e.props.outline = { type: kind as 'triangle' | 'diamond' };
      else if (!['rect', 'roundRect', 'ellipse', 'line'].includes(kind))
        issue('自选图形 ' + kind + ' 暂以矩形保留', name);
      if (child(sp, 'custGeom')) {
        const paths = all(child(sp, 'custGeom'), 'path');
        try {
          if (paths.length !== 1) throw Error('多路径');
          const path = paths[0],
            width = number(path, 'w', e.width * PX),
            height = number(path, 'h', e.height * PX);
          let d = '';
          for (const command of children(path)) {
            const pts = children(command, 'pt').map((pt) => {
              const a = attr(pt, 'x'),
                b = attr(pt, 'y');
              if (!/^-?\d+$/.test(a) || !/^-?\d+$/.test(b)) throw Error('公式路径');
              return `${Number(a) / width},${Number(b) / height}`;
            });
            if (command.localName === 'moveTo') d += 'M' + pts.join(' ');
            else if (command.localName === 'lnTo') d += 'L' + pts.join(' ');
            else if (command.localName === 'cubicBezTo') d += 'C' + pts.join(' ');
            else if (command.localName === 'quadBezTo') d += 'Q' + pts.join(' ');
            else if (command.localName === 'close') d += 'Z';
            else throw Error('弧形路径');
          }
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          svg.setAttribute('d', d);
          const length = svg.getTotalLength();
          if (!Number.isFinite(length) || length <= 0) throw Error('空路径');
          const points = Array.from({ length: 64 }, (_, i) =>
            svg.getPointAtLength((length * i) / 63),
          );
          if (points.some((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) throw Error('超界路径');
          e.props.outline = {
            type: 'freehand',
            closed: !!child(path, 'close'),
            points: points.map((p) => ({ x: p.x, y: p.y })),
          };
          issue('自定义路径已采样为可编辑曲线', name);
        } catch {
          issue('复杂自定义图形路径尚未完全映射，需核对', name, 'unsupported');
        }
      }
      const fillImage = relations.find(
        (r) => r.id === rid(first(child(sp, 'blipFill'), 'blip'), 'embed') && !r.external,
      );
      if (fillImage && ['rectangle', 'ellipse'].includes(e.type))
        try {
          e.props.imageFill = { assetId: await asset(fillImage.target), fit: 'stretch' };
        } catch (error) {
          issue(String(error), name, 'unsupported');
        }
      const flipX = ['1', 'true'].includes(attr(xfrm, 'flipH'));
      const flipY = ['1', 'true'].includes(attr(xfrm, 'flipV'));
      if (type === 'image' && (flipX || flipY))
        e.props.imageEffects = { ...defaultImageEffects, flipX, flipY };
      else if (type === 'line' && kind === 'line') {
        e.type = 'rectangle';
        e.props.fill = 'transparent';
        e.props.outline = { type: 'freehand', closed: false, points: [
          { x: flipX ? 1 : 0, y: flipY ? 1 : 0 },
          { x: flipX ? 0 : 1, y: flipY ? 0 : 1 },
        ] };
      } else if (flipX || flipY) issue('对象翻转需核对', name);
      if (hasText && !['rect', 'roundRect'].includes(kind))
        issue('带文字的非矩形图形按可编辑文本框保留，外形需核对', name);
      if (type === 'image' && (kind !== 'rect' || e.props.strokeWidth))
        issue('图片外框、非矩形裁切和装饰效果未完整映射', name);
      if (tx && type === 'text') {
        const body = child(tx, 'bodyPr'),
          ps = children(tx, 'p');
        const inheritedBodies = [child(child(masterParent, 'txBody'), 'bodyPr'), child(child(layoutParent, 'txBody'), 'bodyPr'), body];
        const bodyAttr = (key: string, fallback: string) => {
          const source = [...inheritedBodies].reverse().find(b => b?.hasAttribute(key));
          return attr(source, key, fallback);
        };
        const textType = ['title', 'ctrTitle'].includes(attr(ph, 'type')) ? 'titleStyle' : ['body', 'obj', 'subTitle'].includes(attr(ph, 'type')) ? 'bodyStyle' : 'otherStyle';
        const levelStyles = (level: number) => [
          child(first(presentation, 'defaultTextStyle'), 'lvl' + (level + 1) + 'pPr'),
          child(first(master, textType), 'lvl' + (level + 1) + 'pPr'),
          ...[masterParent, layoutParent, n].map(shape => child(child(child(shape, 'txBody'), 'lstStyle'), 'lvl' + (level + 1) + 'pPr')),
        ];
        const defaults = {
          fontSize: 24,
          fontFamily: 'Arial',
          color: color(child(child(n, 'style'), 'fontRef'), '#000000'),
        };
        const fit = [...inheritedBodies].reverse().map(b => child(b, 'normAutofit')).find(Boolean);
        const fontScale = number(fit, 'fontScale', 100000) / 100000;
        Object.assign(e.props, defaults, { fill: 'transparent', legacyTextLayout: false });
        const paragraphs: Paragraph[] = ps.map((par) => {
          const pr = child(par, 'pPr'),
            levels = [...levelStyles(number(pr, 'lvl')), pr],
            pick = (key: string) => [...levels].reverse().map(p => child(p, key)).find(Boolean),
            def = levels.reduce((style, p) => textStyle(child(p, 'defRPr'), style), defaults);
          // Shape fontRef overrides master defaults, while paragraph/run colors remain explicit.
          if (child(child(n, 'style'), 'fontRef') && !levels.slice(2).some(p => child(child(p, 'defRPr'), 'solidFill')))
            def.color = defaults.color;
          let text = '';
          const runs: NonNullable<Paragraph['runs']> = [];
          for (const r of children(par))
            if (['r', 'fld'].includes(r.localName)) {
              const value = child(r, 't')?.textContent ?? '';
              runs.push({
                start: text.length,
                end: text.length + value.length,
                style: textStyle(child(r, 'rPr'), def),
              });
              text += value;
            } else if (r.localName === 'br') text += '\n';
          // The actual runs determine the line box; a default 24px must not
          // enlarge lines whose runs are all smaller.
          const fontSize = (runs.length ? Math.max(...runs.map(r => r.style.fontSize ?? def.fontSize)) : textStyle(child(par, 'endParaRPr'), def).fontSize) * fontScale;
          for (const run of runs) if (run.style.fontSize !== undefined) run.style.fontSize *= fontScale;
          const spacing = pick('lnSpc');
          const lineHeight = child(spacing, 'spcPts')
            ? number(child(spacing, 'spcPts'), 'val') / 75 / fontSize
            : number(child(spacing, 'spcPct'), 'val', 100000) / 100000;
          const space = (name: string) => {
            const value = pick(name);
            return child(value, 'spcPct') ? number(child(value, 'spcPct'), 'val') / 100000 * fontSize : number(child(value, 'spcPts'), 'val') / 75;
          };
          if (lineHeight < 1 || lineHeight > 3) issue('行距超出当前1~3倍范围，已限制，需核对', name);
          return {
            ...paragraphDefaults,
            text,
            runs: runs.filter((r) => r.end > r.start),
            fontSize,
            list: child(pr, 'buChar') ? 'bullet' : child(pr, 'buAutoNum') ? 'number' : 'none',
            level: Math.min(2, number(pr, 'lvl')),
            lineHeight: Math.max(1, Math.min(3, lineHeight - number(fit, 'lnSpcReduction') / 100000)),
            before: space('spcBef'),
            after: space('spcAft'),
          };
        });
        e.props.paragraphs = paragraphs;
        e.props.text = paragraphs.map((p) => p.text).join('\n');
        const alignment = [...levelStyles(number(child(ps[0], 'pPr'), 'lvl')), child(ps[0], 'pPr')].reverse().find(pr => pr?.hasAttribute('algn'));
        e.props.align =
          ({ ctr: 'center', r: 'right' } as any)[attr(alignment, 'algn')] ?? 'left';
        e.props.textLayout = {
          left: Number(bodyAttr('lIns', '0')) / PX,
          right: Number(bodyAttr('rIns', '0')) / PX,
          top: Number(bodyAttr('tIns', '0')) / PX,
          bottom: Number(bodyAttr('bIns', '0')) / PX,
          vertical: ({ ctr: 'middle', b: 'bottom' } as any)[bodyAttr('anchor', 't')] ?? 'top',
        };
        const fill = color(child(sp, 'solidFill'), 'transparent');
        if (fill !== 'transparent' || e.props.strokeWidth)
          e.props.controlStyle = {
            background: fill,
            borderColor: e.props.stroke,
            borderWidth: e.props.strokeWidth,
            radius: e.props.cornerRadius,
          };
        if (attr(body, 'vert', 'horz') !== 'horz') issue('竖排文字按横排保留', name);
        if (first(tx, 'effectLst') || all(tx, 'rPr').some(r => !!child(r, 'ln')))
          issue('文字描边、阴影等特效未完整映射', name);
        if (child(body, 'spAutoFit') || child(body, 'normAutofit'))
          issue('文字自动适应按固定文本框导入，字体替代时需检查溢出', name);
      }
      if (type === 'image' || mediaRel) {
        const imageRel =
          mediaRel ?? relations.find((r) => r.id === rid(first(n, 'blip'), 'embed') && !r.external);
        if (imageRel)
          try {
            const id = await asset(imageRel.target);
            e.props.assetId = id;
            e.props.src = p.assets[id];
            e.props.fit = 'stretch';
            if (type === 'image') {
              const img = new Image();
              img.src = p.assets[id];
              await img.decode();
              e.props.sourceWidth = img.naturalWidth;
              e.props.sourceHeight = img.naturalHeight;
              const fillRect = first(n, 'fillRect');
              const l = number(fillRect, 'l'), r = number(fillRect, 'r');
              const t = number(fillRect, 't'), b = number(fillRect, 'b');
              if (l || r || t || b) {
                const ratio = img.naturalWidth / img.naturalHeight / (e.width / e.height);
                const ix = Math.round(Math.max(0, 1 - ratio) * 50000);
                const iy = Math.round(Math.max(0, 1 - 1 / ratio) * 50000);
                if (Math.abs(l - ix) <= 2 && Math.abs(r - ix) <= 2 && Math.abs(t - iy) <= 2 && Math.abs(b - iy) <= 2)
                  e.props.fit = 'contain';
                else issue('图片自定义填充区域尚未映射', name);
              }
            }
            const crop = first(n, 'srcRect');
            if (crop) {
              const x = number(crop, 'l') / 100000,
                y = number(crop, 't') / 100000;
              e.props.crop = {
                x,
                y,
                width: 1 - x - number(crop, 'r') / 100000,
                height: 1 - y - number(crop, 'b') / 100000,
              };
              const key = id + JSON.stringify(e.props.crop);
              let padded = paddedImages.get(key);
              if (!padded && (x < 0 || y < 0 || x + e.props.crop.width > 1 || y + e.props.crop.height > 1)) {
                const source = new Image(); source.src = p.assets[id]; await source.decode();
                const result = padPptxCrop(source, e.props.crop);
                if (result) {
                  const assetId = 'asset-' + crypto.randomUUID();
                  padded = {...result, assetId}; paddedImages.set(key, padded);
                  p.assets[assetId] = result.src;
                  p.assetNames ??= {}; p.assetNames[assetId] = (p.assetNames[id] || name) + '（裁剪留白）.png';
                }
              }
              if (padded) {
                e.props.assetId = padded.assetId; e.props.src = padded.src;
                e.props.sourceWidth = padded.width; e.props.sourceHeight = padded.height;
                e.props.crop = padded.crop;
              }
              // DrawingML stretches the selected source rectangle into the frame.
              // Re-fitting it to the frame aspect ratio loses nonuniform scaling.
              e.props.fit = 'stretch';
            }
          } catch (error) {
            issue(String(error), name, 'unsupported');
            e.type = 'text';
            e.props.text = '[无法导入素材：' + name + ']';
          }
        else {
          issue('外链或缺失媒体未下载', name, 'unsupported');
          e.type = 'text';
          e.props.text = '[缺失素材：' + name + ']';
        }
      }
      const table = first(n, 'tbl');
      if (table) {
        const w = defaultWidget('table');
        w.data = defaultData();
        w.data.rows = children(table, 'tr').map((tr) =>
          children(tr, 'tc').map((tc) =>
            all(tc, 't')
              .map((t) => t.textContent ?? '')
              .join(''),
          ),
        );
        e.type = 'teaching';
        e.props.teachingWidget = w;
        issue('表格文字与单元格数据已保留；列宽和单元格样式按宿主预设重建', name);
        if (all(table, 'tc').some((tc) => attr(tc, 'gridSpan') || attr(tc, 'rowSpan')))
          issue('合并单元格展开，需核对表格布局', name);
      }
      const chart = first(n, 'chart');
      if (chart) {
        const cr = relations.find((r) => r.id === rid(chart) && !r.external);
        if (cr) {
          const cd = await pkg.document(cr.target),
            plot = first(cd, 'plotArea'),
            ct = children(plot).find((n) => n.localName.endsWith('Chart'));
          if (ct && ['barChart', 'lineChart', 'pieChart', 'doughnutChart'].includes(ct.localName)) {
            const w = defaultWidget('chart'),
              d = defaultData(),
              series = children(ct, 'ser');
            d.chartType = ct.localName.replace('Chart', '') as any;
            const labels = all(first(series[0], 'cat'), 'pt').map(
              (pt) => first(pt, 'v')?.textContent ?? '',
            );
            d.rows = [
              [
                '项目',
                ...series.map(
                  (s, j) => first(child(s, 'tx'), 'v')?.textContent ?? '系列' + (j + 1),
                ),
              ],
              ...labels.map((v, k) => [
                v,
                ...series.map((s) =>
                  Number(
                    all(child(s, 'val'), 'pt').find((pt) => number(pt, 'idx') === k)?.textContent ??
                      0,
                  ),
                ),
              ]),
            ];
            d.series = series.map((_, j) => j + 1);
            w.data = d;
            e.type = 'teaching';
            e.props.teachingWidget = w;
            issue('图表数据已保留，样式按OpenClass重建', name);
          } else {
            e.type = 'text';
            e.props.text = '[不支持的图表：' + name + ']';
            issue('特殊图表类型未转换', name, 'unsupported');
          }
        }
      }
      const action = first(nv, 'hlinkClick') ?? first(n, 'hlinkClick');
      if (action) {
        const r = relations.find((r) => r.id === rid(action));
        if (r?.external && /^https?:\/\//i.test(r.target))
          e.action = { type: 'url', url: r.target };
        else if (r && slideIds.has(r.target))
          e.action = { type: 'page', target: slideIds.get(r.target)! };
        else if (attr(action, 'action').includes('nextslide')) e.action = { type: 'next' };
        else if (attr(action, 'action').includes('previousslide')) e.action = { type: 'previous' };
        else issue('特殊点击动作未转换', name, 'unsupported');
      }
      if (first(n, 'oleObj') || first(n, 'relIds')) {
        issue('OLE或SmartArt不具备原生编辑映射', name, 'unsupported');
        if (!tx && !table && !chart) {
          e.type = 'text';
          e.props.text = '[待替换：' + name + ']';
        }
      }
      if (['1', 'true'].includes(attr(nv, 'hidden'))) e.visible = false;
      s.elements.push(e);
      if (!inherited) idMap.set(original, e);
    }
    if (attr(root, 'showMasterSp', '1') !== '0')
      for (const [d, r] of [
        [master, mr],
        [layout, lr],
      ] as const)
        for (const n of children(first(d, 'spTree')).filter((e) =>
          ['sp', 'pic', 'grpSp', 'cxnSp'].includes(e.localName),
        ))
          await shape(n, r, { x: 0, y: 0, sx: 1, sy: 1, rotation: 0 }, true);
    for (const n of children(first(doc, 'spTree')).filter((e) =>
      ['sp', 'pic', 'grpSp', 'cxnSp', 'graphicFrame'].includes(e.localName),
    ))
      await shape(n, sr, { x: 0, y: 0, sx: 1, sy: 1, rotation: 0 });
    const tr = first(doc, 'transition'),
      effect = children(tr).find((e) => !['sndAc', 'extLst'].includes(e.localName));
    if (effect) {
      const type = effect.localName;
      if (
        ['fade', 'push', 'wipe', 'split', 'cover', 'uncover', 'zoom', 'blinds', 'checker'].includes(
          type,
        )
      )
        s.transition = {
          type: type as any,
          duration: attr(tr, 'spd') === 'fast' ? 500 : attr(tr, 'spd') === 'slow' ? 1500 : 1000,
          direction:
            ({ l: 'left', r: 'right', u: 'up', d: 'down' } as any)[attr(effect, 'dir')] ?? 'left',
        };
      else {
        s.transition = { type: 'fade', duration: 1000 };
        issue('翻页效果 ' + type + ' 使用淡化近似');
      }
    }
    importTiming(doc, s, idMap, p.canvas, issue, groupMap);
    if (first(doc, 'extLst')) issue('扩展内容按已识别部分转换；专有扩展需检查', '', 'info');
    s.elements.forEach((e, j) => (e.zIndex = j));
  }
  issues.push({
    page: 0,
    level: 'info',
    message:
      '文字排版使用本机字体；备注、批注、嵌入字体、特殊效果和母版继承关系不作为可编辑结构保留。母版内容已展开。',
  });
  assertProject(p);
  return { project: p, issues, restored: false };
}
