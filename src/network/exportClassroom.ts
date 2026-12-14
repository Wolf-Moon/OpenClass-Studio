import {hiddenScrollbarStyle} from '../teaching/scrollbars.js';
import {createFlowRuntime} from './flowRuntime.js';
import {flowPageRuntimeSource} from './flowPageRuntime.js';
import { copyPlainText } from '../clipboardText.js';
import {projectionDocument} from './projectionDocument.js';
import {createSlideProjection} from './slideProjectionRuntime.js';
import {createHtmlProjectionRuntime} from './htmlProjectionRuntime.js';
import {createScreenViewRuntime} from './screenViewRuntime.js';
import { createChatPresentation } from './chatPresentation.js';
import {createAIChatRuntime} from './aiChatRuntime.js';
import {createStickyWallUI} from './stickyWallUI.js';
import {createCollectionUI} from './collectionUI.js';
import {createComponentCollections} from './componentCollectionRuntime.js';
import {createStickyWallRuntime} from './stickyWallRuntime.js';
import {createScratchWorkspace} from './scratchWorkspace.js';
import {createScratchRuntime} from './scratchRuntime.js';
import { createWallViewer } from './wallViewer.js';
import { createLiveWallRuntime } from './liveWallRuntime.js';
import { createPhotoWallRuntime } from './photoWallRuntime.js';
import { createClassroomTransport } from './transportClient.js';
import { transportCapability } from './transportProtocol.js';
// Self-contained code embedded into the exported file. No framework or CDN required.
function installClassroom(
  makeTransport: typeof createClassroomTransport,
  capability: typeof transportCapability,
  makePhotoWall: typeof createPhotoWallRuntime,
  makeLiveWall: typeof createLiveWallRuntime,
  makeWallViewer: typeof createWallViewer,
  makeScratch: typeof createScratchRuntime,
  scratchWorkspace: typeof createScratchWorkspace,
  makeSticky: typeof createStickyWallRuntime,
  stickyUI: typeof createStickyWallUI,
  collectionUI: typeof createCollectionUI,
  makeCollections: typeof createComponentCollections,
  makeAIChat: typeof createAIChatRuntime,
  makePresentation: typeof createChatPresentation,
  makeScreenView: typeof createScreenViewRuntime,
  makeFlow: typeof createFlowRuntime,
  pageRuntime: string,
  makeSlides: typeof createSlideProjection,
  makeProjection: typeof createHtmlProjectionRuntime,
  makeProjectionDocument: typeof projectionDocument,
  copyText: typeof copyPlainText,
  scrollbarStyle: string,
) {
  // randomUUID is unavailable on ordinary LAN HTTP; getRandomValues remains available.
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  interface State {
    id?: string;
    active: boolean;
    traceBound?: boolean;
    traceClosed?: boolean;
    traceClosePending?: boolean;
    title?: string;
    code?: string;
    joinLinks?: { url: string; qr: string }[];
    participants?: { id: string; name: string; online: boolean }[];
    messages?: { id: string; type: string; text?: string; name?: string; recipientId?: string }[];
  }
  let endpoint = '',
    token = '',
    polling = false,
    busy = false,
    state: State = { active: false };
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '联网课堂';
  button.id = 'classroom-open';
  document.querySelector('.navigation')?.append(button);
  const panel = document.createElement('dialog');
  panel.dataset.noShare = 'true';
  panel.id = 'classroom-dialog';
  panel.setAttribute('aria-label', '联网课堂');
  panel.innerHTML = `<header><h2>联网课堂</h2><button type="button" data-close aria-label="关闭联网课堂面板">×</button></header>
    <div class="classroom-body"><section data-pair><p>先运行独立的“OpenClass 课堂服务”（无需打开编辑器），复制教师连接码并粘贴到下方。服务仅运行在本机。</p>
    <label>教师连接码<input data-pair-code type="password" autocomplete="off" placeholder="从课堂服务窗口复制"></label><button data-connect>连接本机课堂服务</button></section>
    <section data-connected hidden><label data-title-wrap>课堂名称<input data-title value="我的课堂" maxlength="80"></label>
    <section data-session hidden><h3 data-session-title></h3><label>学生接入地址<select data-address></select></label><p data-address-note></p>
    <figure><img data-qr alt="学生加入课堂二维码" width="280" height="280"><figcaption>学生扫码加入，无需手动输入课堂码</figcaption></figure>
    <p data-join-url></p><button data-copy>复制学生加入链接</button>
    <h3 data-participant-count></h3><ul data-participants></ul>
    <button data-manage-activities>管理活动与分组 / 刷新</button><section data-activities></section>
    <label>发送给<select data-recipient><option value="">全体学生</option></select></label>
    <label>教师消息<textarea data-message maxlength="4000" rows="3"></textarea></label><button data-send>发送</button>
    <h3>课堂记录</h3><ol data-messages></ol></section>
    <p data-lifecycle>关闭此面板不会结束课堂。未绑定学迹时，结束课堂或退出本机服务将清空本次临时记录。</p></section>
    <p data-status role="status"></p></div>
    <footer><button data-start hidden>开启课堂</button><button data-stop hidden>结束课堂</button></footer>`;
  document.body.append(panel);
  const q = <T extends HTMLElement = HTMLElement>(name: string) =>
    panel.querySelector<T>(`[data-${name}]`)!;
  const status = (text: string) => {
    q('status').textContent = text;
  };
  q('manage-activities').onclick = async () => {
    try {
      const [groups, activities] = await Promise.all([
        transport.request('group.list', {}),
        transport.request('activity.list', {}),
      ]);
      const host = q('activities');
      host.replaceChildren();
      for (const member of groups) {
        const row = document.createElement('label'),
          input = document.createElement('input'),
          save = document.createElement('button');
        row.textContent = member.name + ' · 小组名称';
        input.value = member.groupName || member.name;
        input.maxLength = 80;
        save.textContent = '设置分组';
        save.onclick = async () => {
          try {
            await transport.request('group.assign', {
              participantId: member.id,
              groupName: input.value.trim(),
            });
            status('分组已更新');
          } catch (e) {
            status((e as Error).message);
          }
        };
        row.append(input, save);
        if (!member.online) {
          const remove = document.createElement('button');
          remove.textContent = '清除断联学生';
          remove.onclick = async () => {
            try {
              await transport.request('roster.removeOffline', { participantId: member.id });
              row.remove();
              await refresh();
            } catch (e) {
              status(String(e));
            }
          };
          row.append(remove);
        }
        host.append(row);
      }
      for (const activity of activities) {
        const section = document.createElement('section'),
          heading = document.createElement('h4');
        heading.textContent = `${activity.title} · ${activity.status} · ${activity.total} 份提交`;
        section.append(heading);
        for (const [action, label] of [
          ['open', '开放提交'],
          ['paused', '暂停'],
          ['closed', '结束'],
          ['reveal', '公布结果'],
          ['restart', '重新开始'],
        ]) {
          const b = document.createElement('button');
          b.textContent = label;
          b.onclick = async () => {
            if (action === 'restart' && !confirm('重新开始会清空此活动的提交和共享数据。继续？'))
              return;
            try {
              await transport.request('activity.control', { id: activity.id, action });
              q('manage-activities').click();
            } catch (e) {
              status((e as Error).message);
            }
          };
          section.append(b);
        }
        for (const submission of activity.submissions) {
          const row = document.createElement('p'),
            remove = document.createElement('button');
          row.textContent = submission.key + '：' + JSON.stringify(submission.values);
          remove.textContent = '删除提交';
          remove.onclick = async () => {
            try {
              await transport.request('activity.removeSubmission', {
                id: activity.id,
                key: submission.key,
              });
              q('manage-activities').click();
            } catch (e) {
              status((e as Error).message);
            }
          };
          row.append(remove);
          section.append(row);
        }
        host.append(section);
      }
    } catch (e) {
      status((e as Error).message);
    }
  };
  const setBusy = (value: boolean) => {
    busy = value;
    for (const name of ['connect', 'start', 'stop', 'send'])
      q<HTMLButtonElement>(name).disabled = value;
  };
  async function request(operation: string, request?: unknown): Promise<any> {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, request }),
      signal: AbortSignal.timeout(operation === 'ai.componentAsk' ? 190000 : 10000),
    });
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(Error(data.error || '课堂服务错误'), { status: response.status });
    return data;
  }
  const transport = makeTransport((operation, payload) => {
    if (!endpoint || !token || !state.active)
      return Promise.reject(Error('请先连接课堂服务并开启课堂'));
    return request('transfer', { operation, payload });
  });
  const stickyWalls=makeSticky(stickyUI,transport,()=>{if(!panel.open)panel.showModal();void refresh()});
  const collections=makeCollections(collectionUI,transport);
  const aiChats=makeAIChat(request,()=>{if(!panel.open)panel.showModal();void refresh()},makePresentation);
  const scratchTasks=makeScratch(scratchWorkspace,transport,()=>{if(!panel.open)panel.showModal();void refresh()});
  const photoWalls = makePhotoWall(
    makeWallViewer,
    (op, p) => transport.request(op, p),
    (id) => transport.download(id),
    () => {
      if (!panel.open) panel.showModal();
      void refresh();
    },
  );
  const flows=makeFlow(request,transport,()=>{if(!panel.open)panel.showModal();void refresh()},scratchWorkspace,pageRuntime);
  const slideProjection=makeSlides(request,transport,syncStudentPage,()=>state.active ? state.id || '' : '',randomId);
  const projections=makeProjection(request,transport,()=>{if(!panel.open)panel.showModal();void refresh()},makeProjectionDocument,scrollbarStyle);
  const screenViews=makeScreenView(transport,()=>{if(!panel.open)panel.showModal();void refresh()},slideProjection.audio);
  const liveWalls = makeLiveWall(makeWallViewer, transport, () => {
    if (!panel.open) panel.showModal();
    void refresh();
  });
  const mediaOwners = new Map<
    HTMLElement,
    {
      captures: Map<string, MediaStream>;
      peers: Map<string, any>;
      records: Map<string, any>;
      players: Map<string, any>;
      nodes: Set<HTMLElement>;
    }
  >();
  const mediaOwner = (root: HTMLElement) => {
    let item = mediaOwners.get(root);
    if (!item) {
      item = {
        captures: new Map(),
        peers: new Map(),
        records: new Map(),
        players: new Map(),
        nodes: new Set(),
      };
      mediaOwners.set(root, item);
    }
    return item;
  };
  function stopMedia(root: HTMLElement) {
    const item = mediaOwners.get(root);
    if (!item) return;
    item.captures.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    item.peers.forEach((p) => void p.close());
    item.records.forEach((r) => void r.stop().catch(() => {}));
    item.players.forEach((p) => p.stop());
    item.nodes.forEach((n) => n.remove());
    mediaOwners.delete(root);
  }
  document.addEventListener('openclass-network-dispose', (e) => stopMedia(e.target as HTMLElement));
  function videoSlot(root: HTMLElement, payload: any) {
    const host = payload.targetPart
      ? Array.from(root.querySelectorAll<HTMLElement>('[data-local]')).find(
          (n) => n.dataset.local === payload.targetPart,
        )
      : root;
    if (!host) throw Error('媒体显示部件不存在');
    const video = document.createElement('video');
    video.playsInline = true;
    video.controls = true;
    video.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:2';
    host.append(video);
    mediaOwner(root).nodes.add(video);
    return video;
  }
  async function mediaOperation(root: HTMLElement, operation: string, payload: any) {
    const owner = mediaOwner(root);
    if (operation === 'rtc.captureStart') {
      if (!navigator.userActivation.isActive) throw Error('音视频采集必须由用户点击触发');
      const stream =
        payload.kind === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: !!payload.audio })
          : await transport.capture({ video: payload.video !== false, audio: !!payload.audio });
      if (!root.isConnected || mediaOwners.get(root) !== owner) {
        stream.getTracks().forEach((t) => t.stop());
        throw Error('组件已关闭');
      }
      const captureId = randomId();
      owner.captures.set(captureId, stream);
      const stop = document.createElement('button');
      stop.textContent = '停止音视频采集';
      stop.style.cssText = 'position:absolute;top:0;right:0;z-index:10000';
      stop.onclick = (e) => {
        e.stopPropagation();
        stream.getTracks().forEach((t) => t.stop());
        owner.captures.delete(captureId);
        stop.remove();
      };
      root.append(stop);
      owner.nodes.add(stop);
      if (payload.targetPart) {
        const v = videoSlot(root, payload);
        v.muted = true;
        v.srcObject = stream;
        void v.play().catch(() => {});
      }
      return { captureId };
    }
    if (operation === 'rtc.captureStop') {
      owner.captures
        .get(payload.captureId)
        ?.getTracks()
        .forEach((t) => t.stop());
      owner.captures.delete(payload.captureId);
      return { stopped: true };
    }
    if (operation === 'rtc.connect' || operation === 'rtc.acceptPeer') {
      const stream = payload.captureId ? owner.captures.get(payload.captureId) : undefined;
      if (payload.captureId && !stream) throw Error('采集来源不存在或不属于本组件');
      const onStream = (s: MediaStream) => {
        if (!root.isConnected) return;
        const v = videoSlot(root, payload);
        v.srcObject = s;
        void v.play().catch(() => {});
      };
      const peer =
        operation === 'rtc.connect'
          ? await transport.openPeer(payload.target, payload.kind || 'video', stream, onStream)
          : await transport.acceptPeer(payload.callId, stream, onStream);
      if (mediaOwners.get(root) !== owner) {
        await peer.close();
        throw Error('组件已关闭');
      }
      peer.connection.addEventListener('connectionstatechange', () => {
        const s = peer.connection.connectionState;
        if (['connected', 'disconnected', 'failed'].includes(s))
          root.dispatchEvent(
            new CustomEvent('openclass-network-event', {
              detail: {
                namespace: 'openclass.transport.v1',
                sessionId: state.id,
                id: randomId(),
                time: Date.now(),
                type: s === 'failed' ? 'rtc.error' : 'rtc.' + s,
                callId: peer.id,
              },
            }),
          );
      });
      owner.peers.set(peer.id, peer);
      return { callId: peer.id };
    }
    if (operation === 'rtc.closePeer') {
      await owner.peers.get(payload.callId)?.close();
      owner.peers.delete(payload.callId);
      return { closed: true };
    }
    if (operation === 'stream.recordStart') {
      const stream = owner.captures.get(payload.captureId);
      if (!stream) throw Error('采集来源不存在');
      const record = await transport.record(stream, {
        name: payload.name,
        mime: payload.mime,
        channel: payload.channel,
        recipients: payload.recipients,
        onError: (e: unknown) => status(String(e)),
      });
      owner.records.set(record.id, record);
      return { fileId: record.id };
    }
    if (operation === 'stream.recordStop') {
      const record = owner.records.get(payload.fileId);
      if (!record) throw Error('录制来源不存在');
      const result = await record.stop();
      owner.records.delete(payload.fileId);
      return result;
    }
    if (operation === 'stream.play') {
      const video = videoSlot(root, payload);
      video.muted = !!payload.muted;
      const player = await transport.playStream(payload.fileId, video, { autoplay: true });
      player.ready.catch((e) => status(String(e)));
      const playbackId = randomId();
      owner.players.set(playbackId, player);
      return { playbackId };
    }
    if (operation === 'stream.stop') {
      owner.players.get(payload.playbackId)?.stop();
      owner.players.delete(payload.playbackId);
      return { stopped: true };
    }
    throw Error('未知宿主媒体操作');
  }
  document.addEventListener('openclass-html-ai-ask', ((event: CustomEvent) => {
    const root = event.target as HTMLElement;
    const widget = root.closest<HTMLElement>('[data-teaching-widget]');
    if (!widget || !JSON.parse(widget.dataset.teachingWidget!).widget.networkCapabilities?.includes('network.aiAsk.v1')) return;
    event.preventDefault();
    const {payload,reply} = event.detail;
    if (!state.active || !token) return reply(undefined, '请先连接教师课堂服务并开启课堂');
    void request('ai.componentAsk', payload).then(r => reply(r), e => reply(undefined,String(e)));
  }) as EventListener);
  const viewNotice=document.createElement('aside');
  viewNotice.hidden=true;
  viewNotice.dataset.noShare='true';
  viewNotice.setAttribute('aria-label','学生页发布状态');
  viewNotice.style.cssText='position:fixed;bottom:4rem;right:1rem;max-width:min(34rem,85vw);z-index:2147483646;background:#fff;color:#172f51;padding:.65rem;border:1px solid #7186a3;border-radius:8px;font:16px/1.5 system-ui';
  const viewText=document.createElement('span'),dismiss=document.createElement('button');
  viewText.setAttribute('role','status');dismiss.type='button';dismiss.textContent='关闭提示';dismiss.onclick=()=>{viewNotice.hidden=true;};
  viewNotice.append(viewText,' ',dismiss);document.body.append(viewNotice);
  const reportView=(text:string)=>{viewText.textContent=text;viewNotice.hidden=false;status(text);};
  let lastPublication=0;
  document.addEventListener('openclass-network-request', ((event: CustomEvent) => {
    const root = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-component],[data-teaching-widget]',
    );
    const d = event.detail;
    if (!root || !d || typeof d.resolve !== 'function' || typeof d.reject !== 'function') return;
    event.stopPropagation();
    const publish=d.operation==='activity.publish',setView=d.operation==='activity.setView';
    const ticket=publish||setView?++lastPublication:0;
    const id=d.payload?.id, label=typeof id==='string'?id.slice(0,80):'未指定活动';
    let mayRead=false;
    const failed=async(error:unknown)=>{
      if(!publish&&!setView){d.reject(error);return;}
      let message=(publish?'活动建立未获确认':'自定义学生页发布未成功')+'（'+label+'）：'+String(error);
      if(setView){
        let current='未能确认服务端当前使用的学生页';
        if(mayRead&&typeof id==='string'&&/^[-\w.]{1,80}$/.test(id)){
          try{
            const snapshot=await transport.request('activity.read',{id});
            current=snapshot.studentView?.version?'活动已建立，服务端当前使用已发布的自定义页（版本 '+snapshot.studentView.version+'）':'活动已建立，当前使用默认表单';
          }catch{/* A lost connection cannot establish fallback or the active version. */}
        }
        message+='。'+current;
      }
      if(ticket===lastPublication)reportView(message);
      d.reject(Error(message));
    };
    try {
      const config = root.dataset.teachingWidget
        ? JSON.parse(root.dataset.teachingWidget).widget
        : JSON.parse(root.dataset.component!).definition;
      const permissions = config.requiredCapabilities ?? config.networkCapabilities ?? [];
      if (!permissions.includes(capability(d.operation))) throw Error('组件未声明所需联网能力');
      if (!state.active) throw Error('请先连接课堂服务并开启课堂');
      mayRead=true;
      if(setView&&d.viewProblem)throw Error('[VIEW_PARAMETERS_INVALID] '+d.viewProblem);
      if (['slides.start','slides.stop','slides.list'].includes(d.operation)) {
        void slideProjection.run(root,d.operation,d.payload??{}).then(result=>{if(d.operation!=='slides.list'){const message=d.operation==='slides.start'?'已向学生投射课件页':'已结束课件页投射';status(message);const notice=document.getElementById('status');if(notice)notice.textContent=message;}d.resolve(result);},d.reject);
      } else if (
        [
          'rtc.captureStart',
          'rtc.captureStop',
          'rtc.connect',
          'rtc.acceptPeer',
          'rtc.closePeer',
          'stream.recordStart',
          'stream.recordStop',
          'stream.play',
          'stream.stop',
        ].includes(d.operation)
      ) {
        void mediaOperation(root, d.operation, d.payload ?? {}).then(d.resolve, d.reject);
      } else if (d.operation === 'file.pickAndUpload') {
        if (!navigator.userActivation.isActive) throw Error('选择文件必须由用户点击触发');
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = String(d.payload?.accept ?? '').slice(0, 256);
        input.oncancel = () => d.resolve({ cancelled: true });
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return d.resolve({ cancelled: true });
          void transport
            .upload(file, { channel: d.payload?.channel, recipients: d.payload?.recipients })
            .then(d.resolve, d.reject);
        };
        input.click();
      } else void transport.request(d.operation, d.payload).then((result:any)=>{
        // Older imported components may not have a collection/studentTask declaration.
        // Associate successful task operations with their real originating slide.
        const match=/^(activity|photoWall|liveWall|stickyWall|scratch)\.(publish|setView|configure|read|list|open)$/.exec(d.operation);
        const slideId=root.closest<HTMLElement>('.scene')?.dataset.slide;
        const id=d.payload?.id;
        if(match&&slideId&&typeof id==='string'&&/^[-\w.]{1,80}$/.test(id)){
          const key=slideId+':'+match[1]+':'+id;
          dynamicStudentTasks.set(key,{slideId,type:match[1],id});
          void syncStudentPage();
        }
        if(ticket&&ticket===lastPublication){
          if(setView)reportView('自定义学生页已发布（'+label+'）');
          else reportView('活动已建立（'+label+'），当前使用'+(result?.studentView?'已发布的自定义学生页':'默认表单'));
        }
        d.resolve(result);
      }, failed);
    } catch (error) {
      void failed(error);
    }
  }) as EventListener);
  let stopTransportEvents: (() => void) | undefined;
  let transportSession = '';
  let chartReadBusy = false, chartReadAgain = false;
  async function updateActivityCharts() {
    const roots = Array.from(document.querySelectorAll<HTMLElement>('[data-chart-activity]'));
    if (!roots.length) return;
    if (chartReadBusy) { chartReadAgain = true; return; }
    chartReadBusy = true;
    try {
      const session = state.id;
      await Promise.all([...new Set(roots.map(root=>root.dataset.chartActivity!))].map(async id=>{
        let activity;
        if (state.active) {
          try { activity = await transport.request('activity.read', {id}); } catch {}
        }
        if (session !== state.id) return;
        for (const root of roots.filter(root=>root.dataset.chartActivity===id))
          root.dispatchEvent(new CustomEvent('openclass-chart-counts',{detail:activity && {fields:activity.fields,counts:activity.counts}}));
      }));
    } finally {
      chartReadBusy = false;
      if (chartReadAgain) { chartReadAgain = false; void updateActivityCharts(); }
    }
  }
  function syncTransportEvents() {
    if (!state.active) for (const root of [...mediaOwners.keys()]) stopMedia(root);
    if (transportSession !== (state.id ?? '')) {
      stopTransportEvents?.();
      stopTransportEvents = undefined;
      transportSession = state.id ?? '';
    }
    if (!state.active) {
      stopTransportEvents?.();
      stopTransportEvents = undefined;
      return;
    }
    if (stopTransportEvents) return;
    stopTransportEvents = transport.subscribe((event) => {
      if(['activity.started','activity.changed','activity.ended','activity.submitted'].includes(event.type)) void updateActivityCharts();
      document
        .querySelectorAll<HTMLElement>('[data-component],[data-teaching-widget]')
        .forEach((root) => {
          const config = root.dataset.teachingWidget
            ? JSON.parse(root.dataset.teachingWidget).widget
            : JSON.parse(root.dataset.component!).definition;
          const caps = config.requiredCapabilities ?? config.networkCapabilities ?? [];
          const required = /^scratch\./.test(event.type) ? 'network.scratch.v1' : /^(activity|group|participant)\./.test(event.type)
            ? 'network.activities.v1'
            : event.type.startsWith('rtc.')
              ? 'network.rtc.v1'
              : event.type.startsWith('stream.')
                ? 'network.streams.v1'
                : 'network.files.v1';
          if (caps.includes(required))
            root.dispatchEvent(new CustomEvent('openclass-network-event', { detail: event }));
        });
    });
  }
  let currentSession = '',
    currentLink = '',
    connectionError = '';
  const chats = new Map<HTMLElement, { input: HTMLTextAreaElement; update: () => void }>();
  function mountChats() {
    for (const [root] of chats) if (!root.isConnected) chats.delete(root);
    document.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
      if (chats.has(root)) return;
      const config = JSON.parse(root.dataset.component!);
      if (!config.definition.requiredCapabilities?.includes('network.chat.v1')) return;
      const part = (id: string) => root.querySelector<HTMLElement>(`[data-local="${id}"]`);
      const messages = part('messages'),
        inputHost = part('input'),
        sendHost = part('send'),
        connectHost = part('connect'),
        connection = part('connection');
      if (!messages || !inputHost || !sendHost || !connectHost || !connection) return;
      root.dataset.networkChat = 'true';
      // Replace content only; retain the editable part's position, size and appearance.
      const inheritText = (host: HTMLElement) => {
        const style = getComputedStyle(host.querySelector('span, p') ?? host);
        return { font: style.font, color: style.color, textAlign: style.textAlign as 'left' };
      };
      const replace = (host: HTMLElement, node: Node) => {
        const media = Array.from(host.children).filter((n) => n.hasAttribute('data-skin-media'));
        host.replaceChildren(...media, node);
      };
      const input = document.createElement('textarea');
      Object.assign(input.style, inheritText(inputHost), {
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        resize: 'none',
        background: 'transparent',
        border: '0',
        borderRadius: 'inherit',
      });
      input.placeholder = inputHost.textContent || '输入教师消息';
      input.maxLength = 4000;
      input.setAttribute('aria-label', '聊天室教师消息');
      replace(inputHost, input);
      const control = (host: HTMLElement, label: string) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = host.textContent || label;
        b.setAttribute('aria-label', label);
        Object.assign(b.style, inheritText(host), {
          width: '100%',
          height: '100%',
          background: 'transparent',
          border: '0',
          borderRadius: 'inherit',
          cursor: 'pointer',
        });
        replace(host, b);
        return b;
      };
      const send = control(sendHost, '聊天室发送消息'),
        connect = control(connectHost, '聊天室连接与二维码');
      connect.onclick = () => {
        if (!panel.open) panel.showModal();
        void refresh();
      };
      let sendError = '';
      send.onclick = async () => {
        const text = input.value.trim();
        if (!state.active || !text || busy) return;
        sendError = '';
        setBusy(true);
        updateChats();
        try {
          render(await request('message', { text }));
          input.value = '';
          status('消息已发送');
        } catch (e) {
          sendError = '发送失败，请重试：' + String(e);
        } finally {
          setBusy(false);
          updateChats();
        }
      };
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
      Object.assign(messages.style, inheritText(messages), {
        overflow: 'auto',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
      });
      let signature = '';
      chats.set(root, {
        input,
        update: () => {
          input.disabled = !state.active;
          send.disabled = !state.active || busy;
          const statusText = document.createElement('span');
          statusText.textContent =
            sendError ||
            connectionError ||
            (state.active
              ? `课堂进行中 · ${state.participants?.filter((p) => p.online).length ?? 0} 人在线`
              : '尚未开启课堂，请点击连接 / 二维码');
          replace(connection, statusText);
          // Never project private teacher messages on the classroom canvas.
          const visible = (state.active ? (state.messages ?? []) : []).filter(
            (m) => !m.recipientId,
          );
          const next = JSON.stringify(visible);
          if (signature === next) return;
          signature = next;
          const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 40;
          const rows = document.createElement('div');
          rows.replaceChildren(
            ...visible.map((m) => {
              const row = document.createElement('div');
              row.style.padding = '6px 0';
              row.textContent =
                m.type === 'participant.joined'
                  ? `${m.name} 加入课堂`
                  : m.type === 'teacher.message'
                    ? `教师：${m.text}`
                    : `${m.name}：${m.text}`;
              return row;
            }),
          );
          if (!visible.length) rows.textContent = '暂无消息';
          replace(messages, rows);
          if (atBottom) messages.scrollTop = messages.scrollHeight;
        },
      });
    });
  }
  const dynamicStudentTasks=new Map<string,{slideId:string;type:string;id:string}>();
  let pageSyncBusy:Promise<void>|undefined, pageSyncSignature = '';
  async function syncStudentPage():Promise<void> {
    if (!state.active || !endpoint || !token) return;
    if(pageSyncBusy){await pageSyncBusy;return syncStudentPage();}
    const scene = document.querySelector<HTMLElement>('.scene:not([hidden])');
    const tasks: {type:string;id:string}[] = [];
    for (const root of scene?.querySelectorAll<HTMLElement>('[data-component]') || []) {
      const c = JSON.parse(root.dataset.component!);
      const values = {...Object.fromEntries(c.definition.parameters.map((p:any)=>[p.key,p.default])),...c.values};
      const task = c.studentTask ?? c.collection;
      let type = task?.source, parameter = task?.idParameter;
      if(c.definition.requiredCapabilities?.includes('network.htmlProjection.v1')){type='activity';parameter='activityId';}
      // Live streams are not a downloadable collection, but still have a student task.
      if (c.definition.requiredCapabilities?.includes('network.liveWall.v1')) {type='liveWall';parameter='wallId';}
      const id = type === 'chat' ? 'classroom' : values[parameter];
      if(type && typeof id==='string' && /^[-\w.]{1,80}$/.test(id) && !tasks.some(t=>t.type===type&&t.id===id))tasks.push({type,id});
    }
    for(const root of scene?.querySelectorAll<HTMLElement>('[data-component],[data-teaching-widget]')||[]){
      if(!slideProjection.permitted(root))continue;
      const id=slideProjection.id(root);
      if(!tasks.some(t=>t.type==='activity'&&t.id===id))tasks.push({type:'activity',id});
    }
    for(const t of dynamicStudentTasks.values())if(t.slideId===scene?.dataset.slide&&!tasks.some(x=>x.type===t.type&&x.id===t.id))tasks.push({type:t.type,id:t.id});
    const payload = {slideId:scene?.dataset.slide || '',title:scene?.getAttribute('aria-label') || '',tasks};
    const signature = state.id + JSON.stringify(payload);
    if (signature === pageSyncSignature) return;
    const pending=request('presentation.update',payload).then(()=>{pageSyncSignature=signature;}).catch(e=>{status('学生任务同步失败：'+String(e));});
    pageSyncBusy=pending;
    try{await pending;}finally{if(pageSyncBusy===pending)pageSyncBusy=undefined;}
  }
  function updateChats() {
    void syncStudentPage();
    scratchTasks.update(state.active ? (state.id ?? '') : '');
    stickyWalls.update(state.active ? (state.id ?? '') : '');
    aiChats.update(Boolean(endpoint&&token));
    collections.update(state.active ? (state.id ?? '') : '');
    photoWalls.update(state.active ? (state.id ?? '') : '');
    liveWalls.update(state.active ? (state.id ?? '') : '');
    screenViews.update(state.active ? (state.id ?? '') : '');
    flows.update(state.active ? (state.id ?? '') : '');
    projections.update(state.active ? (state.id ?? '') : '');
    mountChats();
    for (const chat of chats.values()) chat.update();
  }
  function displayQR() {
    const url = q<HTMLSelectElement>('address').value;
    const link = state.joinLinks?.find((item) => item.url === url);
    if (!link) return;
    q<HTMLImageElement>('qr').src = link.qr;
    q('join-url').textContent = link.url;
    currentLink = link.url;
    q('address-note').textContent =
      new URL(url).hostname === '127.0.0.1'
        ? '此地址仅供本机测试，其他设备无法通过它加入。请改选局域网地址。'
        : '请让学生连接可与教师电脑互访的同一局域网；如有多张网卡，请选择课堂使用的地址。';
  }
  function render(next: State) {
    if(next.id!==state.id)dynamicStudentTasks.clear();
    state = next;
    connectionError = '';
    syncTransportEvents();
    void updateActivityCharts();
    if (!state.active) for (const chat of chats.values()) chat.input.value = '';
    updateChats();
    q('session').hidden = !state.active;
    q('title-wrap').hidden = state.active;
    q('start').hidden = state.active;
    q('stop').hidden = !state.active;
    q('stop').textContent = state.traceClosePending ? '重试确认关闭' : state.traceClosed ? '分组已冻结' : state.traceBound ? '关闭课堂并冻结分组' : '结束课堂';
    q<HTMLButtonElement>('stop').disabled = !!state.traceClosed && !state.traceClosePending;
    q('lifecycle').textContent = state.traceBound ? '关闭课堂只冻结分组，不上传答案。教师或学生仍可手动交给学迹；退出服务器才会清理未确认的临时记录。' : '关闭此面板不会结束课堂。结束课堂或退出本机服务将清空本次临时记录。';
    q('pair').hidden = true;
    q('connected').hidden = false;
    if (!state.active) {
      currentSession = '';
      return;
    }
    q('session-title').textContent = `${state.title} · 课堂码 ${state.code}`;
    const signature = JSON.stringify(state.joinLinks?.map((x) => x.url));
    if (signature !== currentSession) {
      currentSession = signature;
      const select = q<HTMLSelectElement>('address');
      select.replaceChildren(
        ...(state.joinLinks ?? []).map((link) => new Option(link.url.split('#')[0], link.url)),
      );
      select.value =
        state.joinLinks?.find((link) => new URL(link.url).hostname !== '127.0.0.1')?.url ||
        state.joinLinks?.[0]?.url ||
        '';
      displayQR();
    }
    const participants = state.participants ?? [];
    q('participant-count').textContent = `参与者（${participants.length}）`;
    q('participants').replaceChildren(
      ...participants.map((p) => {
        const li = document.createElement('li');
        li.textContent = `${p.name} · ${p.online ? '在线' : '连接中断'}`;
        return li;
      }),
    );
    const recipient = q<HTMLSelectElement>('recipient'),
      previous = recipient.value;
    recipient.replaceChildren(
      new Option('全体学生', ''),
      ...participants.map((p) => new Option(p.name, p.id)),
    );
    recipient.value = participants.some((p) => p.id === previous) ? previous : '';
    q('messages').replaceChildren(
      ...(state.messages ?? []).map((m) => {
        const li = document.createElement('li');
        li.textContent =
          m.type === 'participant.joined'
            ? `${m.name} 加入课堂`
            : m.type === 'teacher.message'
              ? `教师${m.recipientId ? '（私信）' : '（全体）'}：${m.text}`
              : `${m.name}：${m.text}`;
        return li;
      }),
    );
  }
  async function refresh() {
    liveWalls.update(state.active ? (state.id ?? '') : '');
    screenViews.update(state.active ? (state.id ?? '') : '');
    projections.update(state.active ? (state.id ?? '') : '');
    updateChats();
    if (
      !endpoint ||
      !token ||
      polling ||
      busy
    )
      return;
    polling = true;
    try {
      render(await request('status'));
      status('已连接本机课堂服务');
    } catch (e) {
      connectionError = '连接中断，请检查课堂服务是否运行';
      updateChats();
      status(connectionError + String(e));
    } finally {
      polling = false;
    }
  }
  async function action(operation: string, input?: unknown) {
    if (busy) return;
    setBusy(true);
    try {
      render(await request(operation, input));
      status('操作成功');
      if (operation === 'message') q<HTMLTextAreaElement>('message').value = '';
    } catch (e) {
      status(String(e));
    } finally {
      setBusy(false);
    }
  }
  button.onclick = (e) => {
    e.stopPropagation();
    panel.showModal();
    void refresh();
  };
  q('close').onclick = () => panel.close();
  // Do not let dialog interactions advance the slide or trigger its object animations.
  for (const name of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup'])
    panel.addEventListener(name, (e) => e.stopPropagation());
  q('connect').onclick = async () => {
    const pairing = q<HTMLInputElement>('pair-code')
      .value.trim()
      .match(/^(\d{1,5}):([a-f0-9]{64})$/);
    if (!pairing || +pairing[1] < 1 || +pairing[1] > 65535)
      return status('请粘贴课堂服务窗口提供的完整教师连接码。');
    endpoint = `http://127.0.0.1:${pairing[1]}/control`;
    token = pairing[2];
    setBusy(true);
    try {
      render(await request('status'));
      q<HTMLInputElement>('pair-code').value = '';
      status('已连接，可开启课堂');
    } catch (e) {
      endpoint = '';
      token = '';
      status('无法连接，请先开启独立课堂服务，并允许浏览器访问本机网络。' + String(e));
    } finally {
      setBusy(false);
    }
  };
  q('address').onchange = displayQR;
  q('copy').onclick = () => void copyText(currentLink)
    .then(()=>status('学生链接已复制'))
    .catch(e=>status('复制失败：'+String(e)+'；可选中二维码下方链接后按 Ctrl+C。'));
  q('start').onclick = () => void action('start', { title: q<HTMLInputElement>('title').value });
  q('stop').onclick = () => {
    if (confirm(state.traceBound ? '关闭课堂将冻结当前分组，不自动上传答案。学生连接和手动提交入口会保留，是否继续？' : '结束课堂会断开学生连接并清空本次记录，是否继续？')) void action('stop');
  };
  q('send').onclick = () =>
    void action('message', {
      text: q<HTMLTextAreaElement>('message').value,
      recipientId: q<HTMLSelectElement>('recipient').value,
    });
  updateChats();
  const pageObserver = new MutationObserver(() => { void syncStudentPage(); void refresh(); });
  for (const scene of document.querySelectorAll('.scene')) pageObserver.observe(scene,{attributes:true,attributeFilter:['hidden']});
  setInterval(refresh, 2500);
}
export const classroomScript = `(${installClassroom.toString()})(${createClassroomTransport.toString() },${transportCapability.toString()},${createPhotoWallRuntime.toString()},${createLiveWallRuntime.toString()},${createWallViewer.toString()},${createScratchRuntime.toString()},${createScratchWorkspace.toString()},${createStickyWallRuntime.toString()},${createStickyWallUI.toString()},${createCollectionUI.toString()},${createComponentCollections.toString()},${createAIChatRuntime.toString()},${createChatPresentation.toString()},${createScreenViewRuntime.toString()},${createFlowRuntime.toString()},${JSON.stringify(flowPageRuntimeSource).replace(/</g,'\\u003c')},${createSlideProjection.toString()},${createHtmlProjectionRuntime.toString()},${projectionDocument.toString()},${copyPlainText.toString()},${JSON.stringify(hiddenScrollbarStyle)});`;
export const classroomCSS = `
#classroom-dialog [hidden]{display:none!important}
#classroom-dialog{width:min(760px,94vw);height:min(800px,90vh);padding:0;border:1px solid #aab9ca;border-radius:12px;color:#23354b;background:white;font:16px/1.5 system-ui,sans-serif;box-sizing:border-box}
#classroom-dialog[open]{display:flex;flex-direction:column}#classroom-dialog::backdrop{background:#0007}
#classroom-dialog header,#classroom-dialog footer{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;flex-shrink:0;background:#f4f7fb}
#classroom-dialog h2{margin:0;font-size:21px}#classroom-dialog [data-close]{font-size:26px;min-width:44px;min-height:44px}
#classroom-dialog .classroom-body{padding:16px 24px;overflow:auto;min-height:0;flex:1}#classroom-dialog label{display:block;margin:12px 0}
#classroom-dialog input,#classroom-dialog textarea,#classroom-dialog select{display:block;box-sizing:border-box;width:100%;font:inherit;padding:8px;margin-top:5px}
#classroom-dialog button{font:inherit;cursor:pointer;padding:8px 14px;border:1px solid #b4c6dd;background:#edf4ff;border-radius:6px;color:#234d82}
#classroom-dialog button:disabled{opacity:.5}#classroom-dialog figure{text-align:center;margin:16px 0}#classroom-dialog [data-qr]{max-width:100%;height:auto;background:white;image-rendering:pixelated}
#classroom-dialog li,#classroom-dialog [data-join-url]{white-space:pre-wrap;overflow-wrap:anywhere}
`;
