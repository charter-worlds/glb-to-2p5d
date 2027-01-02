import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual as same } from 'node:util';
import { bake, tool } from './bake.js';
import { hash, loadModel } from './model.js';
import { directions } from './plan.js';
import { checkId, parseRecipe } from './recipe.js';
import { matchFraming, readPack } from './pack.js';
import { inside, json, stage } from './storage.js';

const format = 'glb-to-2p5d/library-1';
const serialize = (obj) => JSON.stringify(obj, null, 2) + '\n';

function record(meta, data) {
  const markers = meta.markers ?? [];
  if (!Array.isArray(markers) || markers.some((marker) => marker.frame > data.frames))
    throw Error('Marker lies beyond the final frame');
  const review = meta.approved || meta.rejected;
  const status = !review
    ? 'unreviewed'
    : review !== data.revision
      ? 'changed'
      : meta.approved
        ? 'approved'
        : 'rejected';
  return { ...meta, status, path: 'packs/' + meta.id, ...data };
}

async function save(root, title, entries) {
  const index = { format, title, directions, entries };
  const body = serialize(index);
  const template = await readFile(new URL('./viewer.html', import.meta.url), 'utf8');
  // Escape the HTML script boundary, including arbitrary GLB clip names.
  const safe = JSON.stringify(index).replaceAll('<', '\\u003c');
  const html = template.replaceAll('\r\n', '\n').replace('<!--LIBRARY-->', () => safe);
  await writeFile(join(root, 'library.json'), body);
  await writeFile(join(root, 'index.html'), html);
  await writeFile(
    join(root, 'checksums.json'),
    serialize({
      'library.json': hash(body),
      'index.html': hash(html),
    }),
  );
}

async function loadIndex(root) {
  const checks = await json(await inside(root, 'checksums.json'));
  const read = async (name) => {
    const bytes = await readFile(await inside(root, name));
    if (hash(bytes) !== checks[name]) throw Error('Changed library file: ' + name);
    return bytes;
  };
  await read('index.html');
  const index = JSON.parse((await read('library.json')).toString('utf8'));
  if (
    index?.format !== format ||
    !same(index.directions, directions) ||
    !Array.isArray(index.entries) ||
    !index.entries.length
  )
    throw Error('Invalid library index');
  const entries = new Map();
  for (const entry of index.entries) {
    checkId(entry.id);
    if (entry.path !== 'packs/' + entry.id || entries.has(entry.id))
      throw Error('Invalid or duplicate library path: ' + entry.id);
    entries.set(entry.id, entry);
  }
  return entries;
}

function align(profiles, id, settings) {
  const asset = id.split('/')[0];
  if (profiles.has(asset)) matchFraming(profiles.get(asset), settings);
  else profiles.set(asset, settings);
}

async function checked(root, entry, destination) {
  const pack = await readPack(await inside(root, entry.path, true), destination);
  if (!same(entry, record(entry, pack.data))) throw Error('Index differs from pack: ' + entry.id);
  return pack;
}

export async function verify(root) {
  const entries = await loadIndex(root);
  const profiles = new Map();
  for (const entry of entries.values()) {
    const { settings } = await checked(root, entry);
    align(profiles, entry.id, settings);
  }
  return { verified: entries.size };
}

async function buildPack(ctx, job, destination) {
  const { root, prior, reuse, sources, counts } = ctx;
  if (job.pack) {
    const pack = await readPack(await inside(root, job.pack, true), destination);
    matchFraming(job.shared, pack.settings, Object.keys(job.shared));
    counts.imported++;
    return pack;
  }

  const file = await inside(root, job.source);
  if (reuse && !sources.has(file)) {
    if ((await stat(file)).size > 256 * 1024 ** 2) throw Error('GLB exceeds 256 MiB');
    sources.set(file, hash(await readFile(file)));
  }
  const prev = prior.get(job.meta.id);
  if (
    prev &&
    !prev.keepRig &&
    prev.source === sources.get(file) &&
    same(prev.tool, tool) &&
    prev.spriteMotion === job.spriteMotion
  ) {
    const dir = await inside(reuse, prev.path, true);
    const manifest = await json(await inside(dir, 'manifest.json'));
    if (same(manifest.plan, JSON.parse(JSON.stringify(job.settings)))) {
      counts.reused++;
      return checked(reuse, prev, destination);
    }
  }
  const modelKey = file + '\0' + Boolean(job.settings.normalMaps);
  let model = ctx.models.get(modelKey);
  if (!model) {
    model = await loadModel(file, job.settings);
    ctx.models.set(modelKey, model);
  }
  await bake(file, destination, job.settings, { spriteMotion: job.spriteMotion, model });
  const result = await readPack(destination);
  if (sources.has(file) && result.data.source !== sources.get(file))
    throw Error('Source changed during bake');
  sources.set(file, result.data.source);
  counts.baked++;
  return result;
}

export async function library(recipe, out, reuse) {
  const { title, jobs } = parseRecipe(await json(recipe));
  const counts = { baked: 0, imported: 0, reused: 0 };
  const ctx = {
    root: dirname(resolve(recipe)),
    reuse,
    counts,
    sources: new Map(),
    models: new Map(),
    prior: reuse ? await loadIndex(reuse) : new Map(),
  };
  return stage(out, async (tmp) => {
    const entries = [],
      profiles = new Map();
    for (const job of jobs) {
      const { id } = job.meta;
      try {
        const { data, settings } = await buildPack(ctx, job, join(tmp, 'packs', id));
        align(profiles, id, settings);
        entries.push(record(job.meta, data));
      } catch (err) {
        err.message = id + ' — ' + err.message;
        throw err;
      }
    }
    await save(tmp, title, entries);
    const masters = entries.filter((entry) => entry.keepRig).length;
    return {
      out,
      entries: entries.length,
      ...counts,
      ...(masters && { masters, notice: 'Contains editable models. Use deliver for game files.' }),
    };
  });
}
