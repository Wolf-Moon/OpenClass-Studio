function createStudentScreenView(request) {
  const call = (operation, payload = {}) => request('transfer', { operation, payload });
  let current = null,
    stream = null,
    peer = null,
    busy = false,
    epoch = 0,
    asking = false,
    seen = new Set(),
    pendingDialog = null,
    pendingId = '';
  const bar = document.createElement('div');
  bar.dataset.noShare = 'true';
  bar.hidden = true;
  bar.style.cssText =
    'position:fixed;bottom:8px;left:8px;z-index:2147483647;background:#fff;color:#14243c;padding:8px;border:2px solid #315fcb;border-radius:8px';
  const status = document.createElement('span'),
    end = document.createElement('button');
  end.textContent = '停止展示';
  bar.append(status, end);
  document.body.append(bar);
  const args = () => ({ id: current.id, invitation: current.invitation });
  async function stop() {
    epoch++;
    lastHTML='';lastEpoch=-1;lastWidth=lastHeight=0;
    pendingDialog?.();
    const old = current;
    current = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    void peer?.close();
    peer = null;
    bar.hidden = true;
    if (old)
      await call('screenView.stop', { id: old.id, invitation: old.invitation }).catch(() => {});
  }
  end.onclick = () => { if (current && !current.lockStudentStop) void stop(); };
  async function invite(v) {
    asking = true;
    const dialog = document.createElement('dialog');
    dialog.dataset.noShare = 'true';
    dialog.setAttribute('aria-label', '教师展示邀请');
    dialog.style.cssText = 'max-width:88vw;border-radius:12px;padding:20px';
    const text = document.createElement('p');
    text.textContent = '教师邀请系统投屏。浏览器将让你选择共享内容；教师只能观看，不能控制。';
    const accept = document.createElement('button'),
      refuse = document.createElement('button');
    accept.textContent = '接受展示';
    refuse.textContent = '拒绝';
    dialog.append(text, accept, refuse);
    document.body.append(dialog);
    dialog.showModal();
    const dismiss = () => {
      asking = false;
      dialog.close();
      dialog.remove();
      pendingDialog = null;
      pendingId = '';
    };
    pendingDialog = dismiss;
    pendingId = v.invitation;
    refuse.onclick = () => {
      seen.add(v.invitation);
      void call('screenView.respond', { id: v.id, invitation: v.invitation, accept: false }).catch(
        () => {},
      );
      dismiss();
    };
    dialog.oncancel = (e) => {
      e.preventDefault();
      refuse.click();
    };
    accept.onclick = async () => {
      accept.disabled = true;
      const ticket = ++epoch;
      let media;
      try {
        if (v.mode === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia)
            throw Error('此浏览器不支持系统投屏，请教师选择仅展示 OpenClass 活动');
          media = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: v.frameRate || 15, max: v.frameRate || 15 } },
            audio: false,
          });
        }
        if (ticket !== epoch) {
          media?.getTracks().forEach((t) => t.stop());
          return;
        }
        const accepted = await call('screenView.respond', {
          id: v.id,
          invitation: v.invitation,
          accept: true,
        });
        if (ticket !== epoch) {
          media?.getTracks().forEach((t) => t.stop());
          return;
        }
        current = accepted;
        end.hidden = Boolean(current.lockStudentStop);
        stream = media;
        seen.add(v.invitation);
        bar.hidden = false;
        status.textContent = '正在向教师展示（只读） ';
        if (media) {
          const { createClassroomTransport } = await import('/transport-sdk.js');
          peer = await createClassroomTransport(call).startPeer(accepted.callId, media);
          media.getVideoTracks()[0].onended = stop;
        }
        dismiss();
      } catch (e) {
        media?.getTracks().forEach((t) => t.stop());
        text.textContent = e.message;
        accept.disabled = false;
      }
    };
  }
  async function update() {
    if (busy) return;
    busy = true;
    try {
      const result = await call('screenView.invitations');
      if (pendingId && !result.invitations.some((v) => v.invitation === pendingId))
        pendingDialog?.();
      if (
        current &&
        !result.invitations.some(
          (v) => v.invitation === current.invitation && v.state === 'accepted',
        )
      )
        await stop();
      if (current) {
        const live = result.invitations.find(v => v.invitation === current.invitation);
        current.lockStudentStop = Boolean(live?.lockStudentStop);
        end.hidden = current.lockStudentStop;
      }
      if (!current && !asking) {
        const activity = result.invitations.find(v => v.mode === 'activity' && v.state === 'accepted');
        if (activity) {
          epoch++;
          current = activity;
          end.hidden = Boolean(current.lockStudentStop);
          bar.hidden = false;
          status.textContent = '教师正在展示本组的 OpenClass 页面 ';
        } else {
          const next = result.invitations.find(v => v.mode === 'screen' && v.state === 'pending' && !seen.has(v.invitation));
          if (next) void invite(next);
        }
      }
    } catch {
      if (current) await stop();
    } finally {
      busy = false;
    }
  }
  let sending = false,
    lastHTML = '',
    lastWidth = 0,
    lastHeight = 0,
    lastEpoch = -1;
  let lastCaptureAt = 0;
  const timer = setInterval(async () => {
    if (!current || sending) return;
    const interval = current.mode === "activity" ? 1000 / (current.frameRate || 1) : 1000;
    if (performance.now() - lastCaptureAt < interval) return;
    lastCaptureAt = performance.now();
    const popup = window.OpenClassPopups.current();
    const parent = popup || document.querySelector('#activity dialog[open]:not([data-no-share])') || document.body;
    if (bar.parentElement !== parent) parent.append(bar);
    sending = true;
    const ticket = epoch,
      p = args();
    try {
      if (current.mode === 'activity') {
        const { installActivitySnapshot } = await import('/activitySnapshot.js');
        const activity = document.getElementById('activity');
        if (!activity || activity.hidden) return;
        const root = popup || activity;
        const frame = await installActivitySnapshot()(root);
        if (ticket === epoch) {
          if (
            lastEpoch === ticket &&
            lastHTML === frame.html &&
            lastWidth === frame.width &&
            lastHeight === frame.height
          )
            await call('screenView.heartbeat', p);
          else {
            let payload = frame;
            if (typeof CompressionStream !== 'undefined' && frame.html.length > 4096) {
              const bytes = new Uint8Array(
                await new Response(
                  new Blob([frame.html]).stream().pipeThrough(new CompressionStream('gzip')),
                ).arrayBuffer(),
              );
              let text = '';
              for (let i = 0; i < bytes.length; i += 8192)
                text += String.fromCharCode(...bytes.subarray(i, i + 8192));
              const gzip = btoa(text);
              if (gzip.length < frame.html.length)
                payload = { width: frame.width, height: frame.height, gzip };
            }
            if (ticket === epoch) {
              await call('screenView.frame', { ...p, ...payload });
              lastEpoch = ticket;
              lastHTML = frame.html;
              lastWidth = frame.width;
              lastHeight = frame.height;
            }
          }
        }
      } else await call('screenView.heartbeat', p);
      if (ticket === epoch) status.textContent = current.mode === 'activity'
        ? '教师正在展示本组的 OpenClass 页面 ' : '正在向教师展示系统屏幕 ';
    } catch (e) {
      if (ticket === epoch) {
        status.textContent = e.message;
        if ([401, 403, 404, 409].includes(e.status)) await stop();
      }
    } finally {
      sending = false;
    }
  }, 10);
  addEventListener('pagehide', () => {
    clearInterval(timer);
    void stop();
  });
  return { update, stop };
}
