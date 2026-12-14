(() => {
  const $ = (id) => document.getElementById(id);
  const scannedCode = new URLSearchParams(location.hash.slice(1)).get('code');
  if (/^\d{6}$/.test(scannedCode || '')) {
    $('join').elements.code.value = scannedCode;
    $('status').textContent = '已从二维码读取课堂码，请填写名称后加入。';
  }
  let identity,
    credentials,
    pending,
    polling = false,
    leaving = false;
  try {
    credentials = JSON.parse(
      sessionStorage.getItem('openclass.classroom') || localStorage.getItem('openclass.classroom'),
    );
    if (credentials?.paused) credentials = undefined;
    if (credentials && scannedCode && credentials.classCode !== scannedCode)
      credentials = undefined;
  } catch {}
  function downloadView(headers, body, signal, onProgress) {
    return new Promise((resolve,reject)=>{
      const xhr = new XMLHttpRequest();
      let timer, stalled = false;
      const abort = () => xhr.abort();
      const resetTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(()=>{ stalled=true; abort(); },30000);
      };
      xhr.open('POST','/api/transfer');
      xhr.responseType='json';
      for(const [key,value] of Object.entries(headers)) xhr.setRequestHeader(key,value);
      xhr.onprogress = e => {
        resetTimer();
        onProgress(e.loaded,e.lengthComputable ? e.total : 0);
      };
      xhr.onload = () => {
        if (xhr.response === null) reject(Error('投射网页接收不完整，请重新连接'));
        else resolve({status:xhr.status, result:xhr.response});
      };
      xhr.onerror = () => reject(Error('下载投射网页时连接中断'));
      xhr.onabort = () => reject(Error(stalled ? '连续 30 秒未收到投射数据，请重新连接' : '已取消投射下载'));
      xhr.onloadend = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort',abort);
      };
      if(signal?.aborted){reject(Error('已取消投射下载'));return;}
      signal?.addEventListener('abort',abort,{once:true});
      resetTimer();
      xhr.send(body);
    });
  }
  async function request(route, data, signal, onProgress) {
    if(route==='transfer'&&data&&flowStamp)data={...data,flow:{...flowStamp}};
    const headers = {
        'Content-Type': 'application/json',
        ...(credentials ? { Authorization: 'Bearer ' + credentials.token } : {}),
    };
    const body = data ? JSON.stringify(data) : undefined;
    let status,result;
    if(onProgress){
      ({status,result} = await downloadView(headers,body,signal,onProgress));
    }else{
      const response = await fetch('/api/' + route, {
        method:data ? 'POST' : 'GET', headers, body, signal:signal ?? AbortSignal.timeout(10000),
      });
      status=response.status;
      result=await response.json();
    }
    if (status < 200 || status >= 300) {
      if (status === 401) {
        credentials = undefined;
        sessionStorage.removeItem('openclass.classroom');
        localStorage.removeItem('openclass.classroom');
        show();
      }
      throw Object.assign(Error(result.error), { status });
    }
    return result;
  }
  let scratchUI,
    scratchLoading = false;
  let traceKey='',tracePanel;
  function updateTrace(state){
    const key=JSON.stringify(state);if(key===traceKey)return;traceKey=key;
    if(!tracePanel){tracePanel=document.createElement('section');tracePanel.className='trace-panel';document.getElementById('activity').prepend(tracePanel);}
    tracePanel.replaceChildren();tracePanel.hidden=!state;if(!state)return;
    const h=document.createElement('h2'),status=document.createElement('p');h.textContent='交给学迹：'+state.title;status.textContent='截止：'+state.deadlineAt+(state.closed?' · 分组已冻结':'');tracePanel.append(h,status);
    const invoke=(operation,payload)=>request('transfer',{operation:'trace.'+operation,payload});
    const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}};tracePanel.append(b);};
    if(!state.closed){
      const select=document.createElement('select');select.add(new Option('请选择本组',''));for(const g of state.groups)select.add(new Option(g.number+' · '+g.name,g.id));select.value=state.groupId||'';tracePanel.append(select);
      const free=document.createElement('input');free.placeholder='无预设时填写组号（01 与 1 不同）';free.maxLength=30;if(state.groupMode==='free')tracePanel.append(free);
      button('确认本组',async()=>{await invoke('selectGroup',free.value?{number:free.value}:{targetId:select.value});traceKey='';await refresh();});
    }
    if(state.groupId)button('预览本组答案并提交',async()=>{
      const r=await invoke('preview',{}),box=document.createElement('div'),text=document.createElement('pre');text.textContent=r.entries.map(e=>e.title+'\n答案：'+e.answer+'\n选项：'+e.options.map(o=>o.id+' '+o.text).join('；')).join('\n')+'\n'+r.notice;box.append(text);tracePanel.append(box);
      const confirm=document.createElement('button');confirm.textContent='确认交给学迹';confirm.onclick=async()=>{confirm.disabled=true;try{await invoke('confirm',{confirmationId:r.confirmationId});status.textContent='已交给教师服务器保存并传输；如学迹未收到，请教师查看传输队列。';box.remove();}catch(e){status.textContent=e.message;confirm.disabled=false;}};const cancel=document.createElement('button');cancel.textContent='取消';cancel.onclick=()=>box.remove();box.append(confirm,cancel);
    });
  }
  let flowStamp=null, flowKey='';
  const flowUI=createFlowStudent(request,()=>void refresh(),()=>credentials?.token||'');
  const openedScratch = new Set();
  async function updateScratch(tasks) {
    tasks = tasks.filter((t) => t.starter);
    scratchUI?.setAvailable?.(tasks.map((t) => t.id));
    const existing = document.getElementById('scratch-tasks');
    if (existing) existing.hidden = !tasks.length;
    if (!tasks.length || scratchLoading) return;
    scratchLoading = true;
    try {
      if (!scratchUI) {
        const [{ createScratchWorkspace }, { createClassroomTransport }, {installActivitySnapshot}] = await Promise.all([
          import('/scratch-workspace.js'),
          import('/transport-sdk.js'),
          import('/activitySnapshot.js'),
        ]);
        scratchUI = createScratchWorkspace(
          createClassroomTransport((operation, payload) =>
            request('transfer', { operation, payload }),
          ),
          false,
          installActivitySnapshot,
        );
      }
      let list = document.getElementById('scratch-tasks');
      if (!list) {
        list = document.createElement('section');
        list.id = 'scratch-tasks';
        document.getElementById('activity').prepend(list);
      }
      list.hidden = false;
      list.replaceChildren();
      for (const task of tasks) {
        const b = document.createElement('button');
        b.textContent = '打开 ' + task.title;
        b.onclick = () => scratchUI.open(task);
        list.append(b);
        if (!openedScratch.has(task.id)) {
          openedScratch.add(task.id);
          if (task.preload) void scratchUI.preload(task.engine).catch(() => {});
          if (!scratchUI.active()) await scratchUI.open(task);
        }
      }
    } finally {
      scratchLoading = false;
    }
  }
  let stickyUI,
    stickyLoading = false;
  const stickyMounted = new Map();
  async function updateSticky(walls) {
    if (stickyLoading) return;
    stickyLoading = true;
    try {
      if (!stickyUI && walls.length)
        stickyUI = (await import('/sticky-wall-ui.js')).createStickyWallUI;
      for (const [id, item] of stickyMounted) {
        item.el.hidden = !walls.some((w) => w.id === id);
        item.ui.suspend(item.el.hidden);
      }
      for (const wall of walls) {
        if (stickyMounted.has(wall.id)) {
          stickyMounted.get(wall.id).el.hidden = false;
          continue;
        }
        const el = document.createElement('section');
        const title = document.createElement('h2');
        title.textContent = wall.title;
        el.append(title);
        const host = document.createElement('div');
        el.append(host);
        document.getElementById('activity').prepend(el);
        const ui = stickyUI(
          host,
          (operation, payload) => request('transfer', { operation, payload }),
          false,
          wall,
        );
        stickyMounted.set(wall.id, { el, ui });
      }
    } finally {
      stickyLoading = false;
    }
  }
  const screenView = createStudentScreenView(request);
  const liveWalls = createStudentLiveWalls(request);
  const activityViews = createActivityViews(request, $('activity'));
  function show() {
    if (!credentials) {
      void flowUI.update(null);
      activityViews.clear();
      screenView.stop();
      scratchUI?.close();
      openedScratch.clear();
      for (const v of stickyMounted.values()) {
        v.ui.dispose();
        v.el.remove();
      }
      stickyMounted.clear();
    }
    $('join').hidden = !!credentials;
    $('activity').hidden = !credentials;
  }
  async function refresh() {
    if (!credentials || polling || leaving) return;
    polling = true;
    try {
      const state = await request('state');
      let launch=document.getElementById('website-launch');
      if(!launch){
        launch=document.createElement('section');launch.id='website-launch';
        const claim=document.createElement('button'), link=document.createElement('a');
        claim.textContent='领取网站登录任务';link.textContent='打开学生机助手';link.hidden=true;
        claim.onclick=async()=>{claim.disabled=true;
          try{const {ticket}=await request('website-ticket',{});
            link.href='openclass-task://open?server='+encodeURIComponent(location.origin)+'&ticket='+ticket;
            link.hidden=false;claim.hidden=true;
            setTimeout(()=>{if(link.href.endsWith(ticket)){link.removeAttribute('href');link.hidden=true;claim.hidden=false;}},60000);
          }catch(e){$('status').textContent=e.message;}finally{claim.disabled=false;}
        };
        launch.append(claim,link);$('activity').before(launch);
      }
      launch.hidden=!state.websiteTask;
      if(!state.websiteTask){launch.lastElementChild.removeAttribute('href');launch.lastElementChild.hidden=true;launch.firstElementChild.hidden=false;}
      updateTrace(state.trace);
      if (!credentials) return;
      const nextFlowKey=state.flow?.active?state.flow.runId+':'+state.flow.pageId:'';
      if(nextFlowKey!==flowKey){
        flowKey=nextFlowKey;
        await liveWalls.stop();await screenView.stop();
        try{await scratchUI?.suspend();}catch(e){console.warn('Scratch 草稿保存失败',e);}openedScratch.clear();activityViews.clear();
        for(const item of stickyMounted.values()){item.ui.suspend(true);item.el.hidden=true;}
      }
      flowStamp=state.flow?.active?{runId:state.flow.runId,pageId:state.flow.pageId}:null;
      void flowUI.update(state.flow);
      if(state.flow?.active&&$('activity').firstElementChild!==document.getElementById('student-flow'))$('activity').prepend(document.getElementById('student-flow'));
      $('title').textContent = state.title;
      let pageTitle = $('teacher-page');
      if (!pageTitle) {
        pageTitle = document.createElement('p');
        pageTitle.id = 'teacher-page';
        $('title').after(pageTitle);
      }
      pageTitle.textContent = state.presentation ? '跟随教师：' + state.presentation.title : '';
      $('submit').hidden = state.flow?.active || (state.presentation ? !state.presentation.chat : false);
      $('messages').hidden = $('submit').hidden;
      const messageHeading = $('messages').previousElementSibling;
      if (messageHeading?.tagName === 'H2') messageHeading.hidden = $('submit').hidden;
      if (
        state.presentation && !state.flow?.active &&
        !state.photoWalls.length &&
        !state.stickyWalls.length &&
        !state.liveWalls.length &&
        !state.scratchTasks.some((t) => t.starter) &&
        !state.activities.length &&
        !state.presentation.chat
      )
        pageTitle.textContent += ' · 本页暂无已开启的学生任务，请等待教师';
      identity = state.identity;
      void screenView.update();
      void updateSticky(state.stickyWalls || []).catch((e) => {
        $('status').textContent = String(e);
      });
      updatePhotoWalls(state.photoWalls || []);
      updateGroups();
      liveWalls.update(state.liveWalls || [], identity);
      void updateScratch(state.scratchTasks || []).catch((e) => {
        $('status').textContent = String(e);
      });
      updateActivities((state.activities || []).filter(a=>!a.studentView));
      void activityViews.update(state.activities||[],identity).catch(e=>{$('status').textContent=e.message});
      $('status').textContent = '已连接课堂';
      $('messages').replaceChildren(
        ...state.messages
          .filter((m) => m.type !== 'participant.joined')
          .map((m) => {
            const li = document.createElement('li');
            li.textContent = (m.type === 'teacher.message' ? '教师：' : '我：') + m.text;
            return li;
          }),
      );
    } catch (error) {
      $('status').textContent = error.message + '。连接恢复后会自动重试。';
    } finally {
      polling = false;
    }
  }
  $('join').onsubmit = async (e) => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    button.disabled = true;
    try {
      const form = new FormData(e.target);
      let stored;
      try {
        stored = JSON.parse(localStorage.getItem('openclass.classroom'));
      } catch {}
      credentials = await request('join', {
        code: form.get('code'),
        name: form.get('name'),
        resumeToken: stored?.name === String(form.get('name')).trim() ? stored.token : undefined,
      });
      credentials.classCode = String(form.get('code'));
      localStorage.setItem('openclass.classroom', JSON.stringify(credentials));
      sessionStorage.setItem('openclass.classroom', JSON.stringify(credentials));
      show();
      await refresh();
    } catch (error) {
      $('status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  $('submit').onsubmit = async (e) => {
    e.preventDefault();
    const button = e.target.querySelector('button');
    button.disabled = true;
    const text = new FormData(e.target).get('text');
    // Keep the same ID on retry after a lost response; crypto.randomUUID requires HTTPS on LAN.
    if (!pending || pending.text !== text)
      pending = {
        text,
        requestId: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
          x.toString(16).padStart(2, '0'),
        ).join(''),
      };
    try {
      await request('submit', pending);
      pending = undefined;
      e.target.reset();
      await refresh();
    } catch (error) {
      $('status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };

  const activityForms = new Map();
  const activityHost = document.createElement('section');
  activityHost.id = 'shared-activities';
  $('activity').prepend(activityHost);
  function updateActivities(activities) {
    for (const [id, entry] of activityForms)
      if (!activities.some((a) => a.id === id)) {
        entry.form.hidden = true;
      }
    for (const a of activities) {
      let entry = activityForms.get(a.id);
      if (entry) entry.form.hidden = false;
      if (!entry || entry.runId !== a.runId) {
        entry?.form.remove();
        const form = document.createElement('form'),
          title = document.createElement('h2'),
          status = document.createElement('p');
        title.textContent = a.title;
        form.append(title);
        for (const f of a.fields) {
          const group = document.createElement('fieldset'),
            label = document.createElement('legend');
          label.textContent = f.label;
          group.append(label);
          if (f.options)
            for (const option of f.options) {
              const row = document.createElement('label'),
                input = document.createElement('input');
              input.type = f.type === 'multiple' ? 'checkbox' : 'radio';
              input.name = f.id;
              input.value = option.id;
              row.append(input, document.createTextNode(option.label));
              group.append(row);
            }
          else {
            const input = document.createElement('input');
            input.name = f.id;
            input.type =
              f.type === 'number' ? 'number' : f.type === 'boolean' ? 'checkbox' : 'text';
            if (f.type === 'number') input.step = 'any';
            if (f.type === 'text') input.maxLength = 4000;
            group.append(input);
          }
          form.append(group);
        }
        const button = document.createElement('button');
        button.textContent = '提交';
        button.type = 'submit';
        form.append(button, status);
        activityHost.append(form);
        entry = { form, status, button, runId: a.runId, state: a, pending: null, busy: false };
        activityForms.set(a.id, entry);
        form.onsubmit = async (e) => {
          e.preventDefault();
          if (entry.busy) return;
          const values = {},
            data = new FormData(form);
          for (const f of a.fields) {
            if (f.type === 'multiple') values[f.id] = data.getAll(f.id);
            else if (f.type === 'boolean') values[f.id] = data.has(f.id);
            else if (f.type === 'number') {
              if (data.get(f.id) !== '') values[f.id] = Number(data.get(f.id));
            } else values[f.id] = data.get(f.id) || '';
          }
          const fingerprint = JSON.stringify(values);
          if (!entry.pending || entry.pending.fingerprint !== fingerprint)
            entry.pending = {
              fingerprint,
              requestId: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
                x.toString(16).padStart(2, '0'),
              ).join(''),
            };
          entry.busy = true;
          button.disabled = true;
          try {
            await request('transfer', {
              operation: 'activity.submit',
              payload: { id: a.id, runId: a.runId, requestId: entry.pending.requestId, values },
            });
            entry.pending = null;
            status.textContent = '提交成功';
            await refresh();
          } catch (error) {
            status.textContent = error.message;
          } finally {
            entry.busy = false;
            button.disabled = entry.state.status !== 'open';
          }
        };
      }
      entry.state = a;
      entry.button.disabled =
        entry.busy ||
        a.status !== 'open' ||
        (!a.allowReplace && a.own !== null) ||
        (a.mode === 'group' && !a.group);
      if (!entry.busy)
        entry.status.textContent =
          (a.mode === 'group' ? '小组：' + (a.groupName || '等待教师分配') + ' · ' : '') +
          { open: '正在收集', paused: '已暂停', closed: '已结束' }[a.status] +
          (a.own ? ' · 已提交' : '') +
          (a.revealed ? ' · 结果：' + JSON.stringify(a.counts) : '');
    }
  }
  let photoWalls = [],
    photoBusy = false;
  function updatePhotoWalls(walls) {
    if (photoBusy) return;
    $('photo-section').hidden = !walls.length;
    if (JSON.stringify(walls) === JSON.stringify(photoWalls)) return;
    photoWalls = walls;
    const selected = $('photo-wall').value;
    $('photo-wall').replaceChildren(...walls.map((w) => new Option(w.title, w.id)));
    if (walls.some((w) => w.id === selected)) $('photo-wall').value = selected;
    else $('photo-file').value = '';
    updateGroups();
  }
  function updateGroups() {
    const w = photoWalls.find((w) => w.id === $('photo-wall').value);
    $('photo-group').textContent =
      w?.submissionMode === 'person'
        ? identity?.name || '等待身份信息'
        : identity?.groupName || '等待教师分配';
    $('photo-file').multiple = w?.multiple === true;
    const mode = w?.mediaMode || 'photo';
    const images = 'image/jpeg,image/png,image/webp',
      videos = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov';
    $('photo-file').accept =
      mode === 'photo' ? images : mode === 'video' ? videos : images + ',' + videos;
    $('photo-kind').textContent =
      mode === 'photo' ? '照片' : mode === 'video' ? '视频' : '照片或视频';
    $('photo-submit-button').textContent = mode === 'photo' ? '上传小组照片' : '上传小组作品';
    $('photo-limits').textContent = w?.multiple
      ? '每组一次选择 ' +
        w.minPhotos +
        ' 至 ' +
        w.maxPhotos +
        ' 个作品；提交成功后替换本组全部作品。'
      : '每组一个作品，再次提交替换原作品。';
  }
  $('photo-wall').onchange = updateGroups;
  $('photo-submit').onsubmit = async (e) => {
    e.preventDefault();
    if (photoBusy) return;
    const files = Array.from($('photo-file').files),
      wall = $('photo-wall').value,
      group = $('photo-group').textContent;
    if (!files.length) return;
    const settings = photoWalls.find((w) => w.id === wall);
    const min = settings?.minPhotos || 1,
      max = settings?.maxPhotos || 1;
    if (files.length < min || files.length > max) {
      $('photo-status').textContent = '请选择 ' + min + ' 至 ' + max + ' 张照片';
      return;
    }
    photoBusy = true;
    const controls = Array.from(e.target.querySelectorAll('input,select,button'));
    controls.forEach((c) => (c.disabled = true));
    const uploaded = [];
    let client,
      submitting = false;
    const details = [];
    try {
      const sdk = await import('/transport-sdk.js');
      client = sdk.createClassroomTransport((operation, payload) =>
        request('transfer', { operation, payload }),
      );
      const videoMime = (file) =>
        file.type ||
        (/\.mp4$/i.test(file.name)
          ? 'video/mp4'
          : /\.webm$/i.test(file.name)
            ? 'video/webm'
            : /\.mov$/i.test(file.name)
              ? 'video/quicktime'
              : '');
      for (const file of files) {
        const mime = videoMime(file),
          video = ['video/mp4', 'video/webm', 'video/quicktime'].includes(mime);
        const image = ['image/jpeg', 'image/png', 'image/webp'].includes(mime),
          mode = settings?.mediaMode || 'photo';
        if ((!image && !video) || (mode === 'photo' && !image) || (mode === 'video' && !video))
          throw Error('所选文件不符合教师设置的作品类型');
        if (file.size > (video ? 1024 : 40) * 1024 * 1024)
          throw Error(video ? '视频超过1024MB' : '原图超过40MB，请先缩小图片');
      }
      for (const file of files) {
        const mime = videoMime(file),
          video = mime.startsWith('video/');
        $('photo-status').textContent = '正在处理 ' + file.name;
        let media,
          sourceUrl = '',
          width,
          height,
          blob,
          poster;
        try {
          if (video) {
            media = document.createElement('video');
            sourceUrl = URL.createObjectURL(file);
            media.muted = true;
            media.playsInline = true;
            media.preload = 'auto';
            await new Promise((resolve, reject) => {
              const timeout = setTimeout(() => {
                media.onloadeddata = media.onerror = null;
                reject(Error('视频读取超时，请使用可播放的MP4/WebM'));
              }, 20000);
              media.onloadeddata = () => {
                clearTimeout(timeout);
                resolve();
              };
              media.onerror = () => {
                clearTimeout(timeout);
                reject(Error('此视频无法解码，请改用H.264 MP4或WebM'));
              };
              media.src = sourceUrl;
            });
            width = media.videoWidth;
            height = media.videoHeight;
            if (!width || !height) throw Error('视频尺寸无效');
            blob = new Blob([file], { type: mime });
          } else {
            media = await createImageBitmap(file, { imageOrientation: 'from-image' });
            width = media.width;
            height = media.height;
          }
          const canvas = document.createElement('canvas'),
            scale = Math.min(1, (video ? 640 : 2048) / Math.max(width, height));
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
          const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
          if (!jpg) throw Error('无法生成作品预览');
          if (video) poster = jpg;
          else blob = jpg;
        } finally {
          if (video && media) {
            media.pause();
            media.removeAttribute('src');
            media.load();
          } else media?.close();
          if (sourceUrl) URL.revokeObjectURL(sourceUrl);
        }
        const upload = async (data, name) => {
          const result = await client.upload(data, {
            name,
            channel: 'photo-wall.' + wall,
            onProgress: (p) => {
              $('photo-status').textContent =
                '正在上传 ' + file.name + ' ' + Math.round((p.loaded / p.total) * 100) + '%';
            },
          });
          uploaded.push(result);
          return result;
        };
        const result = await upload(
          blob,
          video ? file.name : file.name.replace(/\.[^.]+$/, '') + '.jpg',
        );
        const detail = { fileId: result.id, width, height };
        if (poster) detail.posterId = (await upload(poster, file.name + '-封面.jpg')).id;
        details.push(detail);
      }
      submitting = true;
      await request('transfer', {
        operation: 'photoWall.submit',
        payload: { id: wall, fileIds: details.map((f) => f.fileId), details },
      });
      $('photo-status').textContent =
        group +
        ((settings?.mediaMode || 'photo') === 'photo' ? '：照片已提交' : '：作品已提交') +
        '，再次上传将替换该组全部作品。';
      $('photo-file').value = '';
      uploaded.length = 0;
    } catch (error) {
      $('photo-status').textContent = '上传失败：' + error.message + '，可重新选择后重试。';
      if (client && (!submitting || (error.status >= 400 && error.status < 500)))
        for (const file of uploaded)
          await client.request('file.remove', { id: file.id }).catch(() => {});
    } finally {
      photoBusy = false;
      controls.forEach((c) => (c.disabled = false));
    }
  };
  $('leave').onclick = () => {
    leaving = true;
    void liveWalls.stop();
    if (credentials)
      localStorage.setItem('openclass.classroom', JSON.stringify({ ...credentials, paused: true }));
    credentials = undefined;
    pending = undefined;
    sessionStorage.removeItem('openclass.classroom');
    location.reload();
  };
  show();
  refresh();
  setInterval(refresh, 2500);
})();
