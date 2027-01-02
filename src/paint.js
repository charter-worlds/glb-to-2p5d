import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { readPack } from './pack.js';
import { visitCells } from './cells.js';
import { directions } from './plan.js';
import { inside } from './storage.js';

// The signature follows the unpainted RGBA, master, camera and sampled poses.
// Retiming a hold alone leaves the same pixels at the same tile coordinates.
function signature(source, p, animation, rgba) {
  const identity = [
    source,
    p.clip,
    p.size,
    p.pivot,
    p.origin,
    p.scale,
    p.front,
    p.elevation,
    p.pixelsPerMeter,
    animation.sourceTimes ?? animation.times,
    directions,
  ];
  if (p.morphs?.length) identity.push(p.morphs.map((m) => [m.mesh, m.target, m.weight]));
  if (p.poses?.some((row) => row.morphs?.length))
    identity.push(
      p.poses.map((row) => (row.morphs ?? []).map((m) => [m.mesh, m.target, m.weight])),
    );
  if (p.omitTransmission?.length) identity.push(p.omitTransmission);
  return createHash('sha256').update(JSON.stringify(identity)).update(rgba).digest('hex');
}

const limit = 65536;
async function decodeSheet(edited, width, height) {
  const img = sharp(await readFile(edited), { limitInputPixels: 8388608 });
  const info = await img.metadata();
  if (
    info.format !== 'png' ||
    info.width !== width ||
    info.height !== height ||
    (info.pages ?? 1) !== 1 ||
    info.depth !== 'uchar' ||
    info.space !== 'srgb'
  )
    throw Error('Export an 8-bit sRGB PNG matching the original lit sheet dimensions');
  return img.ensureAlpha().raw().toBuffer();
}

export async function paintPlan(dir, edited, art) {
  const { settings: p, data, manifest: m } = await readPack(dir);
  if (p.paint)
    throw Error('Start with the clean pack. Diff the complete painted sheet against it.');
  const width = p.size * directions.length;
  const bytes = await readFile(await inside(dir, 'lit.png'));
  if (createHash('sha256').update(bytes).digest('hex') !== m.files['lit.png'])
    throw Error('Changed pack file: lit.png');
  const before = await sharp(bytes, { limitInputPixels: 8388608 }).ensureAlpha().raw().toBuffer();
  if (art !== undefined) {
    if (!art || art.lit !== createHash('sha256').update(bytes).digest('hex'))
      throw Error('Drawing is for a different clean lit sheet');
    if (Object.keys(art).some((k) => !['lit', 'palette', 'cells'].includes(k)))
      throw Error('Unknown drawing field');
    // Keep palette drawings compact rather than expanding an entire costume into RGB triples.
    const paint = {
      base: signature(data.source, p, data, before),
      palette: art.palette,
      cells: art.cells,
    };
    let changed = false;
    visitCells(paint, p, directions, (x, y, rgb) => {
      const offset = (y * width + x) * 4;
      if (!before[offset + 3]) throw Error('Drawing cell on transparent pixel at ' + x + ',' + y);
      if (before.readUIntBE(offset, 3) !== Number.parseInt(rgb, 16)) changed = true;
    });
    if (!changed) throw Error('No visible RGB edits found');
    return { ...p, paint };
  }
  const after = await decodeSheet(edited, width, p.size * p.frames);
  const pixels = [];
  for (let i = 0; i < before.length; i += 4) {
    if (before[i + 3] !== after[i + 3])
      throw Error('Paint changed alpha. Preserve the original silhouette and coverage.');
    if (!before[i + 3] || before.readUIntBE(i, 3) === after.readUIntBE(i, 3)) continue;
    if (pixels.length === limit)
      throw Error('Paint exceeds 65536 pixels. Check the export color profile.');
    const index = i / 4;
    pixels.push([index % width, Math.floor(index / width), after.toString('hex', i, i + 3)]);
  }
  if (!pixels.length) throw Error('No visible RGB edits found');
  return { ...p, paint: { base: signature(data.source, p, data, before), pixels } };
}

export function applyPaint(tiles, p, animation, source, rgba) {
  if (signature(source, p, animation, rgba) !== p.paint.base)
    throw Error('Stale paint. Recheck the new clean sheet before transferring edits.');
  const size = p.size;
  function put(x, y, rgb) {
    const tile = Math.floor(y / size) * directions.length + Math.floor(x / size);
    const offset = 4 * ((y % size) * size + (x % size));
    const lit = tiles[tile].output.lit;
    if (!lit[offset + 3]) throw Error('Paint targets a transparent pixel');
    lit.write(rgb, offset, 3, 'hex');
  }
  if (p.paint.cells) visitCells(p.paint, p, directions, put);
  else for (const [x, y, rgb] of p.paint.pixels) put(x, y, rgb);
}
