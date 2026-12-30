import { readFile } from 'node:fs/promises';
import { hash } from './model.js';
import { inside, json } from './storage.js';
import { plan } from './plan.js';

export function rigNodes(model) {
  const names = new Set();
  const joints = new Set(model.meshes.flatMap((m) => m.skeleton?.bones ?? []));
  return [...model.nodeIndices].map(([node, id]) => {
    let parent = node.parent;
    while (parent && !model.nodeIndices.has(parent)) parent = parent.parent;
    let name = node.userData.name || node.name || 'node-' + id;
    while (names.has(name)) name += '-' + id;
    names.add(name);
    return { id, name, parent: model.nodeIndices.get(parent) ?? null, deform: joints.has(node) };
  });
}

export async function saveRig(model, source, p, animation, drive, save) {
  const bytes = await readFile(source);
  if (hash(bytes) !== model.info.sha256) throw Error('Source changed during rig bake');
  const data = {
    format: 'glb-to-2p5d/rig-1',
    source: model.info.sha256,
    plan: p,
    animation,
    nodes: rigNodes(model),
    drive,
  };
  await save('rig.glb', bytes);
  await save('rig.json', Buffer.from(JSON.stringify(data) + '\n'));
}

// Do not follow source paths from an imported manifest. A relocated pack
// owns the GLB next to the manifest, including all skins and bind matrices.
export async function readRig(dir) {
  const m = await json(await inside(dir, 'manifest.json'));
  if (m.format !== 'glb-to-2p5d/1' || m.rig !== 'rig.json')
    throw Error('Bake with --keep-rig first');
  const buf = await readFile(await inside(dir, 'rig.json'));
  if (hash(buf) !== m.files?.['rig.json']) throw Error('Rig metadata changed');
  const data = JSON.parse(buf);
  const source = await inside(dir, 'rig.glb');
  if (
    data.format !== 'glb-to-2p5d/rig-1' ||
    !/^[a-f0-9]{64}$/.test(data.source) ||
    data.source !== m.files['rig.glb'] ||
    data.source !== m.source?.sha256 ||
    JSON.stringify(data.plan) !== JSON.stringify(m.plan) ||
    JSON.stringify(data.animation) !== JSON.stringify(m.animation)
  )
    throw Error('Rig does not match the sprite manifest');
  return {
    source,
    expectedSource: data.source,
    p: plan(data.plan),
    drive: data.drive,
    revision: m.files['rig.json'],
    animation: data.animation,
  };
}
