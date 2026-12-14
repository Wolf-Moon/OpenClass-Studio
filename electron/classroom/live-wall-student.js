function createStudentLiveWalls(request) {
  const host = document.createElement('section');
  host.id = 'live-section';
  host.hidden = true;
  const title = document.createElement('h2');
  title.textContent = '实时展示作品';
  const wall = document.createElement('select'),
    group = document.createElement('output'),
    camera = document.createElement('select'),
    audio = document.createElement('input');
  wall.id = 'live-wall';
  group.id = 'live-group';
  camera.id = 'live-camera';
  audio.type = 'checkbox';
  audio.id = 'live-audio';
  for (const [v, t] of [
    ['environment', '后置摄像头'],
    ['user', '前置摄像头'],
  ])
    camera.add(new Option(t, v));
  const label = (text, input) => {
    const el = document.createElement('label');
    el.textContent = text;
    el.append(input);
    return el;
  };
  const start = document.createElement('button'),
    stop = document.createElement('button'),
    status = document.createElement('p'),
    preview = document.createElement('video');
  start.type = stop.type = 'button';
  start.textContent = '开启摄像头并展示';
  stop.textContent = '停止展示';
  stop.disabled = true;
  status.setAttribute('role', 'status');
  status.id = 'live-status';
  preview.muted = true;
  preview.autoplay = true;
  preview.playsInline = true;
  preview.id = 'live-preview';
  preview.hidden = true;
  const hint = document.createElement('p');
  hint.textContent =
    '仅在你点击并授权后开启摄像头。默认不传声音；教师离开录像墙或课堂结束会停止推流。本功能不保存录像。';
  host.append(
    title,
    label('录像墙', wall),
    label('提交身份', group),
    label('摄像头', camera),
    label('同时传送声音', audio),
    hint,
    start,
    stop,
    preview,
    status,
  );
  document.getElementById('activity').prepend(host);
  let identity,
    walls = [],
    active,
    client,
    starting = false,
    epoch = 0,
    heartBusy = false;
  const call = (operation, payload) => request('transfer', { operation, payload });
  function groups() {
    const mode = walls.find((w) => w.id === wall.value)?.submissionMode;
    group.textContent =
      mode === 'person' ? identity?.name || '等待身份信息' : identity?.groupName || '等待教师分配';
  }
  wall.onchange = groups;
  const reset = () => {
    start.disabled = false;
    stop.disabled = true;
    wall.disabled = group.disabled = camera.disabled = audio.disabled = false;
    preview.srcObject = null;
    preview.hidden = true;
  };
  async function stopLive(message = '已停止展示') {
    epoch++;
    const current = active;
    active = undefined;
    current?.stream.getTracks().forEach((t) => t.stop());
    if (current) {
      void current.peer?.close();
      void call('liveWall.stop', {
        id: current.wall,
        group: current.group,
        callId: current.callId,
      }).catch(() => {});
    }
    reset();
    status.textContent = message;
  }
  start.onclick = async () => {
    if (starting || active) return;
    starting = true;
    const ticket = ++epoch;
    let stream, callId, selected;
    start.disabled = true;
    status.textContent = '正在请求摄像头权限…';
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw Error('摄像头需要受信任 HTTPS。请使用教师提供的 HTTPS 二维码，并先信任教师证书。');
      selected = walls.find((w) => w.id === wall.value);
      if (!selected) throw Error('请等待教师开启录像墙');
      const sdk = await import('/transport-sdk.js');
      client ??= sdk.createClassroomTransport(call);
      const medium = selected.quality === 'medium';
      stream = await client.capture({
        video: {
          facingMode: { ideal: camera.value },
          width: { ideal: medium ? 640 : 320 },
          height: { ideal: medium ? 480 : 240 },
          frameRate: { ideal: medium ? 15 : 10, max: medium ? 15 : 10 },
        },
        audio: audio.checked,
      });
      if (epoch !== ticket) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const started = await call('liveWall.begin', { id: selected.id });
      callId = started.callId;
      if (epoch !== ticket) {
        stream.getTracks().forEach((t) => t.stop());
        void call('rtc.close', { id: callId }).catch(() => {});
        return;
      }
      const current = {
        stream,
        callId,
        wall: selected.id,
        group: started.group,
        peer: undefined,
      };
      active = current;
      preview.srcObject = stream;
      preview.hidden = false;
      void preview.play().catch(() => {});
      wall.disabled = group.disabled = camera.disabled = audio.disabled = true;
      stop.disabled = false;
      status.textContent = '等待教师接收…';
      current.peer = await client.startPeer(callId, stream);
      if (active !== current) {
        void current.peer.close();
        return;
      }
      current.peer.connection.addEventListener('connectionstatechange', () => {
        if (active !== current) return;
        const state = current.peer.connection.connectionState;
        if (state === 'connected')
          status.textContent = '正在实时展示 · 第 ' + current.group + ' 组';
        if (['failed', 'closed'].includes(state)) void stopLive('连接已结束，可重新开启');
      });
      stream.getVideoTracks().forEach((t) =>
        t.addEventListener('ended', () => {
          if (active === current) void stopLive('摄像头已停止');
        }),
      );
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      if (callId) void call('rtc.close', { id: callId }).catch(() => {});
      await stopLive(
        e.name === 'NotAllowedError' ? '摄像头权限未允许，请在浏览器设置中授权后重试' : e.message,
      );
    } finally {
      starting = false;
      if (!active) start.disabled = false;
    }
  };
  stop.onclick = () => void stopLive();
  const timer = setInterval(async () => {
    if (!active || heartBusy) return;
    heartBusy = true;
    const current = active;
    try {
      await call('liveWall.heartbeat', {
        id: current.wall,
        group: current.group,
        callId: current.callId,
      });
    } catch (e) {
      if (active === current) void stopLive('连接已停止：' + e.message);
    } finally {
      heartBusy = false;
    }
  }, 2500);
  window.addEventListener('pagehide', () => {
    clearInterval(timer);
    void stopLive();
  });
  return {
    stop: stopLive,
    update(next, member) {
      identity = member;
      groups();
      walls = next;
      host.hidden = !next.length;
      if (active && !next.some((w) => w.id === active.wall)) void stopLive('教师已关闭录像墙');
      if (!active) {
        const value = wall.value;
        wall.replaceChildren(...next.map((w) => new Option(w.title, w.id)));
        if (next.some((w) => w.id === value)) wall.value = value;
        groups();
      }
    },
  };
}
