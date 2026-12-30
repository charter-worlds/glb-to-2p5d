import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, loadModel, timeline } from './model.js';
import { clipWriter } from './clip-writer.js';
import { compileScore, applyPose, gripError, mountForPlayback } from './direction.js';
import { library, verify } from './library.js';
import { stage, json } from './storage.js';

const save = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n');

function sampleTimes(model, g, action, rate) {
  const { index, seconds, cues } = action;
  const steps = Math.ceil(seconds * rate);
  if (steps > 10000) throw Error('Too many keys. Use a shorter action or lower rate');
  const times = new Set();
  const add = (t) => times.add(Math.fround(t));
  for (let i = 0; i <= steps; i++) add((seconds * i) / steps);
  for (const time of cues.values()) add(time);
  if (g.animations[index].samplers.some((s) => s.interpolation === 'STEP'))
    throw Error(
      'Direct requires a continuous clip. Convert STEP channels before adding pose layers.',
    );
  for (const track of model.animations[index].tracks) for (const time of track.times) add(time);
  if (times.size > 10000) throw Error('Too many distinct animation keys');
  return [...times].sort((a, b) => a - b);
}

function record(model, writer, take, grip, times) {
  const { layers, action, name } = take;
  const rotations = new Set(layers.map((l) => l.node));
  if (grip) rotations.add(grip.prop);
  const edits = [];
  function channel(target, path) {
    edits.push({ node: model.nodeIndices.get(target), target, path, values: [] });
  }
  for (const node of rotations) channel(node, 'rotation');
  if (grip) channel(grip.prop, 'translation');
  const clock = timeline(model, action.p);
  try {
    for (const t of times) {
      clock.pose(t);
      applyPose(model.scene, layers, grip, t, () => {
        for (const { target, path, values } of edits) {
          if (path === 'translation') values.push(...target.position.toArray());
          else {
            const q = target.quaternion;
            const i = values.length - 4;
            const flip =
              i >= 0 &&
              q.x * values[i] + q.y * values[i + 1] + q.z * values[i + 2] + q.w * values[i + 3] < 0;
            values.push(...q.toArray().map((x) => (flip ? -x : x)));
          }
        }
      });
    }
  } finally {
    clock.dispose();
  }
  writer.add(action.index, name, times, edits);
}

// Measure against the intended palm and handle frames after serialization.
// Midpoints can drift even when every written key matches perfectly.
function audit(model, take, index, grip, limits) {
  const result = { samples: 0, gapMm: 0, angleDeg: 0, gapAt: 0, angleAt: 0 };
  const insert = [];
  const exceeds = (gap, angle) => gap > limits.maxGapMm || angle > limits.maxAngleDeg;
  const clock = timeline(model, { ...take.action.p, clip: index });
  try {
    const sample = (at) => {
      clock.pose(at);
      const { gapMm, angleDeg } = gripError(grip);
      result.samples++;
      if (!Number.isFinite(gapMm + angleDeg)) throw Error('Invalid grip measurement');
      if (gapMm > result.gapMm) {
        result.gapMm = gapMm;
        result.gapAt = at;
      }
      if (angleDeg > result.angleDeg) {
        result.angleDeg = angleDeg;
        result.angleAt = at;
      }
      return exceeds(gapMm, angleDeg);
    };
    for (const [i, t] of take.times.entries()) {
      if (i) {
        const prev = take.times[i - 1],
          mid = (prev + t) / 2;
        if (sample(mid) && Math.fround(mid) > prev && Math.fround(mid) < t)
          insert.push(Math.fround(mid));
      }
      sample(t);
    }
  } finally {
    clock.dispose();
  }
  if (exceeds(result.gapMm, result.angleDeg)) {
    if (!insert.length || take.refinements.length >= (limits.refine ?? 0))
      throw Error(
        take.name +
          ' exceeded grip limits after reload (' +
          result.gapMm +
          ' mm, ' +
          result.angleDeg +
          '°). Check the mount and sampling rate.',
      );
    take.refinements.push({ ...result, added: insert.length });
    take.times = take.times.concat(insert).sort((a, b) => a - b);
    return null;
  }
  return { ...result, refinements: take.refinements };
}

function recipe(score, takes) {
  const motions = takes.map(({ actor, action, poses }, clip) => ({
    id: action.id,
    take: actor.id,
    clip,
    poses,
    note: actor.intent,
    markers: Array.from(action.cues.keys(), (name, i) => ({ name, frame: i + 1 })),
  }));
  return {
    title: 'Directed takes',
    assets: [
      {
        id: 'cast',
        source: 'performances.glb',
        plan: { ...score.plan, exactRotations: true },
        spriteMotion: score.spriteMotion ?? false,
        motions,
      },
    ],
  };
}

