const { randomUUID } = require('node:crypto');
const { hash, fail } = require('./trace-client.cjs');
const copy = (x) => JSON.parse(JSON.stringify(x));
// Authoritative adapter: browser requests contain selections, never credentials, answers or actor roles.
function createClassroomTrace({
  client,
  activities,
  roster,
  collections,
  participants,
  now = Date.now,
}) {
  let binding = null,
    selected = new Map(),
    previews = new Map(),
    tail = Promise.resolve();
  const serial = (fn) => {
    const job = tail.then(fn);
    tail = job.catch(() => {});
    return job;
  };
  const permission = (source) =>
    collections.tracePermission(source.activityId, source.selectedInstances);
  function active() {
    if (!binding) fail('NOT_BOUND', '请先绑定学迹作业');
    return binding;
  }
  function group(actor) {
    const id = selected.get(actor);
    if (!id) fail('GROUP_REQUIRED', '请先选择学迹小组', 403);
    return id;
  }
  function groups() {
    return copy(active().session.groups);
  }
  function guard(op, p, actor = 'teacher') {
    if (!binding) return;
    if (op === 'group.assign' || op === 'group.rename' || op === 'roster.removeOffline')
      fail('GROUPS_MANAGED', '学迹绑定期间请使用学迹分组入口；关闭后不能改组');
    if (op === 'activity.submit' && p.id === binding.activityId) {
      group(actor);
      if (now() > Date.parse(binding.assignment.deadlineAt))
        fail('DEADLINE_VIOLATION', '本题已截止，不能提交新答案；已有答案仍可手动交给学迹');
    }
    if (op === 'activity.control' && p.id === binding.activityId && p.action === 'restart')
      fail('BOUND_RUN', '本轮已绑定学迹，请另建活动，避免重置已确认的来源');
  }
  function student(actor) {
    if (!binding) return null;
    return {
      title: binding.assignment.title,
      deadlineAt: binding.assignment.deadlineAt,
      closed: binding.closed,
      activityId: binding.activityId,
      groupId: selected.get(actor) || null,
      groupMode: binding.session.groupMode,
      groups: binding.session.groups.map((g) => ({
        id: g.targetId,
        number: g.number,
        name: g.name,
      })),
    };
  }
  function status() {
    return {
      ...client.status(),
      binding: binding
        ? {
            ...student('teacher'),
            sessionTitle: binding.session.title,
            closed: binding.closed,
            closePending: !!binding.closeOperation && !binding.finalSnapshot,
            selected: [...selected].map(([participantId, targetId]) => ({
              participantId,
              targetId,
            })),
          }
        : null,
    };
  }
  async function persist() {
    await client.setMeta(binding ? { binding } : {});
  }
  function trigger(actor) {
    return actor === 'teacher'
      ? { role: 'teacher', hostOperatorId: 'local-teacher' }
      : { role: 'student', hostParticipantId: actor, subjectType: 'group', subjectId: group(actor) };
  }
  async function snapshot(final = false, actor = 'teacher') {
    const b = active();
    if (b.finalSnapshot) return b.finalSnapshot;
    if (b.closed && !final) fail('CLOSE_PENDING', '关闭尚未得到学迹确认，请先重试关闭');
    const body =
      final && b.closeOperation
        ? b.closeOperation
        : client.envelope({
            operationId: randomUUID(),
            expectedGroupRevision: b.session.groupRevision,
            groups: groups(),
            trigger: trigger(actor),
          });
    if (final) {
      b.closed = true;
      b.closeOperation = body;
      await persist();
    }
    const result = await client.request(
      '/sessions/' + encodeURIComponent(b.session.id) + (final ? '/close' : '/group-snapshots'),
      body,
    );
    if (!result.snapshot?.id || result.snapshot.kind !== (final ? 'final' : 'at_submission'))
      fail('INVALID_RESPONSE', '学迹分组快照返回不完整', 502);
    b.session.groupRevision = result.groupRevision;
    if (final) b.finalSnapshot = result.snapshot;
    await persist();
    return result.snapshot;
  }
  async function invoke(actor, op, p = {}) {
    const teacher = () => {
      if (actor !== 'teacher') fail('SCOPE_DENIED', '仅教师可执行此操作', 403);
    };
    if (op === 'trace.student') return student(actor);
    if (op === 'trace.status') {
      teacher();
      const recovery = client.meta().binding;
      return {
        ...status(),
        recoveryClose:
          !binding && recovery?.closeOperation && !recovery.finalSnapshot
            ? { sessionTitle: recovery.session.title }
            : null,
      };
    }
    if (op === 'trace.recoverClose') {
      teacher();
      const old = client.meta().binding;
      if (!old?.closeOperation || old.finalSnapshot) fail('NOT_FOUND', '没有待确认的关闭操作');
      if (old.closeOperation.storeGeneration !== client.generation())
        fail('STORE_RESTORED', '旧代际关闭操作须先人工核对');
      const r = await client.request(
        '/sessions/' + encodeURIComponent(old.session.id) + '/close',
        old.closeOperation,
      );
      old.finalSnapshot = r.snapshot;
      await client.setMeta({ binding: old });
      return { closed: true };
    }
    if (op === 'trace.catalog') {
      teacher();
      return client.refresh();
    }
    if (op === 'trace.pair') {
      teacher();
      return client.pair(p.endpoint);
    }
    if (op === 'trace.claim') {
      teacher();
      return client.claim();
    }
    if (op === 'trace.sources') {
      teacher();
      return activities
        .invoke('teacher', 'activity.list')
        .filter(
          (a) =>
            a.mode === 'group' &&
            a.fields.length === 1 &&
            a.fields[0].type === 'choice' &&
            a.fields[0].id === 'answer',
        )
        .map((a) => ({ id: a.id, title: a.title, instances: collections.traceSources(a.id) }));
    }
    if (op === 'trace.bind') {
      teacher();
      if (binding) fail('ALREADY_BOUND', '当前课堂已绑定作业，请结束服务后开启新的课堂');
      const recovery=client.meta().binding;
      if(recovery?.closeOperation&&!recovery.finalSnapshot)fail('CLOSE_PENDING','请先恢复确认上次关闭操作，再绑定新作业');
      const catalog = await client.refresh(),
        assignment = catalog.assignments.find((a) => a.id === p.assignmentId),
        session = catalog.sessions.find((s) => s.id === assignment?.sessionId);
      if (
        !assignment ||
        !session ||
        assignment.targetType !== 'group' ||
        !Number.isFinite(Date.parse(assignment.deadlineAt))
      )
        fail('INVALID_ASSIGNMENT', '请选择有效的小组作业', 400);
      const a = activities.invoke('teacher', 'activity.export', { id: p.activityId });
      if (
        a.mode !== 'group' ||
        a.fields.length !== 1 ||
        a.fields[0].type !== 'choice' ||
        a.fields[0].id !== 'answer'
      )
        fail('UNSUPPORTED_SOURCE', '首轮只支持答案字段为 answer 的小组单题投票', 400);
      const instances = [{ instanceId: p.instanceId, allowedFields: [a.fields[0].id] }];
      if (!collections.tracePermission(a.id, instances))
        fail(
          'SAVE_PERMISSION_REQUIRED',
          '请在所选组件开启允许保存数据，且明确允许此题的答案字段',
          403,
        );
      if (!p.projectId || typeof p.projectId !== 'string' || p.projectId.length > 160)
        fail('INVALID_SOURCE', '课件名称不能为空', 400);
      binding = {
        assignment: copy(assignment),
        session: copy(session),
        activityId: a.id,
        runId: a.runId,
        source: {
          projectId: p.projectId,
          activityId: a.id,
          runId: a.runId,
          selectedInstances: instances,
        },
        closed: session.status === 'closed',
        finalSnapshot: session.groupSnapshotId
          ? { id: session.groupSnapshotId, kind: 'final', groups: session.groups }
          : null,
      };
      await persist();
      return status();
    }
    if (op === 'trace.selectGroup') {
      const b = active();
      const member = actor === 'teacher' ? p.participantId : actor;
      if (!participants.has(member)) fail('NO_PARTICIPANT', '学生连接已失效', 401);
      if (b.closed) fail('GROUPS_FROZEN', '课堂已关闭，分组不能再改变');
      let g = b.session.groups.find((g) => g.targetId === p.targetId);
      if (!g && b.session.groupMode === 'free') {
        if (
          typeof p.number !== 'string' ||
          p.number.normalize('NFKC').trim().length < 1 ||
          p.number.length > 30 ||
          /[\x00-\x1f\x7f]/.test(p.number)
        )
          fail('INVALID_GROUP', '组号须为 1 至 30 字且不能含控制字符', 400);
        const r = await client.request(
          '/groups/resolve',
          client.envelope({ sessionId: b.session.id, number: p.number }),
        );
        const fresh = await client.refresh(),
          s = fresh.sessions.find((s) => s.id === b.session.id);
        if (!s) fail('SCOPE_DENIED', '课堂授权已变化', 403);
        b.session = copy(s);
        g = b.session.groups.find((g) => g.targetId === r.targetId);
      }
      if (!g) fail('INVALID_GROUP', '请选择有效的小组', 400);
      const other = [...selected].find(([id, target]) => id !== member && target === g.targetId);
      if (other) {
        if (actor !== 'teacher' || p.replace !== true)
          fail('DEVICE_IN_USE', '本组已有设备，请在原设备重连或请教师批准替换');
        selected.delete(other[0]);
        participants.delete(other[0]);
      }
      selected.set(member, g.targetId);
      roster.invoke('teacher', 'group.assign', { participantId: member, group: g.targetId });
      // Stable target ID is the group key. Trace names are shown by this dedicated panel.
      return student(member);
    }
    if (op === 'trace.close') {
      teacher();
      await snapshot(true);
      return status();
    }
    if (op === 'trace.preview') {
      const b = active();
      if (!permission(b.source))
        fail('SAVE_PERMISSION_REQUIRED', '所选组件尚未允许保存该答案字段', 403);
      const a = activities.invoke('teacher', 'activity.export', { id: b.activityId });
      if (a.runId !== b.runId) fail('RUN_CHANGED', '来源活动轮次已变化');
      const subjectIds = actor === 'teacher' ? p.subjectIds : [group(actor)];
      if (
        !Array.isArray(subjectIds) ||
        !subjectIds.length ||
        new Set(subjectIds).size !== subjectIds.length
      )
        fail('NO_SELECTION', '请选择需要提交的小组', 400);
      const entries = subjectIds.map((id) => {
        const g = b.session.groups.find((g) => g.targetId === id),
          s = a.submissions.find((s) => s.key === id);
        if (!g || !s) fail('NO_ANSWER', '所选小组尚无答案，请只选择已有答案的小组', 400);
        if (s.time > Date.parse(b.assignment.deadlineAt))
          fail('DEADLINE_VIOLATION', '该答案接收时间晚于作业截止，不能归档');
        const f = a.fields[0],
          payload = JSON.stringify({ title: a.title, answer: s.values[f.id], options: f.options.map(o => ({ id: o.id, text: o.label })) });
        return { targetId: id, name: g.name, acceptedAt: new Date(s.time).toISOString(), payload };
      });
      const confirmationId = randomUUID();
      if (previews.size >= 200) previews.clear();
      const preview = {
        actor,
        entries,
        expires: now() + 300000,
        binding: b,
        groupRevision: b.session.groupRevision,
        closed: b.closed,
        confirmed: null,
      };
      // Check actual escaped body size before asking a teacher/student to confirm.
      for (const e of entries)
        client.checkSize(
          client.envelope({ batchId: confirmationId, eventId: randomUUID(), payload: e.payload }),
        );
      previews.set(confirmationId, preview);
      return {
        confirmationId,
        assignment: b.assignment.title,
        deadlineAt: b.assignment.deadlineAt,
        entries: entries.map((e) => ({
          name: e.name,
          ...JSON.parse(e.payload),
          acceptedAt: e.acceptedAt,
        })),
        notice: '仅本次确认的答案、题目和选项会交给学迹。不会自动提交其他小组。',
      };
    }
    if (op === 'trace.confirm') {
      const preview = previews.get(p.confirmationId),
        b = active();
      if (!preview || preview.actor !== actor) fail('INVALID_CONFIRMATION', '请重新预览并确认提交');
      if (preview.confirmed) return { batchId: preview.confirmed, duplicate: true };
      if (
        preview.expires < now() ||
        preview.binding !== b ||
        preview.groupRevision !== b.session.groupRevision ||
        preview.closed !== b.closed
      )
        fail('PREVIEW_CHANGED', '分组或课堂状态已变化，请重新预览');
      if (actor !== 'teacher' && preview.entries.some((e) => e.targetId !== group(actor)))
        fail('SCOPE_DENIED', '当前身份不能提交此前小组的答案', 403);
      if (!permission(b.source)) fail('SAVE_PERMISSION_REQUIRED', '保存许可已关闭', 403);
      const duplicate = client
        .jobs()
        .find(
          (j) =>
            j.body.assignmentId === b.assignment.id &&
            j.body.source.runId === b.runId &&
            j.body.trigger.role === (actor === 'teacher' ? 'teacher' : 'student') &&
            (actor === 'teacher' || j.body.trigger.hostParticipantId === actor) &&
            j.body.entries.length === preview.entries.length &&
            j.body.entries.every(
              (e, i) =>
                e.targetId === preview.entries[i].targetId &&
                e.acceptedAt === preview.entries[i].acceptedAt &&
                e.payloadSha256 === hash(preview.entries[i].payload),
            ),
        );
      if (duplicate) {
        preview.confirmed = duplicate.body.batchId;
        return { batchId: preview.confirmed, duplicate: true };
      }
      const oldJobs = client
        .jobs()
        .filter(
          (j) =>
            j.body.assignmentId === b.assignment.id &&
            !['complete', 'cancelled'].includes(j.status),
        );
      if (oldJobs.some((j) => !j.registered))
        fail('QUEUE_ORDER', '前一次提交尚未登记，请先重试或取消它，再确认新提交');
      const catalog = await client.refresh(),
        remote = catalog.assignments.find((a) => a.id === b.assignment.id);
      if (
        !remote ||
        remote.windowId !== b.assignment.windowId ||
        remote.deadlineAt !== b.assignment.deadlineAt ||
        remote.maxVersions !== b.assignment.maxVersions
      )
        fail('WINDOW_MISMATCH', '作业窗口已变化，请核对，不能静默改期');
      const snap = await snapshot(false, actor),
        batchId = randomUUID(),
        payloads = {};
      const entries = preview.entries.map((e) => {
        const eventId = randomUUID();
        payloads[eventId] = e.payload;
        return {
          targetType: 'group',
          targetId: e.targetId,
          status: 'answer',
          eventId,
          acceptedAt: e.acceptedAt,
          payloadSha256: hash(e.payload),
        };
      });
      const body = client.envelope({
        batchId,
        assignmentId: b.assignment.id,
        windowId: b.assignment.windowId,
        expectedArchiveRevision: remote.archiveRevision,
        groupSnapshotId: snap.id,
        authorizedAt: new Date(now()).toISOString(),
        trigger: trigger(actor),
        source: b.source,
        entries,
      });
      await client.enqueue(body, payloads);
      preview.confirmed = batchId;
      await client.drain(permission);
      return { batchId, queued: true };
    }
    if (op === 'trace.retry') {
      teacher();
      await client.retry(p.batchId);
      await client.drain(permission);
      return status();
    }
    if (op === 'trace.cancel') {
      teacher();
      await client.cancel(p.batchId);
      return status();
    }
    fail('INVALID_REQUEST', '不支持的学迹操作', 400);
  }
  return {
    invoke: (...args) => serial(() => invoke(...args)),
    guard,
    student,
    websiteSession:()=>binding&&!binding.closed?binding.session.id:null,
    status,
    tick: () => serial(() => client.drain(permission)),
    // Temporary classroom identities are deliberately not recreated from durable archive jobs.
    clear() {
      binding = null;
      selected.clear();
      previews.clear();
    },
  };
}
module.exports = { createClassroomTrace };
