const { randomUUID } = require('node:crypto');
// Opted-in external websites use their own normal browsing context and storage,
// without editor privileges, disabled web security or rewritten response headers.
function installEmbeddedBrowser(window, { WebContentsView, webFrameMain }) {
  const contents = window.webContents;
  // Share website login/storage for this app session, isolated from the editor.
  const partition = 'openclass-browser-' + randomUUID();
  const entries = new Map();
  const pending = new Set();
  let stopped = false,
    ticking = false;
  const http = (url) => {
    try {
      return ['http:', 'https:'].includes(new URL(url).protocol);
    } catch {
      return false;
    }
  };
  function inspect(index, name) {
    const el = Array.from(document.querySelectorAll('iframe')).find((el) =>
      name ? el.name === name : el.contentWindow === window.frames[index],
    );
    if (!el) return null;
    const host = el.closest('[data-teaching-widget]');
    let enabled = false, autoFit = false, hideScrollbars = false;
    try {
      const config = JSON.parse(host?.dataset.teachingWidget ?? '{}');
      autoFit = config.widget?.autoFitWeb === true; hideScrollbars = config.widget?.hideScrollbars === true;
      enabled = config.widget?.kind === 'web' && config.widget.allowNavigation === true;
    } catch {}
    const r = el.getBoundingClientRect(),
      style = getComputedStyle(el);
    const sx = r.width / (el.offsetWidth || 1),
      sy = r.height / (el.offsetHeight || 1);
    const x = r.x + el.clientLeft * sx,
      y = r.y + el.clientTop * sy;
    const width = el.clientWidth * sx,
      height = el.clientHeight * sy;
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    const occluded = Array.from(document.querySelectorAll('dialog[open]')).some(
      (d) => !d.contains(el),
    );
    return {
      name: el.name,
      embedded: !!host,
      enabled, autoFit, hideScrollbars,
      command: el.dataset.browserCommand ?? '',
      x,
      y,
      width,
      height,
      childWidth: el.clientWidth,
      childHeight: el.clientHeight,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      visible:
        width > 0 &&
        height > 0 &&
        !el.closest('[hidden],[inert]') &&
        style.visibility !== 'hidden' &&
        Number(style.opacity) > 0 &&
        !occluded &&
        hit === el,
    };
  }
  const measure = (parent, index, name) =>
    parent.executeJavaScript(`(${inspect.toString()})(${index},${JSON.stringify(name ?? null)})`);
  function remove(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entries.delete(key);
    if (!window.isDestroyed()) window.contentView.removeChildView(entry.view);
    if (!entry.view.webContents.isDestroyed())
      entry.view.webContents.close({ waitForBeforeUnload: false });
  }
  async function bounds(entry) {
    let parent = entry.parent;
    if (parent.detached) return null;
    let box = await measure(parent, -1, entry.name);
    if (!box || !box.enabled || box.name !== entry.name) return null;
    let visible = box.visible;
    while (parent.parent) {
      const outerParent = parent.parent;
      const index = outerParent.frames.findIndex(
        (f) => f.frameTreeNodeId === parent.frameTreeNodeId,
      );
      if (index < 0) return null;
      const outer = await measure(outerParent, index);
      if (!outer) return null;
      const sx = outer.width / (outer.childWidth || 1),
        sy = outer.height / (outer.childHeight || 1);
      visible = visible && outer.visible;
      box = {
        ...box,
        x: outer.x + box.x * sx,
        y: outer.y + box.y * sy,
        width: box.width * sx,
        height: box.height * sy,
      };
      parent = outerParent;
    }
    const z = contents.getZoomFactor();
    const r = {
      x: Math.round(box.x * z),
      y: Math.round(box.y * z),
      width: Math.round(box.width * z),
      height: Math.round(box.height * z),
    };
    const [w, h] = window.getContentSize();
    visible = visible && r.x >= 0 && r.y >= 0 && r.x + r.width <= w + 1 && r.y + r.height <= h + 1;
    return { rect: r, visible, command: box.command };
  }
  async function sync(key, entry) {
    try {
      const b = await bounds(entry);
      if (entries.get(key) !== entry) return;
      if (!b) {
        remove(key);
        return;
      }
      entry.view.setBounds(b.rect);
      entry.view.setVisible(b.visible);
      const web = entry.view.webContents;
      if (b.command && b.command !== entry.lastCommand) {
        entry.lastCommand = b.command;
        try {
          const command = JSON.parse(b.command);
          if (command.op === 'back' && web.navigationHistory.canGoBack())
            web.navigationHistory.goBack();
          else if (command.op === 'forward' && web.navigationHistory.canGoForward())
            web.navigationHistory.goForward();
          else if (command.op === 'reload') web.reload();
          else if (command.op === 'stop') web.stop();
          else if (
            command.op === 'navigate' &&
            typeof command.url === 'string' &&
            command.url.length <= 4096 &&
            http(command.url)
          )
            void web.loadURL(command.url).catch(() => {});
        } catch {}
      }
      const state = JSON.stringify({
        url: web.getURL(),
        back: web.navigationHistory.canGoBack(),
        forward: web.navigationHistory.canGoForward(),
        loading: web.isLoading(),
        error: entry.error ?? '',
      });
      if (state !== entry.lastState) {
        entry.lastState = state;
        await entry.parent.executeJavaScript(
          `(()=>{const el=Array.from(document.querySelectorAll('iframe')).find(e=>e.name===${JSON.stringify(entry.name)});if(el)el.dataset.browserState=${JSON.stringify(state)};})();`,
        );
      }
    } catch {
      remove(key);
    }
  }
  const timer = setInterval(async () => {
    if (ticking || stopped || !entries.size) return;
    ticking = true;
    try {
      await Promise.all([...entries].map(([key, entry]) => sync(key, entry)));
    } finally {
      ticking = false;
    }
  }, 120);
  timer.unref();
  const failed = async (_event, code, _description, url, main, processId, routingId) => {
    if (stopped || main || code !== -27 || !http(url)) return;
    const frame = webFrameMain.fromId(processId, routingId);
    if (!frame?.parent) return;
    const parent = frame.parent,
      index = parent.frames.findIndex((f) => f.frameTreeNodeId === frame.frameTreeNodeId);
    if (index < 0) return;
    try {
      const meta = await measure(parent, index);
      if (!meta?.enabled || !meta.name.startsWith('openclass-browse-')) return;
      // An untrusted embedded document cannot opt its own nested frames in.
      let ancestor = parent;
      while (ancestor.parent) {
        const upper = ancestor.parent;
        const i = upper.frames.findIndex((f) => f.frameTreeNodeId === ancestor.frameTreeNodeId);
        if (i < 0 || (await measure(upper, i))?.embedded) return;
        ancestor = upper;
      }
      const key = parent.frameTreeNodeId + ':' + meta.name;
      if (entries.has(key) || pending.has(key) || entries.size >= 8) return;
      pending.add(key);
      try {
        if (stopped || parent.detached) return;
        const view = new WebContentsView({
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            partition,
          },
        });
        const entry = { view, parent, name: meta.name, lastCommand: '', lastState: '', error: '' };
        entries.set(key, entry);
        view.setVisible(false);
        window.contentView.addChildView(view);
        const web = view.webContents;
        web.session.setPermissionRequestHandler((_c, permission, callback) =>
          callback(permission === 'fullscreen'),
        );
        web.session.setPermissionCheckHandler((_c, permission) => permission === 'fullscreen');
        web.on('did-start-loading', () => {
          entry.error = '';
        });
        web.on('did-fail-load', (_e, code, description, _url, main) => {
          if (main && code !== -3) entry.error = description;
        });
        web.setWindowOpenHandler(({ url }) => {
          if (http(url)) void web.loadURL(url).catch(() => {});
          return { action: 'deny' };
        });
        const guard = (event, url) => {
          if (!http(url)) event.preventDefault();
        };
        web.on('will-navigate', guard);
        web.on('will-redirect', guard);
        web.on('dom-ready', () => {
          if(meta.hideScrollbars)void import('../dist-io/teaching/scrollbars.js').then(({hiddenScrollbarCSS})=>web.insertCSS(hiddenScrollbarCSS)).catch(()=>{});
          if(meta.autoFit)void import('../dist-io/teaching/webFit.js').then(({fitEmbeddedDocument})=>
            web.executeJavaScript('('+fitEmbeddedDocument.toString()+')()')).catch(()=>{});
          // Keep form POST bodies in the current view, including target=_blank.
          void web
            .executeJavaScript(
              `(()=>{const scan=()=>document.querySelectorAll('a[target],form[target],base[target]').forEach(n=>n.target='_self');scan();new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});addEventListener('click',e=>{const a=e.target?.closest?.('a[href]');if(a)a.target='_self';},true);addEventListener('submit',e=>{if(e.target instanceof HTMLFormElement)e.target.target='_self';},true);})();`,
            )
            .catch(() => {});
        });
        web.on('before-input-event', (event, input) => {
          if (input.type === 'keyDown' && input.key === 'Escape') {
            event.preventDefault();
            contents.focus();
          }
        });
        // The old blocked frame is only a geometry placeholder now, with no bridge.
        await parent.executeJavaScript(
          `(()=>{const el=Array.from(document.querySelectorAll('iframe')).find(e=>e.name===${JSON.stringify(meta.name)});if(el){el.dataset.nativeBrowser='true';el.src='about:blank';el.removeAttribute('srcdoc');}})();`,
        );
        await sync(key, entry);
        void web.loadURL(url).catch(() => {});
      } finally {
        pending.delete(key);
      }
    } catch {
      /* Closing or navigating the presentation invalidates its frame. */
    }
  };
  contents.on('did-fail-load', failed);
  // Opted-in external pages always use a genuine browsing context. An iframe
  // can load successfully while its scripts fail on opaque-origin storage.
  contents.on('did-frame-navigate', (event, url, _code, _text, main, pid, rid) => {
    if (http(url)) void failed(event, -27, 'native browsing', url, main, pid, rid);
  });
  const clear = () => {
    for (const key of [...entries.keys()]) remove(key);
  };
  contents.on('did-start-navigation', (_event, _url, _inPlace, main) => {
    if (main) clear();
  });
  window.on('closed', () => {
    stopped = true;
    clearInterval(timer);
    clear();
  });
  return { clear };
}
module.exports = { installEmbeddedBrowser };
