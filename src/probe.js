import { loadModel, sampleRows, snapshot } from './model.js';
import { basis, directions, plan } from './plan.js';
import { raster } from './raster.js';
import { visibleParts } from './transmission.js';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { stage } from './storage.js';
import { sheet, tool } from './bake.js';
import { motionChecks } from './checks.js';
import { pinRecorder } from './pins.js';

// A vertex may move behind an opaque part, along the camera axis or by less
// than one sample. Keep the geometric and visible measurements separate.
function geometry(a, b, p) {
  let movedVertices = 0,
    maxMetres = 0;
  const views = directions.map((_, i) => basis(p, i));
  const maxPixels = views.map(() => 0);
  for (let part = 0; part < a.length; part++) {
    const before = a[part].pos,
      after = b[part].pos;
    for (let k = 0; k < before.length; k += 3) {
      const x = after[k] - before[k];
      const y = after[k + 1] - before[k + 1];
      const z = after[k + 2] - before[k + 2];
      if (x === 0 && y === 0 && z === 0) continue;
      movedVertices++;
      maxMetres = Math.max(maxMetres, Math.hypot(x, y, z) * p.scale);
      for (let i = 0; i < views.length; i++) {
        const { right: r, up: u } = views[i];
        const length = Math.hypot(x * r[0] + z * r[2], x * u[0] + y * u[1] + z * u[2]);
        maxPixels[i] = Math.max(maxPixels[i], length * p.scale * p.pixelsPerMeter);
      }
    }
  }
  return { movedVertices, maxMetres, maxPixels };
}

function pixels(a, b, tiles, size) {
  let peakAt = null;
  const mask = tiles && Buffer.alloc(a.length);
  let changedPixels = 0,
    coverageChanges = 0,
    peakByteDelta = 0;
  for (let i = 0; i < a.length; i += 4) {
    let delta = 0;
    for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(a[i + c] - b[i + c]));
    if (!delta) continue;
    changedPixels++;
    const edge = a[i + 3] !== b[i + 3];
    if (edge) coverageChanges++;
    if (mask) mask.writeUInt32BE(edge ? 0xffb665ff : 0x5bdbd1ff, i);
    if (delta > peakByteDelta) {
      peakByteDelta = delta;
      peakAt = [(i / 4) % size, Math.floor(i / 4 / size)];
    }
  }
  tiles?.push({ output: { source: a, sample: b, difference: mask } });
  return { changedPixels, coverageChanges, peakByteDelta, peakAt };
}

async function evaluate(source, input, tiles, checks, pins) {
  const p = plan(input);
  if (p.paint) throw Error('Probe needs a clean plan without paint');
  const controls = p.morphs?.length || p.poses?.some((row) => row.morphs?.length);
  if (!controls && p.clip === undefined) throw Error('Probe needs a clip or morph controls');
  const model = await loadModel(source, p);
  const { meshes, warnings } = visibleParts(model, p.omitTransmission);
  const measurements = checks === undefined ? null : motionChecks(model, meshes, p, checks);
  const recorder = pins ? pinRecorder(model, meshes, p) : undefined;
  const unmodified = () => meshes.map((m) => snapshot(m, p.normalMaps));
  const rest = controls ? null : unmodified();
  const rows = [];
  const lit = (parts, i, tile) => {
    const { bounds, output } = raster(parts, p, i, { min: Infinity, max: -Infinity }, tile, {
      litOnly: true,
    });
    recorder?.include(bounds);
    return output.lit;
  };
  const animation = sampleRows(model, meshes, p, (parts, sourceSeconds) => {
    measurements?.capture(parts);
    recorder?.record(parts);
    const baseline = rest ?? unmodified();
    const { movedVertices, maxMetres, maxPixels } = geometry(baseline, parts, p);
    const views = {};
    for (const [i, name] of directions.entries()) {
      views[name] = {
        maxPixels: maxPixels[i],
        ...pixels(
          lit(baseline, i),
          recorder ? recorder.tile((tile) => lit(parts, i, tile)) : lit(parts, i),
          tiles,
          p.size,
        ),
      };
    }
    rows.push({ sourceSeconds, movedVertices, maxMetres, views });
  });
  const report = {
    format: 'glb-to-2p5d/probe-1',
    tool,
    source: model.info.sha256,
    comparison: controls ? 'overrides-vs-source' : 'clip-vs-rest',
    plan: p,
    animation,
    rows,
    ...(measurements && { checks: measurements.finish(animation) }),
    warnings: [...model.info.warnings, ...warnings],
  };
  return { report, picks: recorder?.data };
}

export async function probe(source, input, destination, { checks, pins = false } = {}) {
  if (pins && destination === undefined) throw Error('Surface pins require --out');
  if (destination === undefined) return (await evaluate(source, input, undefined, checks)).report;
  return stage(destination, async (dir) => {
    const tiles = [];
    const { report, picks } = await evaluate(source, input, tiles, checks, pins);
    await Promise.all(
      ['source', 'sample', 'difference'].map(async (layer) => {
        const png = await sheet(tiles, report.plan.size, layer, directions.length).png().toBuffer();
        await writeFile(join(dir, layer + '.png'), png);
      }),
    );
    const template = await readFile(new URL('./probe.html', import.meta.url), 'utf8');
    const data = JSON.stringify(report).replaceAll('<', '\\u003c');
    await writeFile(
      join(dir, 'index.html'),
      template
        .replace('<!--PINS-->', () => JSON.stringify(picks ?? null))
        .replace('<!--PROBE-->', () => data),
    );
    await writeFile(join(dir, 'probe.json'), JSON.stringify(report, null, 2) + '\n');
    return report;
  });
}
