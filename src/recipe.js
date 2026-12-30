import { basename } from 'node:path';
import { loadModel } from './model.js';
import { plan } from './plan.js';

const devices = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
const slug = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(value) && !devices.test(value);
export const digest = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);

export function checkId(id) {
  const parts = typeof id === 'string' ? id.split('/') : [];
  if (parts.length !== 3 || !parts.every(slug))
    throw Error('Use lowercase portable IDs for asset/motion/take: ' + id);
}

function fields(obj, allowed) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Expected an object');
  for (const name of Object.keys(obj))
    if (!allowed.includes(name)) throw Error('Unknown library field: ' + name);
}

function label(s) {
  if (typeof s !== 'string' || !s.trim()) throw Error('Expected nonempty text');
  return s.trim();
}

function tags(values = []) {
  if (!Array.isArray(values)) throw Error('Expected an array of tags');
  return values.map((tag) => label(tag).toLowerCase());
}

function list(values, name) {
  if (!Array.isArray(values) || !values.length) throw Error('Expected nonempty ' + name);
  return values;
}

const perMotion = ['clip', 'frames', 'loop', 'poses', 'paint'];
export function parseRecipe(input) {
  fields(input, ['format', 'title', 'assets']);
  if (input.format !== undefined && input.format !== 'glb-to-2p5d/recipe-1')
    throw Error('Unsupported recipe format');
  const jobs = new Map(),
    assets = new Set();
  for (const asset of list(input.assets, 'assets')) {
    fields(asset, ['id', 'name', 'kind', 'tags', 'source', 'plan', 'spriteMotion', 'motions']);
    if (!slug(asset.id) || assets.has(asset.id))
      throw Error('Invalid or duplicate asset ID: ' + asset.id);
    assets.add(asset.id);
    const { plan: shared = {}, name = asset.id, kind = 'asset' } = asset;
    plan(shared);
    if ('spriteMotion' in asset && typeof asset.spriteMotion !== 'boolean')
      throw Error('Expected boolean spriteMotion');
    if (perMotion.some((k) => k in shared))
      throw Error('Set clip, frames, loop, poses and paint on individual motions');
    for (const motion of list(asset.motions, 'motions')) {
      fields(motion, [
        'id',
        'take',
        'tags',
        'note',
        'approved',
        'rejected',
        'markers',
        'source',
        'pack',
        'spriteMotion',
        'morphs',
        ...perMotion,
      ]);
      const {
        id: move,
        take = 'main',
        approved,
        pack,
        spriteMotion = asset.spriteMotion ?? false,
      } = motion;
      if (!slug(move) || !slug(take)) throw Error('Invalid motion or take ID for ' + asset.id);
      const id = [asset.id, move, take].join('/');
      if (jobs.has(id)) throw Error('Duplicate library ID: ' + id);
      if (approved !== undefined && !digest(approved))
        throw Error('Invalid approved revision: ' + id);
      if (motion.rejected !== undefined && (!digest(motion.rejected) || approved !== undefined))
        throw Error('Supply one approved or rejected revision: ' + id);
      if (typeof spriteMotion !== 'boolean') throw Error('Expected boolean spriteMotion: ' + id);
      const meta = {
        id,
        name: label(name),
        kind: label(kind),
        tags: [...new Set([...tags(asset.tags), ...tags(motion.tags)])].sort(),
        markers:
          motion.markers === undefined
            ? []
            : list(motion.markers, 'markers').map((marker) => {
                fields(marker, ['name', 'frame']);
                if (!Number.isInteger(marker.frame) || marker.frame < 1)
                  throw Error('Use a one-based marker frame: ' + id);
                return { name: label(marker.name), frame: marker.frame };
              }),
        note: motion.note === undefined ? '' : label(motion.note),
        approved: approved ?? null,
        rejected: motion.rejected ?? null,
      };
      if (pack !== undefined) {
        if (['source', 'spriteMotion', 'morphs', ...perMotion].some((k) => k in motion))
          throw Error('A pack already has its own bake settings: ' + id);
        jobs.set(id, { meta, pack: label(pack), shared });
      } else {
        const source = label(motion.source === undefined ? asset.source : motion.source);
        const settings = { ...shared };
        if ('morphs' in motion) settings.morphs = motion.morphs;
        for (const k of perMotion) if (k in motion) settings[k] = motion[k];
        jobs.set(id, { meta, source, settings: plan(settings), spriteMotion });
      }
    }
  }
  return {
    title: input.title === undefined ? 'Motion library' : label(input.title),
    jobs: [...jobs.keys()].sort().map((id) => jobs.get(id)),
  };
}

// Clip names need not be unique or suitable as directory names. Preserve indices.
export async function starter(file) {
  const { info } = await loadModel(file);
  const motions = info.clips.map(({ index, name }) => ({
    id: 'clip-' + (index + 1),
    ...(name.trim() && { note: name }),
    clip: index,
    frames: 12,
    loop: false,
  }));
  return {
    format: 'glb-to-2p5d/recipe-1',
    title: 'Motion library',
    assets: [
      {
        id: 'model',
        source: basename(file),
        plan: {},
        motions: motions.length ? motions : [{ id: 'still' }],
      },
    ],
  };
}
