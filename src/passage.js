import { Euler, Quaternion, Vector3 } from 'three';
import { hash, loadModel, timeline } from './model.js';
import { plan } from './plan.js';
import { clipWriter } from './clip-writer.js';
import { contacts } from './plant.js';
import { checkId } from './recipe.js';
import { readFile, stat, writeFile } from 'node:fs/promises';

export function fields(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj))
    throw Error('Expected an object in the passage');
  for (const k of Object.keys(obj))
    if (!keys.includes(k)) throw Error('Unknown passage field ' + k);
}
const xyz = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
function spin(v) {
  if (!xyz(v) || v.some((x) => Math.abs(x) > 180))
    throw Error('Use local XYZ angles in degrees within ±180');
  return new Quaternion().setFromEuler(new Euler(...v.map((x) => (x * Math.PI) / 180)));
}

// Cubic Hermite with time-aware tangents, including antipodal quaternion
// alignment. Explicit stops and repeated values settle without overshoot.
function curve(rows, values, rotation) {
  if (rotation)
    for (let i = 1; i < values.length; i++)
      if (values[i].dot(values[i - 1]) < 0) values[i].fromArray(values[i].toArray().map((n) => -n));
  const points = values.map((v) => v.toArray());
  const slopes = points.map((p, i) =>
    p.map((v, j) => {
      if (i === 0 || i === rows.length - 1 || rows[i].stop) return 0;
      const a = (v - points[i - 1][j]) / (rows[i].ms - rows[i - 1].ms);
      const b = (points[i + 1][j] - v) / (rows[i + 1].ms - rows[i].ms);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }),
  );
  return (out, i, ms) => {
    const dt = rows[i + 1].ms - rows[i].ms,
      u = (ms - rows[i].ms) / dt,
      t = u * u * (3 - 2 * u);
    const a = points[i],
      b = points[i + 1];
    out.fromArray(
      a.map(
        (v, j) =>
          v + (b[j] - v) * t + dt * u * (1 - u) * ((1 - u) * slopes[i][j] - u * slopes[i + 1][j]),
      ),
    );
    if (rotation) out.normalize();
  };
}
function rig(model, g) {
  const names = new Map(),
    byIndex = new Map();
  for (const [node, i] of model.nodeIndices) {
    const name = g.nodes[i].name;
    if (name) names.set(name, names.has(name) ? null : node);
    byIndex.set(i, node);
  }
  function find(name) {
    const node = names.get(name);
    if (!node || typeof name !== 'string' || g.nodes[model.nodeIndices.get(node)].matrix)
      throw Error('Choose a unique named TRS node for ' + name);
    return node;
  }
  const rest = Array.from(model.nodeIndices.keys(), (n) => [
    n,
    n.position.clone(),
    n.quaternion.clone(),
    n.scale.clone(),
  ]);
  const reset = () => {
    for (const [n, p, q, s] of rest) {
      n.position.copy(p);
      n.quaternion.copy(q);
      n.scale.copy(s);
    }
    model.scene.updateMatrixWorld(true);
  };
  const mapTurns = (turn = {}) => {
    if (!turn || typeof turn !== 'object' || Array.isArray(turn))
      throw Error('Expected a node rotation map');
    return Object.entries(turn).map(([name, v]) => [find(name), spin(v)]);
  };
  return { find, byIndex, reset, mapTurns };
}
function posesOf(model, g, rig, poses) {
  if (
    !poses ||
    typeof poses !== 'object' ||
    Array.isArray(poses) ||
    Object.keys(poses).length > 512
  )
    throw Error('Expected a bank of up to 512 poses');
  const bank = new Map();
  for (const [name, p] of Object.entries(poses)) {
    fields(p, ['clip', 'at', 'turn']);
    const matches = model.info.clips.filter((c) => c.name === p.clip || c.index === p.clip);
    if (
      matches.length !== 1 ||
      !Number.isFinite(p.at) ||
      p.at < 0 ||
      Math.fround(p.at) > matches[0].seconds
    )
      throw Error('Check clip or time for pose ' + name);
    const { index, seconds } = matches[0];
    const turns = rig.mapTurns(p.turn);
    const targets = g.animations[index].channels.map(({ target }) => {
      const obj = rig.byIndex.get(target.node);
      if (!obj || !['rotation', 'translation'].includes(target.path) || g.nodes[target.node].matrix)
        throw Error('Passages use rotation and translation channels in the active scene');
      return obj;
    });
    const clock = timeline(model, plan({ clip: index, exactRotations: true }));
    try {
      clock.pose(Math.min(p.at, seconds));
      for (const [n, q] of turns) n.quaternion.multiply(q).normalize();
      const body = new Map();
      for (const n of new Set([...targets, ...turns.map(([n]) => n)]))
        body.set(n, { position: n.position.clone(), quaternion: n.quaternion.clone().normalize() });
      bank.set(name, body);
    } finally {
      clock.dispose();
      rig.reset();
    }
  }
  return bank;
}
function prepare(model, rig, bank, take, duration, root) {
  fields(take, ['person', 'style', 'keys', 'legs', 'note']);
  const { person, style, keys, legs = [] } = take;
  if (
    typeof person !== 'string' ||
    typeof style !== 'string' ||
    (take.note !== undefined && typeof take.note !== 'string')
  )
    throw Error('Invalid person, style or note');
  checkId('cast/' + person + '/' + style);
  if (!Array.isArray(legs) || legs.length > 8) throw Error('Expected up to eight supports');
  const locked = new Set();
  const feet = legs.map((l) => {
    fields(l, ['upper', 'lower', 'foot', 'pole', 'at', 'turn', 'steps', 'sole']);
    const leg = contacts(l, rig.find, duration);
    for (const j of leg.joints) {
      if (locked.has(j) || j === root) throw Error('Overlapping leg chains');
      locked.add(j);
    }
    return leg;
  });
  if (
    !Array.isArray(keys) ||
    keys.length < 2 ||
    keys.length > 2048 ||
    keys[0]?.ms !== 0 ||
    keys.at(-1)?.ms !== duration
  )
    throw Error('Cover the complete passage with 2–2048 keys');
  const actors = new Set(root ? [root] : []);
  const frames = keys.map((k, i) => {
    fields(k, ['ms', 'pose', 'position', 'turn', 'stop']);
    if (
      !Number.isInteger(k.ms) ||
      (i && k.ms <= keys[i - 1].ms) ||
      !bank.has(k.pose) ||
      (k.stop !== undefined && typeof k.stop !== 'boolean') ||
      (k.position !== undefined && (!root || !xyz(k.position)))
    )
      throw Error('Invalid or unordered passage key ' + i);
    const pose = new Map(bank.get(k.pose));
    const turns = rig.mapTurns(k.turn);
    for (const [n, q] of turns) {
      if (locked.has(n)) throw Error('Leg solver owns ' + n.name);
      const src = pose.get(n) ?? n;
      pose.set(n, {
        position: src.position,
        quaternion: src.quaternion.clone().multiply(q).normalize(),
      });
    }
    for (const n of pose.keys()) actors.add(n);
    return pose;
  });
  const tracks = [];
  for (const n of new Set([...actors, ...locked])) {
    for (const property of ['position', 'quaternion']) {
      const rot = property === 'quaternion';
      const values = frames.map((f, i) =>
        !rot && n === root && keys[i].position
          ? new Vector3(...keys[i].position)
          : (f.get(n) ?? n)[property].clone(),
      );
      if (!rot && locked.has(n) && values.some((v) => v.distanceTo(n.position) > 1e-6))
        throw Error('Animated leg lengths are unsupported');
      const solved = rot && locked.has(n);
      if (
        !solved &&
        values.every((v) =>
          rot ? v.angleTo(n.quaternion) < 1e-7 : v.distanceTo(n.position) < 1e-8,
        )
      )
        continue;
      tracks.push({
        node: model.nodeIndices.get(n),
        path: rot ? 'rotation' : 'translation',
        values: [],
        out: n[property],
        interpolate: solved ? null : curve(keys, values, rot),
      });
    }
  }
  if (!tracks.length) throw Error('Passage has no animation channels');
  return { tracks, feet };
}

