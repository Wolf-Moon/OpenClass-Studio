import { migrateHostProject } from './hostMigration';
import { editorReducer, initialState, type Action, type EditorState } from './store';
import type { Project } from './model';
export const HISTORY_LIMIT = 100;
interface Snapshot {
  project: Project;
  slideId: string;
  selectedSlideIds?: string[];
  selection: string[];
  revision: number;
}
export interface HistoryState {
  present: EditorState;
  past: Snapshot[];
  future: Snapshot[];
  transaction?: { key: string; before: Snapshot };
  revision: number;
  clock: number;
  savedRevision: number;
  sessionId: string;
  documentId?: string;
  name: string;
}
export function createHistory(): HistoryState {
  return {
    present: initialState(),
    past: [],
    future: [],
    revision: 0,
    clock: 0,
    savedRevision: 0,
    sessionId: crypto.randomUUID(),
    name: '未命名工程',
  };
}
const snapshot = (s: HistoryState): Snapshot => ({
  project: s.present.project,
  slideId: s.present.slideId,
  selectedSlideIds: s.present.selectedSlideIds,
  selection: s.present.selection,
  revision: s.revision,
});
const changed = (s: HistoryState) =>
  !!s.transaction && s.transaction.before.revision !== s.revision;
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined),
    other = Object.keys(right).filter((key) => right[key] !== undefined);
  return (
    keys.length === other.length &&
    keys.every((key) => Object.hasOwn(right, key) && sameData(left[key], right[key]))
  );
}
export const isDirty = (s: HistoryState) => s.revision !== s.savedRevision;
export const canUndo = (s: HistoryState) => s.past.length > 0 || changed(s);
export const canRedo = (s: HistoryState) => s.future.length > 0 && !changed(s);
function restore(s: HistoryState, item: Snapshot): HistoryState {
  const slide =
    item.project.slides.find((slide) => slide.id === item.slideId) ?? item.project.slides[0];
  return {
    ...s,
    revision: item.revision,
    present: {
      ...s.present,
      project: item.project,
      slideId: slide.id,
      selectedSlideIds: item.selectedSlideIds,
      selection: item.selection.filter((id) => slide.elements.some((e) => e.id === id)),
      editingId: undefined,
    },
    transaction: undefined,
  };
}
function commit(s: HistoryState): HistoryState {
  if (!s.transaction) return s;
  if (changed(s) && sameData(s.present.project, s.transaction.before.project))
    return {
      ...s,
      revision: s.transaction.before.revision,
      present: { ...s.present, project: s.transaction.before.project },
      transaction: undefined,
    };
  return changed(s)
    ? {
        ...s,
        past: [...s.past, s.transaction.before].slice(-HISTORY_LIMIT),
        future: [],
        transaction: undefined,
      }
    : { ...s, transaction: undefined };
}
export function historyReducer(s: HistoryState, action: Action): HistoryState {
  if (action.type === 'ai.commit') {
    if (action.sessionId !== s.sessionId || action.expectedRevision !== s.revision) return s;
    const ready = commit(s),
      clock = ready.clock + 1;
    return {
      ...ready,
      present: {
        ...ready.present,
        project: action.project,
        selectedSlideIds: undefined,
        slideId: action.project.slides.some((p) => p.id === ready.present.slideId)
          ? ready.present.slideId
          : action.project.slides[0].id,
        selection: ready.present.selection.filter((id) =>
          action.project.slides
            .find((slide) => slide.id === ready.present.slideId)
            ?.elements.some((e) => e.id === id),
        ),
        editingId: undefined,
      },
      past: [...ready.past, snapshot(ready)].slice(-HISTORY_LIMIT),
      future: [],
      clock,
      revision: clock,
    };
  }
  if (action.type === 'document.load') {
    const loaded = migrateHostProject(action.project);
    const fresh = createHistory();
    return {
      ...fresh,
      name: action.name,
      revision: action.imported ? 1 : 0,
      clock: action.imported ? 1 : 0,
      documentId: action.documentId,
      present: {
        ...fresh.present,
        project: loaded,
        slideId: loaded.slides[0].id,
        clipboard: s.present.clipboard,
        clipboardSlide: s.present.clipboardSlide,
      },
    };
  }
  if (action.type === 'document.saved')
    return action.sessionId === s.sessionId
      ? { ...s, savedRevision: action.revision, documentId: action.documentId, name: action.name }
      : s;
  if (action.type === 'project.new') {
    const fresh = createHistory();
    return {
      ...fresh,
      present: {
        ...fresh.present,
        clipboard: s.present.clipboard,
        clipboardSlide: s.present.clipboardSlide,
      },
    };
  }
  if (action.type === 'history.begin') {
    if (s.transaction?.key === action.key) return s;
    const ready = commit(s);
    return { ...ready, transaction: { key: action.key, before: snapshot(ready) } };
  }
  if (action.type === 'history.commit') return commit(s);
  if (action.type === 'history.cancel') return s.transaction ? restore(s, s.transaction.before) : s;
  if (action.type === 'history.undo') {
    const ready = commit(s),
      item = ready.past.at(-1);
    if (!item) return ready;
    return restore(
      {
        ...ready,
        past: ready.past.slice(0, -1),
        future: [snapshot(ready), ...ready.future].slice(0, HISTORY_LIMIT),
      },
      item,
    );
  }
  if (action.type === 'history.redo') {
    const ready = commit(s),
      item = ready.future[0];
    if (!item) return ready;
    return restore(
      {
        ...ready,
        past: [...ready.past, snapshot(ready)].slice(-HISTORY_LIMIT),
        future: ready.future.slice(1),
      },
      item,
    );
  }
  if (action.type === 'editing.start')
    s = historyReducer(s, { type: 'history.begin', key: `text:${action.id}` });
  else if (action.type === 'editing.finish' && (!action.id || action.id === s.present.editingId))
    s = commit(s);
  else if (s.present.editingId && !['elements.patch', 'text.range'].includes(action.type))
    s = commit(s);
  const present = editorReducer(s.present, action);
  if (present.project === s.present.project) return { ...s, present };
  const clock = s.clock + 1;
  return {
    ...s,
    present,
    clock,
    revision: clock,
    past: s.transaction ? s.past : [...s.past, snapshot(s)].slice(-HISTORY_LIMIT),
    future: s.transaction ? s.future : [],
  };
}
