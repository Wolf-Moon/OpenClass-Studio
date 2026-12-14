/** Self-contained: shared by preview and the single-file offline player. */
export function mountBackgroundAudio(doc: Document, report: (message: string) => void) {
  const tracks = Array.from(doc.querySelectorAll<HTMLAudioElement>('audio[data-background-audio="true"]'));
  const visited = new WeakSet<HTMLAudioElement>();
  let current: HTMLAudioElement | undefined;
  const panel = doc.createElement('div');
  panel.dataset.backgroundControls = 'true';
  panel.setAttribute('aria-label', '背景音乐控制');
  panel.style.cssText = 'position:fixed;bottom:58px;left:12px;z-index:100;display:flex;gap:8px;align-items:center;background:#f4f7ff;color:#17233d;padding:8px 12px;border:1px solid #abc;border-radius:8px;max-width:90vw';
  const title = doc.createElement('span');
  panel.append(title);
  const button = (label: string, action: () => void) => {
    const b = doc.createElement('button'); b.textContent = label;
    b.style.cssText = 'min-height:36px;cursor:pointer';
    b.addEventListener('click', action); panel.append(b); return b;
  };
  const play = () => { if (current) void current.play().catch(() => report('背景音乐未能自动播放，请点击“播放背景音乐”')); };
  button('播放背景音乐', play);
  button('暂停背景音乐', () => current?.pause());
  button('停止背景音乐', () => {
    if (!current) return;
    current.pause();
    try { current.currentTime = JSON.parse(current.dataset.segment ?? 'null')?.start ?? 0; } catch {}
  });
  const sync = () => {
    panel.hidden = !current;
    panel.style.display = current ? 'flex' : 'none';
    title.textContent = current ? (current.closest('.media-content')?.querySelector('.media-caption')?.textContent ?? '背景音乐') + (current.paused ? ' · 已暂停' : ' · 播放中') : '';
  };
  for (const track of tracks) {
    track.addEventListener('play', () => {
      for (const other of tracks) if (other !== track) other.pause();
      current = track; sync();
    });
    track.addEventListener('pause', sync);
    track.addEventListener('ended', sync);
  }
  if (tracks.length) doc.body.append(panel);
  sync();
  doc.defaultView?.addEventListener('pagehide', () => tracks.forEach(t => t.pause()));
  return {
    enter(scene: Element) {
      for (const track of tracks.filter(t => scene.contains(t))) {
        if (!current) { current = track; sync(); }
        if (visited.has(track)) continue;
        visited.add(track);
        if (track.dataset.backgroundAuto === 'true') {
          void track.play().catch(() => {
            if (!current || current.paused) current = track; sync();
            report('浏览器阻止了背景音乐自动播放，请点击“播放背景音乐”');
          });
        }
      }
    },
  };
}
