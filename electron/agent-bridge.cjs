const http = require('node:http');
const { randomBytes, timingSafeEqual } = require('node:crypto');
function createAgentBridge({ call, ttlMs = 15 * 60 * 1000 }) {
  let server,
    token,
    expiry = 0,
    timer;
  let serial = Promise.resolve();
  async function stop() {
    clearTimeout(timer);
    expiry = 0;
    token = undefined;
    const previous = server;
    server = undefined;
    if (previous) {
      previous.closeAllConnections();
      await new Promise((r) => previous.close(r));
    }
  }
  async function start() {
    await stop();
    token = randomBytes(32).toString('hex');
    expiry = Date.now() + ttlMs;
    server = http.createServer(async (req, res) => {
      const reply = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(value));
      };
      const supplied = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
      if (
        !token ||
        Date.now() >= expiry ||
        !/^[a-f0-9]{64}$/.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(token)) ||
        req.headers.origin !== undefined ||
        req.headers.host !== `127.0.0.1:${server?.address()?.port}`
      ) {
        reply(403, {
          ok: false,
          error: { code: 'permission_denied', message: '连接未授权或已过期' },
        });
        return;
      }
      if (
        req.method !== 'POST' ||
        req.url !== '/tools' ||
        req.headers['content-type'] !== 'application/json'
      ) {
        reply(400, { ok: false, error: { code: 'invalid_arguments', message: '无效请求' } });
        return;
      }
      try {
        req.setEncoding('utf8');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (Buffer.byteLength(body) > 128 * 1024) {
            reply(413, { ok: false, error: { code: 'invalid_arguments', message: '请求过大' } });
            return;
          }
        }
        const request = JSON.parse(body);
        if (
          !request ||
          typeof request !== 'object' ||
          Object.keys(request).some((k) => !['name', 'arguments'].includes(k)) ||
          typeof request.name !== 'string'
        )
          throw Error();
        const grantedToken = token;
        const task = serial.then(async () => {
          if (token !== grantedToken || Date.now() >= expiry)
            return { ok: false, error: { code: 'not_connected', message: '授权已撤销' } };
          return call(request.name, request.arguments ?? {});
        });
        serial = task.catch(() => {});
        reply(200, await task);
      } catch {
        reply(400, {
          ok: false,
          error: { code: 'invalid_arguments', message: '工具请求失败或编辑器未响应' },
        });
      }
    });
    server.requestTimeout = 10000;
    server.headersTimeout = 5000;
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    timer = setTimeout(() => void stop(), ttlMs);
    timer.unref();
    return { url: `http://127.0.0.1:${server.address().port}/tools`, token, expiresAt: expiry };
  }
  return { start, stop };
}
module.exports = { createAgentBridge };
