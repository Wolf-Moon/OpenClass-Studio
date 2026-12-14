import * as T from 'three';

export const pose = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
export function track(path, name) {
  return {
    path,
    name,
    rest: pose(),
    open: pose(),
    pivot: [0, 0, 0],
    seconds: 1,
    delay: 0,
    opacity: 1,
    opened: false,
    motion: 'none',
    period: 12,
    radius: [1, 1],
    center: [0, 0, 0],
    axis: 'y',
    facing: 'fixed',
    reverse: false,
    keys: [],
    controls: {},
  };
}
const axes = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) };
const radians = T.MathUtils.degToRad;
const clamp = T.MathUtils.clamp;
function quaternion(angles) {
  return new T.Quaternion().setFromEuler(new T.Euler(...angles.map(radians), 'XYZ'));
}
function vector(values) {
  return new T.Vector3().fromArray(values);
}
function interpolate(first, last, amount) {
  return {
    position: vector(first.position).lerp(vector(last.position), amount),
    rotation: quaternion(first.rotation).slerp(quaternion(last.rotation), amount),
    scale: vector(first.scale).lerp(vector(last.scale), amount),
  };
}
function orbitVector(x, z, axis) {
  if (axis === 'x') return new T.Vector3(0, x, z);
  if (axis === 'z') return new T.Vector3(x, z, 0);
  return new T.Vector3(x, 0, z);
}
// All tracks evaluate from the assembled pose, including when scrubbing backwards.
export function evaluateTrack(t, elapsed, opening, tilt = 0) {
  const result = interpolate(t.rest, t.open, opening);
  const sign = t.reverse ? -1 : 1;
  const phase = (elapsed / Math.max(0.01, t.period)) * sign;
  const angle = phase * Math.PI * 2;
  const axis = axes[t.axis] || axes.y;
  if (t.motion === 'spin')
    result.rotation.multiply(new T.Quaternion().setFromAxisAngle(axis, angle));
  if (t.motion === 'orbit') {
    const [a, b] = t.radius;
    const offset = orbitVector(a * Math.cos(angle), b * Math.sin(angle), t.axis);
    result.position.add(vector(t.center)).add(offset);
    if (t.facing !== 'fixed') {
      const direction =
        t.facing === 'center'
          ? offset.negate()
          : orbitVector(-a * Math.sin(angle), b * Math.cos(angle), t.axis).multiplyScalar(sign);
      if (direction.lengthSq())
        result.rotation.premultiply(
          new T.Quaternion().setFromUnitVectors(axes.z, direction.normalize()),
        );
    }
  }
  if (t.motion === 'keys' && t.keys.length) {
    const keys = t.keys;
    const time = clamp(elapsed, 0, keys[keys.length - 1].time);
    const index = keys.findIndex((k) => k.time >= time);
    const next = keys[index],
      prev = keys[Math.max(0, index - 1)];
    const step = interpolate(
      prev,
      next,
      next.time === prev.time ? 0 : (time - prev.time) / (next.time - prev.time),
    );
    result.position.add(step.position);
    result.rotation.multiply(step.rotation);
    result.scale.multiply(step.scale);
  }
  if (tilt) result.rotation.multiply(new T.Quaternion().setFromAxisAngle(axes.z, radians(tilt)));
  return result;
}

// Position and pivot use the part's native parent coordinates. The pivot itself stays fixed while turning.
export function applyTrack(node, base, value, pivot) {
  const arm = vector(pivot).multiply(base.scale);
  const after = arm.clone().multiply(value.scale).applyQuaternion(value.rotation);
  node.position.copy(base.pos).add(value.position).add(arm.sub(after).applyQuaternion(base.rot));
  node.quaternion.copy(base.rot).multiply(value.rotation);
  node.scale.copy(base.scale).multiply(value.scale);
}
export function newSceneSettings() {
  return {
    tracks: [],
    parents: {},
    length: 12,
    loop: true,
    autoplay: false,
    showTime: false,
    lights: {
      ambient: 2.1,
      sky: '#f4fcff',
      sun: 2.8,
      sunColor: '#fff2da',
      direction: [4, 7, 5],
      point: 0,
      pointColor: '#ffffff',
      pointPos: [1, 1, 1],
      anchor: '',
    },
  };
}
