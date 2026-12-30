import { Quaternion, Vector3 } from 'three';

const vector = (node) => node.getWorldPosition(new Vector3());
const world = (node) => node.getWorldQuaternion(new Quaternion()).normalize();
const yAxis = new Vector3(0, 1, 0);
const xAxis = new Vector3(1, 0, 0);
const unit = (v) => v.normalize();
const up = (turn) => new Quaternion().setFromAxisAngle(yAxis, (turn * Math.PI) / 180);
function point(values) {
  if (!Array.isArray(values) || values.length !== 3 || !values.every(Number.isFinite))
    throw Error('Expected an XYZ point');
  return new Vector3(...values);
}

// Foot positions are absolute world-space joints, not offsets from a moving pelvis.
// The bind orientation is retained between steps, including any authored yaw.
export function contacts(leg, find, duration) {
  const { upper, lower, foot, pole, at, turn = 0, steps = [] } = leg;
  const { sole } = leg;
  let floor;
  if (sole !== undefined) {
    if (
      !sole ||
      !Number.isFinite(sole.y) ||
      !Number.isFinite(sole.toleranceMm) ||
      sole.toleranceMm < 0 ||
      !Array.isArray(sole.points) ||
      !sole.points.length ||
      sole.points.length > 16 ||
      Object.keys(sole).some((k) => !['y', 'points', 'toleranceMm'].includes(k))
    )
      throw Error('Expected a floor height, 1–16 local sole points and a nonnegative tolerance');
    floor = { ...sole, points: sole.points.map(point) };
  }
  const a = find(upper),
    b = find(lower),
    c = find(foot);
  if (b.parent !== a || c.parent !== b) throw Error('Expected a direct three-joint leg chain');
  for (const n of [a, b, c]) {
    if (n.getWorldScale(new Vector3()).distanceTo(new Vector3(1, 1, 1)) > 1e-5)
      throw Error('Use metre scale on grounded legs');
  }
  const front = unit(point(pole));
  const l1 = b.position.length(),
    l2 = c.position.length();
  if (!front.lengthSq() || !l1 || !l2 || !Array.isArray(steps) || !Number.isFinite(turn))
    throw Error('Invalid leg or steps');
  const initial = point(at),
    bind = world(c);
  let end = 0;
  const moves = steps.map((step) => {
    const { from, to, at, lift, turn, roll = 0 } = step;
    if (
      ![from, to, lift, turn, roll].every(Number.isFinite) ||
      Math.abs(roll) > 90 ||
      from < end ||
      to <= from ||
      to > duration ||
      lift < 0 ||
      Object.keys(step).some((k) => !['from', 'to', 'at', 'lift', 'turn', 'roll'].includes(k))
    )
      throw Error('Invalid or overlapping steps for ' + foot);
    end = to;
    return { from, to, lift, roll, position: point(at), rotation: up(turn).multiply(bind) };
  });
  const target = (ms) => {
    const position = initial.clone(),
      rotation = up(turn).multiply(bind);
    let planted = true;
    for (const move of moves) {
      if (ms <= move.from) break;
      if (ms >= move.to) {
        position.copy(move.position);
        rotation.copy(move.rotation);
        continue;
      }
      const u = (ms - move.from) / (move.to - move.from),
        t = u * u * (3 - 2 * u);
      position.lerp(move.position, t);
      const arc = 16 * u * u * (1 - u) * (1 - u);
      position.y += move.lift * arc;
      rotation.slerp(move.rotation, t);
      // A small local pitch on lift and the opposite pitch on approach. The
      // factor and its derivative vanish at both contact boundaries.
      const pitch = (((move.roll * Math.PI) / 180) * arc * (1 - 2 * u) * 25 * Math.sqrt(5)) / 16;
      rotation.multiply(new Quaternion().setFromAxisAngle(xAxis, pitch));
      planted = false;
      break;
    }
    return { position, rotation, planted };
  };
  // Solve in the plane defined by the foot and the knee pole. Recover a
  // local rotation using the bind direction, independent of sampling order.
  const qa = a.quaternion.clone(),
    qb = b.quaternion.clone();
  function aim(n, rest, axis, wanted) {
    const local = wanted.applyQuaternion(world(n.parent).invert()).normalize();
    const base = axis.clone().normalize().applyQuaternion(rest);
    n.quaternion.setFromUnitVectors(base, local).multiply(rest).normalize();
    n.updateMatrixWorld(true);
  }
  function solve(ms) {
    const { position, rotation } = target(ms);
    const start = vector(a),
      dir = position.clone().sub(start),
      d = dir.length();
    if (d > l1 + l2 + 1e-7 || d <= Math.abs(l1 - l2) + 1e-7)
      throw Error(
        foot +
          ' out of reach at ' +
          ms.toFixed(2) +
          ' ms by ' +
          (1000 * Math.max(d - l1 - l2, Math.abs(l1 - l2) - d, 0)).toFixed(2) +
          ' mm',
      );
    dir.normalize();
    const bend = front.clone().addScaledVector(dir, -front.dot(dir));
    if (bend.lengthSq() < 1e-8) throw Error('Knee pole is parallel to leg ' + foot);
    const along = (l1 * l1 + d * d - l2 * l2) / (2 * d);
    const delta = dir
      .multiplyScalar(along)
      .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, l1 * l1 - along * along)));
    aim(a, qa, b.position, delta);
    aim(b, qb, c.position, position.sub(vector(b)));
    c.quaternion.copy(world(b).invert().multiply(rotation)).normalize();
    c.updateMatrixWorld(true);
  }
  return { name: foot, joints: [a, b, c], end: c, target, solve, floor };
}
