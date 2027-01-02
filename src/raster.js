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

const mappedOut = new Float64Array(3);
let surfaceScratch = new Float32Array(0);
let picksScratch = new Uint32Array(0);

// Sample at subpixel centres. GLB UV origin is the upper left. The image itself stays unflipped.
function sampler(tex, geo) {
  if (!tex) return null;
  const uv = geo.attributes[tex.channel ? 'uv' + tex.channel : 'uv'];
  const pt = new Vector2();
  const { width, height, data } = tex.image;
  return {
    data,
    sample(a, b, c, x, y, z) {
      pt.set(
        uv.getX(a) * x + uv.getX(b) * y + uv.getX(c) * z,
        uv.getY(a) * x + uv.getY(b) * y + uv.getY(c) * z,
      );
      tex.transformUv(pt);
      const ix = Math.min(width - 1, Math.floor(pt.x * width));
      const iy = Math.min(height - 1, Math.floor(pt.y * height));
      return (iy * width + ix) * 4;
    },
  };
}

// Re-orthogonalize the interpolated tangent. The bitangent sign includes mirrored nodes.
function mappedNormal(texData, off, scale, ts, a, b, c, x, y, z, nx, ny, nz) {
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
  const u = ((texData[off] * 2) / 255 - 1) * scale.x;
  const v = ((texData[off + 1] * 2) / 255 - 1) * scale.y * ts[4 * a + 3];
  const w = (texData[off + 2] * 2) / 255 - 1;
  mappedOut[0] = tx * u + (ny * tz - nz * ty) * v + nx * w;
  mappedOut[1] = ty * u + (nz * tx - nx * tz) * v + ny * w;
  mappedOut[2] = tz * u + (nx * ty - ny * tx) * v + nz * w;
}

