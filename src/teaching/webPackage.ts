import JSZip from 'jszip';
import { dataURL, LIMITS } from '../projectValidation';

type WebFile = { text?: string; src?: string; mime: string };
const mimeTypes: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  txt: 'text/plain',
};

/** Archive is converted to a single sandboxed HTML resource, never extracted to disk. */
export async function importWebPackage(file: File, entry?: string) {
  if (file.size > LIMITS.archive) throw Error('网页包超过1024 MB');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const items = Object.values(zip.files).filter((f) => !f.dir);
  if (items.length > LIMITS.entries) throw Error('网页包文件数量过多');
  const files: Record<string, WebFile> = Object.create(null);
  let total = 0;
  for (const item of items) {
    const original = (item as any).unsafeOriginalName ?? item.name;
    if (
      original !== item.name ||
      /^(\/|[a-z]:)/i.test(original) ||
      original.split(/[\\/]/).includes('..') ||
      original.includes('\\') ||
      original.includes('\0')
    )
      throw Error('网页包含非法路径：' + item.name);
    if (typeof item.unixPermissions === 'number' && (item.unixPermissions & 0o170000) === 0o120000)
      throw Error('网页包不允许符号链接');
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      const stream = (item as any).internalStream('uint8array');
      stream.on('data', (chunk: Uint8Array) => {
        size += chunk.length;
        total += chunk.length;
        if (total > LIMITS.total) {
          stream.pause();
          reject(Error('网页包解压总量超过1024 MB'));
          return;
        }
        chunks.push(chunk);
      });
      stream.on('error', reject);
      stream.on('end', () => {
        const out = new Uint8Array(size);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.length;
        }
        resolve(out);
      });
      stream.resume();
    });
    const ext = item.name.split('.').at(-1)!.toLowerCase(),
      mime = mimeTypes[ext] ?? 'application/octet-stream';
    files[item.name] = ['html', 'htm', 'css', 'js', 'mjs', 'json', 'txt', 'svg'].includes(ext)
      ? { text: new TextDecoder().decode(bytes), mime }
      : { src: dataURL(bytes, mime), mime };
  }
  const pages = Object.keys(files).filter((p) => files[p].mime === 'text/html');
  const candidates = pages.filter((p) => /(^|\/)index\.html?$/i.test(p));
  const selected =
    entry ??
    (pages.includes('index.html')
      ? 'index.html'
      : candidates.length === 1
        ? candidates[0]
        : pages.length === 1
          ? pages[0]
          : undefined);
  if (!selected || !pages.includes(selected))
    throw Error(
      '无法确定网页入口，请提供唯一 index.html，或选择入口文件。可用页面：' + pages.join('、'),
    );
  const payload = JSON.stringify({ files, entry: selected }).replace(/</g, '\\u003c');
  const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;font:14px sans-serif}body{display:flex;flex-direction:column}nav{padding:4px;background:#eef2f8;display:flex;gap:8px}iframe{flex:1;border:0;width:100%;min-height:0}#notice{color:#a32b32}</style><nav><button id="back">返回</button><button id="home">首页</button><span id="notice" role="status"></span></nav><iframe id="page" sandbox="allow-scripts allow-forms allow-downloads" title="离线网页"></iframe><script type="application/json" id="web-package">${payload}</script><script>(${webPackageRuntime.toString()})();</script>`;
  return {
    src: dataURL(new TextEncoder().encode(html), 'text/html'),
    entry: selected,
    pages,
    files: items.length,
  };
}

