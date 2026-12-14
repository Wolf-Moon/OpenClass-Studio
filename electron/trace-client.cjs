// Trace v2 credentials and durable, immutable transport. Never expose this object to a browser.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID, createHash } = require('node:crypto');
const fail = (code, message, status = 409) => {
  throw Object.assign(Error(message), { code, status });
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const hash = (x) => createHash('sha256').update(x, 'utf8').digest('hex');
const defaultDirectory = () =>
  path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'),
    'OpenClass',
    'trace-v2',
  );
function endpoint(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'http:' ||
    u.hostname !== '127.0.0.1' ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== '/api/integration/v2'
  )
    fail('INVALID_ENDPOINT', '学迹地址须为本机 http://127.0.0.1:端口/api/integration/v2', 400);
  return u.href.replace(/\/$/, '');
}
async function createTraceClient({
  directory = defaultDirectory(),
  fetchImpl = fetch,
  now = Date.now,
} = {}) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  // Windows ignores POSIX modes: restrict the persistent credential directory to the current user.
  if (process.platform === 'win32') {
    const { execFileSync } = require('node:child_process');
    const sid = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value',
      ],
      { windowsHide: true, encoding: 'utf8' },
    ).trim();
    execFileSync('icacls.exe', [directory, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`], {
      windowsHide: true,
      stdio: 'pipe',
    });
  }
  const lockPath = path.join(directory, 'host.lock');
  let lock;
  try {
    lock = await fs.open(lockPath, 'wx', 0o600);
    await lock.writeFile(String(process.pid));
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number(await fs.readFile(lockPath, 'utf8'));
    let alive = true;
    try {
      process.kill(pid, 0);
    } catch (err) {
      if (err.code === 'ESRCH') alive = false;
    }
    if (alive) fail('HOST_BUSY', '已有课堂服务使用此学迹数据目录，请先退出另一个服务');
    await fs.unlink(lockPath);
    lock = await fs.open(lockPath, 'wx', 0o600);
    await lock.writeFile(String(process.pid));
  }
  const file = path.join(directory, 'state.json');
  let state;
  try {
    state = JSON.parse(await fs.readFile(file, 'utf8'));
    if (state.version !== 2) throw Error('不支持的学迹本地数据版本');
  } catch (e) {
    if (e.code !== 'ENOENT') {
      await lock.close();
      await fs.unlink(lockPath);
      throw e;
    }
    state = {
      version: 2,
      installationId: randomUUID(),
      endpoint: 'http://127.0.0.1:8318/api/integration/v2',
      generation: null,
      token: null,
      jobs: [],
      metadata: {},
    };
  }
  async function save() {
    const tmp = file + '.tmp',
      f = await fs.open(tmp, 'w', 0o600);
    try {
      await f.writeFile(JSON.stringify(state));
      await f.sync();
    } finally {
      await f.close();
    }
    await fs.rename(tmp, file);
  }
  await save();
  let pairing,
    clockOK = false,
    catalog;
  function envelope(value, generation = state.generation) {
    return { protocolVersion: 2, storeGeneration: generation, ...value };
  }
  function checkSize(value) {
    if (Buffer.byteLength(JSON.stringify(value), 'utf8') > 262144)
      fail('PAYLOAD_TOO_LARGE', '本次内容超过学迹单请求 256 KiB 限制，请减少所选内容', 413);
  }
  async function request(route, value, { publicCall = false } = {}) {
    if (!publicCall && !state.token) fail('PAIRING_REQUIRED', '请先在学迹批准配对', 401);
    if (value !== undefined) checkSize(value);
    let response;
    try {
      response = await fetchImpl(state.endpoint + route, {
        method: value === undefined ? 'GET' : 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(!publicCall
            ? { Authorization: 'Bearer ' + state.token, 'X-Trace-Generation': state.generation }
            : {}),
        },
        body: value === undefined ? undefined : JSON.stringify(value),
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      fail('CONNECTION_LOST', '无法连接学迹；原提交已保留，可原样重试', 503);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      fail('INVALID_RESPONSE', '学迹返回了无法识别的响应', 502);
    }
    if (!publicCall && data.storeGeneration !== state.generation)
      fail('STORE_RESTORED', '学迹数据代际已变化，旧队列已暂停；请重新配对并核对');
    if (!response.ok)
      throw Object.assign(Error(data.error?.message || '学迹请求失败'), {
        code: data.error?.code || 'INVALID_RESPONSE',
        status: response.status,
        retryAfter: Math.max(
          1,
          Number(response.headers.get('Retry-After')) ||
            Math.ceil((Date.parse(response.headers.get('Retry-After')) - now()) / 1000) ||
            5,
        ),
      });
    return data;
  }
  async function capabilities() {
    const start = now(),
      data = await request('/capabilities', undefined, { publicCall: true }),
      end = now();
    if (
      data.protocolVersion !== 2 ||
      !data.supportedProtocols?.includes(2) ||
      data.features?.requiresWholeClass !== false ||
      !data.features?.groupSnapshots ||
      !data.features?.manualStudentSubmit ||
      !data.features?.closeFreezesGroups ||
      !data.features?.transportBatches
    )
      fail('PROTOCOL_UNSUPPORTED', '学迹尚不支持约定的 v2 接口，请先升级学迹；不会降级上传', 426);
    clockOK =
      Number.isFinite(Date.parse(data.serverTime)) &&
      end - start <= 5000 &&
      Math.abs(Date.parse(data.serverTime) - (start + end) / 2) <= 5000;
    if (!clockOK) fail('CLOCK_UNCERTAIN', '两服务时间或响应延迟超过 5 秒，请校时后重试');
    if (!data.storeGeneration) fail('INVALID_RESPONSE', '学迹缺少数据代际', 502);
    return data;
  }
  function summaries() {
    return state.jobs.map((j) => ({
      id: j.body.batchId,
      assignmentId: j.body.assignmentId,
      status: j.status,
      error: j.error || '',
      count: j.body.entries.length,
      received: Object.keys(j.receipts).length,
      authorizedAt: j.body.authorizedAt,
      subjects: j.body.entries.map((e) => e.targetId),
      entries: j.body.entries.map((e) => ({
        targetId: e.targetId,
        state: j.receipts[e.eventId]?.disposition || 'pending',
        version: j.receipts[e.eventId]?.version,
        retained: j.receipts[e.eventId]?.retained,
        error: j.entryErrors?.[e.eventId] || '',
      })),
    }));
  }
  async function refresh() {
    const c = await capabilities();
    if (c.storeGeneration !== state.generation)
      fail('STORE_RESTORED', '学迹数据代际发生变化，请重新配对并核对旧队列');
    catalog = await request('/catalog');
    return clone(catalog);
  }
  async function drain(permission) {
    // Registration order is confirmation order. Frozen expectedArchiveRevision is never rebased.
    for (const j of state.jobs) {
      if (['complete', 'cancelled'].includes(j.status)) continue;
      if (j.body.storeGeneration !== state.generation) {
        j.status = 'paused';
        j.error = '学迹数据已恢复，禁止自动重放旧队列';
        await save();
        break;
      }
      if (j.status === 'paused' || (j.retryAt && j.retryAt > now())) break;
      try {
        if (!permission(j.body.source)) {
          if (j.registered)
            for (const e of j.body.entries) {
              if (j.receipts[e.eventId]) continue;
              try {
                const r = await request(
                  '/receipts/' +
                    encodeURIComponent(e.eventId) +
                    '?assignmentId=' +
                    encodeURIComponent(j.body.assignmentId),
                );
                if (r.terminal === true && r.eventId === e.eventId && r.batchId === j.body.batchId)
                  j.receipts[e.eventId] = r;
              } catch (err) {
                if (err.status !== 404) throw err;
              }
            }
          j.status = 'paused';
          j.error = '来源保存许可已关闭或来源尚未重新打开；已核对现有回执，请恢复许可或取消余项';
          await save();
          break;
        }
        if (!j.registered) {
          await capabilities();
          if (!permission(j.body.source)) fail('SAVE_PERMISSION_REQUIRED', '保存许可已关闭', 403);
          await request('/batches', j.body);
          j.registered = true;
          await save();
        }
        for (const e of j.body.entries) {
          if (j.receipts[e.eventId]) continue;
          try {
            // Query first: handles response loss and permission changes without generating a new event.
            let r;
            try {
              r = await request(
                '/receipts/' +
                  encodeURIComponent(e.eventId) +
                  '?assignmentId=' +
                  encodeURIComponent(j.body.assignmentId),
              );
            } catch (err) {
              if (err.status !== 404) throw err;
            }
            if (!r) {
              if (!permission(j.body.source))
                fail('SAVE_PERMISSION_REQUIRED', '保存许可已关闭', 403);
              r = await request(
                '/submissions',
                envelope(
                  { batchId: j.body.batchId, eventId: e.eventId, payload: j.payloads[e.eventId] },
                  j.body.storeGeneration,
                ),
              );
            }
            if (
              r.eventId !== e.eventId ||
              r.batchId !== j.body.batchId ||
              r.terminal !== true ||
              !['stored', 'duplicate', 'superseded'].includes(r.disposition)
            )
              fail('INVALID_RECEIPT', '学迹回执与本次提交不匹配', 502);
            j.receipts[e.eventId] = r;
            await save();
            if (j.entryErrors) delete j.entryErrors[e.eventId];
          } catch (err) {
            if (![400, 413, 422].includes(err.status)) throw err;
            j.entryErrors ??= {};
            j.entryErrors[e.eventId] = err.code + ': ' + err.message;
            await save();
          }
        }
        if (Object.keys(j.receipts).length !== j.body.entries.length) {
          j.status = 'paused';
          j.error = '部分答案未被接收，其余答案的回执已保留；请核对逐项错误';
          await save();
          continue;
        }
        await request('/batches/' + encodeURIComponent(j.body.batchId) + '/complete', envelope({}));
        j.status = 'complete';
        j.error = '';
        j.payloads = {};
        await save();
      } catch (e) {
        j.error = e.code + ': ' + e.message;
        const retry =
          ['RATE_LIMITED', 'TEMPORARILY_UNAVAILABLE', 'CONNECTION_LOST'].includes(e.code) &&
          [429, 503].includes(e.status);
        j.status = retry ? 'pending' : 'paused';
        j.retryAt =
          now() +
          Math.min(300, Math.max(e.retryAfter || 5, 5 * 2 ** Math.min(j.failures || 0, 6))) * 1000;
        j.failures = (j.failures || 0) + 1;
        await save();
        break;
      }
    }
    return summaries();
  }
  return {
    envelope,
    request,
    refresh,
    capabilities,
    checkSize,
    generation: () => state.generation,
    meta: () => clone(state.metadata),
    async setMeta(value) {
      state.metadata = clone(value);
      await save();
    },
    status: () => ({
      paired: !!state.token,
      endpoint: state.endpoint,
      installationId: state.installationId,
      jobs: summaries(),
    }),
    async pair(address) {
      if (
        address &&
        endpoint(address) !== state.endpoint &&
        state.jobs.some((j) => !['complete', 'cancelled'].includes(j.status))
      )
        fail('QUEUE_EXISTS', '请先处理现有队列，不能把待发送记录改投其他学迹服务');
      if (address && endpoint(address) !== state.endpoint) {
        state.endpoint = endpoint(address);
        state.token = null;
        state.generation = null;
        await save();
      }
      await capabilities();
      pairing = await request(
        '/pairing/request',
        { installationId: state.installationId, displayName: 'OpenClass 独立课堂服务器' },
        { publicCall: true },
      );
      await save();
      return {
        requestId: pairing.requestId,
        verificationCode: pairing.verificationCode,
        expiresAt: pairing.expiresAt,
      };
    },
    async claim() {
      if (!pairing) fail('PAIRING_REQUIRED', '请先请求配对');
      const p = pairing;
      let data;
      try {
        data = await request(
          '/pairing/claim',
          { requestId: p.requestId, claimSecret: p.claimSecret },
          { publicCall: true },
        );
      } catch (e) {
        pairing = null;
        throw Object.assign(
          Error('领取失败。请在学迹撤销请求 ' + p.requestId + ' 后重新配对，避免遗留授权。'),
          { code: e.code },
        );
      }
      if (!data.token) return { pending: true };
      state.token = data.token;
      state.generation = data.storeGeneration;
      pairing = null;
      await save();
      return { paired: true };
    },
    async enqueue(body, payloads) {
      checkSize(body);
      if (body.entries.length < 1 || body.entries.length > 200)
        fail('INVALID_REQUEST', '每次请选择 1 至 200 组', 400);
      for (const e of body.entries) {
        if (hash(payloads[e.eventId]) !== e.payloadSha256) fail('CONTENT_CONFLICT', '正文摘要不符');
        checkSize(
          envelope({ batchId: body.batchId, eventId: e.eventId, payload: payloads[e.eventId] }),
        );
      }
      state.jobs.push({
        body: clone(body),
        payloads: clone(payloads),
        receipts: {},
        status: 'pending',
        registered: false,
      });
      try {
        await save();
      } catch (e) {
        state.jobs.pop();
        throw e;
      }
      return body.batchId;
    },
    jobs: () => clone(state.jobs),
    drain,
    async retry(id) {
      const j = state.jobs.find((j) => j.body.batchId === id);
      if (!j) fail('NOT_FOUND', '提交不存在', 404);
      if (j.body.storeGeneration !== state.generation)
        fail('STORE_RESTORED', '旧代际提交不能自动重放');
      if (!['complete', 'cancelled'].includes(j.status)) {
        j.status = 'pending';
        j.retryAt = 0;
        await save();
      }
    },
    async cancel(id) {
      const j = state.jobs.find((j) => j.body.batchId === id);
      if (!j) fail('NOT_FOUND', '提交不存在', 404);
      if (j.body.storeGeneration !== state.generation)
        fail('STORE_RESTORED', '请先核对学迹恢复后的记录');
      try {
        await request('/batches/' + encodeURIComponent(id) + '/cancel', envelope({}));
      } catch (e) {
        if (e.status !== 404 || j.registered) throw e;
      }
      j.status = 'cancelled';
      j.payloads = {};
      await save();
    },
    async close() {
      await lock.close();
      await fs.unlink(lockPath);
    },
  };
}
module.exports = { createTraceClient, defaultDirectory, hash, fail };
