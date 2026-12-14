// Serialized into exported lessons. Teacher-only orchestration; no student credentials in page HTML.
export function createFlowRuntime(
  request: any,
  client: any,
  connect: () => void,
  makeWorkspace: any,
  pageRuntime: string,
) {
  const mounted = new Set<HTMLElement>(),
    originals = new Map<string, HTMLElement>();
  document
    .querySelectorAll<HTMLElement>('.scene')
    .forEach((s) => originals.set(s.dataset.slide!, s.cloneNode(true) as HTMLElement));
  const resources = JSON.parse(document.getElementById('resources')?.textContent || '[]');
  let session = '',
    workspace: any;
  const pageFiles = new Map<string, any>();
  const values = (c: any) => ({
    ...Object.fromEntries(c.definition.parameters.map((p: any) => [p.key, p.default])),
    ...c.values,
  });
  const adapters = new Set([
    'org.openclass.network.vote',
    'org.openclass.network.multi-vote',
    'org.openclass.network.photo-wall',
    'org.openclass.network.sticky-wall',
    'org.openclass.network.scratch',
    'org.openclass.network.live-wall',
  ]);
  async function prepare(c: any) {
    const v = values(c),
      id = c.definition.componentId;
    if (id === 'org.openclass.network.vote' || id === 'org.openclass.network.multi-vote') {
      const fields = id.endsWith('multi-vote')
        ? v.fields
        : [
            {
              id: 'answer',
              label: '请选择',
              type: 'choice',
              options: ['A', 'B', 'C', 'D'].map((k) => ({ id: k, label: v['option' + k] })),
            },
          ];
      await client.request('activity.publish', {
        id: v.activityId,
        title: v.activityTitle || v.question,
        mode: v.mode,
        allowReplace: v.allowReplace,
        fields,
      });
      await client.request('activity.control', { id: v.activityId, action: 'open' });
      return { type: 'activity', id: v.activityId };
    }
    const type = id.endsWith('photo-wall')
      ? 'photoWall'
      : id.endsWith('sticky-wall')
        ? 'stickyWall'
        : id.endsWith('live-wall')
          ? 'liveWall'
          : 'scratch';
    const taskId = type === 'scratch' ? v.taskId : v.wallId;
    const payload = { ...v, id: taskId };
    if (type === 'stickyWall')
      payload.backgroundImage = c.stickyResource === undefined ? '' : resources[c.stickyResource];
    const task = await client.request(type + '.configure', payload);
    if (type === 'scratch' && !task.starter) {
      if (c.scratchResource === undefined) throw Error('Scratch任务未绑定起始工程');
      workspace ??= makeWorkspace(client, true);
      const bytes = await workspace.convert(
        await (await fetch(resources[c.scratchResource])).blob(),
        v.engine,
      );
      const file = await client.upload(new Blob([bytes]), {
        name: '起始工程.sb3',
        channel: 'scratch.' + taskId,
      });
      await client.request('scratch.bind', { id: taskId, fileId: file.id });
    }
    return { type, id: taskId };
  }
  function content(source: HTMLElement) {
    const nodes: any[] = [];
    const sourceObjects = [...source.querySelectorAll<HTMLElement>('[data-object]')].filter(
      (n) => !n.closest('[data-component]'),
    );
    sourceObjects.forEach((n, i) =>
      nodes.push({
        domId: 'flow-object-' + i,
        name: n.dataset.name,
        variable: n.dataset.variableText,
        events: [
          ...(n.dataset.eventActions ? [JSON.parse(n.dataset.eventActions)] : []),
          ...JSON.parse(n.dataset.eventBindings || '[]'),
        ],
      }),
    );
    const config = {
      globals: JSON.parse(document.getElementById('global-variables')?.textContent || '[]'),
      locals: JSON.parse(source.dataset.variables || '[]'),
      nodes,
    };
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    // Resolve resources before stripping teacher metadata.
    const copy2 = source.cloneNode(true) as HTMLElement;
    const objects = [...copy2.querySelectorAll<HTMLElement>('[data-object]')].filter(
      (n) => !n.closest('[data-component]'),
    );
    const textParts = objects.flatMap((n) => [...n.querySelectorAll('[data-paragraph-text]')]);
    objects.forEach((n, i) => (n.id = 'flow-object-' + i));
    copy2.querySelectorAll<HTMLElement>('[data-resource]').forEach((n) => {
      const src = resources[Number(n.dataset.resource)];
      if (src) n.setAttribute('src', src);
    });
    copy2.removeAttribute('hidden');
    copy2.removeAttribute('inert');
    copy2.style.transform = 'none';
    copy2
      .querySelectorAll('[data-component],script,iframe,object,embed')
      .forEach((n) => n.remove());
    for (const n of [copy2, ...copy2.querySelectorAll<HTMLElement>('*')])
      for (const a of [...n.attributes])
        if (
          a.name.startsWith('on') ||
          (a.name.startsWith('data-') && a.name !== 'data-no-share') ||
          ['href', 'srcdoc', 'autoplay'].includes(a.name)
        )
          n.removeAttribute(a.name);
    copy2.querySelectorAll('video,audio').forEach((m) => {
      m.setAttribute('controls', '');
      m.setAttribute('preload', 'metadata');
    });
    textParts.forEach((n) => n.setAttribute('data-flow-text', ''));
    return (
      '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-' +
      nonce +
      "'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; base-uri 'none'; form-action 'none'\"><style>" +
      [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n') +
      'body{margin:0;background:white}.scene{display:block!important}</style>' +
      copy2.outerHTML +
      '<script type="application/json" id="flow-data" nonce="' +
      nonce +
      '">' +
      JSON.stringify(config).replace(/</g, '\\u003c') +
      '<' +
      '/script><script nonce="' +
      nonce +
      '">' +
      pageRuntime +
      '<' +
      '/script>'
    );
  }
  function mount() {
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (mounted.has(root)) return;
      const c = JSON.parse(root.dataset.component!);
      if (c.definition.componentId !== 'org.openclass.network.flow') return;
      mounted.add(root);
      const v = values(c),
        slot = root.querySelector<HTMLElement>('[data-local="flow"]');
      if (!slot) return;
      slot.replaceChildren();
      root.querySelector('[data-local="flow-label"]')?.remove();
      const controls = document.createElement('div');
      controls.style.cssText =
        'padding:12px;display:flex;gap:8px;flex-wrap:wrap;font:18px sans-serif';
      const status = document.createElement('div');
      status.setAttribute('role', 'status');
      status.textContent = '准备好后点击开始活动';
      const button = (name: string, fn: () => Promise<void>) => {
        const b = document.createElement('button');
        b.textContent = name;
        b.onclick = async () => {
          b.disabled = true;
          try {
            await fn();
          } catch (e) {
            status.textContent = String(e);
          } finally {
            b.disabled = false;
          }
        };
        controls.append(b);
        return b;
      };
      for (const event of ['click', 'pointerdown', 'keydown'])
        slot.addEventListener(event, (e) => e.stopPropagation());
      async function start() {
        if (!session) {
          connect();
          throw Error('请先连接并开启课堂');
        }
        const owner = root.closest<HTMLElement>('.scene')!;
        const active = await request('flow.status', {});
        if ((v.sourceActivity || v.sourceFlow || v.pages?.some((p:any) => p.route || p.groups || p.publishVariable)) &&
            !active.supportsRouteRules) throw Error('此课件使用任务分流，请更新并重启课堂服务器后再开始');
        if (active.id === v.flowId && active.ownerSlide === owner.dataset.slide) {
          status.textContent = '活动已开始；重复点击不会重置进度';
          return;
        }
        if (!Array.isArray(v.pages) || !v.pages.length) throw Error('请在组件设置中选择分支页面');
        const selected: { p: any; scene: HTMLElement }[] = v.pages.map((p: any) => {
          const scene = originals.get(p.slideId);
          if (!scene) throw Error('所选页面不存在');
          return { p, scene };
        });
        for (const { scene } of selected)
          for (const n of scene.querySelectorAll<HTMLElement>('[data-component]')) {
            const d = JSON.parse(n.dataset.component!).definition;
            if (!adapters.has(d.componentId)) throw Error('该组件尚未适配统一活动：' + d.name);
          }
        const seen = new Map<string,string|undefined>();
        for (const { scene } of selected)
          for (const n of scene.querySelectorAll<HTMLElement>('[data-component]')) {
            const c = JSON.parse(n.dataset.component!),
              v = values(c),
              kind = c.definition.componentId;
            const key =
              (kind.endsWith('vote') ? 'activity' : kind) +
              ':' +
              (v.activityId || v.wallId || v.taskId);
            if (seen.has(key) && (!c.sharedActivity || seen.get(key)!==c.sharedActivity)) throw Error('分支中的任务编号重复，请显式绑定共享活动或修改编号：' + key);
            seen.set(key,c.sharedActivity);
          }
        status.textContent = '正在准备分支页面与任务…';
        const pages = [];
        for (const { p, scene } of selected) {
          const tasks = [];
          for (const n of scene.querySelectorAll<HTMLElement>('[data-component]'))
            tasks.push(await prepare(JSON.parse(n.dataset.component!)));
          const cacheKey = session + ':' + p.slideId;
          let file = pageFiles.get(cacheKey);
          if (!file) {
            file = await client.upload(new Blob([content(scene)], { type: 'text/html' }), {
              name: (p.title || scene.getAttribute('aria-label')) + '.html',
              channel: 'flow.' + v.flowId,
            });
            pageFiles.set(cacheKey, file);
          }
          pages.push({
            id: p.slideId,
            route: p.route?.trim() || '',
            match: p.match?.trim() || '',
            publishVariable: p.publishVariable?.trim() || '',
            groupVariable: p.groupVariable === true,
            groups: p.groups?.trim() || '',
            title: p.title || scene.getAttribute('aria-label') || '页面',
            fileId: file.id,
            width: Number(scene.dataset.width),
            height: Number(scene.dataset.height),
            tasks,
          });
        }
        if (owner.hidden) throw Error('教师已切换页面，本次活动未开始');
        await request('flow.start', {
          id: v.flowId,
          title: v.title,
          allowChoice: v.allowChoice,
          sourceActivity: v.sourceActivity, sourceField: v.sourceField,
          sourceFlow: v.sourceFlow, sourceVariable: v.sourceVariable,
          ownerSlide: owner.dataset.slide,
          pages,
        });
        status.textContent = pages.some(p => p.route) ? '活动已开始：按小组分发任务路线' : '活动已开始：学生可独立选择；教师翻页将结束本环节';
      }
      button('开始活动', start);
      button('结束活动', async () => {
        await request('flow.stop', {});
        status.textContent = '活动已结束';
      });
      slot.append(controls, status);
    });
  }
  return {
    update(next: string) {
      if (session !== next) pageFiles.clear();
      session = next;
      mount();
    },
  };
}
