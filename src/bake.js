import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { applyPaint } from './paint.js';
import { stage } from './storage.js';
import { REVISION, Vector3 } from 'three';
import sharp from 'sharp';
import { hash, loadModel, sampleRows } from './model.js';
import { plan, directions, basis } from './plan.js';
import { motionFiles } from './sprite-motion.js';
import { raster, layers, finishDepth } from './raster.js';
import { visibleParts } from './transmission.js';
import { motionDrive } from './drive.js';
import { saveRig } from './rig.js';

export const tool = {
  version: pkg.version,
  three: REVISION,
  sharp: sharp.versions.sharp,
  sampler: 2,
};

export function resolveSockets(model, p) {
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
export function projectPoint(position, p, b) {
  const dot = (v, axis) => v.x * axis[0] + v.y * axis[1] + v.z * axis[2];
  const v = position
    .clone()
    .sub(new Vector3(...p.origin))
    .multiplyScalar(p.scale);
  return [
    p.pivot[0] + p.pixelsPerMeter * dot(v, b.right),
    p.pivot[1] - p.pixelsPerMeter * dot(v, b.up),
    dot(v, b.toward),
  ];
}

export function projectSockets(bindings, p, i) {
  const b = basis(p, i);
  return Object.fromEntries(
    bindings.map(({ name, node, offset }) => [
      name,
      projectPoint(offset.clone().applyMatrix4(node.matrixWorld), p, b),
    ]),
  );
}

export function render(model, p, drive) {
  const { meshes, warnings } = visibleParts(model, p.omitTransmission);
  const bindings = resolveSockets(model, p);
  const sockets = [];
  const range = { min: Infinity, max: -Infinity },
    tiles = [];
  const animation = sampleRows(
    model,
    meshes,
    p,
    (parts) => {
      for (let i = 0; i < directions.length; i++) {
        tiles.push(raster(parts, p, i, range));
        if (bindings.length) sockets.push(projectSockets(bindings, p, i));
      }
    },
    motionDrive(model, p, drive),
  );
  for (const tile of tiles) finishDepth(tile, range);
  return {
    warnings,
    tiles,
    range,
    sockets,
    animation,
  };
}

export function sheet(tiles, size, layer, cols) {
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

export async function bake(
  source,
  destination,
  input = {},
  { spriteMotion = false, keepRig = false, drive, expectedSource, model: preloaded } = {},
) {
  const p = plan(input);
  if (drive !== undefined && !keepRig) throw Error('Motion drives need --keep-rig');
  if (keepRig && p.paint) throw Error('Keep the rig on a clean bake before painting');
  if (spriteMotion && (p.clip === undefined || p.frames < 2))
    throw Error('Sprite Motion needs a clip and at least two frames in the plan.');
  return stage(destination, async (tmp) => {
    const model = preloaded ?? (await loadModel(source, p));
    if (expectedSource && model.info.sha256 !== expectedSource) throw Error('Rig source changed');
    const { tiles, range, sockets, animation, warnings } = render(model, p, drive);
    const sourceInfo = { ...model.info, warnings: [...model.info.warnings, ...warnings] };
    if (p.paint) {
      const clean = await sheet(tiles, p.size, 'lit', directions.length).raw().toBuffer();
      applyPaint(tiles, p, animation, sourceInfo.sha256, clean);
    }
    const files = {};
    async function save(name, bytes) {
      await writeFile(join(tmp, name), bytes);
      files[name] = hash(bytes);
    }
    if (keepRig) await saveRig(model, source, p, animation, drive, save);
    if (spriteMotion) {
      await mkdir(join(tmp, 'motion'));
      for (const [name, bytes] of motionFiles(tiles, p, animation)) await save(name, bytes);
    }
    const first = tiles.slice(0, 8);
    const zoom = Math.max(1, Math.floor(320 / p.size));
    const pngJobs = layers.map((layer) => [layer + '.png', sheet(tiles, p.size, layer, 8)]);
    if (p.frames > 1) pngJobs.push(['turnaround.png', sheet(first, p.size, 'lit', 8)]);
    pngJobs.push([
      'review.png',
      sheet(first, p.size, 'lit', 4)
        .resize({ width: p.size * 4 * zoom, kernel: 'nearest' })
        .flatten({ background: '#26343c' }),
    ]);
    const encoded = await Promise.all(
      pngJobs.map(async ([name, img]) => [name, await img.png({ compressionLevel: 9 }).toBuffer()]),
    );
    await Promise.all(encoded.map(([name, bytes]) => writeFile(join(tmp, name), bytes)));
    for (const [name, bytes] of encoded) files[name] = hash(bytes);
    const manifest = {
      format: 'glb-to-2p5d/1',
      ...(keepRig && { rig: 'rig.json' }),
      source: sourceInfo,
      tool,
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
      maskChannels: {
        r: 'ambient occlusion (default 1)',
        g: 'roughness',
        b: 'emissive peak, clamped',
      },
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
    return manifest;
  });
}
