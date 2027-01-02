import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { readPack } from './pack.js';
import { hash } from './model.js';
import { inside, stage } from './storage.js';
import { directions } from './plan.js';
import { openRig, editorSkeleton, placementProject } from './repose.js';

// Use the reviewed pixels. Sampling joints omits the costly skinned mesh pass.
export async function review(dir, out) {
  return stage(out, async (tmp) => {
    const { manifest: m } = await readPack(dir);
    const data = await readFile(await inside(dir, 'lit.png'));
    if (hash(data) !== m.files['lit.png']) throw Error('Rig changed during review');
    const rig = await openRig(dir);
    try {
      const p = rig.plan,
        size = p.size;
      const pixels = await sharp(data, { limitInputPixels: 8388608 }).raw().toBuffer();
      const cells = [];
      let length = 0;
      for (let row = 0; row < p.frames; row++) {
        for (const [i, view] of directions.entries()) {
          const { pose } = rig.sample({ row, view, draw: false });
          if (pose.revision !== m.files['rig.json']) throw Error('Rig changed during review');
          const png = await sharp(pixels, {
            raw: { width: size * 8, height: size * p.frames, channels: 4 },
          })
            .extract({ left: i * size, top: row * size, width: size, height: size })
            .png()
            .toBuffer();
          const project = placementProject(p, editorSkeleton(pose, p), png);
          const bounds = m.boundsXYXYExclusive[cells.length];
          const cell = JSON.stringify({ project, sockets: pose.sockets, bounds });
          length += cell.length;
          if (length > 128 * 1024 * 1024)
            throw Error('Review exceeds 128 MiB. Use fewer rows or export a single pose.');
          cells.push(cell);
        }
      }
      const settings = {
        directions,
        animation: m.animation,
        size,
        pivot: p.pivot,
        ppm: p.pixelsPerMeter,
        rows: p.frames,
      };
      const body = (
        '{"settings":' +
        JSON.stringify(settings) +
        ',"cells":[' +
        cells.join(',') +
        ']}'
      ).replaceAll('<', '\\u003c');
      const template = await readFile(new URL('./rig-view.html', import.meta.url), 'utf8');
      await writeFile(
        join(tmp, 'index.html'),
        template.replace('<!--DATA-->', () => body),
      );
      return { out, rows: p.frames, views: directions.length };
    } finally {
      rig.dispose();
    }
  });
}
