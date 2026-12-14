// Scoped component data lives outside public activity.shared and formal submissions.
function createActivityUpdates({ participants, groupOf, emit, fail, id, safe, canAccess }) {
  function state(a) {
    return a.updates ??= { records: new Map(), teams: new Map(), bytes: 0, revision: 0 };
  }
  function permitted(actor, a, scope, target) {
    if (actor === 'teacher') return scope === 'class' || scope === 'teacher';
    if (!participants.has(actor)) return false;
    const group = groupOf(actor);
    return scope === 'class' || (scope === 'group' && group === target) ||
      (scope === 'team' && state(a).teams.get(group) === target);
  }
  function signal(a, type, fields, scope, target) {
    const run = a.runId;
    const visible = actor => a.runId === run && permitted(actor, a, scope, target) &&
      (actor === 'teacher' || !canAccess || canAccess(actor,a.id));
    emit(type, { activityId: a.id, runId: run, ...fields }, ['*'], visible);
  }
  function invoke(actor, op, p, a) {
    if (p.runId !== a.runId) fail('活动轮次已变化', 409);
    const s = state(a);
    if (op === 'activity.updatesRead') {
      return { runId: a.runId, updates: [...s.records.values()]
        .filter(r => permitted(actor, a, r.scope, r.target))
        .map(({ bytes, ...record }) => structuredClone(record)) };
    }
    if (op === 'activity.setTeams') {
      if (actor !== 'teacher') fail('仅教师可以分配大组', 403);
      if (!Array.isArray(p.teams) || p.teams.length > 200) fail('大组配置无效');
      const known = new Set([...participants.keys()].map(groupOf));
      const mapping = new Map(), names = new Set();
      for (const team of p.teams) {
        const name = id(team?.id);
        if (names.has(name) || !Array.isArray(team.groups) || !team.groups.length) fail('大组编号重复或缺少小组');
        names.add(name);
        for (const group of team.groups) {
          if (!known.has(group) || mapping.has(group)) fail('小组不存在或重复分配');
          mapping.set(group, name);
        }
      }
      s.teams = mapping;
      signal(a, 'activity.audienceChanged', {}, 'class');
      return { teams: names.size, groups: mapping.size };
    }
    if (a.status !== 'open') fail('活动暂不接受更新', 409);
    const { scope, key, value } = p;
    if (!['teacher', 'group', 'team', 'class'].includes(scope)) fail('请选择更新范围');
    id(key);
    safe(value);
    const encoded = JSON.stringify(value);
    const bytes = Buffer.byteLength(encoded);
    if (bytes > 16384) fail('一次组件更新最多16 KiB');
    let target;
    if (actor !== 'teacher' && p.target !== undefined) fail('学生不能指定收件组', 403);
    if (scope === 'group' || scope === 'team') {
      const group = groupOf(actor);
      target = actor === 'teacher' ? id(p.target) : scope === 'team' ? s.teams.get(group) : group;
      if (!target || (actor === 'teacher' && !(scope === 'team'
        ? [...s.teams.values()].includes(target) : [...participants.keys()].some(p => groupOf(p) === target)))) fail('尚未分配目标小组或大组');
    } else if (p.target !== undefined) fail('此范围无需收件组');
    const slot = JSON.stringify([scope, target, actor, key]);
    const previous = s.records.get(slot);
    if (previous && JSON.stringify(previous.value) === encoded)
      return { runId:a.runId, revision:previous.revision };
    if (p.ifRevision !== undefined && p.ifRevision !== (previous?.revision ?? 0))
      fail('内容已变化，请重新读取后再修改',409);
    if ((!previous && s.records.size >= 512) || s.bytes - (previous?.bytes || 0) + bytes > 1024*1024) fail('本轮组件更新存储已满');
    const revision = ++s.revision;
    s.bytes += bytes - (previous?.bytes || 0);
    s.records.set(slot, { scope, target, sender: actor, key, value: structuredClone(value), revision, bytes });
    signal(a, 'activity.contentUpdated', { scope, key, revision }, scope, target);
    return { runId: a.runId, revision };
  }
  return { invoke, signal };
}
module.exports = { createActivityUpdates };
