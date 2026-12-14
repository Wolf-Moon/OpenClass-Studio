const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path');
const { createTraceClient, hash } = require('../electron/trace-client.cjs');
const { createClassroomTrace } = require('../electron/classroom-trace.cjs');
const { createActivities } = require('../electron/classroom-activities.cjs');
const { createRoster } = require('../electron/classroom-roster.cjs');

// Executable mock of the agreed v2 contract. It is not evidence of a live Trace implementation.
const { mockTrace } = require('./helpers/trace-v2-mock.cjs');
test('真实 v2 报文字段：快照触发者由宿主确定，选项使用 id/text', async t => {
  const f = await fixture(t);
  f.answer('p1');
  const preview = await f.trace.invoke('p1', 'trace.preview', { role: 'teacher', subjectIds: ['g2'] });
  assert.deepEqual(preview.entries[0].options, [{id:'A',text:'甲'},{id:'B',text:'乙'}]);
  await f.trace.invoke('p1','trace.confirm',{confirmationId:preview.confirmationId,trigger:{role:'teacher'}});
  const request = f.mock.calls.find(c=>c.route.endsWith('/group-snapshots')).body;
  assert.deepEqual(request.trigger,{role:'student',hostParticipantId:'p1',subjectType:'group',subjectId:'g1'});
  assert.deepEqual(f.client.jobs()[0].body.trigger,request.trigger);
  await f.trace.invoke('teacher','trace.close');
  assert.deepEqual(f.mock.calls.find(c=>c.route.endsWith('/close')).body.trigger,{role:'teacher',hostOperatorId:'local-teacher'});
});
test('自由组号由学迹解析，保留显示形式，不造学生成员',async t=>{
  const f=await fixture(t,true);await f.trace.invoke('p1','trace.selectGroup',{number:'  Ａ组  '});const state=f.trace.student('p1');assert.equal(state.groupId,'g3');assert.equal(state.groups.at(-1).number,'Ａ组');assert.deepEqual(f.mock.groups.at(-1).studentIds,[]);await assert.rejects(f.trace.invoke('p2','trace.selectGroup',{number:'a组'}),/已有设备/);assert.equal(f.mock.groups.length,3);
});
test('一项格式错误不阻塞同批其他组，部分成功不伪装整批完成',async t=>{
  const f=await fixture(t);f.answer('p1');f.answer('p2');f.mock.setInvalidTarget('g1');const r=await f.confirm('teacher',['g1','g2']);const job=f.client.jobs()[0];assert.equal(job.status,'paused');assert.equal(Object.keys(job.receipts).length,1);assert.equal(f.mock.calls.filter(c=>c.route.endsWith('/complete')).length,0);f.mock.setInvalidTarget(null);await f.client.retry(r.batchId);await f.trace.tick();assert.equal(f.client.jobs()[0].status,'complete');assert.equal(f.mock.batches.size,1);
});
test('关闭前确认的待发答案保留原快照，superseded 作为终态，不重建版本',async t=>{
  const f=await fixture(t);f.answer('p1');f.mock.setRejectSubmission(true);const r=await f.confirm();const body=f.client.jobs()[0].body;assert.notEqual(body.groupSnapshotId,'final');await f.trace.invoke('teacher','trace.close');f.mock.setRejectSubmission(false);f.mock.setSuperseded(true);await f.client.retry(r.batchId);await f.trace.tick();const job=f.client.jobs()[0];assert.deepEqual(job.body,body);assert.equal(job.status,'complete');assert.equal(Object.values(job.receipts)[0].retained,false);assert.equal(Object.values(job.receipts)[0].disposition,'superseded');assert.equal(f.mock.batches.size,1);
});
async function fixture(t,free=false) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'oc-trace-contract-')),
    mock = mockTrace();
  mock.setFree(free);
  let client = await createTraceClient({ directory, fetchImpl: mock.fetchImpl });
  t.after(async () => {
    await client.close();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const pair = await client.pair();
  assert.equal(pair.claimSecret, undefined);
  await client.claim();
  let timestamp = Date.now();
  const now = () => timestamp;
  const participants = new Map([
      ['p1', { id: 'p1', name: '平板1', lastSeen: Date.now() }],
      ['p2', { id: 'p2', name: '平板2', lastSeen: Date.now() }],
    ]),
    roster = createRoster(participants),
    activities = createActivities(participants, () => {}, roster, now);
  const a = activities.invoke('teacher', 'activity.publish', {
    id: 'vote',
    title: '选择正确选项',
    mode: 'group',
    fields: [
      {
        id: 'answer',
        label: '答案',
        type: 'choice',
        options: [
          { id: 'A', label: '甲' },
          { id: 'B', label: '乙' },
        ],
      },
    ],
  });
  let allowed = true;
  const collections = { traceSources: () => [], tracePermission: () => allowed };
  const trace = createClassroomTrace({
    client,
    activities,
    roster,
    collections,
    participants,
    now,
  });
  await trace.invoke('teacher', 'trace.bind', {
    assignmentId: 'a',
    activityId: 'vote',
    instanceId: 'instance',
    projectId: '测试课件',
  });
  await trace.invoke('p1', 'trace.selectGroup', { targetId: 'g1' });
  await trace.invoke('p2', 'trace.selectGroup', { targetId: 'g2' });
  const answer = (id, value = 'A') => {
    trace.guard('activity.submit', { id: 'vote' }, id);
    return activities.invoke(id, 'activity.submit', {
      id: 'vote',
      runId: a.runId,
      requestId: require('node:crypto').randomUUID(),
      values: { answer: value },
    });
  };
  const confirm = async (actor = 'teacher', subjectIds = ['g1']) => {
    const p = await trace.invoke(actor, 'trace.preview', { subjectIds });
    return trace.invoke(actor, 'trace.confirm', { confirmationId: p.confirmationId });
  };
  return {
    client,
    trace,
    mock,
    answer,
    confirm,
    participants,
    setTime: (v) => (timestamp = v),
    setAllowed: (v) => (allowed = v),
    directory,
    async restart() {
      await client.close();
      client = await createTraceClient({ directory, fetchImpl: mock.fetchImpl });
      this.client = client;
      return client;
    },
  };
}
test('v2 手动提交：仅一组即可归档，课堂关闭不上传答案，学生不能越权', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  assert.equal(f.mock.batches.size, 0);
  await assert.rejects(f.trace.invoke('p1', 'trace.close'), /仅教师/);
  const preview = await f.trace.invoke('p1', 'trace.preview', {
    subjectIds: ['g2'],
    role: 'teacher',
  });
  assert.equal(preview.entries.length, 1);
  assert.equal(preview.entries[0].name, '第一组');
  await f.trace.invoke('teacher', 'trace.close');
  assert.equal(f.mock.batches.size, 0);
  assert.equal(f.client.jobs().length, 0);
  await assert.rejects(f.trace.invoke('p1', 'trace.selectGroup', { targetId: 'g2' }), /不能再改变/);
  const r = await f.confirm('p1', ['g2']);
  const b = f.mock.batches.get(r.batchId).body;
  assert.equal(b.groupSnapshotId, 'final');
  assert.equal(b.entries.length, 1);
  assert.equal(b.entries[0].targetId, 'g1');
  assert.equal(b.trigger.role, 'student');
  assert.equal(f.client.jobs()[0].status, 'complete');
});
test('响应丢失后重启：原事件和 UTF-8 正文不变，查询回执，不重占版本', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  f.mock.setLoseSubmission(true);
  const r = await f.confirm();
  const before = f.client.jobs()[0];
  assert.equal(before.status, 'pending');
  f.answer('p1', 'B');
  const installation = f.client.status().installationId;
  const client = await f.restart();
  assert.equal(client.status().installationId, installation);
  await client.retry(r.batchId);
  await client.drain(() => true);
  assert.equal(client.jobs()[0].status, 'complete');
  assert.deepEqual(client.jobs()[0].body, before.body);
  assert.equal(f.mock.batches.size, 1);
  assert.equal(f.mock.calls.filter((c) => c.route === '/submissions').length, 1);
  assert.equal(client.jobs()[0].payloads && Object.keys(client.jobs()[0].payloads).length, 0);
});
test('重复确认与重新预览同一答案不重复创建版本', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  const p = await f.trace.invoke('p1', 'trace.preview');
  const first = await f.trace.invoke('p1', 'trace.confirm', { confirmationId: p.confirmationId });
  const second = await f.trace.invoke('p1', 'trace.confirm', { confirmationId: p.confirmationId });
  const third = await f.confirm('p1');
  assert.equal(first.batchId, second.batchId);
  assert.equal(first.batchId, third.batchId);
  assert.equal(f.mock.batches.size, 1);
});
test('撤销保存许可暂停发送，恢复代际绝不自动重放旧队列', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  f.mock.setRejectSubmission(true);
  const r = await f.confirm();
  f.setAllowed(false);
  await f.client.retry(r.batchId);
  await f.trace.tick();
  assert.equal(f.client.jobs()[0].status, 'paused');
  const n = f.mock.calls.filter((c) => c.route === '/submissions').length;
  await f.trace.tick();
  assert.equal(f.mock.calls.filter((c) => c.route === '/submissions').length, n);
  f.mock.setGeneration('restored');
  await f.client.pair();
  await f.client.claim();
  await assert.rejects(f.client.retry(r.batchId), (e) => e.code === 'STORE_RESTORED');
  assert.equal(f.mock.batches.size, 1);
});
test('关闭失败本地立即冻结，重启后用同一 operationId 恢复关闭，无答案入队', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  f.mock.setCloseFailure(true);
  await assert.rejects(f.trace.invoke('teacher', 'trace.close'));
  assert.equal(f.trace.status().binding.closed, true);
  assert.equal(f.client.jobs().length, 0);
  const original = f.client.meta().binding.closeOperation;
  const client = await f.restart();
  f.mock.setCloseFailure(false);
  const trace = createClassroomTrace({ client });
  await trace.invoke('teacher', 'trace.recoverClose');
  const retried = f.mock.calls.filter((c) => c.route.endsWith('/close')).at(-1).body;
  assert.deepEqual(retried, original);
  assert.equal(f.mock.batches.size, 0);
});
test('组号 01/1 分离，同组设备不能自行顶替，教师替换撤销旧身份', async (t) => {
  const f = await fixture(t);
  await assert.rejects(f.trace.invoke('p2', 'trace.selectGroup', { targetId: 'g1' }), /已有设备/);
  await f.trace.invoke('teacher', 'trace.selectGroup', {
    participantId: 'p2',
    targetId: 'g1',
    replace: true,
  });
  assert.equal(f.participants.has('p1'), false);
  assert.equal(f.trace.student('p2').groupId, 'g1');
  assert.equal(f.mock.groups[0].number, '01');
  assert.equal(f.mock.groups[1].number, '1');
});
test('超限检查按转义后的 UTF-8 请求字节，不按字符数；拒绝非回环地址', async (t) => {
  const f = await fixture(t);
  assert.throws(
    () => f.client.checkSize({ payload: '汉'.repeat(90000) }),
    (e) => e.code === 'PAYLOAD_TOO_LARGE',
  );
  assert.throws(
    () => f.client.checkSize({ payload: '"'.repeat(140000) }),
    (e) => e.code === 'PAYLOAD_TOO_LARGE',
  );
  await assert.rejects(
    f.client.pair('http://example.com/api/integration/v2'),
    (e) => e.code === 'INVALID_ENDPOINT',
  );
  assert.ok(!JSON.stringify(f.client.status()).includes('TOKEN'));
  assert.ok(!JSON.stringify(f.client.status()).includes('SECRET'));
});
test('来源保存字段逐实例校验，不能用另一个组件许可合并越权', async () => {
  const { createCollections } = require('../electron/classroom-collections.cjs');
  const c = createCollections({});
  await c.invoke('collection.bind', {
    instanceId: 'one',
    sourceKey: 'activity:vote',
    label: '题目',
    allowSaveData: true,
    fields: ['answer'],
  });
  await c.invoke('collection.bind', {
    instanceId: 'two',
    sourceKey: 'activity:vote',
    label: '另一题',
    allowSaveData: false,
    fields: ['secret'],
  });
  assert.equal(c.tracePermission('vote', [{ instanceId: 'one', allowedFields: ['answer'] }]), true);
  assert.equal(
    c.tracePermission('vote', [{ instanceId: 'two', allowedFields: ['secret'] }]),
    false,
  );
  assert.equal(
    c.tracePermission('vote', [{ instanceId: 'one', allowedFields: ['secret'] }]),
    false,
  );
  assert.equal(
    c.tracePermission('vote', [
      { instanceId: 'one', allowedFields: ['answer'] },
      { instanceId: 'two', allowedFields: ['secret'] },
    ]),
    false,
  );
});
test('截止只停止新作答，不自动上传，截止前有效答案可在截止后确认提交', async (t) => {
  const f = await fixture(t);
  f.answer('p1');
  f.setTime(Date.parse(f.mock.deadlineAt) + 1);
  assert.throws(
    () => f.answer('p1', 'B'),
    (e) => e.code === 'DEADLINE_VIOLATION',
  );
  assert.equal(f.mock.batches.size, 0);
  await f.confirm('p1');
  const body = [...f.mock.batches.values()][0].body;
  assert.ok(Date.parse(body.entries[0].acceptedAt) < Date.parse(f.mock.deadlineAt));
  assert.ok(Date.parse(body.authorizedAt) > Date.parse(f.mock.deadlineAt));
});
test('协议 v1 和时钟偏移不能通过能力握手，不降级上传', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'oc-trace-cap-'));
  let mode = 'v1';
  const client = await createTraceClient({
    directory,
    fetchImpl: async () =>
      new Response(
        JSON.stringify(
          mode === 'v1'
            ? { protocolVersion: 1, supportedProtocols: [1] }
            : {
                protocolVersion: 2,
                supportedProtocols: [2],
                serverTime: '2000-01-01T00:00:00Z',
                storeGeneration: 'g',
                features: {
                  requiresWholeClass: false,
                  groupSnapshots: true,
                  manualStudentSubmit: true,
                  closeFreezesGroups: true,
                  transportBatches: true,
                },
              },
        ),
      ),
  });
  t.after(async () => {
    await client.close();
    await fs.rm(directory, { recursive: true, force: true });
  });
  await assert.rejects(client.capabilities(), (e) => e.code === 'PROTOCOL_UNSUPPORTED');
  mode = 'clock';
  await assert.rejects(client.capabilities(), (e) => e.code === 'CLOCK_UNCERTAIN');
});
