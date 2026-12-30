import { Euler, Quaternion, Vector3 } from 'three';
import { checkId } from './recipe.js';
import { plan, timing } from './plan.js';

function fields(obj, allowed) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Expected a score object');
  for (const key of Object.keys(obj))
    if (!allowed.includes(key)) throw Error('Unknown score field ' + key);
}

function short(value) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Expected nonempty score text');
  return value;
}

function numbers(v) {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    throw Error('Expected three finite numbers');
  return v;
}

function rotation(degrees) {
  const angles = numbers(degrees).map((d) => (d * Math.PI) / 180);
  if (angles.some((x) => Math.abs(x) > Math.PI))
    throw Error('Use local XYZ angles within ±180 degrees');
  return new Quaternion().setFromEuler(new Euler(...angles, 'XYZ')).normalize();
}

function unique(entries) {
  if (!Array.isArray(entries) || !entries.length || entries.length > 64)
    throw Error('Use 1–64 score entries');
  const ids = new Set();
  for (const entry of entries) {
    const id = short(entry?.id);
    checkId('role/' + id + '/main');
    if (ids.has(id)) throw Error('Duplicate score ID ' + id);
    ids.add(id);
  }
  return ids;
}

function ancestor(parent, child) {
  for (let n = child; n; n = n.parent) if (n === parent) return true;
  return false;
}

function mount(value = {}) {
  fields(value, ['offset', 'degrees']);
  return {
    offset: new Vector3(...numbers(value.offset ?? [0, 0, 0])),
    q: rotation(value.degrees ?? [0, 0, 0]),
  };
}

function attachment(config, find, keep, model) {
  if (config === undefined) return null;
  fields(config, [
    'node',
    'hand',
    'palm',
    'handle',
    'maxGapMm',
    'maxAngleDeg',
    'refine',
    'mounted',
  ]);
  if (config.mounted !== undefined && typeof config.mounted !== 'boolean')
    throw Error('Expected a boolean mounted flag');
  if (
    config.refine !== undefined &&
    (!Number.isInteger(config.refine) ||
      config.refine < 0 ||
      config.refine > 6 ||
      (config.maxGapMm === undefined && config.maxAngleDeg === undefined))
  )
    throw Error('Use 0–6 refinement rounds and specify a grip limit');
  const prop = find(config.node),
    hand = find(config.hand);
  if (ancestor(hand, prop) || ancestor(prop, hand))
    throw Error('Use a separate prop outside the hand hierarchy');
  if (
    keep.some((n) => ancestor(prop, n)) ||
    model.meshes.some((m) => m.skeleton?.bones.some((b) => ancestor(prop, b)))
  )
    throw Error('Prop cannot drive a protected node or skin joint');
  const parts = model.meshes.filter((mesh) => ancestor(prop, mesh));
  if (
    !parts.length ||
    parts.some((mesh) => mesh.isSkinnedMesh || mesh.geometry.morphAttributes.position?.length)
  )
    throw Error('The prop needs rigid mesh geometry. Check the selected node.');
  for (const key of ['maxGapMm', 'maxAngleDeg']) {
    if (config[key] !== undefined && (!Number.isFinite(config[key]) || config[key] < 0))
      throw Error('Expected a nonnegative grip limit');
  }
  return { prop, hand, palm: mount(config.palm), handle: mount(config.handle) };
}

