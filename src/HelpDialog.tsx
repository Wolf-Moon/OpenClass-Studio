import { useEffect, useRef } from 'react';

export function HelpDialog({ kind, onClose }: { kind: 'teacher' | 'agent'; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const teacher = kind === 'teacher';
  const title = teacher ? '教师操作手册' : 'AI 使用文档';
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    if (!teacher) return;
    const close = (event: MessageEvent) => {
      if (event.source === dialog.querySelector('iframe')?.contentWindow &&
          event.data === 'openclass:close-teacher-help') dialog.close();
    };
    window.addEventListener('message', close);
    return () => window.removeEventListener('message', close);
  }, [teacher]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      style={{ width: 'min(1240px,94vw)', height: '92vh', padding: 12, maxWidth: '94vw' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <strong>OpenClass Studio · {title}</strong>
        <button onClick={onClose}>{teacher ? '关闭手册' : '关闭文档'}</button>
      </div>
      <iframe
        title={teacher ? '教师手册内容' : 'AI 文档内容'}
        src={teacher ? './teacher-help/index.html' : './ai-help/index.html'}
        // Only the bundled manual needs file-origin access to its local PNGs in Electron.
        sandbox={teacher
          ? location.protocol === 'file:' ? 'allow-scripts allow-same-origin' : 'allow-scripts'
          : 'allow-same-origin'}
        style={{ width: '100%', height: 'calc(100% - 50px)', border: 0, background: '#fff' }}
      />
    </dialog>
  );
}
