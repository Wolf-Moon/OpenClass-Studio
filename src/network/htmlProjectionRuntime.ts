export function createHtmlProjectionRuntime(control: any, transport: any, connect: () => void, makeDocument: (html:string)=>string, scrollbarStyle = '') {
  const mounted = new Map<HTMLElement, () => void>();
  let session = '';
  function mount() {
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (mounted.has(root)) return;
      const c = JSON.parse(root.dataset.component!);
      if (!c.definition.requiredCapabilities?.includes('network.htmlProjection.v1')) return;
      const v = c.values,
        scene = root.closest<HTMLElement>('.scene')!,
        slot = root.querySelector<HTMLElement>('[data-local="messages"]')!,
        status = root.querySelector<HTMLElement>('[data-local="connection"]')!;
      slot.replaceChildren();
      const start = document.createElement('button'),
        stop = document.createElement('button');
      start.textContent = '开始投射';
      stop.textContent = '结束投射';
      stop.disabled = true;
      for (const [button,id] of [[start,'projectionStart'],[stop,'projectionStop']] as const) {
        button.type='button';button.style.cssText='font:inherit;color:inherit;background:transparent;border:0;width:100%;height:100%;cursor:pointer;padding:0';
        const part=root.querySelector<HTMLElement>('[data-local="'+id+'"]');
        if(part){part.replaceChildren(button);for(const type of ['click','pointerdown','keydown'])part.addEventListener(type,e=>e.stopPropagation());}
      }
      slot.style.overflow='hidden';
      const web=document.createElement('div');web.style.cssText='height:100%;width:100%;min-height:0';
      slot.replaceChildren(web);
      let frame:HTMLIFrameElement|undefined, webGeneration=0;
      const updateWeb=()=>{
        if(scene.hidden){webGeneration++;frame?.remove();frame=undefined;return;}
        if(frame||c.projectionResource===undefined)return;
        frame=document.createElement('iframe');frame.title='教师投射网页';frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('scrolling','yes');frame.style.cssText='display:block;width:100%;height:100%;border:0;background:white';
        web.replaceChildren(frame);const current=frame,g=++webGeneration;
        const src=JSON.parse(document.getElementById('resources')!.textContent!)[c.projectionResource];
        void fetch(src).then(r=>r.text()).then(html=>{if(g===webGeneration&&frame===current)current.srcdoc=makeDocument(html)+(v.widget?.hideScrollbars?scrollbarStyle:'');}).catch(()=>{if(g===webGeneration)web.textContent='网页加载失败，请返回本页重试';});
      };
      root.querySelector<HTMLElement>('[data-local="connect"]')!.onclick = (e) => {
        e.stopPropagation();
        connect();
      };
      let ownSession=session, failure='', progress='';
      let busy = false,
        active = false,
        generation = 0;
      const update = () => {
        updateWeb();
        if(ownSession!==session){ownSession=session;generation++;active=false;stop.disabled=true;failure='';}
        if (scene.hidden) {
          generation++;
          if (active) {
            active = false;
            void control('projection.stop', { id: v.activityId }).catch(() => {});
          }
          stop.disabled = true;
        }
        start.disabled = busy || active || !session;
        status.textContent = failure || (busy && progress) || (active
          ? '正在投射 · 翻页自动结束'
          : session
            ? '点击开始投射，学生各自操作网页'
            : '请先连接联网课堂');
      };
      mounted.set(root, update);
      start.onclick = async (e) => {
        e.stopPropagation();
        if (busy) return;
        if (!session) {
          connect();
          return;
        }
        busy = true;
        progress='正在准备投射网页…';
        failure='';
        const g = ++generation;
        update();
        let file: any;
        try {
          if (c.projectionResource === undefined) throw Error('请先在编辑器绑定本地HTML');
          const src = JSON.parse(document.getElementById('resources')!.textContent!)[
            c.projectionResource
          ];
          let blob = await (await fetch(src)).blob();
          if(v.widget?.hideScrollbars)blob=new Blob([await blob.text(),scrollbarStyle],{type:'text/html'});
          file = await transport.upload(blob, {
            name: '投射网页.html',
            channel: 'projection.' + v.activityId,
            recipients: ['teacher'],
            onProgress: ({loaded,total}:{loaded:number,total:number})=>{
              if(g!==generation || !total)return;
              progress='正在发送到课堂服务器 · '+Math.floor(100*loaded/total)+'%';
              status.textContent=progress;
            },
          });
          if (g !== generation || scene.hidden) throw Error('页面已切换，取消投射');
          await control('projection.start', {
            id: v.activityId,
            title: v.title,
            ownerSlide: scene.dataset.slide,
            borderless: !!v.widget?.popup?.borderless,
            fileId: file.id,
          });
          active = true;
          stop.disabled = false;
        } catch (err) {
          failure = '投射失败：' + String(err);status.textContent=failure;
        } finally {
          busy = false;
          start.disabled = active || !session;
          if (file) void transport.request('file.remove', { id: file.id }).catch(() => {});
          if (active) update();
        }
      };
      stop.onclick = async (e) => {
        e.stopPropagation();
        generation++;
        try {
          await control('projection.stop', { id: v.activityId });
          active = false;
          stop.disabled = true;
          update();
        } catch (err) {
          status.textContent = String(err);
        }
      };
      for (const type of ['click', 'pointerdown', 'keydown'])
        slot.addEventListener(type, (e) => e.stopPropagation());
      update();
    });
  }
  return {
    update(next: string) {
      if (session !== next) {
        session = next;
      }
      mount();
      for (const update of mounted.values()) update();
    },
  };
}
