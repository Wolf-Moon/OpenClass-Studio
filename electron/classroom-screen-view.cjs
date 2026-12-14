// Views are ephemeral and scoped to one student. Device capture requires an invitation.
function createScreenViews(transfers, participants, now = Date.now, roster) {
  const views = new Map();
  const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
  };
  const stop = (v) => {
    if (v.callId)
      try {
        transfers.invoke('teacher', 'rtc.close', { id: v.callId });
      } catch {}
    v.callId = null;
    v.frame = null;
    v.state = 'stopped';
  };
  const sweep = () => {
    for (const [id, v] of views)
      if (
        now() - v.teacherSeen > 15000 ||
        (v.state === 'accepted' && now() - v.studentSeen > 15000)
      ) {
        stop(v);
        views.delete(id);
      }
  };
  const describe = (v) => ({
    id: v.id,
    invitation: v.invitation,
    title: v.title,
    studentId: v.studentId,
    name: participants.get(v.studentId)?.name || '学生',
    mode: v.mode,
    frameRate: v.frameRate,
    lockStudentStop: v.lockStudentStop,
    groupName: participants.has(v.studentId) ? (roster?.select(v.studentId).groupName || participants.get(v.studentId)?.name) : "学生",
    state: v.state,
    callId: v.callId,
  });
  function start(p, frameRate) {
    const v = {
      id: p.id,
      ownerId: p.ownerId,
      invitation: require('node:crypto').randomUUID(),
      title: String(p.title || '学生屏幕展示').slice(0, 120),
      studentId: p.studentId,
      mode: p.mode,
      frameRate,
      lockStudentStop: p.lockStudentStop === true,
      state: p.mode === 'activity' ? 'accepted' : 'pending',
      teacherSeen: now(),
      studentSeen: now(),
      frame: null,
      callId: null,
    };
    views.set(p.id, v);
    return v;
  }
  return {
    clear() {
      for (const v of views.values()) stop(v);
      views.clear();
    },
    removeParticipant(id) {
      for (const v of views.values()) if (v.studentId === id) stop(v);
    },
    invoke(actor, op, p = {}) {
      sweep();
      if (op === 'screenView.invitations') {
        if (actor === 'teacher') fail(403, '请使用教师读取入口');
        return {
          invitations: [...views.values()]
            .filter((v) => v.studentId === actor && ['pending', 'accepted'].includes(v.state))
            .map(describe),
        };
      }
      if (typeof p.id !== 'string' || !/^[-\w.]{1,80}$/.test(p.id)) fail(400, '投屏组件编号无效');
      if (op === 'screenView.updateGroups') {
        if (actor !== 'teacher') fail(403, '只有教师可以更新展示');
        if (!Array.isArray(p.groupIds) || p.groupIds.some(id => typeof id !== 'string') ||
            !['activity', 'screen'].includes(p.mode)) fail(400, '小组或展示模式无效');
        const fps = p.frameRate ?? (p.mode === 'screen' ? 15 : 1);
        if (!Number.isFinite(fps) || fps < 1 || fps > 30) fail(400, '目标帧率须为1至30');
        const selected = new Set(p.groupIds);
        const rosterRows = roster.list('teacher');
        if ([...selected].some(id => !rosterRows.some(m => m.groupId === id)))
          fail(409, '分组已变更，请重新选择');
        const wanted = new Set(rosterRows.filter(m => m.online && selected.has(m.groupId)).map(m => m.id));
        const active = [...views.values()].filter(v => ['accepted', 'pending'].includes(v.state));
        const others = active.filter(v => v.ownerId !== p.id);
        if (others.some(v => wanted.has(v.studentId))) fail(409, '所选小组有成员正在其他组件展示');
        if (others.length + wanted.size > 64) fail(409, '最多同时展示64个学生');
        const locked = p.lockStudentStop !== false;
        for (const v of active) {
          if (v.ownerId !== p.id) continue;
          if (v.mode === p.mode && wanted.delete(v.studentId)) v.lockStudentStop = locked;
          else stop(v);
        }
        for (const studentId of wanted) {
          const old = [...views.values()].find(v => v.ownerId === p.id && v.studentId === studentId);
          start({ ...p, id: old?.id ?? require('node:crypto').randomUUID(), ownerId: p.id, studentId, lockStudentStop: locked }, fps);
        }
        return { updated: true };
      }
      if (op === 'screenView.startGroup' || op === 'screenView.stopGroup') {
        if (actor !== 'teacher') fail(403, '只有教师可以管理小组展示');
        if (typeof p.groupId !== 'string' || !p.groupId) fail(400, '请选择小组');
        const members = roster.list('teacher').filter(m => m.groupId === p.groupId);
        const active = [...views.values()].filter(v => ['accepted', 'pending'].includes(v.state));
        if (op === 'screenView.stopGroup') {
          for (const v of active)
            if (v.ownerId === p.id && v.mode === 'activity' && members.some(m => m.id === v.studentId)) stop(v);
          return { stopped: true };
        }
        const online = members.filter(m => m.online);
        if (!online.length) fail(409, '该小组暂无在线成员');
        const fresh = online.filter(m => !active.some(v => v.studentId === m.id));
        if (active.some(v => online.some(m => m.id === v.studentId) && (v.ownerId !== p.id || v.mode !== 'activity')))
          fail(409, '该组有成员正在其他展示中，请先结束该展示');
        if (active.length + fresh.length > 64) fail(409, '最多同时展示64个学生');
        for (const m of fresh)
          this.invoke(actor, 'screenView.invite', { id: 'view-' + m.id, ownerId: p.id,
            studentId: m.id, mode: 'activity', title: p.title, frameRate: p.frameRate });
        return { count: online.length };
      }
      if (op === 'screenView.list' || op === 'screenView.stopAll') {
        if (actor !== 'teacher') fail(403, '只有教师可以管理展示');
        const rows = [...views.values()].filter((v) => v.ownerId === p.id);
        if (op === 'screenView.stopAll') {
          for (const v of rows) stop(v);
          return { stopped: true };
        }
        for (const v of rows) v.teacherSeen = now();
        return {
          views: rows.map((v) => ({
            ...describe(v),
            frame:
              v.frame && v.frame.seq !== p.after?.[v.id]
                ? p.compressed && v.frame.gzip
                  ? { ...v.frame, html: undefined }
                  : { ...v.frame, gzip: undefined }
                : null,
          })),
        };
      }
      if (op === 'screenView.invite') {
        if (actor !== 'teacher') fail(403, '只有教师可以邀请');
        if (typeof p.ownerId !== 'string' || !/^[-\w.]{1,80}$/.test(p.ownerId))
          fail(400, '展示组编号无效');
        if (!participants.has(p.studentId) || !['activity', 'screen'].includes(p.mode))
          fail(400, '学生或展示模式无效');
        if (
          [...views.values()].filter(
            (v) => v.id !== p.id && ['pending', 'accepted'].includes(v.state),
          ).length >= 64
        )
          fail(409, '最多同时展示64个学生');
        for (const v of views.values())
          if (
            (v.studentId === p.studentId || v.id === p.id) &&
            (v.id !== p.id || v.ownerId !== p.ownerId || v.studentId !== p.studentId) &&
            ['pending', 'accepted'].includes(v.state)
          )
            fail(409, '该学生已有展示邀请');
        const frameRate = p.frameRate ?? (p.mode === 'screen' ? 15 : 1);
        if (!Number.isFinite(frameRate) || frameRate < 1 || frameRate > 30) fail(400, '目标帧率须为1至30');
        if (views.has(p.id)) stop(views.get(p.id));
        return describe(start(p, frameRate));
      }
      const v = views.get(p.id);
      if (op === 'screenView.read' && actor === 'teacher') {
        if (!v) return { state: 'idle' };
        v.teacherSeen = now();
        return { ...describe(v), frame: v.frame && v.frame.seq !== p.after ? v.frame : null };
      }
      if (!v) fail(404, '展示邀请已结束');
      if (actor !== 'teacher' && actor !== v.studentId) fail(403, '不能访问其他学生的展示');
      if ((actor !== 'teacher' || p.invitation !== undefined) && p.invitation !== v.invitation) fail(409, '展示邀请已更新');
      if (op === 'screenView.stop') {
        if (actor !== 'teacher' && v.mode === 'activity' && v.lockStudentStop && v.state === 'accepted')
          fail(403, '本次展示由教师结束');
        stop(v);
        return { stopped: true };
      }
      if (op === 'screenView.respond') {
        if (actor === 'teacher' || v.state !== 'pending') fail(409, '只能由受邀学生回应');
        if (typeof p.accept !== 'boolean') fail(400, '回应无效');
        v.state = p.accept ? 'accepted' : 'refused';
        v.studentSeen = now();
        if (p.accept && v.mode === 'screen')
          v.callId = transfers.invoke(actor, 'rtc.open', { target: 'teacher', kind: 'screen' }).id;
        return describe(v);
      }
      if (op === 'screenView.frame' || op === 'screenView.heartbeat') {
        if (actor === 'teacher' || v.state !== 'accepted') fail(403, '请先接受展示邀请');
        v.studentSeen = now();
        if (op === 'screenView.frame') {
          let gzip;
          if (p.gzip !== undefined) {
            if (
              typeof p.gzip !== 'string' ||
              p.gzip.length > 600000 ||
              !/^[A-Za-z0-9+/]*={0,2}$/.test(p.gzip)
            )
              fail(400, '压缩画面无效');
            try {
              const bytes = require('node:zlib').gunzipSync(Buffer.from(p.gzip, 'base64'), {
                maxOutputLength: 2400000,
              });
              p = { ...p, html: bytes.toString('utf8') };
              gzip = p.gzip;
            } catch {
              fail(400, '压缩画面无效或过大');
            }
          }
          if (
            v.mode !== 'activity' ||
            typeof p.html !== 'string' ||
            p.html.length > 600000 ||
            !Number.isInteger(p.width) ||
            p.width < 1 ||
            p.width > 4096 ||
            !Number.isInteger(p.height) ||
            p.height < 1 ||
            p.height > 4096
          )
            fail(400, '展示画面无效或过大');
          v.frame = {
            html: p.html,
            gzip,
            width: p.width,
            height: p.height,
            seq: (v.frame?.seq || 0) + 1,
          };
        }
        return { state: v.state };
      }
      fail(400, '未知投屏操作');
    },
  };
}
module.exports = { createScreenViews };