function draw(part, projection, side, target, picks, firstFace) {
  const { geo, material: m, reversed } = part;
  const { coords: p, ns, ts } = projection;
  const detail = ts ? sampler(m.normalMap, geo) : null;
  const color = geo.attributes.color;
  const hasColorRgb = Boolean(color && color.itemSize >= 3);
  const hasColorAlpha = Boolean(color && color.itemSize >= 4);
  const alb = sampler(m.map, geo),
    ao = sampler(m.aoMap, geo);
  const rough = sampler(m.roughnessMap, geo),
    emit = sampler(m.emissiveMap, geo);
  const idx = geo.index?.array,
    len = idx?.length ?? p.length / 3;
  const baseR = m.color.r,
    baseG = m.color.g,
    baseB = m.color.b;
  const baseRough = m.roughness ?? 1;
  const hasEmissive = Boolean(m.emissive);
  const emitR = hasEmissive ? m.emissive.r : 0;
  const emitG = hasEmissive ? m.emissive.g : 0;
  const emitB = hasEmissive ? m.emissive.b : 0;
  const emitInt = hasEmissive ? m.emissiveIntensity : 0;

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
    const invDet = 1 / det;
    const cyAy = cy - ay,
      cxAx = cx - ax,
      bxAx = bx - ax,
      byAy = by - ay;
    for (let row = loY; row <= hiY; row++) {
      const dy = row + 0.5 - ay;
      const rowOff = row * side;
      for (let col = loX; col <= hiX; col++) {
        const dx = col + 0.5 - ax;
        const y = (dx * cyAy - dy * cxAx) * invDet,
          z = (bxAx * dy - byAy * dx) * invDet,
          x = 1 - y - z;
        if (Math.min(x, y, z) < -1e-8) continue;
        const h = 10 * (rowOff + col);
        const depth = mix(p, i + 2, j + 2, k + 2, x, y, z);
        if (depth <= target[h]) continue;
        const albOff = alb ? alb.sample(a, b, c, x, y, z) : -1;
        if (m.alphaTest > 0) {
          const vAlpha = hasColorAlpha
            ? color.getComponent(a, 3) * x +
              color.getComponent(b, 3) * y +
              color.getComponent(c, 3) * z
            : 1;
          const texAlpha = albOff >= 0 ? alb.data[albOff + 3] / 255 : 1;
          if (m.opacity * vAlpha * texAlpha < m.alphaTest) continue;
        }
        target[h] = depth;
        if (picks) {
          // Preserve the actual depth and alpha-test winner. A zero face is sky.
          const at = 2 * (rowOff + col);
          const u = Math.max(0, Math.round(y * 65535));
          const v = Math.max(0, Math.min(65535 - u, Math.round(z * 65535)));
          picks[at] = firstFace + f / 3 + 1;
          picks[at + 1] = u + 65536 * v;
        }
        const vcR = hasColorRgb
          ? color.getComponent(a, 0) * x +
            color.getComponent(b, 0) * y +
            color.getComponent(c, 0) * z
          : 1;
        const vcG = hasColorRgb
          ? color.getComponent(a, 1) * x +
            color.getComponent(b, 1) * y +
            color.getComponent(c, 1) * z
          : 1;
        const vcB = hasColorRgb
          ? color.getComponent(a, 2) * x +
            color.getComponent(b, 2) * y +
            color.getComponent(c, 2) * z
          : 1;
        target[h + 1] = baseR * vcR * (albOff >= 0 ? linear[alb.data[albOff]] : 1);
        target[h + 2] = baseG * vcG * (albOff >= 0 ? linear[alb.data[albOff + 1]] : 1);
        target[h + 3] = baseB * vcB * (albOff >= 0 ? linear[alb.data[albOff + 2]] : 1);
        let nx = mix(ns, i, j, k, x, y, z),
          ny = mix(ns, i + 1, j + 1, k + 1, x, y, z),
          nz = mix(ns, i + 2, j + 2, k + 2, x, y, z);
        if (detail) {
          mappedNormal(
            detail.data,
            detail.sample(a, b, c, x, y, z),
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
          nx = mappedOut[0];
          ny = mappedOut[1];
          nz = mappedOut[2];
        }
        const inv = (back ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
        target[h + 4] = nx * inv;
        target[h + 5] = ny * inv;
        target[h + 6] = nz * inv;
        target[h + 7] = ao
          ? 1 + (ao.data[ao.sample(a, b, c, x, y, z)] / 255 - 1) * m.aoMapIntensity
          : 1;
        target[h + 8] = baseRough * (rough ? rough.data[rough.sample(a, b, c, x, y, z) + 1] / 255 : 1);
        if (hasEmissive) {
          const eOff = emit ? emit.sample(a, b, c, x, y, z) : -1;
          target[h + 9] =
            emitInt *
            Math.max(
              emitR * (eOff >= 0 ? linear[emit.data[eOff]] : 1),
              emitG * (eOff >= 0 ? linear[emit.data[eOff + 1]] : 1),
              emitB * (eOff >= 0 ? linear[emit.data[eOff + 2]] : 1),
            );
        } else {
          target[h + 9] = 0;
        }
      }
    }
  }
}

export const layers = ['albedo', 'normal', 'mask', 'depth', 'lit'];

export function raster(parts, plan, direction, range, pinTile, { litOnly = false } = {}) {
  const { size, samples } = plan,
    side = size * samples;
  // Camera-relative studio light. Keep the original rig exact unless the artist overrides it.
  const rig = plan.lighting ?? {};
  const gain = 2 ** (rig.ev ?? 0);
  const [dx, dy, dz] = rig.direction
    ? rig.direction.map((v) => v / Math.hypot(...rig.direction))
    : [-0.55, 0.65, 0.525];
  const fillLight = rig.fill ?? 0.31;
  const keyLight = rig.key ?? 0.86;
  const surfaceLen = 10 * side * side;
  if (surfaceScratch.length < surfaceLen) surfaceScratch = new Float32Array(surfaceLen);
  const surface = surfaceScratch;
  for (let i = 0; i < surfaceLen; i += 10) surface[i] = -Infinity;
  let picks;
  if (pinTile) {
    const picksLen = 2 * side * side;
    if (picksScratch.length < picksLen) picksScratch = new Uint32Array(picksLen);
    picks = picksScratch;
  }
  for (const [i, part] of parts.entries())
    draw(part, project(part, plan, direction, range), side, surface, picks, pinTile?.starts[i]);

  const pixelCount = size * size;
  const lit = Buffer.alloc(pixelCount * 4);
  const albedo = litOnly ? null : Buffer.alloc(pixelCount * 4);
  const normal = litOnly ? null : Buffer.alloc(pixelCount * 4);
  const mask = litOnly ? null : Buffer.alloc(pixelCount * 4);
  const depthBuf = litOnly ? null : Buffer.alloc(pixelCount * 4);
  const output = litOnly ? { lit } : { albedo, normal, mask, depth: depthBuf, lit };
  const distances = litOnly ? null : new Float32Array(pixelCount);

  const sum = new Float64Array(10);
  const samplesSq = samples * samples;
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
      const yBase = y * samples,
        xBase = x * samples;
      for (let j = 0; j < samples; j++) {
        const syOff = (yBase + j) * side + xBase;
        for (let i = 0; i < samples; i++) {
          const h = 10 * (syOff + i);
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
      }
      if (!count || (plan.edge === 'cutout' && count * 2 < samplesSq)) continue;
      const pIdx = y * size + x;
      if (picks) {
        const at = 2 * pIdx;
        pinTile.hits[at] = picks[hit];
        pinTile.hits[at + 1] = picks[hit + 1];
      }
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x + 1 > x1) x1 = x + 1;
      if (y + 1 > y1) y1 = y + 1;
      const alpha = plan.edge === 'cutout' ? 255 : byte(count / samplesSq);
      const h = 4 * pIdx;
      const invCount = 1 / count;
      const depth = sum[0] * invCount;
      const r = sum[1] * invCount;
      const g = sum[2] * invCount;
      const b = sum[3] * invCount;
      const nx = sum[4] * invCount;
      const ny = sum[5] * invCount;
      const nz = sum[6] * invCount;
      const ambient = sum[7] * invCount;
      const rough = sum[8] * invCount;
      const emission = sum[9] * invCount;
      const norm = Math.hypot(nx, ny, nz);
      const u = norm ? nx / norm : 0,
        v = norm ? ny / norm : 0,
        w = norm ? nz / norm : 1;
      if (!litOnly) {
        distances[pIdx] = depth;
        depthBuf[h + 3] = alpha;
        albedo[h] = srgb(r);
        albedo[h + 1] = srgb(g);
        albedo[h + 2] = srgb(b);
        albedo[h + 3] = alpha;
        normal[h] = byte(u * 0.5 + 0.5);
        normal[h + 1] = byte(v * 0.5 + 0.5);
        normal[h + 2] = byte(w * 0.5 + 0.5);
        normal[h + 3] = alpha;
        mask[h] = byte(ambient);
        mask[h + 1] = byte(rough);
        mask[h + 2] = byte(emission);
        mask[h + 3] = alpha;
      }
      const key = clamp(dx * u + dy * v + dz * w);
      const light = gain * (ambient * (fillLight + keyLight * key) + emission);
      lit[h] = srgb(r * light);
      lit[h + 1] = srgb(g * light * 0.96);
      lit[h + 2] = srgb(b * light * 0.89);
      lit[h + 3] = alpha;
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
