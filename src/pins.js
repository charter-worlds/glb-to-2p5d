import { deflateSync } from 'node:zlib';
import { endianness } from 'node:os';
import { basis, directions } from './plan.js';

function encode(array) {
  const data = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  if (endianness() !== 'LE') data.swap32();
  return deflateSync(data, { level: 1 }).toString('base64');
}

// Private to the offline page. probe.json and the sprite sheets never carry
// geometry. Use a separate compressed block per drawing and per camera tile.
export function pinRecorder(model, meshes, p) {
  let vertices = 0,
    faces = 0;
  const parts = meshes.map((mesh) => {
    const start = faces,
      offset = vertices;
    vertices += mesh.geometry.attributes.position.count;
    faces += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    return { part: model.meshes.indexOf(mesh), start, offset };
  });
  if (!Number.isInteger(faces) || (vertices * p.frames + faces) * 12 > 64 * 1024 ** 2)
    throw Error('Surface pin data exceeds 64 MiB. Use fewer drawings or a lighter mesh.');
  const indices = new Uint32Array(3 * faces);
  for (const [i, { geometry: g }] of meshes.entries()) {
    const { start, offset } = parts[i];
    const count = g.index?.count ?? g.attributes.position.count;
    for (let j = 0; j < count; j++) indices[start * 3 + j] = offset + (g.index?.array[j] ?? j);
  }
  const data = {
    parts,
    extent: 0,
    indices: encode(indices),
    views: directions.map((_, i) => basis(p, i)),
    positions: [],
    tiles: [],
  };
  const starts = parts.map((m) => m.start);
  return {
    data,
    include([x0, y0, x1, y1]) {
      data.extent = Math.max(
        data.extent,
        p.size - 2 * x0,
        p.size - 2 * y0,
        2 * x1 - p.size,
        2 * y1 - p.size,
      );
    },
    record(inputs) {
      const pos = new Float32Array(vertices * 3);
      inputs.forEach(({ pos: xyz }, i) => pos.set(xyz, parts[i].offset * 3));
      data.positions.push(encode(pos));
    },
    tile(draw) {
      const hits = new Uint32Array(p.size * p.size * 2);
      const pixels = draw({ starts, hits });
      data.tiles.push(encode(hits));
      return pixels;
    },
  };
}
