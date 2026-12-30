// Keep the original geometry, skins, material data and untouched animation
// channels byte-for-byte. Only add accessors for new times and changed tracks.
export function clipWriter(bytes) {
  const boundary = 20 + bytes.readUInt32LE(12);
  const g = JSON.parse(bytes.toString('utf8', 20, boundary));
  if (
    boundary + 8 > bytes.length ||
    bytes.toString('ascii', boundary + 4, boundary + 8) !== 'BIN\0' ||
    boundary + 8 + bytes.readUInt32LE(boundary) !== bytes.length ||
    boundary % 4 ||
    bytes.length % 4 ||
    bytes.readUInt32LE(boundary) < g.buffers[0].byteLength
  )
    throw Error('Direct requires one aligned GLB binary chunk');
  const chunks = [bytes.subarray(boundary + 8)];
  let length = chunks[0].length;
  const animations = [];
  function append(values, type) {
    const data = Buffer.alloc(values.length * 4);
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(Math.fround(values[i]))) throw Error('Non-finite motion key');
      data.writeFloatLE(values[i], 4 * i);
    }
    if (length + data.length > 256 * 1024 * 1024) throw Error('Directed GLB exceeds 256 MiB');
    const bufferView =
      g.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: data.length }) - 1;
    chunks.push(data);
    length += data.length;
    const count = values.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
    const bounds = type === 'SCALAR' ? { min: [values[0]], max: [values.at(-1)] } : {};
    return g.accessors.push({ bufferView, componentType: 5126, count, type, ...bounds }) - 1;
  }
  return {
    json: g,
    add(index, name, times, edits) {
      // A continuous passage supplies its full set of tracks on a new clock.
      const src = index === null ? { channels: [] } : g.animations[index];
      const channels = [],
        samplers = [];
      function channel(target, sampler) {
        channels.push({ target, sampler: samplers.push(sampler) - 1 });
      }
      for (const c of src.channels) {
        if (!edits.some((e) => e.node === c.target.node && e.path === c.target.path))
          channel(c.target, src.samplers[c.sampler]);
      }
      if (edits.length) {
        const input = append(times, 'SCALAR');
        for (const { node, path, values } of edits) {
          const output = append(values, path === 'rotation' ? 'VEC4' : 'VEC3');
          channel({ node, path }, { input, output, interpolation: 'LINEAR' });
        }
      }
      animations.push({ name, channels, samplers });
    },
    finish() {
      g.animations = animations;
      g.buffers[0].byteLength = length;
      const text = Buffer.from(JSON.stringify(g));
      const size = text.length + ((4 - (text.length % 4)) % 4);
      const head = Buffer.alloc(20 + size + 8, 32);
      head.write('glTF');
      head.writeUInt32LE(2, 4);
      head.writeUInt32LE(head.length + length, 8);
      head.writeUInt32LE(size, 12);
      head.write('JSON', 16);
      text.copy(head, 20);
      head.writeUInt32LE(length, 20 + size);
      head.write('BIN\0', 24 + size);
      return Buffer.concat([head, ...chunks]);
    },
  };
}
