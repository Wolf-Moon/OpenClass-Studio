import { embeddedDocuments } from './embeddedDocuments';
import type { Analysis } from './source';
import { reference } from './source';
import { queryTemplateDOM } from './templateDOM';
import { createElement, createProject, type Project, type CanvasElement } from '../model';
import { assertProject } from '../projectValidation';
import { buildImportedProject } from './build';
import { buildRebuiltProject, type RebuildPlan } from './rebuild';

export interface PageCandidate {
  id: string;
  file: string;
  selector: string;
  name: string;
  text: string;
  complex: boolean;
  embeddedHTML?: string;
  evidenceId?: string;
}
export interface ConversionCatalog {
  contextId: string;
  pages: PageCandidate[];
  assets?: {
    id: string;
    file: string;
    mime: string;
    inline?: { page: string; start: number; end: number };
  }[];
  evidence?: {
    files: { file: string; source: string; truncated: boolean; id?: string; parent?: string }[];
    warnings: string[];
    editableData?: {page:string;path:string;value:string;type:string}[];
  };
}
export interface ConversionPlan {
  version: 1;
  contextId: string;
  pages: { id: string; name: string; mode: 'native' | 'html' }[];
  includeOriginal: boolean;
  notes: string[];
}
export interface ConversionIssue {
  page: string;
  target: string;
  message: string;
}
export interface ConversionResult {
  project: Project;
  issues: ConversionIssue[];
  objects: number;
  nativePages?: number;
  status?: 'fallback-only' | 'partial' | 'generated-unverified';
}

