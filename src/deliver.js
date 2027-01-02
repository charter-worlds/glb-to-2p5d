import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import sharp from 'sharp';
import { inside, json, stage } from './storage.js';
import { layers } from './raster.js';
import { directions } from './plan.js';
import { readPack } from './pack.js';
import { hash } from './model.js';
import { verify } from './library.js';
import { checkId } from './recipe.js';

const images = layers.map((layer) => layer + '.png');
const expectedImages = (rows) => (rows > 1 ? [...images, 'turnaround.png'] : images);
const renderFields = [
  'projection',
  'tileSize',
  'pivot',
  'pivotUnits',
  'godot',
  'columns',
  'worldYawDegrees',
  'sockets',
  'rows',
  'alpha',
  'layers',
  'depth',
  'maskChannels',
  'normals',
  'color',
  'charter',
  'boundsXYXYExclusive',
];
const stringify = (value) => JSON.stringify(value, null, 2) + '\n';
const format = 'glb-to-2p5d/runtime-1';

// Construct a new allowlisted manifest. A master can contain notes, control
// data, the complete character source, unused clips and editor projects.
async function extract(dir, out, expected) {
  const { manifest: m, data } = await readPack(dir);
  if (expected && expected !== data.revision)
    throw Error('Pack changed after library verification');
  const { times, duration, loop } = m.animation;
  const result = {
    format: m.format,
    delivery: format,
    animation: { times, duration: duration ?? 0, loop },
    files: {},
  };
  for (const k of renderFields) result[k] = m[k];
  const imgList = expectedImages(m.rows);
  await mkdir(out, { recursive: true });
  await Promise.all(
    imgList.map(async (name) => {
      const bytes = await readFile(await inside(dir, name));
      if (hash(bytes) !== m.files[name]) throw Error('Render changed during delivery');
      await writeFile(join(out, name), bytes);
    }),
  );
  for (const name of imgList) result.files[name] = m.files[name];
  const raw = stringify(result);
  await writeFile(join(out, 'manifest.json'), raw);
  return { master: data.revision, runtime: hash(raw) };
}

export async function deliver(dir, out, { approvedOnly = false } = {}) {
  return stage(out, async (tmp) => {
    if (!approvedOnly) {
      const receipt = await extract(dir, tmp);
      await checkRuntime(tmp);
      return receipt;
    }
    // Only reviewed revisions survive. Never copy notes, previews or the working index.
    const index = await json(await inside(dir, 'library.json'));
    await verify(dir);
    if (!same(index, await json(await inside(dir, 'library.json'))))
      throw Error('Library changed during delivery');
    const receipts = [];
    for (const e of index.entries) {
      if (e.status !== 'approved' || e.approved !== e.revision) continue;
      const pack = await inside(dir, e.path, true);
      receipts.push({ id: e.id, ...(await extract(pack, join(tmp, 'packs', e.id), e.revision)) });
    }
    if (!receipts.length) throw Error('No current approved revisions');
    const entries = receipts.map(({ id, runtime }) => ({ id, runtime }));
    await writeFile(join(tmp, 'runtime.json'), stringify({ format, entries }));
    await checkRuntime(tmp);
    return { receipts, omitted: index.entries.length - entries.length };
  });
}

async function checkPack(dir, expected) {
  const dirEntries = (await readdir(dir)).sort();
  if (!dirEntries.includes('manifest.json')) throw Error('Unexpected runtime pack inventory');
  const raw = await readFile(await inside(dir, 'manifest.json'));
  if (expected && hash(raw) !== expected) throw Error('Changed runtime manifest');
  const m = JSON.parse(raw);
  const { times, duration, loop } = m.animation;
  const imgList = expectedImages(m.rows);
  const expectedFiles = ['manifest.json', ...imgList].sort();
  if (!same(dirEntries, expectedFiles)) throw Error('Unexpected runtime pack inventory');
  if (
    m.delivery !== format ||
    m.format !== 'glb-to-2p5d/1' ||
    !same(
      Object.keys(m).sort(),
      ['format', 'delivery', 'animation', 'files', ...renderFields].sort(),
    ) ||
    !same(m.columns, directions) ||
    !same(m.layers, layers) ||
    !same(Object.keys(m.files).sort(), [...imgList].sort()) ||
    !same(m.animation, { times, duration, loop }) ||
    !same(m.charter, {
      kind: 'turnaround-8dir',
      strip: m.rows > 1 ? 'turnaround.png' : 'lit.png',
      directionOrder: 'cw',
      azimuthOffsetDeg: 0,
    }) ||
    typeof loop !== 'boolean' ||
    !Number.isFinite(duration) ||
    duration < 0 ||
    !Number.isInteger(m.rows) ||
    m.rows < 1 ||
    m.rows > 64 ||
    !Number.isInteger(m.tileSize) ||
    m.tileSize < 16 ||
    m.tileSize > 512 ||
    !Array.isArray(times) ||
    times.length !== m.rows ||
    times[0] !== 0 ||
    times.some((t, i) => !Number.isFinite(t) || t > duration || (i > 0 && t <= times[i - 1])) ||
    !Array.isArray(m.sockets) ||
    ![0, 8 * m.rows].includes(m.sockets.length) ||
    !m.sockets.every((frame) =>
      Object.values(frame).every(
        (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite),
      ),
    )
  )
    throw Error('Invalid runtime manifest');
  await Promise.all(
    imgList.map(async (file) => {
      const bytes = await readFile(await inside(dir, file));
      if (hash(bytes) !== m.files[file]) throw Error('Changed runtime layer: ' + file);
      const { width, height } = await sharp(bytes, { limitInputPixels: 8388608 }).metadata();
      const expectedHeight = file === 'turnaround.png' ? m.tileSize : m.rows * m.tileSize;
      if (width !== m.tileSize * 8 || height !== expectedHeight)
        throw Error('Wrong runtime layer dimensions');
    }),
  );
  return hash(raw);
}

export async function checkRuntime(dir) {
  if (!(await readdir(dir)).includes('runtime.json'))
    return { verified: 1, runtime: await checkPack(dir) };
  const { format: id, entries } = await json(await inside(dir, 'runtime.json'));
  if (id !== format || !Array.isArray(entries) || !entries.length)
    throw Error('Expected runtime library');
  const tree = new Map([['', new Set(['runtime.json'])]]);
  const seen = new Set();
  for (const entry of entries) {
    checkId(entry.id);
    if (seen.has(entry.id) || !entry.runtime) throw Error('Invalid runtime entry');
    seen.add(entry.id);
    const path = 'packs/' + entry.id;
    let parent = '';
    for (const part of path.split('/')) {
      if (!tree.has(parent)) tree.set(parent, new Set());
      tree.get(parent).add(part);
      parent = parent ? parent + '/' + part : part;
    }
    await checkPack(await inside(dir, path, true), entry.runtime);
  }
  for (const [name, children] of tree)
    if (!same((await readdir(join(dir, name))).sort(), [...children].sort()))
      throw Error('Unexpected runtime library inventory');
  return { verified: entries.length };
}
