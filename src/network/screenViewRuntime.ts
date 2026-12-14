// Serialized into preview and single-file exports. No remote scripts or teacher control channel.
export function createScreenViewRuntime(transport: any, connect: () => void, audioSource?:(token:string,index:number)=>string|undefined) {
  const mounted = new Map<HTMLElement, any>();
  const visible = (el: HTMLElement) => {
    if (!el.isConnected || !el.getBoundingClientRect().width) return false;
    for (let p: HTMLElement | null = el; p; p = p.parentElement) {
      const css = getComputedStyle(p);
      if (css.visibility === 'hidden' || Number(css.opacity) === 0) return false;
    }
    return true;
  };
  function mount() {
    for (const [root, item] of mounted)
      if (!root.isConnected) {
        item.dispose();
        mounted.delete(root);
      }
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (mounted.has(root)) return;
      const c = JSON.parse(root.dataset.component!);
      if (!c.definition.requiredCapabilities?.includes('network.screenView.v1')) return;
      const v = {
        ...Object.fromEntries(c.definition.parameters.map((p: any) => [p.key, p.default])),
        ...c.values,
      };
      const targetFps = Math.max(1, Math.min(30, Number(v.mode === 'screen' ? v.screenFrameRate ?? 15 : v.activityFrameRate ?? 1) || 1));
      const slot = root.querySelector<HTMLElement>('[data-local="viewer"]');
      if (!slot) return;
      for (const event of ['click', 'pointerdown', 'pointerup', 'keydown', 'wheel'])
        root.addEventListener(event, (e) => e.stopPropagation());
      const object = root.closest<HTMLElement>('.object');
      if (object) object.style.zIndex = '10000';
      slot.replaceChildren();
      slot.style.overflow = 'visible';
      root.style.overflow = 'visible';
      const panel = document.createElement('div');
      panel.style.cssText =
        'position:absolute;inset:0;background:#eef3fa;color:#203555;display:flex;flex-direction:column;border:1px solid #315fcb;border-radius:8px;overflow:hidden;font:14px sans-serif';
      const toolbar = document.createElement('header');
      toolbar.style.cssText =
        'display:flex;gap:5px;align-items:center;flex-wrap:wrap;padding:6px;flex-shrink:0;cursor:move;touch-action:pan-y;background:#e7effb';
      const title = document.createElement('strong');
      title.textContent = v.title;
      const menuLabel = '管理展示';
      const groups = document.createElement('div');
      groups.setAttribute('role', 'group');
      groups.setAttribute('aria-label', '选择展示小组');
      groups.style.cssText = 'display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;flex-basis:100%;max-height:76px;overflow:auto';
      const boxes = new Map<string, HTMLInputElement>();
      let members: any[] = [], rosterKey = '', dirty = false, changeVersion = 0, applying = false, applyError = '';
      function setMembers(rows: any[]) {
        members = rows.filter(m => m.online !== false && m.groupId);
        const names = new Map<string,string>(members.map(m => [m.groupId, m.groupName || m.name]));
        const key = JSON.stringify([...names]);
        if (key === rosterKey) return;
        rosterKey = key;
        for (const [id, box] of boxes) {
          if (names.has(id)) continue;
          box.parentElement?.remove();
          boxes.delete(id);
        }
        for (const [id, name] of names) {
          let box = boxes.get(id);
          if (!box) {
            const label = document.createElement('label');
            label.style.cssText = 'display:inline-flex;align-items:center;gap:3px;cursor:pointer';
            box = document.createElement('input');
            box.type = 'checkbox';
            box.onchange = () => { dirty = true; applyError = ''; };
            label.append(box, document.createTextNode(name));
            groups.append(label);
            boxes.set(id, box);
          } else box.parentElement!.lastChild!.textContent = name;
        }
      }
      const button = (label: string, fn: () => void) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.type = 'button';
        b.onclick = (e) => {
          e.stopPropagation();
          fn();
        };
        b.style.cssText = 'font:inherit;min-height:32px;cursor:pointer';
        return b;
      };
      const status = document.createElement('span');
      status.setAttribute('role', 'status');
      status.style.cssText = 'padding:4px;flex-shrink:0';
      let rosterAt = 0;
      let session = '',
        busy = false,
        disposed = false,
        expanded = false,
        initialized = false,
        offsetX = 0,
        offsetY = 0;
      const overlay = document.createElement('div');
      overlay.dataset.screenOverlay = 'true';
      overlay.style.cssText =
        'position:fixed;inset:0;z-index:2147483000;background:#0009;display:none;align-items:center;justify-content:center';
      document.body.append(overlay);
      const area = document.createElement('div');
      area.style.cssText =
        'position:relative;flex:1;min-height:0;overflow:hidden;background:#111;cursor:zoom-in';
      area.style.display = 'grid';
      area.style.gap = '4px';
      const cards = new Map<string, any>();
      function layout() {
        const count = cards.size;
        if (!count) return;
        const w = area.clientWidth,
          h = area.clientHeight;
        let columns = 1,
          best = -1;
        for (let cols = 1; cols <= count; cols++) {
          const rows = Math.ceil(count / cols),
            cw = (w - 4 * (cols - 1)) / cols,
            ch = (h - 4 * (rows - 1)) / rows;
          let score = 0;
          for (const card of cards.values()) {
            const ratio = card.ratio || 16 / 9;
            score += Math.min(cw, ch * ratio) * Math.min(ch, cw / ratio);
          }
          if (score > best) {
            best = score;
            columns = cols;
          }
        }
        const lastCount = count % columns || columns;
        area.style.gridTemplateColumns = `repeat(${columns * lastCount},minmax(0,1fr))`;
        let index = 0;
        for (const card of cards.values())
          card.box.style.gridColumn =
            'span ' + (index++ >= count - lastCount ? columns : lastCount);
        area.style.gridTemplateRows = `repeat(${Math.ceil(count / columns)},minmax(0,1fr))`;
        for (const card of cards.values())
          if (card.last) {
            const cw = card.body.clientWidth,
              ch = card.body.clientHeight,
              scale = Math.min(cw / card.last.width, ch / card.last.height);
            card.frame.style.width = card.last.width + 'px';
            card.frame.style.height = card.last.height + 'px';
            card.frame.style.transform = `translate(${(cw - card.last.width * scale) / 2}px,${(ch - card.last.height * scale) / 2}px) scale(${scale})`;
          }
      }
      function syncAudio(card:any,html:string) {
        clearTimeout(card.audioExpiry);
        const playing=new Set<string>();
        for(const match of html.matchAll(/oc-track\/([a-f0-9]{32})\/(\d+)\/(\d+)\/(\d+\.\d+)\/(\d+\.\d+)\/(\d+\.\d+)/g)){
          const [,token,track,index,time,rate,volume]=match,key=token+'/'+track+'/'+index;
          const src=audioSource?.(token,Number(index));
          if(!src||playing.size>=12)continue;
          playing.add(key);
          if(!card.listening)continue;
          let m=card.players.get(key) as HTMLAudioElement|undefined;
          if(!m){m=new Audio(src);card.players.set(key,m);}
          if(Math.abs(m.currentTime-Number(time))>0.8 || m.paused)m.currentTime=Number(time);
          m.playbackRate=Math.max(0.25,Math.min(4,Number(rate)));
          m.volume=Math.min(1,Number(volume));
          if(m.paused)void m.play().catch(()=>{});
        }
        if(playing.size&&card.listening)card.audioExpiry=setTimeout(()=>syncAudio(card,''),6000);
        card.listen.hidden=!playing.size && !card.listening;
        for(const [key,m] of card.players)if(!card.listening||!playing.has(key)){m.pause();m.removeAttribute('src');m.load();card.players.delete(key);}
      }
      function remove(id: string) {
        const card = cards.get(id);
        if (!card) return;
        syncAudio(card,'');
        card.disposed = true;
        card.pending?.remove();
        void card.peer?.close();
        card.video.srcObject = null;
        card.box.remove();
        cards.delete(id);
        layout();
      }
      async function show(row: any) {
        let card = cards.get(row.id);
        if (card && card.invitation !== row.invitation) {
          remove(row.id);
          card = undefined;
        }
        if (!card) {
          const box = document.createElement('section');
          box.dataset.screenStudent = row.studentId;
          box.style.cssText =
            'min-width:0;min-height:0;display:flex;flex-direction:column;background:#111;color:white;overflow:hidden';
          const name = document.createElement('span');
          name.style.cssText = 'position:absolute;left:4px;top:4px;z-index:1;max-width:calc(100% - 8px);font:12px sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 5px;border-radius:3px;background:#213652cc;color:white;pointer-events:none';
          const body = document.createElement('div');
          body.style.cssText = 'position:relative;flex:1;min-height:0;overflow:hidden';
          const frame = document.createElement('iframe');
          frame.setAttribute('sandbox', '');
          frame.title = row.name + '的只读活动画面';
          frame.style.cssText =
            'position:absolute;left:0;top:0;transform-origin:0 0;border:0;pointer-events:none;background:white';
          frame.hidden = true;
          const video = document.createElement('video');
          video.autoplay = true;
          video.muted = true;
          video.playsInline = true;
          video.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none';
          video.hidden = true;
          const listen=document.createElement('button');listen.type='button';listen.hidden=true;
          listen.textContent='收听本组';listen.style.cssText='position:absolute;bottom:4px;right:4px;z-index:2';
          body.append(frame, video, name, listen);
          box.append(body);
          area.append(box);
          card = { box, name, body, frame, video,listen,players:new Map(),listening:false, invitation: row.invitation, seq: 0, ratio: 16 / 9 };
          cards.set(row.id, card);
          listen.onclick=e=>{e.stopPropagation();card.listening=!card.listening;listen.textContent=card.listening?'静音本组':'收听本组';syncAudio(card,card.last?.html??'');};
          video.onloadedmetadata = () => {
            card.ratio = video.videoWidth / video.videoHeight || 16 / 9;
            layout();
          };
        }
        card.name.textContent = row.groupName && row.groupName !== row.name ? row.groupName + ' · ' + row.name : row.groupName || row.name;
        card.name.title = card.name.textContent;
        if (row.frame && !card.pending) {
          if (row.frame.gzip) {
            row.frame.html = await new Response(
              new Blob([Uint8Array.from(atob(row.frame.gzip), (c) => c.charCodeAt(0))])
                .stream()
                .pipeThrough(new DecompressionStream('gzip')),
            ).text();
          }

          const nextFrame = card.frame.cloneNode(false) as HTMLIFrameElement;
          nextFrame.hidden = false;
          // Keep the previous painted frame underneath until the replacement has
          // loaded and crossed a rendering boundary. `load` alone is not a paint.
          nextFrame.style.opacity = '0';
          nextFrame.style.visibility = 'visible';
          const snapshot = row.frame;
          syncAudio(card,snapshot.html);
          const scale = Math.min(card.body.clientWidth / snapshot.width, card.body.clientHeight / snapshot.height);
          nextFrame.style.width = snapshot.width + 'px';
          nextFrame.style.height = snapshot.height + 'px';
          nextFrame.style.transform = `translate(${(card.body.clientWidth - snapshot.width * scale) / 2}px,${(card.body.clientHeight - snapshot.height * scale) / 2}px) scale(${scale})`;
          card.pending?.remove();
          card.pending = nextFrame;
          nextFrame.onload = () => {
            nextFrame.onload = null;
            if (card.disposed || card.pending !== nextFrame) {
              nextFrame.remove();
              return;
            }
            requestAnimationFrame(() => requestAnimationFrame(() => {
              if (card.disposed || card.pending !== nextFrame) { nextFrame.remove(); return; }
              const previous = card.frame;
              card.frame = nextFrame;
              card.last = snapshot;
              card.ratio = snapshot.width / snapshot.height;
              card.seq = snapshot.seq;
              layout();
              nextFrame.style.opacity = '1';
              // Keep the old surface for one further paint underneath the new one.
              requestAnimationFrame(() => {
                previous.remove();
                if (card.pending === nextFrame) card.pending = null;
              });
            }));
          };
          nextFrame.srcdoc =
            `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-src about:; form-action 'none'; base-uri 'none'">` +
            row.frame.html;
          card.body.append(nextFrame);
        }
        if (row.callId && card.callId !== row.callId) {
          void card.peer?.close();
          card.callId = row.callId;
          card.peer = await transport.acceptPeer(row.callId, undefined, (stream: MediaStream) => {
            if (card.disposed) return;
            card.video.srcObject = stream;
            card.video.hidden = false;
            void card.video.play().catch(() => {});
          });
          if (card.disposed) void card.peer.close();
        }
        layout();
      }
      const observer = new ResizeObserver(layout);
      observer.observe(area);
      const move = (parent: HTMLElement) => {
        try {
          if (typeof (parent as any).moveBefore === 'function') {
            (parent as any).moveBefore(panel, null);
            return;
          }
        } catch {}
        parent.append(panel);
      };
      const setExpanded = (value: boolean) => {
        expanded = value;
        compact.style.display = !value && v.collapsedView !== "preview" ? "flex" : "none";
        panel.style.display = !value && v.collapsedView !== "preview" ? "none" : "flex";
        overlay.style.display = value ? 'flex' : 'none';
        if (value) {
          move(overlay);
          panel.style.position = 'relative';
          panel.style.inset = 'auto';
          panel.style.width = v.expandedWidth + 'vw';
          panel.style.height = v.expandedHeight + 'vh';
          panel.style.transform = 'none';
        } else {
          move(slot);
          panel.style.position = 'absolute';
          panel.style.inset = '0';
          panel.style.width = 'auto';
          panel.style.height = 'auto';
          panel.style.transform = `translate(${offsetX}px,${offsetY}px)`;
        }
        toolbar.style.position='';toolbar.style.inset='';
        inviteLauncher.style.display=value&&v.borderless?'block':'none';inviteLauncher.textContent=menuLabel;
        toolbar.style.paddingRight = value ? '52px' : '6px';
        toolbar.style.display = value && v.borderless ? 'none' : 'flex';
        status.style.display = value && v.borderless ? 'none' : '';
        close.hidden = !value;
        close.style.display = value ? '' : 'none';
        expand.textContent = value ? '收起' : '放大';
        layout();
      };
      const close = button('×', () => setExpanded(false));
      close.setAttribute('aria-label', '收起展示窗口');
      close.style.cssText +=
        ';position:absolute;right:4px;top:4px;min-width:40px;min-height:40px;font-size:24px;z-index:2';
      close.hidden = true;
      const expand = button('放大', () => setExpanded(!expanded));
      const compact = button('', () => setExpanded(true));
      compact.setAttribute('aria-label', '展开学生屏幕展示');
      compact.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent;cursor:pointer;display:flex;align-items:center;justify-content:center';
      const iconResource = c.panoramaResources?.[v.collapsedIcon];
      const iconSrc = iconResource === undefined ? '' : JSON.parse(document.getElementById('resources')?.textContent || '[]')[iconResource];
      if (iconSrc) {
        const img = document.createElement('img'); img.src = iconSrc; img.alt = '学生屏幕展示';
        img.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none'; compact.append(img);
      } else {
        compact.innerHTML = '<svg viewBox="0 0 96 96" aria-hidden="true" style="width:100%;height:100%;max-width:96px;max-height:96px"><rect x="10" y="14" width="76" height="54" rx="8" fill="#edf4ff" stroke="#315fcb" stroke-width="5"/><path d="M48 68v14M30 82h36" fill="none" stroke="#315fcb" stroke-width="5" stroke-linecap="round"/><path d="M39 29l22 12-22 12z" fill="#315fcb"/></svg>';
      }
      slot.append(compact);
      const clear = () => {
        for (const id of cards.keys()) remove(id);
      };
      const stop = async () => {
        if (!session) return;
        await transport.request('screenView.stopAll', { id: v.viewId });
        clear();
        status.textContent = '已停止展示';
      };
      let command = Promise.resolve();
      const enqueue = (action: () => Promise<void>) => {
        command = command.then(action).catch((e) => { status.textContent = String(e); });
      };
      const mark = (value: boolean | 'invert') => {
        for (const box of boxes.values()) {
          box.checked = value === 'invert' ? !box.checked : value;
          box.indeterminate = false;
        }
        dirty = true;
        applyError = '';
      };
      const apply = button('更新展示', () => {
        if (!session) { connect(); return; }
        if (applying) return;
        const groupIds = [...boxes].filter(([, box]) => box.checked).map(([id]) => id);
        applying = true;
        changeVersion++;
        dirty = false;
        apply.disabled = true;
        applyError = '';
        enqueue(async () => {
          try {
            await transport.request('screenView.updateGroups', {
              id: v.viewId, groupIds, mode: v.mode, title: v.title, frameRate: targetFps,
              lockStudentStop: v.lockStudentStop !== false,
            });
          } catch (e) {
            dirty = true;
            applyError = String(e);
            status.textContent = applyError;
          } finally {
            changeVersion++;
            applying = false;
            apply.disabled = false;
          }
        });
      });
      toolbar.append(
        title, groups,
        button('全选', () => mark(true)),
        button('全不选', () => mark(false)),
        button('反选', () => mark('invert')),
        apply,
        expand,
        button('连接', connect),
        close,
      );
      const inviteLauncher=button(menuLabel,()=>{
        const opening=toolbar.style.display==='none';
        toolbar.style.display=opening?'flex':'none';toolbar.style.position='absolute';toolbar.style.inset='52px 8px auto 8px';toolbar.style.zIndex='3';
        inviteLauncher.textContent=opening?'收起操作':menuLabel;
      });
      inviteLauncher.setAttribute('aria-label','无边框展示操作');
      inviteLauncher.style.cssText+=';display:none;position:absolute;right:8px;top:8px;z-index:4;background:#edf4ff;color:#234d82;border:1px solid #9bb0ce;border-radius:6px;padding:8px 12px;min-height:40px';
      panel.append(toolbar, status, area,inviteLauncher);
      slot.append(panel);
      area.onclick = () => {
        if (!expanded) setExpanded(true);
      };
      overlay.onclick = (e) => {
        e.stopPropagation();
        if (e.target === overlay) setExpanded(false);
      };
      let drag: any;
      toolbar.onpointerdown = (e) => {
        if (expanded || (e.target as Element).closest('button,input,label,[role=group]')) return;
        drag = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
        toolbar.setPointerCapture(e.pointerId);
        e.stopPropagation();
        e.preventDefault();
      };
      toolbar.onpointermove = (e) => {
        if (!drag) return;
        const scale = root.getBoundingClientRect().width / root.offsetWidth || 1;
        offsetX = drag.ox + (e.clientX - drag.x) / scale;
        offsetY = drag.oy + (e.clientY - drag.y) / scale;
        panel.style.transform = `translate(${offsetX}px,${offsetY}px)`;
      };
      toolbar.onpointerup = toolbar.onpointercancel = () => {
        drag = null;
      };
      let lastPollAt = 0;
      const item = {
        dispose() {
          disposed = true;
          observer.disconnect();
          enqueue(stop);
          overlay.remove();
          panel.remove();
          compact.remove();
        },
        async update(next: string) {
          if (disposed || busy || (next === session && performance.now() - lastPollAt < 1000 / targetFps)) return;
          lastPollAt = performance.now();
          if (!visible(root) && expanded) setExpanded(false);
          if (!initialized && visible(root)) {
            initialized = true;
            setExpanded(Boolean(v.initialExpanded));
          }
          if (!next) {
            if (session) void stop().catch(() => {});
            setMembers([]); dirty = false; applyError = '';
            session = '';
            status.textContent = '请连接课堂';
            return;
          }
          busy = true;
          try {
            if (session !== next) {
              clear();
              setMembers([]); dirty = false; applyError = ''; rosterAt = 0;
              session = next;
            }
            if (Date.now() - rosterAt > 2500) {
              const context = await transport.request('context');
              if (disposed) return;
              setMembers(context.participants || []);
              rosterAt = Date.now();
            }
            const version = changeVersion;
            const r = await transport.request('screenView.list', {
              compressed: typeof DecompressionStream !== 'undefined',
              id: v.viewId,
              after: Object.fromEntries([...cards].map(([id, card]) => [id, card.seq])),
            });
            if (disposed) return;
            if (version !== changeVersion || applying) return;
            if (!dirty) {
              const showing = new Set(r.views.filter((r: any) => r.state === 'accepted' || r.state === 'pending').map((r: any) => r.studentId));
              for (const [id, box] of boxes) {
                const group = members.filter(m => m.groupId === id);
                const count = group.filter(m => showing.has(m.id)).length;
                box.checked = count > 0;
                box.indeterminate = count > 0 && count < group.length;
              }
            }
            const active = r.views.filter((row: any) => row.state === 'accepted');
            for (const id of cards.keys())
              if (!active.some((row: any) => row.id === id)) remove(id);
            for (const row of active) await show(row);
            status.textContent = applyError || (dirty ? '选择待更新' : active.length
              ? '正在展示 ' + active.length + ' 位学生'
              : r.views.some((row: any) => row.state === 'pending')
                ? '等待学生接受或拒绝'
                : r.views.some((row: any) => row.state === 'refused')
                  ? '学生已拒绝；可重新邀请'
                  : boxes.size ? '勾选小组后点击更新展示' : '等待小组上线');
          } catch (e) {
            status.textContent = String(e);
          } finally {
            busy = false;
          }
        },
      };
      mounted.set(root, item);
    });
  }
  let currentSession = '';
  setInterval(() => {
    for (const item of mounted.values()) void item.update(currentSession);
  }, 10);
  return {
    update(session: string) {
      currentSession = session;
      mount();
      for (const item of mounted.values()) void item.update(session);
    },
  };
}
