import { BufferAttribute } from 'three';

// A glTF node owns one weight vector. GLTFLoader splits material primitives into
// child meshes and cloned instances can reuse those children's names.
const owner = new WeakMap();
export function morphInstances(parser) {
  return {
    name: 'SpriteMorphInstances',
    createNodeMesh(index) {
      const node = parser.json.nodes[index];
      const def = parser.json.meshes?.[node.mesh];
      if (!def?.primitives.some((p) => p.targets?.length)) return null;
      return parser.createNodeMesh(index).then((instance) => {
        const parts = instance.isMesh ? [instance] : instance.children;
        if (!instance.name && !node.name) instance.name = parser.createUniqueName('node_' + index);
        for (const [i, part] of parts.entries()) {
          if (!part.morphTargetInfluences) continue;
          owner.set(part, instance);
          // An empty child name makes Three bind its animation by UUID. Only the
          // logical node's stable name is exposed in plans and manifests.
          if (part !== instance) part.name = '';
          // The loader substitutes base attributes for missing target entries.
          // For relative deltas an omitted channel must contribute exactly zero.
          const geo = part.geometry;
          for (const [name, semantic] of [
            ['position', 'POSITION'],
            ['normal', 'NORMAL'],
          ]) {
            const attrs = geo.morphAttributes[name];
            if (!attrs) continue;
            let zero;
            for (const [j, target] of def.primitives[i].targets.entries()) {
              if (target[semantic] !== undefined) continue;
              zero ??= new BufferAttribute(new Float32Array(geo.attributes[name].count * 3), 3);
              attrs[j] = zero;
            }
          }
        }
        return instance;
      });
    },
  };
}

function groups(meshes) {
  const byNode = new Map();
  for (const m of meshes) {
    if (!m.morphTargetInfluences?.length) continue;
    const node = owner.get(m) ?? m;
    if (!byNode.has(node)) byNode.set(node, []);
    byNode.get(node).push(m);
  }
  return byNode;
}

// Read the track's actual keys. CUBICSPLINE stores incoming/value/outgoing
// triples. Nonzero tangents between equal keys can still move a control.
function activity(track, names) {
  const cubic = !!track.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline;
  const stride = names.length * (cubic ? 3 : 1);
  const values = track.values;
  const varying = [];
  let minKey = Infinity,
    maxKey = -Infinity;
  for (const [i, name] of names.entries()) {
    let changed = false;
    const start = i + (cubic ? names.length : 0);
    for (let j = start; j < values.length; j += stride) {
      minKey = Math.min(minKey, values[j]);
      maxKey = Math.max(maxKey, values[j]);
      if (
        values[j] !== values[start] ||
        (cubic &&
          j > start &&
          (values[j - names.length] !== 0 || values[j - 2 * names.length] !== 0))
      )
        changed = true;
    }
    if (changed) varying.push(name);
  }
  return { varying, minKey, maxKey };
}

export function describeMorphs(meshes, animations, info) {
  const bindings = new Map();
  for (const [node, parts] of groups(meshes)) {
    const first = parts[0];
    const targets = Object.keys(first.morphTargetDictionary).sort(
      (a, b) => first.morphTargetDictionary[a] - first.morphTargetDictionary[b],
    );
    if (targets.length !== first.morphTargetInfluences.length)
      throw Error('Missing or duplicate morph names on ' + node.name);
    const control = { mesh: node.name, targets };
    if (parts.length > 1) control.primitives = parts.length;
    (info.morphs ??= []).push(control);
    // All primitives share the same source sampler, so report it only once.
    bindings.set((first.name || first.uuid) + '.morphTargetInfluences', control);
  }
  for (const [i, clip] of animations.entries()) {
    for (const track of clip.tracks) {
      const control = bindings.get(track.name);
      if (!control) continue;
      (info.clips[i].morphTracks ??= []).push({
        mesh: control.mesh,
        ...activity(track, control.targets),
      });
    }
  }
}

export function overrides(meshes, take, pose) {
  const controls = new Map();
  if (!take?.length && !pose?.length) return controls;
  const nodes = [...groups(meshes)];
  for (const { mesh, target, weight } of [...(take ?? []), ...(pose ?? [])]) {
    const matches = nodes.filter(([node]) => node.name === mesh);
    const parts = matches[0]?.[1];
    if (
      matches.length !== 1 ||
      new Set(parts).size !== parts.length ||
      parts.some((m) => !Object.hasOwn(m.morphTargetDictionary, target))
    )
      throw Error('Expected one morph target ' + mesh + ' / ' + target + '. Check inspect output.');
    for (const part of parts) {
      if (!controls.has(part)) controls.set(part, new Map());
      controls.get(part).set(part.morphTargetDictionary[target], weight);
    }
  }
  return controls;
}
