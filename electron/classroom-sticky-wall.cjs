const { randomUUID } = require('node:crypto');
function createStickyWalls(roster) {
  const walls = new Map();
  const fail = (s, m) => {
    throw Object.assign(Error(m), { status: s });
  };
  const number = (v, min, max) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
      fail(400, '便签数值超出范围');
    return v;
  };
  const color = (v) => {
    if (typeof v !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v)) fail(400, '便签颜色无效');
    return v;
  };
  const choice = (v, a) => {
    if (!a.includes(v)) fail(400, '便签选项无效');
    return v;
  };
  const drawing = (v) => {
    if (!Array.isArray(v) || v.length > 600 || JSON.stringify(v).length > 500000)
      fail(400, '绘图过大，请减少笔迹');
    return v.map((o) => {
      if (!o || typeof o !== 'object') fail(400, '笔迹无效');
      const n = {
        kind: choice(o.kind, ['pen', 'eraser', 'text', 'rectangle', 'ellipse', 'line']),
        color: color(o.color),
        width: number(o.width, 1, 80),
        texture: choice(o.texture, ['solid', 'dotted', 'dash']),
        points: [],
      };
      if (!Array.isArray(o.points) || !o.points.length || o.points.length > 5000)
        fail(400, '笔迹坐标无效');
      n.points = o.points.map((p) => {
        if (!Array.isArray(p) || p.length !== 2) fail(400, '坐标无效');
        return [number(p[0], -1000, 2000), number(p[1], -1000, 2000)];
      });
      if (n.kind === 'text') {
        if (typeof o.text !== 'string' || o.text.length > 500) fail(400, '文字过长');
        n.text = o.text;
        n.fontSize = number(o.fontSize, 12, 120);
      }
      return n;
    });
  };
  const describe = (w) => ({ ...w.config, revision: w.revision });
  return {
    clear() {
      walls.clear();
    },
    describe() {
      return [...walls.values()].map(describe);
    },
    invoke(actor, op, p = {}) {
      if (!p || typeof p.id !== 'string' || !/^[-\w.]{1,80}$/.test(p.id))
        fail(400, '便签墙编号无效');
      let w = walls.get(p.id);
      if (op === 'stickyWall.configure') {
        if (actor !== 'teacher') fail(403, '只有教师可以设置便签墙');
        if (!w && walls.size >= 20) fail(409, '便签墙数量已满');
        if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 120)
          fail(400, '标题无效');
        const c = {
          id: p.id,
          title: p.title,
          mode: choice(p.mode || 'free', ['free', 'teacher']),
          shape: choice(p.shape || 'rectangle', ['rectangle', 'rounded', 'circle', 'heart']),
          width: number(p.width ?? 180, 60, 500),
          height: number(p.height ?? 160, 60, 500),
          background: color(p.background || '#fff4ad'),
          pattern: choice(p.pattern || 'plain', ['plain', 'lines', 'grid', 'dots']),
          rotation: choice(p.rotation || 'free', ['free', 'none', 'random']),
          angleMin: number(p.angleMin ?? -15, -180, 180),
          angleMax: number(p.angleMax ?? 15, -180, 180),
          maxNotes: number(p.maxNotes ?? 10, 1, 50),
        };
        const tools = ['pen','eraser','text','select','line','rectangle','ellipse'];
        c.tools = tools.filter(id => p['allow_'+id] !== false);
        if (!c.tools.some(id=>id!=='select')) fail(400,'请至少开放一种绘制工具');
        c.initialTool = c.tools.includes(p.initialTool) ? p.initialTool : c.tools[0];
        if (!Number.isInteger(c.maxNotes)) fail(400, '便签数量必须为整数');
        if (c.angleMin > c.angleMax) fail(400, '旋转角度范围错误');
        if (p.backgroundImage) {
          if (
            typeof p.backgroundImage !== 'string' ||
            p.backgroundImage.length > 700000 ||
            !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.backgroundImage)
          )
            fail(400, '背景须为小于约500KB的PNG/JPEG/WebP图片');
          c.backgroundImage = p.backgroundImage;
        }
        if (!w) {
          w = { config: c, notes: new Map(), revision: 0 };
          walls.set(p.id, w);
        }
        if (JSON.stringify(w.config) !== JSON.stringify(c)) {
          w.config = c;
          w.revision++;
          for (const n of w.notes.values()) {
            if (c.rotation === 'none') n.angle = 0;
            else if (c.rotation === 'random')
              n.angle = Math.max(c.angleMin, Math.min(c.angleMax, n.angle));
            n.revision++;
          }
        }
        return describe(w);
      }
      if (!w) fail(404, '便签墙尚未开启');
      const identity = actor === 'teacher' ? null : roster.select(actor, 'person');
      if (op === 'stickyWall.list')
        return p.revision === w.revision
          ? { unchanged: true, revision: w.revision }
          : { ...describe(w), actor, notes: [...w.notes.values()] };
      if (op === 'stickyWall.submit') {
        if (actor === 'teacher') fail(403, '请从学生端绘制提交');
        const objects = drawing(p.objects);
        let n = p.noteId ? w.notes.get(p.noteId) : null;
        if (p.noteId && !n) fail(404, '便签不存在');
        if (n && n.owner !== actor) fail(403, '不能修改他人的便签');
        if (
          !n &&
          [...w.notes.values()].filter((n) => n.owner === actor).length >= w.config.maxNotes
        )
          fail(409, '每位学生最多新增' + w.config.maxNotes + '张便签（包含待部署便签）');
        if (!n && w.notes.size >= 1000) fail(409, '便签墙已满');
        if (n && p.revision !== n.revision) fail(409, '便签已更新，请刷新后重试');
        // Previously submitted strokes can survive a teacher changing the allowed tools.
        const previous = new Map();
        for (const o of n?.objects || []) {
          const key = JSON.stringify(o);
          previous.set(key,(previous.get(key)||0)+1);
        }
        for (const o of objects) {
          if(w.config.tools.includes(o.kind)) continue;
          const key=JSON.stringify(o), left=previous.get(key)||0;
          if (!left) fail(403,'教师未开放这项工具，请刷新后重试');
          previous.set(key,left-1);
        }
        const shape = choice(p.shape === undefined ? (n?.shape ?? w.config.shape) : p.shape,
          ['rectangle', 'rounded', 'circle', 'heart']);
        if (!n) {
          n = {
            id: randomUUID(),
            owner: actor,
            name: identity.studentName || identity.displayName,
            objects: [],
            x: 0.5,
            y: 0.5,
            deployed: false,
            angle:
              w.config.rotation === 'random'
                ? w.config.angleMin + Math.random() * (w.config.angleMax - w.config.angleMin)
                : 0,
            revision: 0,
          };
          w.notes.set(n.id, n);
        }
        n.shape = shape;
        n.objects = objects;
        n.revision++;
        w.revision++;
        return n;
      }
      const n = w.notes.get(p.noteId);
      if (!n) fail(404, '便签不存在');
      if (actor !== 'teacher' && (w.config.mode === 'teacher' || n.owner !== actor))
        fail(403, '只有教师或自由模式下便签本人可以部署');
      if (p.revision !== n.revision) fail(409, '便签位置已更新，请重试');
      if (op === 'stickyWall.move') {
        const x = number(p.x, 0, 1),
          y = number(p.y, 0, 1);
        let angle = number(p.angle, -180, 180);
        if (w.config.rotation === 'none') angle = 0;
        if (w.config.rotation === 'random') angle = n.angle;
        Object.assign(n, { x, y, angle, deployed: p.deployed === true, revision: n.revision + 1 });
        w.revision++;
        return n;
      }
      if (op === 'stickyWall.remove') {
        w.notes.delete(n.id);
        w.revision++;
        return { removed: true };
      }
      fail(400, '未知便签墙操作');
    },
  };
}
module.exports = { createStickyWalls };
