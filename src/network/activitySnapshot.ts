// Self-contained: installed only inside host-owned student activity frames.
// Sends static, read-only DOM snapshots, never script, credentials or remote controls.
export function installActivitySnapshot() {
  const w = window as any;
  if (w.ocActivitySnapshot) return w.ocActivitySnapshot;
  const tracks=new WeakMap<HTMLMediaElement,number>();
  let nextTrack=0, projectionResources:string[]|undefined;
  function soundtrack() {
    const token=document.getElementById('viewport')?.dataset.projectionToken;
    if(!token||!/^[a-f0-9]{32}$/.test(token))return '';
    let result='';
    for(const m of document.querySelectorAll<HTMLMediaElement>('audio,video')){
      if(m.closest('[data-no-share]')||m.paused||m.ended||m.muted||!m.volume||!Number.isFinite(m.currentTime))continue;
      projectionResources??=JSON.parse(document.getElementById('resources')?.textContent||'[]');
      const index=projectionResources!.indexOf(m.currentSrc||m.src);
      if(index<0)continue;
      if(!tracks.has(m))tracks.set(m,++nextTrack);
      result+='<!--oc-track/'+[token,tracks.get(m),index,m.currentTime.toFixed(2),m.playbackRate.toFixed(2),m.volume.toFixed(2)].join('/')+'-->';
    }
    return result;
  }
  const image = async (el: any) => {
    try {
      const renderer = (w.scratchVM || w.vm)?.renderer;
      if (renderer?.canvas === el && renderer.requestSnapshot) {
        const snapshot = await new Promise<string>((resolve) => {
          let done = false;
          const finish = (value: string) => {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            clearTimeout(draw);
            resolve(value);
          };
          const timeout = setTimeout(() => finish(''), 1000);
          const draw = setTimeout(() => renderer.draw?.(), 50);
          renderer.requestSnapshot((url: string) => finish(url));
        });
        if (snapshot) return snapshot;
      }
      const c = document.createElement('canvas');
      const width = el.videoWidth || el.naturalWidth || el.width,
        height = el.videoHeight || el.naturalHeight || el.height;
      if (!width || !height) return '';
      const scale = Math.min(1, 960 / width, 720 / height);
      c.width = width * scale;
      c.height = height * scale;
      c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
      return el.tagName === 'VIDEO' ? c.toDataURL('image/jpeg', 0.65) : c.toDataURL('image/png');
    } catch {
      return '';
    }
  };
  async function capture(root: Element = w.OpenClassPopups?.current() || document.body) {
    let count = 0,dialogLayer=100000;
    const rules = new Map<string, string>();
    const properties =
      'display position top right bottom left width height min-width min-height max-width max-height box-sizing overflow overflow-x overflow-y margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left border border-radius outline outline-offset background-color background-image background-size background-position color font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration white-space word-break word-wrap vertical-align opacity transform transform-origin z-index flex flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content gap grid-template-columns grid-template-rows grid-column grid-row box-shadow text-shadow fill stroke stroke-width visibility object-fit object-position clip-path'.split(
        ' ',
      );
    const rootBox = root.getBoundingClientRect();
    const viewport = {
      width: Math.max(1, Math.min(4096, innerWidth)),
      height: Math.max(1, Math.min(4096, innerHeight)),
    };
    async function copy(el: Element): Promise<Node> {
      if (
        ++count > 4500 ||
        ['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'OBJECT', 'EMBED'].includes(el.tagName) ||
        el.hasAttribute('data-no-share')
      )
        return document.createTextNode('');
      // Yield between batches so touch/typing can run on slower tablets.
      if (count % 120 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const style = getComputedStyle(el),
        rect = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden')
        return document.createTextNode('');
      // Prune off-screen leaves, retaining layout dimensions via an empty clone.
      const node = (el.tagName==='BODY'?document.createElement('div'):el.cloneNode(false)) as HTMLElement;
      for (const a of Array.from(node.attributes)) node.removeAttribute(a.name);
      const classes: string[] = [];
      for (const name of properties) {
        const value = style.getPropertyValue(name);
        if (!value) continue;
        const css = name + ':' + value;
        if (!rules.has(css)) rules.set(css, 's' + rules.size);
        classes.push(rules.get(css)!);
      }
      node.setAttribute('class', classes.join(' '));
      node.style.animation = 'none';
      node.style.transition = 'none';
      node.style.caretColor = 'transparent';
      let backdrop:HTMLElement|undefined;
      if(el.tagName==='DIALOG'&&el.hasAttribute('open')){
        const layer=dialogLayer+=2;
        node.setAttribute('open','');
        Object.assign(node.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',right:'auto',bottom:'auto',margin:'0',width:rect.width+'px',height:rect.height+'px',boxSizing:'border-box',zIndex:String(layer)});
        if(el.matches(':modal')){backdrop=document.createElement('div');backdrop.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:'+(layer-1)+';background:'+getComputedStyle(el,'::backdrop').backgroundColor;}
      }

      if (el.namespaceURI === 'http://www.w3.org/2000/svg')
        for (const a of Array.from(el.attributes))
          if (!/^on|href|style|class/i.test(a.name)) node.setAttribute(a.name, a.value);
      if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
        const href =
          el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
        if (href?.startsWith('data:')) node.setAttribute('href', href);
      }
      if (['CANVAS', 'VIDEO', 'IMG'].includes(el.tagName)) {
        const img = document.createElement('img');
        img.style.cssText = node.style.cssText;
        img.className = node.getAttribute('class') || '';
        img.src = await image(el);
        img.alt = el.getAttribute('alt') || '';
        return img;
      }
      if(el.tagName==='AUDIO'){
        const m=el as HTMLAudioElement, label=document.createElement('span');
        label.className=node.className;label.textContent=(m.ended?'音频已结束':m.paused?'音频已暂停':'音频播放中')+' · '+Math.floor(m.currentTime)+' 秒';
        return label;
      }
      if (el.tagName === 'IFRAME') {
        const frame = el as HTMLIFrameElement,
          id = 'snapshot-' + Math.random();
        const result: any = await new Promise((resolve) => {
          const done = (value: any) => {
            clearTimeout(timer);
            removeEventListener('message', listener);
            resolve(value);
          };
          const listener = (e: MessageEvent) => {
            if (e.source === frame.contentWindow && e.data?.snapshotResult === id)
              done(e.data.result);
          };
          const timer = setTimeout(() => done(null), 2000);
          addEventListener('message', listener);
          frame.contentWindow?.postMessage({ snapshotRequest: id }, '*');
        });
        const replacement = document.createElement('div');
        replacement.style.cssText = node.style.cssText;
        replacement.className = node.getAttribute('class') || '';
        replacement.style.overflow = 'hidden';
        if (result && typeof result.html === 'string' && result.html.length <= 600000) {
          // Keep nested content inert. Teacher adds another sandbox + strict CSP.
          const f = document.createElement('iframe');
          f.setAttribute('sandbox', '');
          f.style.cssText = 'border:0;width:100%;height:100%;pointer-events:none';
          f.srcdoc = result.html;
          replacement.append(f);
        } else
          replacement.textContent =
            '此活动画面暂不可同步' + (result?.error ? '：' + result.error : '');
        return replacement;
      }
      if (el.tagName === 'INPUT') {
        const src = el as HTMLInputElement,
          dst = node as HTMLInputElement;
        if (src.type === 'file') {
          const label = document.createElement('span');
          label.className = node.className;
          label.style.cssText = node.style.cssText;
          label.textContent =
            '选择文件 ' +
            (Array.from(src.files || [])
              .map((file) => file.name)
              .join('、') || '未选择文件');
          label.setAttribute('aria-label', '已选择的文件');
          return label;
        }
        dst.type = src.type;
        dst.value = src.type === 'password' ? '••••' : src.value;
        dst.setAttribute('value', dst.value);
        if (src.checked) dst.setAttribute('checked', '');
      }
      if (el.tagName === 'TEXTAREA') {
        node.textContent = (el as HTMLTextAreaElement).value;
        return node;
      }
      if (rect.bottom >= 0 && rect.right >= 0 && rect.top < innerHeight && rect.left < innerWidth) {
        for (const child of Array.from(el.childNodes))
          node.append(
            child.nodeType === 1
              ? await copy(child as Element)
              : document.createTextNode(child.textContent || ''),
          );
      }
      if (el instanceof HTMLElement && (el.scrollTop || el.scrollLeft)) {
        const inner = document.createElement('div');
        inner.style.transform = `translate(${-el.scrollLeft}px,${-el.scrollTop}px)`;
        inner.append(...Array.from(node.childNodes));
        node.append(inner);
      }
      if(backdrop){const fragment=document.createDocumentFragment();fragment.append(backdrop,node);return fragment}
      return node;
    }
    const container = document.createElement('div');
    const copied = await copy(root);
    if (copied instanceof HTMLElement) {
      copied.style.position = 'relative';
      copied.style.inset = 'auto';
      copied.style.margin = '0';
      copied.style.boxSizing = 'border-box';
      copied.style.width = root.getBoundingClientRect().width + 'px';
    }
    container.append(copied);
    const box = root.getBoundingClientRect();
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;pointer-events:none}*{pointer-events:none!important}${[...rules].map(([css, name]) => '.' + name + '{' + css.replaceAll('<', '\\3c ') + '}').join('')}</style><div style="position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px">${container.innerHTML}</div>${soundtrack()}`;
    if (html.length > 600000)
      throw Error('当前活动画面过于复杂（' + html.length + '字节），请缩小展示区域或使用系统投屏');
    return { ...viewport, html };
  }
  w.ocActivitySnapshot = capture;
  addEventListener('message', async (e) => {
    if (
      e.source !== parent ||
      typeof e.data?.snapshotRequest !== 'string' ||
      e.data.snapshotRequest.length > 80
    )
      return;
    try {
      parent.postMessage({ snapshotResult: e.data.snapshotRequest, result: await capture() }, '*');
    } catch (error) {
      parent.postMessage(
        { snapshotResult: e.data.snapshotRequest, result: { error: String(error) } },
        '*',
      );
    }
  });
  return capture;
}
