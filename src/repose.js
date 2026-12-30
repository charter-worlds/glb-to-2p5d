import { Vector3 } from 'three';
import sharp from 'sharp';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { bake, projectPoint, projectSockets, resolveSockets } from './bake.js';
import { basis, directions } from './plan.js';
import { readRig, rigNodes } from './rig.js';
import { loadModel, timeline, shapeSampler, hash } from './model.js';
import { visibleParts } from './transmission.js';
import { motionDrive } from './drive.js';
import { raster } from './raster.js';
import { stage } from './storage.js';

export async function rebake(dir, dest, { drive, spriteMotion = false } = {}) {
  const rig = await readRig(dir);
  const choice = drive === undefined ? rig.drive : drive;
  return bake(rig.source, dest, rig.p, {
    expectedSource: rig.expectedSource,
    keepRig: true,
    drive: choice,
    spriteMotion,
  });
}

export function editorSkeleton(pose, p) {
  const { nodes, source, time, row, view, sockets, revision, drive } = pose;
  const point = ([x, y, depth]) => [
    (x - p.pivot[0]) / p.pixelsPerMeter,
    -depth,
    (p.pivot[1] - y) / p.pixelsPerMeter,
  ];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const firstChild = new Map();
  for (const n of nodes) if (!firstChild.has(n.parent)) firstChild.set(n.parent, n);
  const bones = nodes.map((n) => {
    const head = point(n.pixel);
    const tail = point((firstChild.get(n.id) ?? n).pixel);
    return { name: n.name, parent: byId.get(n.parent)?.name ?? null, head, tail, deform: n.deform };
  });
  const names = new Set(bones.map((b) => b.name));
  for (const s of p.sockets) {
    if (!s.offset?.some((x) => x !== 0)) continue;
    const parent = bones.find((b) => b.name === s.node);
    if (!parent) continue;
    let name = 'socket-' + s.name;
    while (names.has(name)) name += '-point';
    names.add(name);
    const tip = point(sockets[s.name]);
    bones.push({ name, parent: parent.name, head: tip, tail: parent.head.slice(), deform: false });
  }
  const bbox = Object.fromEntries(
    ['x', 'y', 'z'].map((k, i) => {
      const values = bones.map((b) => b.head[i]);
      return [k, [Math.min(...values), Math.max(...values)]];
    }),
  );
  const projection = {
    source,
    revision,
    drive,
    time,
    row,
    view,
    origin: p.origin,
    scale: p.scale,
    basis: basis(p, directions.indexOf(view)),
  };
  return { name: 'Projected pose', facing: '-Y', bbox, bones, projection };
}

