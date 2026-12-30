import { Matrix4, Quaternion, Vector3 } from 'three';
import { projectPoint, resolveSockets } from './bake.js';
import { timeline } from './model.js';
import { basis, directions } from './plan.js';

// Original model space is Y-up. Keep measurements in metres, independent of
// sheet centering, zoom, direction and paint. Only screen projections use origin.
const fields = new Map([
  ['plant', ['point', 'floorY', 'surface', 'travel']],
  ['grip', ['hand', 'handle']],
  ['gap', ['a', 'b']],
  ['shift', ['point', 'left', 'right']],
  ['span', ['base', 'tip']],
]);

function keys(o, allowed) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('Expected a checks object');
  for (const key of Object.keys(o))
    if (!allowed.includes(key)) throw Error('Unknown checks field ' + key);
}

function unique(name, taken) {
  if (typeof name !== 'string' || !name.trim() || taken.has(name))
    throw Error('Missing or duplicate marker or track name');
}

function bindingsFor(model, meshes, p, config) {
  keys(config, ['source', 'vertices', 'pins', 'tracks']);
  const { source, vertices = [], pins = [], tracks } = config;
  if (!Array.isArray(vertices) || !Array.isArray(pins) || vertices.length + pins.length > 64)
    throw Error('Expected up to 64 vertices and surface pins');
  if ((source !== undefined || vertices.length || pins.length) && source !== model.info.sha256)
    throw Error('Checks source mismatch. Supply the exact source SHA-256 from inspect');
  const markers = new Map(resolveSockets(model, p).map((s) => [s.name, s]));
  for (const v of vertices) {
    keys(v, ['name', 'part', 'index']);
    unique(v.name, markers);
    const mesh = Number.isInteger(v.part) && model.meshes[v.part];
    const slot = meshes.indexOf(mesh);
    if (
      slot < 0 ||
      !Number.isInteger(v.index) ||
      v.index < 0 ||
      v.index >= mesh.geometry.attributes.position.count
    )
      throw Error('Invalid vertex or omitted part for ' + v.name);
    markers.set(v.name, { slot, index: v.index });
  }
  for (const pin of pins) {
    keys(pin, ['name', 'part', 'triangle', 'weights']);
    const { name, part, triangle, weights } = pin;
    unique(name, markers);
    const mesh = Number.isInteger(part) && model.meshes[part];
    const slot = meshes.indexOf(mesh);
    const g = mesh?.geometry;
    if (
      slot < 0 ||
      !Number.isInteger(triangle) ||
      triangle < 0 ||
      3 * triangle + 2 >= (g.index?.count ?? g.attributes.position.count) ||
      !Array.isArray(weights) ||
      weights.length !== 3 ||
      !weights.every((w) => Number.isFinite(w) && w >= 0 && w <= 1) ||
      Math.abs(weights.reduce((a, b) => a + b, 0) - 1) > 1e-8
    )
      throw Error('Invalid surface pin or omitted part for ' + name);
    const corners = weights.map((_, i) => g.index?.array[3 * triangle + i] ?? 3 * triangle + i);
    markers.set(name, { slot, corners, weights });
  }
  if (!Array.isArray(tracks) || !tracks.length || tracks.length > 64)
    throw Error('Expected 1–64 tracks');
  const names = new Set();
  const used = new Map();
  const ranges = tracks.map((t) => {
    const extra = fields.get(t?.kind);
    if (!extra) throw Error('Unknown check kind');
    keys(t, ['kind', 'name', 'first', 'last', ...extra]);
    unique(t.name, names);
    names.add(t.name);
    const { first = 1, last = p.frames } = t;
    if (
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 1 ||
      last > p.frames ||
      last <= first
    )
      throw Error('Expected a window of at least two frames within the plan');
    const roles =
      t.kind === 'plant' ? ['point', ...(t.surface === undefined ? [] : ['surface'])] : extra;
    const ids = roles.map((role) => t[role]);
    if (new Set(ids).size !== ids.length) throw Error('Use distinct markers in ' + t.name);
    for (const role of roles) {
      const id = t[role];
      const binding = markers.get(id);
      if (!binding) throw Error('Missing marker for ' + role + ' in ' + t.name);
      const oriented = role === 'surface' || t.kind === 'grip';
      if (!binding.node && (oriented || t.kind === 'span'))
        throw Error(role + ' requires a node socket');
      if (oriented) binding.oriented = true;
      used.set(id, binding);
    }
    if (t.kind === 'plant') {
      if (t.floorY !== undefined && !Number.isFinite(t.floorY)) throw Error('Invalid floorY');
      const v = t.travel;
      if (
        v !== undefined &&
        (t.surface !== undefined ||
          !Array.isArray(v) ||
          v.length !== 3 ||
          !v.every(Number.isFinite))
      )
        throw Error('Use either a surface or a three-component travel velocity');
    }
    return { ...t, first, last };
  });
  return { used, ranges };
}

