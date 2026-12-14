import { useEffect, useRef, useState, useMemo } from 'react';
import { exportHTML } from './exporter';
import { previousVisibleSlide } from './morph';
import type { AnimationConfig } from './animationCore';
import type { Project } from './model';
type Controller = {
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
  stop: () => void;
  duration: () => number;
  position: () => number;
  page: (id: string) => void;
  transitionTo: (id: string) => void;
};
export function AnimationPreview({
  project,
  slideId,
  animation,
  transition = false,
  seekTime,
}: {
  project: Project;
  slideId: string;
  animation?: AnimationConfig;
  transition?: boolean;
  seekTime?: number;
}) {
  const iframe = useRef<HTMLIFrameElement>(null),
    [time, setTime] = useState(0),
    [duration, setDuration] = useState(1),
    [error, setError] = useState('');
  const sourceId = transition && project.slides.find(s => s.id === slideId)?.transition?.type === 'morph'
    ? previousVisibleSlide(project, slideId)?.id : undefined;
  const html = useMemo(() => {
    try {
      const p = structuredClone(project);
      const target = p.slides.find((s) => s.id === slideId)!;
      target.hidden = false;
      if (transition && !sourceId)
        p.slides.unshift({
          id: 'animation-transition-source',
          name: '切换预览起点',
          background: '#dce8ff',
          elements: [],
        });
      if (animation)
        for (const e of target.elements) {
          e.reveal = undefined;
          e.textInteractions = undefined;
          e.clickBehavior = undefined;
          e.animations =
            e.id === animation.targetId ? [{ ...animation, trigger: 'click', delay: 0 }] : [];
        }
      return exportHTML(p);
    } catch (e) {
      return '';
    }
  }, [project, slideId, animation, transition, sourceId]);
  const controller = () =>
    (iframe.current?.contentWindow as unknown as { openclassPlayback?: Controller })
      ?.openclassPlayback;
  useEffect(() => {
    if (seekTime !== undefined) controller()?.seek(seekTime);
  }, [seekTime, html]);
  useEffect(() => {
    const timer = setInterval(() => {
      const c = controller();
      if (c) {
        setTime(c.position());
        setDuration(c.duration() || 1);
      }
    }, 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <section className="animation-preview">
      <iframe
        ref={iframe}
        title="动画预览"
        srcDoc={html}
        onLoad={() => {
          setTime(0);
          setError(html ? '' : '无法预览，请检查工程');
          if (transition) {
            controller()?.page(sourceId ?? 'animation-transition-source');
            controller()?.transitionTo(slideId);
          } else {
            controller()?.page(slideId);
            if (seekTime !== undefined) controller()?.seek(seekTime);
          }
        }}
      />
      <div>
        {sourceId && <button onClick={() => {
          controller()?.page(sourceId);
          controller()?.transitionTo(slideId);
        }}>重播切换</button>}
        <button onClick={() => controller()?.play()}>播放动画</button>
        <button onClick={() => controller()?.pause()}>暂停动画</button>
        <button
          onClick={() => {
            controller()?.stop();
            setTime(0);
          }}
        >
          停止动画
        </button>
        <label>
          预览时间
          <input
            aria-label="预览时间"
            type="range"
            min={0}
            max={duration}
            step={1}
            value={time}
            onChange={(e) => {
              controller()?.seek(Number(e.target.value));
              setTime(Number(e.target.value));
            }}
          />
        </label>
        <output>
          {(time / 1000).toFixed(2)} / {(duration / 1000).toFixed(2)} 秒
        </output>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
