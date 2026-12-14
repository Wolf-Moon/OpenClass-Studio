const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClassroomService } = require('../electron/classroom-service.cjs');
async function fixture(t) {
  const service = createClassroomService();
  t.after(() => service.stop());
  const state = await service.control('start', { localOnly: true });
  const request = async (route, input, token) => {
    const response = await fetch(state.urls[0] + 'api/' + route, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(input),
    });
    return { status: response.status, data: await response.json() };
  };
  const a = (await request('join', { name: '甲', code: state.code })).data,
    b = (await request('join', { name: '乙', code: state.code })).data;
  const student = (who, operation, payload = {}) =>
    request('transfer', { operation, payload }, who.token);
  const teacher = (operation, payload = {}) => service.control('transfer', { operation, payload });
  return { service, a, b, student, teacher };
}
test('真实HTTP分块上传、续传、去重、下载校验与教师分发隔离', async (t) => {
  const { a, b, student, teacher } = await fixture(t);
  const payload = { requestId: 'one', name: '../作品.txt', mime: 'text/plain', size: 6 };
  const start = await student(a, 'file.begin', payload);
  assert.equal(start.status, 200);
  const id = start.data.id;
  assert.equal((await student(a, 'file.begin', payload)).data.id, id);
  assert.equal((await student(a, 'file.begin', { ...payload, size: 7 })).status, 409);
  const chunk = { id, offset: 0, base64: Buffer.from('abc').toString('base64') };
  assert.equal((await student(a, 'file.append', chunk)).data.received, 3);
  assert.equal((await student(a, 'file.append', chunk)).data.received, 3);
  assert.equal((await student(a, 'file.append', { ...chunk, base64: 'ZGVm' })).status, 409);
  assert.equal((await student(b, 'file.read', { id })).status, 403);
  assert.equal((await student(a, 'file.finish', { id })).status, 409);
  await student(a, 'file.append', { id, offset: 3, base64: 'ZGVm' });
  const done = (await student(a, 'file.finish', { id })).data;
  assert.equal(done.complete, true);
  assert.equal(
    done.sha256,
    require('node:crypto').createHash('sha256').update('abcdef').digest('hex'),
  );
  assert.equal(
    Buffer.from((await teacher('file.read', { id })).base64, 'base64').toString(),
    'abcdef',
  );
  await teacher('file.publish', { id, recipients: [b.participantId] });
  assert.equal(
    (await student(b, 'file.read', { id, offset: 2, length: 3 })).data.base64,
    Buffer.from('cde').toString('base64'),
  );
  assert.equal((await student(b, 'file.cancel', { id })).status, 403);
  assert.equal((await student(a, 'file.publish', { id, recipients: ['*'] })).status, 403);
  await teacher('file.remove', { id });
  assert.equal((await student(a, 'file.status', { id })).status, 404);
});
test('分段媒体未结束即可读取，事件隔离，结束课堂撤销文件及身份', async (t) => {
  const { service, a, b, student, teacher } = await fixture(t);
  const stream = (
    await student(a, 'stream.begin', {
      requestId: 'live',
      name: 'live.webm',
      mime: 'video/webm;codecs=vp8',
      channel: 'test',
    })
  ).data;
  await student(a, 'stream.append', { id: stream.id, offset: 0, base64: 'YWJj' });
  assert.equal((await teacher('stream.read', { id: stream.id })).complete, false);
  assert.equal((await teacher('stream.manifest', { id: stream.id })).segments.length, 1);
  const own = (await student(a, 'events')).data,
    other = (await student(b, 'events')).data;
  assert(own.events.some((e) => e.type === 'stream.progress'));
  assert.equal(other.events.length, 0);
  await student(a, 'stream.finish', { id: stream.id });
  await service.stop();
  await service.control('start', { localOnly: true });
  await assert.rejects(() => teacher('file.status', { id: stream.id }), /不存在/);
});
test('RTC会话需接受，定向信令隔离与教师授权学生互连', async (t) => {
  const { a, b, student, teacher } = await fixture(t);
  assert.equal(
    (await student(a, 'rtc.open', { target: b.participantId, kind: 'video' })).status,
    403,
  );
  await teacher('rtc.authorize', { from: a.participantId, to: b.participantId, allow: true });
  const id = (await student(a, 'rtc.open', { target: b.participantId, kind: 'video' })).data.id;
  assert.equal(
    (await student(a, 'rtc.signal', { id, type: 'offer', value: { type: 'offer', sdp: 'test' } }))
      .status,
    409,
  );
  assert.equal((await student(a, 'rtc.accept', { id })).status, 409);
  await student(b, 'rtc.accept', { id });
  await student(a, 'rtc.signal', { id, type: 'offer', value: { type: 'offer', sdp: 'test' } });
  assert.equal((await student(b, 'rtc.poll', { id })).data.signals.length, 1);
  assert.equal((await student(a, 'rtc.poll', { id })).data.signals.length, 0);
  await teacher('rtc.authorize', { from: a.participantId, to: b.participantId, allow: false });
  assert.equal((await student(a, 'rtc.poll', { id })).status, 404);
});
