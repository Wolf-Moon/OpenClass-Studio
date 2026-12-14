import { useEffect, useRef, type Dispatch } from 'react';
import type { Action, EditorState } from '../store';
import { ComponentPanel } from './ComponentPanel';
export function ComponentLibraryDialog({
  state,
  dispatch,
  onClose,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.getElementById('component-library-opener') as HTMLElement;
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="component-library-dialog"
      aria-label="组件库"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <h2>组件库</h2>
        <button onClick={onClose} aria-label="关闭组件库" title="关闭">
          ×
        </button>
      </header>
      <div className="panel-scroll-body">
        <ComponentPanel state={state} dispatch={dispatch} onInserted={onClose} />
      </div>
    </dialog>
  );
}
