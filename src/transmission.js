// Core alphaMode=OPAQUE also covers glass. Keep the normal bake intact and
// let the artist remove an entire, explicitly selected shell for comparison.
export function transmissionParts(parser, meshes, info) {
  const materials = new Map();
  for (const mesh of meshes) {
    const entry = parser.associations.get(mesh);
    const primitive = parser.json.meshes[entry.meshes].primitives[entry.primitives];
    const material = primitive.material;
    const def = parser.json.materials?.[material];
    const tr = def?.extensions?.KHR_materials_transmission;
    if (!tr?.transmissionFactor) continue;
    if (!materials.has(material)) {
      const canOmit =
        tr.transmissionFactor === 1 &&
        !tr.transmissionTexture &&
        def.pbrMetallicRoughness?.metallicFactor === 0 &&
        (def.alphaMode ?? 'OPAQUE') === 'OPAQUE';
      const detail = { material, name: def.name ?? '', canOmit, parts: [] };
      (info.transmission ??= []).push(detail);
      info.warnings.push(
        `Transmission material ${material} (${detail.name}) covers surfaces behind it in the opaque bake.`,
      );
      materials.set(material, { detail, meshes: [] });
    }
    const group = materials.get(material);
    const node = entry.nodes ?? parser.associations.get(mesh.parent).nodes;
    group.detail.parts.push({ node, primitive: entry.primitives });
    group.meshes.push(mesh);
  }
  return materials;
}

export function visibleParts(model, ids = []) {
  const omitted = new Set();
  const warnings = [];
  for (const id of ids) {
    const item = model.transmission.get(id);
    if (!item?.detail.canOmit)
      throw Error(
        'Expected a full transmission material marked canOmit by inspect. Check index ' + id,
      );
    for (const mesh of item.meshes) omitted.add(mesh);
    warnings.push(
      `Omitted transmission material ${id} (${item.detail.name}) for diagnosis. No reflection or refraction.`,
    );
  }
  const meshes = model.meshes.filter((m) => !omitted.has(m));
  if (!meshes.length) throw Error('Transmission diagnostic would remove all visible geometry');
  return { meshes, warnings };
}
