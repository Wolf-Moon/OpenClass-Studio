import type { createWallViewer } from './wallViewer.js';
/** Serialized into exported HTML. Only visible walls own live peer connections. */
export function createLiveWallRuntime(
  makeViewer: typeof createWallViewer,
  transport: any,
  openConnection: () => void,
) {
  const mounted = new Map<HTMLElement, any>();
  const visible = (root: HTMLElement) =>
    root.isConnected &&
    root.getBoundingClientRect().width > 0 &&
    getComputedStyle(root).visibility !== 'hidden';
  function mount() {
    for (const [root, item] of mounted)
      if (!root.isConnected) {
        item.dispose();
        mounted.delete(root);
      }
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (mounted.has(root)) return;
      const config = JSON.parse(root.dataset.component!);
      if (!config.definition.requiredCapabilities?.includes('network.liveWall.v1')) return;
      const values = {
        ...Object.fromEntries(config.definition.parameters.map((p: any) => [p.key, p.default])),
        ...config.values,
      };
      const part = (id: string) => root.querySelector<HTMLElement>(`[data-local="${id}"]`);
      const gallery = part('gallery'),
        photo = part('photo'),
        caption = part('caption'),
        connection = part('connection'),
        connect = part('connect');
      if (!gallery || !photo || !caption || !connection || !connect) return;
      const template = photo.cloneNode(true) as HTMLElement,
        captionTemplate = caption.cloneNode(true) as HTMLElement;

      photo.style.display = 'none';
      caption.style.display = 'none';
      const grid = document.createElement('div');
      grid.dataset.liveGrid = 'true';
      Object.assign(grid.style, {
        position: 'absolute',
        inset: '0',
        display: 'grid',
        alignContent: 'stretch',
        gap: values.gap + 'px',
        overflow: 'auto',
        padding: '4px',
      });
      gallery.append(grid);
      const connectButton = document.createElement('button');
      connectButton.textContent = '连接 / 二维码';
      connectButton.style.cssText = 'width:100%;height:100%;font:inherit;cursor:pointer';
      connectButton.onclick = openConnection;
      connect.replaceChildren(connectButton);
      const message = (text: string) => {
        connection.textContent = text;
      };
      let session = '',
        busy = false,
        disposed = false;
      const peers = new Map<string, any>();
      const viewer = makeViewer('录像墙放大');
      const syncViewer = () =>
        viewer.setItems(
          [...peers.entries()].map(([id, p]) => ({
            group: p.group,
            label: p.displayName,
            count: 1,
            key: id + ':' + (p.video.srcObject?.id || ''),
            render(_index, host) {
              const video = document.createElement('video');
              video.srcObject = p.video.srcObject;
              video.autoplay = true;
              video.playsInline = true;
              video.muted = true;
              video.controls = true;
              video.setAttribute('aria-label', '第' + p.group + '组放大实时画面');
              video.style.cssText = 'width:100%;height:100%;object-fit:contain';
              host.append(video);
              void video.play().catch(() => {});
              return () => {
                video.pause();
                video.srcObject = null;
              };
            },
          })),
        );
      const openViewer = (group: number) => {
        for (const p of peers.values()) {
          p.video.muted = true;
          if (!p.sound.disabled) p.sound.textContent = '听声音';
        }
        syncViewer();
        viewer.open(group);
      };
      const remove = (id: string) => {
        const item = peers.get(id);
        if (!item) return;
        item.video.srcObject = null;
        item.card.remove();
        void item.peer?.close();
        peers.delete(id);
        syncViewer();
      };
      const clear = () => {
        viewer.close();
        for (const id of peers.keys()) remove(id);
      };
      const layout = () => {
        if (values.autoOrient !== false) {
          viewer.layout(
            grid,
            [...peers.values()].map((p) => ({
              node: p.card,
              ratio:
                (p.video.videoWidth && p.video.videoHeight
                  ? p.video.videoWidth / p.video.videoHeight
                  : 16 / 9) * 0.8,
            })),
            Math.max(0, Number(values.gap) || 0),
            Number(values.columns) || 0,
          );
          return;
        }
        const count = peers.size;
        const columns = Math.max(
          1,
          Math.min(count || 1, values.columns || Math.ceil(Math.sqrt(count || 1))),
        );
        grid.style.gridTemplateRows =
          'repeat(' + Math.max(1, Math.ceil(count / columns)) + ',minmax(0,1fr))';
        grid.style.gridTemplateColumns = 'repeat(' + columns + ',minmax(0,1fr))';
      };
      const shutdown = () => {
        const was = session;
        session = '';
        clear();
        if (was) void transport.request('liveWall.close', { id: values.wallId }).catch(() => {});
      };
      const item = {
        dispose() {
          disposed = true;
          shutdown();
          grid.remove();
          viewer.dispose();
        },
        async update(next: string) {
          if (disposed || busy) return;
          if (!visible(root) || !next) {
            shutdown();
            message(next ? '录像墙已暂停' : '请连接课堂服务并开启课堂');
            return;
          }
          busy = true;
          try {
            if (session !== next) {
              clear();
              session = next;
            }
            await transport.request('liveWall.configure', {
              id: values.wallId,
              title: values.title,
              groups: values.groups,
              submissionMode: values.submissionMode || 'group',
              quality: values.quality,
            });
            const result = await transport.request('liveWall.list', { id: values.wallId });
            if (disposed || session !== next || !visible(root)) return;
            for (const id of peers.keys())
              if (!result.streams.some((r: any) => r.callId === id)) remove(id);
            for (const row of result.streams) {
              if (peers.has(row.callId)) {
                const p = peers.get(row.callId);
                p.displayName = row.displayName;
                p.label.textContent = row.displayName || '第 ' + row.group + ' 组';
                continue;
              }
              const card = document.createElement('section');
              card.dataset.liveGroup = String(row.group);
              card.style.cssText =
                'min-width:0;min-height:0;position:relative;display:flex;flex-direction:column';
              const frame = template.cloneNode(true) as HTMLElement;
              frame.removeAttribute('data-local');
              Object.assign(frame.style, {
                position: 'relative',
                left: '0',
                top: '0',
                width: '100%',
                height: 'auto',
                flex: '1 1 0',
                minHeight: '0',
                overflow: 'hidden',
                transform: 'none',
              });
              for (const n of [...frame.children])
                if (!(n instanceof HTMLElement && n.hasAttribute('data-skin-media'))) n.remove();
              const video = document.createElement('video');
              video.autoplay = true;
              video.playsInline = true;
              video.muted = true;
              video.setAttribute('aria-label', `第${row.group}组实时画面`);
              Object.assign(video.style, {
                position: 'absolute',
                inset: '0',
                width: '100%',
                height: '100%',
                objectFit: values.autoOrient !== false ? 'contain' : values.fit || 'contain',
              });
              const orient = () => {
                card.dataset.orientation =
                  video.videoWidth >= video.videoHeight ? 'landscape' : 'portrait';
                layout();
              };
              video.addEventListener('loadedmetadata', orient);
              video.addEventListener('resize', orient);
              frame.append(video);
              const label = captionTemplate.cloneNode(true) as HTMLElement;
              label.removeAttribute('data-local');
              Object.assign(label.style, {
                position: 'relative',
                left: '0',
                top: '0',
                width: '100%',
                height: 'auto',
                flex: '0 0 auto',
                minHeight: '0',
                padding: '4px',
                lineHeight: '1.3',
                transform: 'none',
              });
              label.textContent = (row.displayName || `第 ${row.group} 组`) + ' · 连接中';
              label.hidden = values.showNames === false;
              const controls = document.createElement('div');
              controls.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;flex:0 0 auto';
              const sound = document.createElement('button');
              sound.textContent = '听声音';
              sound.onclick = () => {
                const nextMuted = !video.muted;
                for (const x of peers.values()) {
                  x.video.muted = true;
                  x.sound.textContent = '听声音';
                }
                video.muted = nextMuted;
                sound.textContent = video.muted ? '听声音' : '静音';
                void video.play().catch(() => message('请再次点击播放以允许声音'));
              };
              const expand = document.createElement('button');
              expand.textContent = '放大';
              expand.onclick = () => openViewer(row.group);
              video.onclick = () => openViewer(row.group);
              video.tabIndex = 0;
              video.onkeydown = (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openViewer(row.group);
                }
              };
              const stop = document.createElement('button');
              stop.textContent = '停止接收';
              stop.onclick = () => {
                void transport
                  .request('liveWall.stop', {
                    id: values.wallId,
                    group: row.group,
                    callId: row.callId,
                  })
                  .catch(() => {});
                remove(row.callId);
                layout();
              };
              controls.append(sound, expand, stop);
              card.append(frame, label, controls);
              grid.append(card);
              const entry: any = {
                card,
                video,
                sound,
                label,
                group: row.group,
                displayName: row.displayName,
              };
              peers.set(row.callId, entry);
              try {
                const peer = await transport.acceptPeer(
                  row.callId,
                  undefined,
                  (stream: MediaStream) => {
                    if (!peers.has(row.callId) || disposed) return;
                    video.srcObject = stream;
                    syncViewer();
                    sound.disabled = stream.getAudioTracks().length === 0;
                    if (sound.disabled) sound.textContent = '无声音';
                    label.textContent = (row.displayName || `第 ${row.group} 组`) + ' · 实时画面';
                    void video.play().catch(() => {
                      label.textContent = (row.displayName || `第 ${row.group} 组`) + ' · 请点击听声音/播放';
                    });
                  },
                );
                if (!peers.has(row.callId) || disposed || session !== next) {
                  void peer.close();
                  continue;
                }
                entry.peer = peer;
                peer.connection.addEventListener('connectionstatechange', () => {
                  if (['failed', 'closed'].includes(peer.connection.connectionState)) {
                    remove(row.callId);
                    layout();
                  } else if (peer.connection.connectionState === 'disconnected')
                    label.textContent = (row.displayName || `第 ${row.group} 组`) + ' · 连接中断';
                });
              } catch (e) {
                remove(row.callId);
                message(String(e));
              }
            }
            layout();
            syncViewer();
            message(
              peers.size
                ? `正在展示 ${peers.size} 组 · 默认静音`
                : '等待学生开启摄像头 · 学生需使用受信任 HTTPS',
            );
          } catch (e) {
            message('录像墙：' + String(e));
          } finally {
            busy = false;
          }
        },
      };
      mounted.set(root, item);
    });
  }
  window.addEventListener('pagehide', () => {
    mounted.forEach((x) => x.dispose());
    mounted.clear();
  });
  return {
    update(session: string) {
      mount();
      mounted.forEach((item) => void item.update(session));
    },
    hasVisible() {
      mount();
      return [...mounted.keys()].some(visible);
    },
  };
}
