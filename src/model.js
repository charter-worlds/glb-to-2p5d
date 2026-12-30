import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';
import {
  AnimationMixer,
  Box3,
  DataTexture,
  LoopOnce,
  Matrix3,
  Vector3,
  Vector4,
  ClampToEdgeWrapping,
  RepeatWrapping,
  MirroredRepeatWrapping,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const hash = (data) => createHash('sha256').update(data).digest('hex');
const wrapping = new Map([
  [33071, ClampToEdgeWrapping],
  [33648, MirroredRepeatWrapping],
  [10497, RepeatWrapping],
]);

// Decode the GLB's own image buffer views in Node. No browser, URL or sibling files.
function images(parser) {
  const cache = new Map();
  return {
    name: 'inline_materials',
    async loadTexture(i) {
      const { source, sampler } = parser.json.textures[i];
      const { bufferView } = parser.json.images[source];
      if (!cache.has(bufferView)) {
        const bytes = await parser.getDependency('bufferView', bufferView);
        cache.set(
          bufferView,
          sharp(Buffer.from(bytes), { limitInputPixels: 4096 * 4096 })
            .toColourspace('srgb')
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true }),
        );
      }
      const { data, info } = await cache.get(bufferView);
      const tex = new DataTexture(data, info.width, info.height);
      const s = parser.json.samplers?.[sampler] ?? {};
      tex.wrapS = wrapping.get(s.wrapS ?? 10497);
      tex.wrapT = wrapping.get(s.wrapT ?? 10497);
      tex.flipY = false;
      return tex;
    },
  };
}

export async function loadModel(file) {
  if ((await stat(file)).size > 256 * 1024 ** 2) throw Error('GLB exceeds 256 MiB');
  const data = await readFile(file);
  if (
    data.length < 20 ||
    data.toString('ascii', 0, 4) !== 'glTF' ||
    data.readUInt32LE(4) !== 2 ||
    data.readUInt32LE(8) !== data.length ||
    data.toString('ascii', 16, 20) !== 'JSON'
  ) {
    throw Error('Expected a complete binary glTF 2.0 file');
  }
  const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  if (
    json.asset?.version !== '2.0' ||
    json.buffers?.length !== 1 ||
    json.buffers[0].uri != null ||
    json.images?.some(
      (i) => i.uri != null || i.bufferView == null || !/^image\/(png|jpeg)$/.test(i.mimeType),
    )
  ) {
    throw Error('Use a self-contained GLB with embedded PNG/JPEG textures, e.g. the Facet master');
  }
  const supported = new Set([
    'KHR_materials_unlit',
    'KHR_materials_emissive_strength',
    'KHR_texture_transform',
    'KHR_mesh_quantization',
  ]);
  const extras = (json.extensionsUsed ?? []).filter((e) => !supported.has(e));
  const required = (json.extensionsRequired ?? []).filter((e) => !supported.has(e));
  if (required.length || extras.some((e) => /draco|basisu|meshopt|instancing|texture_webp/i.test(e))) {
    throw Error(
      'Use an uncompressed master. Unsupported extension: ' +
        [...new Set([...extras, ...required])].join(', '),
    );
  }
  if (json.materials?.some((m) => m.alphaMode === 'BLEND'))
    throw Error('Translucent BLEND needs compositing. Use MASK or OPAQUE.');
  const warnings = extras.map((e) => 'Only core PBR channels sampled for ' + e);
  if (json.materials?.some((m) => m.normalTexture))
    warnings.push('Surface normals only. Tangent normal maps are omitted.');
  if (json.materials?.some((m) => (m.pbrMetallicRoughness?.metallicFactor ?? 1) > 0))
    warnings.push('Metalness is not stored in the Foundry RGB mask.');
  const loader = new GLTFLoader().register(images);
  const gltf = await loader.parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
    '',
  );
  const { scene, animations } = gltf;
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverseVisible((obj) => {
    if (obj.isPoints || obj.isLine || obj.isInstancedMesh)
      throw Error('Only triangle meshes are supported');
    if (!obj.isMesh) return;
    if (Array.isArray(obj.material)) throw Error('Split material groups into glTF primitives');
    if (!obj.geometry.attributes.normal) obj.geometry.computeVertexNormals();
    for (const t of [
      obj.material.map,
      obj.material.roughnessMap,
      obj.material.aoMap,
      obj.material.emissiveMap,
    ]) {
      if (!t) continue;
      t.updateMatrix();
      if (!obj.geometry.attributes[t.channel ? 'uv' + t.channel : 'uv'])
        throw Error('Texture needs matching UV coordinates');
    }
    meshes.push(obj);
  });
  if (!meshes.length) throw Error('No visible triangle meshes in default scene');
  const bounds = new Box3().setFromObject(scene, true);
  const info = {
    sha256: hash(data),
    generator: json.asset.generator ?? null,
    meshes: meshes.length,
    skins: meshes.filter((m) => m.isSkinnedMesh).length,
    images: json.images?.length ?? 0,
    bounds: [bounds.min.toArray(), bounds.max.toArray()],
    clips: animations.map((a, index) => ({ index, name: a.name, seconds: a.duration })),
    warnings,
  };
  return { scene, meshes, animations, info };
}

export function timeline(model, { clip, frames, loop }) {
  if (clip === undefined) {
    if (frames !== 1 || loop) throw Error('Select a clip for animation');
    return { times: [0], pose() {} };
  }
  const found = model.animations.filter((a, i) =>
    typeof clip === 'number' ? i === clip : a.name === clip,
  );
  if (found.length !== 1 || !(found[0].duration > 0))
    throw Error('Choose a unique nonempty clip by index or name');
  const anim = found[0],
    mixer = new AnimationMixer(model.scene);
  const action = mixer.clipAction(anim);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const times = Array.from(
    { length: frames },
    (_, i) => (anim.duration * i) / Math.max(1, loop ? frames : frames - 1),
  );
  return {
    times,
    name: anim.name,
    duration: anim.duration,
    pose(t) {
      action.reset().play();
      mixer.setTime(t);
      model.scene.updateMatrixWorld(true);
    },
  };
}

// Evaluate skin, morph and node transforms once per pose. Positions are in source metres.
export function snapshot(mesh) {
  const geo = mesh.geometry,
    count = geo.attributes.position.count;
  const pos = new Float64Array(count * 3),
    normal = new Float32Array(count * 3);
  const matrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
  const p = new Vector3(),
    n = new Vector3(),
    delta = new Vector3(),
    v = new Vector4();
  for (let i = 0; i < count; i++) {
    mesh
      .getVertexPosition(i, p)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(pos, 3 * i);
    if (!Number.isFinite(p.x + p.y + p.z)) throw Error('Non-finite vertex');
    n.fromBufferAttribute(geo.attributes.normal, i);
    for (const [j, attr] of (geo.morphAttributes.normal ?? []).entries()) {
      delta.fromBufferAttribute(attr, i);
      if (!geo.morphTargetsRelative) delta.sub(v.fromBufferAttribute(geo.attributes.normal, i));
      n.addScaledVector(delta, mesh.morphTargetInfluences[j]);
    }
    if (mesh.isSkinnedMesh) {
      mesh.applyBoneTransform(i, v.set(n.x, n.y, n.z, 0));
      n.set(v.x, v.y, v.z);
    }
    n.applyNormalMatrix(matrix).toArray(normal, i * 3);
  }
  return { pos, normal, geo, material: mesh.material, reversed: mesh.matrixWorld.determinant() < 0 };
}
