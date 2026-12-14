/** Self-contained DOM-only Markdown and bubble renderer, also serialized into offline lessons. */
export function createChatPresentation() {
  const el = (tag: string, text?: string) => {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  function inline(parent: HTMLElement, source: string, depth = 0) {
    if (depth > 8) {
      parent.append(document.createTextNode(source));
      return;
    }
    const re =
      /(`+)([^`]*?)\1|!\[([^\]]*)\]\(([^)]*)\)|\[([^\]]+)\]\(([^\s)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|\*([^*\n]+)\*|_([^_\n]+)_/g;
    let start = 0;
    for (const m of source.matchAll(re)) {
      parent.append(document.createTextNode(source.slice(start, m.index)));
      let n: HTMLElement;
      if (m[1]) n = el('code', m[2]);
      else if (m[3] !== undefined) n = el('span', '[图片：' + m[3] + ']');
      else if (m[5]) {
        const a = el('a') as HTMLAnchorElement;
        try {
          const u = new URL(m[6]);
          if (!['https:', 'http:', 'mailto:'].includes(u.protocol)) throw Error();
          a.href = u.href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.color = 'inherit';
          n = a;
        } catch {
          n = el('span');
        }
        inline(n, m[5], depth + 1);
      } else {
        n = el(m[7] || m[8] ? 'strong' : m[9] ? 'del' : 'em');
        inline(n, m[7] || m[8] || m[9] || m[10] || m[11], depth + 1);
      }
      if (n.tagName === 'CODE') {
        n.style.background = 'rgba(127,127,127,.16)';
        n.style.padding = '1px 4px';
        n.style.borderRadius = '4px';
      }
      parent.append(n);
      start = m.index! + m[0].length;
    }
    parent.append(document.createTextNode(source.slice(start)));
  }
  function markdown(parent: HTMLElement, source: string, depth = 0) {
    if (depth > 8) {
      parent.append(el('p', source));
      return;
    }
    const lines = source.replace(/\r\n?/g, '\n').split('\n');
    const cellLine = (s: string) =>
      s
        .trim()
        .replace(/^\||\|$/g, '')
        .split(/(?<!\\)\|/)
        .map((x) => x.trim().replace(/\\\|/g, '|'));
    const special = (s: string) =>
      /^\s*$|^\s*(`{3,}|~{3,})|^#{1,6}\s|^\s*>|^\s*(?:[-+*]|\d+[.)])\s|^\s*(?:---+|\*\*\*+|___+)\s*$/.test(
        s,
      );
    for (let i = 0; i < lines.length;) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      const fence = line.match(/^\s*(`{3,}|~{3,})(.*)$/);
      if (fence) {
        const code = el('code');
        const body: string[] = [];
        i++;
        while (
          i < lines.length &&
          !new RegExp('^\\s*' + fence[1][0] + '{' + fence[1].length + ',}\\s*$').test(lines[i])
        )
          body.push(lines[i++]);
        if (i < lines.length) i++;
        code.textContent = body.join('\n');
        const pre = el('pre');
        pre.style.cssText =
          'overflow:auto;max-width:100%;padding:10px;border-radius:6px;background:rgba(127,127,127,.14);white-space:pre;font-size:.9em';
        pre.append(code);
        parent.append(pre);
        continue;
      }
      if (
        i + 1 < lines.length &&
        line.includes('|') &&
        cellLine(lines[i + 1]).every((c) => /^:?-{3,}:?$/.test(c))
      ) {
        const table = el('table');
        table.style.cssText = 'border-collapse:collapse;width:100%;font:inherit';
        const wrap = el('div');
        wrap.style.overflowX = 'auto';
        const heads = cellLine(line),
          align = cellLine(lines[i + 1]);
        const row = (cells: string[], header = false) => {
          const tr = el('tr');
          cells.forEach((c, j) => {
            const td = el(header ? 'th' : 'td');
            td.style.cssText = 'border:1px solid currentColor;padding:6px;text-align:left';
            td.style.textAlign = align[j]?.endsWith(':')
              ? align[j]?.startsWith(':')
                ? 'center'
                : 'right'
              : 'left';
            inline(td, c);
            tr.append(td);
          });
          table.append(tr);
        };
        row(heads, true);
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim())
          row(cellLine(lines[i++]));
        wrap.append(table);
        parent.append(wrap);
        continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        const h = el('h' + heading[1].length);
        h.style.cssText =
          'font-size:' + Math.max(1, 1.55 - heading[1].length * 0.1) + 'em;margin:.6em 0 .3em';
        inline(h, heading[2]);
        parent.append(h);
        i++;
        continue;
      }
      if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
        parent.append(el('hr'));
        i++;
        continue;
      }
      if (/^\s*>/.test(line)) {
        const group: string[] = [];
        while (i < lines.length && /^\s*>/.test(lines[i]))
          group.push(lines[i++].replace(/^\s*> ?/, ''));
        const q = el('blockquote');
        q.style.cssText =
          'margin:8px 0;padding-left:12px;border-left:3px solid currentColor;opacity:.85';
        markdown(q, group.join('\n'), depth + 1);
        parent.append(q);
        continue;
      }
      const list = line.match(/^\s*([-+*]|\d+[.)])\s+(.*)$/);
      if (list) {
        const ordered = /^\d/.test(list[1]),
          ul = el(ordered ? 'ol' : 'ul');
        ul.style.cssText = 'padding-left:1.5em;margin:.4em 0';
        if (ordered) ul.setAttribute('start', String(parseInt(list[1])));
        while (i < lines.length) {
          const item = lines[i].match(/^\s*([-+*]|\d+[.)])\s+(.*)$/);
          if (!item || /^\d/.test(item[1]) !== ordered) break;
          const li = el('li');
          inline(
            li,
            item[2].replace(/^\[([ xX])\]\s/, (_, v) => (v === ' ' ? '☐ ' : '☑ ')),
          );
          ul.append(li);
          i++;
        }
        parent.append(ul);
        continue;
      }
      const p = el('p');
      p.style.margin = '.4em 0';
      inline(p, lines[i++]);
      while (
        i < lines.length &&
        !special(lines[i]) &&
        !(
          i + 1 < lines.length &&
          lines[i].includes('|') &&
          cellLine(lines[i + 1]).every((c) => /^:?-{3,}:?$/.test(c))
        )
      ) {
        p.append(el('br'));
        inline(p, lines[i++]);
      }
      parent.append(p);
    }
  }
  function message(m: { role: string; content: string }, v: Record<string, any>) {
    const role = m.role === 'user' ? 'user' : 'assistant',
      row = el('div');
    row.dataset.chatRole = role;
    const get = (s: string, f: any) => v[role + s] ?? f;
    const number = (s: string, f: number, min: number, max: number) =>
      Math.max(min, Math.min(max, Number.isFinite(Number(get(s, f))) ? Number(get(s, f)) : f));
    const color = (s: string, f: string) => (/^#[0-9a-f]{3,8}$/i.test(get(s, f)) ? get(s, f) : f);
    const align = get('Align', role === 'user' ? 'right' : 'left');
    Object.assign(row.style, {
      boxSizing: 'border-box',
      width: align === 'full' ? '100%' : 'fit-content',
      maxWidth: align === 'full' ? '100%' : number('Width', 90, 30, 100) + '%',
      marginLeft: align === 'right' ? 'auto' : '0',
      marginRight: align === 'left' ? 'auto' : '0',
      marginBottom: Math.max(0, Math.min(40, Number(v.messageGap ?? 10))) + 'px',
      background: color('BubbleColor', role === 'user' ? '#e4efff' : '#ffffff'),
      color: color('TextColor', '#24364b'),
      fontFamily: get('FontFamily', 'Arial'),
      fontSize: number('FontSize', 22, 10, 72) + 'px',
      fontWeight: get('Bold', false) ? '700' : '400',
      lineHeight: '1.5',
      borderRadius: number('Radius', 12, 0, 48) + 'px',
      padding: number('Padding', 12, 0, 40) + 'px',
      border: number('BorderWidth', 0, 0, 8) + 'px solid ' + color('BorderColor', '#9eb5cf'),
      boxShadow: get('Shadow', false) ? '0 3px 9px #0002' : 'none',
      whiteSpace: 'normal',
      overflowWrap: 'anywhere',
      textAlign: 'left',
    });
    if (v.showRoleLabels !== false) {
      const label = el('div', role === 'user' ? '用户' : '助手');
      label.style.cssText = 'font-size:.75em;opacity:.7;margin-bottom:4px';
      row.append(label);
    }
    const content = el('div');
    content.dataset.chatContent = 'true';
    if (get('Markdown', role === 'assistant')) markdown(content, m.content);
    else {
      content.textContent = m.content;
      content.style.whiteSpace = 'pre-wrap';
    }
    row.append(content);
    return row;
  }
  return { message, markdown };
}
