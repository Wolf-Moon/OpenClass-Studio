export interface MediaSegment {
  start: number;
  end?: number;
  loop?: boolean;
}
/** Segment boundaries behave like a natural media ending; pause/stop do not fire ended. */
export function mountMediaSegment(media: HTMLMediaElement, segment?: MediaSegment) {
  if (!segment) return () => {};
  const abort = new AbortController();
  const previousLoop = media.loop;
  let frame = 0;
  let ended = false;
  const nativeLoop = () => !!segment.loop && segment.start === 0 &&
    (segment.end === undefined || (Number.isFinite(media.duration) && segment.end >= media.duration));
  const syncLoop = () => { media.loop = nativeLoop(); };
  const loopBoundary = () => {
    if (!segment.loop || media.loop || media.paused || media.seeking) return;
    const margin = Math.min(0.03 * Math.max(1,media.playbackRate), (end()-start())/4);
    if (media.currentTime >= end()-margin) media.currentTime = start();
  };
  const tick = () => {
    loopBoundary();
    if (!media.paused && !abort.signal.aborted && segment.loop && !media.loop)
      frame = requestAnimationFrame(tick);
  };
  const schedule = () => { cancelAnimationFrame(frame); if(segment.loop && !media.loop && !media.paused) frame=requestAnimationFrame(tick); };
  media.addEventListener('loadedmetadata', syncLoop, {signal:abort.signal});
  media.addEventListener('durationchange', syncLoop, {signal:abort.signal});
  media.addEventListener('playing', schedule, {signal:abort.signal});
  media.addEventListener('pause', () => cancelAnimationFrame(frame), {signal:abort.signal});
  let synthetic: Event | undefined;
  const start = () =>
    Math.min(
      segment.start,
      Number.isFinite(media.duration) ? Math.max(0, media.duration - 0.01) : segment.start,
    );
  const end = () =>
    Math.min(segment.end ?? Infinity, Number.isFinite(media.duration) ? media.duration : Infinity);
  const seek = () => {
    if (media.currentTime < start() || media.currentTime >= end() - 0.01)
      media.currentTime = start();
  };
  media.addEventListener('loadedmetadata', seek, { signal: abort.signal });
  media.addEventListener(
    'play',
    () => {
      ended = false;
      syncLoop();
      seek();
      schedule();
    },
    { signal: abort.signal },
  );
  media.addEventListener(
    'timeupdate',
    () => {
      if(segment.loop){loopBoundary();return;}
      if (media.paused || ended || media.currentTime < end() - 0.02) return;
      ended = true;
      media.pause();
      media.currentTime = end();
      synthetic = new Event('ended');
      media.dispatchEvent(synthetic);
      synthetic = undefined;
    },
    { signal: abort.signal },
  );
  media.addEventListener(
    'ended',
    (e) => {
      if (segment.loop) {
        e.stopImmediatePropagation();
        media.currentTime = start();
        void media.play().catch(() => {});
      } else if (ended && e !== synthetic) e.stopImmediatePropagation();
      else ended = true;
    },
    { capture: true, signal: abort.signal },
  );
  syncLoop();
  if (media.readyState >= 1) seek();
  schedule();
  return () => { abort.abort();cancelAnimationFrame(frame);media.loop=previousLoop; };
}