async function writeMounted(dir, bytes, model, grip, takes) {
  const writer = clipWriter(bytes);
  mountForPlayback(model, grip, writer.json, takes);
  for (const take of takes) record(model, writer, take, null, take.times);
  const file = 'mounted.glb';
  await writeFile(join(dir, file), writer.finish());
  const mounted = await loadModel(join(dir, file));
  const nodes = new Map(Array.from(mounted.nodeIndices, ([node, i]) => [i, node]));
  if (
    nodes.get(model.nodeIndices.get(grip.prop))?.parent !==
      nodes.get(model.nodeIndices.get(grip.hand)) ||
    takes.some((t, i) => mounted.animations[i]?.duration !== t.action.seconds)
  )
    throw Error('Mounted export changed the grip hierarchy or clip length');
  return {
    file,
    sha256: mounted.info.sha256,
    hand: model.nodeIndices.get(grip.hand),
    prop: model.nodeIndices.get(grip.prop),
  };
}

async function compareDrawings(dir, rows) {
  const same = [];
  const groups = new Map();
  for (const row of rows) {
    const lit = await readFile(join(dir, 'packs', 'cast', row.action, row.actor, 'lit.png'));
    const key = row.action + '/' + hash(lit);
    const prior = groups.get(key);
    if (prior)
      same.push({
        action: row.action,
        actors: [prior.actor, row.actor],
        sameTiming: prior.holds.every((ms, i) => ms === row.holds[i]),
      });
    else groups.set(key, row);
  }
  return same;
}

async function matchPage(dir, score) {
  const { entries, directions } = await json(join(dir, 'review', 'library.json'));
  const { actors, actions } = score.match;
  const roles = actors.map((id) => {
    const { intent, reference } = score.actors.find((a) => a.id === id);
    const clips = actions.map((action) => {
      const { path, size, markers, times, duration } = entries.find(
        (e) => e.id === 'cast/' + action + '/' + id,
      );
      return { path, size, markers, times, duration };
    });
    return { id, intent, reference, clips };
  });
  const html = await readFile(new URL('./match.html', import.meta.url), 'utf8');
  const data = JSON.stringify({ roles, actions, directions, range: score.match.window }).replaceAll(
    '<',
    '\\u003c',
  );
  await writeFile(
    join(dir, 'match.html'),
    html.replace('<!--MATCH-->', () => data),
  );
}

export async function direct(file, score, dest) {
  return stage(dest, async (dir) => {
    const model = await loadModel(file);
    const bytes = await readFile(file);
    if (hash(bytes) !== model.info.sha256) throw Error('Source changed during load');
    const writer = clipWriter(bytes);
    const { rate, grip, takes } = compileScore(score, model, writer.json);
    const grids = new Map();
    for (const take of takes) {
      const { action } = take;
      if (!grids.has(action)) grids.set(action, sampleTimes(model, writer.json, action, rate));
      take.times = grids.get(action);
      take.refinements = [];
    }
    const output = join(dir, 'performances.glb');
    let replay, again;
    do {
      again = false;
      if (
        takes.some((t) => t.times.length > 10000) ||
        takes.reduce((n, t) => n + t.times.length, 0) > 100000
      )
        throw Error('Split this score into smaller batches');
      const pass = clipWriter(bytes);
      for (const take of takes) record(model, pass, take, grip, take.times);
      await writeFile(output, pass.finish());
      replay = await loadModel(output);
      if (grip) {
        const nodes = new Map(Array.from(replay.nodeIndices, ([node, i]) => [i, node]));
        const find = (node) => nodes.get(model.nodeIndices.get(node));
        const binding = { ...grip, prop: find(grip.prop), hand: find(grip.hand) };
        for (const [index, take] of takes.entries()) {
          take.audit = audit(replay, take, index, binding, score.prop);
          if (!take.audit) again = true;
        }
      }
    } while (again);
    const mounted = score.prop?.mounted && (await writeMounted(dir, bytes, model, grip, takes));
    const rows = takes.map((take, index) => {
      const { actor, action, poses, times, name } = take;
      if (replay.animations[index]?.name !== name)
        throw Error('Missing directed clip after reload');
      return {
        actor: actor.id,
        reference: actor.reference,
        intent: actor.intent,
        action: action.id,
        originalClip: action.index,
        clip: index,
        name,
        keys: times.length,
        holds: poses.map((p) => p.holdMs),
        sync: action.sync,
        ...(grip && { grip: take.audit }),
      };
    });
    const fileName = join(dir, 'motions.json'),
      review = join(dir, 'review');
    await save(fileName, recipe(score, takes));
    await library(fileName, review);
    await verify(review);
    if (score.match) await matchPage(dir, score);
    const report = {
      format: 'glb-to-2p5d/direction-1',
      source: model.info.sha256,
      output: replay.info.sha256,
      ...(mounted && { mounted }),
      rate,
      takes: rows,
      sameDrawings: await compareDrawings(review, rows),
    };
    await save(join(dir, 'score.json'), score);
    await save(join(dir, 'report.json'), report);
    return report;
  });
}