function documentFor(html: string) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  // Stable local IDs, never CSS selectors invented by a model.
  let i = 0;
  for (const n of queryTemplateDOM(d, '*')) n.setAttribute('data-oc-native', String(i++));
  return d;
}
export function conversionCatalog(a: Analysis): ConversionCatalog {
  const pages: PageCandidate[] = [];
  const evidenceFiles: {
    file: string;
    source: string;
    truncated: boolean;
    id: string;
    parent?: string;
  }[] = [];
  for (const file of a.source.pages) {
    const f = a.source.files[file];
    if (!f?.text) continue;
    const embedded = embeddedDocuments(f.text);
    let shell = f.text;
    for (const [i, child] of embedded.entries())
      shell = shell.replace(
        child.raw,
        JSON.stringify(`[独立内嵌网页 ${file}#embedded-${i + 1}：${child.label}]`),
      );
    const documents = [
      { html: f.text, evidence: shell, id: file, label: '', embedded: false },
      ...embedded.map((child, i) => ({
        html: child.html,
        evidence: child.html,
        id: file + '#embedded-' + (i + 1),
        label: child.label,
        embedded: true,
      })),
    ];
    for (const document of documents) {
      evidenceFiles.push({
        file,
        id: document.id,
        source: document.evidence,
        truncated: false,
        ...(document.embedded
          ? { parent: file }
          : file.includes('.oci-embedded-')
            ? { parent: file.split('.oci-embedded-')[0] }
            : {}),
      });
      const d = documentFor(document.html);
      let nodes = queryTemplateDOM(
        d,
        'template,section.slide,section.page,div.slide,div.page,section[data-slide],div[data-slide],section[data-page],div[data-page],section[id^="page-"],div[id^="page-"]',
      );
      // Select outer page containers only; nested templates are handled by their parent.
      nodes = nodes.filter(
        (n) =>
          !nodes.some(
            (other) =>
              other !== n &&
              (other.contains(n) ||
                (other instanceof HTMLTemplateElement && other.content.contains(n))),
          ),
      );
      if (!nodes.length) nodes = [d.body];
      for (const node of nodes) {
        if (pages.length >= 80) throw Error('识别到超过80个页段，请拆分网页再转换');
        const content = node instanceof HTMLTemplateElement ? node.content : node;
        const summary = content.cloneNode(true) as ParentNode;
        summary.querySelectorAll('script,style').forEach((n) => n.remove());
        const text = (summary.textContent || '').replace(/\s+/g, ' ').slice(0, 500);
        const title = content.querySelector('h1,h2,h3')?.textContent?.trim();
        pages.push({
          id: 'page' + pages.length,
          file,
          evidenceId: document.id,
          ...(document.embedded ? { embeddedHTML: document.html } : {}),
          selector: `[data-oc-native="${node.getAttribute('data-oc-native')}"]`,
          name: (title || document.label || node.id || file).slice(0, 100),
          text,
          complex:
            !!content.querySelector('script,canvas,iframe,svg,input,select,textarea,[onclick]') ||
            !!d.querySelector('script'),
        });
      }
    }
  }
  // Only source documents, not downloaded libraries or binary payloads. No execution.
  const assets: NonNullable<ConversionCatalog['assets']> = Object.entries(a.source.files)
    .filter(([, f]) => /^data:(image|audio|video)\//.test(f.src || ''))
    .map(([file, f], i) => ({ id: 'media' + i, file, mime: f.mime }));
  const inline = new Map<string, string>();
  for (const page of a.source.pages)
    for (const match of (a.source.files[page]?.text || '').matchAll(
      /data:(?:image|audio|video)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g,
    )) {
      const value = match[0];
      if (inline.has(value)) continue;
      const id = 'media' + assets.length;
      inline.set(value, id);
      assets.push({
        id,
        file: page + ' 内嵌素材 ' + inline.size,
        mime: value.slice(5, value.indexOf(';')),
        inline: { page, start: match.index!, end: match.index! + value.length },
      });
    }
  const warnings: string[] = [];
  const files = evidenceFiles.map((file) => {
    const source = file.source.replace(/data:[^\s"'<>]+/g, (value) =>
      inline.has(value) ? `[内嵌图片:${inline.get(value)}]` : '[内嵌资源载荷省略]',
    );
    if (source.length > 52000)
      warnings.push(`${file.id} 源码较长，已完整保留；请逐页转换，不能以部分源码代替完整功能`);
    return { ...file, source };
  });
  const editableData=a.parts.filter(p=>p.script).map(p=>({page:p.page,path:p.script!.path||p.label,value:p.value,type:p.script!.valueType||'string'}));
  return { contextId: crypto.randomUUID(), pages, assets, evidence: { files, warnings, editableData } };
}
export function defaultConversionPlan(c: ConversionCatalog): ConversionPlan {
  return {
    version: 1,
    contextId: c.contextId,
    pages: c.pages.map((p) => ({ id: p.id, name: p.name, mode: 'native' })),
    includeOriginal: c.pages.some((p) => p.complex),
    notes: [],
  };
}
export function validateConversionPlan(value: unknown, c: ConversionCatalog): ConversionPlan {
  const v = value as ConversionPlan;
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    v.version !== 1 ||
    v.contextId !== c.contextId
  )
    throw Error('转换方案版本或上下文不匹配，请使用当前提示词');
  if (
    Object.keys(v).some(
      (k) => !['version', 'contextId', 'pages', 'includeOriginal', 'notes'].includes(k),
    )
  )
    throw Error('转换方案含未支持字段');
  if (
    !Array.isArray(v.pages) ||
    !v.pages.length ||
    v.pages.length > 80 ||
    typeof v.includeOriginal !== 'boolean' ||
    !Array.isArray(v.notes) ||
    v.notes.length > 80 ||
    v.notes.some((n) => typeof n !== 'string' || n.length > 2000)
  )
    throw Error('转换方案格式无效');
  const ids = new Set<string>();
  for (const p of v.pages) {
    if (
      !p ||
      Object.keys(p).some((k) => !['id', 'name', 'mode'].includes(k)) ||
      !c.pages.some((x) => x.id === p.id) ||
      ids.has(p.id) ||
      !['native', 'html'].includes(p.mode) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 100
    )
      throw Error('页段重复、不存在或设置无效');
    ids.add(p.id);
  }
  if (c.pages.some((p) => !ids.has(p.id)))
    throw Error('方案遗漏页段；请为每个页段指定 native 或 html，不能静默丢弃内容');
  return structuredClone(v);
}

function offlineDocument(a: Analysis, candidate: PageCandidate, width: number, height: number) {
  const d = documentFor(candidate.embeddedHTML ?? a.source.files[candidate.file].text!);
  const base = a.source.files[candidate.file].baseUrl || candidate.file;
  const asset = (url: string, from = base) => {
    if (/^data:image\//i.test(url)) return url;
    const f = a.source.files[reference(url, from) || ''];
    return f?.src || '';
  };
  const css = (s: string, from: string, seen = new Set<string>()): string =>
    s
      .replace(
        /@import\s+(?:url\(\s*(['"]?)(.*?)\1\s*\)|(['"])(.*?)\3)\s*([^;]*);/gi,
        (_, _q, u, _q2, u2, media) => {
          const key = reference(u || u2, from) || '',
            f = a.source.files[key];
          if (!f?.text || seen.has(key)) return '';
          return (
            (media.trim() ? `@media ${media}{` : '') +
            css(f.text, f.baseUrl || key, new Set([...seen, key])) +
            (media.trim() ? '}' : '')
          );
        },
      )
      .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_, _q, u) => `url("${asset(u, from)}")`);
  const target = queryTemplateDOM(d, candidate.selector)[0];
  if (!target) throw Error('页段不存在');
  const isBody = target === d.body;
  if (target instanceof HTMLTemplateElement) {
    d.body.replaceChildren(target.content.cloneNode(true));
  } else if (!isBody) {
    const copy = target.cloneNode(true) as HTMLElement;
    d.body.replaceChildren(copy);
    copy.hidden = false;
    copy.classList.add('active');
    copy.classList.remove('hidden');
    copy.style.setProperty(
      'display',
      copy.classList.contains('flex') ? 'flex' : copy.classList.contains('grid') ? 'grid' : 'block',
      'important',
    );
    copy.style.setProperty('visibility', 'visible', 'important');
    copy.style.setProperty('position', 'relative', 'important');
    copy.style.setProperty('inset', 'auto', 'important');
  }
  for (const n of queryTemplateDOM(d, 'script,base,meta[http-equiv],iframe,object,embed'))
    n.remove();
  for (const n of queryTemplateDOM(d, '*')) {
    for (const attr of [...n.attributes])
      if (/^on/i.test(attr.name)) {
        n.setAttribute('data-oc-scripted', 'true');
        n.removeAttribute(attr.name);
      }
    n.removeAttribute('srcset');
    for (const key of ['src', 'poster'])
      if (n.hasAttribute(key)) n.setAttribute(key, asset(n.getAttribute(key)!));
    if (n.hasAttribute('style')) n.setAttribute('style', css(n.getAttribute('style')!, base));
  }
  for (const link of queryTemplateDOM(d, 'link')) {
    const key = reference(link.getAttribute('href') || '', base) || '',
      f = a.source.files[key];
    if (link.getAttribute('rel') === 'stylesheet' && f?.text) {
      const style = d.createElement('style');
      style.textContent = css(f.text, f.baseUrl || key);
      link.replaceWith(style);
    } else link.remove();
  }
  for (const style of queryTemplateDOM(d, 'style'))
    style.textContent = css(style.textContent || '', base);
  const reset = d.createElement('style');
  reset.textContent = `html,body{margin:0!important;width:${width}px!important;min-height:${height}px!important}*{animation:none!important;transition:none!important;caret-color:transparent!important}`;
  d.head.append(reset);
  const policy = d.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content =
    "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src 'none'; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
  d.head.prepend(policy);
  return '<!doctype html>' + d.documentElement.outerHTML;
}

const color = (v: string, fallback = 'transparent') => {
  const match = v.match(/^rgba?\((\d+)[, ]+(\d+)[, ]+(\d+)(?:\s*[,/]\s*([\d.]+))?\)$/);
  if (!match) return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  if (match[4] === '0') return 'transparent';
  return '#' + [1, 2, 3].map((i) => Number(match[i]).toString(16).padStart(2, '0')).join('');
};
const alpha = (v: string) => {
  const m = v.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/);
  return m ? Number(m[1]) : 1;
};
export async function buildNativeProject(
  a: Analysis,
  catalog: ConversionCatalog,
  rawPlan: ConversionPlan | RebuildPlan,
  options: { name: string; width: number; height: number; incomplete: boolean },
): Promise<ConversionResult> {
  if (rawPlan.version === 2) return buildRebuiltProject(a, catalog, rawPlan, options);
  const plan = validateConversionPlan(rawPlan, catalog);
  if (![options.width, options.height].every((v) => Number.isInteger(v) && v >= 320 && v <= 7680))
    throw Error('画布尺寸须为320至7680整数');
  if (a.issues.length && !options.incomplete) throw Error('请先补齐资源，或明确允许不完整导入');
  const project = createProject();
  project.schemaVersion = 16;
  project.canvas = { width: options.width, height: options.height };
  project.slides = [];
  const issues: ConversionIssue[] = [],
    links: { element: CanvasElement; target: string; file: string }[] = [],
    targets = new Map<string, string>();
  const addIssue = (page: string, target: string, message: string) => {
    if (!issues.some((i) => i.page === page && i.target === target && i.message === message))
      issues.push({ page, target, message });
  };
  for (const choice of plan.pages.filter((p) => p.mode === 'native')) {
    const candidate = catalog.pages.find((p) => p.id === choice.id)!;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${options.width}px;height:${options.height}px;border:0;visibility:hidden;pointer-events:none`;
    try {
      const loaded = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('静态排版超时')), 15000);
        frame.onload = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      frame.srcdoc = offlineDocument(a, candidate, options.width, options.height);
      document.body.append(frame);
      await loaded;
      const d = frame.contentDocument!,
        win = frame.contentWindow!;
      await Promise.race([
        Promise.all([...d.images].map((i) => i.decode().catch(() => {}))),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
      await d.fonts.ready;
      const slide = {
        id: crypto.randomUUID(),
        name: choice.name,
        background: color(win.getComputedStyle(d.body).backgroundColor, '#ffffff'),
        elements: [] as CanvasElement[],
      };
      if (slide.background === 'transparent') slide.background = '#ffffff';
      project.slides.push(slide);
      const original = queryTemplateDOM(
        documentFor(candidate.embeddedHTML ?? a.source.files[candidate.file].text!),
        candidate.selector,
      )[0];
      if (original?.id) targets.set(candidate.file + '#' + original.id, slide.id);
      targets.set(candidate.file, targets.get(candidate.file) || slide.id);
      if (candidate.complex)
        addIssue(
          choice.name,
          '页面',
          '含脚本或复杂交互，原生页仅转换可确定的静态布局；完整交互请使用保留的原网页',
        );
      if (/tailwind/i.test(a.source.files[candidate.file].text || ''))
        addIssue(
          choice.name,
          '动态样式',
          'Tailwind运行时脚本未在原生测量中执行，动态生成样式可能缺失；请使用HTML保真页',
        );
      if (/animation\s*:|@keyframes/i.test(a.source.files[candidate.file].text || ''))
        addIssue(choice.name, 'CSS动画', '原生化冻结CSS动画，动画时序保留于原网页');
      const nodes = [...d.body.querySelectorAll<HTMLElement>('*')];
      if (nodes.length > 10000) throw Error('单页超过10000个节点，请拆分后转换');
      const add = (type: string, n: HTMLElement, r: DOMRect, s: CSSStyleDeclaration) => {
        if (slide.elements.length >= 1000) throw Error('单页超过1000个对象，请拆分后转换');
        const e = createElement(type, slide.elements.length);
        Object.assign(e, {
          x: r.x,
          y: r.y,
          width: Math.max(1, r.width),
          height: Math.max(1, r.height),
          name: (
            [n.getAttribute('alt'), n.getAttribute('aria-label'), n.textContent, n.id]
              .map((value) => (value || '').replace(/\s+/g, ' ').trim())
              .find(Boolean) ||
            (
              { rectangle: '网页背景', image: '网页图片', text: '网页文字' } as Record<
                string,
                string
              >
            )[type] ||
            '网页对象'
          ).slice(0, 60),
          opacity: Math.max(0, Math.min(1, Number(s.opacity))),
        });
        e.props.fill = 'transparent';
        e.props.stroke = 'transparent';
        e.props.strokeWidth = 0;
        slide.elements.push(e);
        return e;
      };
      for (const n of nodes) {
        if (n.tagName.toLowerCase() === 'svg')
          addIssue(choice.name, n.id || 'SVG', 'SVG内部图形未拆为原生对象，保留原网页');
        if (
          n.closest('template,script,style,svg') ||
          ['LINK', 'META', 'BR', 'SOURCE'].includes(n.tagName)
        )
          continue;
        const s = win.getComputedStyle(n),
          r = n.getBoundingClientRect();
        if (!r.width || !r.height || s.display === 'none' || s.visibility === 'hidden') continue;
        const label = n.id || n.tagName.toLowerCase();
        if (
          s.transform !== 'none' ||
          s.filter !== 'none' ||
          s.clipPath !== 'none' ||
          s.boxShadow !== 'none'
        )
          addIssue(choice.name, label, '变换、滤镜、裁剪或阴影可能无法精确还原');
        if (r.bottom > options.height + 1 || r.right > options.width + 1 || r.x < 0 || r.y < 0)
          addIssue(choice.name, label, '内容超出画布，可能需要调整画布或拆页');
        if (
          ['CANVAS', 'VIDEO', 'AUDIO', 'INPUT', 'SELECT', 'TEXTAREA'].includes(n.tagName) ||
          n.dataset.ocScripted
        )
          addIssue(choice.name, label, '动态控件或脚本事件未转换，保留原网页作为交互回退');
        const background = color(s.backgroundColor),
          border = color(s.borderTopColor),
          borderWidth = parseFloat(s.borderTopWidth) || 0;
        if (background !== 'transparent' || borderWidth > 0) {
          const box = add('rectangle', n, r, s);
          box.props.fill = background;
          box.props.stroke = border;
          box.props.strokeWidth = borderWidth;
          box.opacity *= alpha(s.backgroundColor);
          if (alpha(s.backgroundColor) < 1 && borderWidth > 0)
            addIssue(choice.name, label, '背景与边框不透明度不同，已统一对象透明度，请核验');
          box.props.cornerRadius = Math.min(
            parseFloat(s.borderTopLeftRadius) || 0,
            Math.min(r.width, r.height) / 2,
          );
        }
        if (s.backgroundImage !== 'none')
          addIssue(
            choice.name,
            label,
            '背景图、渐变或多层背景未原生化，请在原网页或对象填充中核验',
          );
        if (n.tagName === 'IMG') {
          const src = (n as HTMLImageElement).getAttribute('src') || '';
          if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)) {
            const id =
              Object.keys(project.assets).find((k) => project.assets[k] === src) ||
              'html-native-' + crypto.randomUUID();
            project.assets[id] = src;
            const e = add('image', n, r, s);
            e.props.assetId = id;
            e.props.src = src;
            e.props.fit =
              s.objectFit === 'cover' ? 'cover' : s.objectFit === 'contain' ? 'contain' : 'stretch';
            project.assetNames = {
              ...project.assetNames,
              [id]: n.getAttribute('alt') || '网页图片',
            };
          } else addIssue(choice.name, label, '图片缺失或格式未支持原生转换');
        }
        // Convert direct text nodes with browser-measured line rectangles; nested emphasis retains its own style.
        for (const node of [...n.childNodes]) {
          if (node.nodeType !== 3 || !node.textContent?.trim()) continue;
          const range = d.createRange();
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          if (!rect.width || !rect.height) continue;
          const e = add('text', n, rect, s),
            fontSize = parseFloat(s.fontSize) || 16;
          e.props.text = node.textContent.replace(/\s+/g, ' ').trim();
          e.props.color = color(s.color, '#222222');
          if (e.props.color === 'transparent') e.props.color = '#222222';
          e.opacity *= alpha(s.color);
          e.props.fontFamily = s.fontFamily.split(',')[0].replace(/["']/g, '');
          e.props.fontSize = fontSize;
          e.props.bold = Number(s.fontWeight) >= 600 || s.fontWeight === 'bold';
          e.props.italic = s.fontStyle === 'italic';
          e.props.underline = s.textDecorationLine.includes('underline');
          e.props.align =
            s.textAlign === 'center' ? 'center' : s.textAlign === 'right' ? 'right' : 'left';
          e.props.textLayout = { top: 0, right: 0, bottom: 0, left: 0, vertical: 'top' };
          e.props.paragraphs = [
            {
              text: e.props.text,
              lineHeight: Math.max(
                0.5,
                Math.min(5, (parseFloat(s.lineHeight) || fontSize * 1.2) / fontSize),
              ),
              before: 0,
              after: 0,
              list: 'none',
              level: 0,
            },
          ];
          e.height = Math.max(e.height, fontSize * 1.3);
        }
        const anchor = n.closest('a[href]');
        if (anchor === n) {
          const href = anchor.getAttribute('href') || '';
          const e = add('rectangle', n, r, s);
          e.name = '链接 · ' + (n.textContent || href).slice(0, 50);
          if (/^https?:\/\//i.test(href)) e.action = { type: 'url', url: href };
          else links.push({ element: e, target: href, file: candidate.file });
        }
        if (s.animationName !== 'none') addIssue(choice.name, label, 'CSS 动画未转换');
      }
      if (!slide.elements.length)
        addIssue(choice.name, '页面', '未提取到可见对象，可能依赖脚本生成或外部样式');
    } finally {
      frame.onload = null;
      frame.remove();
    }
  }
  for (const link of links) {
    const key = link.target.startsWith('#')
      ? link.file + link.target
      : reference(link.target, link.file) || '';
    const target = targets.get(key);
    if (target) link.element.action = { type: 'page', target };
    else addIssue('页面跳转', link.target, '目标没有转换为原生页，未生成猜测跳转');
  }
  if (plan.includeOriginal || plan.pages.some((p) => p.mode === 'html')) {
    const original = buildImportedProject(a, {
      ...options,
      enabled: a.parts.map((p) => p.key),
      navigation: a.source.pages.length > 1,
    });
    Object.assign(project.assets, original.assets);
    project.componentDefinitions = original.componentDefinitions;
    project.assetNames = { ...project.assetNames, ...original.assetNames };
    original.slides[0].name = '原网页（保留交互）';
    project.slides.push(...original.slides);
    addIssue(
      '原网页',
      'HTML 回退',
      '复杂页段合并保留于完整原网页页，内部翻页由网页自己控制；不是逐像素原生转换',
    );
  }
  if (!project.slides.length) throw Error('没有可生成的页面');
  project.htmlImportReport = {
    version: 2,
    mode: 'native-hybrid',
    plan,
    issues,
    source: a.source.name,
  };
  assertProject(project);
  const nativePages = plan.pages.filter((p) => p.mode === 'native').length;
  return {
    project,
    issues,
    objects: project.slides.reduce((n, s) => n + s.elements.length, 0),
    nativePages,
    status: nativePages ? 'partial' : 'fallback-only',
  };
}
