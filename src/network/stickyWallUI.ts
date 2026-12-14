/** Shared teacher/student UI; self-contained for offline export serialization. */
export function createStickyWallUI(
  host: HTMLElement,
  request: (op: string, p: any) => Promise<any>,
  teacher: boolean,
  initial: any,
  openClassroomDialog: (dialog: HTMLDialogElement) => void = window.OpenClassPopups?.showModal ?? (dialog => dialog.showModal()),
) {
  let state: any = initial,
    signature = '',
    dragging = false,
    disposed = false,
    suspended = false,
    busy = false,
    editor: HTMLDialogElement | null = null;
  const node = (tag: string, text = '', parent: HTMLElement = host) => {
    const e = document.createElement(tag);
    e.textContent = text;
    parent.append(e);
    return e;
  };
  const style = node('style');
  style.textContent = `.oc-sticky button,.oc-sticky input,.oc-sticky select{font:inherit;min-height:40px;box-sizing:border-box}.oc-sticky button{cursor:pointer;border:1px solid #bbc6d6;border-radius:6px;background:#eef4ff;color:#203652;padding:6px 10px}.oc-sticky .sw-board{position:relative;width:100%;box-sizing:border-box;aspect-ratio:16/9;max-height:280px;background:#e5edf1;overflow:hidden;border:1px solid #a8bacb;touch-action:none}.oc-sticky .sw-tray{display:flex;gap:16px;min-height:110px;overflow:auto;padding:12px;background:#f0f3f7}.oc-sticky .sw-note{position:absolute;touch-action:none;user-select:none;cursor:grab;box-shadow:0 3px 8px #0003}.oc-sticky .sw-note canvas{width:100%;height:100%;pointer-events:none}.oc-sticky .sw-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:8px}.oc-sticky .sw-tools label{display:flex;gap:4px;align-items:center;white-space:nowrap}.oc-sticky input{max-width:180px}.oc-sticky .sw-status{font:14px sans-serif;min-height:22px}.oc-sticky-editor{width:min(960px,96vw);max-height:96dvh;padding:0;border:1px solid #789;border-radius:8px;background:white;color:#203652}.oc-sticky-editor[open]{display:flex;flex-direction:column}.oc-sticky-editor header{display:flex;align-items:center;justify-content:space-between;padding:8px;background:#edf3fa;flex-shrink:0}.oc-sticky-editor .sw-body{overflow:auto;min-height:0}.oc-sticky-editor .sw-paper{width:min(100%,620px);margin:auto;touch-action:none;position:relative}.oc-sticky-editor canvas{display:block;width:100%;height:100%;touch-action:none}.oc-sticky-editor::backdrop{background:#0006}`;
  host.classList.add('oc-sticky');
  if (teacher) {
    host.classList.add('sw-teacher');
    style.textContent += '.oc-sticky.sw-teacher{display:flex;flex-direction:column;height:100%;min-height:0}.oc-sticky.sw-teacher .sw-board{flex:1;min-height:100px;max-height:none;aspect-ratio:auto}.oc-sticky.sw-teacher .sw-tray{flex:0 0 110px;min-height:0}';
  }
  const toolbar = node('div');
  toolbar.className = 'sw-tools';
  if (teacher) toolbar.style.display = 'none';
  const status = node('div');
  status.className = 'sw-status';
  status.setAttribute('role', 'status');
  status.hidden = teacher;
  const report = (error: any) => {
    status.textContent = String(error);
    status.hidden = false;
    if (teacher)
      setTimeout(() => {
        status.hidden = true;
      }, 5000);
  };
  style.textContent +=
    '.oc-sticky .sw-handle{position:absolute;width:36px;height:36px;min-height:36px;padding:0;border:2px solid #2587d4;border-radius:50%;background:white;color:#184e8b;z-index:5;touch-action:none;display:none}.oc-sticky .sw-note[data-selected=true] .sw-handle{display:block}.oc-sticky .sw-note[data-selected=true]{outline:2px solid #2587d4}.oc-sticky .sw-note{box-shadow:none}.oc-sticky .sw-paper-note{box-shadow:0 3px 8px #0003}';
  const board = node('div');
  board.className = 'sw-board';
  board.setAttribute('aria-label', '便签墙');
  node(
    'div',
    teacher ? '待部署区 · 拖动便签到上方墙面' : '待部署区 · 自由模式可拖动自己的便签上墙',
  );
  const tray = node('div');
  tray.className = 'sw-tray';
  tray.setAttribute('aria-label', '待部署区');
  let selected: string | null = null;
  const button = (text: string, action: () => any, parent = toolbar) => {
    const b = node('button', text, parent) as HTMLButtonElement;
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try {
        await action();
      } catch (e) {
        report(e);
      } finally {
        b.disabled = false;
      }
    };
    return b;
  };
  const invoke = (op: string, p: any = {}) => request('stickyWall.' + op, { id: initial.id, ...p });
  const clip = (s: string) =>
    s === 'circle'
      ? 'ellipse(50% 50% at 50% 50%)'
      : s === 'heart'
        ? 'polygon(50% 100%,5% 48%,0 25%,12% 5%,30% 0,50% 20%,70% 0,88% 5%,100% 25%,95% 48%)'
        : 'none';
  const paper = (el: HTMLElement, c: any) => {
    el.style.backgroundColor = c.background;
    el.style.borderRadius = c.shape === 'rounded' ? '18px' : '0';
    el.style.clipPath = clip(c.shape);
    el.style.backgroundImage = c.backgroundImage
      ? `url("${c.backgroundImage}")`
      : c.pattern === 'lines'
        ? 'repeating-linear-gradient(transparent 0 23px,#0002 24px)'
        : c.pattern === 'grid'
          ? 'linear-gradient(#0002 1px,transparent 1px),linear-gradient(90deg,#0002 1px,transparent 1px)'
          : c.pattern === 'dots'
            ? 'radial-gradient(#0003 1px,transparent 2px)'
            : 'none';
    el.style.backgroundSize = c.backgroundImage
      ? 'cover'
      : c.pattern === 'grid' || c.pattern === 'dots'
        ? '24px 24px'
        : 'auto';
  };
  // Keep the existing 800 × 600 stroke coordinates; lay out glyphs in square units.
  const measure = document.createElement('canvas').getContext('2d')!;
  function textLayout(o: any) {
    const sx = state.width / 800, sy = state.height / 600;
    const unit = Math.min(sx, sy);
    const xScale = unit / sx, yScale = unit / sy;
    const [x, y] = o.points[0];
    const available = Math.max(1, (800 - x - 6) / xScale);
    measure.font = o.fontSize + 'px sans-serif';
    const lines: string[] = [];
    for (const paragraph of o.text.replace(/\r\n?/g, '\n').split('\n')) {
      let line = '';
      for (const char of paragraph) {
        if (line && measure.measureText(line + char).width > available) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
      lines.push(line);
    }
    const leading = o.fontSize * 1.2;
    const right = x + Math.max(...lines.map(line => measure.measureText(line).width)) * xScale;
    return {lines, leading, xScale, yScale, box: [x, y - o.fontSize*yScale, right, y + ((lines.length-1)*leading + o.fontSize*.25)*yScale]};
  }
  function sizeCanvas(canvas: HTMLCanvasElement, longest: number) {
    const factor = longest / Math.max(state.width, state.height);
    canvas.width = Math.max(1, Math.round(state.width * factor));
    canvas.height = Math.max(1, Math.round(state.height * factor));
  }
  function paint(canvas: HTMLCanvasElement, objects: any[], selection = -1) {
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(canvas.width / 800, canvas.height / 600);
    for (const o of objects) {
      ctx.save();
      ctx.strokeStyle = o.color;
      ctx.fillStyle = o.color;
      ctx.lineWidth = o.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(
        o.texture === 'dotted'
          ? [1, o.width * 2.5]
          : o.texture === 'dash'
            ? [o.width * 3, o.width * 2]
            : [],
      );
      if (o.kind === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.setLineDash([]);
      }
      const a = o.points[0],
        b = o.points.at(-1);
      ctx.beginPath();
      if (o.kind === 'text') {
        ctx.font = `${o.fontSize}px sans-serif`;
        const layout = textLayout(o);
        ctx.translate(a[0], a[1]);
        ctx.scale(layout.xScale, layout.yScale);
        layout.lines.forEach((line, index) => ctx.fillText(line, 0, index * layout.leading));
      } else if (o.kind === 'rectangle') ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      else if (o.kind === 'ellipse') {
        ctx.ellipse(
          (a[0] + b[0]) / 2,
          (a[1] + b[1]) / 2,
          Math.max(0.1, Math.abs(a[0] - b[0]) / 2),
          Math.max(0.1, Math.abs(a[1] - b[1]) / 2),
          0,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else {
        ctx.moveTo(a[0], a[1]);
        for (const p of o.points.slice(1)) ctx.lineTo(p[0], p[1]);
        if (o.points.length === 1) ctx.lineTo(a[0] + 0.1, a[1]);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (selection >= 0 && objects[selection]) {
      const b = bounds(objects[selection]);
      ctx.strokeStyle = '#1976d2';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(b[0] - 8, b[1] - 8, b[2] - b[0] + 16, b[3] - b[1] + 16);
    }
    ctx.restore();
  }
  function bounds(o: any) {
    const xs = o.points.map((p: number[]) => p[0]),
      ys = o.points.map((p: number[]) => p[1]);
    return o.kind === 'text'
      ? textLayout(o).box
      : [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  function openDrawing(note?: any) {
    if (editor) return;
    const dialog = document.createElement('dialog');
    editor = dialog;
    dialog.className = 'oc-sticky oc-sticky-editor';
    dialog.setAttribute('aria-label', '绘制便签');
    document.body.append(dialog);
    dialog.append(style.cloneNode(true));
    const editorStyle=node('style','',dialog);
    editorStyle.textContent='.oc-sticky-editor[open]{width:100vw;height:100dvh;max-width:100vw;max-height:100dvh;margin:0;box-sizing:border-box;border:0;border-radius:0}.oc-sticky-editor .sw-body{flex:1;display:flex;flex-direction:column;background:#edf1f5}.oc-sticky-editor .sw-tools{background:white;flex:none}.oc-sticky-editor .sw-desk{display:grid;place-items:center;flex:1;min-height:160px;container-type:size;padding:8px;overflow:auto}.oc-sticky-editor .sw-paper{margin:auto;flex:none;box-shadow:0 2px 12px #0002}.oc-sticky-editor textarea{width:min(300px,55vw);font:inherit}';
    const header = node('header', '', dialog);
    node('strong', note ? '编辑我的便签' : '绘制新便签', header);
    const close = () => {
      dialog.remove();
      editor = null;
    };
    const x = button('×', close, header);
    x.setAttribute('aria-label', '关闭绘图');
    x.style.cssText = 'min-width:44px;font-size:24px';
    dialog.oncancel = (e) => {
      if (e.target !== e.currentTarget) return;
      e.preventDefault();
      close();
    };
    const body = node('div', '', dialog);
    body.className = 'sw-body';
    const tools = node('div', '', body);
    tools.className = 'sw-tools';
    let objects: any[] = JSON.parse(JSON.stringify(note?.objects || [])),
      history: string[] = [],
      redo: string[] = [],
      active: any = null,
      picked = -1,
      start: number[] | null = null,
      original: any;
    const checkpoint = () => {
      history.push(JSON.stringify(objects));
      if (history.length > 40) history.shift();
      redo = [];
    };
    const field = (label: string, tag = 'input') => {
      const l = node('label', label, tools);
      const e = node(tag, '', l) as HTMLInputElement;
      e.setAttribute('aria-label', label);
      return e;
    };
    const tool = field('工具', 'select') as unknown as HTMLSelectElement;
    for (const [v, t] of [
      ['pen', '画笔'],
      ['eraser', '橡皮擦'],
      ['text', '文字'],
      ['select', '选择/移动'],
      ['line', '直线'],
      ['rectangle', '矩形'],
      ['ellipse', '椭圆'],
    ])
      if(!state.tools || state.tools.includes(v)) tool.add(new Option(t, v));
    tool.value=state.tools?.includes(state.initialTool)?state.initialTool:tool.options[0].value;
    tool.disabled=tool.options.length===1;
    const color = field('颜色');
    color.type = 'color';
    color.value = '#254165';
    const width = field('粗细');
    width.type = 'range';
    width.min = '1';
    width.max = '80';
    width.value = '8';
    width.style.width = '100px';
    const texture = field('纹理', 'select') as unknown as HTMLSelectElement;
    for (const [v, t] of [
      ['solid', '实线'],
      ['dotted', '点状'],
      ['dash', '虚线'],
    ])
      texture.add(new Option(t, v));
    const text = field('文字内容', 'textarea') as unknown as HTMLTextAreaElement;
    text.rows = 2;
    text.placeholder = '输入文字，可按回车换行';
    text.maxLength = 500;
    const font = field('字号');
    font.type = 'number';
    font.min = '12';
    font.max = '120';
    font.value = '36';
    font.style.width = '70px';
    const refreshTools=()=>{
      for(const [control,visible] of [[text,tool.value==='text'],[font,tool.value==='text'],[width,!['select','text'].includes(tool.value)],[texture,!['select','text','eraser'].includes(tool.value)],[color,!['select','eraser'].includes(tool.value)]] as const)
        control.parentElement!.style.display=visible?'flex':'none';
    };
    tool.onchange=refreshTools;
    refreshTools();
    const desk=node('div','',body);
    desk.className='sw-desk';
    const paperEl = node('div', '', desk);
    paperEl.className = 'sw-paper';
    paperEl.style.width = 'min(100cqw,' + (100 * state.width / state.height) + 'cqh)';
    paperEl.style.aspectRatio = state.width + '/' + state.height;
    const shape = field('这张便签的形状', 'select') as unknown as HTMLSelectElement;
    for (const [value, label] of [['rectangle','矩形'],['rounded','圆角矩形'],['circle','椭圆'],['heart','爱心']])
      shape.add(new Option(label, value));
    shape.value = note?.shape ?? state.shape;
    const updatePaper = () => paper(paperEl, {...state, shape:shape.value});
    shape.onchange = updatePaper;
    updatePaper();
    const canvas = node('canvas', '', paperEl) as HTMLCanvasElement;
    sizeCanvas(canvas, 800);
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.setAttribute('aria-label', '便签绘图区');
    const redraw = () => paint(canvas, objects, picked);
    button(
      '撤销',
      () => {
        if (history.length) {
          redo.push(JSON.stringify(objects));
          objects = JSON.parse(history.pop()!);
          picked = -1;
          redraw();
        }
      },
      tools,
    );
    button(
      '重做',
      () => {
        if (redo.length) {
          history.push(JSON.stringify(objects));
          objects = JSON.parse(redo.pop()!);
          picked = -1;
          redraw();
        }
      },
      tools,
    );
    button(
      '删除选中',
      () => {
        if (picked >= 0) {
          checkpoint();
          objects.splice(picked, 1);
          picked = -1;
          redraw();
        }
      },
      tools,
    );
    const message = node('div', '', body);
    message.setAttribute('role', 'status');
    const point = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return [((e.clientX - r.left) * 800) / r.width, ((e.clientY - r.top) * 600) / r.height];
    };
    canvas.onpointerdown = (e) => {
      if (active || start) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const p = point(e);
      if (tool.value === 'select') {
        picked = -1;
        for (let i = objects.length - 1; i >= 0; i--) {
          const b = bounds(objects[i]);
          if (p[0] >= b[0] - 12 && p[0] <= b[2] + 12 && p[1] >= b[1] - 12 && p[1] <= b[3] + 12) {
            picked = i;
            break;
          }
        }
        if (picked >= 0) {
          checkpoint();
          start = p;
          original = JSON.parse(JSON.stringify(objects[picked]));
        }
        redraw();
        return;
      }
      if (objects.length >= 600) {
        message.textContent = '笔迹数量已满，请删除部分内容';
        return;
      }
      if (tool.value === 'text' && !text.value.trim()) {
        message.textContent = '请先输入文字内容，再点击画布放置';
        return;
      }
      checkpoint();
      active = {
        kind: tool.value,
        color: color.value,
        width: +width.value,
        texture: texture.value,
        points: [p],
        ...(tool.value === 'text'
          ? { text: text.value, fontSize: Math.max(12, Math.min(120, +font.value || 36)) }
          : {}),
      };
      objects.push(active);
      picked = -1;
      redraw();
    };
    canvas.onpointermove = (e) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      const p = point(e);
      if (start && picked >= 0) {
        objects[picked].points = original.points.map((a: number[]) => [
          Math.max(-1000, Math.min(2000, a[0] + p[0] - start![0])),
          Math.max(-1000, Math.min(2000, a[1] + p[1] - start![1])),
        ]);
        redraw();
      } else if (active && active.kind !== 'text') {
        if (['line', 'rectangle', 'ellipse'].includes(active.kind))
          active.points = [active.points[0], p];
        else if (active.points.length < 5000) active.points.push(p);
        redraw();
      }
    };
    const end = () => {
      active = null;
      start = null;
    };
    canvas.onpointerup = end;
    canvas.onpointercancel = end;
    button(
      '上传便签',
      async () => {
        try {
          await invoke('submit', { noteId: note?.id, revision: note?.revision, objects, shape:shape.value });
          close();
          await refresh(true);
        } catch (e) {
          message.textContent = String(e);
        }
      },
      header,
    );
    for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'wheel'])
      dialog.addEventListener(type, (e) => e.stopPropagation());
    openClassroomDialog(dialog);
    redraw();
  }
  const addNote = !teacher ? button('绘制新便签', () => openDrawing()) : null;
  button('编辑选中便签', () => {
    const n = state.notes?.find((n: any) => n.id === selected);
    if (!n || n.owner !== state.actor) {
      status.textContent = '请选择自己的便签';
      return;
    }
    openDrawing(n);
  }).hidden = teacher;
  const canMove = (n: any) => teacher || (state.mode === 'free' && n.owner === state.actor);
  async function move(n: any, patch: any) {
    try {
      await invoke('move', {
        noteId: n.id,
        revision: n.revision,
        x: n.x,
        y: n.y,
        angle: n.angle,
        deployed: n.deployed,
        ...patch,
      });
      await refresh(true);
    } catch (e) {
      signature = '';
      await refresh();
      report(e);
    }
  }
  function render() {
    if (addNote) {
      const count = state.notes.filter((n: any) => n.owner === state.actor).length;
      addNote.disabled = count >= state.maxNotes;
      addNote.title = `已新增${count}/${state.maxNotes}张（含待部署）`;
    }
    board.replaceChildren();
    tray.replaceChildren();
    const scale = board.clientWidth / 1000;
    for (const n of state.notes || []) {
      const el = node('div', '', n.deployed ? board : tray);
      el.className = 'sw-note';
      el.dataset.noteId = n.id;
      el.dataset.selected = String(selected === n.id);
      el.title = n.name;
      el.setAttribute('aria-label', '便签 ' + n.name);
      const noteScale = n.deployed ? scale : Math.max(scale,80/state.width,70/state.height);
      const w = state.width * noteScale, h = state.height * noteScale;
      el.style.width = w + 'px';
      el.style.height = h + 'px';
      if (n.deployed) {
        el.style.left = n.x * 100 + '%';
        el.style.top = n.y * 100 + '%';
        el.style.transform = `translate(-50%,-50%) rotate(${n.angle}deg)`;
      } else {
        el.style.position = 'relative';
        el.style.flexShrink = '0';
        el.style.transform = `rotate(${n.angle}deg)`;
      }
      const visual = node('div', '', el);
      visual.className = 'sw-paper-note';
      visual.style.cssText = 'position:absolute;inset:0';
      paper(visual, {...state, shape:n.shape ?? state.shape});
      const c = node('canvas', '', visual) as HTMLCanvasElement;
      sizeCanvas(c, 320);
      paint(c, n.objects);
      const name = node('span', n.name, visual);
      name.style.cssText =
        'position:absolute;bottom:0;left:0;background:#fffd;color:#203652;font:12px sans-serif;max-width:100%;overflow:hidden';
      if (canMove(n)) {
        const remove = button(
          '×',
          async () => {
            await invoke('remove', { noteId: n.id, revision: n.revision });
            selected = null;
            await refresh(true);
          },
          el,
        );
        remove.className = 'sw-handle';
        remove.setAttribute('aria-label', '删除便签');
        remove.style.cssText = 'right:-12px;top:-12px;font-size:24px';
        remove.onpointerdown = (e) => e.stopPropagation();
        if (state.rotation === 'free') {
          const rotate = node('button', '↻', el) as HTMLButtonElement;
          rotate.type = 'button';
          rotate.className = 'sw-handle';
          rotate.setAttribute('aria-label', '旋转便签');
          rotate.style.cssText = 'left:calc(50% - 18px);top:-40px;font-size:24px';
          rotate.onpointerdown = (e) => {
            e.stopPropagation();
            e.preventDefault();
            rotate.setPointerCapture(e.pointerId);
            dragging = true;
            const r = el.getBoundingClientRect(),
              cx = r.left + r.width / 2,
              cy = r.top + r.height / 2;
            const start = Math.atan2(e.clientY - cy, e.clientX - cx);
            let angle = n.angle;
            const update = (ev: PointerEvent) => {
              angle =
                ((n.angle +
                  ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - start) * 180) / Math.PI +
                  540) %
                  360) -
                180;
              el.style.transform =
                (n.deployed ? 'translate(-50%,-50%) ' : '') + `rotate(${angle}deg)`;
            };
            const end = (ev: PointerEvent) => {
              rotate.removeEventListener('pointermove', update);
              rotate.removeEventListener('pointerup', end);
              rotate.removeEventListener('pointercancel', end);
              dragging = false;
              if (ev.type === 'pointercancel') {
                el.style.transform =
                  (n.deployed ? 'translate(-50%,-50%) ' : '') + `rotate(${n.angle}deg)`;
                return;
              }
              void move(n, { angle });
            };
            rotate.addEventListener('pointermove', update);
            rotate.addEventListener('pointerup', end);
            rotate.addEventListener('pointercancel', end);
          };
        }
      }
      el.onpointerdown = (e) => {
        selected = n.id;
        for (const item of host.querySelectorAll<HTMLElement>('.sw-note'))
          item.dataset.selected = String(item === el);
        if (!canMove(n)) {
          status.textContent = state.mode === 'teacher' ? '由教师部署便签' : '只能移动自己的便签';
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        dragging = true;
        const before = el.getBoundingClientRect(),
          ghost = el.cloneNode(true) as HTMLElement;
        ghost.querySelector('canvas')?.replaceWith(c.cloneNode());
        const gc = ghost.querySelector('canvas')!;
        gc.getContext('2d')!.drawImage(c, 0, 0);
        Object.assign(ghost.style, {
          position: 'fixed',
          left: before.left + 'px',
          top: before.top + 'px',
          width: before.width + 'px',
          height: before.height + 'px',
          transform: 'none',
          zIndex: '2147483646',
          pointerEvents: 'none',
        });
        const floating = document.createElement('div');
        floating.className = 'oc-sticky';
        floating.append(ghost);
        document.body.append(floating);
        const sx = e.clientX,
          sy = e.clientY;
        const onmove = (ev: PointerEvent) => {
          ghost.style.left = before.left + ev.clientX - sx + 'px';
          ghost.style.top = before.top + ev.clientY - sy + 'px';
        };
        const finish = (ev: PointerEvent) => {
          el.removeEventListener('pointermove', onmove);
          el.removeEventListener('pointerup', finish);
          el.removeEventListener('pointercancel', cancel);
          floating.remove();
          dragging = false;
          const r = board.getBoundingClientRect();
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
          const inside =
            ev.clientX >= r.left &&
            ev.clientX <= r.right &&
            ev.clientY >= r.top &&
            ev.clientY <= r.bottom;
          void move(n, {
            deployed: inside,
            x: Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width)),
            y: Math.max(0.05, Math.min(0.95, (ev.clientY - r.top) / r.height)),
          });
        };
        const cancel = () => {
          floating.remove();
          dragging = false;
          el.removeEventListener('pointermove', onmove);
          el.removeEventListener('pointerup', finish);
          el.removeEventListener('pointercancel', cancel);
        };
        el.addEventListener('pointermove', onmove);
        el.addEventListener('pointerup', finish);
        el.addEventListener('pointercancel', cancel);
      };
    }
    status.textContent =
      state.title +
      ' · ' +
      (state.mode === 'teacher' ? '教师部署' : '自由部署') +
      ' · ' +
      (state.notes?.length || 0) +
      ' 张便签';
  }
  async function refresh(force = false) {
    if (disposed || suspended || busy || dragging) return;
    busy = true;
    try {
      const next = await invoke(
        'list',
        !force && signature !== '' ? { revision: Number(signature) } : {},
      );
      if (next.unchanged) return;
      state = next;
      const s = String(next.revision);
      if (force || s !== signature) {
        signature = s;
        render();
      }
    } catch (e) {
      status.textContent = String(e);
    } finally {
      busy = false;
    }
  }
  const resize = new ResizeObserver(() => {
    if (state.notes && !dragging) render();
  });
  resize.observe(board);
  const timer = setInterval(() => void refresh(), 1500);
  void refresh();
  return {
    refresh,
    suspend(value: boolean) {
      suspended = value;
      if (value && editor?.open) editor.close();
      if (!value) { if (editor && !editor.open) openClassroomDialog(editor); void refresh(true); }
    },
    dispose() {
      disposed = true;
      clearInterval(timer);
      resize.disconnect();
      editor?.remove();
      host.replaceChildren();
    },
  };
}
