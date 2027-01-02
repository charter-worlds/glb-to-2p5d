import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Vector3 } from 'three';
import sharp from 'sharp';
import { hash, loadModel, timeline, shapeSampler } from './model.js';
import { stage } from './storage.js';
import { basis, directions, plan } from './plan.js';
import { projectPoint, resolveSockets } from './bake.js';
import { raster } from './raster.js';
import { visibleParts } from './transmission.js';
import { compose, fields } from './passage.js';

const save = (path, value) => writeFile(path, JSON.stringify(value, null, 2) + '\n');
const round = (x) => Math.round(x * 100) / 100;

function framing(score) {
  const {
    fps = 30,
    views = ['front_left'],
    chapters = [],
    durationMs,
    plan: settings = {},
    title = 'Movement study',
  } = score;
  if (
    !Number.isInteger(fps) ||
    fps < 1 ||
    fps > 60 ||
    !Array.isArray(views) ||
    !views.length ||
    new Set(views).size !== views.length ||
    views.some((v) => !directions.includes(v))
  )
    throw Error('Expected 1–60 fps and distinct views');
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    !Array.isArray(chapters) ||
    chapters.length > 32
  )
    throw Error('Check title or chapters');
  for (const [i, c] of chapters.entries()) {
    fields(c, ['ms', 'label']);
    if (
      !Number.isInteger(c.ms) ||
      (!i && c.ms !== 0) ||
      (i && chapters[i - 1].ms >= c.ms) ||
      c.ms >= durationMs ||
      typeof c.label !== 'string' ||
      !c.label.trim()
    )
      throw Error('Use ordered, labelled chapters beginning at 0 ms');
  }
  const p = plan(settings);
  if (['clip', 'loop', 'frames', 'poses', 'paint', 'exactRotations'].some((k) => k in settings))
    throw Error('A passage owns its drawing times');
  const frames = Math.ceil((durationMs * fps) / 1000);
  if (frames * views.length * score.takes?.length > 32000 || frames * p.size * p.size > 420000000)
    throw Error('Reduce the review size, frame count, views or takes');
  return { title, fps, views, chapters, frames, p };
}

// Pack only nonempty rectangles, retaining exact pixel offsets. One short
// strip per page bounds memory while scrubbing a long performance.
function pageWriter(dir, stem, size) {
  const frames = [],
    pages = [],
    files = {};
  const cols = 1536;
  let x = 0,
    y = 0,
    row = 0,
    batch = [];
  async function flush() {
    if (!batch.length) return;
    const height = y + row;
    const bytes = Buffer.alloc(cols * height * 4);
    for (const { lit, rect } of batch) {
      const [, dx, dy, w, h, sx, sy] = rect;
      for (let r = 0; r < h; r++) {
        const start = ((r + sy) * size + sx) * 4;
        lit.copy(bytes, ((r + dy) * cols + dx) * 4, start, start + w * 4);
      }
    }
    const file = stem + '-' + pages.length + '.png';
    const png = await sharp(bytes, { raw: { width: cols, height, channels: 4 } })
      .png({ compressionLevel: 3 })
      .toBuffer();
    await writeFile(join(dir, file), png);
    files[file] = hash(png);
    pages.push(file);
    batch = [];
    x = y = row = 0;
  }
  async function add(tile, marks) {
    const [sx, sy, right, bottom] = tile.bounds,
      w = right - sx,
      h = bottom - sy;
    if (x + w > cols) {
      x = 0;
      y += row;
      row = 0;
    }
    if (y + h > 1536 || batch.length >= 64) await flush();
    const rect = [pages.length, x, y, w, h, sx, sy, marks];
    batch.push({ lit: tile.output.lit, rect });
    frames.push(rect);
    x += w;
    row = Math.max(row, h);
  }
  return { add, flush, frames, pages, files };
}

export async function review(file, score, dir, report) {
  const { title, fps, views, chapters, frames, p } = framing(score);
  const model = await loadModel(file, p);
  if (model.info.sha256 !== report.output) throw Error('Passage changed before review');
  const { meshes, warnings } = visibleParts(model, p.omitTransmission);
  const sample = shapeSampler(model.meshes, p);
  const sockets = resolveSockets(model, p);
  const bases = views.map((v) => basis(p, directions.indexOf(v)));
  const bounds = views.map(() => [p.size, p.size, 0, 0]);
  const files = {},
    takes = [];
  for (const [clip, take] of score.takes.entries()) {
    const { person, style, note = '', legs = [] } = take;
    const feet = resolveSockets(model, {
      sockets: legs.map((l) => ({ name: l.foot, node: l.foot })),
    });
    const sheets = views.map((_, j) => pageWriter(dir, 'strip-' + clip + '-' + j, p.size));
    const clock = timeline(model, plan({ clip, exactRotations: true }));
    try {
      for (let i = 0; i < frames; i++) {
        clock.pose(Math.min(clock.duration, Math.fround(i / fps)));
        const parts = meshes.map(sample);
        for (const [j, v] of views.entries()) {
          const vec = (pos) => projectPoint(pos, p, bases[j]).slice(0, 2).map(round);
          const marks = feet.map(({ node }, leg) => {
            const q = node.getWorldPosition(new Vector3()),
              lift = q.y - legs[leg].at[1];
            return [...vec(q.setY(0)), round(lift)];
          });
          for (const { node, offset } of sockets)
            marks.push(vec(offset.clone().applyMatrix4(node.matrixWorld)));
          const tile = raster(parts, p, directions.indexOf(v), { min: Infinity, max: -Infinity }, undefined, {
            litOnly: true,
          });
          await sheets[j].add(tile, marks);
          const b = bounds[j];
          for (let a = 0; a < 4; a++) b[a] = (a < 2 ? Math.min : Math.max)(b[a], tile.bounds[a]);
        }
      }
    } finally {
      clock.dispose();
    }
    for (const s of sheets) {
      await s.flush();
      Object.assign(files, s.files);
    }
    takes.push({
      person,
      style,
      note,
      feet: feet.length,
      sheets: sheets.map(({ frames, pages }) => ({ frames, pages })),
    });
  }
  const floor = bases.map((b) =>
    [new Vector3(), new Vector3(1, 0, 0), new Vector3(0, 0, 1)].map((pt) =>
      projectPoint(pt, p, b).slice(0, 2),
    ),
  );
  const data = {
    title,
    fps,
    views,
    chapters,
    frames,
    bounds,
    floor,
    takes,
    duration: score.durationMs,
    loop: score.loop ?? false,
    size: p.size,
    ppm: p.pixelsPerMeter * p.scale,
    sockets: sockets.map((s) => s.name),
  };
  const html = await readFile(new URL('./rehearsal.html', import.meta.url), 'utf8');
  const page = html.replace('<!--PASSAGE-->', () =>
    JSON.stringify(data).replaceAll('<', '\\u003c'),
  );
  await writeFile(join(dir, 'index.html'), page);
  return {
    ...report,
    fps,
    views,
    framesPerTake: frames,
    drawings: frames * views.length * takes.length,
    warnings: [...model.info.warnings, ...warnings],
    files: { ...files, 'index.html': hash(page) },
  };
}

export async function rehearse(source, score, dest) {
  return stage(dest, async (dir) => {
    framing(score);
    const file = join(dir, 'rehearsal.glb');
    const report = await compose(source, score, file);
    const result = await review(file, score, dir, report);
    await save(join(dir, 'score.json'), score);
    await save(join(dir, 'report.json'), result);
    return result;
  });
}