function pointAt({ node, offset, slot, index, corners, weights }, parts) {
  if (corners) {
    const result = new Vector3();
    for (const [i, id] of corners.entries())
      result.addScaledVector(new Vector3().fromArray(parts[slot].pos, id * 3), weights[i]);
    return result;
  }
  return node
    ? offset.clone().applyMatrix4(node.matrixWorld)
    : new Vector3().fromArray(parts[slot].pos, index * 3);
}

function orientation(node) {
  const m = node.matrixWorld;
  const rotation = new Matrix4().extractRotation(m);
  // Quaternion comparisons require an orthonormal, right-handed basis.
  if (!(Math.abs(rotation.determinant() - 1) < 1e-8))
    throw Error('Surface and grip frames cannot be reflected, collapsed or sheared');
  return new Quaternion().setFromRotationMatrix(rotation).normalize();
}

function related(a, b) {
  for (let n = a; n; n = n.parent) if (n === b) return true;
  return false;
}

const xz = (v) => Math.hypot(v.x, v.z);
function measurePlant(t, frames) {
  const v = new Vector3(...(t.travel ?? [0, 0, 0]));
  let anchor,
    previous,
    travelled = 0;
  return frames.map(({ points, time }) => {
    const pos = points.get(t.point).pos.clone();
    const deck = points.get(t.surface);
    if (deck) pos.sub(deck.pos).applyQuaternion(deck.q.clone().invert());
    else pos.addScaledVector(v, time - frames[0].time);
    anchor ??= pos;
    if (previous) travelled += xz(pos.clone().sub(previous));
    previous = pos;
    return {
      relative: pos.toArray(),
      drift: xz(pos.clone().sub(anchor)),
      height: pos.y - (t.floorY ?? 0),
      path: travelled,
    };
  });
}

function measureGrip(t, frames) {
  let anchor, rotation;
  return frames.map(({ points }) => {
    const hand = points.get(t.hand),
      handle = points.get(t.handle);
    const inverse = hand.q.clone().invert();
    const pos = handle.pos.clone().sub(hand.pos).applyQuaternion(inverse);
    const q = inverse.multiply(handle.q).normalize();
    anchor ??= pos;
    rotation ??= q;
    return {
      relative: pos.toArray(),
      gap: pos.length(),
      drift: pos.distanceTo(anchor),
      degrees: (rotation.angleTo(q) * 180) / Math.PI,
    };
  });
}

function distances(a, b) {
  return a.screen.map(([x, y], col) => Math.hypot(x - b.screen[col][0], y - b.screen[col][1]));
}

function measureGap(t, frames) {
  let start;
  return frames.map(({ points }) => {
    const a = points.get(t.a),
      b = points.get(t.b);
    const gap = a.pos.distanceTo(b.pos);
    start ??= gap;
    return { gap, change: gap - start, pixels: distances(a, b) };
  });
}