// One GLB load per actor. Sample the true 3D hierarchy before projecting.
// All outputs for a pose share a single clock, including attachment depth.
export async function openRig(dir, { drive } = {}) {
  const rig = await readRig(dir),
    { p } = rig;
  const model = await loadModel(rig.source, p);
  if (model.info.sha256 !== rig.expectedSource) throw Error('Rig source changed');
  const effective = drive === undefined ? rig.drive : drive;
  const apply = motionDrive(model, p, effective);
  const driveId = effective && hash(JSON.stringify(effective));
  const { meshes } = visibleParts(model, p.omitTransmission);
  const bindings = resolveSockets(model, p);
  const entries = rigNodes(model);
  const nodes = new Map([...model.nodeIndices].map(([n, id]) => [id, n]));
  const clock = timeline(model, p);
  const clip = model.animations.find((c, i) => p.clip === i || p.clip === c.name);
  const tracks = clip?.tracks ?? [];
  const keys = tracks.map(({ name, times }, track) => ({
    track,
    name,
    count: times.length,
    first: times[0],
    last: times.at(-1),
  }));
  // The GLB can use a different time accessor for every channel.
  const shared = tracks.every(
    ({ times }) =>
      times === tracks[0].times ||
      (times.length === tracks[0].times.length && times.every((v, i) => v === tracks[0].times[i])),
  );
  const times = clock.sourceTimes ?? clock.times;
  const sample = ({ row, at, key, track, view = 'front', draw = true } = {}) => {
    const i = directions.indexOf(view);
    if (i < 0) throw Error('Unknown rig view');
    if (track !== undefined && key === undefined) throw Error('--track needs --key');
    if (key !== undefined) {
      if (at !== undefined || row !== undefined) throw Error('Choose one of --key, --row or --at');
      if (track === undefined && !shared)
        throw Error('Different key times. Select --track from the keys command');
      track ??= 0;
      if (
        !Number.isSafeInteger(track) ||
        !tracks[track] ||
        !Number.isSafeInteger(key) ||
        key < 0 ||
        key >= tracks[track].times.length
      )
        throw Error('Invalid track or key index');
      at = tracks[track].times[key];
    }
    if (at === undefined && row === undefined) row = 0;
    if (
      row !== undefined &&
      (!Number.isInteger(row) || row < 0 || row >= times.length || at !== undefined)
    )
      throw Error('Choose either a valid sprite row or source time');
    const time = at ?? times[row];
    if (
      !Number.isFinite(time) ||
      time < 0 ||
      time > (model.info.clips.find((c) => p.clip === c.index || p.clip === c.name)?.seconds ?? 0)
    )
      throw Error('Source time outside clip');
    clock.pose(time);
    apply?.(time);
    const b = basis(p, i);
    const posed = entries.map((n) => {
      const matrix = nodes.get(n.id).matrixWorld;
      const pixel = projectPoint(new Vector3().setFromMatrixPosition(matrix), p, b);
      return { ...n, pixel, world: matrix.toArray() };
    });
    const pose = {
      time,
      row,
      ...(key !== undefined && { key, track }),
      view,
      source: rig.expectedSource,
      revision: rig.revision,
      drive: driveId,
      nodes: posed,
      sockets: projectSockets(bindings, p, i),
    };
    if (!draw) return { pose };
    const parts = meshes.map(shapeSampler(model.meshes, p, p.poses?.[row]?.morphs));
    const tile = raster(parts, p, i, { min: Infinity, max: -Infinity });
    return { pose, tile, skeleton: editorSkeleton(pose, p) };
  };
  return {
    sample,
    keys: { shared, tracks: keys },
    plan: p,
    duration: model.info.clips.find((c) => p.clip === c.index || p.clip === c.name)?.seconds ?? 0,
    dispose: () => clock.dispose?.(),
  };
}

export function placementProject(p, skeleton, png) {
  const { size, pivot, pixelsPerMeter } = p;
  const cx = (size / 2 - pivot[0]) / pixelsPerMeter,
    cz = (pivot[1] - size / 2) / pixelsPerMeter,
    height = size / pixelsPerMeter;
  const sprite = {
    src: 'data:image/png;base64,' + png.toString('base64'),
    aspect: 1,
    cx,
    cz,
    height,
    opacity: 1,
    visible: true,
  };
  const view = { x: cx - height / 2, y: -cz - height / 2, w: height, h: height };
  const character = {
    id: 'c1',
    name: skeleton.projection.view,
    sprite,
    view,
    skeleton,
    weapons: [],
  };
  return {
    format: 'sprite-motion.project',
    version: 3,
    activeChar: 'c1',
    characters: [character],
    library: [],
    presets: [],
  };
}

export async function poseProject(dir, dest, options = {}) {
  return stage(dest, async (tmp) => {
    const rig = await openRig(dir, options);
    try {
      const { pose, tile, skeleton } = rig.sample({ ...options, draw: true });
      const { size } = rig.plan;
      const png = await sharp(tile.output.lit, { raw: { width: size, height: size, channels: 4 } })
        .png()
        .toBuffer();
      const project = placementProject(rig.plan, skeleton, png);
      await writeFile(join(tmp, 'sprite.png'), png);
      for (const [name, obj] of [
        ['pose', pose],
        ['skeleton', skeleton],
        ['sprite-motion.project', project],
      ])
        await writeFile(join(tmp, name + '.json'), JSON.stringify(obj) + '\n');
      return { time: pose.time, view: pose.view, nodes: pose.nodes.length };
    } finally {
      rig.dispose();
    }
  });
}