export function compileScore(score, model, g) {
  fields(score, [
    'source',
    'rate',
    'protect',
    'prop',
    'actions',
    'actors',
    'plan',
    'spriteMotion',
    'match',
  ]);
  if (score.source !== model.info.sha256)
    throw Error('Score requires the exact source SHA-256 from inspect');
  const { rate = 120, protect = [], actors, actions, plan: shared = {} } = score;
  if (!Number.isInteger(rate) || rate < 1 || rate > 240)
    throw Error('Expected rate from 1 to 240 Hz');
  plan(shared);
  if (['clip', 'poses', 'frames', 'paint', 'loop', 'exactRotations'].some((k) => k in shared))
    throw Error('Use shared framing and unpainted takes');
  if (score.spriteMotion !== undefined && typeof score.spriteMotion !== 'boolean')
    throw Error('Expected boolean spriteMotion');
  const find = (name) => {
    short(name);
    const matches = Array.from(model.nodeIndices).filter(([, i]) => g.nodes[i]?.name === name);
    if (matches.length !== 1) throw Error('Expected one authored node named ' + name);
    const [node, index] = matches[0];
    if (g.nodes[index].matrix) throw Error('Export TRS instead of a matrix for ' + name);
    return node;
  };
  if (!Array.isArray(protect)) throw Error('Expected an array of protected nodes');
  const keep = protect.map(find);
  const grip = attachment(score.prop, find, keep, model);
  const propChildren = new Set();
  if (grip)
    grip.prop.traverse((node) => {
      if (node !== grip.prop && model.nodeIndices.has(node))
        propChildren.add(model.nodeIndices.get(node));
    });
  const ids = unique(actions);
  const cast = unique(actors);
  if (score.match !== undefined) {
    fields(score.match, ['actors', 'actions', 'window']);
    const { actors: pair, actions: tasks } = score.match;
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      new Set(pair).size !== 2 ||
      !pair.every((id) => cast.has(id)) ||
      !Array.isArray(tasks) ||
      tasks.length < 2 ||
      new Set(tasks).size !== tasks.length ||
      !tasks.every((id) => ids.has(id))
    )
      throw Error(
        'Match needs two distinct actors and at least two distinct actions from this score',
      );
  }
  if (actors.length * actions.length > 64) throw Error('Limit the score to 64 takes');
  const prepared = actions.map((action) => {
    fields(action, ['id', 'clip', 'beats']);
    const { clip, beats } = action;
    const matches = model.info.clips.filter((c) => c.index === clip || c.name === clip);
    if (matches.length !== 1 || !(matches[0].seconds > 0))
      throw Error('Expected one animated source clip');
    const { index, seconds } = matches[0];
    if (g.animations[index].channels.some((c) => propChildren.has(c.target.node)))
      throw Error('Choose a rigid prop. A child has separate animation in ' + action.id);
    if (!Array.isArray(beats)) throw Error('Expected named beats');
    const poses = beats.map((b) => {
      fields(b, ['name', 'at', 'holdMs', 'sync']);
      if (b.sync !== undefined && typeof b.sync !== 'boolean')
        throw Error('Expected a boolean sync flag');
      return { at: b.at, holdMs: b.holdMs };
    });
    const p = plan({ ...shared, clip: index, poses });
    // glTF time accessors are float32. Requesting the unrounded decimal can
    // land just beside the authored key, on a different interpolation segment
    // after a grip refinement. Use one clock for the layer, GLB and review.
    const sourceTimes = timing(p, seconds).sourceTimes.map(Math.fround);
    const cues = new Map();
    for (const [i, b] of beats.entries()) {
      const name = short(b.name);
      poses[i].at = sourceTimes[i];
      if (cues.has(name) || (i && sourceTimes[i] <= sourceTimes[i - 1]))
        throw Error('Use unique beats in ascending source time');
      cues.set(name, sourceTimes[i]);
    }
    const sync = [];
    let elapsed = 0;
    for (const [i, beat] of beats.entries()) {
      if (beat.sync) sync.push({ frame: i + 1, name: beat.name, atMs: elapsed });
      elapsed += beat.holdMs;
    }
    return { id: action.id, index, seconds, p, cues, poses, sync };
  });
  if (score.match?.window !== undefined) {
    const w = score.match.window;
    if (
      !Array.isArray(w) ||
      w.length !== 2 ||
      !w.every(Number.isInteger) ||
      w[0] < 1 ||
      w[1] <= w[0] ||
      prepared.some((a) => score.match.actions.includes(a.id) && a.poses.length < w[1])
    )
      throw Error('Match window needs two increasing drawing numbers within every selected action');
  }
  const roles = actors.map((actor) => {
    fields(actor, ['id', 'reference', 'intent', 'layers', 'holds']);
    const { id, reference, intent, layers, holds = {} } = actor;
    short(reference);
    short(intent);
    if (!Array.isArray(layers) || layers.length > 64) throw Error('Expected up to 64 pose layers');
    fields(
      holds,
      prepared.flatMap((a) => Array.from(a.cues.keys())),
    );
    const edits = layers.map((layer) => {
      fields(layer, ['node', 'keys', 'action']);
      const node = find(layer.node);
      if (keep.some((n) => ancestor(node, n)))
        throw Error('Layer would move a protected node: ' + layer.node);
      if (grip && ancestor(grip.prop, node)) throw Error('The prop attachment owns this rotation');
      const selected = layer.action === undefined ? [...ids] : [layer.action].flat();
      if (
        !selected.length ||
        new Set(selected).size !== selected.length ||
        selected.some((id) => !ids.has(id))
      )
        throw Error('Expected distinct, known layer actions');
      const keys = layer.keys;
      if (!keys || typeof keys !== 'object' || Array.isArray(keys) || !Object.keys(keys).length)
        throw Error('Expected rotation keys');
      return { node, selected, keys: Object.entries(keys).map(([k, v]) => [k, rotation(v)]) };
    });
    return { id, reference, intent, edits, holds };
  });
  const takes = prepared.flatMap((action) =>
    roles.map((actor) => {
      const layers = actor.edits
        .filter((e) => e.selected.includes(action.id))
        .map((e) => {
          const keys = e.keys
            .map(([k, q]) => {
              if (!action.cues.has(k)) throw Error('Unknown beat ' + k + ' for ' + action.id);
              return { at: action.cues.get(k), q };
            })
            .sort((a, b) => a.at - b.at);
          return { node: e.node, keys };
        });
      const poses = Array.from(action.cues.keys(), (key, i) => ({
        ...action.poses[i],
        ...(Object.hasOwn(actor.holds, key) && { holdMs: actor.holds[key] }),
      }));
      plan({ ...shared, clip: action.index, poses });
      for (const { name, frame, atMs } of action.sync) {
        const actual = poses.slice(0, frame - 1).reduce((n, p) => n + p.holdMs, 0);
        if (actual !== atMs)
          throw Error(
            action.id +
              ' / ' +
              actor.id +
              ' moved synced beat ' +
              name +
              ' from ' +
              atMs +
              ' to ' +
              actual +
              ' ms',
          );
      }
      return { action, actor, layers, poses, name: action.id + ' - ' + actor.id };
    }),
  );
  return { rate, grip, takes };
}

