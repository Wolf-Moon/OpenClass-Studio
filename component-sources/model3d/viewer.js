import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';

import { advancedEditor } from './advanced.js';
let advanced;
const el = (id) => document.getElementById(id);
const author =
  document.documentElement.hasAttribute('data-model-author') || !!window.__ocModelAuthor;
const config = JSON.parse(el('model3d-scene').textContent);
const canvas = document.querySelector('canvas');
let renderer,
  camera,
  controls,
  model,
  moving,
  dirty = true,
  loading = false,
  ready = false;
let selected = 'home',
  pending,
  parts = [],
  drawableBranches = new Set(),
  originals = new Map();
const vec = (a) => new T.Vector3(...a);
const world = new T.Scene();
const fitGroup = new T.Group();
world.add(fitGroup);
function notice(s) {
  el('status').textContent = s;
  el('status').hidden = !s;
}
function group(name) {
  const g = new T.Group();
  g.name = name;
  return g;
}
function station() {
  const root = group('空间站');
  function box(parent, name, size, xyz, color) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(...size),
      new T.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.42 }),
    );
    mesh.name = name;
    mesh.position.set(...xyz);
    parent.add(mesh);
    return mesh;
  }
  const hull = group('核心舱');
  root.add(hull);
  for (const [z, r, length, color] of [
    [0, 0.57, 2.5, 0xd9dcdb],
    [1.32, 0.46, 0.28, 0x50787c],
    [-1.34, 0.46, 0.28, 0x50787c],
    [1.56, 0.28, 0.24, 0xcaa777],
  ]) {
    const m = new T.Mesh(
      new T.CylinderGeometry(r, r, length, 40),
      new T.MeshStandardMaterial({ color, roughness: 0.37, metalness: 0.4 }),
    );
    m.name = '舱段';
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    hull.add(m);
  }
  for (const sign of [-1, 1]) {
    const wing = group(sign < 0 ? '左太阳翼' : '右太阳翼');
    wing.position.x = sign * 1.85;
    root.add(wing);
    box(wing, '连接支架', [2.7, 0.11, 0.12], [0, 0, 0], 0xc0a675);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        box(
          wing,
          '光伏板 ' + (i * 2 + j + 1),
          [0.49, 0.055, 0.73],
          [(i - 1.5) * 0.52, 0.075, (j - 0.5) * 0.77],
          (i + j) % 2 ? 0x245891 : 0x396cab,
        );
        for (let k = -1; k <= 1; k++)
          box(
            wing,
            '电池栅线',
            [0.008, 0.003, 0.71],
            [(i - 1.5) * 0.52 + k * 0.125, 0.104, (j - 0.5) * 0.77],
            0x79a6ba,
          );
      }
  }
  for (const z of [-1.1, -0.42, 0.38, 1.07]) {
    const ring = new T.Mesh(
      new T.TorusGeometry(0.574, 0.018, 8, 48),
      new T.MeshStandardMaterial({ color: 0x829995, metalness: 0.5, roughness: 0.35 }),
    );
    ring.position.z = z;
    ring.name = '舱壁加强环';
    hull.add(ring);
  }
  for (const z of [-0.72, 0.02, 0.72])
    box(hull, '舷窗', [0.27, 0.06, 0.24], [0, 0.56, z], 0x214856);
  return root;
}
function textureKey(path) {
  return path.split(/[\\/]/).pop().normalize('NFC').toLowerCase();
}
async function loadFBX(bytes, data) {
  const manager = new T.LoadingManager();
  const missing = new Set(),
    used = new Set(),
    blobs = new Set(),
    failed = new Set();
  const names = new Map();
  // A white texel preserves the material tint when a companion image is missing.
  const white = document.createElement('canvas');
  white.width = white.height = 1;
  const ctx = white.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1, 1);
  const fallback = white.toDataURL();
  manager.setURLModifier((url) => {
    if (url.startsWith('blob:')) {
      blobs.add(url);
      return url;
    }
    if (url.startsWith('data:')) return url;
    const key = textureKey(url);
    if (Object.hasOwn(data.textures ?? {}, key)) {
      const src = data.textures[key];
      names.set(src, key);
      used.add(key);
      return src;
    }
    missing.add(key);
    // An uncompressed 1×1 white BGR texel for the binary TGA reader.
    if (key.endsWith('.tga'))
      return 'data:application/octet-stream;base64,AAACAAAAAAAAAAAAAQABABgA////';
    return fallback;
  });
  manager.addHandler(/\.tga$/i, new TGALoader(manager));
  const texturesReady = new Promise((resolve) => {
    manager.onLoad = resolve;
  });
  manager.onError = (url) => failed.add(names.get(url) ?? '内嵌贴图');
  // Keep onLoad pending until synchronous parsing has registered every image.
  manager.itemStart('model');
  let root;
  try {
    root = new FBXLoader(manager).parse(bytes, '');
  } finally {
    manager.itemEnd('model');
    await texturesReady;
    for (const url of blobs) URL.revokeObjectURL(url);
  }
  if (data.textures) {
    for (const key of Object.keys(data.textures)) if (!used.has(key)) delete data.textures[key];
  }
  root.traverse(node => {
    if (node.isMesh && node.geometry?.attributes.position && !node.geometry.attributes.normal)
      node.geometry.computeVertexNormals();
  });
  const warnings = [];
  if (missing.size) warnings.push('缺少贴图：' + [...missing].join('、'));
  if (failed.size) warnings.push('贴图读取失败：' + [...failed].join('、'));
  root.userData.modelImportWarning = warnings.join('。');
  return root;
}
async function loadFile(data) {
  if (!data) return station();
  const bytes = await (await fetch(data.url)).arrayBuffer();
  if (/\.fbx$/i.test(data.name)) return loadFBX(bytes, data);
  if (/\.obj$/i.test(data.name)) return new OBJLoader().parse(new TextDecoder().decode(bytes));
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(data:|blob:)/i.test(url)) throw Error('模型引用了外部文件，请导出为内嵌贴图的 GLB。');
    return url;
  });
  const gltf = await new GLTFLoader(manager).parseAsync(bytes, '');
  return gltf.scene;
}
function dispose(root) {
  const resources = new Set();
  root.traverse((n) => {
    if (n.geometry) resources.add(n.geometry);
    for (const m of [].concat(n.material || [])) {
      resources.add(m);
      for (const v of Object.values(m)) if (v?.isTexture) resources.add(v);
    }
  });
  for (const item of resources) {
    item.source?.data?.close?.();
    item.dispose();
  }
}
// The imported child order remains the identifier space even after a teacher reparents a part.
let nativeParents = new Map(), canonical = new Map();
const persistentPath=new WeakMap();
function hierarchy(overrides) {
  for(const p of parts) {
    const base=canonical.get(p.path), parent=nativeParents.get(p.path);
    if(parent && p.n.parent !== parent)parent.add(p.n);
    p.n.position.copy(base.pos);p.n.quaternion.copy(base.rot);p.n.scale.copy(base.scale);p.n.visible=base.visible;
  }
  fitGroup.updateMatrixWorld(true);
  const nodes=new Map(parts.map(p=>[p.path,p.n]));
  for(const [child,parent] of Object.entries(overrides||{})){
    const n=nodes.get(child),dest=nodes.get(parent);
    if(!n||!dest||n===model||isWithin(dest,n))continue;
    dest.attach(n);
  }
  drawableBranches.clear();
  for(const {n} of parts){
    if(n.geometry)for(let a=n;a && a!==fitGroup;a=a.parent)drawableBranches.add(a);
    originals.set(n,{pos:n.position.clone(),visible:n.visible});
  }
}
function addGroup(name){
  advanced.restore();hierarchy({});
  const id='g-'+crypto.getRandomValues(new Uint32Array(2)).join('-');
  (config.advanced.groups ||= []).push({id,name});
  indexParts(model);el('part').value=id;advanced.renderEditor();return id;
}
function reparent(path,id){
  advanced.restore();
  const settings=config.advanced;
  if(!settings)return false;
  if(id)settings.parents[path]=id;else delete settings.parents[path];
  hierarchy(settings.parents);advanced.capture();arrange(partState());return true;
}
async function composition(primary, extras, imported) {
  if(!extras?.length)return primary;
  const root=group('场景');root.userData.composed=true;
  root.add(primary);root.userData.modelImportWarning=primary.userData.modelImportWarning||'';
  try {
    for(const source of extras){
      const child=source.model===imported?.data ? imported.root : await loadFile(source.model);
      child.userData.sceneSourceId=source.id;
      child.name=child.name||source.model.name;
      root.add(child);
      if(child.userData.modelImportWarning)root.userData.modelImportWarning+=' '+child.userData.modelImportWarning;
    }
    return root;
  } catch(error){dispose(root);throw error;}
}
function modelBounds(root) {
  root.updateMatrixWorld(true);
  const bounds = new T.Box3().setFromObject(root),
    radius = bounds.getBoundingSphere(new T.Sphere()).radius;
  if (bounds.isEmpty() || !Number.isFinite(radius) || radius <= 0)
    throw Error('模型没有可显示的几何体。');
  return {bounds,radius};
}
function install(root) {
  const {bounds,radius}=modelBounds(root);
  if (model) {
    advanced?.dispose();
    fitGroup.remove(model);
    dispose(model);
  }
  model = root;
  fitGroup.add(root);
  fitGroup.scale.setScalar(1 / radius);
  fitGroup.position.copy(bounds.getCenter(new T.Vector3())).multiplyScalar(-1 / radius);
  fitGroup.updateMatrixWorld(true);
  indexParts(root);
}
function indexParts(root){
  parts = [];
  originals = new Map();
  drawableBranches = new Set();
  function visit(n, path, depth) {
    path=persistentPath.get(n)||path; persistentPath.set(n,path);
    parts.push({ n, path, depth });
    originals.set(n, { pos: n.position.clone(), visible: n.visible });
    n.children.forEach((child, i) => visit(child, child.userData.editorGroupId || path + '.' + i, depth + 1));
    if (n.geometry || n.children.some(child => drawableBranches.has(child))) drawableBranches.add(n);
  }
  for(const g of config.advanced?.groups||[]) {
    if(root.children.some(n=>n.userData.editorGroupId===g.id))continue;
    const n=group(g.name);n.userData.editorGroupId=g.id;root.add(n);
  }
  if(root.userData.composed){
    parts.push({n:root,path:'scene',depth:0});
    root.children.forEach((n,i)=>visit(n,n.userData.editorGroupId || (i?n.userData.sceneSourceId:'0'),1));
  }else visit(root,'0',0);
  canonical=new Map(parts.map(({path,n})=>[path,{pos:n.position.clone(),rot:n.quaternion.clone(),scale:n.scale.clone(),visible:n.visible}]));
  nativeParents=new Map(parts.map(({path,n})=>[path,n.parent]));
  hierarchy(config.advanced?.parents);
  el('part').replaceChildren(
    ...parts.map(
      ({ n, path, depth }, i) =>
        new Option(
          '　'.repeat(Math.min(3, depth)) + (n.name || (i ? '部件 ' + i : '整个模型')),
          path,
        ),
    ),
  );
  advanced?.install();
  dirty = true;
}
function partState() {
  return {
    part: el('part').value,
    isolate: el('isolate').checked,
    explode: Number(el('explode').value),
  };
}
// Skip wrapper nodes and armatures with no drawable geometry when finding siblings to split.
function splitChildren(root) {
  let node = root;
  while (node) {
    const children = node.children.filter(child => drawableBranches.has(child));
    if (children.length !== 1 || node.geometry) return children;
    node = children[0];
  }
  return [];
}
function isWithin(node, ancestor) {
  for (let parent = node; parent; parent = parent.parent) if (parent === ancestor) return true;
  return false;
}
// Attached skins cancel the mesh's own translation when they share an external skeleton.
// During an exploded view retain the inverse from the assembled pose for those meshes.
const explodedSkinBind = new WeakMap(), posedSkinBind=new Map();
function keepSkinOffset(mesh, cache=explodedSkinBind) {
  if (!Object.hasOwn(mesh, 'updateMatrixWorld')) {
    const update = mesh.updateMatrixWorld;
    mesh.updateMatrixWorld = function (force) {
      update.call(this, force);
      const inverse = explodedSkinBind.get(this)||posedSkinBind.get(this);
      if (inverse) this.bindMatrixInverse.copy(inverse);
    };
  }
  cache.set(mesh, mesh.bindMatrixInverse.clone());
}
function trackSkins(paths) {
  posedSkinBind.clear();
  if(!paths.length)return;
  fitGroup.updateMatrixWorld(true);
  for(const path of paths) {
    const node=parts.find(p=>p.path===path)?.n;
    node?.traverse(mesh=>{
      if(mesh.isSkinnedMesh && mesh.bindMode===T.AttachedBindMode && mesh.skeleton.bones.every(b=>!isWithin(b,node)))
        keepSkinOffset(mesh,posedSkinBind);
    });
  }
}
function arrange(state = {}) {
  const entry = parts.find((p) => p.path === state.part) || parts[0];
  if (!entry) return;
  advanced?.restore();
  const changed=el('part').value !== entry.path;
  el('part').value = entry.path;
  el('isolate').checked = !!state.isolate;
  el('explode').value = String(state.explode || 0);
  for (const { n, path } of parts) {
    explodedSkinBind.delete(n);
    const base = originals.get(n);
    n.position.copy(base.pos);
    n.visible =
      base.visible &&
      (!state.isolate ||
        isWithin(n,entry.n) || isWithin(entry.n,n));
  }
  fitGroup.updateMatrixWorld(true);
  if (state.explode) {
    const children = splitChildren(entry.n);
    const bounds = new T.Box3().setFromObject(entry.n);
    const center = bounds.getCenter(new T.Vector3());
    const radius = bounds.getBoundingSphere(new T.Sphere()).radius;
    const directions = [];
    for (const [i, n] of children.entries()) {
      const box = new T.Box3().setFromObject(n);
      if (box.isEmpty()) continue;
      const offset = box.getCenter(new T.Vector3()).sub(center);
      const distance = Math.max(radius * 0.45, offset.length());
      offset.normalize();
      if (!offset.lengthSq() || directions.some(d => d.dot(offset) > 0.9))
        offset.set(Math.cos(i * 2.4), 0.3, Math.sin(i * 2.4)).normalize();
      directions.push(offset.clone());
      n.traverse(mesh => {
        if (mesh.isSkinnedMesh && mesh.bindMode === T.AttachedBindMode &&
            mesh.skeleton.bones.every(bone => !isWithin(bone, n))) keepSkinOffset(mesh);
      });
      const origin = n.getWorldPosition(new T.Vector3());
      n.position.copy(n.parent.worldToLocal(origin.addScaledVector(offset, distance * state.explode / 75)));
    }
  }
  fitGroup.updateMatrixWorld(true);
  advanced?.capture();
  if(changed)advanced?.renderEditor();
  dirty = true;
}
function orderedViews(){
  const result=[],visited=new Set();
  function walk(v,depth){
    if(visited.has(v.id))return;
    visited.add(v.id);result.push({v,depth});
    for(const child of config.views)if(child.parentView===v.id)walk(child,depth+1);
  }
  for(const v of config.views)if(!v.parentView)walk(v,0);
  for(const v of config.views)walk(v,0);
  return result;
}
function directorySettings(view){
  if(!author||!view||!el('viewParent'))return;
  const parent=el('viewParent');
  const allowed=config.views.filter(v=>{
    const seen=new Set();
    while(v){if(v.id===view.id||seen.has(v.id))return false;seen.add(v.id);v=config.views.find(p=>p.id===v.parentView);}
    return true;
  });
  parent.replaceChildren(new Option('顶层',''),...allowed.map(v=>new Option(v.name,v.id)));
  parent.value=view.parentView||'';parent.disabled=view.id==='home';
  parent.onchange=()=>{view.parentView=parent.value;viewList();};
  const hidden=el('viewHidden');hidden.checked=!!view.hideInList;hidden.disabled=view.id==='home';hidden.onchange=()=>{view.hideInList=hidden.checked;viewList();};
  for(const [id,offset] of [['viewUp',-1],['viewDown',1]]){
    const peers=config.views.filter(v=>v.id!=='home'&&(v.parentView||'')===(view.parentView||''));
    const other=peers[peers.indexOf(view)+offset],btn=el(id);btn.disabled=!other||view.id==='home';
    btn.onclick=()=>{const a=config.views.indexOf(view),b=config.views.indexOf(other);[config.views[a],config.views[b]]=[other,view];viewList();};
  }
}
function viewList() {
  el('views').replaceChildren(
    ...orderedViews().filter(({v})=> author || !v.hideInList).map(({v,depth}) => {
      const b = document.createElement('button');
      b.dataset.view = v.id;
      if(depth)b.style.marginInlineStart=Math.min(4,depth)*10+'px';
      b.setAttribute('aria-pressed', String(v.id === selected));
      if (v.thumb) {
        const img = document.createElement('img');
        img.src = v.thumb;
        img.alt = '';
        b.append(img);
      }
      b.append(document.createTextNode(v.name));
      b.onclick = () => activate(v.id);
      return b;
    }),
  );
  const v = config.views.find((v) => v.id === selected);
  el('name').value = v?.name || '';
  el('remove').disabled = selected === 'home';
  directorySettings(v);
  const crumb=el('viewTrail');if(crumb){
    crumb.replaceChildren();
    const parents=[],seen=new Set([selected]);let node=v;
    while(node?.parentView){
      node=config.views.find(item=>item.id===node.parentView);
      if(!node||seen.has(node.id))break;
      seen.add(node.id);if(author||!node.hideInList)parents.unshift(node);
    }
    if(selected!=='home' && parents.length && parents[0].id!=='home')parents.unshift(config.views[0]);
    for(const item of parents){
      const b=document.createElement('button');b.textContent=item.name;b.onclick=()=>activate(item.id);crumb.append(b,' › ');
    }
    if(parents.length)crumb.append(v.name);
  }
}
function go(id, instant = false) {
  if(typeof id !== 'string' || advanced?.command(id)) return;
  const v = config.views.find((v) => v.id === id);
  if (!v) return;
  selected = id;
  arrange(v.parts);
  viewList();
  const dest = vec(v.pos),
    target = vec(v.target);
  el('pickable').checked = !!v.hit;
  if (v.auto) {
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1));
    dest.normalize().multiplyScalar(1.12 / Math.sin(half));
  }
  if (instant) {
    moving = null;
    controls.target.copy(target);
    camera.position.copy(dest);
    controls.update();
  } else {
    const a = camera.position.clone().sub(controls.target),
      b = dest.clone().sub(target);
    const first = new T.Spherical().setFromVector3(a),
      last = new T.Spherical().setFromVector3(b);
    const angle = Math.atan2(
      Math.sin(last.theta - first.theta),
      Math.cos(last.theta - first.theta),
    );
    moving = {
      start: performance.now(),
      first,
      last,
      angle,
      from: controls.target.clone(),
      target,
    };
  }
  dirty = true;
}
function tick(now) {
  advanced?.tick(now);
  if (moving) {
    const m = moving,
      f = Math.min(1, (now - m.start) / 550),
      t = f * f * (3 - 2 * f);
    controls.target.lerpVectors(m.from, m.target, t);
    camera.position
      .setFromSpherical(
        new T.Spherical(
          T.MathUtils.lerp(m.first.radius, m.last.radius, t),
          T.MathUtils.lerp(m.first.phi, m.last.phi, t),
          m.first.theta + t * m.angle,
        ),
      )
      .add(controls.target);
    controls.update();
    dirty = true;
    if (f === 1) moving = null;
  }
  if (dirty) {
    renderer.render(world, camera);
    dirty = false;
  }
}
function photo() {
  advanced.renderThumbnail(()=>renderer.render(world,camera));
  const small = document.createElement('canvas');
  small.width = 108;
  small.height = 72;
  const ctx = small.getContext('2d');
  ctx.fillStyle = '#e5eeee';
  ctx.fillRect(0, 0, 108, 72);
  const k = Math.min(108 / canvas.width, 72 / canvas.height);
  ctx.drawImage(
    canvas,
    (108 - canvas.width * k) / 2,
    (72 - canvas.height * k) / 2,
    canvas.width * k,
    canvas.height * k,
  );
  return small.toDataURL('image/jpeg', 0.7);
}
function record(add) {
  if (loading || !ready) return;
  moving = null;
  const name = el('name').value.trim();
  if (!name) {
    notice('请先填写观察点名称。');
    return;
  }
  const v = add
    ? { id: 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7) }
    : config.views.find((v) => v.id === selected);
  Object.assign(v, {
    name,
    pos: camera.position.toArray(),
    target: controls.target.toArray(),
    parts: partState(),
    thumb: photo(),
    auto: false,
  });
  if (el('pickable').checked) {
    v.hit = el('part').value;
    for (const other of config.views)
      if (other.id !== v.id && other.hit === v.hit) delete other.hit;
  } else delete v.hit;
  if (add) config.views.push(v);
  selected = v.id;
  viewList();
  notice('');
}
function size() {
  const w = el('stage').clientWidth,
    h = el('stage').clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
async function start() {
  renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  camera = new T.PerspectiveCamera(38, 1, 0.005, 500);
  camera.position.set(2, 1.6, 2.8);
  controls = new OrbitControls(camera, canvas);
  controls.minDistance = 0.025;
  controls.maxDistance = 60;
  controls.addEventListener('change', () => (dirty = true));
  controls.addEventListener('start', () => {
    moving = null;
  });
  const ambient=new T.HemisphereLight(0xf4fcff, 0xafa79e, 2.1);
  world.add(ambient);
  const sun = new T.DirectionalLight(0xfff2da, 2.8);
  sun.position.set(4, 7, 5);
  world.add(sun);
  size();
  new ResizeObserver(size).observe(el('stage'));
  renderer.setAnimationLoop(tick);
  advanced=advancedEditor({config,author,world,camera,canvas,orbit:controls,sun,ambient,parts:()=>parts,dirty:()=>{dirty=true;},notice,reparent,addGroup,trackSkins});
  install(await composition(await loadFile(config.model),config.sources));
  if (model.userData.modelImportWarning) notice(model.userData.modelImportWarning);
  ready = true;
  go('home',true);
  if(pending)go(pending,true);
  if (!author && window.OpenClass) window.OpenClass.request('modelReady').catch(() => {});
  el('tools').hidden = !author;
}
el('toggle').onclick = () => {
  el('sidebar').hidden = !el('sidebar').hidden;
  el('toggle').textContent = el('sidebar').hidden ? '观察点' : '收起列表';
  el('toggle').setAttribute('aria-expanded', String(!el('sidebar').hidden));
};
function readDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
// Background media lives behind the transparent WebGL canvas and never intercepts a model drag.
function setupBackground() {
  const stage = el('stage'), tools = el('tools');
  canvas.style.position = 'relative';
  let displayed, playback, pending = false;
  const field = document.createElement('fieldset');
  field.innerHTML = '<legend>观察台背景</legend><label>导入图片、GIF 或视频<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"></label><label><span><input type="checkbox"> 播放视频背景声音</span></label><label>背景音量（%）<input type="number" min="0" max="500" value="100"></label><button type="button">恢复默认背景</button>';
  if (author) tools.append(field);
  const [file, sound, volume] = field.querySelectorAll('input'), clear = field.querySelector('button');
  function sync() {
    const bg = config.background;
    sound.disabled = bg?.type !== 'video';
    sound.checked = bg?.sound === true;
    volume.value = String(Math.round((bg?.volume ?? 1)*100));
    volume.disabled = sound.disabled || !sound.checked;
    clear.disabled = !bg;
  }
  function remove() {
    playback?.dispose(); playback = undefined;
    displayed?.remove(); displayed = undefined;
  }
  async function show(bg) {
    const media = document.createElement(bg.type === 'video' ? 'video' : 'img');
    media.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none';
    media.dataset.modelBackground = bg.type;
    if (bg.type === 'video') {
      media.muted = true;
      media.playsInline = true;
      media.preload = 'auto';
      await new Promise((resolve,reject)=>{
        media.onloadeddata=resolve; media.onerror=()=>reject(Error('此视频编码无法播放'));
        media.src=bg.url;
      });
      media.onloadeddata=media.onerror=null;
    } else {
      media.src=bg.url; await media.decode();
    }
    remove(); displayed=media; stage.prepend(media);
    if(bg.type === 'video') playback=backgroundVideo(media,stage,bg.sound===true,bg.volume??1,applyMediaVolume,true);
  }
  async function change(read) {
    if(pending)return;
    pending=true; field.disabled=true;
    try {
      const bg=await read(); await show(bg); config.background=bg; sync();
    } catch(e) {notice('背景载入失败：'+e.message);}
    finally {pending=false;field.disabled=false;}
  }
  file.onchange=()=>{
    const item=file.files[0]; file.value=''; if(!item)return;
    if(!/^(image\/(png|jpeg|webp|gif)|video\/(mp4|webm))$/i.test(item.type)) { notice('请选择图片、GIF、MP4 或 WebM'); return; }
    void change(async()=>({type:item.type.startsWith('video/')?'video':'image',url:await readDataURL(item),sound:false,volume:1}));
  };
  function audio(){
    if(config.background?.type!=='video')return;
    config.background.sound=sound.checked;
    config.background.volume=Math.max(0,Math.min(500,Number(volume.value)))/100;
    playback?.set(sound.checked,config.background.volume);sync();
  }
  sound.onchange=volume.onchange=audio;
  clear.onclick=()=>{remove();delete config.background;sync();};
  sync();
  if(config.background) void change(()=>config.background);
  addEventListener('pagehide',remove,{once:true});
  return ()=>pending;
}
const backgroundLoading=setupBackground();
el('file').onchange = async () => {
  const files = Array.from(el('file').files);
  if (!files.length || loading) return;
  loading = true;
  el('file').disabled = true;
  notice('正在读取模型…');
  try {
    const models = files.filter((f) => /\.(glb|gltf|obj|fbx)$/i.test(f.name));
    if (models.length !== 1) throw Error('请一次选择一个模型，FBX 可以同时选择配套贴图。');
    const file = models[0];
    const data = { name: file.name, url: await readDataURL(file) };
    if (files.length > 1) {
      if (!/\.fbx$/i.test(file.name)) throw Error('只有 FBX 支持一并选择单独的贴图。');
      data.textures = Object.create(null);
      for (const image of files.filter((f) => f !== file)) {
        if (!/\.(png|jpe?g|webp|bmp|tga)$/i.test(image.name))
          throw Error('不支持的贴图文件：' + image.name);
        const key = textureKey(image.name);
        if (Object.hasOwn(data.textures, key)) throw Error('贴图重名：' + image.name);
        data.textures[key] = await readDataURL(image);
      }
    }
    const root = await loadFile(data);
    try {modelBounds(root);}catch(error){dispose(root);throw error;}
    const append=!!el('appendModel')?.checked;
    const sameModel=config.model?.url===data.url;
    if(append){
      const sources=[...(config.sources||[]),{id:'m-'+crypto.getRandomValues(new Uint32Array(2)).join('-'),model:data}];
      const composed=await composition(await loadFile(config.model),sources,{data,root});
      config.sources=sources;install(composed);
    }else{
      const composed=await composition(root,sameModel?config.sources:[]);
      if(!sameModel){delete config.advanced;delete config.sources;}
      config.model=data;install(composed);
    }
    if (!append && !sameModel)
      config.views = [
        { id: 'home', name: '全貌', pos: [2, 1.6, 2.8], target: [0, 0, 0], auto: true },
      ];
    go('home', true);
    config.views[0].thumb = photo();
    viewList();
    notice(model.userData.modelImportWarning || '');
  } catch (e) {
    notice('导入失败：' + e.message);
  } finally {
    loading = false;
    el('file').disabled = false;
    el('file').value = '';
  }
};
el('add').onclick = () => record(true);
el('update').onclick = () => record(false);
el('remove').onclick = () => {
  if (selected === 'home') return;
  const parentId=config.views.find(v=>v.id===selected)?.parentView;
  for(const v of config.views)if(v.parentView===selected)v.parentView=parentId;
  config.views = config.views.filter((v) => v.id !== selected);
  go('home');
};
for (const id of ['part', 'isolate', 'explode']) el(id).oninput = () => {arrange(partState());if(id==='part')advanced?.renderEditor();};
el('focus').onclick = () => {
  const p = parts.find((p) => p.path === el('part').value);
  if (!p) return;
  const b = new T.Box3().setFromObject(p.n);
  if (b.isEmpty()) return;
  const sphere = b.getBoundingSphere(new T.Sphere()),
    dir = camera.position.clone().sub(controls.target).normalize();
  const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.min(camera.aspect, 1));
  moving = null;
  controls.target.copy(sphere.center);
  camera.position
    .copy(sphere.center)
    .addScaledVector(dir, Math.max(0.035, (sphere.radius * 1.12) / Math.sin(half)));
  controls.update();
  dirty = true;
};
function activate(id) {
  go(id);
  if (!author && window.OpenClass)
    window.OpenClass.request('modelPoint', { viewId: id }).catch((e) => notice(e.message));
}
let press,
  multi = false;
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary) {
    multi = true;
    return;
  }
  multi = false;
  press = e.button === 0 ? [e.clientX, e.clientY] : null;
});
canvas.addEventListener('pointercancel', () => {
  press = null;
});
canvas.addEventListener('pointerup', (e) => {
  if (
    !ready ||
    multi ||
    !press ||
    Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5
  )
    return;
  press = null;
  const rect = canvas.getBoundingClientRect(),
    ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2,
    ),
    camera,
  );
  const visible = new Set();
  model.traverseVisible((n) => visible.add(n));
  const first = ray.intersectObject(model, true).find((i) => visible.has(i.object));
  if (!first) return;
  const path = parts.find((p) => p.n === first.object)?.path;
  if(author){if(path)advanced?.select(path);return;}
  const hits = config.views
    .filter((v) => v.hit && isWithin(first.object,parts.find(p=>p.path===v.hit)?.n))
    .sort((a, b) => b.hit.length - a.hit.length);
  if (hits.length) activate(hits[0].id);
});
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const msg = e.data;
  if (msg?.channel === 'openclass.model3d.focus') {
    if (ready) go(msg.viewId);
    else pending = msg.viewId;
  }
  if (author && msg?.channel === 'openclass.model3d.save') {
    if (!ready || loading || backgroundLoading()) {
      parent.postMessage({ channel: 'openclass.model3d.busy' }, '*');
      return;
    }
    parent.postMessage({ channel: 'openclass.model3d.saved', scene: config, commands:advanced?.commands()||[] }, '*');
  }
});
start().catch((e) => notice('模型无法显示。请确认浏览器支持 WebGL 2。' + e.message));
