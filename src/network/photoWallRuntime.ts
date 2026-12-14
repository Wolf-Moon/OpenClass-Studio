import type { createWallViewer } from './wallViewer.js';
/** Serialized into file:// exports; all transport and pairing remain host-owned. */
export function createPhotoWallRuntime(
  makeViewer: typeof createWallViewer,
  request: (operation: string, payload: any) => Promise<any>,
  download: (id: string) => Promise<Blob>,
  openConnection: () => void,
) {
  const mounted = new Map<
    HTMLElement,
    { update: (session: string) => Promise<void>; dispose: () => void }
  >();
  const visible = (root: HTMLElement) =>
    root.getBoundingClientRect().width > 0 && getComputedStyle(root).visibility !== 'hidden';
  function mount() {
    for (const [root, item] of mounted)
      if (!root.isConnected) {
        item.dispose();
        mounted.delete(root);
      }
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (mounted.has(root) || !visible(root)) return;
      const config = JSON.parse(root.dataset.component!);
      if (!config.definition.requiredCapabilities?.includes('network.photoWall.v1')) return;
      const values = Object.fromEntries(
        config.definition.parameters.map((p: any) => [p.key, p.default]),
      );
      Object.assign(values, config.values ?? {});
      const part = (id: string) => root.querySelector<HTMLElement>(`[data-local="${id}"]`);
      const gallery = part('gallery'),
        photo = part('photo'),
        caption = part('caption'),
        connection = part('connection'),
        connect = part('connect');
      if (!gallery || !photo || !caption || !connection || !connect) return;
      root.dataset.networkPhotoWall = 'true';
      const viewer = makeViewer('照片墙放大');
      const replace = (host: HTMLElement, node: Node) =>
        host.replaceChildren(
          ...Array.from(host.children).filter((n) => n.hasAttribute('data-skin-media')),
          node,
        );
      const font = getComputedStyle(caption.querySelector('span,p') ?? caption);
      const captionFont = { font: font.font, color: font.color, textAlign: font.textAlign };
      const bounds = [photo, caption].map((el) => ({
        x: el.offsetLeft,
        y: el.offsetTop,
        w: el.offsetWidth,
        h: el.offsetHeight,
      }));
      const minX = Math.min(...bounds.map((b) => b.x)),
        minY = Math.min(...bounds.map((b) => b.y));
      const tw = Math.max(...bounds.map((b) => b.x + b.w)) - minX || 200;
      const th = Math.max(...bounds.map((b) => b.y + b.h)) - minY || 245;
      const templates = [photo.cloneNode(true), caption.cloneNode(true)] as HTMLElement[];
      photo.style.display = 'none';
      caption.style.display = 'none';
      const grid = document.createElement('div');
      grid.dataset.photoGrid = 'true';
      Object.assign(grid.style, {
        position: 'absolute',
        inset: '0',
        display: 'grid',
        alignContent: 'center',
        justifyContent: 'center',
        overflow: 'auto',
      });
      replace(gallery, grid);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = connect.textContent || '连接 / 二维码';
      button.setAttribute('aria-label', '照片墙连接与二维码');
      Object.assign(button.style, {
        width: '100%',
        height: '100%',
        background: 'transparent',
        border: '0',
        font: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
      });
      replace(connect, button);
      button.onclick = openConnection;
      for (const event of [
        'click',
        'dblclick',
        'pointerdown',
        'pointerup',
        'keydown',
        'keyup',
        'wheel',
      ])
        root.addEventListener(event, (e) => e.stopPropagation());
      let session = '',
        disposed = false,
        busy = false,
        signature = '',
        rows: any[] = [];
      const urls = new Map<string, string>();
      const ratios = new Map<string, number>();
      const message = (text: string) => {
        const span = document.createElement('span');
        span.textContent = text;
        replace(connection, span);
      };
      function layout() {
        const n = rows.length,
          gap = Math.max(0, Math.min(80, Number(values.gap) || 0));
        if (!n) return;
        if (values.autoOrient !== false) {
          viewer.layout(
            grid,
            rows
              .map((row) => ({
                node: grid.querySelector<HTMLElement>('[data-photo-group="' + row.group + '"]')!,
                ratio: ((ratios.get(row.fileId) || 1) * (bounds[0].h / th)) / (bounds[0].w / tw),
              }))
              .filter((x) => x.node),
            gap,
            Number(values.columns) || 0,
          );
          return;
        }
        const width = gallery!.clientWidth,
          height = gallery!.clientHeight,
          ratio = tw / th;
        let columns = Math.min(n, Math.max(0, Math.round(Number(values.columns) || 0))),
          best = 0;
        if (!columns)
          for (let c = 1; c <= n; c++) {
            const r = Math.ceil(n / c),
              size = Math.min((width - gap * (c - 1)) / c, ((height - gap * (r - 1)) / r) * ratio);
            if (size > best) {
              best = size;
              columns = c;
            }
          }
        columns = Math.max(1, columns);
        const w = Math.max(
          40,
          Math.min(
            (width - gap * (columns - 1)) / columns,
            ((height - gap * (Math.ceil(n / columns) - 1)) / Math.ceil(n / columns)) * ratio,
          ),
        );
        grid.style.gridTemplateColumns = `repeat(${columns},${w}px)`;
        grid.style.gridAutoRows = `${w / ratio}px`;
        grid.style.gap = `${gap}px`;
      }
      function renderRows() {
        viewer.setItems(
          rows.map((row) => ({
            group: row.group,
            label: row.displayName,
            count: (row.files || [row]).length,
            key: JSON.stringify(row.files || [row]),
            render(index, host) {
              const file = (row.files || [row])[index];
              let active = true,
                fullUrl = '';
              host.textContent = file.video ? '正在加载视频…' : '正在加载照片…';
              let video: HTMLVideoElement | undefined;
              void download(file.fileId)
                .then((blob) => {
                  if (!active) return;
                  fullUrl = URL.createObjectURL(blob);
                  if (file.video || blob.type.startsWith('video/')) {
                    video = document.createElement('video');
                    video.controls = true;
                    video.playsInline = true;
                    video.autoplay = true;
                    video.src = fullUrl;
                    video.setAttribute(
                      'aria-label',
                      '第 ' + row.group + ' 组第 ' + (index + 1) + ' 个视频',
                    );
                    video.style.cssText = 'width:100%;height:100%;object-fit:contain';
                    video.onloadedmetadata = () => {
                      video!.dataset.orientation =
                        video!.videoWidth >= video!.videoHeight ? 'landscape' : 'portrait';
                    };
                    video.onerror = () => {
                      if (active)
                        host.textContent = '当前浏览器无法播放此视频，请使用H.264 MP4或WebM格式。';
                    };
                    host.replaceChildren(video);
                    void video.play().catch(() => {});
                  } else {
                    const img = document.createElement('img');
                    img.src = fullUrl;
                    img.alt = '第 ' + row.group + ' 组第 ' + (index + 1) + ' 张';
                    img.style.cssText = 'width:100%;height:100%;object-fit:contain';
                    img.onload = () => {
                      img.dataset.orientation =
                        img.naturalWidth >= img.naturalHeight ? 'landscape' : 'portrait';
                    };
                    host.replaceChildren(img);
                  }
                })
                .catch(() => {
                  if (active) host.textContent = '照片加载失败，请切换后重试';
                });
              return () => {
                active = false;
                if (video) {
                  video.pause();
                  video.removeAttribute('src');
                  video.load();
                }
                if (fullUrl) URL.revokeObjectURL(fullUrl);
              };
            },
          })),
        );

        grid.replaceChildren(
          ...rows.map((row) => {
            const card = document.createElement('div');
            card.dataset.photoGroup = String(row.group);
            card.tabIndex = 0;
            card.setAttribute('role', 'button');
            card.setAttribute('aria-label', '放大第 ' + row.group + ' 组照片');
            card.onclick = () => viewer.open(row.group);
            card.onkeydown = (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                viewer.open(row.group);
              }
            };
            card.style.cssText = 'position:relative;min-width:0;min-height:0';
            card.dataset.orientation =
              (ratios.get(row.fileId) || 1) >= 1 ? 'landscape' : 'portrait';
            templates.forEach((template, i) => {
              if (i === 1 && values.showNames === false) return;
              const clone = template.cloneNode(true) as HTMLElement,
                b = bounds[i];
              clone.removeAttribute('data-local');
              clone.removeAttribute('id');
              clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
              Object.assign(clone.style, {
                position: 'absolute',
                left: `${((b.x - minX) / tw) * 100}%`,
                top: `${((b.y - minY) / th) * 100}%`,
                width: `${(b.w / tw) * 100}%`,
                height: `${(b.h / th) * 100}%`,
                overflow: 'hidden',
              });
              if (i === 0) {
                const img = document.createElement('img');
                img.alt = `第 ${row.group} 组作品`;
                if (!(row.files?.[0] || row).video)
                  Object.assign(img,{readClassroomPhoto:()=>download(row.files?.[0]?.fileId || row.fileId)});
                if (urls.has(row.fileId)) img.src = urls.get(row.fileId)!;
                img.style.cssText =
                  'width:100%;height:100%;display:block;position:relative;border-radius:inherit';
                img.style.objectFit =
                  values.autoOrient !== false
                    ? 'contain'
                    : values.fit === 'cover'
                      ? 'cover'
                      : 'contain';
                replace(clone, img);
                if (row.files?.[0]?.video) {
                  const badge = document.createElement('span');
                  badge.textContent = '▶ 视频';
                  badge.style.cssText =
                    'position:absolute;bottom:6px;right:6px;background:#101827cc;color:white;padding:4px;border-radius:4px;font:16px sans-serif';
                  clone.append(badge);
                }
              } else {
                const label = document.createElement('div');
                label.textContent =
                  (row.displayName || `第 ${row.group} 组`) +
                  (row.files?.length > 1 ? ` · ${row.files.length} 张` : '');
                Object.assign(label.style, captionFont, {
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent:
                    captionFont.textAlign === 'left'
                      ? 'flex-start'
                      : captionFont.textAlign === 'right'
                        ? 'flex-end'
                        : 'center',
                });
                replace(clone, label);
              }
              card.append(clone);
            });
            return card;
          }),
        );
        if (!rows.length) {
          const empty = document.createElement('span');
          empty.textContent = '等待小组上传照片';
          grid.append(empty);
        }
        layout();
      }
      const observer = new ResizeObserver(layout);
      observer.observe(gallery);
      function clear() {
        viewer.close();
        urls.forEach((url) => URL.revokeObjectURL(url));
        urls.clear();
        ratios.clear();
        rows = [];
        signature = '';
        renderRows();
      }
      mounted.set(root, {
        dispose() {
          disposed = true;
          observer.disconnect();
          viewer.dispose();
          clear();
        },
        async update(nextSession) {
          if (nextSession !== session) {
            session = nextSession;
            clear();
          }
          if (!session) {
            message('尚未开启课堂，请点击连接 / 二维码');
            return;
          }
          if (!visible(root)) {
            viewer.close();
            return;
          }
          if (busy) return;
          busy = true;
          const current = session;
          try {
            await request('photoWall.configure', {
              id: values.wallId,
              title: values.title,
              groups: values.groups,
              submissionMode: values.submissionMode || 'group',
              mediaMode: values.mediaMode || 'photo',
              multiple: values.multiple === true,
              minPhotos: values.minPhotos ?? 1,
              maxPhotos: values.maxPhotos ?? 10,
            });
            const result = await request('photoWall.list', { id: values.wallId });
            const nextSignature = JSON.stringify(result.photos);
            if (nextSignature !== signature) {
              for (const row of result.photos)
                if (!urls.has(row.fileId)) {
                  const first = row.files?.[0] || row;
                  if (first.width && first.height)
                    ratios.set(row.fileId, first.width / first.height);
                  if (first.video && !first.posterId) {
                    urls.set(row.fileId, '');
                    continue;
                  }
                  const source = await download(first.posterId || row.fileId);
                  // Keep projection thumbnails bounded even when many groups submit large photos.
                  const bitmap = await createImageBitmap(source);
                  ratios.set(row.fileId, bitmap.width / bitmap.height);
                  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
                  const canvas = document.createElement('canvas');
                  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
                  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
                  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                  bitmap.close();
                  const blob = await new Promise<Blob>((resolve, reject) =>
                    canvas.toBlob(
                      (b) => (b ? resolve(b) : reject(Error('照片无法解码'))),
                      'image/webp',
                      0.9,
                    ),
                  );
                  if (disposed || current !== session) return;
                  urls.set(row.fileId, URL.createObjectURL(blob));
                }
              if (disposed || current !== session) return;
              for (const [id, url] of urls)
                if (!result.photos.some((p: any) => p.fileId === id)) {
                  URL.revokeObjectURL(url);
                  urls.delete(id);
                }
              rows = result.photos;
              signature = nextSignature;
              renderRows();
            }
            message(`已收到 ${result.photos.length} 组作品 · 同组再次提交将替换`);
          } catch (e) {
            if (!disposed) message('照片墙更新失败，可自动重试：' + String(e));
          } finally {
            busy = false;
          }
        },
      });
      renderRows();
    });
  }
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
