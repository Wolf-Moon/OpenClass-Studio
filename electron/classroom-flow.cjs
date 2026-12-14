const { randomUUID } = require('node:crypto');
function createFlow(groupFor = actor => ({ groupId: actor, groupName: actor }), activityResult = () => undefined) {
  let active = null,
    revision = 0;
  const records = new Map();
  const history = new Map(),
    managed = new Set();
  const fail = (message, status = 409) => {
    throw Object.assign(Error(message), { status });
  };
  const taskKey = (t) => t.type + ':' + t.id;
  const validId = (s) =>
    typeof s === 'string' &&
    s.length > 0 &&
    s.length <= 160 &&
    !['__proto__', 'constructor', 'prototype'].includes(s);
  function start(input) {
    if (
      !validId(input.id) ||
      !validId(input.ownerSlide) ||
      !Array.isArray(input.pages) ||
      !input.pages.length ||
      input.pages.length > 40
    )
      fail('分支活动配置无效', 400);
    const ids = new Set(),
      keys = new Set();
    for (const p of input.pages) {
      if (
        !validId(p.id) ||
        ids.has(p.id) ||
        typeof p.title !== 'string' ||
        p.title.length > 300 ||
        (!validId(p.fileId) && (typeof p.html !== 'string' || p.html.length > 8000000)) ||
        !Array.isArray(p.tasks) ||
        p.tasks.length > 40
      )
        fail('分支页面配置无效', 400);
      ids.add(p.id);
      if (
        (p.width !== undefined && (!Number.isFinite(p.width) || p.width < 1 || p.width > 20000)) ||
        (p.height !== undefined && (!Number.isFinite(p.height) || p.height < 1 || p.height > 20000))
      )
        fail('分支画布尺寸无效', 400);
      for (const t of p.tasks) {
        if (
          !['activity', 'photoWall', 'stickyWall', 'scratch', 'liveWall'].includes(t.type) ||
          !validId(t.id)
        )
          fail('分支任务无效', 400);
        keys.add(taskKey(t));
      }
    }
    if (active?.id === input.id && active.ownerSlide === input.ownerSlide && !input.restart)
      return summary();
    const routes = new Map(), assigned = new Map();
    if (!!input.sourceActivity !== !!input.sourceField || !!input.sourceFlow !== !!input.sourceVariable ||
        (input.sourceActivity && input.sourceFlow)) fail('请选择一种分流来源，并填写其编号和字段或变量名', 400);
    const byResult = !!(input.sourceFlow || input.sourceActivity);
    const grouped = byResult || input.pages.some(p => p.route || p.groups || p.match);
    const matches = new Map();
    for (const p of input.pages) {
      if (p.publishVariable && !/^(page|global)\.[^\s.]{1,120}$/u.test(p.publishVariable))
        fail('供后续分流的变量须写为 page.变量名 或 global.变量名', 400);
    }
    for (const p of grouped ? input.pages : []) {
      if (typeof p.route !== 'string' || !p.route.trim() || p.route.length > 160)
        fail('使用任务路线时，请为每一页填写路线名', 400);
      if (p.groups != null && typeof p.groups !== 'string') fail('请填写课堂小组名', 400);
      const route = p.route.trim();
      if (!routes.has(route)) routes.set(route, { pages: [], reserved: false });
      const entry = routes.get(route);
      if (byResult && p.match) {
        if (matches.has(p.match) && matches.get(p.match) !== route) fail('一个领取结果只能对应一条路线', 400);
        matches.set(p.match, route);
      }
      entry.pages.push(p.id);
      for (const raw of (p.groups || '').split(/[,，、]/)) {
        const name = normalize(raw);
        if (!name) continue;
        if (assigned.has(name) && assigned.get(name) !== route) fail('同一小组只能指定一条任务路线', 400);
        assigned.set(name, route);
        entry.reserved = true;
      }
    }
    if (byResult) {
      const explicit = new Set(matches.values());
      for (const route of routes.keys()) if (!explicit.has(route)) {
        if (matches.has(route)) fail('路线名与另一条路线的结果值重复', 400);
        matches.set(route, route);
      }
    }
    if (input.restart) records.delete(input.id);
    const previous = history.get(input.id);
    active = {
      ...structuredClone(input),
      runId: randomUUID(),
      revision: ++revision,
      positions: input.restart ? new Map() : new Map(previous?.positions || []),
      routes, assigned, matches, byResult,
      choices: input.restart ? new Map() : new Map(previous?.choices || []),
      keys,
    };
    for (const key of keys) managed.add(key);
    history.set(input.id, active);
    return summary();
  }
  function summary() {
    return active
      ? {
          id: active.id,
          runId: active.runId,
          supportsRouteRules: true,
          ownerSlide: active.ownerSlide,
          revision: active.revision,
          title: active.title || '分支活动',
          pages: active.pages.map((p) => ({ id: p.id, title: p.title })),
          participants: active.positions.size,
        }
      : { active: false, revision, supportsRouteRules: true };
  }
  const normalize = name => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  function access(actor) {
    const { groupId, groupName } = groupFor(actor);
    const fixed = active.assigned.get(normalize(groupName));
    const groupPosition = 'group:' + groupId;
    if (fixed) return { groupId, route: fixed, position: groupPosition };
    if (active.byResult) {
      let result;
      if (active.sourceActivity) result = activityResult(actor, active.sourceActivity, active.sourceField);
      else {
        const index = records.get(active.sourceFlow)?.get(active.sourceVariable);
        result = index?.get('person:' + actor) || index?.get(groupPosition);
      }
      const route = result && ['string','number','boolean'].includes(typeof result.value)
        ? active.matches.get(String(result.value)) : undefined;
      if (route) return {groupId, route, position: result.personal ? 'person:' + actor : groupPosition};
    }
    const picked = active.allowChoice === true && active.choices.get(groupId);
    return {groupId, position: groupPosition, route: active.routes.has(picked) && !active.routes.get(picked).reserved ? picked : null};
  }
  function record(actor, p) {
    checkRun(p);
    const page = active.pages.find(row => row.id === p.pageId);
    if (!page?.publishVariable || view(actor).pageId !== page.id) fail('当前页面未授权记录此变量', 403);
    if (!['string','number','boolean'].includes(typeof p.value) || String(p.value).length > 256)
      fail('分流变量只支持短文字、数值或布尔值', 400);
    if (!records.has(active.id)) records.set(active.id, new Map());
    const source = records.get(active.id);
    if (!source.has(page.publishVariable)) source.set(page.publishVariable, new Map());
    const rows = source.get(page.publishVariable);
    const key = page.groupVariable ? 'group:' + groupFor(actor).groupId : 'person:' + actor;
    if (!p.initial || !rows.has(key)) rows.set(key, {value:p.value, personal:!page.groupVariable});
    return {ok:true};
  }
  function view(actor) {
    if (!active) return { active: false, revision };
    if (active.routes.size) {
      const { route, position } = access(actor);
      const choices = route || active.allowChoice !== true ? [] : [...active.routes].filter(([, r]) => !r.reserved)
        .map(([title, r]) => ({ id: r.pages[0], title }));
      const pages = route ? active.pages.filter(p => p.route.trim() === route) : [];
      const page = pages.find(p => p.id === active.positions.get(position)) || pages[0];
      return { ...summary(), active: true, route, choices, pages: pages.map(({id,title}) => ({id,title})),
        pageId: page?.id || '', tasks: page?.tasks || [] };
    }
    const page = active.pages.find((p) => p.id === active.positions.get(actor)) || active.pages[0];
    return { ...summary(), active: true, pageId: page.id, tasks: page.tasks };
  }
  function read(actor, p) {
    checkRun(p);
    const page = active.pages.find((x) => x.id === view(actor).pageId);
    if (!page || (p.pageId && p.pageId !== page.id)) fail('当前小组无权读取此页', 403);
    return {
      publishVariable: page.publishVariable,
      html: page.html,
      fileId: page.fileId,
      width: page.width || 1280,
      height: page.height || 720,
      pageId: page.id,
      runId: active.runId,
    };
  }
  function checkRun(p) {
    if (!active || p?.runId !== active.runId) fail('活动已结束或已切换，请等待当前课堂同步');
  }
  function select(actor, p) {
    checkRun(p);
    if (!active.pages.some((x) => x.id === p.pageId)) fail('无权访问此分支页面', 403);
    if (active.routes.size) {
      const current = view(actor);
      const target = (current.route ? current.pages : current.choices).find(x => x.id === p.pageId);
      if (!target) fail('当前小组无权进入此路线或页面', 403);
      const { groupId, position } = access(actor);
      if (!current.route) active.choices.set(groupId, target.title);
      active.positions.set(position, p.pageId);
    } else active.positions.set(actor, p.pageId);
    return view(actor);
  }
  function stop() {
    if (active) {
      history.set(active.id, active);
      active = null;
      revision++;
    }
    return summary();
  }
  function guard(actor, type, id, stamp) {
    const key = type + ':' + id;
    if (!active && !managed.has(key)) return;
    if (!active) fail('此任务所属活动已结束', 403);
    checkRun(stamp);
    if (stamp.pageId !== view(actor).pageId || !view(actor).tasks.some((t) => taskKey(t) === key))
      fail('当前分支没有此任务权限', 403);
  }
  return {
    record,
    start,
    stop,
    summary,
    view,
    read,
    select,
    guard,
    checkRun,
    filter(actor, type, rows) {
      if (!active) return rows.filter((r) => !managed.has(type + ':' + r.id));
      const tasks = view(actor).tasks;
      return rows.filter((r) => tasks.some((t) => t.type === type && t.id === r.id));
    },
    pageChanged(id) {
      if (active && active.ownerSlide !== id) stop();
    },
    clear() {
      active = null;
      revision++;
      records.clear();
      history.clear();
      managed.clear();
    },
  };
}
module.exports = { createFlow };
