const http = require('node:http');
const { randomUUID, randomBytes, randomInt } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { createTransferHub } = require('./classroom-transfer.cjs');

// Only the trusted Electron main frame calls control(). HTTP exposes student operations only.
function createClassroomService({ now = Date.now, traceClient, websiteAccounts,studentInference,defaultStudentCapabilities } = {}) {
  let server,
    session,
    starting = false;
  const webTasks = require('./classroom-webtasks.cjs').websiteTasks(now);
  let presentation = null;
  const flow = require('./classroom-flow.cjs').createFlow(actor => roster.select(actor), (actor, id, field) => activities.routingResult(actor, id, field));
  const pageTasks = (type, rows) => presentation ? rows.filter(r => presentation.tasks.some(t => t.type === type && t.id === r.id)) : rows;
  function canAccessActivity(actor,id) {
    const rows = [{id}];
    return flow.filter(actor,'activity',flow.view(actor).active ? rows : pageTasks('activity',rows)).length > 0;
  }
  const participants = new Map(),
    credentials = new Map(),
    messages = [],
    seen = new Map();
  const transfers = createTransferHub((id) => participants.has(id));
  const roster = require('./classroom-roster.cjs').createRoster(participants, transfers.emit, now);
  const stickyWalls = require('./classroom-sticky-wall.cjs').createStickyWalls(roster);
  const photoWalls = require('./classroom-photo-wall.cjs').createPhotoWalls(transfers, roster);
  const screenViews = require('./classroom-screen-view.cjs').createScreenViews(transfers, participants, now, roster);
  const liveWalls = require('./classroom-live-wall.cjs').createLiveWalls(transfers, now, roster);
  const scratch = require('./classroom-scratch.cjs').createScratchTasks(transfers, roster, now);
  const activities = require('./classroom-activities.cjs').createActivities(
    participants,
    transfers.emit,
    roster,
    now,
    {execute:studentInference,defaultStudentCapabilities,source:id=>transfers.source(id),canAccess:canAccessActivity},
  );
  const activityOperation = (op) => /^(activity|group)\./.test(op || '');
  const collections = require('./classroom-collections.cjs').createCollections({ transfers, photoWalls, stickyWalls, scratch, activities, snapshot, roster });
  const trace = traceClient ? require('./classroom-trace.cjs').createClassroomTrace({client:traceClient,activities,roster,collections,participants,now}) : null;
  const limits = { participants: 200, messages: 2000, text: 4000, body: 16384 };
  const attempts = new Map();
  const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
  };
  const string = (value, max) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max)
      fail(400, '输入为空或超过长度限制');
    return value.trim();
  };
  function snapshot() {
    if (!session) return { active: false };
    return {
      active: true,
      ...session,
      traceBound:!!trace?.status().binding,
      traceClosed:!!trace?.status().binding?.closed,
      traceClosePending:!!trace?.status().binding?.closePending,
      participants: [...participants.values()].map((p) => ({
        ...roster.member(p),
      })),
      messages: [...messages],
    };
  }
  function record(type, payload) {
    if (messages.length >= limits.messages) fail(409, '本次课堂记录已满，请结束后开启新课堂');
    const event = {
      id: randomUUID(),
      sequence: messages.length + 1,
      type,
      namespace: 'openclass.classroom.v1',
      sessionId: session.id,
      time: now(),
      ...payload,
    };
    messages.push(event);
    return event;
  }
  function rate(key, max) {
    const timestamp = now(),
      item = attempts.get(key);
    if (item && timestamp - item.start < 60000) {
      if (++item.count > max) fail(429, '操作太频繁，请稍后再试');
    } else {
      for (const [k, v] of attempts) if (timestamp - v.start >= 60000) attempts.delete(k);
      if (attempts.size >= 1000) fail(429, '连接繁忙，请稍后再试');
      attempts.set(key, { start: timestamp, count: 1 });
    }
  }
  async function body(req, maximum = limits.body) {
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
      fail(415, '仅接受 JSON');
    let size = 0;
    const parts = [];
    for await (const part of req) {
      size += part.length;
      if (size > maximum) fail(413, '提交内容过大');
      parts.push(part);
    }
    try {
      return JSON.parse(Buffer.concat(parts).toString('utf8'));
    } catch {
      fail(400, 'JSON 无效');
    }
  }
  function auth(req) {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const id = credentials.get(token),
      p = participants.get(id);
    if (!p) fail(401, '请重新加入课堂');
    p.lastSeen = now();
    return p;
  }
  async function handle(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; frame-src blob: data:; worker-src blob: data:; font-src data: blob:; media-src 'self' blob: data:; img-src 'self' blob: data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    );
    const send = (status, data, type = 'application/json; charset=utf-8') => {
      const content=type.startsWith('application/json') ? JSON.stringify(data) : data;
      const headers={'Content-Type':type};
      let body=content;
      if(content.length>128*1024 && /\bgzip\b/.test(req.headers['accept-encoding']||'')){
        headers['Content-Encoding']='gzip';
        headers.Vary='Accept-Encoding';
        body=require('node:zlib').gzipSync(content,{level:1});
      }
      headers['Content-Length']=Buffer.byteLength(body);
      res.writeHead(status,headers);
      res.end(body);
    };
    try {
      if (!session) fail(503, '课堂尚未开启');
      if (!session.hosts.includes(req.headers.host)) fail(403, '不允许的服务地址');
      const url = new URL(req.url, 'http://localhost');
      // Scanners and external links legitimately navigate to the public join page.
      // This exception never applies to API calls, frames or resource requests.
      const publicNavigation =
        req.method === 'GET' &&
        url.pathname === '/' &&
        req.headers['sec-fetch-mode'] === 'navigate' &&
        req.headers['sec-fetch-dest'] === 'document';
      if (
        !publicNavigation &&
        req.headers.origin &&
        req.headers.origin !== `${session.scheme || 'http'}://${req.headers.host}`
      )
        fail(403, '不允许跨站请求');
      if (!publicNavigation && req.headers['sec-fetch-site'] === 'cross-site')
        fail(403, '不允许跨站请求');
      if(req.method==='GET' && url.pathname==='/sticky-wall-ui.js')return send(200,readFileSync(path.join(__dirname,'../dist-io/network/stickyWallUI.js')),'text/javascript; charset=utf-8');
      if(req.method==='GET' && url.pathname==='/activitySnapshot.js')return send(200,readFileSync(path.join(__dirname,'../dist-io/network/activitySnapshot.js')),'text/javascript; charset=utf-8');
      if(req.method==='GET' && url.pathname==='/scratch-workspace.js')return send(200,readFileSync(path.join(__dirname,'../dist-io/network/scratchWorkspace.js')),'text/javascript; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/transport-sdk.js')
        return send(
          200,
          readFileSync(path.join(__dirname, '../dist-io/network/transportClient.js')),
          'text/javascript; charset=utf-8',
        );
      if(req.method==='GET'&&url.pathname==='/favicon.ico')return send(204,'','image/x-icon');
      const files = {
        '/': ['student.html', 'text/html'],
        '/student.js': ['student.js', 'text/javascript'],
        '/flow-student.js': ['flow-student.js', 'text/javascript'],
        '/student-activity-views.js': ['student-activity-views.js', 'text/javascript'],
        '/classroom-popups.js': ['classroom-popups.js', 'text/javascript'],
        '/screen-view-student.js': ['screen-view-student.js', 'text/javascript'],
        '/live-wall-student.js': ['live-wall-student.js', 'text/javascript'],
        '/student.css': ['student.css', 'text/css'],
      };
      if (req.method === 'GET' && Object.hasOwn(files, url.pathname)) {
        const [name, mime] = files[url.pathname];
        return send(
          200,
          readFileSync(path.join(__dirname, 'classroom', name)),
          mime + '; charset=utf-8',
        );
      }
      if (req.method === 'POST' && url.pathname === '/api/join') {
        rate(req.socket.remoteAddress, 30);
        const input = await body(req);
        if (input.code !== session.code) fail(403, '课堂码不正确');
        const name = string(input.name, 40);
        const existing = [...participants.values()].find(
          (p) => roster.normalize(p.name) === roster.normalize(name),
        );
        if (existing) {
          if (
            typeof input.resumeToken !== 'string' ||
            credentials.get(input.resumeToken) !== existing.id
          )
            fail(409, '已有同名学生，请在原设备恢复连接，或请教师清除断联记录后再加入');
          existing.lastSeen = now();
          return send(200, {
            participantId: existing.id,
            name: existing.name,
            token: input.resumeToken,
            sessionId: session.id,
            title: session.title,
            identity: roster.member(existing),
          });
        }
        if(trace?.status().binding?.closed)fail(409,'课堂分组已冻结，只允许原设备恢复连接');
        if (participants.size >= limits.participants) fail(409, '课堂人数已满');
        const id = randomUUID(),
          token = randomBytes(32).toString('hex');
        const p = { id, name, lastSeen: now() };
        participants.set(id, p);
        roster.ensure(p);
        record('participant.joined', { participantId: id, name });
        credentials.set(token, id);
        return send(200, {
          participantId: id,
          name,
          token,
          sessionId: session.id,
          title: session.title,
          identity: roster.member(p),
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/website-redeem') {
        if (!req.socket.encrypted) fail(403,'登录任务需要 HTTPS 课堂');
        res.setHeader('Cache-Control','no-store');
        return send(200,webTasks.redeem((req.headers.authorization||'').replace(/^Bearer /,'')));
      }
      const p = auth(req);
      if (req.method === 'POST' && url.pathname === '/api/website-ticket') {
        if (!req.socket.encrypted) fail(403,'登录任务需要 HTTPS 课堂');
        res.setHeader('Cache-Control','no-store');
        return send(200,{ticket:webTasks.issue(p.id)});
      }
      rate(
        `participant:${p.id}:${url.pathname === '/api/transfer' ? 'transfer' : 'messages'}`,
        url.pathname === '/api/transfer' ? 900 : 180,
      );
      if (req.method === 'POST' && url.pathname === '/api/activity-events') {
        const input = await body(req, limits.body);
        if (!Array.isArray(input?.ids) || !input.ids.length || input.ids.length > 50 ||
          input.ids.some(id => typeof id !== 'string' || id.length > 80)) fail(400,'订阅的活动无效');
        if (auth(req).id !== p.id) fail(401,'课堂身份已失效');
        const controller = new AbortController();
        res.once('close', () => controller.abort());
        const types = ['activity.changed','activity.ended','activity.started','activity.aiChanged','activity.audienceChanged','activity.contentUpdated'];
        const accept = e => {
          if (!types.includes(e.type) || !input.ids.includes(e.activityId)) return false;
          return canAccessActivity(p.id,e.activityId);
        };
        const batch = await transfers.watch(p.id,input.after,accept,controller.signal);
        if (!res.destroyed) return send(200,batch);
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/transfer') {
        const input = await body(req, 1500000);
        if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, '请求须为对象');
        if (input.operation?.startsWith('collection.')) fail(403, '仅教师可以管理和保存收集数据');
        if (auth(req).id !== p.id) fail(401, '课堂身份已失效');
        if(input.operation?.startsWith('trace.')) {
          if(!trace)fail(409,'本服务未启用学迹');
          if(!['trace.student','trace.selectGroup','trace.preview','trace.confirm'].includes(input.operation))fail(403,'仅教师可管理学迹');
          return send(200,await trace.invoke(p.id,input.operation,input.payload));
        }
        trace?.guard(input.operation,input.payload||{},p.id);
        if(input.operation==='flow.record')return send(200,flow.record(p.id,input.payload));
        if(input.operation==='flow.read')return send(200,flow.read(p.id,input.payload));
        if(input.operation==='flow.select')return send(200,flow.select(p.id,input.payload));
        if(input.operation?.startsWith('flow.'))fail(403,'仅教师可管理活动');
        if(flow.view(p.id).pageId && ['file.status','file.read'].includes(input.operation) && input.payload?.id===flow.read(p.id,input.flow).fileId){
          return send(200,transfers.invoke('teacher',input.operation,input.payload));
        }
        const taskType=/^(activity|photoWall|stickyWall|scratch|liveWall)\./.exec(input.operation||'')?.[1];
        if(taskType){
          // Editor bundles are shared infrastructure, but may only be loaded from an authorized Scratch branch.
          const resourceRequest=taskType==='scratch'&&['scratch.editor','scratch.resource'].includes(input.operation);
          const taskId=resourceRequest&&flow.view(p.id).active?flow.view(p.id).tasks.find(t=>t.type==='scratch')?.id:input.payload?.id;
          flow.guard(p.id,taskType,taskId,input.flow);
        }
        if((flow.view(p.id).active || input.flow) && /^(file|stream|rtc)\./.test(input.operation||'') && !/\.(stop|remove|cancel|close)$/.test(input.operation)){
          flow.checkRun(input.flow);
          if(input.operation==='file.begin'){
            const channel=input.payload?.channel||'';
            const ref=/^(photo-wall|scratch)\.(.+)$/.exec(channel);
            if(ref)flow.guard(p.id,ref[1]==='photo-wall'?'photoWall':'scratch',ref[2],input.flow);
            else{
              const a=activities.describe(p.id).find(a=>a.runId===channel&&a.status==='open'&&a.aiAllowed.some(c=>['vision','ocr','asr'].includes(c)));
              if(!a)fail(403,'此分支不允许任意文件上传');
              flow.guard(p.id,'activity',a.id,input.flow);
            }
          }
        }
        if(/^activity\.(ai|updatesRead|updatePublish)/.test(input.operation)&&presentation&&!pageTasks('activity',[{id:input.payload?.id}]).length&&!flow.view(p.id).active)fail(403,'活动不在教师当前页');
        if (input.operation === 'context')
          return send(200, {
            sessionId: session.id,
            role: 'student',
            participantId: p.id,
            participants: roster.list(p.id),
            identity: roster.member(p),
          });
        return send(
          200,
          input.operation?.startsWith('screenView.') ? screenViews.invoke(p.id,input.operation,input.payload) : input.operation?.startsWith('stickyWall.') ? stickyWalls.invoke(p.id,input.operation,input.payload) : input.operation?.startsWith('scratch.') ? await scratch.invoke(p.id,input.operation,input.payload) : input.operation?.startsWith('roster.')
            ? roster.invoke(p.id, input.operation, input.payload)
            : activityOperation(input.operation)
              ? activities.invoke(p.id, input.operation, input.payload)
              : input.operation?.startsWith('photoWall.')
                ? photoWalls.invoke(p.id, input.operation, input.payload)
                : input.operation?.startsWith('liveWall.')
                  ? liveWalls.invoke(p.id, input.operation, input.payload)
                  : transfers.invoke(p.id, input.operation, input.payload),
        );
      }
      if (req.method === 'GET' && url.pathname === '/api/state') {
        // Student responses never contain another student's identity or submissions.
        return send(200, {
          sessionId: session.id,
          title: session.title,
          participantId: p.id,
          identity: roster.member(p),
          websiteTask:webTasks.pending(p.id),
          flow:flow.view(p.id),
          trace:trace?.student(p.id)||null,
          scratchTasks: flow.filter(p.id,'scratch',flow.view(p.id).active?scratch.describe():pageTasks('scratch', scratch.describe())),
          stickyWalls: flow.filter(p.id,'stickyWall',flow.view(p.id).active?stickyWalls.describe():pageTasks('stickyWall', stickyWalls.describe())),
          photoWalls: flow.filter(p.id,'photoWall',flow.view(p.id).active?photoWalls.describe():pageTasks('photoWall', photoWalls.describe())),
          liveWalls: flow.filter(p.id,'liveWall',flow.view(p.id).active?liveWalls.describe():pageTasks('liveWall', liveWalls.describe())),
          activities: flow.filter(p.id,'activity',flow.view(p.id).active?activities.describe(p.id):pageTasks('activity', activities.describe(p.id))),
          presentation: presentation && {slideId:presentation.slideId, title:presentation.title, chat:presentation.tasks.some(t=>t.type==='chat')},
          messages: messages.filter(
            (m) =>
              m.participantId === p.id ||
              (m.type === 'teacher.message' && !m.recipientId) ||
              m.recipientId === p.id,
          ),
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/submit') {
        const input = await body(req),
          requestId = string(input.requestId, 80),
          text = string(input.text, limits.text);
        if (auth(req).id !== p.id) fail(401, '课堂身份已失效');
        const key = `${p.id}:${requestId}`;
        if (seen.has(key)) {
          const old = seen.get(key);
          if (old.text !== text) fail(409, '同一提交编号对应不同内容');
          return send(200, old);
        }
        const event = record('submission.received', { participantId: p.id, name: p.name, text });
        seen.set(key, event);
        return send(200, event);
      }
      fail(404, '没有此接口');
    } catch (error) {
      if (!res.headersSent)
        send(error.status || 500, { error: error.status ? error.message : '课堂服务错误' });
    }
  }
  async function start(input = {}) {
    if (starting) fail(409, '课堂正在开启');
    if (server) return snapshot();
    const title = string(input.title || 'OpenClass 课堂', 80);
    const host = input.localOnly ? '127.0.0.1' : '0.0.0.0';
    starting = true;
    const tlsCert = process.env.OPENCLASS_CLASSROOM_TLS_CERT,
      tlsKey = process.env.OPENCLASS_CLASSROOM_TLS_KEY;
    if (!!tlsCert !== !!tlsKey) {
      starting = false;
  let presentation = null;
  const pageTasks = (type, rows) => presentation ? rows.filter(r => presentation.tasks.some(t => t.type === type && t.id === r.id)) : rows;
      fail(400, 'HTTPS证书和私钥必须同时配置');
    }
    let next;
    try {
      next = tlsCert
        ? require('node:https').createServer(
            { cert: readFileSync(tlsCert), key: readFileSync(tlsKey) },
            handle,
          )
        : http.createServer(handle);
    } catch (error) {
      starting = false;
  let presentation = null;
  const pageTasks = (type, rows) => presentation ? rows.filter(r => presentation.tasks.some(t => t.type === type && t.id === r.id)) : rows;
      throw error;
    }
    next.requestTimeout = 15000;
    next.headersTimeout = 10000;
    next.maxConnections = 250;
    try {
      await new Promise((resolve, reject) => {
        next.once('error', reject);
        next.listen(0, host, resolve);
      });
      const port = next.address().port;
      const addresses = [
        '127.0.0.1',
        ...Object.values(networkInterfaces())
          .flat()
          .filter((a) => a && !a.internal && a.family === 'IPv4')
          .map((a) => a.address),
      ];
      const hosts = [...new Set(input.localOnly ? ['127.0.0.1'] : addresses)].map(
        (ip) => `${ip}:${port}`,
      );
      session = {
        id: randomUUID(),
        title,
        code: String(randomInt(100000, 1000000)),
        hosts,
        scheme: tlsCert ? 'https' : 'http',
        urls: hosts.map((h) => `${tlsCert ? 'https' : 'http'}://${h}/`),
        startedAt: now(),
      };
      transfers.start(session.id);
      server = next;
      return snapshot();
    } finally {
      starting = false;
  let presentation = null;
  const pageTasks = (type, rows) => presentation ? rows.filter(r => presentation.tasks.some(t => t.type === type && t.id === r.id)) : rows;
    }
  }
  async function stop() {
    flow.clear();
    if (starting) fail(409, '请等待课堂开启完成');
    const previous = server;
    server = undefined;
    session = undefined;
    presentation = null;
    webTasks.clearAll();
    participants.clear();
    credentials.clear();
    messages.length = 0;
    seen.clear();
    attempts.clear();
    transfers.close();
    collections.clear();
    scratch.clear();
    stickyWalls.clear();
    photoWalls.clear();
    liveWalls.clear();
    screenViews.clear();
    activities.clear();
    roster.clear();
    trace?.clear();
    if (previous)
      await new Promise((resolve) => {
        previous.close(resolve);
        previous.closeAllConnections();
      });
    return snapshot();
  }
  async function control(operation, input = {}) {
    if(operation==='studentAI.activities')return activities.describe('teacher').filter(a=>a.mode==='group'&&a.studentView&&a.studentView.presentation!=='popup').map(({id,runId,title,aiAllowed})=>({id,runId,title,aiAllowed}));
    if(operation==='studentAI.authorize')return activities.authorize(input);

    if(operation==='website.assign'||operation==='website.assignBatch'){
      if(!session||session.scheme!=='https')fail(409,'请先开启 HTTPS 课堂，再下发登录任务');
      if(operation==='website.assignBatch'){
        if(!Array.isArray(input.rows)||input.rows.some(row=>!row||!participants.has(row.participantId)||!roster.member(participants.get(row.participantId)).online))fail(409,'名单中有学生已离线，请重新预览后再下发');
        return webTasks.assignBatch(input,input.rows);
      }
      if(!participants.has(input.participantId))fail(404,'学生已离开');
      webTasks.assign(input.participantId,input);return {ok:true};
    }
    if(operation.startsWith('trace.')){
      if(!trace)fail(409,'学迹接入请使用新版独立课堂服务器');
      return trace.invoke('teacher',operation,input);
    }
    if(operation==='projection.start'){
      if(!session)fail(409,'课堂未开启');
      if(!presentation||presentation.slideId!==input.ownerSlide||!presentation.tasks.some(t=>t.type==='activity'&&t.id===input.id))fail(409,'投射组件不在教师当前页');
      const f=transfers.source(input.fileId);
      if(f.mime!=='text/html'||f.size>1024*1024*1024)fail(400,'投射需要不超过1024MiB的HTML文件');
      const html=readFileSync(f.disk,'utf8');
      const existing=activities.describe('teacher').find(a=>a.id===input.id);
      if(existing&&existing.studentView?.presentation!=='popup')fail(409,'该编号已用于其他活动，请修改投射活动编号');
      activities.invoke('teacher','activity.publish',{id:input.id,title:input.title,mode:'person',fields:[{id:'unused',label:'网页活动',type:'text',required:false}]});
      activities.invoke('teacher','activity.setView',{id:input.id,html,parameters:{},ownerSlide:input.ownerSlide,borderless:input.borderless});
      activities.invoke('teacher','activity.control',{id:input.id,action:'open'});
      return {ok:true};
    }
    if(operation==='projection.stop'){
      if(!session)return {ok:true};
      const a=activities.describe('teacher').find(a=>a.id===input.id);
      if(a?.studentView?.presentation==='popup')activities.invoke('teacher','activity.control',{id:input.id,action:'closed'});
      return {ok:true};
    }
    if(operation==='flow.start'){
      if(!session)fail(409,'课堂未开启');
      for(const page of input.pages||[])if(page.fileId){const f=transfers.invoke('teacher','file.status',{id:page.fileId});if(f.owner!=='teacher'||!f.complete)fail(400,'分支页面文件尚未准备完成');}
      return flow.start(input);
    }
    if(operation==='flow.stop')return flow.stop();
    if(operation==='flow.status')return flow.summary();
    if (operation === 'start') return start(input);
    if (operation === 'stop') {
      if(trace?.status().binding){await trace.invoke('teacher','trace.close');return snapshot();}
      return stop();
    }
    if (operation === 'status') return snapshot();
    // Host settings only: this control name is intentionally absent from the HTTP bridge whitelist.
    if (operation === 'collection.configure') {
      if (!session) fail(409, '课堂未开启');
      return collections.invoke(operation, input);
    }
    if (operation === 'presentation.update') {
      if (!session) fail(409, '课堂未开启');
      if (typeof input.slideId !== 'string' || input.slideId.length > 160 || typeof input.title !== 'string' || input.title.length > 300 || !Array.isArray(input.tasks) || input.tasks.length > 500 || input.tasks.some(t => !t || !['photoWall','liveWall','stickyWall','scratch','activity','chat','files'].includes(t.type) || typeof t.id !== 'string' || !/^[-\w.]{1,80}$/.test(t.id))) fail(400, '页面任务声明无效');
      for(const a of activities.describe('teacher'))if(a.studentView?.presentation==='popup'&&a.studentView.ownerSlide!==input.slideId&&a.status==='open')activities.invoke('teacher','activity.control',{id:a.id,action:'closed'});
      presentation = {slideId:input.slideId, title:input.title, tasks:input.tasks.map(t=>({type:t.type,id:t.id}))};
      flow.pageChanged(input.slideId);
      return {ok:true};
    }
    if (operation === 'ai.context') {
      if(!session)return {active:false,sources:[]};
      if(!Array.isArray(input.sources)||input.sources.length>100)fail(400,'读取来源过多');
      const sources=[];
      for(const ref of input.sources){
        if(!ref||!['activity','photoWall','stickyWall','scratch','chat','files'].includes(ref.type)||typeof ref.id!=='string'||!/^[-\w.]{1,80}$/.test(ref.id))fail(400,'读取来源无效');
        try{
          let data;
          if(ref.type==='activity')data=activities.invoke('teacher','activity.export',{id:ref.id});
          if(ref.type==='photoWall')data=photoWalls.invoke('teacher','photoWall.list',{id:ref.id});
          if(ref.type==='stickyWall')data=stickyWalls.invoke('teacher','stickyWall.list',{id:ref.id});
          if(ref.type==='scratch')data=await scratch.invoke('teacher','scratch.submissions',{id:ref.id});
          if(ref.type==='chat')data={messages:snapshot().messages.filter(m=>!m.recipientId),scopeNote:'聊天室是全课堂公共频道，非逐页独立记录'};
          if(ref.type==='files')data=transfers.invoke('teacher','file.list',{}).files.filter(f=>f.channel===ref.id&&f.complete);
          sources.push({...ref,data});
        }catch(e){sources.push({...ref,error:e.message});}
      }
      return {active:true,sources};
    }
    if (operation === 'transfer') {
      if(input.operation?.startsWith('trace.'))fail(403,'学迹管理仅允许在本机服务器管理页操作');
      trace?.guard(input.operation,input.payload||{});
      if (input.operation === 'collection.list' && !session) return [];
      if (!session) fail(409, '课堂未开启');
      if (input.operation === 'collection.configure') fail(403, '请在宿主设置中修改保存权限');
      if (['collection.list','collection.export','collection.bind'].includes(input.operation)) return collections.invoke(input.operation,input.payload);
      if (input.operation === 'scratch.export') collections.check('scratch:'+input.payload?.id);
      if (input.operation === 'activity.export') collections.check('activity:'+input.payload?.id);
      if (input.operation === 'context')
        return {
          sessionId: session.id,
          role: 'teacher',
          participantId: 'teacher',
          participants: roster.list('teacher'),
        };
      if (input.operation === 'roster.removeOffline') {
        const target = participants.get(input.payload?.participantId);
        if (!target) fail(404, '学生不存在');
        if (now() - target.lastSeen < 15000) fail(409, '学生仍在线，不能清除');
        participants.delete(target.id);
        for (const [token, id] of credentials) if (id === target.id) credentials.delete(token);
        liveWalls.removeParticipant(target.id);
        screenViews.removeParticipant(target.id);
        transfers.emit('participant.removed', { participantId: target.id }, ['*']);
        return { removed: true };
      }
      if (input.operation?.startsWith('roster.'))
        return roster.invoke('teacher', input.operation, input.payload);
      return input.operation?.startsWith('stickyWall.') ? stickyWalls.invoke('teacher',input.operation,input.payload) : input.operation?.startsWith('scratch.') ? scratch.invoke('teacher',input.operation,input.payload) : activityOperation(input.operation)
        ? activities.invoke('teacher', input.operation, input.payload)
        : input.operation?.startsWith('photoWall.')
          ? photoWalls.invoke('teacher', input.operation, input.payload)
          : input.operation?.startsWith('screenView.') ? screenViews.invoke('teacher',input.operation,input.payload) : input.operation?.startsWith('liveWall.')
            ? liveWalls.invoke('teacher', input.operation, input.payload)
            : transfers.invoke('teacher', input.operation, input.payload);
    }
    if (operation === 'message') {
      if (!session) fail(409, '课堂未开启');
      const text = string(input.text, limits.text);
      if (input.recipientId && !participants.has(input.recipientId)) fail(400, '学生不存在');
      record('teacher.message', { text, recipientId: input.recipientId || undefined });
      return snapshot();
    }
    fail(400, '不支持的课堂操作');
  }
  const accounts=require('./website-account-source.cjs').websiteAccountSource(websiteAccounts,()=>({
    classroomSessionId:session?.scheme==='https'?session.id:null,traceSessionId:trace?.websiteSession(),
    participants:[...participants.values()].map(p=>roster.member(p)).filter(p=>p.online).map(({id,name})=>({id,name}))
  }),input=>control('website.assignBatch',input));
  return { accounts, control, stop, traceTick:()=>trace?.tick() };
}
module.exports = { createClassroomService };
