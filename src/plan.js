import { visitCells } from './cells.js';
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
  poses: undefined,
  normalMaps: undefined,
  exactRotations: undefined,
  lighting: undefined,
  paint: undefined,
  morphs: undefined,
  omitTransmission: undefined,
  edge: 'coverage',
  sockets: [],
};

function checkMorphs(morphs) {
  if (morphs === undefined) return;
  if (!Array.isArray(morphs) || morphs.length > 128)
    throw Error('Expected up to 128 morph controls');
  const seen = new Set();
  for (const m of morphs) {
    if (
      !m ||
      typeof m.mesh !== 'string' ||
      !m.mesh.trim() ||
      typeof m.target !== 'string' ||
      !m.target.trim() ||
      !Number.isFinite(m.weight) ||
      m.weight < 0 ||
      m.weight > 1 ||
      Object.keys(m).some((k) => !['mesh', 'target', 'weight'].includes(k))
    )
      throw Error('Morph controls need mesh, target and weight in [0,1]');
    const key = JSON.stringify([m.mesh, m.target]);
    if (seen.has(key)) throw Error('Duplicate morph control');
    seen.add(key);
  }
}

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
  if (p.normalMaps !== undefined && typeof p.normalMaps !== 'boolean')
    throw Error('normalMaps must be a boolean');
  if (p.exactRotations !== undefined && typeof p.exactRotations !== 'boolean')
    throw Error('exactRotations must be a boolean');
  if (p.lighting !== undefined) {
    const l = p.lighting;
    if (
      !l ||
      typeof l !== 'object' ||
      Array.isArray(l) ||
      Object.keys(l).some((k) => !['direction', 'key', 'fill', 'ev'].includes(k))
    )
      throw Error('Invalid lighting settings');
    for (const [field, min, max] of [
      ['key', 0, 4],
      ['fill', 0, 2],
      ['ev', -5, 5],
    ]) {
      if (field in l && (!Number.isFinite(l[field]) || l[field] < min || l[field] > max))
        throw Error('Invalid lighting ' + field);
    }
    if (
      'direction' in l &&
      (!Array.isArray(l.direction) ||
        l.direction.length !== 3 ||
        !l.direction.every(Number.isFinite) ||
        !(Math.hypot(...l.direction) > 1e-8) ||
        !Number.isFinite(Math.hypot(...l.direction)))
    )
      throw Error('Expected a nonzero light direction');
  }
  if (p.poses !== undefined) {
    if (
      p.clip === undefined ||
      !Array.isArray(p.poses) ||
      p.poses.length < 2 ||
      p.poses.length > 64 ||
      ('frames' in input && p.frames !== p.poses.length)
    )
      throw Error('Select a clip and 2–64 poses, one per frame');
    for (const pose of p.poses) {
      if (
        !pose ||
        !Number.isFinite(pose.at) ||
        pose.at < 0 ||
        !Number.isInteger(pose.holdMs) ||
        pose.holdMs < 1 ||
        pose.holdMs > 65535 ||
        Object.keys(pose).some((k) => !['at', 'holdMs', 'morphs'].includes(k))
      )
        throw Error('Each pose needs at in source seconds and holdMs in 1–65535');
      checkMorphs(pose.morphs);
    }
    p.frames = p.poses.length;
  }
  if (p.frames * p.size * p.size * 8 > 8388608)
    throw Error('Sheet exceeds 8 megapixels. Reduce size or frames.');
  checkMorphs(p.morphs);
  const omit = p.omitTransmission;
  if (
    omit !== undefined &&
    (!Array.isArray(omit) ||
      omit.length !== new Set(omit).size ||
      omit.some((id) => !Number.isSafeInteger(id) || id < 0))
  )
    throw Error('omitTransmission requires unique material indices');
  if (p.paint !== undefined) {
    const edit = p.paint;
    if (!edit || typeof edit.base !== 'string' || !/^[a-f0-9]{64}$/.test(edit.base))
      throw Error('Invalid paint signature');
    if (edit.cells !== undefined) visitCells(edit, p, directions);
    else {
      if (
        !Array.isArray(edit.pixels) ||
        edit.pixels.length < 1 ||
        edit.pixels.length > 65536 ||
        Object.keys(edit).some((k) => !['base', 'pixels'].includes(k))
      )
        throw Error('Invalid paint. Use the paint command with the clean pack.');
      const seen = new Set();
      for (const pixel of edit.pixels) {
        if (!Array.isArray(pixel) || pixel.length !== 3) throw Error('Invalid paint pixel');
        const [x, y, rgb] = pixel,
          width = p.size * directions.length;
        if (
          !Number.isInteger(x) ||
          x < 0 ||
          x >= width ||
          !Number.isInteger(y) ||
          y < 0 ||
          y >= p.frames * p.size ||
          typeof rgb !== 'string' ||
          !/^[a-f0-9]{6}$/.test(rgb) ||
          seen.has(y * width + x)
        )
          throw Error('Invalid or duplicate paint pixel');
        seen.add(y * width + x);
      }
    }
  }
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

// Use the same playback clock for the baker and for independent pack verification.
export function timing(p, seconds) {
  if (!p.poses)
    return {
      duration: seconds,
      times: Array.from(
        { length: p.frames },
        (_, i) => (seconds * i) / Math.max(1, p.loop ? p.frames : p.frames - 1),
      ),
    };
  const times = [],
    sourceTimes = [];
  let ms = 0;
  for (const { at, holdMs } of p.poses) {
    // Clip durations come from float32 keys. Allow a decimal endpoint to round to the same key.
    if (at > seconds && Math.fround(at) !== Math.fround(seconds))
      throw Error('Pose exceeds clip duration of ' + seconds + ' seconds');
    times.push(ms / 1000);
    sourceTimes.push(Math.min(at, seconds));
    ms += holdMs;
  }
  return { duration: ms / 1000, times, sourceTimes };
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
  const ts = p.normalMaps && part.tangent ? new Float32Array(part.tangent.length) : null;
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
  if (ts) {
    for (let j = 0; j < ts.length; j += 4) {
      const x = part.tangent[j],
        y = part.tangent[j + 1],
        z = part.tangent[j + 2];
      ts[j] = r[0] * x + r[2] * z;
      ts[j + 1] = u[0] * x + u[1] * y + u[2] * z;
      ts[j + 2] = t[0] * x + t[1] * y + t[2] * z;
      ts[j + 3] = part.tangent[j + 3];
    }
  }
  return { coords, ns, ts };
}
