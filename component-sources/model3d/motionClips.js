import * as T from 'three';
import { evaluateTrack, pose } from './sceneMotion.js';

const identity = pose();
export const clipsOf = (t) => [t, ...(t.clips || [])];
export const clipId = (part, clip) => clip.clipId || part.key || part.path;
export const clipName = (part, clip) => clip.clipName || (clip === part ? '运动 1' : '新运动');
export const followsScene = (part, clip) => clip.withScene ?? clip === part;
export const clipLength = (scene, clip) => clip.clipDuration ?? scene.length;

export class ClipPlayback {
  overrides = new Map();
  sample(scene, part, clip, sceneTime) {
    const clock = this.overrides.get(clip);
    if (clock) return clock.enabled ? clock.time : null;
    if (!followsScene(part, clip)) return null;
    const length = clipLength(scene, clip);
    return sceneTime <= length
      ? sceneTime
      : (clip.clipLoop ?? scene.loop)
        ? sceneTime % length
        : length;
  }
  seek(clip, time) {
    this.overrides.set(clip, { time, running: false, enabled: true });
  }
  control(action, scene, part, clip, time) {
    const position = this.sample(scene, part, clip, time);
    if (action === 'play' && clip.exclusive) {
      for (const sibling of clipsOf(part))
        if (sibling !== clip) this.overrides.set(sibling, { enabled: false });
    }
    if (action === 'stop') {
      this.overrides.set(clip, { enabled: false });
      return;
    }
    if (action === 'pause' && position === null) return;
    this.overrides.set(clip, {
      enabled: true,
      time: action === 'play' && position >= clipLength(scene, clip) ? 0 : (position ?? 0),
      running: action === 'play',
    });
  }
  scenePlaying(playing) {
    for (const clock of this.overrides.values()) {
      if (!playing && clock.running) {
        clock.running = false;
        clock.resume = true;
      } else if (playing && clock.resume) {
        clock.running = true;
        clock.resume = false;
      }
    }
  }
  tick(scene, dt) {
    let changed = false;
    for (const [clip, clock] of this.overrides)
      if (clock.running) {
        const length = clipLength(scene, clip);
        clock.time += dt;
        if (clock.time >= length) {
          if (clip.clipLoop ?? scene.loop) clock.time %= length;
          else {
            clock.time = length;
            clock.running = false;
          }
        }
        changed = true;
      }
    return changed;
  }
}

// Position offsets add in parent space; rotations multiply in list order, scales multiply per axis.
// Omit one layer when solving a dragged key so all the other layers remain intact.
export function layeredPose(part, effective, state, sample, omit) {
  const primaryTime = sample(part);
  const base = primaryTime === null || omit === part ? { ...effective, motion: 'none' } : effective;
  const result = evaluateTrack(base, primaryTime ?? 0, state.amount);
  let prefix = omit === part ? result.rotation.clone() : null;
  for (const clip of part.clips || []) {
    if (clip === omit) {
      prefix = result.rotation.clone();
      continue;
    }
    const time = sample(clip);
    if (time === null) continue;
    const next = evaluateTrack({ ...clip, rest: identity, open: identity }, time, 0);
    result.position.add(next.position);
    result.rotation.multiply(next.rotation);
    result.scale.multiply(next.scale);
  }
  if (state.tilt)
    result.rotation.multiply(
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), T.MathUtils.degToRad(state.tilt)),
    );
  return { ...result, prefix };
}
