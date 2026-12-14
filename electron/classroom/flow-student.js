function createFlowStudent(request, changed, identity = () => '') {
  const sessions = new Map();
  let scope = identity(),
    activeFrame = null;
  window.addEventListener('message', (e) => {
    const current = activeFrame;
    if (!current || e.source !== current.frame.contentWindow) return;
    if (e.data?.kind === 'oc-flow-ready') {
      const stored = sessions.get(current.flowId) || { global: {}, pages: new Map() };
      const page = stored.pages.get(current.pageId) || { page: {}, counts: {} };
      current.frame.contentWindow.postMessage(
        {
          kind: 'oc-flow-init',
          token: current.token,
          snapshot: { global: stored.global, page: page.page },
          counts: page.counts,
        },
        '*',
      );
    } else if (e.data?.kind === 'oc-flow-state' && e.data.token === current.token) {
      if (JSON.stringify(e.data).length > 262144) return;
      const stored = sessions.get(current.flowId) || { global: {}, pages: new Map() };
      stored.global = e.data.snapshot.global;
      stored.pages.set(current.pageId, { page: e.data.snapshot.page, counts: e.data.counts });
      sessions.set(current.flowId, stored);
      if (current.publishVariable) {
        const [scope, name] = current.publishVariable.split('.');
        const value = e.data.snapshot[scope]?.[name];
        if (['string','number','boolean'].includes(typeof value) && current.lastValue !== value) {
          const initial = current.lastValue === undefined;
          current.lastValue = value;
          const payload = { ...stamp, initial, value };
          current.pending = current.pending.then(() => request('transfer', { operation: 'flow.record', payload }))
            .catch(err => {
              if (current === activeFrame) {
                current.lastValue = undefined;
                status.textContent = '分流结果记录失败：' + err.message;
              }
            });
        }
      }
    }
  });
  let key = '',
    stamp = null,
    url = '',
    epoch = 0;
  const host = document.createElement('section'),
    heading = document.createElement('h2'),
    nav = document.createElement('select'),
    viewport = document.createElement('div'),
    status = document.createElement('p');
  host.id = 'student-flow';
  host.hidden = true;
  viewport.style.cssText = 'position:relative;overflow:hidden;width:100%;background:white';
  const toolbar = document.createElement('header');
  toolbar.append(heading, nav);
  status.setAttribute('role', 'status');
  host.append(toolbar, viewport, status);
  document.getElementById('activity').prepend(host);
  function clear() {
    activeFrame = null;
    epoch++;
    viewport.querySelectorAll('iframe').forEach((f) => f._flowObserver?.disconnect());
    viewport.replaceChildren();
    if (url) URL.revokeObjectURL(url);
    url = '';
  }
  async function update(flow) {
    if (scope !== identity()) {
      scope = identity();
      sessions.clear();
      key = null;
    }
    const next = flow?.active ? JSON.stringify([flow.runId, flow.pageId, flow.route, flow.choices, flow.pages]) : '';
    if (next === key) return;
    key = next;
    stamp = flow?.active ? { runId: flow.runId, pageId: flow.pageId } : null;
    clear();
    host.hidden = !flow?.active;
    document.body.classList.toggle('reading-flow', !host.hidden);
    if (!flow?.active) return;
    const ticket = epoch;
    heading.textContent = flow.title;
    status.textContent = '正在加载分支页面…';
    const choosing = !!flow.choices && !flow.pageId;
    const items = choosing ? flow.choices : flow.pages;
    nav.setAttribute('aria-label', choosing ? '为本组选择任务路线' : '切换阅读页');
    nav.replaceChildren();
    if (choosing) nav.add(new Option('为本组选择任务路线…', ''));
    for (const item of items) nav.add(new Option(item.title, item.id));
    nav.value = flow.pageId;
    nav.hidden = !items.length;
    nav.disabled = !choosing && items.length < 2;
    nav.onchange = async () => {
      const pageId = nav.value;
      if (!pageId) return;
      nav.disabled = true;
      try {
        await request('transfer', { operation: 'flow.select', payload: { ...stamp, pageId } });
        changed();
      } catch (e) {
        if (ticket === epoch) status.textContent = e.message;
        changed();
      } finally {
        if (ticket === epoch) {
          nav.value = flow.pageId;
          nav.disabled = false;
        }
      }
    };
    if (choosing) {
      status.textContent = items.length ? '任选一条路线，同组成员将一起进入。' : '等待教师为本组分配任务。';
      return;
    }
    try {
      const content = await request('transfer', { operation: 'flow.read', payload: stamp });
      let html = content.html;
      if (content.fileId) {
        const file = await request('transfer', {
            operation: 'file.status',
            payload: { id: content.fileId },
          }),
          parts = [];
        for (let offset = 0; offset < file.size;) {
          if (ticket !== epoch) return;
          const part = await request('transfer', {
            operation: 'file.read',
            payload: { id: content.fileId, offset, length: 1048576 },
          });
          const bytes = Uint8Array.from(atob(part.base64), (c) => c.charCodeAt(0));
          if (!bytes.length) throw Error('页面读取中断');
          parts.push(bytes);
          offset += bytes.length;
        }
        html = await new Blob(parts).text();
      }
      if (ticket !== epoch) return;
      const iframe = document.createElement('iframe');
      iframe.title = '学生分支页面';
      // Nonce-only host interpreter. No same-origin, network, popups or top-navigation permission.
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.style.cssText = 'border:0;position:absolute;left:0;top:0;transform-origin:0 0';
      iframe.style.width = content.width + 'px';
      iframe.style.height = content.height + 'px';
      url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      iframe.src = url;
      activeFrame = {
        frame: iframe,
        publishVariable: content.publishVariable,
        pending: Promise.resolve(),
        flowId: flow.id,
        pageId: flow.pageId,
        token: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
          b.toString(16).padStart(2, '0'),
        ).join(''),
      };
      viewport.append(iframe);
      const fit = () => {
        const heightBudget = Math.max(180, window.innerHeight - host.querySelector('header').offsetHeight - 38);
        const scale = Math.min(viewport.clientWidth / content.width, heightBudget / content.height);
        iframe.style.left = (viewport.clientWidth - content.width * scale) / 2 + 'px';
        viewport.style.height = content.height * scale + 'px';
        iframe.style.transform = 'scale(' + scale + ')';
      };
      fit();
      const observer = new ResizeObserver(fit);
      observer.observe(viewport);
      observer.observe(document.documentElement);
      iframe.addEventListener('load', fit, { once: true });
      iframe._flowObserver = observer;
      iframe.addEventListener(
        'load',
        () => {
          if (ticket === epoch)
            status.textContent = flow.tasks.length
              ? '请在下方完成当前分支任务'
              : '';
        },
        { once: true },
      );
    } catch (e) {
      if (ticket === epoch) {
        status.textContent = '加载失败：' + e.message;
        key = '';
      }
    }
  }
  return { update, clear, stamp: () => stamp };
}
