import * as T from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { applyTrack, evaluateTrack, newSceneSettings, pose, track } from './sceneMotion.js';

import {
  ClipPlayback,
  clipsOf,
  clipId,
  clipName,
  clipLength,
  followsScene,
  layeredPose,
} from './motionClips.js';
function make(tag, parent, text) {
  const node = document.createElement(tag);
  if (parent) parent.append(node);
  if (text !== undefined) node.textContent = text;
  return node;
}
function section(parent, title) {
  const d = make('details', parent);
  make('summary', d, title);
  return d;
}
function field(parent, title) {
  return make('label', parent, title);
}
function button(parent, title, action) {
  const b = make('button', parent, title);
  b.type = 'button';
  b.onclick = action;
  return b;
}
function number(parent, title, value, onChange, min, max, step = 'any') {
  const n = make('input', field(parent, title));
  n.type = 'number';
  n.step = step;
  n.value = String(value);
  if (min !== undefined) n.min = min;
  if (max !== undefined) n.max = max;
  n.onchange = () => {
    if (n.value !== '' && n.validity.valid) onChange(Number(n.value));
  };
  return n;
}
function triple(parent, title, values, changed, min) {
  const box = make('fieldset', parent);
  make('legend', box, title);
  return values.map((v, i) =>
    number(
      box,
      'XYZ'[i],
      v,
      (x) => {
        values[i] = x;
        changed();
      },
      min,
    ),
  );
}
function choose(parent, title, choices, value, change) {
  const n = make('select', field(parent, title));
  for (const [v, label] of choices) n.add(new Option(label, v));
  n.value = value;
  n.onchange = () => change(n.value);
  return n;
}
function check(parent, title, value, change) {
  const l = field(parent, '');
  const n = make('input', l);
  n.type = 'checkbox';
  n.checked = !!value;
  l.append(' ' + title);
  n.onchange = () => change(n.checked);
}
function color(parent, title, value, change) {
  const n = make('input', field(parent, title));
  n.type = 'color';
  n.value = value;
  n.oninput = () => change(n.value);
}
function nameField(parent, title, value, change) {
  const n = make('input', field(parent, title));
  n.type = 'text';
  n.value = value;
  n.maxLength = 50;
  n.onchange = () => change(n.value.trim());
}
function slider(parent, label, min, max, step, value, change) {
  const row = field(parent, label + ' '),
    out = make('output', row);
  const n = make('input', row);
  n.type = 'range';
  n.setAttribute('aria-label', label);
  n.min = min;
  n.max = max;
  n.step = step;
  const sync = (x) => {
    n.value = x;
    out.value = String(Number(n.value));
  };
  sync(value);
  n.oninput = () => {
    sync(+n.value);
    change(+n.value);
  };
  return sync;
}
export function advancedEditor({
  config,
  author,
  world,
  camera,
  canvas,
  orbit,
  sun,
  ambient,
  parts,
  dirty,
  notice,
  reparent,
  addGroup,
  trackSkins,
}) {
  let data = config.advanced || newSceneSettings(),
    entries = new Map(),
    base = new Map(),
    states = new Map();
  let time = 0,
    playing = false,
    last,
    timeUI = [],
    pickEnabled = false,
    editPose = 'rest',
    gizmoMode = '',
    dragging = false;
  let editorClock, keyClock, pendingKey, selectedClipId;
  const clipPlayback = new ClipPlayback();
  const point = new T.PointLight(0xffffff, 0);
  world.add(point);
  const student = make('section', document.getElementById('sidebar'));
  const localControls = make('nav');
  localControls.setAttribute('aria-label', '放映按钮');
  document.getElementById('tools').before(localControls);
  const panel = section(document.getElementById('tools'), '高级场景编辑');
  const stage = document.createElement('div');
  panel.append(stage);
  const style = make('style', document.head);
  style.textContent =
    '.scene-edit fieldset{display:flex;gap:3px;min-width:0;padding:4px;border:1px solid #cadbd9}.scene-edit fieldset label{min-width:0;flex:1}.scene-edit input[type=number],.scene-edit select{width:100%;min-width:0}.scene-edit label,#sidebar section label{display:block;margin:4px 0}.scene-edit button,#sidebar section button{margin:2px}#sidebar:has(.scene-edit[open]){width:clamp(210px,32%,360px)}';
  style.textContent += '.scene-edit fieldset.local-button-editor{display:block;margin:.5em 0}nav[aria-label="放映按钮"]{margin:12px 0}nav[aria-label="放映按钮"] button{margin:0 3px 3px 0;overflow-wrap:anywhere}';
  panel.classList.add('scene-edit');
  const part = document.getElementById('part');
  const gizmo = author ? new TransformControls(camera, canvas) : null;
  let lightInputs = [];
  const lightLabel = author ? make('span', canvas.parentElement, '点光源') : null;
  if (lightLabel) {
    lightLabel.hidden = true;
    lightLabel.style.cssText =
      'position:absolute;transform:translate(-50%,-50%);touch-action:none;user-select:none;cursor:grab;padding:3px 6px;background:#563d0d;color:white;border:1px solid #ffda78;border-radius:12px;font-size:12px';
    lightLabel.title = '拖动点光源';
    const ray = new T.Raycaster(),
      plane = new T.Plane(),
      offset = new T.Vector3();
    let pointer = null;
    function onPlane(event) {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((event.clientX - r.left) * 2) / r.width - 1,
          1 - ((event.clientY - r.top) * 2) / r.height,
        ),
        camera,
      );
      return ray.ray.intersectPlane(plane, new T.Vector3());
    }
    lightLabel.onpointerdown = (event) => {
      if (event.button !== 0 || pointer !== null) return;
      plane.setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(new T.Vector3()),
        point.position,
      );
      const hit = onPlane(event);
      if (!hit) return;
      offset.copy(point.position).sub(hit);
      pointer = event.pointerId;
      lightLabel.setPointerCapture(pointer);
      dragging = true;
      orbit.enabled = false;
      event.preventDefault();
    };
    lightLabel.onpointermove = (event) => {
      if (event.pointerId !== pointer) return;
      const hit = onPlane(event);
      if (hit) {
        point.position.copy(hit).add(offset);
        saveLightPosition();
      }
    };
    function finish(event) {
      if (event.pointerId !== pointer) return;
      pointer = null;
      dragging = false;
      orbit.enabled = true;
      apply();
    }
    lightLabel.onpointerup = finish;
    lightLabel.onpointercancel = finish;
    lightLabel.onlostpointercapture = finish;
  }
  function saveLightPosition() {
    const anchor = entries.get(data.lights.anchor);
    const position = point.position.clone();
    if (anchor) anchor.worldToLocal(position);
    position.toArray(data.lights.pointPos);
    lightInputs.forEach((input, i) => {
      input.value = String(Number(position.getComponent(i).toPrecision(8)));
    });
    labelLight();
    save();
    dirty();
  }
  function endLightEdit() {
    if (gizmo?.object !== point) return;
    gizmo.detach();
    lightLabel.hidden = true;
    dirty();
  }
  function labelLight() {
    if (!lightLabel) return;
    if (gizmo.object !== point) {
      lightLabel.hidden = true;
      return;
    }
    const screen = point.position.clone().project(camera);
    lightLabel.hidden = Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1 || Math.abs(screen.z) > 1;
    if (!lightLabel.hidden) {
      lightLabel.style.left = (screen.x + 1) * 50 + '%';
      lightLabel.style.top = (1 - screen.y) * 50 + '%';
    }
  }
  if (gizmo) {
    world.add(gizmo.getHelper());
    gizmo.addEventListener('change', dirty);
    gizmo.addEventListener('dragging-changed', (e) => {
      dragging = e.value;
      orbit.enabled = !dragging;
      if (dragging) {
        playing = false;
        clipPlayback.scenePlaying(false);
      }
      if (!dragging) {
        if (pendingKey) {
          storeKey(pendingKey.track, pendingKey.pose);
          pendingKey = null;
        }
        apply();
        renderEditor();
      }
    });
    gizmo.addEventListener('objectChange', () => {
      if (gizmo.object === point) {
        if (dragging) saveLightPosition();
        return;
      }
      const t = active(),
        node = gizmo.object,
        b = base.get(t?.path);
      if (!dragging || !b || !node) return;
      const clip = editingClip(t);
      const editingKey = clip.motion === 'keys';
      const p = editingKey ? pose() : t[editPose];
      const relative = b.rot.clone().invert().multiply(node.quaternion);
      p.rotation = new T.Euler()
        .setFromQuaternion(relative)
        .toArray()
        .slice(0, 3)
        .map(T.MathUtils.radToDeg);
      p.scale = node.scale.clone().divide(b.scale).toArray();
      const arm = new T.Vector3(...t.pivot).multiply(b.scale);
      const shift = arm
        .clone()
        .sub(
          arm
            .clone()
            .multiply(new T.Vector3(...p.scale))
            .applyQuaternion(relative),
        )
        .applyQuaternion(b.rot);
      p.position = node.position.clone().sub(b.pos).sub(shift).toArray();
      if (editingKey) {
        const s = states.get(t.path);
        const neutral = layeredPose(t, values(t), s, (c) => sampleClip(t, c), clip);
        const inversePrefix = neutral.prefix.clone().invert();
        const suffix = inversePrefix.clone().multiply(neutral.rotation);
        const keyRotation = inversePrefix.multiply(relative).multiply(suffix.invert());
        p.rotation = new T.Euler()
          .setFromQuaternion(keyRotation)
          .toArray()
          .slice(0, 3)
          .map(T.MathUtils.radToDeg);
        p.scale = new T.Vector3(...p.scale).divide(neutral.scale).toArray();
        p.position = new T.Vector3(...p.position).sub(neutral.position).toArray();
        pendingKey = { track: clip, pose: p };
      } else save();
    });
  }
  function storeKey(t, p) {
    const stamp = +(sampleClip(active(), t) ?? 0).toFixed(3);
    if (!t.keys.length && stamp > 0) t.keys.push({ ...pose(), time: 0 });
    const existing = t.keys.find((k) => Math.abs(k.time - stamp) < 0.0005);
    if (existing) Object.assign(existing, p);
    else {
      t.keys.push({ ...p, time: stamp });
      t.keys.sort((a, b) => a.time - b.time);
    }
    save();
  }
  function sampleClip(t, c) {
    return clipPlayback.sample(data, t, c, time);
  }
  function editingClip(t) {
    return (t.clips || []).find((c) => c.clipId === selectedClipId) || t;
  }
  function seekClip(t, c, value) {
    playing = false;
    clipPlayback.scenePlaying(false);
    if (followsScene(t, c) && !clipPlayback.overrides.has(c) && value <= data.length) seek(value);
    else {
      clipPlayback.seek(c, value);
      apply();
    }
  }
  function keyHandle(t, mode) {
    const c = editingClip(t);
    if (mode && sampleClip(t, c) === null) clipPlayback.seek(c, 0);
    clipPlayback.scenePlaying(false);
    apply();
    playing = false;
    pendingKey = null;
    gizmoMode = mode;
    if (mode) {
      gizmo.setMode(mode);
      gizmo.attach(entries.get(t.path));
    } else gizmo.detach();
    dirty();
  }
  function save() {
    config.advanced = data;
  }
  function active() {
    return data.tracks.find((t) => t.path === part.value);
  }
  function updateLights() {
    const l = data.lights;
    ambient.color.set(l.sky);
    ambient.intensity = l.ambient;
    sun.color.set(l.sunColor);
    sun.intensity = l.sun;
    sun.position.fromArray(l.direction);
    point.color.set(l.pointColor);
    point.intensity = l.point;
    point.position.fromArray(l.pointPos);
    const anchor = entries.get(l.anchor);
    if (anchor) anchor.localToWorld(point.position);
    dirty();
  }
  const materials = new Map();
  function resetMaterials() {
    for (const [mesh, m] of materials) {
      mesh.material = m.original;
      m.clones.forEach((x) => x.dispose());
    }
    materials.clear();
  }
  function opacity(mesh, alpha) {
    if (!mesh.material) return;
    let record = materials.get(mesh);
    if (!record && alpha >= 1) return;
    if (!record) {
      const original = mesh.material,
        list = [].concat(original);
      const clones = list.map((m) => m.clone());
      record = { original, list, clones };
      materials.set(mesh, record);
      mesh.material = Array.isArray(original) ? clones : clones[0];
    }
    record.clones.forEach((m, i) => {
      const source = record.list[i],
        transparent = source.transparent || alpha < 1;
      if (m.transparent !== transparent) {
        m.transparent = transparent;
        m.needsUpdate = true;
      }
      m.depthWrite = source.depthWrite && alpha >= 1;
      m.opacity = source.opacity * alpha;
    });
  }
  function values(t) {
    const params = t.parameters || [],
      s = states.get(t.path);
    if (!params.length) return t;
    const copy = {
      ...t,
      rest: {
        ...t.rest,
        position: [...t.rest.position],
        rotation: [...t.rest.rotation],
        scale: [...t.rest.scale],
      },
      radius: [...t.radius],
    };
    for (const p of params) {
      const x = s.values?.[p.id] ?? p.initial;
      if (p.property === 'period') copy.period = x;
      else if (p.property === 'radiusA') copy.radius[0] = x;
      else if (p.property === 'radiusB') copy.radius[1] = x;
      else if (p.property === 'opacity') copy.opacity = x;
      else {
        const [key, i] = p.property.split('.');
        if (['position', 'rotation', 'scale'].includes(key)) copy.rest[key][Number(i)] = x;
      }
    }
    return copy;
  }
  function apply() {
    if (dragging) return;
    const fades = new Map();
    for (const t of data.tracks) {
      const n = entries.get(t.path),
        b = base.get(t.path),
        s = states.get(t.path);
      if (!n || !b || !s) continue;
      const effective = values(t),
        v = layeredPose(t, effective, s, (c) => sampleClip(t, c));
      applyTrack(n, b, v, t.pivot);
      const alpha = 1 + (effective.opacity - 1) * s.amount;
      n.visible = b.visible && alpha > 0.0001;
      if (alpha < 1)
        n.traverse((m) => {
          if (m.material) fades.set(m, (fades.get(m) ?? 1) * alpha);
        });
    }
    for (const mesh of materials.keys()) if (!fades.has(mesh)) opacity(mesh, 1);
    for (const [mesh, alpha] of fades) opacity(mesh, alpha);
    updateLights();
  }
  function capture() {
    trackSkins(data.tracks.map((t) => t.path));
    base.clear();
    for (const [path, n] of entries)
      base.set(path, {
        pos: n.position.clone(),
        rot: n.quaternion.clone(),
        scale: n.scale.clone(),
        visible: n.visible,
      });
    apply();
  }
  function restore() {
    trackSkins([]);
    for (const t of data.tracks) {
      const n = entries.get(t.path),
        b = base.get(t.path);
      if (!n || !b) continue;
      n.position.copy(b.pos);
      n.quaternion.copy(b.rot);
      n.scale.copy(b.scale);
      n.visible = b.visible;
    }
  }
  function state(t) {
    return { amount: +!!t.opened, tilt: t.tilt || 0, values: {} };
  }
  function install() {
    gizmo?.detach();
    resetMaterials();
    data = config.advanced || newSceneSettings();
    entries = new Map(parts().map((p) => [p.path, p.n]));
    states = new Map(data.tracks.map((t) => [t.path, state(t)]));
    time = 0;
    clipPlayback.overrides.clear();
    selectedClipId = undefined;
    playing = !!data.autoplay;
    last = undefined;
    capture();
    renderEditor();
    renderStudent();
  }
  function change() {
    save();
    apply();
  }
  function seek(x) {
    time = Math.min(data.length, Math.max(0, x));
    timeUI.forEach((fn) => fn(time));
    apply();
  }
  function toggle(t, open, instant = false, stamp = performance.now()) {
    const s = states.get(t.path);
    if (!s) return;
    if (instant) {
      s.amount = +open;
      s.transition = null;
    } else
      s.transition = {
        from: s.amount,
        to: +open,
        start: stamp + 1000 * t.delay,
        length: 1000 * t.seconds,
      };
    apply();
  }
  function tick(now) {
    if (dragging) {
      last = now;
      return;
    }
    const dt = last === undefined ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    let moved = clipPlayback.tick(data, dt);
    for (const s of states.values()) {
      const a = s.transition;
      if (!a || now < a.start) continue;
      const f = a.length ? Math.min(1, (now - a.start) / a.length) : 1;
      s.amount = a.from + (a.to - a.from) * f * f * (3 - 2 * f);
      moved = true;
      if (f === 1) s.transition = null;
    }
    if (playing) {
      time += dt;
      if (time >= data.length) {
        if (data.loop) time %= data.length;
        else {
          time = data.length;
          playing = false;
        }
      }
      timeUI.forEach((fn) => fn(time));
      moved = true;
    }
    if (moved) apply();
  }
  const clockIds = ['play', 'pause', 'reset'];
  function commands() {
    const list = [];
    clockIds.forEach((k, i) =>
      list.push({ id: 'scene:' + k, name: ['播放场景运动', '暂停场景运动', '复位场景'][i] }),
    );
    if (data.tracks.length) {
      for (const t of data.tracks)
        for (const c of clipsOf(t))
          if (c.motion !== 'none') {
            for (const [action, label] of [
              ['play', '播放'],
              ['pause', '暂停'],
              ['stop', '停止并复位'],
            ])
              list.push({
                id: 'scene:clip-' + action + ':' + clipId(t, c),
                name: (label + ' · ' + t.name.slice(0, 18) + ' / ' + clipName(t, c)).slice(0, 60),
              });
          }
      for (const t of data.tracks)
        for (const p of t.parameters || [])
          list.push({
            id: 'scene:preset:' + p.id,
            name: (p.label + ' · ' + p.preset + (p.unit || '')).slice(0, 60),
          });
      for (const [action, label] of [
        ['expand', '展开全部部件'],
        ['assemble', '收回全部部件'],
      ])
        list.push({ id: 'scene:' + action, name: label });
      for (const t of data.tracks)
        for (const [suffix, title] of [
          ['open', '展开'],
          ['close', '收回'],
        ])
          list.push({
            id: 'scene:' + suffix + ':' + (t.key || t.path),
            name: (title + ' · ' + t.name).slice(0, 60),
          });
    }
    return list;
  }
  function command(id) {
    if (!id.startsWith('scene:')) return false;
    const [, action, path] = id.split(':');
    if (['clip-play', 'clip-pause', 'clip-stop'].includes(action)) {
      for (const t of data.tracks) {
        const clip = clipsOf(t).find((c) => clipId(t, c) === path);
        if (clip) {
          clipPlayback.control(action.slice(5), data, t, clip, time);
          apply();
          return true;
        }
      }
      return false;
    }
    if (action === 'play') {
      clipPlayback.scenePlaying(true);
      if (time >= data.length) seek(0);
      playing = true;
    } else if (action === 'pause') {
      playing = false;
      clipPlayback.scenePlaying(false);
    } else if (action === 'expand' || action === 'assemble') {
      const now = performance.now();
      data.tracks.forEach((t) => toggle(t, action === 'expand', false, now));
    } else if (action === 'preset') {
      for (const t of data.tracks) {
        const p = t.parameters?.find((p) => p.id === path);
        if (p) {
          states.get(t.path).values[p.id] = p.preset;
          apply();
          renderStudent();
          return true;
        }
      }
      return false;
    } else if (action === 'reset') {
      playing = false;
      clipPlayback.overrides.clear();
      states = new Map(data.tracks.map((t) => [t.path, state(t)]));
      seek(0);
      renderStudent();
    } else {
      const t = data.tracks.find((t) => (t.key || t.path) === path);
      if (!t) return false;
      toggle(t, action === 'open');
    }
    return true;
  }
  function playback(parent) {
    const fire = (id) => {
      command(id);
      if (!author)
        window.OpenClass?.request('modelPoint', { viewId: id }).catch((e) => notice(e.message));
    };
    for (const [id, label] of [
      ['play', '播放'],
      ['pause', '暂停'],
      ['reset', '复位'],
    ])
      button(parent, label, () => fire('scene:' + id));
    timeUI.push(
      slider(parent, '时间（秒）', 0, data.length, 0.1, time, (x) => {
        playing = false;
        seek(x);
      }),
    );
  }
  function renderLocalControls() {
    localControls.replaceChildren();
    const buttons = data.presentationButtons || [];
    localControls.hidden = !buttons.length;
    if (!buttons.length) return;
    const options = new Map(commands().map(({id, name}) => [id, name]));
    make('h2', localControls, '放映按钮');
    for (const item of buttons) {
      const actions = item.actions || [];
      const control = button(localControls, item.label || options.get(actions[0]) || '未设置动作', () => {
        for (const id of actions) command(id);
      });
      control.disabled = !actions.length || actions.some(id => !options.has(id));
      if (control.disabled) control.title = '请在制作界面重新选择动作';
    }
  }
  function editLocalControls() {
    const editor = section(stage, '放映按钮');
    const choices = commands().map(({id, name}) => [id, name]);
    const records = data.presentationButtons || [];
    function update() {
      data.presentationButtons = records;
      save();
      renderEditor();
    }
    const first = choose(editor, '按钮动作', choices, choices[0][0], () => {});
    button(editor, '添加放映按钮', () => {
      records.push({label: '', actions: [first.value]});
      update();
    });
    records.forEach((item, index) => {
      const row = make('fieldset', editor);
      row.className = 'local-button-editor';
      make('legend', row, '按钮 ' + (index + 1));
      const defaultLabel = choices.find(([id]) => id === item.actions[0])?.[1];
      nameField(row, '按钮文字', item.label || '', value => {
        item.label = value;
        save();
        renderLocalControls();
      });
      row.querySelector('input').placeholder = defaultLabel || '输入按钮文字';
      item.actions.forEach((action, pos) => {
        const available = choices.some(([id]) => id === action) ? choices :
          [[action, '目标已删除，请重新选择'], ...choices];
        choose(row, '动作 ' + (pos + 1), available, action, id => {
          item.actions[pos] = id;
          update();
        });
        if (item.actions.length > 1) button(row, '移除动作 ' + (pos + 1), () => {
          item.actions.splice(pos, 1);
          update();
        });
      });
      button(row, '追加动作', () => {
        item.actions.push(first.value);
        update();
      });
      button(row, '上移按钮', () => {
        records.splice(index - 1, 0, records.splice(index, 1)[0]);
        update();
      }).disabled = index === 0;
      button(row, '删除按钮', () => {
        records.splice(index, 1);
        update();
      });
    });
  }
  function renderStudent() {
    renderLocalControls();
    student.replaceChildren();
    timeUI = [];
    if (data.showTime && data.tracks.length) playback(student);
    for (const t of data.tracks) {
      if (!states.has(t.path)) continue;
      if (t.controls.open || t.controls.tilt || t.parameters?.some((p) => p.show)) {
        make('strong', student, t.name);
        if (t.controls.open)
          for (const [open, title] of [
            [true, '展开'],
            [false, '收回'],
          ])
            button(student, title, () => {
              const id = 'scene:' + (open ? 'open:' : 'close:') + (t.key || t.path);
              command(id);
              if (!author)
                window.OpenClass?.request('modelPoint', { viewId: id }).catch((e) =>
                  notice(e.message),
                );
            });
        for (const p of t.parameters || [])
          if (p.show) {
            slider(
              student,
              p.label + (p.unit ? '（' + p.unit + '）' : ''),
              p.min,
              p.max,
              p.step,
              states.get(t.path).values[p.id] ?? p.initial,
              (v) => {
                states.get(t.path).values[p.id] = v;
                apply();
              },
            );
          }
        if (t.controls.tilt)
          slider(
            student,
            t.tiltLabel || '倾角（°）',
            t.minTilt ?? -90,
            t.maxTilt ?? 90,
            t.stepTilt ?? 1,
            states.get(t.path).tilt,
            (value) => {
              states.get(t.path).tilt = value;
              apply();
            },
          );
      }
    }
  }
  function renderEditor() {
    if (!author) return;
    if (gizmo?.object && gizmo.object !== point && gizmo.object !== entries.get(part.value)) {
      gizmo.detach();
      gizmoMode = '';
    }
    keyClock = null;
    const wasOpen = new Set(
      [...stage.querySelectorAll('details[open]')].map((d) => d.firstChild.textContent),
    );
    stage.replaceChildren();
    const edit = section(stage, '部件与姿态');
    pickEnabled = panel.open;
    panel.ontoggle = () => {
      pickEnabled = panel.open;
      if (!pickEnabled) {
        const wasEditingLight = gizmo.object === point;
        endLightEdit();
        gizmo.detach();
        gizmoMode = '';
        if (wasEditingLight) renderEditor();
      }
    };
    const choices = parts().map((p) => [
      p.path,
      '　'.repeat(Math.min(3, p.depth)) +
        (data.tracks.find((t) => t.path === p.path)?.name || p.n.name || p.path),
    ]);
    choose(edit, '编辑部件', choices, part.value, (id) => {
      part.value = id;
      gizmo?.detach();
      renderEditor();
    });
    const groupName = make('input', field(edit, '新组合名称'));
    groupName.type = 'text';
    groupName.maxLength = 50;
    button(edit, '创建部件组合', () => {
      if (!groupName.value.trim()) return;
      save();
      addGroup(groupName.value.trim());
    });
    const path = part.value,
      n = entries.get(path),
      t = active();
    if (n && parts().some((p) => p.n === n.parent)) {
      const parents = parts().filter((p) => {
        for (let a = p.n; a; a = a.parent) if (a === n) return false;
        return true;
      });
      const actual = parents.find((p) => p.n === n.parent)?.path || '';
      choose(
        edit,
        '所属部件',
        [['', '原始层级'], ...parents.map((p) => [p.path, p.n.name || p.path])],
        actual,
        (id) => {
          save();
          if (!reparent(path, id)) return;
          save();
          renderEditor();
        },
      );
    }
    if (!t && n)
      button(edit, '配置这个部件', () => {
        const item = track(path, n.name || '部件');
        if (path.length > 85)
          item.key = 'part-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
        data.tracks.push(item);
        restore();
        states.set(path, state(item));
        capture();
        change();
        renderEditor();
        renderStudent();
      });
    if (t) {
      nameField(edit, '课堂名称', t.name, (v) => {
        t.name = v || '部件';
        change();
        renderEditor();
        renderStudent();
      });
      choose(
        edit,
        '编辑姿态',
        [
          ['rest', '起始姿态'],
          ['open', '展开姿态'],
        ],
        editPose,
        (v) => {
          editPose = v;
          toggle(t, v === 'open', true);
          renderEditor();
        },
      );
      const previewPose = () => {
        toggle(t, editPose === 'open', true);
        change();
      };
      const p = t[editPose];
      triple(edit, '位置', p.position, previewPose);
      triple(edit, '角度（°）', p.rotation, previewPose);
      triple(edit, '缩放倍数', p.scale, previewPose, 0.001);
      triple(edit, '铰链中心（部件坐标）', t.pivot, previewPose);
      choose(
        edit,
        '画面手柄',
        [
          ['', '关闭'],
          ['translate', '移动'],
          ['rotate', '旋转'],
          ['scale', '缩放'],
        ],
        gizmoMode,
        (v) => {
          gizmoMode = v;
          if (!v) {
            gizmo.detach();
            return;
          }
          if (editingClip(t).motion === 'keys') {
            keyHandle(t, v);
            renderEditor();
            return;
          }
          if (t.motion !== 'none' || t.clips?.length) {
            gizmoMode = '';
            notice('运动部件请用数值设置姿态。');
            renderEditor();
            return;
          }
          playing = false;
          states.get(path).tilt = 0;
          toggle(t, editPose === 'open', true);
          gizmo.setMode(v);
          gizmo.attach(n);
          dirty();
        },
      );
      choose(
        edit,
        '手柄坐标',
        [
          ['local', '局部'],
          ['world', '世界'],
        ],
        gizmo.space,
        (v) => {
          gizmo.setSpace(v);
          dirty();
        },
      );
      number(
        edit,
        '展开时不透明度（0 到 1）',
        t.opacity,
        (v) => {
          t.opacity = v;
          previewPose();
        },
        0,
        1,
      );
      number(
        edit,
        '展开耗时（秒）',
        t.seconds,
        (v) => {
          t.seconds = v;
          change();
        },
        0,
        3600,
      );
      number(
        edit,
        '展开延迟（秒）',
        t.delay,
        (v) => {
          t.delay = v;
          change();
        },
        0,
        3600,
      );
      check(edit, '初始展开', t.opened, (v) => {
        t.opened = v;
        toggle(t, v, true);
        change();
      });
      button(edit, '预览展开', () => toggle(t, true));
      button(edit, '预览收回', () => toggle(t, false));
      const motion = section(stage, '部件运动');
      const clip = editingClip(t);
      choose(
        motion,
        '当前运动',
        clipsOf(t).map((c) => [clipId(t, c), clipName(t, c)]),
        clipId(t, clip),
        (id) => {
          selectedClipId = id;
          gizmo.detach();
          gizmoMode = '';
          playing = false;
          clipPlayback.scenePlaying(false);
          const c = editingClip(t);
          if (sampleClip(t, c) === null) clipPlayback.seek(c, 0);
          apply();
          renderEditor();
        },
      );
      button(motion, '添加独立运动', () => {
        const next = track(path, '');
        next.clipId = 'c-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
        let i = 2;
        while (clipsOf(t).some((c) => clipName(t, c) === '运动 ' + i)) i++;
        next.clipName = '运动 ' + i;
        next.withScene = false;
        next.motion = 'keys';
        (t.clips ||= []).push(next);
        selectedClipId = next.clipId;
        keyHandle(t, 'translate');
        save();
        renderEditor();
      });
      nameField(motion, '运动名称', clipName(t, clip), (name) => {
        if (name) clip.clipName = name;
        save();
        renderEditor();
      });
      check(motion, '随场景时间轴一起播放', followsScene(t, clip), (v) => {
        clip.withScene = v;
        clipPlayback.overrides.delete(clip);
        change();
        renderEditor();
      });
      check(motion, '启动此段时停止本部件的其他运动', clip.exclusive, (v) => {
        clip.exclusive = v;
        save();
      });
      number(
        motion,
        '此段时长（秒）',
        clipLength(data, clip),
        (v) => {
          clip.clipDuration = v;
          change();
          renderEditor();
        },
        Math.max(0.1, ...clip.keys.map((k) => k.time)),
        86400,
      );
      check(motion, '此段循环播放', clip.clipLoop ?? data.loop, (v) => {
        clip.clipLoop = v;
        save();
      });
      if (clip !== t)
        button(motion, '删除当前运动', () => {
          clipPlayback.overrides.delete(clip);
          t.clips = t.clips.filter((c) => c !== clip);
          selectedClipId = undefined;
          gizmo.detach();
          gizmoMode = '';
          change();
          renderEditor();
        });
      choose(
        motion,
        '运动方式',
        [
          ['none', '静止'],
          ['spin', '自转'],
          ['orbit', '圆形 / 椭圆轨道'],
          ['keys', '关键帧'],
        ],
        clip.motion,
        (v) => {
          gizmo.detach();
          gizmoMode = '';
          clip.motion = v;
          if (v === 'keys') keyHandle(t, 'translate');
          change();
          renderEditor();
        },
      );
      if (clip.motion !== 'none') {
        for (const [action, label] of [
          ['play', '播放此段'],
          ['pause', '暂停此段'],
          ['stop', '停止并复位此段'],
        ])
          button(motion, label, () => {
            gizmo.detach();
            gizmoMode = '';
            command('scene:clip-' + action + ':' + clipId(t, clip));
            renderEditor();
          });
      }
      if (['spin', 'orbit'].includes(clip.motion)) {
        choose(
          motion,
          '转轴',
          [
            ['x', 'X'],
            ['y', 'Y'],
            ['z', 'Z'],
          ],
          clip.axis,
          (v) => {
            clip.axis = v;
            change();
          },
        );
        number(
          motion,
          '周期（秒）',
          clip.period,
          (v) => {
            clip.period = v;
            change();
          },
          0.01,
          86400,
        );
        check(motion, '反向运动', clip.reverse, (v) => {
          clip.reverse = v;
          change();
        });
      }
      if (clip.motion === 'orbit') {
        triple(motion, '轨道中心偏移', clip.center, change);
        ['长半轴', '短半轴'].forEach((label, i) =>
          number(
            motion,
            label,
            clip.radius[i],
            (v) => {
              clip.radius[i] = v;
              change();
            },
            0,
          ),
        );
        choose(
          motion,
          '绕行时朝向',
          [
            ['fixed', '保持初始朝向'],
            ['center', '朝向轨道中心'],
            ['tangent', '沿运动方向'],
          ],
          clip.facing,
          (v) => {
            clip.facing = v;
            change();
          },
        );
      }
      if (clip.motion === 'keys') {
        keyClock = slider(
          motion,
          '关键帧时间（秒）',
          0,
          clipLength(data, clip),
          0.01,
          sampleClip(t, clip) ?? 0,
          (v) => {
            playing = false;
            seekClip(t, clip, v);
          },
        );
        const toolbar = make('div', motion);
        toolbar.setAttribute('role', 'group');
        toolbar.setAttribute('aria-label', '关键帧手柄');
        for (const [mode, label] of [
          ['translate', '移动'],
          ['rotate', '旋转'],
          ['scale', '缩放'],
          ['', '收起手柄'],
        ]) {
          const tool = button(toolbar, label, () => {
            keyHandle(t, mode);
            renderEditor();
          });
          tool.setAttribute(
            'aria-pressed',
            String(mode ? gizmo.object === n && gizmo.mode === mode : gizmo.object !== n),
          );
        }
        make('small', motion, '拖动手柄，松开即保存到当前时刻。也可直接保存当前姿态。');
        button(motion, '保存当前姿态为关键帧', () => {
          playing = false;
          const current = evaluateTrack(
            { ...clip, rest: pose(), open: pose() },
            sampleClip(t, clip) ?? 0,
            0,
          );
          storeKey(clip, {
            position: current.position.toArray(),
            scale: current.scale.toArray(),
            rotation: new T.Euler()
              .setFromQuaternion(current.rotation)
              .toArray()
              .slice(0, 3)
              .map(T.MathUtils.radToDeg),
          });
          apply();
          renderEditor();
        });
        for (const k of clip.keys) {
          const d = section(motion, k.time + ' 秒');
          button(d, '用手柄编辑此帧', () => {
            playing = false;
            seekClip(t, clip, k.time);
            keyHandle(t, gizmoMode || 'translate');
            renderEditor();
          });
          button(d, '删除此帧', () => {
            clip.keys = clip.keys.filter((x) => x !== k);
            change();
            renderEditor();
          });
        }
      }
      const access = section(stage, '学生可调项目');
      check(access, '显示展开和收回按钮', t.controls.open, (v) => {
        t.controls.open = v;
        save();
        renderStudent();
      });
      check(access, '显示倾角滑块', t.controls.tilt, (v) => {
        t.controls.tilt = v;
        save();
        renderStudent();
        renderEditor();
      });
      number(
        access,
        '初始倾角（°）',
        t.tilt || 0,
        (v) => {
          t.tilt = v;
          states.get(path).tilt = v;
          change();
          renderStudent();
        },
        t.minTilt ?? -90,
        t.maxTilt ?? 90,
      );
      if (t.controls.tilt) {
        nameField(access, '滑块名称和单位', t.tiltLabel || '倾角（°）', (v) => {
          t.tiltLabel = v;
          save();
          renderStudent();
        });
        number(
          access,
          '最小值',
          t.minTilt ?? -90,
          (v) => {
            t.minTilt = v;
            save();
            renderStudent();
            renderEditor();
          },
          undefined,
          Math.min(t.tilt || 0, (t.maxTilt ?? 90) - 0.01),
        );
        number(
          access,
          '最大值',
          t.maxTilt ?? 90,
          (v) => {
            t.maxTilt = v;
            save();
            renderStudent();
            renderEditor();
          },
          Math.max(t.tilt || 0, (t.minTilt ?? -90) + 0.01),
        );
        number(
          access,
          '步长',
          t.stepTilt ?? 1,
          (v) => {
            t.stepTilt = v;
            save();
            renderStudent();
          },
          0.01,
        );
      }
      const properties = [
        ['period', '运动周期'],
        ['radiusA', '轨道长半轴'],
        ['radiusB', '轨道短半轴'],
        ['opacity', '展开不透明度'],
      ];
      for (const [key, label] of [
        ['position', '位置'],
        ['rotation', '转角'],
        ['scale', '缩放'],
      ])
        ['X', 'Y', 'Z'].forEach((axis, i) => properties.push([key + '.' + i, label + ' ' + axis]));
      const newProp = choose(access, '添加可调参数', properties, 'period', () => {});
      button(access, '添加参数', () => {
        const property = newProp.value,
          [key, index] = property.split('.');
        if (t.parameters?.some((p) => p.property === property)) {
          notice('此参数已添加。');
          return;
        }
        const initial =
          property === 'period'
            ? t.period
            : property === 'opacity'
              ? t.opacity
              : property.startsWith('radius')
                ? t.radius[property === 'radiusA' ? 0 : 1]
                : t.rest[key][Number(index)];
        const min =
          key === 'position' || key === 'rotation'
            ? Math.min(-10, initial)
            : property === 'opacity' || property.startsWith('radius')
              ? 0
              : Math.min(0.01, initial);
        const max = property === 'opacity' ? 1 : Math.max(10, Math.ceil(initial * 2));
        (t.parameters ||= []).push({
          id: 'p-' + crypto.getRandomValues(new Uint32Array(2)).join('-'),
          property,
          label: properties.find((x) => x[0] === property)[1],
          unit: key === 'rotation' ? '°' : property === 'period' ? '秒' : '',
          min,
          max,
          step: 0.01,
          initial,
          preset: initial,
          show: true,
        });
        save();
        renderEditor();
        renderStudent();
      });
      for (const p of t.parameters || []) {
        const d = section(access, p.label);
        function refresh() {
          delete states.get(path).values[p.id];
          change();
          renderStudent();
          renderEditor();
        }
        nameField(d, '显示名称', p.label, (v) => {
          p.label = v || p.label;
          refresh();
        });
        nameField(d, '单位', p.unit, (v) => {
          p.unit = v;
          refresh();
        });
        const lower =
          p.property === 'period' || p.property.startsWith('scale.')
            ? 0.001
            : p.property === 'opacity' || p.property.startsWith('radius')
              ? 0
              : undefined;
        number(
          d,
          '范围下限',
          p.min,
          (v) => {
            p.min = v;
            refresh();
          },
          lower,
          Math.min(p.initial, p.preset, p.max - 0.001),
        );
        number(
          d,
          '范围上限',
          p.max,
          (v) => {
            p.max = v;
            refresh();
          },
          Math.max(p.initial, p.preset, p.min + 0.001),
          p.property === 'opacity' ? 1 : undefined,
        );
        number(
          d,
          '调节步长',
          p.step,
          (v) => {
            p.step = v;
            refresh();
          },
          0.001,
        );
        number(
          d,
          '初始值',
          p.initial,
          (v) => {
            p.initial = v;
            refresh();
          },
          p.min,
          p.max,
        );
        number(
          d,
          '课件动作预设值',
          p.preset,
          (v) => {
            p.preset = v;
            refresh();
          },
          p.min,
          p.max,
        );
        check(d, '放映时显示滑块', p.show, (v) => {
          p.show = v;
          save();
          renderStudent();
        });
        button(d, '移除此参数', () => {
          t.parameters = t.parameters.filter((x) => x !== p);
          refresh();
        });
      }
      button(edit, '清除此部件的高级设置', () => {
        restore();
        gizmo.detach();
        gizmoMode = '';
        data.tracks = data.tracks.filter((x) => x !== t);
        states.delete(path);
        capture();
        change();
        renderEditor();
        renderStudent();
      });
    }
    editLocalControls();
    renderLocalControls();
    const timeline = section(stage, '场景时间轴');
    number(
      timeline,
      '总时长（秒）',
      data.length,
      (v) => {
        data.length = v;
        seek(time);
        save();
        renderEditor();
        renderStudent();
      },
      0.1,
      86400,
    );
    check(timeline, '循环播放', data.loop, (v) => {
      data.loop = v;
      save();
    });
    check(timeline, '打开时自动播放', data.autoplay, (v) => {
      data.autoplay = v;
      save();
    });
    check(timeline, '向学生显示时间轴', data.showTime, (v) => {
      data.showTime = v;
      save();
      renderStudent();
    });
    editorClock = slider(timeline, '预览时间（秒）', 0, data.length, 0.1, time, (v) => {
      playing = false;
      seek(v);
    });
    button(timeline, '播放运动', () => command('scene:play'));
    button(timeline, '暂停运动', () => command('scene:pause'));
    for (const [open, label] of [
      [true, '展开所有部件'],
      [false, '收回所有部件'],
    ])
      button(timeline, label, () => {
        const now = performance.now();
        data.tracks.forEach((item) => toggle(item, open, false, now));
      });
    const light = section(stage, '场景光照'),
      l = data.lights;
    number(
      light,
      '环境亮度',
      l.ambient,
      (v) => {
        l.ambient = v;
        change();
      },
      0,
      20,
    );
    color(light, '环境光颜色', l.sky, (v) => {
      l.sky = v;
      change();
    });
    number(
      light,
      '平行光强度',
      l.sun,
      (v) => {
        l.sun = v;
        change();
      },
      0,
      50,
    );
    color(light, '平行光颜色', l.sunColor, (v) => {
      l.sunColor = v;
      change();
    });
    triple(light, '平行光来向', l.direction, change);
    number(
      light,
      '点光源强度',
      l.point,
      (v) => {
        l.point = v;
        change();
      },
      0,
      100000,
    );
    color(light, '点光源颜色', l.pointColor, (v) => {
      l.pointColor = v;
      change();
    });
    const editingLight = gizmo.object === point;
    const moveLight = button(light, editingLight ? '完成移动点光源' : '在画面中移动点光源', () => {
      if (gizmo.object === point) endLightEdit();
      else {
        playing = false;
        gizmoMode = '';
        gizmo.setMode('translate');
        gizmo.attach(point);
        dirty();
      }
      renderEditor();
    });
    moveLight.setAttribute('aria-pressed', String(editingLight));
    if (editingLight) {
      make(
        'small',
        light,
        '拖动中心可在画面中平移，拖动彩色箭头可沿单轴移动。' +
          (l.point === 0 ? '当前强度为 0，调高后可查看照明效果。' : ''),
      );
      button(light, '将点光源移到观察中心', () => {
        point.position.copy(orbit.target);
        saveLightPosition();
      });
    }
    lightInputs = triple(light, '点光源位置', l.pointPos, change);
    light.ontoggle = () => {
      if (light.isConnected && !light.open && gizmo.object === point) {
        endLightEdit();
        renderEditor();
      }
    };
    choose(light, '点光源跟随', [['', '固定在场景中'], ...choices], l.anchor, (v) => {
      l.anchor = v;
      change();
    });
    for (const d of stage.querySelectorAll('details'))
      if (wasOpen.has(d.firstChild.textContent)) d.open = true;
  }
  function select(path) {
    if (!author || !pickEnabled || gizmo?.object === point || gizmo?.axis) return false;
    part.value = path;
    gizmo.detach();
    gizmoMode = '';
    renderEditor();
    return true;
  }
  return {
    install,
    restore,
    capture,
    select,
    commands,
    command,
    renderEditor,
    renderThumbnail(draw) {
      const helper = gizmo?.getHelper();
      if (!helper?.visible) return draw();
      helper.visible = false;
      try {
        draw();
      } finally {
        helper.visible = true;
        dirty();
      }
    },
    tick(now) {
      tick(now);
      labelLight();
      if (author && panel.open) {
        editorClock?.(time);
        const part = active();
        if (part) keyClock?.(sampleClip(part, editingClip(part)) ?? 0);
      }
    },
    dispose() {
      endLightEdit();
      gizmo?.detach();
      restore();
      resetMaterials();
    },
  };
}
