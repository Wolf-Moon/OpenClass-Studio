import { useEffect, useRef, useState } from 'react';
export function PlaybackPreview({ html, onClose }: { html: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<HTMLIFrameElement>(null);
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
    const changed = () => {
      const active = document.fullscreenElement === player.current;
      setFullscreen(active);
      player.current?.contentWindow?.postMessage({channel:'openclass-playback-fullscreen',active}, '*');
    };
    const message = (event: MessageEvent) => {
      if(event.source === player.current?.contentWindow && event.data?.channel === 'openclass-playback-fullscreen-exit' && document.fullscreenElement === player.current)
        void document.exitFullscreen();
    };
    document.addEventListener('fullscreenchange', changed);
    window.addEventListener('message', message);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      window.removeEventListener('message', message);
    };
  }, []);
  const close = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      className={'playback-preview' + (maximized ? ' playback-maximized' : '')}
      aria-label="放映预览"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return; e.preventDefault(); void close(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="preview-heading">
        <strong>课件放映</strong>
        <div>
          <button onClick={() => setMaximized(!maximized)}>{maximized ? '还原窗口' : '最大化'}</button>
          <button onClick={async () => {
            try { if (document.fullscreenElement) await document.exitFullscreen(); else await player.current?.requestFullscreen(); }
            catch (e) { setError(String(e)); }
          }}>{fullscreen ? '退出全屏' : '全屏放映'}</button>
          <button autoFocus onClick={() => void close()}>返回编辑</button>
        </div>
      </div>
      {error && <span role="alert">{error}</span>}
      <iframe ref={player} title="课件放映" allow="fullscreen" allowFullScreen sandbox="allow-scripts allow-popups allow-forms" srcDoc={html} />
    </dialog>
  );
}