/** Trusted runtime, serialized without module dependencies. */
function webPackageRuntime() {
  const { files, entry } = JSON.parse(document.getElementById('web-package')!.textContent!);
  const frame = document.getElementById('page') as HTMLIFrameElement;
  const notice = document.getElementById('notice')!;
  const back = document.getElementById('back') as HTMLButtonElement;
  const stack: string[] = [];
  let current = entry;
  // The student browser may be on LAN HTTP. Issue a fresh token on every navigation.
  const navigationToken = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  let token = '';
  const path = (url: string, base: string) => {
    const u = new URL(url, 'https://offline.invalid/' + base);
    if (u.origin !== 'https://offline.invalid') return undefined;
    return decodeURIComponent(u.pathname.slice(1));
  };
  const cache = new Map<string, string>(),
    visiting = new Set<string>();
  const encode = (text: string, mime: string) => {
    const bytes = new TextEncoder().encode(text);
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192)
      s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return `data:${mime};base64,` + btoa(s);
  };
  const asset = (url: string, base: string): string => {
    if (/^(data:|blob:|#)/i.test(url)) return url;
    const p = path(url, base);
    if (!p) throw Error('离线网页不能加载外部资源：' + url);
    if (cache.has(p)) return cache.get(p)!;
    const f = files[p];
    if (!f) throw Error('网页缺少资源：' + p);
    if (visiting.has(p)) throw Error('网页资源存在循环引用：' + p);
    visiting.add(p);
    let src = f.src;
    try {
      if (!src) {
        let text = f.text;
        if (f.mime === 'text/css')
          text = text
            .replace(
              /url\(\s*(['"]?)(.*?)\1\s*\)/gi,
              (_: string, _q: string, u: string) => `url("${asset(u, p)}")`,
            )
            .replace(
              /@import\s+(['"])(.*?)\1/g,
              (_: string, _q: string, u: string) => `@import "${asset(u, p)}"`,
            );
        src = encode(text, f.mime);
      }
      cache.set(p, src);
      return src;
    } finally {
      visiting.delete(p);
    }
  };
  const show = (p: string, remember = true) => {
    if (!files[p] || files[p].mime !== 'text/html') {
      notice.textContent = '网页不存在：' + p;
      return;
    }
    try {
      const doc = new DOMParser().parseFromString(files[p].text, 'text/html');
      doc.querySelectorAll('base,meta[http-equiv="refresh"]').forEach((n) => n.remove());
      doc
        .querySelectorAll<HTMLElement>('[src],link[href],object[data],video[poster]')
        .forEach((n) => {
          for (const name of ['src', 'poster', 'data', ...(n.tagName === 'LINK' ? ['href'] : [])])
            if (n.hasAttribute(name)) n.setAttribute(name, asset(n.getAttribute(name)!, p));
        });
      doc.querySelectorAll('[srcset]').forEach((n) => n.removeAttribute('srcset'));
      const css = (s: string) =>
        s.replace(
          /url\(\s*(['"]?)(.*?)\1\s*\)/gi,
          (_: string, _q: string, u: string) => `url("${asset(u, p)}")`,
        );
      doc.querySelectorAll('style').forEach((n) => (n.textContent = css(n.textContent ?? '')));
      doc
        .querySelectorAll<HTMLElement>('[style]')
        .forEach((n) => n.setAttribute('style', css(n.getAttribute('style')!)));
      token = navigationToken();
      const script = doc.createElement('script');
      script.textContent = `(()=>{const token=${JSON.stringify(token)};addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(!a||a.hasAttribute('download')||a.getAttribute('href').startsWith('#'))return;e.preventDefault();parent.postMessage({channel:'web-package-nav',token,url:a.getAttribute('href')},'*');});const pending=new Map();let seq=0;window.OpenClass={request:(type,payload={})=>new Promise((resolve,reject)=>{const id=String(++seq);const timer=setTimeout(()=>{pending.delete(id);reject(Error('宿主请求超时'));},30000);pending.set(id,{resolve,reject,timer});parent.postMessage({channel:'web-package-host',token,id,type,payload},'*');})};addEventListener('message',e=>{if(e.source!==parent||e.data?.token!==token)return;const p=pending.get(e.data.id);if(p){pending.delete(e.data.id);clearTimeout(p.timer);e.data.error?p.reject(Error(e.data.error)):p.resolve(e.data.result);}});})();`;
      doc.head.prepend(script);
      const policy = doc.createElement('meta');
      policy.httpEquiv = 'Content-Security-Policy';
      policy.content =
        "default-src data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; frame-src data: blob:; form-action 'none'; base-uri 'none'";
      doc.head.prepend(policy);
      if (remember && current !== p) stack.push(current);
      current = p;
      frame.srcdoc = '<!doctype html>' + doc.documentElement.outerHTML;
      notice.textContent = '';
      back.disabled = !stack.length;
    } catch (e) {
      notice.textContent = String(e);
    }
  };
  window.addEventListener('message', (event) => {
    const m = event.data;
    if (!token || event.source !== frame.contentWindow || m?.token !== token) return;
    if (m.channel === 'web-package-nav') {
      const p = path(String(m.url), current);
      if (p) show(p);
      else notice.textContent = '外部链接未开放，请使用独立外部网页控件。';
    }
    if (m.channel === 'web-package-host') {
      const sdk = (window as any).OpenClass,
        replyToken = token;
      Promise.resolve()
        .then(() => {
          if (!sdk) throw Error('宿主通信仅在OpenClass课件内可用');
          return sdk.request(m.type, m.payload);
        })
        .then(
          (result) =>
            frame.contentWindow?.postMessage({ token: replyToken, id: m.id, result }, '*'),
          (error) =>
            frame.contentWindow?.postMessage(
              { token: replyToken, id: m.id, error: String(error) },
              '*',
            ),
        );
    }
  });
  back.onclick = () => {
    const p = stack.pop();
    if (p) show(p, false);
  };
  document.getElementById('home')!.onclick = () => show(entry);
  show(entry, false);
}
