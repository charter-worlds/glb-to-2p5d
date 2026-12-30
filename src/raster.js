import { DoubleSide, Vector2 } from 'three';
import { project } from './plan.js';

const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const clamp = (x) => Math.min(1, Math.max(0, x));
const byte = (x) => Math.round(255 * clamp(x));
const srgb = (x) => byte(x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const mix = (a, i, j, k, x, y, z) => a[i] * x + a[j] * y + a[k] * z;

// Sample at subpixel centres. GLB UV origin is the upper left. The image itself stays unflipped.
function sampler(tex, geo) {
  if (!tex) return;
  const uv = geo.attributes[tex.channel ? 'uv' + tex.channel : 'uv'];
  const pt = new Vector2();
  const { width, height, data } = tex.image;
  return (a, b, c, x, y, z) => {
    pt.set(
      uv.getX(a) * x + uv.getX(b) * y + uv.getX(c) * z,
      uv.getY(a) * x + uv.getY(b) * y + uv.getY(c) * z,
    );
    tex.transformUv(pt);
    const ix = Math.min(width - 1, Math.floor(pt.x * width));
    const iy = Math.min(height - 1, Math.floor(pt.y * height));
    return data.subarray((iy * width + ix) * 4, (iy * width + ix) * 4 + 4);
  };
}

// Re-orthogonalize the interpolated tangent. The bitangent sign includes mirrored nodes.
function mappedNormal(texel, scale, ts, a, b, c, x, y, z, nx, ny, nz) {
  const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
  nx *= inv;
  ny *= inv;
  nz *= inv;
  let tx = mix(ts, 4 * a, 4 * b, 4 * c, x, y, z);
  let ty = mix(ts, 4 * a + 1, 4 * b + 1, 4 * c + 1, x, y, z);
  let tz = mix(ts, 4 * a + 2, 4 * b + 2, 4 * c + 2, x, y, z);
  const dot = nx * tx + ny * ty + nz * tz;
  tx -= nx * dot;
  ty -= ny * dot;
  tz -= nz * dot;
  const len = Math.hypot(tx, ty, tz);
  if (!(len > 1e-8)) throw Error('Degenerate tangent basis');
  tx /= len;
  ty /= len;
  tz /= len;
  const u = ((texel[0] * 2) / 255 - 1) * scale.x;
  const v = ((texel[1] * 2) / 255 - 1) * scale.y * ts[4 * a + 3];
  const w = (texel[2] * 2) / 255 - 1;
  return [
    tx * u + (ny * tz - nz * ty) * v + nx * w,
    ty * u + (nz * tx - nx * tz) * v + ny * w,
    tz * u + (nx * ty - ny * tx) * v + nz * w,
  ];
}

function draw(part, projection, side, target, picks, firstFace) {
  const { geo, material: m, reversed } = part;
  const { coords: p, ns, ts } = projection;
  const detail = ts && sampler(m.normalMap, geo);
  const color = geo.attributes.color;
  const alb = sampler(m.map, geo),
    ao = sampler(m.aoMap, geo);
  const rough = sampler(m.roughnessMap, geo),
    emit = sampler(m.emissiveMap, geo);
  const idx = geo.index?.array,
    len = idx?.length ?? p.length / 3;
  for (let f = 0; f < len; f += 3) {
    const a = idx ? idx[f] : f,
      b = idx ? idx[f + 1] : f + 1,
      c = idx ? idx[f + 2] : f + 2;
    const i = 3 * a,
      j = 3 * b,
      k = 3 * c;
    const ax = p[i],
      ay = p[i + 1],
      bx = p[j],
      by = p[j + 1],
      cx = p[k],
      cy = p[k + 1];
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const back = reversed ? det < 0 : det > 0;
    if (Math.abs(det) < 1e-10 || (back && m.side !== DoubleSide)) continue;
    const loX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
      hiX = Math.min(side - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const loY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)),
      hiY = Math.min(side - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    for (let row = loY; row <= hiY; row++)
      for (let col = loX; col <= hiX; col++) {
        const dx = col + 0.5 - ax,
          dy = row + 0.5 - ay;
        const y = (dx * (cy - ay) - dy * (cx - ax)) / det,
          z = ((bx - ax) * dy - (by - ay) * dx) / det,
          x = 1 - y - z;
        if (Math.min(x, y, z) < -1e-8) continue;
        const h = 10 * (row * side + col);
        const depth = mix(p, i + 2, j + 2, k + 2, x, y, z);
        if (depth <= target[h]) continue;
        const rgba = alb?.(a, b, c, x, y, z);
        const vc = (d) =>
          color && d < color.itemSize
            ? color.getComponent(a, d) * x +
              color.getComponent(b, d) * y +
              color.getComponent(c, d) * z
            : 1;
        if (m.alphaTest > 0 && m.opacity * vc(3) * (rgba ? rgba[3] / 255 : 1) < m.alphaTest)
          continue;
        target[h] = depth;
        if (picks) {
          // Preserve the actual depth and alpha-test winner. A zero face is sky.
          const at = 2 * (row * side + col);
          const u = Math.max(0, Math.round(y * 65535));
          const v = Math.max(0, Math.min(65535 - u, Math.round(z * 65535)));
          picks[at] = firstFace + f / 3 + 1;
          picks[at + 1] = u + 65536 * v;
        }
        target[h + 1] = m.color.r * vc(0) * (rgba ? linear[rgba[0]] : 1);
        target[h + 2] = m.color.g * vc(1) * (rgba ? linear[rgba[1]] : 1);
        target[h + 3] = m.color.b * vc(2) * (rgba ? linear[rgba[2]] : 1);
        let nx = mix(ns, i, j, k, x, y, z),
          ny = mix(ns, i + 1, j + 1, k + 1, x, y, z),
          nz = mix(ns, i + 2, j + 2, k + 2, x, y, z);
        if (detail)
          [nx, ny, nz] = mappedNormal(
            detail(a, b, c, x, y, z),
            m.normalScale,
            ts,
            a,
            b,
            c,
            x,
            y,
            z,
            nx,
            ny,
            nz,
          );
        const inv = (back ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
        target[h + 4] = nx * inv;
        target[h + 5] = ny * inv;
        target[h + 6] = nz * inv;
        target[h + 7] = ao ? 1 + (ao(a, b, c, x, y, z)[0] / 255 - 1) * m.aoMapIntensity : 1;
        target[h + 8] = (m.roughness ?? 1) * (rough ? rough(a, b, c, x, y, z)[1] / 255 : 1);
        const e = emit?.(a, b, c, x, y, z);
        target[h + 9] = m.emissive
          ? m.emissiveIntensity *
            Math.max(
              m.emissive.r * (e ? linear[e[0]] : 1),
              m.emissive.g * (e ? linear[e[1]] : 1),
              m.emissive.b * (e ? linear[e[2]] : 1),
            )
          : 0;
      }
  }
}

export const layers = ['albedo', 'normal', 'mask', 'depth', 'lit'];

export function raster(parts, plan, direction, range, pinTile) {
  const { size, samples } = plan,
    side = size * samples;
  // Camera-relative studio light. Keep the original rig exact unless the artist overrides it.
  const rig = plan.lighting ?? {};
  const gain = 2 ** (rig.ev ?? 0);
  const [dx, dy, dz] = rig.direction
    ? rig.direction.map((v) => v / Math.hypot(...rig.direction))
    : [-0.55, 0.65, 0.525];
  const surface = new Float32Array(10 * side * side);
  for (let i = 0; i < surface.length; i += 10) surface[i] = -Infinity;
  const picks = pinTile && new Uint32Array(2 * side * side);
  for (const [i, part] of parts.entries())
    draw(part, project(part, plan, direction, range), side, surface, picks, pinTile?.starts[i]);
  const output = Object.fromEntries(layers.map((layer) => [layer, Buffer.alloc(size * size * 4)]));
  const distances = new Float32Array(size * size);
  const sum = new Float64Array(10);
  let x0 = size,
    y0 = size,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      sum.fill(0);
      let count = 0,
        nearest = Infinity,
        hit = 0;
      for (let j = 0; j < samples; j++)
        for (let i = 0; i < samples; i++) {
          const h = 10 * ((y * samples + j) * side + x * samples + i);
          if (surface[h] === -Infinity) continue;
          if (picks) {
            const distance = (2 * i + 1 - samples) ** 2 + (2 * j + 1 - samples) ** 2;
            if (distance < nearest) {
              nearest = distance;
              hit = h / 5;
            }
          }
          count++;
          for (let d = 0; d < 10; d++) sum[d] += surface[h + d];
        }
      if (!count || (plan.edge === 'cutout' && count * 2 < samples * samples)) continue;
      if (picks) {
        const at = 2 * (y * size + x);
        pinTile.hits[at] = picks[hit];
        pinTile.hits[at + 1] = picks[hit + 1];
      }
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
      const alpha = plan.edge === 'cutout' ? 255 : byte(count / (samples * samples));
      const h = 4 * (y * size + x);
      for (let d = 0; d < 10; d++) sum[d] /= count;
      const [depth, r, g, b, nx, ny, nz, ambient, rough, emission] = sum;
      const norm = Math.hypot(nx, ny, nz);
      const u = norm ? nx / norm : 0,
        v = norm ? ny / norm : 0,
        w = norm ? nz / norm : 1;
      distances[h / 4] = depth;
      output.depth[h + 3] = alpha;
      output.albedo.set([srgb(r), srgb(g), srgb(b), alpha], h);
      output.normal.set([byte(u * 0.5 + 0.5), byte(v * 0.5 + 0.5), byte(w * 0.5 + 0.5), alpha], h);
      output.mask.set([byte(ambient), byte(rough), byte(emission), alpha], h);
      const key = clamp(dx * u + dy * v + dz * w);
      const light = gain * (ambient * ((rig.fill ?? 0.31) + (rig.key ?? 0.86) * key) + emission);
      output.lit.set([srgb(r * light), srgb(g * light * 0.96), srgb(b * light * 0.89), alpha], h);
    }
  if (x0 === size)
    throw Error(
      'Empty silhouette in direction ' + direction + '. Check geometry and edge threshold.',
    );
  return { output, distances, bounds: [x0, y0, x1, y1] };
}

// One signed metric range for every direction and animation time, white nearer.
export function finishDepth(tile, range) {
  const d = tile.output.depth;
  for (let h = 0; h < d.length; h += 4)
    if (d[h + 3]) {
      d[h] =
        d[h + 1] =
        d[h + 2] =
          range.min === range.max
            ? 128
            : byte((tile.distances[h / 4] - range.min) / (range.max - range.min));
    }
}
