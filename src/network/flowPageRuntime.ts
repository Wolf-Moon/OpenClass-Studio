import { installActivitySnapshot } from './activitySnapshot.js';
import { hostDataRuntime } from '../hostData.js';
import { componentDataKernel } from '../components/data.js';

// Only this host-owned interpreter executes in the opaque student iframe.
export function installFlowPage(
  hostFactory: typeof hostDataRuntime,
  kernelFactory: typeof componentDataKernel,
) {
  const config = JSON.parse(document.getElementById('flow-data')!.textContent!);
  const host = hostFactory(kernelFactory, config.globals),
    data = host.page(config.locals);
  let initialized = false,
    token = '',
    counts: Record<string, number> = {};
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText =
    'position:fixed;bottom:0;left:0;right:0;color:#a00;background:#fff;padding:8px;font:18px sans-serif';
  notice.hidden = true;
  document.body.append(notice);
  const report = (e: unknown) => {
    notice.hidden = false;
    notice.textContent = String(e);
  };
  function refresh() {
    for (const row of config.nodes) {
      if (!row.variable) continue;
      const node = document.getElementById(row.domId);
      if (!node) continue;
      try {
        const value = data.evaluate({ variable: row.variable }),
          text = typeof value === 'object' ? JSON.stringify(value) : String(value);
        const parts = node.querySelectorAll('[data-flow-text]');
        if (parts.length) parts.forEach((part, i) => (part.textContent = i ? '' : text));
        else node.textContent = text;
      } catch (e) {
        report(e);
      }
    }
  }
  function save() {
    parent.postMessage({ kind: 'oc-flow-state', token, snapshot: data.snapshot(), counts }, '*');
  }
  window.addEventListener('message', (event) => {
    if (event.source !== parent || event.data?.kind !== 'oc-flow-init' || initialized) return;
    token = event.data.token;
    const saved = event.data.snapshot,
      initial = data.snapshot();
    try {
      if (saved)
        data.restore({
          global: { ...initial.global, ...saved.global },
          page: { ...initial.page, ...saved.page },
        });
      counts = event.data.counts || {};
      initialized = true;
      refresh();
      save();
    } catch (e) {
      report(e);
    }
  });
  for (const row of config.nodes) {
    const node = document.getElementById(row.domId);
    if (!node || !row.events.length) continue;
    node.style.cursor = 'pointer';
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', row.name || '修改变量');
    const run = () => {
      if (!initialized) return;
      row.events.forEach((event: any, index: number) => {
        try {
          if (event.trigger && event.trigger !== 'click') return;
          const rounds = event.rounds?.length ? event.rounds : [event.actions],
            key = row.domId + ':' + index,
            count = counts[key] || 0;
          if (event.word || event.sourceId)
            throw Error('学生分支暂不支持此点击来源，请使用对象单击事件');
          if (event.condition && !data.evaluate(event.condition)) return;
          if (event.completion === 'stop' && count >= rounds.length) return;
          const actions = rounds[count % rounds.length];
          if (actions.some((a: any) => a.type !== 'updateData'))
            throw Error('学生分支此事件包含尚未支持的动作，未执行');
          const before = data.snapshot();
          try {
            for (const action of actions) data.update(action);
          } catch (e) {
            data.restore(before);
            throw e;
          }
          counts[key] = count + 1;
          refresh();
          save();
        } catch (e) {
          report(e);
        }
      });
    };
    node.addEventListener('click', run);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        run();
      }
    });
  }
  parent.postMessage({ kind: 'oc-flow-ready' }, '*');
}
export const flowPageRuntimeSource = `(${installActivitySnapshot.toString()})();(${installFlowPage.toString()})(${hostDataRuntime.toString()},${componentDataKernel.toString()});`;
