/** Runs in the teacher player. Only the selected student document is uploaded. */
export function createSlideProjection(
  control: any,
  transport: any,
  sync: () => Promise<void>,
  session: () => string,
  unique: () => string,
) {
  type Page = {
    slideId: string;
    title: string;
    pageNumber: number;
    html: string;
    resources: number[];
    popups: string[];
  };
  let pages: Page[] | undefined;
  const owners = new WeakMap<
    HTMLElement,
    { id: string; version: number; tail: Promise<unknown> }
  >();
  const audioSources = new Map<
    string,
    { session: string; scene: HTMLElement; owner: string; resources: string[] }
  >();
  function owner(root: HTMLElement) {
    root = root.closest<HTMLElement>('[data-component]') ?? root;
    let value = owners.get(root);
    if (!value) {
      // The same teacher can reconnect and stop an earlier projection after reloading.
      const key = JSON.stringify([document.body.dataset.project, root.closest<HTMLElement>('.scene')?.dataset.slide,root.dataset.object]);
      let left=2166136261,right=5381;
      for(let n=0;n<key.length;n++){
        left=Math.imul(left^key.charCodeAt(n),16777619);
        right=Math.imul(right,33)^key.charCodeAt(n);
      }
      const id='slides.'+(left>>>0).toString(16)+'.'+(right>>>0).toString(16);
      value = { id, version: 0, tail: Promise.resolve() };
      owners.set(root, value);
    }
    return value;
  }
  function permitted(root: HTMLElement) {
    if (
      !(root.dataset.component || root.dataset.teachingWidget)?.includes(
        'network.slideProjection.v1',
      )
    )
      return false;
    const config = root.dataset.component
      ? JSON.parse(root.dataset.component).definition
      : JSON.parse(root.dataset.teachingWidget!).widget;
    return (config.requiredCapabilities ?? config.networkCapabilities ?? []).includes(
      'network.slideProjection.v1',
    );
  }
  function prune(id?: string) {
    for (const [key, v] of audioSources)
      if (v.owner === id || v.session !== session() || v.scene.hidden) audioSources.delete(key);
  }
  async function run(root: HTMLElement, operation: string, payload: any) {
    const scene = root.closest<HTMLElement>('.scene');
    if (!scene || scene.parentElement?.id !== 'viewport' || scene.hidden || !session())
      throw Error('请先在教师当前页连接课堂');
    pages ??= JSON.parse(
      document.getElementById('slide-projection-pages')?.textContent || '[]',
    ) as Page[];
    const currentSlideId = scene.dataset.slide!;
    if (operation === 'slides.list')
      return {
        currentSlideId,
        pages: pages.map(({ slideId, title, pageNumber }) => ({ slideId, title, pageNumber })),
      };
    const own = owner(root),
      id = own.id,
      started = session();
    const ids = payload.slideIds === undefined ? [currentSlideId] : payload.slideIds;
    const selected: Page[] = [];
    if (operation === 'slides.start') {
      if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > pages.length ||
        new Set(ids).size !== ids.length
      )
        throw Error('请选择一个或多个不同的课件页');
      for (const id of ids) {
        const page = pages.find((p) => p.slideId === id);
        if (!page) throw Error('课件页不存在：' + id);
        selected.push(page);
      }
    }
    const version = ++own.version;
    const check = () => {
      if (scene.hidden || session() !== started || own.version !== version)
        throw Error('投射已取消');
    };
    const work = async () => {
      check();
      if (operation === 'slides.stop') {
        const result = await control('projection.stop', { id });
        prune(id);
        return result;
      }
      await sync();
      check();
      const resources = JSON.parse(document.getElementById('resources')!.textContent!) as string[];
      const used: string[] = [],
        deps: Page[] = [],
        seen = new Set(ids);
      for (const page of selected) include(page);
      function include(page: Page) {
        for (const index of page.resources) used[index] = resources[index];
        for (const child of page.popups) {
          if (seen.has(child)) continue;
          seen.add(child);
          const target = pages!.find((p) => p.slideId === child);
          if (target) {
            deps.push(target);
            include(target);
          }
        }
      }
      const safe = (s: string) => s.replace(/</g, '\\u003c');
      const close = '<' + '/script>';
      const data = (name: string, json: string) =>
        '<script type="application/json" id="' + name + '">' + safe(json) + close;
      const nav = document.createElement('nav');
      nav.className = 'navigation';
      for (const key of ['previous', 'counter', 'next', 'fullscreen', 'disable-motion', 'status']) {
        const el = document.getElementById(key)!;
        const clone = (key === 'disable-motion' ? el.parentElement! : el).cloneNode(
          true,
        ) as HTMLElement;
        if (key === 'status') clone.textContent = '';
        nav.append(clone);
      }
      const token = unique();
      let content =
        document.querySelector('style[data-player-style]')!.outerHTML +
        (selected.length === 1
          ? '<style>#counter,#previous:disabled,#next:disabled{display:none!important}</style>'
          : '') +
        '<main id="viewport" data-projection-token="' +
        token +
        '">' +
        selected
          .map((p, i) => (i ? p.html.replace('<section ', '<section hidden ') : p.html))
          .join('') +
        '</main>' +
        deps
          .map((p) => {
            const t = document.createElement('template');
            t.dataset.popupSlide = p.slideId;
            t.innerHTML = p.html;
            return t.outerHTML;
          })
          .join('') +
        nav.outerHTML +
        data('global-variables', document.getElementById('global-variables')!.textContent!) +
        data('resources', JSON.stringify(used));
      const loader = (window as any).openclassLoadResource;
      if (loader) {
        const pattern = /\.\/assets\/media-\d+\.[a-z0-9]+/gi;
        const replacements = new Map<string, string>();
        for (const url of new Set(content.match(pattern) || [])) {
          check();
          const src = await loader(new URL(url, document.baseURI).href);
          if (!src.startsWith('data:')) throw Error('请完整解压课件素材');
          replacements.set(url, src);
        }
        content = content.replace(pattern, (url) => replacements.get(url)!);
      }
      const scripts = Array.from(
        document.querySelectorAll('script[data-slide-player]'),
        (s) => s.outerHTML,
      ).join('');
      let fileId: string | undefined;
      try {
        check();
        const file = await transport.upload(new Blob([content, scripts], { type: 'text/html' }), {
          name: '课件页.html',
          channel: id,
          recipients: ['teacher'],
          onProgress: (p: { id: string }) => {
            fileId = p.id;
            check();
          },
        });
        fileId = file.id;
        check();
        await control('projection.start', {
          id,
          fileId: file.id,
          title: scene.getAttribute('aria-label') || '课件页',
          ownerSlide: currentSlideId,
          borderless: true,
        });
        prune(id);
        audioSources.set(token, { scene, session: started, owner: id, resources: used });
        return { ok: true, slideIds: ids };
      } finally {
        if (fileId && started === session())
          void transport.request('file.remove', { id: fileId }).catch(() => {});
      }
    };
    const result = own.tail.catch(() => {}).then(work);
    own.tail = result;
    return result;
  }
  return {
    run,
    permitted,
    id: (root: HTMLElement) => owner(root).id,
    audio: (token: string, index: number) => {
      prune();
      const src = audioSources.get(token)?.resources[index];
      return typeof src === 'string' && /^(?:data:(?:audio|video)\/|\.\/assets\/media-)/i.test(src)
        ? src
        : undefined;
    },
  };
}
