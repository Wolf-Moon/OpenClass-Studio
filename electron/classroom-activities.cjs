// Session-owned activities: only the teacher mutates definitions, membership and shared data.
const { randomUUID } = require('node:crypto');
function createActivities(
  participants,
  emit,
  roster = require('./classroom-roster.cjs').createRoster(participants, emit),
  now = Date.now,
  inference = {},
) {
  const activities = new Map();
  const groups = {
    get: (actor) =>
      participants.has(actor) ? roster.member(participants.get(actor)).groupId : undefined,
  };
  const {createStudentTasks,capabilities}=require('./student-ai-tasks.cjs');
  function refreshStudentGrants(a) {
    const eligible = inference.execute && a.mode === 'group' && a.studentView && !a.studentView.ownerSlide;
    a.aiAllowed = eligible ? [...(a.manualAIAllowed ?? inference.defaultStudentCapabilities ?? [])] : [];
    tasks.invalidate(a,a.aiAllowed);
  }
  const tasks=createStudentTasks({...inference,groupOf:actor=>groups.get(actor),
    notify: job => updates.signal(job.activity, 'activity.aiChanged',
      {requestId:job.requestId,status:job.status}, 'group', job.group)});
  const fail = (message, status = 400) => {
    throw Object.assign(Error(message), { status });
  };
  const copy = (v) => JSON.parse(JSON.stringify(v));
  const id = (v) => {
    if (
      typeof v !== 'string' ||
      !/^[\w.-]{1,80}$/.test(v) ||
      ['__proto__', 'prototype', 'constructor'].includes(v)
    )
      fail('活动或字段编号无效');
    return v;
  };
  const text = (v, max = 200) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) fail('文字为空或过长');
    return v;
  };
  function safe(v, depth = 0) {
    if (depth > 10) fail('数据嵌套过深');
    if (v === null || typeof v === 'boolean') return;
    if (typeof v === 'number' && Number.isFinite(v)) return;
    if (typeof v === 'string' && v.length <= 10000) return;
    if (v && typeof v === 'object' && Object.keys(v).length <= 1000) {
      for (const [k, x] of Object.entries(v)) {
        if (['__proto__', 'constructor', 'prototype'].includes(k)) fail('不允许的数据键');
        safe(x, depth + 1);
      }
      return;
    }
    fail('数据类型或大小无效');
  }
  const updates = require('./activity-updates.cjs').createActivityUpdates({
    participants, groupOf: actor => groups.get(actor), emit, fail, id, safe, canAccess: inference.canAccess
  });
  function view(a, actor, includeSubmissions = false) {
    const ownKey = a.mode === 'group' ? groups.get(actor) : actor;
    const counts = {};
    if (actor === 'teacher' || a.revealed)
      for (const f of a.fields) {
        if (f.type === 'choice' || f.type === 'multiple') {
          counts[f.id] = Object.fromEntries(f.options.map((o) => [o.id, 0]));
          for (const s of a.submissions.values())
            for (const value of [].concat(s.values[f.id] ?? [])) counts[f.id][value]++;
        }
      }
    return {
      id: a.id,
      title: a.title,
      fields: copy(a.fields),
      mode: a.mode,
      allowReplace: a.allowReplace,
      runId: a.runId,
      componentUpdatesVersion: 1,
      startedAt: a.startedAt,
      serverTime: now(),
      studentView: a.studentView ? { version: a.studentView.version, ...(a.studentView.ownerSlide?{presentation:'popup',ownerSlide:a.studentView.ownerSlide,borderless:!!a.studentView.borderless}:{}) } : null,
      aiAllowed:[...(a.aiAllowed||[])],
      ownTime: a.submissions.get(ownKey)?.time ?? null,
      revision: a.revision,
      status: a.status,
      revealed: a.revealed,
      total: a.submissions.size,
      counts,
      shared: copy(a.shared),
      group: groups.get(actor),
      groupName: roster.groupName(groups.get(actor)),
      own: copy(a.submissions.get(ownKey)?.values ?? null),
      ...(actor === 'teacher' && includeSubmissions
        ? { submissions: copy([...a.submissions.values()]) }
        : {}),
    };
  }
  function changed(a, type) {
    a.revision++;
    // Private submissions are never copied into broadcast transport events.
    emit(type, { activityId: a.id, runId: a.runId, revision: a.revision }, ['*']);
    return view(a, 'teacher');
  }
  function invoke(actor, operation, p = {}) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) fail('参数须为对象');
    const teacher = () => {
      if (actor !== 'teacher') fail('仅教师可操作', 403);
    };
    if (operation.startsWith('group.')) return roster.invoke(actor, operation, p);
    if (operation === 'activity.list')
      return [...activities.values()].map((a) => view(a, actor, true));
    if (operation === 'activity.publish') {
      teacher();
      id(p.id);
      if (activities.has(p.id)) return view(activities.get(p.id), actor); // Remounting does not reset a live lesson.
      if (activities.size >= 50) fail('课堂活动数量已满');
      if (!Array.isArray(p.fields) || !p.fields.length || p.fields.length > 20)
        fail('活动须有1至20个字段');
      const fields = p.fields.map((f) => {
        if (!f || typeof f !== 'object' || Array.isArray(f)) fail('字段须为对象');
        id(f.id);
        text(f.label);
        if (!['choice', 'multiple', 'text', 'number', 'boolean', 'json'].includes(f.type))
          fail('字段类型无效');
        const result = { id: f.id, label: f.label, type: f.type, required: f.required !== false };
        if (['choice', 'multiple'].includes(f.type)) {
          if (!Array.isArray(f.options) || f.options.length < 2 || f.options.length > 30)
            fail('选项须为2至30项');
          result.options = f.options.map((o) => ({ id: id(o?.id), label: text(o?.label) }));
          if (new Set(result.options.map((o) => o.id)).size !== result.options.length)
            fail('选项编号重复');
        }
        return result;
      });
      if (new Set(fields.map((f) => f.id)).size !== fields.length) fail('字段编号重复');
      if (p.mode !== undefined && !['person', 'group'].includes(p.mode)) fail('提交单位无效');
      const a = {
        id: p.id,
        title: text(p.title),
        fields,
        mode: p.mode || 'person',
        allowReplace: p.allowReplace !== false,
        runId: randomUUID(),
        startedAt: now(),
        revision: 0,
        status: 'open',
        revealed: false,
        submissions: new Map(),
        requests: new Map(),
        shared: {},
      };
      activities.set(a.id, a);
      return changed(a, 'activity.started');
    }
    const a = activities.get(p.id);
    if (!a) fail('活动不存在', 404);
    if (['activity.updatePublish','activity.updatesRead','activity.setTeams'].includes(operation))
      return updates.invoke(actor, operation, p, a);
    if (operation === 'activity.resourceSet') {
      teacher();
      id(p.key);
      if (
        typeof p.data !== 'string' ||
        !/^data:(image\/(png|jpeg|webp|gif)|audio\/[\w.+-]+|video\/[\w.+-]+);base64,[A-Za-z0-9+/=]+$/.test(
          p.data,
        ) ||
        p.data.length > 1024 * 1024
      )
        fail('课堂素材须为不超过1MiB的内嵌图片/音视频');
      const resources = a.resources ?? {};
      if (!resources[p.key] && Object.keys(resources).length >= 200) fail('课堂素材最多200项');
      if (
        Object.entries(resources).reduce(
          (n, [k, v]) => n + (k === p.key ? 0 : v.length),
          p.data.length,
        ) >
        32 * 1024 * 1024
      )
        fail('课堂素材总量超过32MiB');
      a.resources = { ...resources, [p.key]: p.data };
      return { key: p.key };
    }
    if (operation === 'activity.resourceRead') {
      id(p.key);
      if (!a.resources?.[p.key]) fail('素材不存在', 404);
      return { key: p.key, data: a.resources[p.key] };
    }
    if (operation === 'activity.setView') {
      teacher();
      if (
        typeof p.html !== 'string' ||
        !p.html.trim() ||
        Buffer.byteLength(p.html, 'utf8') > (p.ownerSlide ? 1024*1024*1024 : 512 * 1024)
      )
        fail(p.ownerSlide ? '投射网页需要不超过1024MiB的单文件HTML' : '学生界面需要不超过512KiB的单文件HTML');
      safe(p.parameters ?? {});
      if (
        !p.parameters ||
        Array.isArray(p.parameters) ||
        typeof p.parameters !== 'object' ||
        JSON.stringify(p.parameters).length > 16384
      )
        fail('学生界面参数须为不超过16KiB的对象');
      if(p.ownerSlide!==undefined&&(typeof p.ownerSlide!=='string'||!p.ownerSlide||p.ownerSlide.length>160))fail('投射所属页面无效');
      if(p.borderless!==undefined&&typeof p.borderless!=='boolean')fail('投射无边框设置无效');
      a.studentView = { version: randomUUID(), html: p.html, parameters: copy(p.parameters), ...(p.ownerSlide?{ownerSlide:p.ownerSlide,borderless:!!p.borderless}:{}) };
      refreshStudentGrants(a);
      return changed(a, 'activity.changed');
    }
    if (operation === 'activity.studentView') {
      if (!a.studentView) fail('此活动没有学生界面', 404);
      if(a.studentView.ownerSlide&&a.status!=='open')fail('教师已结束网页投射',409);
      return { ...a.studentView, parameters: copy(a.studentView.parameters) };
    }
    if(operation.startsWith('activity.ai'))return tasks.invoke(actor,operation,p,a);
    if (operation === 'activity.read') return view(a, actor);
    if (operation === 'activity.export') {
      teacher();
      return view(a, actor, true);
    }
    if (operation === 'activity.control') {
      teacher();
      if (p.action === 'restart') {
        tasks.invalidate(a);
        delete a.manualAIAllowed;
        refreshStudentGrants(a);
        a.runId = randomUUID();
        a.startedAt = now();
        a.submissions.clear();
        a.requests.clear();
        delete a.updates;
        a.shared = {};
        a.resources = {};
        a.revealed = false;
        a.status = 'open';
      } else if (p.action === 'reveal') a.revealed = true;
      else if (['open', 'paused', 'closed'].includes(p.action)) a.status = p.action;
      else fail('活动状态无效');
      return changed(a, p.action === 'closed' ? 'activity.ended' : 'activity.changed');
    }
    if (operation === 'activity.sharedUpdate') {
      teacher();
      if (p.revision !== a.revision) fail('数据已变化，请读取后重试', 409);
      safe(p.value);
      if (JSON.stringify(p.value).length > 65536) fail('共享数据过大');
      a.shared = copy(p.value);
      return changed(a, 'activity.changed');
    }
    if (operation === 'activity.removeSubmission') {
      teacher();
      a.submissions.delete(text(p.key, 80));
      return changed(a, 'activity.changed');
    }
    if (operation !== 'activity.submit') fail('不支持的活动操作');
    if (!participants.has(actor)) fail('仅学生可提交', 403);
    if (p.runId !== a.runId) fail('活动已重新开始，请刷新', 409);
    const requestId = id(p.requestId),
      key = a.mode === 'group' ? groups.get(actor) : actor;
    if (!key) fail('请等待教师分配小组', 403);
    const values = p.values;
    if (JSON.stringify(values ?? null).length > 65536) fail('提交数据超过64KiB');
    safe(values);
    if (!values || typeof values !== 'object' || Array.isArray(values)) fail('答案须为对象');
    if (Object.keys(values).some((k) => !a.fields.some((f) => f.id === k))) fail('未知字段');
    for (const f of a.fields) {
      const v = values[f.id];
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) {
        if (f.required) fail('请填写：' + f.label);
        continue;
      }
      if (f.type === 'text') text(v, 4000);
      if (f.type === 'json') safe(v);
      if (f.type === 'number' && (typeof v !== 'number' || !Number.isFinite(v))) fail('数字无效');
      if (f.type === 'boolean' && typeof v !== 'boolean') fail('布尔值无效');
      if (f.type === 'choice' && !f.options.some((o) => o.id === v)) fail('选项无效');
      if (
        f.type === 'multiple' &&
        (!Array.isArray(v) ||
          new Set(v).size !== v.length ||
          v.some((x) => !f.options.some((o) => o.id === x)))
      )
        fail('多选答案无效');
    }
    const fingerprint = JSON.stringify(values),
      requestKey = actor + ':' + requestId;
    if (a.requests.has(requestKey)) {
      if (a.requests.get(requestKey) !== fingerprint) fail('请求编号重复', 409);
      return view(a, actor);
    }
    if (a.status !== 'open') fail('活动暂不接受提交', 409);
    if (!a.allowReplace && a.submissions.has(key)) fail('已提交，不可重复提交', 409);
    if (a.requests.size >= 10000) fail('活动提交次数已满', 409);
    a.submissions.set(key, { key, participantId: actor, values: copy(values), time: now() });
    a.requests.set(requestKey, fingerprint);
    changed(a, 'activity.submitted');
    return view(a, actor);
  }
  return {
    invoke,
    authorize(p){
      const a=activities.get(p.id);
      if(!a||a.runId!==p.runId||a.mode!=='group'||!a.studentView||a.studentView.ownerSlide)fail('请选择当前小组活动');
      if(!Array.isArray(p.capabilities)||p.capabilities.some(c=>!capabilities.includes(c)))fail('能力列表无效');
      if(!inference.execute&&p.capabilities.length)fail('课堂服务器未接入 AI');
      a.manualAIAllowed=[...new Set(p.capabilities)];
      refreshStudentGrants(a);
      return changed(a,'activity.changed');
    },
    routingResult(actor, activityId, field) {
      const activity = activities.get(activityId);
      if (!activity) return;
      const personal = activity.mode === 'person';
      const values = activity.submissions.get(personal ? actor : groups.get(actor))?.values;
      if (values && Object.hasOwn(values, field)) return { value: values[field], personal };
    },
    describe: (actor) => [...activities.values()].map((a) => view(a, actor)),
    clear: () => {
      tasks.invalidate();activities.clear();
    },
  };
}
module.exports = { createActivities };
