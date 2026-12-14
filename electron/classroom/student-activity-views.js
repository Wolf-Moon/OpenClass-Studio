function createComponentCapture() {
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

// Sandboxed component-authored student views. Credentials stay in this parent page.
// Convert short browser recordings to 16 kHz mono PCM for speech services.
async function speechWav(file){
  const decoder=new AudioContext();
  let decoded;
  try{decoded=await decoder.decodeAudioData(await file.arrayBuffer());}finally{await decoder.close();}
  if(decoded.duration>120)throw Error('请使用两分钟以内的录音');
  const count=Math.max(1,Math.ceil(decoded.duration*16000));
  const renderer=new OfflineAudioContext(1,count,16000),source=renderer.createBufferSource();
  source.buffer=decoded;source.connect(renderer.destination);source.start();
  const samples=(await renderer.startRendering()).getChannelData(0);
  const bytes=new ArrayBuffer(44+count*2),view=new DataView(bytes);
  const tag=(at,str)=>{for(let i=0;i<str.length;i++)view.setUint8(at+i,str.charCodeAt(i));};
  tag(0,'RIFF');view.setUint32(4,36+count*2,true);tag(8,'WAVE');tag(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  tag(36,'data');view.setUint32(40,count*2,true);
  for(let i=0;i<count;i++)view.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  return new File([bytes],'小组录音.wav',{type:'audio/wav'});
}
function installStudentActivitySDK(token) {
  const pending = new Map(), listeners = new Set();
  let sequence = 0;
  function request(type, payload = {}) {
    return new Promise((resolve, reject) => {
      const id = String(++sequence);
      const upload = type === 'ai.upload' || (type === 'capture' && payload.command === 'upload');
      const timer = setTimeout(() => { pending.delete(id); reject(Error('宿主响应超时')); }, upload ? 60000 : 10000);
      pending.set(id, { resolve, reject, timer });
      parent.postMessage({ channel:'openclass.student.v1', token, id, type, payload }, '*');
    });
  }
  window.OpenClass = { request, on(listener) {
    if (typeof listener !== 'function') throw TypeError('请提供事件处理函数');
    if (listeners.has(listener)) return () => {};
    listeners.add(listener);
    if (listeners.size === 1) void request('subscribe',{ enabled:true }).catch(console.warn);
    return () => {
      if (listeners.delete(listener) && !listeners.size) void request('subscribe',{enabled:false}).catch(console.warn);
    };
  }};
  addEventListener('message', e => {
    const m = e.data;
    if (e.source !== parent || m?.channel !== 'openclass.student.v1') return;
    if (m.event) {
      for (const fn of listeners) { try { fn(m.event); } catch(error) { console.warn(error); } }
      return;
    }
    const p = pending.get(m.id);
    if (!p) return;
    clearTimeout(p.timer); pending.delete(m.id);
    if (m.error) p.reject(Error(m.error)); else p.resolve(m.result);
  });
  addEventListener('load', () => {
    let last = 0;
    const resize = () => {
      const height = Math.ceil(document.body.scrollHeight) + 16;
      if (height !== last) { last = height; request('resize',{height}).catch(()=>{}); }
    };
    new ResizeObserver(resize).observe(document.body); resize();
  });
}
function createActivityViews(request, root) {
  const mounted = new Map();
  let watchKey = '', controller;
  function dispatch(id, event) {
    const item = mounted.get(id);
    if (item?.active && item.subscribed)
      item.frame.contentWindow?.postMessage({channel:'openclass.student.v1',event},'*');
  }
  function syncWatch() {
    const ids = [...mounted].filter(([,v])=>v.active && v.subscribed).map(([id])=>id).sort();
    const key = ids.join('/');
    if (key === watchKey) return;
    watchKey = key;
    controller?.abort();
    if (!ids.length) return;
    controller = new AbortController();
    const signal = controller.signal;
    void (async () => {
      let after;
      while (!signal.aborted) {
        const attempt = new AbortController();
        const abort = () => attempt.abort();
        signal.addEventListener('abort',abort,{once:true});
        const timeout = setTimeout(abort,30000);
        try {
          const batch = await request('activity-events',{ids,after},attempt.signal);
          if (signal.aborted) return;
          after = batch.cursor;
          if (batch.reset) for (const activityId of ids) dispatch(activityId,{type:'events.reset',activityId});
          for (const event of batch.events) dispatch(event.activityId,event);
        } catch {
          if (signal.aborted) return;
          await new Promise(resolve=>setTimeout(resolve,2000));
        } finally {
          clearTimeout(timeout);
          signal.removeEventListener('abort',abort);
        }
      }
    })();
  }
  function dispose(id) {
    const item = mounted.get(id);
    if (!item) return;
    window.removeEventListener('message', item.listener);
    item.active=false;
    item.download?.abort();
    item.uploadedData=undefined;
    item.capture?.dispose();
    item.section.remove();
    item.reconnect?.remove();
    mounted.delete(id);
    syncWatch();
  }
  async function update(activities, identity) {
    const loads=[];
    activities=activities.filter(a=>a.studentView?.presentation!=='popup'||a.status==='open');
    const allowed = new Set(activities.filter((a) => a.studentView).map((a) => a.id));
    for (const [id, item] of mounted) {
      if(item.popup&&!allowed.has(id)){dispose(id);continue;}
      item.section.hidden = !allowed.has(id);
      item.active = allowed.has(id);
      if (item.active && item.group !== identity?.groupId)
        dispatch(id,{type:'activity.audienceChanged',activityId:id});
      item.group = identity?.groupId;
      if(!item.active){item.capture?.dispose();item.uploadedData=undefined;}
    }
    syncWatch();
    for (const a of activities.filter((a) => a.studentView)) {
      let item = mounted.get(a.id);
      const version = a.studentView.version;
      if (item && item.version === version) continue;
      if (item) dispose(a.id);
      const popup=a.studentView.presentation==='popup';
      let frame = document.createElement('iframe');
      const section = document.createElement(popup?'dialog':'section'),
        heading = document.createElement('h2'),
        notice = document.createElement('p');
      heading.textContent = a.title;
      notice.textContent = '正在加载活动…';
      frame.title = a.title;
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.style.cssText =
        'width:100%;height:min(850px,85vh);min-height:560px;border:1px solid #ccd7e7;border-radius:12px;background:white';
      section.append(heading, notice, frame);
      let reconnect;
      if(popup){
        const borderless=!!a.studentView.borderless;
        frame.setAttribute('allow','autoplay');
        section.setAttribute('aria-label','教师投射：'+a.title);
        section.style.cssText='width:96vw;max-width:1400px;height:92dvh;max-height:96dvh;padding:12px;box-sizing:border-box;border:1px solid #9aabc0;border-radius:12px;background:white;overflow:hidden';
        heading.style.cssText='font:600 18px sans-serif;margin:0 48px 10px 0';
        frame.style.cssText='display:block;width:100%;height:calc(100% - 48px);min-height:0;border:0;background:white';
        frame.setAttribute('scrolling','yes');
        if(borderless){
          heading.remove();section.style.padding='0';section.style.border='0';
          frame.style.height='100%';
          section.addEventListener('click',e=>{
            const r=section.getBoundingClientRect();
            if(e.target===section&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))section.close();
          });
        }else{
          const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭投射网页');close.style.cssText='position:absolute;right:8px;top:4px;min-width:44px;min-height:44px;font-size:28px';close.onclick=()=>section.close();section.append(close);
        }
        reconnect=document.createElement('button');reconnect.type='button';
        reconnect.textContent='重新连接投射：'+a.title;
        reconnect.title='重新加载教师当前投射的网页，网页内未保存的操作可能重置';
        reconnect.onclick=async()=>{
          if(mounted.get(a.id)!==item||!item.active)return;
          if(item.loading){
            if(!section.open)window.OpenClassPopups.showModal(section);
            return;
          }
          reconnect.disabled=true;
          try{
            if(!item.document){
              if(!section.open)window.OpenClassPopups.showModal(section);
              await loadView();
              return;
            }
            const current=await request('transfer',{operation:'activity.read',payload:{id:a.id}});
            if(mounted.get(a.id)!==item||!item.active)return;
            if(current.status!=='open'||current.studentView?.version!==version){dispose(a.id);return;}
            const replacement=document.createElement('iframe');
            for(const attribute of ['title','sandbox','allow','scrolling','style']){
              const value=frame.getAttribute(attribute);
              if(value!==null)replacement.setAttribute(attribute,value);
            }
            replacement.srcdoc=item.document;
            frame.replaceWith(replacement);
            frame=replacement;
            item.frame=replacement;
            if(!section.open)window.OpenClassPopups.showModal(section);
          }catch(e){
            reconnect.textContent='重新连接失败，点击重试：'+(e.message||'请检查网络');
          }finally{reconnect.disabled=false;}
        };
        root.insertBefore(reconnect,root.querySelector(':scope > #photo-section'));
      }
      root.insertBefore(section, root.querySelector(':scope > #photo-section'));
      const random = new Uint8Array(24);
      crypto.getRandomValues(random);
      const token = Array.from(random, (x) => x.toString(16).padStart(2, '0')).join('');
      item = { version, section, frame, popup, reconnect, active: true, listener: null, capture:createComponentCapture() };
      mounted.set(a.id, item);
      const reply = (id, result, error) =>
        frame.contentWindow?.postMessage(
          { channel: 'openclass.student.v1', id, result, error },
          '*',
        );
      let pending = 0,
        last = performance.now(),
        calls = 0;
      item.listener = async (event) => {
        const m = event.data;
        if (
          event.source !== frame.contentWindow ||
          m?.channel !== 'openclass.student.v1' ||
          m.token !== token ||
          typeof m.id !== 'string' ||
          m.id.length > 80
        )
          return;
        if (!item.active) {
          reply(m.id, null, '任务不在教师当前页');
          return;
        }
        if (performance.now() - last > 1000) {
          last = performance.now();
          calls = 0;
        }
        if (++calls > 30 || pending >= 8) {
          reply(m.id, null, '请求过于频繁');
          return;
        }
        pending++;
        try {
          let result;
          if (m.type === 'subscribe') {
            item.subscribed = m.payload?.enabled === true;
            syncWatch();
            reply(m.id,true);
            return;
          }
          if(m.type==='ai.upload'){
            let file=m.payload?.file;
            if(!(file instanceof Blob)||!file.size||file.size>4194304||! /^(image\/(png|jpeg|webp)|audio\/(wav|ogg|webm|mpeg|mp4))(;|$)/.test(file.type))throw Error('请选择 4 MiB 以内的图片或录音');
            const transfer=(operation,payload)=>request('transfer',{operation,payload});
            const activity=await transfer('activity.read',{id:a.id});
            if(activity.status!=='open'||!activity.aiAllowed.some(c=>file.type.startsWith('image/')?['vision','ocr'].includes(c):c==='asr'))throw Error('请教师先授权本活动使用该媒体');
            if(file.type.startsWith('audio/'))file=await speechWav(file);
            if(!item.active)throw Error('活动已离开');
            const f=await transfer('file.begin',{requestId:crypto.randomUUID?.()||token+'-'+(++calls)+'-'+Math.random(),name:file.name||'小组素材',mime:file.type,size:file.size,channel:activity.runId,recipients:['teacher']});
            try{
              for(let offset=0;offset<file.size;offset+=131072){
                if(!item.active)throw Error('活动已离开');
                const bytes=new Uint8Array(await file.slice(offset,offset+131072).arrayBuffer());
                let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
                await transfer('file.append',{id:f.id,offset,base64:btoa(raw)});
              }
              result=await transfer('file.finish',{id:f.id});
            }catch(e){await transfer('file.cancel',{id:f.id}).catch(()=>{});throw e;}
          }
          else if(m.type==='capture' && m.payload?.command==='upload') {
            const recording=await item.capture.invoke({command:'result'});
            if(recording.state!=='finished'||!recording.data)throw Error('请先停止录制并等待完成');
            if(item.uploadedData===recording.data) result=item.uploaded;
            else {
              if(item.uploading)throw Error('录制文件正在上传');
              item.uploading=true;let file;
              try {
                const comma=recording.data.indexOf(','),mime=recording.data.slice(5,comma).replace(/;base64$/,''),base64=recording.data.slice(comma+1);
                const extension=mime.startsWith('video/mp4')?'mp4':mime.startsWith('audio/mp4')?'m4a':mime.includes('/ogg')?'ogg':'webm';
                const bytes=atob(base64);const transfer=(operation,payload)=>request('transfer',{operation,payload});
                file=await transfer('file.begin',{requestId:crypto.randomUUID?.()||token+'-'+Date.now(),name:(identity?.groupName||identity?.name||'学生')+'-'+(typeof m.payload.name==='string'?m.payload.name.slice(0,40):'录制作品')+'.'+extension,mime,size:bytes.length,channel:a.id,recipients:['teacher']});
                for(let offset=0;offset<bytes.length;offset+=262144){if(!item.active)throw Error('任务已关闭，停止上传');await transfer('file.append',{id:file.id,offset,base64:btoa(bytes.slice(offset,offset+262144))});}
                result=await transfer('file.finish',{id:file.id});item.uploadedData=recording.data;item.uploaded=result;
              }catch(e){if(file)await request('transfer',{operation:'file.cancel',payload:{id:file.id}}).catch(()=>{});throw e;}finally{item.uploading=false;}
            }
          }
          else if(m.type==='capture')result=await item.capture.invoke(m.payload);
          else if (m.type === 'context')
            result = {
              role: 'student',
              parameters: item.parameters,
              identity: { name: identity?.name, groupName: identity?.groupName },
              assets: {},
            };
          else if (m.type === 'resize') {
            const height = Number(m.payload?.height);
            if (!Number.isFinite(height)) throw Error('界面高度无效');
            frame.style.height = Math.min(2400, Math.max(320, height)) + 'px';
            result = true;
          } else if (
            m.type === 'network' &&
            ['activity.read','activity.updatePublish','activity.updatesRead','activity.submit', 'activity.resourceRead','activity.aiStart','activity.aiList','activity.aiRead'].includes(m.payload?.operation)
          ) {
            if (m.payload.payload?.id !== a.id) throw Error('只能访问当前活动');
            result = await request('transfer', {
              operation: m.payload.operation,
              payload: { ...m.payload.payload, id: a.id },
            });
          } else throw Error('学生界面未开放此操作');
          reply(m.id, result);
        } catch (e) {
          reply(m.id, null, e.message || String(e));
        } finally {
          pending--;
        }
      };
      window.addEventListener('message', item.listener);
      if(popup)window.OpenClassPopups.showModal(section);
      async function loadView(){
        item.loading=true;
        item.download=new AbortController();
        notice.textContent = popup ? '正在接收教师投射的网页…' : '正在加载活动…';
        const label=notice.firstChild;
        const meter=document.createElement('progress');
        if(popup){
          meter.setAttribute('aria-label','本机投射下载进度');
          meter.style.cssText='display:block;width:min(90%,28rem);margin-top:.5rem';
          notice.append(meter);
        }
        const progress=(loaded,total)=>{
          if(mounted.get(a.id)!==item)return;
          const amount=(loaded/1048576).toFixed(1)+' MiB';
          if(total>0 && loaded<=total){
            meter.max=total;
            meter.value=loaded;
            label.textContent='正在接收投射网页 · '+Math.floor(100*loaded/total)+'%（'+amount+' / '+(total/1048576).toFixed(1)+' MiB）';
          }else{
            meter.removeAttribute('value');
            label.textContent='正在接收投射网页 · '+amount;
          }
        };
        try {
          const view = await request('transfer', {
            operation: 'activity.studentView',
            payload: { id: a.id },
          }, popup ? item.download.signal : undefined, popup ? progress : undefined);
          if (mounted.get(a.id) !== item) return;
          item.parameters = view.parameters;
          const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' ${popup?'data: blob:':''}; style-src 'unsafe-inline' ${popup?'data: blob:':''}; img-src data: blob:; media-src data: blob:; font-src data:; connect-src ${popup?'data: blob:':"'none'"}; frame-src ${popup?'data: blob:':"'none'"}; form-action 'none'; base-uri 'none'">`;
          const sdk = '<script>(' + installStudentActivitySDK.toString() + ')(' + JSON.stringify(token) + ');<\/script>';
          const {installActivitySnapshot}=await import('/activitySnapshot.js');
          if(mounted.get(a.id)!==item)return;
          const captureScript='<script>('+installActivitySnapshot.toString()+')();<'+ '/script>';
          const nestedCapture = popup && view.html.includes('data-projection-token=') ? '<script>window.ocProjectionSnapshotScript='+JSON.stringify(captureScript).replace(/</g,'\\u003c')+';<'+ '/script>' : '';
          const documentHtml = '<!doctype html><meta charset="utf-8">' + csp + nestedCapture + '<script>(' + installClassroomPopups.toString() + ')();<'+ '/script>' + (popup?'<meta name="viewport" content="width=device-width,initial-scale=1">':sdk) + view.html + (popup?'<style>html{overflow:auto!important}body{overflow:auto!important;max-height:none!important}iframe{max-width:100%}</style>':'') + captureScript; 
          frame.srcdoc=documentHtml;
          if(popup)item.document=documentHtml;
          notice.remove();
        } catch (e) {
          if(mounted.get(a.id)!==item)return;
          notice.textContent = '活动界面加载失败：' + e.message;
          if(popup){
            const retry=document.createElement('button');
            retry.textContent='重新接收';
            retry.onclick=()=>{if(!item.loading)void loadView();};
            notice.append(' ',retry);
          }else item.version = 'retry';
        } finally {
          item.loading=false;
        }
      }
      loads.push(loadView());
    }
    await Promise.all(loads);
  }
  return {
    update,
    clear() {
      for (const id of mounted.keys()) dispose(id);
    },
  };
}
