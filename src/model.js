import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { timing } from './plan.js';
import { describeMorphs, morphInstances, overrides } from './morphs.js';
import { transmissionParts } from './transmission.js';
import sharp from 'sharp';
import {
  AnimationMixer,
  Box3,
  DataTexture,
  LoopOnce,
  Matrix3,
  PropertyBinding,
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
    // Replace the loader's browser-only WebP handler with the embedded CPU decoder.
    name: 'EXT_texture_webp',
    async loadTexture(i) {
      const texture = parser.json.textures[i];
      const { sampler } = texture;
      const source = texture.extensions?.EXT_texture_webp?.source ?? texture.source;
      const { bufferView } = parser.json.images[source];
      if (!cache.has(source)) {
        const bytes = await parser.getDependency('bufferView', bufferView);
        const image = sharp(Buffer.from(bytes), { limitInputPixels: 4096 * 4096 });
        const { format, pages } = await image.metadata();
        if ('image/' + format !== parser.json.images[source].mimeType || (pages ?? 1) !== 1)
          throw Error('Expected one static image matching its embedded MIME type');
        cache.set(
          source,
          image.toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
        );
      }
      const { data, info } = await cache.get(source);
      const tex = new DataTexture(data, info.width, info.height);
      const s = parser.json.samplers?.[sampler] ?? {};
      tex.wrapS = wrapping.get(s.wrapS ?? 10497);
      tex.wrapT = wrapping.get(s.wrapT ?? 10497);
      tex.flipY = false;
      return tex;
    },
  };
}

export async function loadModel(file, { normalMaps = false } = {}) {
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
      (i) => i.uri != null || i.bufferView == null || !/^image\/(png|jpeg|webp)$/.test(i.mimeType),
    )
  ) {
    throw Error(
      'Use a self-contained GLB with embedded PNG/JPEG/WebP textures',
    );
  }
  for (const texture of json.textures ?? []) {
    const ext = texture.extensions?.EXT_texture_webp;
    if (
      ext !== undefined &&
      (!json.extensionsUsed?.includes('EXT_texture_webp') ||
        !Number.isSafeInteger(ext?.source) ||
        json.images?.[ext.source]?.mimeType !== 'image/webp' ||
        (texture.source === undefined && !json.extensionsRequired?.includes('EXT_texture_webp')))
    )
      throw Error('Invalid embedded WebP source or missing required extension');
    if (json.images?.[texture.source]?.mimeType === 'image/webp')
      throw Error('Declare the WebP source through EXT_texture_webp');
  }
  const supported = new Set([
    'EXT_texture_webp',
    'KHR_materials_unlit',
    'KHR_materials_emissive_strength',
    'KHR_texture_transform',
    'KHR_mesh_quantization',
  ]);
  const extras = (json.extensionsUsed ?? []).filter((e) => !supported.has(e));
  const required = (json.extensionsRequired ?? []).filter((e) => !supported.has(e));
  if (required.length || extras.some((e) => /draco|basisu|meshopt|instancing/i.test(e))) {
    throw Error(
      'Use an uncompressed master. Unsupported extension: ' +
        [...new Set([...extras, ...required])].join(', '),
    );
  }
  if (json.materials?.some((m) => m.alphaMode === 'BLEND'))
    throw Error('Translucent BLEND needs compositing. Use MASK or OPAQUE.');
  const warnings = extras.map((e) => 'Only core PBR channels sampled for ' + e);
  if (!normalMaps && json.materials?.some((m) => m.normalTexture))
    warnings.push('Surface normals only. Tangent normal maps are omitted.');
  if (json.materials?.some((m) => (m.pbrMetallicRoughness?.metallicFactor ?? 1) > 0))
    warnings.push('Metalness is not stored in the Foundry RGB mask.');
  const loader = new GLTFLoader().register(images).register(morphInstances);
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
      normalMaps && obj.material.normalMap,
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
  if (info.skins) info.joints = new Set(meshes.flatMap((m) => m.skeleton?.bones ?? [])).size;
  describeMorphs(meshes, animations, info);
  const transmission = transmissionParts(gltf.parser, meshes, info);
  const nodeIndices = new Map();
  scene.traverse((node) => {
    const index = gltf.parser.associations.get(node)?.nodes;
    if (index !== undefined) nodeIndices.set(node, index);
  });
  return { scene, meshes, animations, info, transmission, nodeIndices };
}

