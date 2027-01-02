import { isDeepStrictEqual as same } from 'node:util';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { hash } from './model.js';
import { directions, plan, timing } from './plan.js';
import { layers } from './raster.js';
import { digest } from './recipe.js';
import { inside } from './storage.js';
import { readRig } from './rig.js';

const framing = [
  'size',
  'pivot',
  'origin',
  'scale',
  'front',
  'cameraYaw',
  'elevation',
  'pixelsPerMeter',
];
const project = 'sprite-motion.project.json';

export function matchFraming(expected, current, keys = framing) {
  for (const key of keys)
    if (!same(expected[key], current[key])) throw Error('Different ' + key + ' within asset');
}

function clipFor(m, p) {
  if (p.clip === undefined) {
    if (p.frames !== 1 || p.loop) throw Error('Missing clip');
    return { index: null, name: null, seconds: 0 };
  }
  const clips = m.source.clips.filter(
    (c) => (typeof p.clip === 'number' ? c.index : c.name) === p.clip,
  );
  const c = clips[0];
  if (
    clips.length !== 1 ||
    typeof c.name !== 'string' ||
    !Number.isInteger(c.index) ||
    !(c.seconds > 0 && Number.isFinite(c.seconds))
  )
    throw Error('Invalid clip');
  return c;
}

function describe(m, revision) {
  if (
    m?.format !== 'glb-to-2p5d/1' ||
    !digest(m.source?.sha256) ||
    !m.files ||
    !same(m.columns, directions) ||
    !same(m.layers, layers)
  )
    throw Error('Invalid pack manifest');
  const p = plan(m.plan);
  const clip = clipFor(m, p);
  const clock = timing(p, clip.seconds);
  const spriteMotion = Object.hasOwn(m.files, project);
  if (
    m.projection !== 'orthographic' ||
    m.tileSize !== p.size ||
    !same(m.pivot, p.pivot) ||
    m.rows !== p.frames ||
    m.animation.loop !== p.loop ||
    (m.animation.name ?? null) !== clip.name ||
    (m.animation.duration ?? 0) !== clock.duration ||
    !same(m.animation.times, clock.times) ||
    !same(m.animation.sourceTimes, clock.sourceTimes) ||
    (spriteMotion && p.frames < 2) ||
    !same(m.godot?.offset, [p.size / 2 - p.pivot[0], p.pivot[1] - p.size / 2]) ||
    m.godot.pixelSize !== 1 / p.pixelsPerMeter
  )
    throw Error('Inconsistent pack timing or projection');
  return {
    revision,
    source: m.source.sha256,
    tool: m.tool,
    clipIndex: clip.index,
    clip: clip.name,
    ...clock,
    frames: p.frames,
    loop: p.loop,
    size: p.size,
    pivot: p.pivot,
    pixelsPerMeter: p.pixelsPerMeter,
    sockets: p.sockets.map((s) => s.name),
    spriteMotion,
    ...(m.rig === 'rig.json' && { keepRig: true }),
  };
}

// Copy only the pack contract. Private drafts alongside a manifest stay behind.
export async function readPack(dir, destination) {
  const raw = await readFile(await inside(dir, 'manifest.json'));
  const manifest = JSON.parse(raw.toString('utf8'));
  const data = describe(manifest, hash(raw));
  const names = [...layers.map((layer) => layer + '.png'), 'review.png'];
  if (manifest.rig !== undefined) {
    await readRig(dir);
    names.push('rig.glb', 'rig.json');
  }
  if (data.frames > 1) names.push('turnaround.png');
  if (data.spriteMotion) names.push(project, ...directions.map((d) => 'motion/' + d + '.png'));
  if (!same(names.sort(), Object.keys(manifest.files).sort()))
    throw Error('Unexpected pack inventory');
  if (destination) {
    await mkdir(destination, { recursive: true });
    if (data.spriteMotion) await mkdir(join(destination, 'motion'));
    await writeFile(join(destination, 'manifest.json'), raw);
  }
  await Promise.all(
    names.map(async (name) => {
      const bytes = await readFile(await inside(dir, name));
      if (hash(bytes) !== manifest.files[name]) throw Error('Changed pack file: ' + name);
      if (layers.includes(name.slice(0, -4))) {
        const info = await sharp(bytes, { limitInputPixels: 8388608 }).metadata();
        if (
          info.format !== 'png' ||
          info.width !== data.size * directions.length ||
          info.height !== data.size * data.frames
        )
          throw Error('Wrong sheet dimensions: ' + name);
      }
      if (destination) await writeFile(join(destination, name), bytes);
    }),
  );
  return { data, settings: plan(manifest.plan), manifest };
}