export async function compose(source, score, file) {
  fields(score, [
    'source',
    'root',
    'durationMs',
    'rate',
    'poses',
    'takes',
    'fps',
    'plan',
    'views',
    'chapters',
    'title',
    'loop',
  ]);
  if (score.loop !== undefined && typeof score.loop !== 'boolean')
    throw Error('Expected a boolean loop flag');
  const { durationMs: duration, rate = 120, takes } = score;
  if (
    !Number.isInteger(duration) ||
    duration < 100 ||
    duration > 60000 ||
    !Number.isInteger(rate) ||
    rate < 24 ||
    rate > 240 ||
    !Array.isArray(takes) ||
    !takes.length ||
    takes.length > 16 ||
    takes.length * rate * duration > 100000000
  )
    throw Error('Check duration, sample rate or take count');
  if ((await stat(source)).size > 256 * 1024 ** 2) throw Error('GLB exceeds 256 MiB');
  const bytes = await readFile(source);
  if (score.source !== hash(bytes)) throw Error('Passage source SHA-256 mismatch');
  const model = await loadModel(source);
  if (model.info.sha256 !== score.source) throw Error('Source changed during load');
  const writer = clipWriter(bytes),
    g = writer.json;
  const rigging = rig(model, g),
    root = score.root === undefined ? null : rigging.find(score.root);
  const bank = posesOf(model, g, rigging, score.poses);
  const names = new Set(),
    records = [];
  for (const take of takes) {
    const { tracks, feet } = prepare(model, rigging, bank, take, duration, root);
    const name = take.person + ' - ' + take.style;
    if (names.has(name)) throw Error('Duplicate person / style pair');
    names.add(name);
    const steps = Math.ceil((rate * duration) / 1000);
    const times = new Set(take.keys.map((k) => Math.fround(k.ms / 1000)));
    for (let i = 0; i <= steps; i++) times.add(Math.fround((i * duration) / (steps * 1000)));
    for (const l of take.legs ?? [])
      for (const s of l.steps ?? [])
        for (const t of [s.from, s.to]) times.add(Math.fround(t / 1000));
    const seconds = [...times].sort((a, b) => a - b);
    let i = 0;
    for (const at of seconds) {
      const ms = Math.min(duration, at * 1000);
      while (i + 2 < take.keys.length && ms > take.keys[i + 1].ms) i++;
      for (const track of tracks) track.interpolate?.(track.out, i, ms);
      model.scene.updateMatrixWorld(true);
      for (const leg of feet) leg.solve(ms);
      for (const { values, out, path } of tracks) {
        const j = values.length - 4;
        const flip =
          path === 'rotation' &&
          j >= 0 &&
          out.x * values[j] +
            out.y * values[j + 1] +
            out.z * values[j + 2] +
            out.w * values[j + 3] <
            0;
        values.push(...out.toArray().map((x) => (flip ? -x : x)));
      }
    }
    if (score.loop)
      for (const { node, path, values } of tracks) {
        const rotation = path === 'rotation',
          n = rotation ? 4 : 3;
        const a = values.slice(0, n),
          b = values.slice(-n);
        const sign = rotation && a.reduce((d, x, i) => d + x * b[i], 0) < 0 ? -1 : 1;
        if (a.some((v, i) => Math.abs(v - b[i] * sign) > 1e-6))
          throw Error(name + ' loop would jump at ' + (g.nodes[node].name ?? node) + ' ' + path);
      }
    writer.add(null, name, seconds, tracks);
    records.push({
      name,
      seconds,
      feet: feet.map(({ name, end, target, floor }) => ({
        name,
        index: model.nodeIndices.get(end),
        target,
        floor,
      })),
    });
    rigging.reset();
  }
  await writeFile(file, writer.finish());
  const replay = await loadModel(file);
  const indexMap = new Map([...replay.nodeIndices].map(([n, i]) => [i, n]));
  const clips = records.map(({ name, seconds, feet }, clip) => {
    const clock = timeline(replay, plan({ clip, frames: 2 }));
    let planted = 0,
      maxMm = 0,
      maxDegrees = 0;
    let soleSamples = 0,
      maxPenetrationMm = 0,
      maxFloatingMm = 0;
    if (clock.name !== name || clock.duration !== Math.fround(duration / 1000))
      throw Error('Missing passage after reload');
    try {
      if (feet.length)
        for (let i = 0; i < 2 * seconds.length - 1; i++) {
          const at = (seconds[Math.floor(i / 2)] + seconds[Math.ceil(i / 2)]) / 2;
          clock.pose(at);
          for (const f of feet) {
            const { position, rotation, planted: down } = f.target(at * 1000);
            const node = indexMap.get(f.index);
            if (f.floor) {
              let low = Infinity;
              for (const point of f.floor.points) {
                const y = point.clone().applyMatrix4(node.matrixWorld).y;
                low = Math.min(low, (y - f.floor.y) * 1000);
                soleSamples++;
              }
              maxPenetrationMm = Math.max(maxPenetrationMm, -low);
              if (down) maxFloatingMm = Math.max(maxFloatingMm, low);
              if (
                !Number.isFinite(low) ||
                low < -f.floor.toleranceMm ||
                (down && low > f.floor.toleranceMm)
              )
                throw Error(
                  name +
                    ' ' +
                    f.name +
                    ' sole at ' +
                    (at * 1000).toFixed(2) +
                    ' ms is ' +
                    low.toFixed(3) +
                    ' mm from floor',
                );
            }
            if (!down) continue;
            maxMm = Math.max(
              maxMm,
              node.getWorldPosition(new Vector3()).distanceTo(position) * 1000,
            );
            maxDegrees = Math.max(
              maxDegrees,
              (node.getWorldQuaternion(new Quaternion()).normalize().angleTo(rotation) * 180) /
                Math.PI,
            );
            planted++;
          }
        }
    } finally {
      clock.dispose();
    }
    return {
      clip,
      name,
      keys: seconds.length,
      planted,
      maxMm,
      maxDegrees,
      ...(soleSamples && { soleSamples, maxPenetrationMm, maxFloatingMm }),
    };
  });
  return { source: score.source, output: replay.info.sha256, rate, durationMs: duration, clips };
}
