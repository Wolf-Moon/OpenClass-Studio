// Served only by the authenticated standalone management surface. Never displays Trace secrets.
(() => {
  const section = document.createElement('section');
  section.id='server-trace';
  section.className = 'trace-panel';
  section.innerHTML =
    '<h2>学迹作业</h2><p>先在学迹创建作业并批准配对，再选择课件中已开启“允许保存数据”的小组单题投票。关闭课堂只冻结分组；提交答案需要另行确认。</p>';
  document.querySelector('main').append(section);
  const message = document.createElement('p');
  message.setAttribute('role', 'status');
  const endpoint = document.createElement('input');
  endpoint.value = 'http://127.0.0.1:8318/api/integration/v2';
  endpoint.setAttribute('aria-label', '本机学迹服务地址');
  const controls = document.createElement('div'),
    bindingUI = document.createElement('div'),
    membersUI = document.createElement('div'),
    previewUI = document.createElement('div'),
    queueUI = document.createElement('div');
  section.append(endpoint, controls, message, bindingUI, membersUI, previewUI, queueUI);
  const call = (op, p) => window.classroomHost.manage('trace.' + op, p);
  const button = (host, label, fn) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = async () => {
      b.disabled = true;
      try {
        await fn();
      } catch (e) {
        message.textContent = e.message;
      } finally {
        b.disabled = false;
      }
    };
    host.append(b);
    return b;
  };
  const select = (host, label, rows) => {
    const l = document.createElement('label');
    l.append(label);
    const s = document.createElement('select');
    s.setAttribute('aria-label', label);
    for (const r of rows) s.add(new Option(r.label, r.id));
    l.append(s);
    host.append(l);
    return s;
  };
  button(controls, '请求配对', async () => {
    const r = await call('pair', { endpoint: endpoint.value });
    message.textContent =
      '请在学迹批准配对，核对码：' + r.verificationCode + '；到期：' + r.expiresAt;
  });
  button(controls, '已批准，完成配对', async () => {
    const r = await call('claim');
    message.textContent = r.pending ? '仍等待学迹批准。' : '配对完成。';
    if (!r.pending) await load();
  });
  button(controls, '刷新作业与队列', load);
  async function preview(subjectIds) {
    const r = await call('preview', { subjectIds });
    previewUI.replaceChildren();
    const h = document.createElement('h3');
    h.textContent = '确认提交到：' + r.assignment;
    const detail = document.createElement('pre');
    detail.textContent = r.entries
      .map(
        (e) =>
          e.name +
          '\n' +
          e.title +
          '\n答案：' +
          e.answer +
          '\n选项：' +
          e.options.map((o) => o.id + ' ' + o.text).join('；') +
          '\n接收时间：' +
          e.acceptedAt,
      )
      .join('\n\n');
    const p = document.createElement('p');
    p.textContent = r.notice;
    previewUI.append(h, detail, p);
    button(previewUI, '确认交给学迹', async () => {
      const result = await call('confirm', { confirmationId: r.confirmationId });
      message.textContent = '已保存提交 ' + result.batchId + '，请查看下方逐项传输状态。';
      previewUI.replaceChildren();
      await load();
    });
    button(previewUI, '取消', () => previewUI.replaceChildren());
  }
  async function load() {
    const s = await call('status');
    bindingUI.replaceChildren();
    queueUI.replaceChildren();
    membersUI.replaceChildren();
    endpoint.value = s.endpoint;
    message.textContent = s.paired
      ? '已配对；只有手动确认的答案会持久保存。'
      : '尚未配对；需要学迹支持 v2 接口。';
    if (s.recoveryClose)
      button(bindingUI, '恢复确认关闭：' + s.recoveryClose.sessionTitle, async () => {
        await call('recoverClose');
        await load();
      });
    for (const j of s.jobs) {
      const row = document.createElement('div'),
        text = document.createElement('p');
      text.textContent = `${j.authorizedAt} · ${j.received}/${j.count} 项已收到回执 · ${{ complete: '传输完成', cancelled: '已取消', pending: '待传输', paused: '已暂停' }[j.status] || j.status} ${j.error}`;
      row.append(text);
      const list = document.createElement('ul');
      for (const e of j.entries || []) {
        const li = document.createElement('li');
        li.textContent =
          (s.binding?.groups.find((g) => g.id === e.targetId)?.name || e.targetId) +
          '：' +
          ({
            stored: '已保存',
            duplicate: '已保存（重复请求）',
            superseded: '旧版本已处理，不再保存正文',
            pending: '未收到回执',
          }[e.state] || e.state) +
          (e.version ? ' · 版本 ' + e.version : '') +
          (e.error ? ' · ' + e.error : '');
        list.append(li);
      }
      row.append(list);
      queueUI.append(row);
      if (!['complete', 'cancelled'].includes(j.status)) {
        button(row, '核对许可后原样重试', async () => {
          await call('retry', { batchId: j.id });
          await load();
        });
        button(row, '取消剩余传输', async () => {
          await call('cancel', { batchId: j.id });
          await load();
        });
      }
    }
    if (s.binding) {
      const b = s.binding,
        p = document.createElement('p');
      p.textContent =
        b.title +
        ' · 截止：' +
        b.deadlineAt +
        ' · ' +
        (b.closePending ? '关闭待学迹确认' : b.closed ? '课堂已关闭，分组已冻结' : '课堂进行中');
      bindingUI.append(p);
      button(bindingUI, b.closePending ? '重试确认关闭' : '关闭课堂并冻结分组', async () => {
        await call('close');
        await load();
      });
      const members = (await window.classroomHost.manage('status')).participants || [];
      const checked = [];
      for (const g of b.groups) {
        const l = document.createElement('label'),
          c = document.createElement('input');
        c.type = 'checkbox';
        c.value = g.id;
        l.append(c, document.createTextNode(g.number + ' · ' + g.name));
        membersUI.append(l);
        checked.push(c);
      }
      button(membersUI, '预览所选小组答案', () =>
        preview(checked.filter((c) => c.checked).map((c) => c.value)),
      );
      if (!b.closed)
        for (const m of members) {
          const row = document.createElement('div');
          membersUI.append(row);
          const gs = select(
            row,
            m.name + ' 的学迹小组',
            b.groups.map((g) => ({ id: g.id, label: g.number + ' · ' + g.name })),
          );
          gs.value = b.selected.find((x) => x.participantId === m.id)?.targetId || '';
          button(row, '批准选择 / 替换原设备', async () => {
            await call('selectGroup', { participantId: m.id, targetId: gs.value, replace: true });
            await load();
          });
        }
      return;
    }
    if (!s.paired) return;
    const c = await call('catalog'),
      sources = await call('sources');
    const assignment = select(
      bindingUI,
      '学迹作业',
      c.assignments.map((a) => ({
        id: a.id,
        label:
          (c.sessions.find((s) => s.id === a.sessionId)?.title || '') +
          ' / ' +
          a.title +
          '（' +
          a.deadlineAt +
          '）',
      })),
    );
    const source = select(
      bindingUI,
      '投票组件',
      sources.flatMap((a) =>
        a.instances
          .filter((i) => i.allowSaveData)
          .map((i) => ({
            id: JSON.stringify([a.id, i.instanceId]),
            label: a.title + ' / ' + i.label,
          })),
      ),
    );
    const label = document.createElement('label'),
      project = document.createElement('input');
    label.append('课件名称', project);
    bindingUI.append(label);
    button(bindingUI, '绑定所选作业与组件', async () => {
      if (!source.value) throw Error('没有可保存的小组单题投票，请先在导出课件中打开相应组件');
      const [activityId, instanceId] = JSON.parse(source.value);
      await call('bind', {
        assignmentId: assignment.value,
        activityId,
        instanceId,
        projectId: project.value,
      });
      await load();
    });
  }
  void load().catch((e) => {
    message.textContent = e.message;
  });
})();