function measureShift(t, frames) {
  return frames.map(({ points }) => {
    const left = points.get(t.left).pos;
    const line = points.get(t.right).pos.clone().sub(left).setY(0);
    const offset = points.get(t.point).pos.clone().sub(left).setY(0);
    const width = line.length();
    if (width < 1e-8) return { width, fraction: null, offAxis: null };
    const fraction = line.dot(offset) / (width * width);
    return { width, fraction, offAxis: offset.addScaledVector(line, -fraction).length() };
  });
}

// Estimate source travel between selected drawings, even when the artist
// revisits or holds an earlier pose. Share each mixer seek across all tips.
const subdivisions = 8;
function traceTips(model, p, frames, used, ranges, views) {
  const spans = ranges.filter((t) => t.kind === 'span');
  if (!spans.length) return;
  const clock = timeline(model, p);
  try {
    for (let i = 1; i < frames.length; i++) {
      const tips = new Set(spans.filter((t) => t.first <= i && t.last > i).map((t) => t.tip));
      if (!tips.size) continue;
      const before = frames[i - 1],
        after = frames[i];
      const previous = new Map();
      for (const tip of tips) {
        previous.set(tip, before.points.get(tip).pos);
        after.points.get(tip).arc = { metres: 0, via: [] };
      }
      for (let step = 1; step <= subdivisions; step++) {
        const end = step === subdivisions;
        if (!end) clock.pose(before.at + ((after.at - before.at) * step) / subdivisions);
        for (const tip of tips) {
          const { arc, pos } = after.points.get(tip);
          const raw = end ? null : pointAt(used.get(tip));
          const current = end ? pos : raw.clone().multiplyScalar(p.scale);
          arc.metres += current.distanceTo(previous.get(tip));
          if (!end) arc.via.push(views.map((b) => projectPoint(raw, p, b).slice(0, 2)));
          previous.set(tip, current);
        }
      }
    }
  } finally {
    clock.dispose?.();
  }
}

function measureSpan(t, frames) {
  return frames.map(({ points }, i) => {
    const base = points.get(t.base),
      tip = points.get(t.tip);
    return {
      length: tip.pos.distanceTo(base.pos),
      pixels: distances(tip, base),
      chord: i ? tip.pos.distanceTo(frames[i - 1].points.get(t.tip).pos) : null,
      arc: i ? tip.arc.metres : null,
    };
  });
}

export function motionChecks(model, meshes, p, config) {
  const { used, ranges } = bindingsFor(model, meshes, p, config);
  const views = directions.map((_, i) => basis(p, i));
  const frames = [];
  return {
    capture(parts) {
      const points = new Map();
      for (const [name, binding] of used) {
        const raw = pointAt(binding, parts);
        points.set(name, {
          screen: views.map((b) => projectPoint(raw, p, b).slice(0, 2)),
          pos: raw.multiplyScalar(p.scale),
          q: binding.oriented ? orientation(binding.node) : undefined,
        });
      }
      frames.push({ points });
    },
    finish(animation) {
      frames.forEach((f, i) => {
        f.time = animation.times[i];
        f.at = (animation.sourceTimes ?? animation.times)[i];
      });
      traceTips(model, p, frames, used, ranges, views);
      const tracks = ranges.map((t) => {
        const window = frames.slice(t.first - 1, t.last);
        if (t.kind === 'grip') {
          const a = used.get(t.hand).node,
            b = used.get(t.handle).node;
          return { ...t, linked: related(a, b) || related(b, a), samples: measureGrip(t, window) };
        }
        const measure = {
          plant: measurePlant,
          gap: measureGap,
          shift: measureShift,
          span: measureSpan,
        }[t.kind];
        return { ...t, samples: measure(t, window) };
      });
      return {
        vertices: config.vertices ?? [],
        pins: config.pins ?? [],
        directions,
        subdivisions,
        tracks,
        frames: frames.map(({ points }) =>
          Object.fromEntries(
            Array.from(points, ([name, { pos, screen, arc }]) => [
              name,
              {
                xyz: pos.toArray(),
                screen,
                ...(arc && { via: arc.via }),
              },
            ]),
          ),
        ),
      };
    },
  };
}
