import { useLayoutEffect, useRef } from 'react';

interface Props {
  text: string;
  editing: boolean;
  onChange: (text: string) => void;
  onFinish: () => void;
}

export function TextElement({ text, editing, onChange, onFinish }: Props) {
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!editing && node.current) node.current.textContent = text;
  }, [text, editing]);
  useLayoutEffect(() => {
    if (!editing || !node.current) return;
    node.current.focus();
    const range = document.createRange();
    range.selectNodeContents(node.current);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editing]);
  return (
    <div
      ref={node}
      style={{ outline: 'none', minHeight: '100%' }}
      contentEditable={editing}
      suppressContentEditableWarning
      onInput={(event) => onChange(event.currentTarget.innerText)}
      onBlur={onFinish}
      onPaste={(event) => {
        if (!editing) return;
        event.preventDefault();
        document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
      }}
    />
  );
}
