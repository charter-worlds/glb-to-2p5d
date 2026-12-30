import { Matrix4, Vector3 } from 'three';
import sharp from 'sharp';
import { isDeepStrictEqual } from 'node:util';
import { openRig, placementProject } from './repose.js';
import { readRig } from './rig.js';
import { bake } from './bake.js';

function unique(items, pick, label) {
  const matches = Array.isArray(items) ? items.filter(pick) : [];
  if (matches.length !== 1) throw Error('Choose one ' + label);
  return matches[0];
}

function pair(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

// V3 saves the skeleton verbatim, but rounds the image transform to four decimals.
async function verifyReference(rig, character) {
  const projection = character.skeleton?.projection;
  if (!projection) throw Error('Use Save project on a projected rig pose');
  const { row, time, view } = projection;
  const { pose, skeleton, tile } = rig.sample({
    row,
    at: row === undefined ? time : undefined,
    view,
  });
  if (!isDeepStrictEqual(character.skeleton, JSON.parse(JSON.stringify(skeleton))))
    throw Error('Skeleton or rig revision changed. Export a fresh pose');
  const expected = placementProject(rig.plan, skeleton, Buffer.alloc(0)).characters[0].sprite;
  const image = character.sprite;
  const prefix = 'data:image/png;base64,';
  if (
    typeof image?.src !== 'string' ||
    !image.src.startsWith(prefix) ||
    !['cx', 'cz', 'aspect', 'height'].every(
      (k) => image[k] === expected[k] || image[k] === Math.round(expected[k] * 1e4) / 1e4,
    )
  )
    throw Error('Keep the pose image and its original registration');
  const pixels = sharp(Buffer.from(image.src.slice(prefix.length), 'base64'), {
    limitInputPixels: rig.plan.size ** 2,
  });
  const info = await pixels.metadata();
  if (
    info.format !== 'png' ||
    info.width !== rig.plan.size ||
    info.height !== rig.plan.size ||
    !tile.output.lit.equals(await pixels.raw().toBuffer())
  )
    throw Error('Pose pixels changed');
  return { pose, skeleton };
}

// Sprite Motion is right / away / up. Convert the prop's image plane into
// world coordinates, then undo the complete joint transform, including scale.
export function localAnchors(node, skeleton, w, prop, tipDepth) {
  if (
    !pair(w.offset) ||
    !pair(prop.gripAnchor) ||
    !pair(prop.tipAnchor) ||
    ![w.depthY, w.rotationDeg, w.scale, prop.aspect, tipDepth].every(Number.isFinite) ||
    w.scale <= 0 ||
    prop.aspect <= 0
  )
    throw Error('Invalid placement or prop anchors');
  const { basis, scale } = skeleton.projection;
  const inverse = new Matrix4().fromArray(node.world);
  if (!inverse.determinant()) throw Error('Cannot attach to a singular bone transform');
  const origin = new Vector3().setFromMatrixPosition(inverse);
  inverse.invert();
  function local(x, z, away) {
    return origin
      .clone()
      .addScaledVector(new Vector3(...basis.right), x / scale)
      .addScaledVector(new Vector3(...basis.up), z / scale)
      .addScaledVector(new Vector3(...basis.toward), -away / scale)
      .applyMatrix4(inverse)
      .toArray();
  }
  // V3 scales props by the projected skeleton height and rotates in SVG coordinates.
  const height = w.scale * (skeleton.bbox.z[1] - skeleton.bbox.z[0]);
  const dx = (prop.tipAnchor[0] - prop.gripAnchor[0]) * prop.aspect * height;
  const dy = (prop.tipAnchor[1] - prop.gripAnchor[1]) * height;
  if (!Math.hypot(dx, dy)) throw Error('Expected distinct projected grip and tip');
  const a = (w.rotationDeg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const [x, z] = w.offset;
  return {
    grip: local(x, z, w.depthY),
    tip: local(x + c * dx - s * dy, z - s * dx - c * dy, w.depthY + tipDepth),
  };
}

export async function attach(dir, project, dest, { weapon, name = 'prop', tipDepth = 0 } = {}) {
  if (project?.format !== 'sprite-motion.project' || project.version !== 3)
    throw Error('Expected a Sprite Motion v3 saved project');
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(name)) throw Error('Choose a short socket name');
  const character = unique(
    project.characters,
    (c) => c.id === project.activeChar,
    'active character',
  );
  const w = unique(
    character.weapons,
    (w) => weapon === undefined || weapon === w.id,
    'weapon with --weapon',
  );
  const prop = unique(project.library, (p) => p.id === w.libId, 'matching library prop');
  const source = await readRig(dir);
  const rig = await openRig(dir);
  let sockets;
  try {
    const { pose, skeleton } = await verifyReference(rig, character);
    if (pose.revision !== source.revision) throw Error('Rig changed during placement');
    const node = unique(pose.nodes, (n) => n.name === w.bone, 'original GLB bone');
    const points = localAnchors(node, skeleton, w, prop, tipDepth);
    sockets = Object.entries(points).map(([k, offset]) => ({
      name: name + '-' + k,
      node: node.name,
      offset,
    }));
  } finally {
    rig.dispose();
  }
  const settings = { ...source.p, sockets: [...source.p.sockets, ...sockets] };
  const result = await bake(source.source, dest, settings, {
    expectedSource: source.expectedSource,
    drive: source.drive,
    keepRig: true,
  });
  return { out: dest, rows: result.rows, sockets };
}
