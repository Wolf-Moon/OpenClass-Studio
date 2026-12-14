const JSZip = require('jszip');
const fs = require('node:fs');
const { Readable } = require('node:stream');
const clean = (value) =>
  String(value || '作品')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 100) || '作品';
const xml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c],
  );
function noteSVG(note, config) {
  let ink = '',
    masks = '',
    i = 0;
  for (const o of note.objects) {
    const a = o.points[0],
      b = o.points.at(-1);
    let shape;
    if (o.kind === 'text')
      shape = `<text x="${a[0]}" y="${a[1]}" font-size="${o.fontSize}" font-family="sans-serif" fill="${xml(o.color)}" stroke="none">${xml(o.text)}</text>`;
    else if (o.kind === 'rectangle')
      shape = `<rect x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(b[0] - a[0])}" height="${Math.abs(b[1] - a[1])}"/>`;
    else if (o.kind === 'ellipse')
      shape = `<ellipse cx="${(a[0] + b[0]) / 2}" cy="${(a[1] + b[1]) / 2}" rx="${Math.abs(b[0] - a[0]) / 2}" ry="${Math.abs(b[1] - a[1]) / 2}"/>`;
    else
      shape = `<path d="M${a.join(' ')} ${
        o.points
          .slice(1)
          .map((p) => 'L' + p.join(' '))
          .join(' ') || 'l0.1 0'
      }"/>`;
    const stroke = `<g fill="none" stroke="${o.kind === 'eraser' ? 'black' : xml(o.color)}" stroke-width="${o.width}" stroke-linecap="round" stroke-linejoin="round"${o.kind !== 'eraser' && o.texture !== 'solid' ? ` stroke-dasharray="${o.texture === 'dotted' ? '1 ' + o.width * 2.5 : o.width * 3 + ' ' + o.width * 2}"` : ''}>${shape}</g>`;
    if (o.kind === 'eraser') {
      const id = 'erase' + i++;
      masks += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="600"><rect width="800" height="600" fill="white"/>${stroke}</mask>`;
      ink = `<g mask="url(#${id})">${ink}</g>`;
    } else ink += stroke;
  }
  const outline =
    config.shape === 'circle'
      ? '<ellipse cx="400" cy="300" rx="400" ry="300"/>'
      : config.shape === 'heart'
        ? '<polygon points="400,600 40,288 0,150 96,30 240,0 400,120 560,0 704,30 800,150 760,288"/>'
        : `<rect width="800" height="600" rx="${config.shape === 'rounded' ? 60 : 0}"/>`;
  const pattern =
    config.pattern === 'grid'
      ? '<path d="M0 0H24 M0 0V24" stroke="#0002"/>'
      : config.pattern === 'dots'
        ? '<circle cx="1" cy="1" r="1" fill="#0003"/>'
        : '<path d="M0 24H24" stroke="#0002"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${config.width}" height="${config.height}" viewBox="0 0 800 600" preserveAspectRatio="none"><title>${xml(note.name)}</title><defs><clipPath id="paper">${outline}</clipPath><pattern id="pattern" width="24" height="24" patternUnits="userSpaceOnUse">${pattern}</pattern>${masks}</defs><g clip-path="url(#paper)"><rect width="800" height="600" fill="${xml(config.background)}"/>${config.backgroundImage ? `<image href="${xml(config.backgroundImage)}" width="800" height="600" preserveAspectRatio="xMidYMid slice"/>` : config.pattern !== 'plain' ? '<rect width="800" height="600" fill="url(#pattern)"/>' : ''}${ink}</g></svg>`;
}
function createCollections({
  transfers,
  photoWalls,
  stickyWalls,
  scratch,
  activities,
  snapshot,
  roster,
}) {
  const allowed = new Set();
  const bindings = new Map();
  let exporting = false;
  const fail = (message, status = 403) => {
    throw Object.assign(Error(message), { status });
  };
  const json = (value) => JSON.stringify(value, null, 2);
  const textEntry = (key, name, value) => ({
    key,
    name: clean(name) + '.json',
    mime: 'application/json',
    content: () => json(value),
  });
  async function rows() {
    const state = snapshot(),
      members = roster.list('teacher');
    const person = (id) => members.find((m) => m.id === id)?.name || '已离开的学生';
    const result = [
      {
        key: 'chat:classroom',
        title: '课堂聊天记录',
        entries: (state.messages || [])
          .filter((m) => ['submission.received', 'teacher.message'].includes(m.type))
          .map((m, i) => textEntry(m.id, `${i + 1}-${m.name || '教师'}`, m)),
      },
    ];
    for (const w of photoWalls.describe()) {
      const list = photoWalls.invoke('teacher', 'photoWall.list', { id: w.id });
      result.push({
        key: 'photoWall:' + w.id,
        title: w.title,
        entries: list.photos.flatMap((row) =>
          row.files.map((f, i) => ({
            key: f.fileId,
            name:
              clean(row.displayName || row.groupName || person(row.participantId)) +
              '-' +
              (i + 1) +
              '-' +
              clean(f.name),
            fileId: f.fileId,
            mime: f.mime,
          })),
        ),
      });
    }
    for (const w of stickyWalls.describe()) {
      const list = stickyWalls.invoke('teacher', 'stickyWall.list', { id: w.id });
      result.push({
        key: 'stickyWall:' + w.id,
        title: w.title,
        entries: list.notes.map((n, i) => ({
          key: n.id,
          name: clean(n.name) + '-便签' + (i + 1) + '.svg',
          mime: 'image/svg+xml',
          content: () => noteSVG(n, w),
          extra: {
            name: clean(n.name) + '-便签' + (i + 1) + '.json',
            content: () => json({ config: w, note: n }),
          },
        })),
      });
    }
    for (const task of await scratch.invoke('teacher', 'scratch.list')) {
      const data = await scratch.invoke('teacher', 'scratch.submissions', { id: task.id });
      result.push({
        key: 'scratch:' + task.id,
        title: task.title,
        entries: [
          ...data.works
            .filter((w) => w.history.length && w.fileId)
            .map((w) => ({ key: w.key, name: w.downloadName, fileId: w.fileId })),
          ...data.pending.map((w) => ({
            key: 'pending:' + w.id,
            name: '待审核-' + w.downloadName,
            fileId: w.fileId,
          })),
        ],
      });
    }
    for (const a of activities.invoke('teacher', 'activity.list'))
      result.push({
        key: 'activity:' + a.id,
        title: a.title,
        entries: a.submissions.map((s, i) =>
          textEntry(
            s.key,
            `${i + 1}-${a.mode === 'group' ? members.find((m) => m.groupId === s.key)?.groupName || person(s.participantId) : person(s.participantId)}`,
            { activity: a.title, fields: a.fields, ...s },
          ),
        ),
      });
    const files = transfers
      .invoke('teacher', 'file.list', {})
      .files.filter((f) => f.owner !== 'teacher' && f.complete);
    const used = new Set(result.flatMap((r) => r.entries.map((e) => e.fileId).filter(Boolean)));
    for(const channel of new Set(files.map(f=>f.channel))){
      if(channel==='uploads')continue;
      result.push({key:'files:'+channel,title:channel,entries:files.filter(f=>f.channel===channel).map(f=>({key:f.id,name:clean(person(f.owner))+'-'+clean(f.name),fileId:f.id,mime:f.mime}))});
    }
    result.push({
      key: 'files:uploads',
      title: '其他上传文件 / 已完成分段媒体',
      entries: files
        .filter((f) => !used.has(f.id) && !/^scratch[.]/.test(f.channel))
        .map((f) => ({
          key: f.id,
          name: clean(person(f.owner)) + '-' + clean(f.name),
          fileId: f.id,
          mime: f.mime,
        })),
    });
    return result;
  }
  function check(key) {
    if (!allowed.has(key) && ![...bindings.values()].some(b=>b.sourceKey===key&&allowed.has(b.key))) fail('请先在该组件的属性设置中开启“允许保存数据”');
  }
  return {
    traceSources(activityId) {
      return [...bindings.values()].filter(b=>b.sourceKey==='activity:'+activityId).map(b=>({instanceId:b.key.slice(10),label:b.label,fields:b.fields||[],allowSaveData:allowed.has(b.key)}));
    },
    tracePermission(activityId, instances) {
      // Each selected instance must independently authorize the exact field range. Never union grants.
      return Array.isArray(instances)&&instances.length===1&&instances.every(i=>{
        const b=bindings.get('component:'+i.instanceId);
        return b&&b.sourceKey==='activity:'+activityId&&allowed.has(b.key)&&Array.isArray(i.allowedFields)&&i.allowedFields.length===1&&(!b.fields||b.fields.includes(i.allowedFields[0]));
      });
    },
    clear() {
      allowed.clear();
      bindings.clear();
    },
    check,
    async invoke(op, p = {}) {
      if(op==='collection.bind') {
        if(typeof p.instanceId!=='string'||!/^[-\w.]{1,128}$/.test(p.instanceId)||typeof p.sourceKey!=='string'||!/^(chat|files|photoWall|stickyWall|scratch|activity):[-\w.]{1,80}$/.test(p.sourceKey)||typeof p.allowSaveData!=='boolean'||typeof p.label!=='string'||!p.label.trim()||p.label.length>120)fail('组件保存绑定无效',400);
        if(p.fields!==undefined&&(!p.sourceKey.startsWith('activity:')||!Array.isArray(p.fields)||!p.fields.length||p.fields.length>20||p.fields.some(f=>typeof f!=='string'||!/^[-\w.]{1,80}$/.test(f))))fail('组件保存字段无效',400);
        const key='component:'+p.instanceId;
        if(!bindings.has(key)&&bindings.size>=500)fail('保存组件数量超限',400);
        bindings.set(key,{key,sourceKey:p.sourceKey,label:p.label,fields:p.fields});
        p.allowSaveData?allowed.add(key):allowed.delete(key);return {key};
      }
      const all = await rows();
      for(const b of bindings.values()) {
        const source=all.find(r=>r.key===b.sourceKey);if(!source)continue;
        const entries=b.fields?source.entries.map(e=>({...e,content:()=>{const data=JSON.parse(e.content());data.fields=data.fields.filter(f=>b.fields.includes(f.id));data.values=Object.fromEntries(Object.entries(data.values).filter(([k])=>b.fields.includes(k)));return json(data);}})):source.entries;
        all.push({key:b.key,title:b.label,entries});
      }
      if (op === 'collection.list')
        return all.map((r) => ({
          key: r.key,
          title: r.title,
          allowSaveData: allowed.has(r.key),
          entries: r.entries.map((e) => ({ key: e.key, name: e.name })),
        }));
      const row = all.find((r) => r.key === p.key);
      if (!row) fail('收集项目不存在', 404);
      if (op === 'collection.configure') {
        if (typeof p.allowSaveData !== 'boolean') fail('保存设置须为布尔值', 400);
        p.allowSaveData ? allowed.add(row.key) : allowed.delete(row.key);
        return { key: row.key, allowSaveData: allowed.has(row.key) };
      }
      check(row.key);
      if (op !== 'collection.export') fail('未知保存操作', 400);
      if (exporting) fail('正在生成下载文件，请稍后重试', 409);
      const entries =
        p.entryKeys === undefined
          ? row.entries
          : Array.isArray(p.entryKeys) &&
              p.entryKeys.length &&
              new Set(p.entryKeys).size === p.entryKeys.length
            ? p.entryKeys.map((key) => {
                const e = row.entries.find((e) => e.key === key);
                if (!e) fail('提交已变化，请刷新列表', 409);
                return e;
              })
            : fail('请选择至少一项作品', 400);
      if (!entries.length) fail('还没有可保存的数据', 409);
      exporting = true;
      try {
        if (p.single === true) {
          if (entries.length !== 1) fail('单项下载只能选择一项', 400);
          const e = entries[0];
          const source = e.fileId ? transfers.source(e.fileId) : null;
          const output = await transfers.createDownload(
            clean(e.name),
            e.mime || source?.mime || 'application/octet-stream',
            source ? fs.createReadStream(source.disk) : Readable.from([e.content()]),
            () => check(row.key),
          );
          return { fileId: output.id, name: output.name };
        }
        const zip = new JSZip();
        for (const [i, e] of entries.entries()) {
          const prefix = String(i + 1).padStart(3, '0') + '/';
          zip.file(
            prefix + clean(e.name),
            e.fileId ? fs.createReadStream(transfers.source(e.fileId).disk) : e.content(),
          );
          if (e.extra) zip.file(prefix + e.extra.name, e.extra.content());
        }
        zip.file(
          '清单.json',
          json({
            title: row.title,
            savedAt: new Date().toISOString(),
            entries: entries.map((e) => ({ key: e.key, name: e.name })),
          }),
        );
        const output = await transfers.createDownload(
          clean(row.title) + '.zip',
          'application/zip',
          zip.generateNodeStream({ streamFiles: true, compression: 'STORE' }),
          () => check(row.key),
        );
        return { fileId: output.id, name: output.name };
      } finally {
        exporting = false;
      }
    },
  };
}
module.exports = { createCollections, noteSVG };