// Local-space deltas, in authored order. Identity at an explicit zero key.
// Smooth the accent only. The source animation keeps its original clock.
function accent(keys, t) {
  const i = keys.findIndex((k) => k.at >= t);
  if (i < 0) return keys.at(-1).q;
  if (i === 0) return keys[0].q;
  const a = keys[i - 1],
    b = keys[i];
  const u = (t - a.at) / (b.at - a.at);
  return a.q.clone().slerp(b.q, u * u * (3 - 2 * u));
}

function axes(node) {
  const q = node.getWorldQuaternion(new Quaternion()).normalize();
  const s = node.getWorldScale(new Vector3());
  if (!(s.x > 0 && Math.abs(s.x - s.y) < 1e-6 * s.x && Math.abs(s.x - s.z) < 1e-6 * s.x))
    throw Error('Grip frames require uniform positive world scale');
  return { q, scale: s.x };
}

function frame(node, mount) {
  const { q } = axes(node);
  return {
    position: mount.offset.clone().applyMatrix4(node.matrixWorld),
    q: q.multiply(mount.q).normalize(),
  };
}

function place({ prop, hand, palm, handle }) {
  const target = frame(hand, palm);
  const parent = axes(prop.parent);
  const { scale } = axes(prop);
  const world = target.q.multiply(handle.q.clone().invert()).normalize();
  const offset = handle.offset.clone().multiplyScalar(scale).applyQuaternion(world);
  prop.position.copy(prop.parent.worldToLocal(target.position.sub(offset)));
  prop.quaternion.copy(parent.q.invert().multiply(world)).normalize();
  prop.updateMatrixWorld(true);
}

// Engine importers may resample otherwise accurate tracks at a lower frequency.
// A permanently held rigid tool needs one local transform, with no second clock.
// Do this only on a second copy AFTER validating the independent tracks.
export function mountForPlayback(model, { prop, hand, palm, handle }, g, takes) {
  if (g.scenes.length !== 1) throw Error('Mounted export requires one scene');
  const idx = (n) => model.nodeIndices.get(n);
  const id = idx(prop),
    wrist = idx(hand);
  const chain = new Set();
  for (const end of [hand, prop])
    for (let n = end; n && n !== model.scene; n = n.parent) chain.add(idx(n));
  for (const index of new Set(takes.map((t) => t.action.index))) {
    const clip = g.animations[index];
    if (clip.channels.some((c) => c.target.path === 'scale' && chain.has(c.target.node)))
      throw Error('Mounted export requires constant scales on the hand and prop chains');
    clip.channels = clip.channels.filter((c) => c.target.node !== id);
    if (!clip.channels.length)
      throw Error('Cannot remove the only moving node for mounted playback');
  }
  const scale = axes(prop).scale / axes(hand).scale;
  const rotation = palm.q.clone().multiply(handle.q.clone().invert()).normalize();
  const translation = palm.offset
    .clone()
    .sub(handle.offset.clone().multiplyScalar(scale).applyQuaternion(rotation));
  const parent = prop.parent === model.scene ? g.scenes[0] : g.nodes[idx(prop.parent)];
  const field = prop.parent === model.scene ? 'nodes' : 'children';
  if (!parent?.[field]?.includes(id)) throw Error('Expected a direct GLB parent for the prop');
  parent[field] = parent[field].filter((i) => i !== id);
  if (!parent[field].length) delete parent[field];
  (g.nodes[wrist].children ??= []).push(id);
  Object.assign(g.nodes[id], {
    translation: translation.toArray(),
    rotation: rotation.toArray(),
    scale: [scale, scale, scale],
  });
}

export function gripError({ prop, hand, palm, handle }) {
  const desired = frame(hand, palm),
    actual = frame(prop, handle);
  return {
    gapMm: desired.position.distanceTo(actual.position) * 1000,
    angleDeg: (desired.q.angleTo(actual.q) * 180) / Math.PI,
  };
}

export function applyPose(scene, layers, grip, time, visit) {
  const edited = new Map();
  const save = (node) => {
    if (!edited.has(node)) edited.set(node, [node.position.clone(), node.quaternion.clone()]);
  };
  try {
    for (const { node, keys } of layers) {
      save(node);
      node.quaternion.multiply(accent(keys, time)).normalize();
    }
    scene.updateMatrixWorld(true);
    if (grip) {
      save(grip.prop);
      place(grip);
    }
    visit();
  } finally {
    for (const [node, [pos, q]] of edited) {
      node.position.copy(pos);
      node.quaternion.copy(q);
    }
    scene.updateMatrixWorld(true);
  }
}
