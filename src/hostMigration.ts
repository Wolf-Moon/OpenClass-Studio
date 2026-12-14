import type { Project } from './model.js';
import type { MediaEndAction } from './mediaEnd.js';
/** Migrate legacy page state without overwriting new typed variables. */
export function migrateHostProject(input: Project): Project {
  if (!input.slides.some((s) => s.elements.some((e) => e.teachingState))) return input;
  const p = structuredClone(input);
  let changed = false;
  for (const slide of p.slides) {
    const names = new Map<string, string>();
    const ensure = (name: string) => {
      if (names.has(name)) return names.get(name)!;
      slide.variables ??= [];
      let next = name,
        n = 2;
      while (slide.variables.some((v) => v.name === next))
        next = name.slice(0, 90) + ' 旧状态 ' + n++;
      slide.variables.push({ name: next, type: 'number', initial: 0 });
      names.set(name, next);
      return next;
    };
    for (const e of slide.elements) {
      const old = e.teachingState;
      if (!old) continue;

      if (old.condition) ensure(old.condition.variable);
      const actions: MediaEndAction[] = old.actions.map((a) => {
        if (a.type === 'set') {
          ensure(a.variable);
          return {
            type: 'updateData',
            variable: 'page.' + ensure(a.variable),
            operation: 'set',
            value: { literal: a.value },
          };
        }
        if (a.type === 'reset') return { type: 'resetPage' };
        if (a.type === 'pagePopup')
          return { type: 'pagePopup', targetId: a.pageId, popup: a.popup };
        return a;
      });
      if (old.event !== 'none')
        e.eventBindings = [
          ...(e.eventBindings ?? []),
          {
            version: 1,
            trigger: old.event,
            actions,
            completion: old.once ? 'stop' : 'restart',
            condition: old.condition
              ? {
                  op: old.condition.operator,
                  args: [
                    { variable: 'page.' + ensure(old.condition.variable) },
                    { literal: old.condition.value },
                  ],
                }
              : undefined,
          },
        ];
      if (old.initiallyHidden) e.props.initiallyHidden = true;
      delete e.teachingState;
      changed = true;
    }
  }
  if (changed && p.schemaVersion < 14) p.schemaVersion = 14;
  return p;
}
