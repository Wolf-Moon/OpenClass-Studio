// @ts-nocheck
// Self-contained browser kernel: also embedded in exported HTML and the student sandbox host.
export function createComponentCapture() {
  let stream = null,
    recorder = null,
    panel = null,
    preview = null,
    context = null,
    analyser = null,
    state = 'idle',
    error = '',
    result = null,
    bytes = 0,
    chunks = [],
    timer = null,
    alive = true,
    generation = 0;
  const release = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    context?.close().catch(() => {});
    context = null;
    analyser = null;
    clearTimeout(timer);
  };
  const stop = () => {
    if (recorder?.state === 'recording') recorder.stop();
    release();
    if (state === 'recording') state = 'finishing';
  };
  const close = () => {
    generation++;
    alive = false;
    stop();
    panel?.remove();
    panel = null;
    result = null;
    chunks = [];
    state = 'closed';
  };
  async function invoke(p = {}) {
    if (p.command === 'close') {
      close();
      return true;
    }
    if (p.command === 'stop') {
      stop();
      return { state };
    }
    if (p.command === 'status') return { state, error, bytes };
    if (p.command === 'result') return { state, error, data: result };
    if (p.command === 'sample') {
      if (state !== 'recording') throw Error('尚未开始采集');
      const value = { state };
      if (analyser) {
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        value.audio = Array.from(data);
        value.sampleRate = context.sampleRate;
      }
      if (preview?.videoWidth) {
        const c = document.createElement('canvas');
        c.width = 320;
        c.height = Math.round((320 * preview.videoHeight) / preview.videoWidth);
        c.getContext('2d').drawImage(preview, 0, 0, c.width, c.height);
        value.image = c.toDataURL('image/jpeg', 0.7);
      }
      return value;
    }
    if (p.command !== 'open') throw Error('未知采集命令');
    if (!['audio', 'video'].includes(p.mode)) throw Error('采集类型无效');
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder)
      throw Error('设备采集需要支持录制的浏览器和HTTPS或localhost安全地址');
    if (panel) return { state };
    const current = ++generation;
    alive = true;
    state = 'waiting';
    result = null;
    error = '';
    bytes = 0;
    chunks = [];
    panel = document.createElement('dialog');
    panel.dataset.noShare = 'true';
    panel.style.cssText =
      'max-width:90vw;width:440px;padding:20px;border:1px solid #abc;border-radius:14px;position:fixed;right:12px;left:auto;top:12px;margin:0;z-index:2147483647';
    const title = document.createElement('h3'),
      notice = document.createElement('p'),
      start = document.createElement('button'),
      end = document.createElement('button'),
      cancel = document.createElement('button');
    title.textContent = p.mode === 'video' ? '组件请求摄像头采集' : '组件请求麦克风采集';
    notice.textContent =
      '仅在点击开始后采集。最多120秒或8MiB；离开任务自动停止。组件可读取采集结果。';
    start.textContent = '开始采集';
    end.textContent = '停止采集';
    cancel.textContent = '×';
    cancel.setAttribute('aria-label', '关闭设备采集');
    cancel.style.cssText = 'position:absolute;right:10px;top:10px;width:40px;height:40px;font-size:26px;cursor:pointer';
    title.style.paddingRight = '48px';
    preview = document.createElement('video');
    preview.muted = true;
    preview.autoplay = true;
    preview.playsInline = true;
    preview.style.width = '100%';
    panel.append(title, notice, preview, start, end, cancel);
    document.body.append(panel);
    panel.show();
    panel.addEventListener('cancel', (e) => {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      close();
    });
    cancel.onclick = close;
    end.onclick = stop;
    start.onclick = async () => {
      start.disabled = true;
      try {
        const selected = await navigator.mediaDevices.getUserMedia({
          video: p.mode === 'video' ? { width: { ideal: 640 }, height: { ideal: 480 } } : false,
          audio: p.mode === 'audio' || p.audio === true,
        });
        if (!alive || current !== generation) {
          selected.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = selected;
        preview.srcObject = stream;
        if (stream.getAudioTracks().length) {
          context = new AudioContext();
          await context.resume();
          analyser = context.createAnalyser();
          analyser.fftSize = 2048;
          context.createMediaStreamSource(stream).connect(analyser);
        }
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (!alive || current !== generation || !e.data.size) return;
          bytes += e.data.size;
          if (bytes > 8 * 1024 * 1024) {
            error = '录制达到8MiB上限';
            stop();
            return;
          }
          chunks.push(e.data);
        };
        recorder.onstop = () => {
          if (!alive || current !== generation) return;
          const blob = new Blob(chunks, { type: recorder.mimeType });
          const r = new FileReader();
          r.onload = () => {
            if (alive && current === generation) {
              result = String(r.result);
              state = 'finished';
              notice.textContent = '采集完成，组件可以读取结果。';
            }
          };
          r.readAsDataURL(blob);
          release();
        };
        recorder.onerror = () => {
          error = '设备录制失败';
          state = 'error';
          release();
        };
        recorder.start(500);
        state = 'recording';
        notice.textContent = '正在采集，请使用停止按钮结束。';
        timer = setTimeout(stop, 120000);
      } catch (e) {
        error = e.message;
        state = 'error';
        notice.textContent = error;
        release();
      }
    };
    return { state };
  }
  return { invoke, dispose: close };
}
