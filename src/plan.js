export const directions = [
  'front',
  'front_left',
  'left',
  'back_left',
  'back',
  'back_right',
  'right',
  'front_right',
];
const defaults = {
  size: 96,
  pivot: [48, 84],
  origin: [0, 0, 0],
  scale: 1,
  elevation: 35,
  front: 0,
  cameraYaw: 45,
  pixelsPerMeter: 64 / (1.75 * Math.cos((35 * Math.PI) / 180)),
  samples: 3,
  frames: 1,
  loop: false,
  clip: undefined,
  edge: 'coverage',
  sockets: [],
};

export function plan(input = {}) {
  if (typeof input !== 'object' || !input || Array.isArray(input))
    throw Error('Plan must be an object');
  for (const key of Object.keys(input))
    if (!Object.hasOwn(defaults, key)) throw Error('Unknown plan key: ' + key);
  const p = { ...defaults, ...input };
  if ('size' in input && !('pivot' in input))
    p.pivot = [Math.round(p.size / 2), Math.round((p.size * 7) / 8)];
  for (const [key, lo, hi] of [
    ['size', 16, 512],
    ['samples', 1, 4],
    ['frames', 1, 64],
    ['elevation', 0, 90],
    ['front', -360, 360],
    ['cameraYaw', -360, 360],
    ['scale', 1e-6, 1e6],
    ['pixelsPerMeter', 0.01, 1e5],
  ]) {
    if (
      !Number.isFinite(p[key]) ||
      p[key] < lo ||
      p[key] > hi ||
      (['size', 'samples', 'frames'].includes(key) && !Number.isInteger(p[key]))
    )
      throw Error('Invalid ' + key);
  }
  for (const [key, n] of [
    ['origin', 3],
    ['pivot', 2],
  ]) {
    if (!Array.isArray(p[key]) || p[key].length !== n || !p[key].every(Number.isFinite))
      throw Error('Invalid ' + key);
  }
  if (!p.pivot.every((x) => Number.isInteger(x) && x >= 0 && x <= p.size))
    throw Error('Set an integer pivot in the tile');
  if (typeof p.loop !== 'boolean' || !['coverage', 'cutout'].includes(p.edge))
    throw Error('Invalid loop or edge mode');
  if (p.clip !== undefined && !(Number.isInteger(p.clip) || typeof p.clip === 'string'))
    throw Error('Invalid clip');
  if (p.frames * p.size * p.size * 8 > 8388608)
    throw Error('Sheet exceeds 8 megapixels. Reduce size or frames.');
  if (!Array.isArray(p.sockets) || p.sockets.length > 64) throw Error('Invalid sockets');
  const names = new Set();
  for (const s of p.sockets) {
    if (
      !s ||
      typeof s.node !== 'string' ||
      !s.node.trim() ||
      typeof s.name !== 'string' ||
      !s.name.trim() ||
      names.has(s.name) ||
      Object.keys(s).some((k) => !['node', 'name', 'offset'].includes(k)) ||
      (s.offset !== undefined &&
        (!Array.isArray(s.offset) || s.offset.length !== 3 || !s.offset.every(Number.isFinite)))
    )
      throw Error('Invalid or duplicate socket');
    names.add(s.name);
  }
  return p;
}

export function basis(p, i) {
  // Camera relative to the model. Rotating the subject instead gives the same basis.
  const phi = ((p.front + i * 45) * Math.PI) / 180,
    elev = (p.elevation * Math.PI) / 180;
  const s = Math.sin(phi),
    c = Math.cos(phi),
    u = Math.sin(elev),
    v = Math.cos(elev);
  return { right: [c, 0, -s], up: [-u * s, v, -u * c], toward: [v * s, u, v * c] };
}

export function project(part, p, i, measure) {
  const { right: r, up: u, toward: t } = basis(p, i);
  const [ox, oy, oz] = p.origin;
  const xy = p.samples * p.pixelsPerMeter;
  const coords = new Float64Array(part.pos.length);
  const ns = new Float32Array(part.normal.length);
  for (let j = 0; j < part.pos.length; j += 3) {
    const x = (part.pos[j] - ox) * p.scale,
      y = (part.pos[j + 1] - oy) * p.scale,
      z = (part.pos[j + 2] - oz) * p.scale;
    const px = p.samples * p.pivot[0] + xy * (x * r[0] + z * r[2]);
    const py = p.samples * p.pivot[1] - xy * (x * u[0] + y * u[1] + z * u[2]);
    const d = x * t[0] + y * t[1] + z * t[2];
    if (px < 0 || py < 0 || px > p.size * p.samples || py > p.size * p.samples)
      throw Error(
        'Clipping in ' +
          directions[i] +
          '. Adjust origin, pivot, scale or tile size. No per-view fitting.',
      );
    coords[j] = px;
    coords[j + 1] = py;
    coords[j + 2] = d;
    measure.min = Math.min(measure.min, d);
    measure.max = Math.max(measure.max, d);
    const a = part.normal[j],
      b = part.normal[j + 1],
      c = part.normal[j + 2];
    ns[j] = r[0] * a + r[2] * c;
    ns[j + 1] = u[0] * a + u[1] * b + u[2] * c;
    ns[j + 2] = t[0] * a + t[1] * b + t[2] * c;
  }
  return { coords, ns };
}
