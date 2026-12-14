// An offline teaching sample with a visible equator and axis. Lengths and speeds are illustrative.
export function orbitExample() {
  const positions = [],
    normals = [],
    indices = [];
  const rows = 24,
    columns = 48;
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= columns; x++) {
      const lat = (Math.PI * y) / rows,
        lon = (2 * Math.PI * x) / columns;
      const normal = [Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon)];
      positions.push(...normal);
      normals.push(...normal);
    }
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) {
      const i = y * (columns + 1) + x;
      indices.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
    }
  const arrays = [new Float32Array(positions), new Float32Array(normals), new Uint16Array(indices)];
  const buffers = arrays.map((a) => Buffer.from(a.buffer));
  let offset = 0;
  const views = buffers.map((b) => {
    const view = { buffer: 0, byteOffset: offset, byteLength: b.length };
    offset += b.length;
    return view;
  });
  const url = (mime, bytes) => 'data:' + mime + ';base64,' + bytes.toString('base64');
  const materials = [
    { name: '太阳', emissiveFactor: [1, 0.48, 0.04] },
    {
      name: '地球',
      pbrMetallicRoughness: { baseColorFactor: [0.08, 0.48, 0.88, 1], metallicFactor: 0 },
    },
    {
      name: '赤道与地轴',
      pbrMetallicRoughness: { baseColorFactor: [0.98, 0.97, 0.69, 1], metallicFactor: 0 },
    },
  ];
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: '太阳', mesh: 0, scale: [0.31, 0.31, 0.31] },
      { name: '地球轨道', children: [2] },
      { name: '地轴倾角', children: [3, 4] },
      { name: '地球', mesh: 1, scale: [0.19, 0.19, 0.19], children: [5] },
      { name: '地轴', mesh: 2, scale: [0.009, 0.3, 0.009] },
      { name: '赤道', mesh: 2, scale: [1.015, 0.04, 1.015] },
    ],
    materials,
    meshes: materials.map((_, material) => ({
      primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material }],
    })),
    buffers: [{ uri: url('application/octet-stream', Buffer.concat(buffers)), byteLength: offset }],
    bufferViews: views,
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        type: 'VEC3',
        count: positions.length / 3,
        min: [-1, -1, -1],
        max: [1, 1, 1],
      },
      { bufferView: 1, componentType: 5126, type: 'VEC3', count: normals.length / 3 },
      { bufferView: 2, componentType: 5123, type: 'SCALAR', count: indices.length },
    ],
  };
  // Encode the assembled orbital offset in the mesh hierarchy so that the initial camera fits both bodies.
  gltf.nodes[1].translation = [0.9, 0, 0];
  const rest = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
  function track(path, name, motion) {
    return {
      path,
      name,
      motion,
      rest: rest(),
      open: rest(),
      seconds: 0.6,
      delay: 0,
      opacity: 1,
      pivot: [0, 0, 0],
      axis: 'y',
      period: 12,
      radius: [0.9, 0.75],
      center: [-0.9, 0, 0],
      facing: 'fixed',
      controls: {},
      keys: [],
    };
  }
  const orbit = track('0.1', '地球公转', 'orbit'),
    tilt = track('0.1.0', '地轴', 'none'),
    spin = track('0.1.0.0', '地球自转', 'spin');
  tilt.tilt = 23.4;
  tilt.controls.tilt = true;
  tilt.stepTilt = 0.1;
  tilt.tiltLabel = '地轴倾角（°）';
  spin.period = 2;
  return {
    version: 1,
    model: {
      name: '日地系统.gltf',
      url: url('model/gltf+json', Buffer.from(JSON.stringify(gltf))),
    },
    views: [{ id: 'home', name: '日地系统', pos: [1.6, 2.4, 4.5], target: [-0.34, 0, 0] }],
    advanced: {
      tracks: [orbit, tilt, spin],
      parents: {},
      length: 12,
      loop: true,
      autoplay: false,
      showTime: true,
      lights: {
        sky: '#e4eaf6',
        ambient: 0.14,
        sun: 0,
        sunColor: '#ffffff',
        direction: [1, 1, 1],
        point: 3,
        pointColor: '#fff4db',
        pointPos: [0, 0, 0],
        anchor: '0.0',
      },
    },
  };
}
