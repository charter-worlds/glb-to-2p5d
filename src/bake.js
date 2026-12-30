import { mkdir, mkdtemp, lstat, rename, rm, writeFile } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { REVISION, Vector3 } from 'three';
import sharp from 'sharp';
import { hash, loadModel, timeline, snapshot } from './model.js';
import { plan, directions, basis } from './plan.js';
import { motionFiles } from './sprite-motion.js';
import { raster, layers, finishDepth } from './raster.js';

async function requireFresh(path) {
  try {
    await lstat(path);
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
  throw Error('Output already exists. Choose a new directory.');
}

function resolveSockets(model, p) {
  return p.sockets.map((s) => {
    const matches = [];
    model.scene.traverse((node) => {
      if ((node.userData.name ?? node.name) === s.node) matches.push(node);
    });
    if (matches.length !== 1)
      throw Error('Expected exactly one node for socket ' + s.name + ': ' + s.node);
    return { name: s.name, node: matches[0], offset: new Vector3(...(s.offset ?? [0, 0, 0])) };
  });
}

// Screen attachment positions stay fractional. A projection does not establish visibility.
function projectSockets(bindings, p, i) {
  const b = basis(p, i);
  const dot = (v, axis) => v.x * axis[0] + v.y * axis[1] + v.z * axis[2];
  return Object.fromEntries(
    bindings.map(({ name, node, offset }) => {
      const v = offset
        .clone()
        .applyMatrix4(node.matrixWorld)
        .sub(new Vector3(...p.origin))
        .multiplyScalar(p.scale);
      return [
        name,
        [
          p.pivot[0] + p.pixelsPerMeter * dot(v, b.right),
          p.pivot[1] - p.pixelsPerMeter * dot(v, b.up),
          dot(v, b.toward),
        ],
      ];
    }),
  );
}

export function render(model, p) {
  const bindings = resolveSockets(model, p);
  const sockets = [];
  const timelineData = timeline(model, p);
  const { times, duration, name } = timelineData;
  const range = { min: Infinity, max: -Infinity },
    tiles = [];
  for (const time of times) {
    timelineData.pose(time);
    const parts = model.meshes.map(snapshot);
    for (let i = 0; i < 8; i++) {
      tiles.push(raster(parts, p, i, range));
      if (bindings.length) sockets.push(projectSockets(bindings, p, i));
    }
  }
  for (const tile of tiles) finishDepth(tile, range);
  return { tiles, range, sockets, animation: { name, duration, loop: p.loop, times } };
}

function sheet(tiles, size, layer, cols) {
  const width = cols * size,
    height = (tiles.length / cols) * size;
  const raw = Buffer.alloc(width * height * 4);
  tiles.forEach((t, i) => {
    const dx = (i % cols) * size,
      dy = Math.floor(i / cols) * size;
    for (let y = 0; y < size; y++)
      t.output[layer].copy(raw, ((dy + y) * width + dx) * 4, y * size * 4, (y + 1) * size * 4);
  });
  return sharp(raw, { raw: { width, height, channels: 4 } });
}

export async function bake(source, destination, input = {}, { spriteMotion = false } = {}) {
  const p = plan(input),
    dir = resolve(destination);
  if (spriteMotion && (p.clip === undefined || p.frames < 2))
    throw Error('Sprite Motion needs a clip and at least two frames in the plan.');
  await requireFresh(dir);
  const model = await loadModel(source);
  const { tiles, range, sockets, animation } = render(model, p);
  await mkdir(dirname(dir), { recursive: true });
  const tmp = await mkdtemp(join(dirname(dir), '.sprite-'));
  const files = {};
  async function save(name, bytes) {
    await writeFile(join(tmp, name), bytes);
    files[name] = hash(bytes);
  }
  async function png(name, img) {
    await save(name, await img.png({ compressionLevel: 9 }).toBuffer());
  }
  try {
    if (spriteMotion) {
      await mkdir(join(tmp, 'motion'));
      for (const [name, bytes] of motionFiles(tiles, p, animation)) await save(name, bytes);
    }
    for (const layer of layers) await png(layer + '.png', sheet(tiles, p.size, layer, 8));
    const first = tiles.slice(0, 8);
    if (p.frames > 1) await png('turnaround.png', sheet(first, p.size, 'lit', 8));
    const zoom = Math.max(1, Math.floor(320 / p.size));
    await png(
      'review.png',
      sheet(first, p.size, 'lit', 4)
        .resize({ width: p.size * 4 * zoom, kernel: 'nearest' })
        .flatten({ background: '#26343c' }),
    );
    const manifest = {
      format: 'glb-to-2p5d/1',
      source: model.info,
      tool: { three: REVISION, sharp: sharp.versions.sharp },
      projection: 'orthographic',
      plan: p,
      animation,
      tileSize: p.size,
      pivot: p.pivot,
      pivotUnits: 'pixel edges from top left',
      godot: {
        centered: true,
        offset: [p.size / 2 - p.pivot[0], p.pivot[1] - p.size / 2],
        pixelSize: 1 / p.pixelsPerMeter,
      },
      columns: directions,
      worldYawDegrees: directions.map((_, i) => (p.cameraYaw - i * 45 + 720) % 360),
      sockets,
      rows: p.frames,
      alpha: 'straight',
      layers,
      depth: { ...range, units: 'metres from origin toward camera', white: 'near' },
      maskChannels: { r: 'ambient occlusion (default 1)', g: 'roughness', b: 'emissive peak, clamped' },
      normals: 'linear RGB, 2*rgb-1, right/up/toward camera',
      color: 'sRGB albedo and lit, linear data elsewhere',
      charter: {
        kind: 'turnaround-8dir',
        strip: p.frames > 1 ? 'turnaround.png' : 'lit.png',
        directionOrder: 'cw',
        azimuthOffsetDeg: 0,
      },
      boundsXYXYExclusive: tiles.map((t) => t.bounds),
      files,
    };
    await writeFile(join(tmp, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    await requireFresh(dir);
    await rename(tmp, dir);
    return manifest;
  } catch (e) {
    await rm(tmp, { force: true, recursive: true });
    throw e;
  }
}
