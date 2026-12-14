// Host-owned transport primitives. No component paths, scripts or remote URLs are executed.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
function createTransferHub(hasParticipant) {
  const files = new Map(),
    calls = new Map(),
    events = [],
    peerGrants = new Set();
  let folder,
    sequence = 0,
    total = 0,
    sessionId = '';
  const limits = {
    chunk: 1024 * 1024,
    file: 1024 * 1024 * 1024,
    total: 4 * 1024 * 1024 * 1024,
    files: 256,
    calls: 32,
    segments: 8192,
  };
  const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
  };
  const text = (v, max = 120) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) fail(400, '字段为空或过长');
    return v.trim();
  };
  const integer = (v, min, max) => {
    if (!Number.isSafeInteger(v) || v < min || v > max) fail(400, '数值越界');
    return v;
  };
  const known = (id) => id === 'teacher' || hasParticipant(id);
  const allowed = (actor, f) =>
    actor === 'teacher' ||
    actor === f.owner ||
    f.recipients.includes(actor) ||
    f.recipients.includes('*');
  const meta = (f) => ({
    id: f.id,
    owner: f.owner,
    name: f.name,
    mime: f.mime,
    kind: f.kind,
    size: f.size,
    received: f.received,
    complete: f.complete,
    sha256: f.sha256,
    chunks: f.chunks.length,
    channel: f.channel,
  });
  const waiters = new Set();
  const visible = (entry, actor) => (entry.recipients.includes(actor) || entry.recipients.includes('*')) &&
    (!entry.permitted || entry.permitted(actor));
  const emit = (type, payload, recipients, permitted) => {
    const e = {
      id: randomUUID(),
      sessionId,
      sequence: ++sequence,
      namespace: 'openclass.transport.v1',
      type,
      time: Date.now(),
      ...payload,
    };
    const entry = { e, recipients: [...new Set(['teacher', ...recipients])], permitted };
    events.push(entry);
    if (events.length > 2048) events.shift();
    for (const waiter of waiters)
      if (visible(entry, waiter.actor) && waiter.accept(e)) waiter.finish();
    return e;
  };
  function watch(actor, after, accept, signal) {
    if (!known(actor)) fail(401, '课堂身份失效');
    if (after === undefined) return { cursor: sequence, reset: true, events: [] };
    integer(after, 0, Number.MAX_SAFE_INTEGER);
    const result = () => {
      const reset = after > sequence || (events.length > 0 && after < events[0].e.sequence - 1);
      return { cursor: sequence, reset, events: reset ? [] : events
        .filter(x => x.e.sequence > after && visible(x,actor) && accept(x.e)).map(x => x.e) };
    };
    const ready = result();
    if (ready.reset || ready.events.length || signal.aborted) return ready;
    if ([...waiters].filter(w => w.actor === actor).length >= 4) fail(429,'等待连接过多');
    return new Promise(resolve => {
      const waiter = {actor, accept, finish() {
        clearTimeout(timer);
        signal.removeEventListener('abort',waiter.finish);
        waiters.delete(waiter);
        resolve(known(actor) && !signal.aborted ? result() : {cursor:sequence,reset:true,events:[]});
      }};
      const timer = setTimeout(waiter.finish, 20000);
      signal.addEventListener('abort',waiter.finish,{once:true});
      waiters.add(waiter);
    });
  }
  const get = (actor, id, write = false) => {
    const f = files.get(id);
    if (!f) fail(404, '文件不存在');
    if (write ? actor !== f.owner && actor !== 'teacher' : !allowed(actor, f))
      fail(403, '无文件权限');
    return f;
  };
  const recipients = (actor, list) => {
    if (!Array.isArray(list)) fail(400, '接收者须为列表');
    if (actor !== 'teacher') {
      if (list?.some((x) => x !== 'teacher')) fail(403, '学生文件只能先提交教师');
      return ['teacher'];
    }
    if (!Array.isArray(list) || list.length > 200 || list.some((x) => x !== '*' && !known(x)))
      fail(400, '接收者无效');
    return [...new Set(list)];
  };
  function invoke(actor, op, p = {}) {
    if (typeof op !== 'string' || op.length > 80) fail(400, '操作名称无效');
    if (!known(actor)) fail(401, '课堂身份失效');
    if (!p || typeof p !== 'object' || Array.isArray(p)) fail(400, '参数须为对象');
    if (op === 'capabilities')
      return {
        version: 1,
        limits,
        files: true,
        streams: true,
        rtc: true,
        namespace: 'openclass.transport.v1',
      };
    if (op === 'events') {
      const after = integer(p.after ?? 0, 0, Number.MAX_SAFE_INTEGER);
      return {
        sessionId,
        cursor: sequence,
        reset: after > sequence || (events.length > 0 && after < events[0].e.sequence - 1),
        events: events
          .filter(
            (x) =>
              x.e.sequence > (after > sequence ? 0 : after) &&
              visible(x, actor),
          )
          .map((x) => x.e),
      };
    }
    if (op === 'file.begin' || op === 'stream.begin') {
      const requestId = text(p.requestId),
        channel = text(p.channel || 'default', 80);
      const name = text(p.name).replace(/[\\/\x00-\x1f]/g, '_'),
        mime = text(p.mime || 'application/octet-stream', 160);
      if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-zA-Z0-9=., "'-]+)?$/.test(mime))
        fail(400, 'MIME无效');
      const kind = op === 'stream.begin' ? 'stream' : 'file';
      if (kind === 'stream' && !/^(video|audio)\/(mp4|webm|ogg)/.test(mime))
        fail(415, '流须使用浏览器支持的音视频分段格式');
      const size = kind === 'file' ? integer(p.size, 0, limits.file) : null;
      const audience = recipients(actor, p.recipients || ['teacher']);
      const fingerprint = JSON.stringify({ name, mime, kind, size, channel, audience });
      const old = [...files.values()].find((f) => f.owner === actor && f.requestId === requestId);
      if (old) {
        if (old.fingerprint !== fingerprint) fail(409, '提交编号内容冲突');
        return meta(old);
      }
      if (files.size >= limits.files) fail(409, '本次课堂文件数量已满');
      folder ??= fs.mkdtempSync(path.join(os.tmpdir(), 'openclass-transfer-'));
      const id = randomUUID(),
        disk = path.join(folder, id);
      fs.writeFileSync(disk, Buffer.alloc(0), { flag: 'wx' });
      const f = {
        id,
        disk,
        owner: actor,
        requestId,
        fingerprint,
        name,
        mime,
        kind,
        size,
        channel,
        recipients: audience,
        received: 0,
        chunks: [],
        complete: false,
        hash: createHash('sha256'),
      };
      files.set(id, f);
      emit(kind + '.started', { file: meta(f) }, [actor, ...audience]);
      return meta(f);
    }
    if (op === 'file.list')
      return {
        files: [...files.values()]
          .filter((f) => allowed(actor, f) && (!p.channel || f.channel === p.channel))
          .map(meta),
      };
    if (op === 'file.status') return meta(get(actor, p.id));
    if (op === 'file.append' || op === 'stream.append') {
      const f = get(actor, p.id, true);
      if (f.complete) fail(409, '文件已完成');
      const offset = integer(p.offset, 0, limits.file);
      if (
        typeof p.base64 !== 'string' ||
        p.base64.length > Math.ceil(limits.chunk / 3) * 4 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(p.base64)
      )
        fail(400, '分块编码无效');
      const bytes = Buffer.from(p.base64, 'base64');
      if (!bytes.length || bytes.length > limits.chunk) fail(413, '分块大小无效');
      const digest = createHash('sha256').update(bytes).digest('hex');
      if (offset < f.received) {
        const old = f.chunks.find((c) => c.offset === offset);
        if (old?.length === bytes.length && old.hash === digest) return meta(f);
        fail(409, '重传内容冲突');
      }
      if (offset !== f.received) fail(409, '分块不连续，请读取status后续传');
      if (f.chunks.length >= limits.segments) fail(409, '分段数量已满，请结束本次传输');
      if (
        f.received + bytes.length > (f.size ?? limits.file) ||
        total + bytes.length > limits.total
      )
        fail(413, '文件或课堂容量超限');
      fs.appendFileSync(f.disk, bytes);
      f.hash.update(bytes);
      f.chunks.push({ offset, length: bytes.length, hash: digest });
      f.received += bytes.length;
      total += bytes.length;
      emit(f.kind + '.progress', { file: meta(f) }, [f.owner, ...f.recipients]);
      return meta(f);
    }
    if (op === 'file.finish' || op === 'stream.finish') {
      const f = get(actor, p.id, true);
      if (f.complete) return meta(f);
      if (f.size !== null && f.received !== f.size) fail(409, '尚未收到完整文件');
      const digest = f.hash.copy().digest('hex');
      if (p.sha256 && p.sha256 !== digest) fail(409, '文件摘要不符');
      f.sha256 = digest;
      f.complete = true;
      emit(f.kind + '.completed', { file: meta(f) }, [f.owner, ...f.recipients]);
      return meta(f);
    }
    if (op === 'file.read' || op === 'stream.read') {
      const f = get(actor, p.id),
        offset = integer(p.offset ?? 0, 0, f.received),
        length = integer(p.length ?? limits.chunk, 1, limits.chunk);
      const size = Math.min(length, f.received - offset),
        buffer = Buffer.alloc(size),
        fd = fs.openSync(f.disk, 'r');
      try {
        fs.readSync(fd, buffer, 0, size, offset);
      } finally {
        fs.closeSync(fd);
      }
      return {
        id: f.id,
        offset,
        base64: buffer.toString('base64'),
        available: f.received,
        complete: f.complete,
        mime: f.mime,
      };
    }
    if (op === 'stream.manifest') {
      const f = get(actor, p.id);
      return { ...meta(f), segments: f.chunks.map(({ offset, length }) => ({ offset, length })) };
    }
    if (op === 'file.publish') {
      if (actor !== 'teacher') fail(403, '只有教师可以分发文件');
      const f = get(actor, p.id);
      f.recipients = recipients(actor, p.recipients);
      emit('file.shared', { file: meta(f) }, [f.owner, ...f.recipients]);
      return meta(f);
    }
    if (op === 'file.remove' || op === 'file.cancel' || op === 'stream.cancel') {
      const f = get(actor, p.id, true);
      files.delete(f.id);
      total -= f.received;
      fs.unlinkSync(f.disk);
      emit('file.removed', { fileId: f.id }, [f.owner, ...f.recipients]);
      return { removed: true };
    }
    if (op === 'rtc.authorize') {
      if (actor !== 'teacher') fail(403, '只有教师可以授权学生间连接');
      if (!known(p.from) || !known(p.to) || p.from === p.to) fail(400, '连接双方无效');
      const key = [p.from, p.to].sort().join('/');
      if (p.allow === true) peerGrants.add(key);
      else {
        peerGrants.delete(key);
        for (const [id, c] of calls)
          if ([c.from, c.to].sort().join('/') === key) {
            calls.delete(id);
            emit('rtc.closed', { callId: id }, [c.from, c.to]);
          }
      }
      return { allowed: p.allow === true };
    }
    if (op === 'rtc.open') {
      const target = text(p.target);
      if (
        !known(target) ||
        target === actor ||
        (actor !== 'teacher' &&
          target !== 'teacher' &&
          !peerGrants.has([actor, target].sort().join('/')))
      )
        fail(403, '学生间连接需要教师授权');
      if (calls.size >= limits.calls) fail(409, '实时会话数量已满');
      if (!['audio', 'video', 'screen'].includes(p.kind)) fail(400, '实时媒体类型无效');
      const c = {
        id: randomUUID(),
        from: actor,
        to: target,
        kind: p.kind,
        state: 'offered',
        signals: [],
        next: 0,
      };
      calls.set(c.id, c);
      emit(
        'rtc.offered',
        { call: { id: c.id, from: actor, to: target, kind: c.kind, state: c.state } },
        [actor, target],
      );
      return { id: c.id };
    }
    if (op.startsWith('rtc.')) {
      const c = calls.get(p.id);
      if (!c) fail(404, '会话不存在');
      if (![c.from, c.to].includes(actor)) fail(403, '无会话权限');
      if (op === 'rtc.accept') {
        if (actor !== c.to || c.state !== 'offered') fail(409, '不可接受此会话');
        c.state = 'accepted';
        emit('rtc.accepted', { callId: c.id }, [c.from, c.to]);
        return { accepted: true };
      }
      if (op === 'rtc.close') {
        calls.delete(c.id);
        emit('rtc.closed', { callId: c.id }, [c.from, c.to]);
        return { closed: true };
      }
      if (op === 'rtc.signal') {
        if (c.state !== 'accepted') fail(409, '接收者尚未接受');
        if (
          !['offer', 'answer', 'candidate'].includes(p.type) ||
          typeof p.value !== 'object' ||
          !p.value ||
          JSON.stringify(p.value).length > 131072
        )
          fail(400, '信令无效');
        if (c.signals.length >= 512) fail(409, '会话信令数量超限');
        c.signals.push({ sequence: ++c.next, from: actor, type: p.type, value: p.value });
        return { sequence: c.next };
      }
      if (op === 'rtc.poll') {
        const after = integer(p.after ?? 0, 0, Number.MAX_SAFE_INTEGER);
        return {
          state: c.state,
          cursor: c.next,
          signals: c.signals.filter((s) => s.sequence > after && s.from !== actor),
        };
      }
    }
    fail(400, '未知传输操作');
  }
  function close() {
    files.clear();
    calls.clear();
    peerGrants.clear();
    events.length = 0;
    sequence = 0;
    for (const waiter of waiters) waiter.finish();
    total = 0;
    if (folder) {
      const target = path.resolve(folder),
        parent = path.resolve(os.tmpdir());
      if (
        path.dirname(target) !== parent ||
        !path.basename(target).startsWith('openclass-transfer-')
      )
        throw Error('临时目录校验失败');
      fs.rmSync(target, { recursive: true, force: true });
      folder = undefined;
    }
  }
  return {
    // Trusted host-only archive helpers; never exposed through invoke().
    source(id) {
      const f = get('teacher', id);
      if (!f.complete) fail(409, '文件尚未上传完成');
      return { ...meta(f), disk: f.disk };
    },
    async createDownload(name, mime, stream, check = () => {}) {
      const m = invoke('teacher', 'file.begin', { requestId: randomUUID(), name, mime, size: 0, channel: 'host.download', recipients: ['teacher'] });
      const f = files.get(m.id);
      try {
        const { Transform } = require('node:stream');
        const { pipeline } = require('node:stream/promises');
        const meter = new Transform({ transform(chunk, encoding, done) {
          try {
            check();
            if (!files.has(f.id)) fail(409, '课堂已结束');
            if (f.received + chunk.length > limits.file || total + chunk.length > limits.total) fail(413, '下载包超过课堂文件容量，请分批下载');
            f.received += chunk.length; total += chunk.length; f.hash.update(chunk);
            done(null, chunk);
          } catch (e) { done(e); }
        } });
        await pipeline(stream, meter, fs.createWriteStream(f.disk));
        check(); f.size = f.received;
        return invoke('teacher', 'file.finish', { id: f.id });
      } catch (e) {
        if (files.has(f.id)) invoke('teacher', 'file.remove', { id: f.id });
        throw e;
      }
    },
    invoke,
    watch,
    emit,
    close,
    start: (id) => {
      sessionId = id;
    },
  };
}
module.exports = { createTransferHub };
