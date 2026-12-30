import { crc32, deflateSync } from 'node:zlib';
import { directions } from './plan.js';

function u32(n) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(n);
  return bytes;
}

function chunk(type, ...parts) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), ...parts]);
  return Buffer.concat([u32(body.length - 4), body, u32(crc32(body))]);
}

// PNG 3, animated PNG chunks. Encode every tile at its original size, with
// SOURCE blending so transparent pixels erase the previous silhouette.
function animate(tiles, column, size, animation) {
  const { times, duration, loop } = animation;
  const count = times.length;
  let denominator = 1000,
    numerator;
  if (!animation.sourceTimes) {
    const step = duration / (loop ? count : count - 1);
    denominator = Math.min(60000, Math.floor(65535 / step));
    numerator = Math.round(step * denominator);
    if (!denominator || !numerator)
      throw Error('Frame interval is outside animated PNG timing limits');
  }
  const chunks = [
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', u32(size), u32(size), Buffer.from([8, 6, 0, 0, 0])),
    chunk('sRGB', Buffer.from([0])),
    chunk('acTL', u32(count), u32(loop ? 0 : 1)),
  ];
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  let seq = 0;
  for (let i = 0; i < count; i++) {
    const control = Buffer.alloc(26);
    control.writeUInt32BE(seq++, 0);
    control.writeUInt32BE(size, 4);
    control.writeUInt32BE(size, 8);
    if (animation.sourceTimes) {
      // Selected poses have explicit exposure, including the final one-shot frame.
      const end = times[i + 1] ?? duration;
      control.writeUInt16BE(Math.round((end - times[i]) * 1000), 20);
    } else {
      // The legacy one-shot reaches its last sample at duration.
      control.writeUInt16BE(!loop && i === count - 1 ? 0 : numerator, 20);
    }
    control.writeUInt16BE(denominator, 22);
    chunks.push(chunk('fcTL', control));
    const pixels = tiles[i * directions.length + column].output.lit;
    for (let y = 0; y < size; y++) {
      // Each scanline starts with a zero filter byte.
      pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }
    const data = deflateSync(raw);
    chunks.push(i === 0 ? chunk('IDAT', data) : chunk('fdAT', u32(seq++), data));
  }
  return Buffer.concat([...chunks, chunk('IEND')]);
}

// Sprite Motion v3 embeds one image per character. Place the projected
// anchor at canvas (0, 0). The editor's vertical coordinate increases upward.
export function* motionFiles(tiles, { size, pivot, pixelsPerMeter }, animation) {
  const height = size / pixelsPerMeter;
  const cx = (size / 2 - pivot[0]) / pixelsPerMeter;
  const cz = (pivot[1] - size / 2) / pixelsPerMeter;
  const characters = [];
  for (const [column, name] of directions.entries()) {
    const image = animate(tiles, column, size, animation);
    yield ['motion/' + name + '.png', image];
    const src = 'data:image/png;base64,' + image.toString('base64');
    characters.push({
      id: 'c' + (column + 1),
      name: name.replaceAll('_', ' '),
      sprite: { src, aspect: 1, cx, cz, height, opacity: 1, visible: true },
      view: { x: cx - height / 2, y: -cz - height / 2, w: height, h: height },
      skeleton: null,
      weapons: [],
    });
  }
  const project = {
    format: 'sprite-motion.project',
    version: 3,
    activeChar: characters[0].id,
    characters,
    library: [],
    presets: [],
  };
  yield ['sprite-motion.project.json', Buffer.from(JSON.stringify(project) + '\n')];
}
