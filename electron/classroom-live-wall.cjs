function createLiveWalls(transfers, now = Date.now, roster) {
  const walls = new Map();
  const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
  };
  const valid = (id) => typeof id === 'string' && /^[\w.-]{1,80}$/.test(id);
  const stop = (w, group) => {
    const row = w.rows.get(group);
    if (!row) return;
    try {
      transfers.invoke('teacher', 'rtc.close', { id: row.callId });
    } catch {}
    w.rows.delete(group);
  };
  const sweep = () => {
    for (const [id, w] of walls) {
      if (now() - w.teacherSeen > 15000) {
        for (const g of w.rows.keys()) stop(w, g);
        walls.delete(id);
        continue;
      }
      for (const [g, r] of w.rows) if (now() - r.lastSeen > 15000) stop(w, g);
    }
  };
  const describe = (w) => ({
    id: w.id,
    title: w.title,
    groups: w.groups,
    quality: w.quality,
    submissionMode: w.submissionMode,
  });
  return {
    removeParticipant(id) {
      for (const w of walls.values())
        for (const [g, r] of w.rows) if (r.participantId === id) stop(w, g);
    },
    clear() {
      for (const w of walls.values()) for (const g of w.rows.keys()) stop(w, g);
      walls.clear();
    },
    describe() {
      sweep();
      return [...walls.values()].map(describe);
    },
    invoke(actor, op, p = {}) {
      sweep();
      if (!p || !valid(p.id)) fail(400, '录像墙编号无效');
      if (op === 'liveWall.configure') {
        if (actor !== 'teacher') fail(403, '只有教师可配置录像墙');
        if (
          typeof p.title !== 'string' ||
          !p.title.trim() ||
          p.title.length > 120 ||
          !Number.isInteger(p.groups) ||
          p.groups < 1 ||
          p.groups > 32 ||
          !['low', 'medium'].includes(p.quality)
        )
          fail(400, '录像墙配置无效');
        if (!walls.has(p.id) && walls.size >= 8) fail(409, '同时开启的录像墙过多');
        const w = walls.get(p.id) || { id: p.id, rows: new Map() };
        Object.assign(w, {
          title: p.title,
          groups: p.groups,
          quality: p.quality,
          teacherSeen: now(),
          submissionMode: p.submissionMode || 'group',
        });
        if (!['person', 'group'].includes(w.submissionMode)) fail(400, '提交身份无效');
        if (!roster) for (const g of w.rows.keys()) if (g > w.groups) stop(w, g);
        walls.set(p.id, w);
        return describe(w);
      }
      const w = walls.get(p.id);
      if (!w) fail(404, '录像墙未开启或教师已离开，请等待教师开启');
      if (op === 'liveWall.list') {
        if (actor !== 'teacher') fail(403, '学生不能读取其他小组摄像头会话');
        w.teacherSeen = now();
        for (const [g, r] of w.rows)
          try {
            if (roster && roster.select(r.participantId, w.submissionMode).group !== g) {
              stop(w, g);
              continue;
            }
            transfers.invoke('teacher', 'rtc.poll', { id: r.callId });
          } catch {
            stop(w, g);
          }
        return {
          ...describe(w),
          streams: [...w.rows.values()]
            .map(({ lastSeen, ...r }) => ({
              ...r,
              displayName:
                roster && w.submissionMode === 'group'
                  ? roster.nameForNumber(r.group) || r.displayName
                  : r.displayName,
            }))
            .sort((a, b) => a.group - b.group),
        };
      }
      if (op === 'liveWall.close') {
        if (actor !== 'teacher') fail(403, '仅教师可关闭录像墙');
        for (const g of w.rows.keys()) stop(w, g);
        walls.delete(p.id);
        return { closed: true };
      }
      const identity = actor !== 'teacher' ? roster?.select(actor, w.submissionMode) : undefined;
      if (identity && p.group !== undefined && p.group !== identity.group)
        fail(403, '只能向教师分配的身份展示');
      if (identity) p = { ...p, group: identity.group };
      if (!Number.isInteger(p.group) || p.group < 1 || (!roster && p.group > w.groups))
        fail(400, '小组编号超出范围');
      const row = w.rows.get(p.group);
      if (op === 'liveWall.begin') {
        if (actor === 'teacher') fail(403, '请在学生设备开启摄像头');
        if (row && row.participantId !== actor) fail(409, '该组已有设备直播，请先停止原设备');
        for (const g of w.rows.keys()) if (w.rows.get(g).participantId === actor) stop(w, g);
        if (w.rows.size >= w.groups) fail(409, '录像墙同时展示数量已满，请等待教师停止其他画面');
        const call = transfers.invoke(actor, 'rtc.open', { target: 'teacher', kind: 'video' });
        const result = {
          group: p.group,
          ...identity,
          participantId: actor,
          callId: call.id,
          lastSeen: now(),
        };
        w.rows.set(p.group, result);
        return { callId: call.id, quality: w.quality, group: p.group, ...identity };
      }
      if (!row || row.callId !== p.callId) fail(404, '直播已经结束');
      if (actor !== 'teacher' && actor !== row.participantId) fail(403, '不能控制其他设备直播');
      if (op === 'liveWall.stop') {
        stop(w, p.group);
        return { stopped: true };
      }
      if (op === 'liveWall.heartbeat') {
        transfers.invoke(actor, 'rtc.poll', { id: row.callId });
        row.lastSeen = now();
        return { active: true };
      }
      fail(400, '未知录像墙操作');
    },
  };
}
module.exports = { createLiveWalls };