// On a stored key the interpolation branch can depend on the *next* rotation.
// A sparse track may return q, a dense track q / |q| at that same instant.
// Restore only exact authored samples. Let the mixer handle curves and subframes.
function keyedRotations(scene, anim) {
  const suffix = '.quaternion';
  const bindings = [];
  for (const track of anim.tracks) {
    if (!track.name.endsWith(suffix) || track.getValueSize() !== 4) continue;
    const node = PropertyBinding.findNode(scene, track.name.slice(0, -suffix.length));
    if (node) bindings.push({ node, track });
  }
  return (t) => {
    for (const {
      node,
      track: { times, values },
    } of bindings) {
      let lo = 0,
        hi = times.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (times[mid] < t) lo = mid + 1;
        else hi = mid;
      }
      if (times[lo] === t) node.quaternion.fromArray(values, lo * 4).normalize();
    }
  };
}

export function timeline(model, settings) {
  const { clip, frames, loop } = settings;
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
  const clock = timing(settings, anim.duration);
  const restoreKeys = settings.exactRotations && keyedRotations(model.scene, anim);
  const action = mixer.clipAction(anim);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  return {
    ...clock,
    name: anim.name,
    pose(t) {
      action.reset().play();
      mixer.setTime(t);
      if (restoreKeys) restoreKeys(t);
      model.scene.updateMatrixWorld(true);
    },
    dispose() {
      action.stop();
      model.scene.updateMatrixWorld(true);
    },
  };
}

// Override only while sampling the mesh, leaving mixer-owned values untouched between poses.
export function shapeSampler(meshes, { morphs, normalMaps = false }, pose) {
  const controls = overrides(meshes, morphs, pose);
  return (m) => {
    const values = controls.get(m);
    if (!values) return snapshot(m, normalMaps);
    const original = m.morphTargetInfluences;
    m.morphTargetInfluences = original.slice();
    try {
      for (const [index, value] of values) m.morphTargetInfluences[index] = value;
      return snapshot(m, normalMaps);
    } finally {
      m.morphTargetInfluences = original;
    }
  };
}

// Share exactly the same source times and override precedence between probe and bake.
export function sampleRows(model, meshes, p, visit, drive) {
  const clock = timeline(model, p);
  const { times, duration, name, sourceTimes } = clock;
  try {
    for (const [row, time] of (sourceTimes ?? times).entries()) {
      const sample = shapeSampler(model.meshes, p, p.poses?.[row].morphs);
      clock.pose(time);
      drive?.(time);
      visit(meshes.map(sample), time);
    }
  } finally {
    clock.dispose?.();
  }
  return { name, duration, loop: p.loop, times, ...(sourceTimes && { sourceTimes }) };
}

// Evaluate skin, morph and node transforms once per pose. Positions are in source metres.
export function snapshot(mesh, normalMaps = false) {
  const geo = mesh.geometry,
    count = geo.attributes.position.count;
  const pos = new Float64Array(count * 3),
    normal = new Float32Array(count * 3);
  const reversed = mesh.matrixWorld.determinant() < 0;
  const tangent = normalMaps && mesh.material.normalMap ? new Float32Array(count * 4) : null;
  const basis = geo.attributes.tangent;
  if (tangent && (basis?.itemSize !== 4 || basis.count !== count))
    throw Error(
      'Normal maps need exported glTF TANGENT vectors. Bake with tangents or disable normalMaps.',
    );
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
    if (tangent) {
      const w = basis.getW(i);
      if (Math.abs(w) !== 1) throw Error('Expected tangent handedness +1 or -1');
      n.fromBufferAttribute(basis, i);
      if (mesh.isSkinnedMesh) {
        mesh.applyBoneTransform(i, v.set(n.x, n.y, n.z, 0));
        n.set(v.x, v.y, v.z);
      }
      n.transformDirection(mesh.matrixWorld).toArray(tangent, i * 4);
      tangent[i * 4 + 3] = reversed ? -w : w;
    }
  }
  return { pos, normal, tangent, geo, material: mesh.material, reversed };
}
