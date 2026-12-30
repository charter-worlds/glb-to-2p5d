// A self-contained, asymmetric equipment case. The decal tests real embedded PNGs.
// Vertex, index and UV data are shared by all boxes. Lid details ride one animated hinge.
import { BoxGeometry, Color } from 'three';
import sharp from 'sharp';

export function builder() {
  const chunks = [];
  const json = {
    asset: { version: '2.0', generator: 'glb-to-2p5d example' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
  };
  let length = 0;
  function view(b) {
    const padding = (4 - (b.length % 4)) % 4;
    const i = json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: b.length }) - 1;
    chunks.push(b, Buffer.alloc(padding));
    length += b.length + padding;
    return i;
  }
  function attribute(data, type, fields = {}) {
    const count = data.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const bufferView = view(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    const componentType = data instanceof Uint16Array ? 5123 : 5126;
    return json.accessors.push({ bufferView, componentType, count, type, ...fields }) - 1;
  }
  function finish() {
    json.buffers = [{ byteLength: length }];
    const j = Buffer.from(JSON.stringify(json));
    const data = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
    const header = Buffer.alloc(20),
      bin = Buffer.alloc(8);
    header.write('glTF');
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(28 + data.length + length, 8);
    header.writeUInt32LE(data.length, 12);
    header.write('JSON', 16);
    bin.writeUInt32LE(length);
    bin.write('BIN\0', 4);
    return Buffer.concat([header, data, bin, ...chunks]);
  }
  return { json, attribute, view, finish };
}

export async function makeCase() {
  const { json: g, attribute: attr, view, finish } = builder();
  const cube = new BoxGeometry();
  const attributes = {
    POSITION: attr(cube.attributes.position.array, 'VEC3', {
      min: [-0.5, -0.5, -0.5],
      max: [0.5, 0.5, 0.5],
    }),
    NORMAL: attr(cube.attributes.normal.array, 'VEC3'),
    TEXCOORD_0: attr(cube.attributes.uv.array, 'VEC2'),
  };
  const indices = attr(cube.index.array, 'SCALAR');
  const label = Buffer.alloc(16 * 8 * 3);
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 16; i++) {
      const ink = (i < 6 && (i + j) % 5 < 2) || (i >= 7 && i < 14 && (j === 2 || j === 4));
      label.set(ink ? [34, 57, 58] : [255, 222, 141], (j * 16 + i) * 3);
    }
  const png = await sharp(label, { raw: { width: 16, height: 8, channels: 3 } })
    .png()
    .toBuffer();
  g.images = [{ mimeType: 'image/png', bufferView: view(png) }];
  g.textures = [{ source: 0 }];
  const palette = {
    shell: 0x337778,
    trim: 0x263c42,
    cream: 0xf8e5b9,
    brass: 0xf7b453,
    seal: 0xce5532,
    steel: 0x96aeaa,
    tag: 0xffffff,
  };
  const mesh = {};
  for (const [name, hex] of Object.entries(palette)) {
    const pbr = {
      baseColorFactor: [...new Color(hex).toArray(), 1],
      roughnessFactor: name === 'brass' ? 0.3 : 0.78,
      metallicFactor: 0,
    };
    if (name === 'tag') pbr.baseColorTexture = { index: 0 };
    const material = g.materials.push({ name, pbrMetallicRoughness: pbr }) - 1;
    mesh[name] = g.meshes.push({ name, primitives: [{ attributes, indices, material }] }) - 1;
  }
  const root = g.scenes[0].nodes;
  const hinge = { name: 'lid', translation: [0, 0.64, -0.36], children: [] };
  root.push(g.nodes.push(hinge) - 1);
  function box(name, translation, scale, parent = root) {
    parent.push(g.nodes.push({ mesh: mesh[name], translation, scale }) - 1);
  }
  box('trim', [0, 0.08, 0], [1.12, 0.16, 0.76]);
  box('shell', [0, 0.37, 0], [1.1, 0.52, 0.74]);
  box('trim', [0, 0.62, 0], [1.14, 0.055, 0.76]);
  for (const x of [-0.46, 0.46]) {
    box('steel', [x, 0.35, 0], [0.09, 0.53, 0.77]);
    box('trim', [x, 0.16, 0], [0.14, 0.08, 0.79]);
    box('brass', [x, 0.55, 0.406], [0.14, 0.17, 0.055]);
    box('trim', [x, 0.56, 0.437], [0.07, 0.038, 0.012]);
    box('seal', [x, 0.089, 0.36], [0.105, 0.178, 0.79], hinge.children);
  }
  for (const x of [-0.57, 0.57]) {
    box('trim', [x, 0.38, 0], [0.075, 0.17, 0.35]);
    box('brass', [x, 0.4, 0], [0.11, 0.055, 0.31]);
  }
  box('tag', [-0.103, 0.39, 0.38], [0.44, 0.22, 0.028]);
  box('seal', [0.248, 0.38, 0.38], [0.08, 0.48, 0.035]);
  box('cream', [0, 0.084, 0.36], [1.14, 0.16, 0.76], hinge.children);
  box('trim', [0, 0.18, 0.36], [0.42, 0.04, 0.21], hinge.children);
  box('brass', [0, 0.21, 0.36], [0.29, 0.046, 0.073], hinge.children);
  const input = attr(new Float32Array([0, 0.5, 1]), 'SCALAR', { min: [0], max: [1] });
  const output = attr(new Float32Array([0, 0, 0, 1, -0.5, 0, 0, Math.sqrt(0.75), 0, 0, 0, 1]), 'VEC4');
  g.animations = [
    {
      name: 'Unlatch',
      channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
      samplers: [{ input, output }],
    },
  ];
  return finish();
}
