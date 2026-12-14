import {applyMediaVolume} from './mediaVolume';
import { outlineStyle } from './outline';
import { mountMediaSegment } from './mediaSegment';
import { useState, useEffect, useRef } from 'react';
import type { CanvasElement } from './model';
export function MediaView({
  element: e,
  thumbnail = false,
}: {
  element: CanvasElement;
  thumbnail?: boolean;
}) {
  const [error, setError] = useState(false),
    [playing, setPlaying] = useState(false);
  const media = useRef<HTMLMediaElement | null>(null);
  useEffect(() => {
    setError(false);
    setPlaying(false);
    const current = media.current;
    return () => current?.pause();
  }, [e.props.src]);
  useEffect(()=>media.current?mountMediaSegment(media.current,e.props.mediaSegment):undefined,[e.props.src,e.props.mediaSegment]);
  useEffect(()=>{
    const current=media.current;if(!current)return;
    applyMediaVolume(current,e.props.mediaVolume??1);
    current.defaultPlaybackRate=e.props.mediaPlaybackRate??1;
    current.playbackRate=e.props.mediaPlaybackRate??1;
  },[e.props.src,e.props.mediaVolume,e.props.mediaPlaybackRate]);
  useEffect(()=>{const m=media.current;return ()=>{if(m)applyMediaVolume(m,0,true);};},[]);
  const props = {
    ref: (n: HTMLMediaElement | null) => {
      media.current = n;
    },
    controls: false,
    src: e.props.src,
    preload: 'metadata',
    style: { pointerEvents: 'none' as const },
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onError: () => setError(true),
  };
  const buttonSize = Math.max(1, Math.min(40, e.width * 0.32, e.height * 0.32));
  return (
    <div style={{position:'relative',height:'100%'}}>
      <div className="media-content" style={outlineStyle(e)}>
      {(error || e.type === 'audio' || e.props.showVideoCaption !== false) && <div className="media-caption">
        {error ? '当前浏览器无法播放此媒体' : (e.name ?? (e.type === 'audio' ? '音频' : '视频'))}
      </div>}
      {e.type === 'audio' ? <audio {...props} /> : <video {...props} style={{...props.style,objectFit:e.props.fit==='stretch'?'fill':e.props.fit==='cover'?'cover':'contain'}} />}
      </div>
      {!thumbnail && (
        <button
          aria-label={playing ? '暂停媒体预览' : '播放媒体预览'}
          title={playing ? '暂停媒体预览' : '播放媒体预览'}
          className="media-preview-toggle"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%,-50%)',
            zIndex: 1,
            width: buttonSize, height: buttonSize, minWidth: 0, minHeight: 0,
            padding: buttonSize * 0.2, boxSizing: 'border-box',
            fontSize: 12, lineHeight: 1, border: '1px solid #94a3b8',
            borderRadius: '50%', background: '#ffffffdd', color: '#17233d',
            display: 'grid', placeItems: 'center', overflow: 'hidden',

          }}
          onPointerDown={(ev) => ev.stopPropagation()}
          onClick={(ev) => {
            ev.stopPropagation();
            if (playing) media.current?.pause();
            else void media.current?.play().catch(() => setError(true));
          }}
        >
          <svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" style={{display:'block',pointerEvents:'none'}}>
            <path fill="currentColor" d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3v18l16-9z'}/>
          </svg>
        </button>
      )}
    </div>
  );
}
