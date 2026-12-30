import { Quaternion } from 'three';

// The subset of Armature curves we can evaluate without a Python runtime.
// The phase map is in seconds. Positive monotone tangents prevent a reversal
// between strictly increasing keys, even with a very short release.
const vector = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
function fields(o, keys) {
  if (
    !o ||
    typeof o !== 'object' ||
    Array.isArray(o) ||
    Object.keys(o).some((k) => !keys.includes(k))
  )
    throw Error('Unexpected motion drive field');
}
const increasing = (a) => a.every((x, i) => !i || x > a[i - 1]);
function span(keys, t) {
  let lo = 0,
    hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (t < keys[mid]) hi = mid;
    else lo = mid;
  }
  return lo;
}
function hermite(a, b, out, into, dt, u) {
  return a + (b - a) * u * u * (3 - 2 * u) + dt * u * (1 - u) * ((1 - u) * out - u * into);
}
function mapping(warp, end) {
  if (
    !Array.isArray(warp) ||
    warp.length < 2 ||
    warp.length > 4096 ||
    !warp.every((w) => vector(w, 2))
  )
    throw Error('Expected motion timing pairs');
  const x = warp.map((p) => p[0]),
    y = warp.map((p) => p[1]);
  for (const a of [x, y])
    if (a[0] !== 0 || !increasing(a) || Math.abs(a.at(-1) - end) > 1e-6)
      throw Error('Motion timing must increase over the entire clip');
  const slopes = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
  const m = x.map((_, i) =>
    i === 0
      ? slopes[0]
      : i === x.length - 1
        ? slopes[i - 1]
        : 2 / (1 / slopes[i - 1] + 1 / slopes[i]),
  );
  return (t) => {
    const i = span(x, t),
      dt = x[i + 1] - x[i];
    return hermite(y[i], y[i + 1], m[i], m[i + 1], dt, Math.min(1, (t - x[i]) / dt));
  };
}

export function motionDrive(model, p, spec) {
  if (spec === undefined) return;
  fields(spec, ['format', 'source', 'clip', 'warp', 'channels']);
  const clip = model.info.clips[spec.clip];
  if (
    spec.format !== 'glb-to-2p5d/drive-1' ||
    spec.source !== model.info.sha256 ||
    !Number.isInteger(spec.clip) ||
    !clip ||
    !(p.clip === clip.index || p.clip === clip.name)
  )
    throw Error('Motion drive requires its exact GLB and clip');
  const map = mapping(spec.warp, clip.seconds);
  if (!Array.isArray(spec.channels) || !spec.channels.length || spec.channels.length > 1024)
    throw Error('Expected 1–1024 motion channels');
  const index = new Map([...model.nodeIndices].map(([node, i]) => [i, node]));
  const seen = new Set();
  const channels = spec.channels.map((c) => {
    fields(c, [
      'node',
      'kind',
      'timing',
      'q_mean_xyzw',
      'knot_times_s',
      'knot_values',
      'in_slopes',
      'out_slopes',
    ]);
    const {
      node,
      timing,
      q_mean_xyzw: q,
      knot_times_s: k,
      knot_values: v,
      in_slopes: ins,
      out_slopes: outs,
    } = c;
    const bone = index.get(node);
    if (
      !bone ||
      seen.has(node) ||
      !Number.isFinite(timing) ||
      timing < 0 ||
      timing > 1 ||
      c.kind !== 'hermite_bezier_so3' ||
      !vector(q, 4) ||
      Math.abs(Math.hypot(...q) - 1) > 1e-5 ||
      !Array.isArray(k) ||
      k.length < 2 ||
      k.length > 65536 ||
      !k.every(Number.isFinite) ||
      k[0] !== 0 ||
      !increasing(k) ||
      Math.abs(k.at(-1) - clip.seconds) > 1e-6 ||
      ![v, ins, outs].every(
        (a) => Array.isArray(a) && a.length === k.length && a.every((row) => vector(row, 3)),
      )
    )
      throw Error('Invalid or duplicate Armature rotation channel');
    seen.add(node);
    const base = new Quaternion().fromArray(q).normalize(),
      dq = new Quaternion();
    return (time, remapped) => {
      const t = Math.min(k.at(-1), time + (remapped - time) * timing),
        i = span(k, t);
      const dt = k[i + 1] - k[i],
        u = (t - k[i]) / dt;
      const [x, y, z] = v[i].map((a, j) =>
        hermite(a, v[i + 1][j], outs[i][j], ins[i + 1][j], dt, u),
      );
      const theta = Math.hypot(x, y, z);
      if (!Number.isFinite(theta)) throw Error('Non-finite Armature rotation');
      const factor = theta === 0 ? 0.5 : Math.sin(theta / 2) / theta;
      dq.set(x * factor, y * factor, z * factor, Math.cos(theta / 2));
      bone.quaternion.multiplyQuaternions(base, dq).normalize();
    };
  });
  return (time) => {
    const mapped = map(time);
    for (const channel of channels) channel(time, mapped);
    model.scene.updateMatrixWorld(true);
  };
}
