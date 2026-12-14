import type { TeachingState } from './stateModel';

/** Serialized into offline HTML; keep all runtime helpers inside this function. */
export function mountTeachingState(
  scene: HTMLElement,
  reset: () => void,
  announce: (text: string) => void,
) {
  const rules: { id: string; state: TeachingState }[] = JSON.parse(
    scene.dataset.teachingRules ?? '[]',
  );
  const variables = new Map<string, number>();
  const completed = new Set<string>();
  const abort = new AbortController();
  const objects = new Map(
    Array.from(scene.querySelectorAll<HTMLElement>('[data-object]')).map((n) => [
      n.dataset.object!,
      n,
    ]),
  );
  const originals = new Map(
    Array.from(objects.values()).map((n) => [
      n,
      {
        visibility: n.style.visibility,
        inert: n.inert,
        tabIndex: n.getAttribute('tabindex'),
        cursor: n.style.cursor,
      },
    ]),
  );
  let resetTimer: ReturnType<typeof setTimeout> | undefined;
  const visible = (n: HTMLElement) =>
    !n.closest('[hidden],[inert]') &&
    getComputedStyle(n).visibility !== 'hidden' &&
    getComputedStyle(n).display !== 'none' &&
    Number(getComputedStyle(n).opacity) > 0;
  const allowed = (id: string) => {
    const rule = rules.find((r) => r.id === id);
    if (!rule) return true;
    const { state } = rule;
    if (state.once && completed.has(id)) return false;
    const c = state.condition;
    if (!c) return true;
    const value = variables.get(c.variable) ?? 0;
    return c.operator === 'eq'
      ? value === c.value
      : c.operator === 'gte'
        ? value >= c.value
        : value <= c.value;
  };
  const run = (id: string) => {
    const r = rules.find((r) => r.id === id);
    if (!r) return;
    const node = objects.get(id);
    if (!node || !visible(node) || !allowed(id)) {
      announce('当前步骤条件未满足，未执行');
      return;
    }
    completed.add(id);
    for (const a of r.state.actions) {
      if (a.type === 'media' || a.type === 'pagePopup')
        scene.dispatchEvent(
          new CustomEvent('openclass-popup', {
            bubbles: true,
            detail: { ...a, target: a.type === 'pagePopup' ? a.pageId : undefined },
          }),
        );
      else if (a.type === 'set') variables.set(a.variable, a.value);
      else if (a.type === 'reset') {
        clearTimeout(resetTimer);
        resetTimer = setTimeout(reset, 0);
      } else {
        const target = objects.get(a.targetId);
        if (target) {
          target.style.visibility = a.type === 'show' ? 'visible' : 'hidden';
          target.inert = a.type === 'hide';
          if (a.type === 'hide')
            target.querySelectorAll<HTMLMediaElement>('audio,video').forEach((m) => m.pause());
        }
      }
    }
    announce('教学动作已完成');
  };
  for (const { id, state } of rules) {
    const node = objects.get(id);
    if (!node) continue;
    if (state.initiallyHidden) {
      node.style.visibility = 'hidden';
      node.inert = true;
    }
    if (state.event === 'click') {
      node.dataset.teachingClick = 'true';
      node.tabIndex = 0;
      node.style.cursor = 'pointer';
      node.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          run(id);
        },
        { signal: abort.signal },
      );
      node.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!e.repeat) run(id);
          }
        },
        { signal: abort.signal },
      );
    }
  }
  return {
    canDrop: (id: string) => {
      const r = rules.find((r) => r.id === id);
      return r?.state.event !== 'drop' || allowed(id);
    },
    dropped: (id: string) => {
      if (rules.find((r) => r.id === id)?.state.event === 'drop') run(id);
    },
    dispose: () => {
      clearTimeout(resetTimer);
      abort.abort();
      for (const [n, s] of originals) {
        n.style.visibility = s.visibility;
        n.inert = s.inert;
        n.style.cursor = s.cursor;
        if (s.tabIndex === null) n.removeAttribute('tabindex');
        else n.setAttribute('tabindex', s.tabIndex);
        delete n.dataset.teachingClick;
      }
    },
  };
}
