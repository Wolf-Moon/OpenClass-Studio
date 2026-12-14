// Authoritative classroom identity and teacher-owned groups.
function createRoster(participants, emit = () => {}, now = Date.now) {
  const groups = new Map();
  let serial = 0;
  const fail = (message, status = 400) => {
    throw Object.assign(Error(message), { status });
  };
  const normalize = (s) =>
    String(s).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const name = (v) => {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > 80) fail('名称须为1至80个字符');
    return v.trim();
  };
  const ensure = (p) => {
    if (!p.personalNumber) p.personalNumber = ++serial;
    if (!p.groupId) {
      p.groupId = 'student-' + p.id;
      groups.set(p.groupId, { id: p.groupId, name: p.name, number: p.personalNumber });
    }
    return p;
  };
  const member = (p) => {
    ensure(p);
    const g = groups.get(p.groupId);
    return {
      id: p.id,
      name: p.name,
      group: p.groupId,
      groupId: p.groupId,
      groupName: g?.name || p.name,
      groupNumber: g?.number || p.personalNumber,
      personalNumber: p.personalNumber,
      online: now() - p.lastSeen < 15000,
    };
  };
  const list = (actor) =>
    [...participants.values()].filter((p) => actor === 'teacher' || p.id === actor).map(member);
  const select = (actor, mode = 'group') => {
    const p = participants.get(actor);
    if (!p) fail('学生不存在，请重新加入课堂', 401);
    const m = member(p);
    return {
      group: mode === 'person' ? m.personalNumber : m.groupNumber,
      groupId: m.groupId,
      groupName: m.groupName,
      studentName: m.name,
      displayName: mode === 'person' ? m.name : m.groupName,
    };
  };
  return {
    normalize,
    ensure,
    member,
    list,
    select,
    groupName: (id) => groups.get(id)?.name,
    nameForNumber: (n) => [...groups.values()].find((g) => g.number === n)?.name,
    clear() {
      groups.clear();
      serial = 0;
    },
    invoke(actor, op, p = {}) {
      if (op === 'group.list' || op === 'roster.list') return list(actor);
      if (actor !== 'teacher') fail('仅教师可修改学生与分组', 403);
      if (op === 'group.rename') {
        const g = groups.get(p.groupId);
        if (!g) fail('小组不存在');
        const next = name(p.name);
        if (
          [...groups.values()].some((x) => x.id !== g.id && normalize(x.name) === normalize(next))
        )
          fail('已有同名小组，请使用分配操作合并成员');
        g.name = next;
        emit('group.changed', { groupId: g.id, groupName: g.name }, [...participants.values()].filter(p=>p.groupId===g.id).map(p=>p.id));
        return { ...g };
      }
      if (op === 'group.assign') {
        const student = participants.get(p.participantId);
        if (!student) fail('学生不存在');
        ensure(student);
        let g;
        if (p.groupName !== undefined) {
          const next = name(p.groupName);
          const candidates=[...groups.values()].filter(x=>normalize(x.name)===normalize(next));
          g=candidates.find(x=>[...participants.values()].some(p=>p.groupId===x.id)) || candidates[0];
          if (!g) {
            g = { id: 'group-' + ++serial, name: next, number: serial };
            groups.set(g.id, g);
          }
        } else if (p.group === null) {
          g = { id: 'student-' + student.id, name: student.name, number: student.personalNumber };
          groups.set(g.id, g);
        } else {
          if (typeof p.group !== 'string' || !/^[\w.-]{1,80}$/.test(p.group)) fail('小组编号无效');
          g = groups.get(p.group);
          if (!g) {
            g = { id: p.group, name: p.group, number: ++serial };
            groups.set(g.id, g);
          }
        }
        student.groupId = g.id;
        emit(
          'group.changed',
          { participantId: student.id, groupId: g.id, group: g.id, groupName: g.name },
          [student.id],
        );
        return member(student);
      }
      fail('未知学生管理操作');
    },
  };
}
module.exports = { createRoster };
