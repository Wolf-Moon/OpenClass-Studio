const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClassroomService } = require('../electron/classroom-service.cjs');
async function fixture(t) {
  const service = createClassroomService();
  t.after(() => service.stop());
  const state = await service.control('start', { title: '课堂测试', localOnly: true });
  const base = state.urls[0];
  const request = async (route, data, token, extra = {}) => {
    const response = await fetch(base + 'api/' + route, {
      method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: response.status, data: await response.json() };
  };
  const join = async name => (await request('join', { name, code: state.code })).data;
  return { service, state, base, request, join };
}
test('join, submit, retry deduplication and student isolation', async t => {
  const { service, request, join } = await fixture(t);
  const a = await join('学生甲'), b = await join('学生乙');
  const first = await request('submit', { requestId: 'once', text: '我的作品' }, a.token);
  assert.equal(first.status, 200);
  const retry = await request('submit', { requestId: 'once', text: '我的作品' }, a.token);
  assert.equal(first.data.id, retry.data.id);
  assert.equal((await request('submit', { requestId: 'once', text: '不同内容' }, a.token)).status, 409);
  await service.control('message', { text: '给甲的反馈', recipientId: a.participantId });
  await service.control('message', { text: '全体通知' });
  const own = (await request('state', undefined, a.token)).data.messages;
  const other = (await request('state', undefined, b.token)).data.messages;
  assert(own.some(m => m.text === '给甲的反馈'));
  assert(other.some(m => m.text === '全体通知'));
  assert(!other.some(m => m.text === '我的作品' || m.text === '给甲的反馈' || m.name === '学生甲'));
  const teacher = await service.control('status');
  assert.equal(teacher.messages.filter(m => m.type === 'submission.received').length, 1);
  assert.equal(teacher.participants.length, 2);
  assert(!JSON.stringify(teacher).includes(a.token));
});
test('reject wrong code, anonymous writes, cross origin and invalid payload', async t => {
  const { request, join, base } = await fixture(t);
  assert.equal((await request('join', { code: 'wrong', name: '甲' })).status, 403);
  assert.equal((await request('submit', { requestId: '1', text: 'bad' })).status, 401);
  const a = await join('甲');
  assert.equal((await request('submit', { requestId: '1', text: 'bad' }, a.token, { Origin: 'https://evil.invalid' })).status, 403);
  assert.equal((await request('submit', { requestId: '1', text: 'x'.repeat(4001) }, a.token)).status, 400);
  assert.equal((await request('submit', { requestId: '1', text: 'x'.repeat(20000) }, a.token)).status, 413);
  assert.equal((await request('stop', {}, a.token)).status, 404);
  const page = await fetch(base);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.match(await page.text(), /加入课堂/);
  assert.equal((await fetch(base + 'student.js')).status, 200);
  assert.equal((await fetch(base + '../package.json')).status, 401);
});
test('restarting classroom invalidates credentials and clears all records', async t => {
  const { service, join } = await fixture(t);
  const a = await join('甲');
  await service.stop();
  assert.deepEqual(await service.control('status'), { active: false });
  const next = await service.control('start', { localOnly: true });
  assert.equal(next.participants.length, 0);
  const response = await fetch(next.urls[0] + 'api/state', { headers: { Authorization: `Bearer ${a.token}` } });
  assert.equal(response.status, 401);
});
test('bounded joining and concurrent repeated requests', async t => {
  const { request, join, service } = await fixture(t);
  const a = await join('甲');
  const results = await Promise.all(Array.from({ length: 12 }, () => request('submit', { requestId: 'same', text: 'once' }, a.token)));
  assert.equal(new Set(results.map(r => r.data.id)).size, 1);
  assert(results.every(r => r.status === 200));
  assert.equal((await service.control('status')).messages.length, 2);
  for (let i = 0; i < 29; i++) await request('join', { code: 'wrong', name: '甲' });
  assert.equal((await request('join', { code: 'wrong', name: '甲' })).status, 429);
});
