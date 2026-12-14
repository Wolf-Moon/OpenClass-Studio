const http = require('node:http');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { createClassroomService } = require('./classroom-service.cjs');
const qrcode = require('./vendor/qrcode.cjs');

// Loopback-only teacher bridge. The pairing secret never enters an export or a student QR.
async function createClassroomBridge({ai,traceClient,websiteAccounts,defaultStudentCapabilities} = {}) {
  const assistant=require('./classroom-ai.cjs').createClassroomAI(ai);
  const classroom = createClassroomService({traceClient,websiteAccounts,studentInference:ai?.studentInference,defaultStudentCapabilities});
  const recorder=require('./website-recorder.cjs').createRecorder();
  const secret = randomBytes(32).toString('hex');
  let address,
    qrSession,
    joinLinks = [];
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    // A file:// exported lesson has Origin:null. Other web origins are rejected, not reflected.
    if (req.headers.host !== address || (req.headers.origin && req.headers.origin !== 'null'))
      return send(403, { error: '只允许本机导出的课件连接' });
    res.setHeader('Access-Control-Allow-Origin', 'null');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    if (req.method === 'OPTIONS' && req.url === '/control') return send(200, {});
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(secret)))
      return send(401, { error: '教师连接码无效，请从课堂服务窗口重新复制' });
    if (req.method !== 'POST' || req.url !== '/control') return send(404, { error: '接口不存在' });
    try {
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))
        return send(415, { error: '需要 JSON 请求' });
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 1500000) return send(413, { error: '请求过大' });
        chunks.push(chunk);
      }
      let input;
      try {
        input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return send(400, { error: '请求格式无效' });
      }
      if (!input || !['start', 'stop', 'status', 'message', 'transfer', 'presentation.update', 'flow.start','flow.stop','flow.status','projection.start','projection.stop', 'ai.context', 'ai.config', 'ai.componentAsk', 'ai.ask', 'ai.read', 'ai.clear'].includes(input.operation))
        return send(400, { error: '不支持的操作' });
      if(input.operation==='presentation.update')return send(200,await classroom.control(input.operation,input.request||{}));
      if(input.operation.startsWith('flow.')||input.operation.startsWith('projection.'))return send(200,await classroom.control(input.operation,input.request||{}));
      if(input.operation==='ai.context')return send(200,await classroom.control('ai.context',input.request||{}));
      if(input.operation==='ai.componentAsk' && !(await classroom.control('status')).active) return send(409,{error:'请先开启课堂'});
      if(input.operation.startsWith('ai.'))return send(200,await assistant.invoke(input.operation,input.request||{}));
      if(input.operation==='stop')assistant.clear();
      const result = await classroom.control(input.operation, input.request || {});
      if (input.operation === 'transfer') return send(200, result);
      if (result.active && qrSession !== result.id) {
        qrSession = result.id;
        joinLinks = result.urls.map((url) => {
          const link = url + '#code=' + result.code;
          const qr = qrcode(0, 'M');
          qr.addData(link);
          qr.make();
          return {
            url: link,
            qr:
              'data:image/svg+xml;base64,' + Buffer.from(qr.createSvgTag(6, 24)).toString('base64'),
          };
        });
      }
      if (!result.active) {
        qrSession = undefined;
        joinLinks = [];
      }
      send(200, { ...result, joinLinks });
    } catch (error) {
      if (!res.headersSent)
        send(error.status || 500, { error: error.status ? error.message : '本机课堂服务异常' });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxConnections = 32;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  address = `127.0.0.1:${server.address().port}`;
  return {
    manage(operation, payload) {
      if(operation?.startsWith('trace.'))return classroom.control(operation,payload);
      if(operation==='website.sourceAvailable')return {available:classroom.accounts.available()};
      if(operation==='website.sourceList')return classroom.accounts.list(payload);
      if(operation==='website.sourceAssign')return classroom.accounts.assign(payload);
      if(operation==='website.recordOpen')return recorder.open(payload.login);
      if(operation==='website.recordPick')return recorder.pick(payload);
      if(operation==='website.recordClose')return recorder.close();
      if(operation==='website.assign'||operation==='website.assignBatch')return classroom.control(operation,payload);
      if(['studentAI.activities','studentAI.authorize'].includes(operation))return classroom.control(operation,payload);
      if(operation==='status')return classroom.control('status');
      if(operation==='collection.configure')return classroom.control(operation,payload);
      if(!['roster.list','roster.removeOffline','group.assign','group.rename','collection.list','collection.export','file.status','file.read','file.remove'].includes(operation))throw Error('不支持的管理操作');
      return classroom.control('transfer',{operation,payload});
    },
    pairing: `${server.address().port}:${secret}`,
    traceTick:()=>classroom.traceTick(),
    url: `http://${address}/control`,
    async close() {
      await recorder.close();
      assistant.clear();
      await classroom.stop();
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    },
  };
}
module.exports = { createClassroomBridge };

