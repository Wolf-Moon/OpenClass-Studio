// Serialized into both offline players. Keep all playback state local to the background.
export function backgroundVideo(video, host, sound, level, applyVolume, controls = true) {
  video.loop = true;
  video.playsInline = true;
  let ended = false, revision = 0;
  const enable = document.createElement('button');
  enable.type = 'button';
  enable.hidden = true;
  enable.textContent = '开启背景声音';
  enable.style.cssText = 'position:absolute;bottom:46px;right:12px;z-index:8';
  const panel=document.createElement('details'), summary=document.createElement('summary');
  const toggle=document.createElement('input'), slider=document.createElement('input'), output=document.createElement('output');
  panel.dataset.backgroundAudio='true';
  panel.style.cssText='position:absolute;right:8px;bottom:8px;z-index:8;background:#fff;color:#213545;padding:4px 8px;border-radius:5px;font:14px system-ui';
  summary.textContent='背景声音';summary.style.cursor='pointer';
  toggle.type='checkbox';const label=document.createElement('label');label.append(toggle,' 播放声音');
  slider.type='range';slider.min='0';slider.max='500';slider.step='5';slider.style.width='95px';slider.setAttribute('aria-label','背景播放音量');
  function sync(){toggle.checked=sound;slider.disabled=!sound;slider.value=String(Math.round(level*100));output.value=slider.value+'%';}
  toggle.onchange=()=>{sound=toggle.checked;sync();void play();};
  slider.oninput=()=>{level=Number(slider.value)/100;output.value=slider.value+'%';applyVolume(video,level);};
  panel.append(summary,label,slider,output);sync();
  if(controls)host.append(panel,enable);
  for(const el of [panel,enable]) for(const type of ['pointerdown','mousedown','touchstart','click','keydown','keyup']) el.addEventListener(type,e=>e.stopPropagation());
  async function play() {
    const request = ++revision;
    enable.hidden = true;
    video.muted = !sound;
    applyVolume(video, sound ? level : 1);
    try {
      await video.play();
    } catch (err) {
      if (ended || request !== revision || err?.name !== 'NotAllowedError') return;
      video.muted = true;
      enable.textContent = sound ? '开启背景声音' : '播放背景';
      enable.hidden = false;
      if (sound) await video.play().catch(() => {});
    }
  }
  enable.onclick = play;
  function visibility() {
    if (document.hidden) { revision++; video.pause(); } else if (!ended) void play();
  }
  document.addEventListener('visibilitychange', visibility);
  if (!document.hidden) void play();
  return {
    set(nextSound, nextLevel) { sound = nextSound; level = nextLevel; sync(); visibility(); },
    dispose() {
      ended = true;
      revision++;
      document.removeEventListener('visibilitychange', visibility);
      enable.remove();
      panel.remove();
      video.pause();
      applyVolume(video, 0, true);
      video.removeAttribute('src');
      video.load();
    },
  };
}
