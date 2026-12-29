#!/usr/bin/env node
/**
 * Optimizes & upgrades the ReadyPlayerMe technician GLB for the homepage 3D scene:
 * 1. Strips meshes & textures discarded at runtime (Wolf3D_Headwear, Wolf3D_Beard, Wolf3D_Outfit_Top).
 * 2. Strips unused morph targets (weights [0,0]) while keeping sculpted trouser & footwear normal maps at full fidelity.
 * 3. Pre-filters Wolf3D_Body to only the hand triangles used for nitrile gloves while preserving UVs/tangents for micro-bump.
 * 4. Computes smooth orthonormal UV tangents on Wolf3D_Head so skin micro-pore normal maps avoid screen-space derivative faceting.
 * 5. Bakes high-definition diffuse recoloring (charcoal-navy work twill pants + belt buckle, safety shoes, warm skin),
 *    512x512 multi-layered iris/sclera detail, and subtle twill weave micro-texture directly into textures (0 ms runtime CPU recolor).
 * 6. Encodes kept textures to high-DPI WebP (EXT_texture_webp) and upgrades vertex NORMAL/TANGENT from Int8 -> Int16
 *    (256x higher angular precision via KHR_mesh_quantization) while keeping POSITION as exact Float32 so bind-space shaders
 *    and telemetry match bit-for-bit.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';

const INPUT_ARG = process.argv[2];
const INPUT_PATH = INPUT_ARG || 'apps/web/public/models/home-3d/technician.glb';
const OUTPUT_PATH = process.argv[3] || 'apps/web/public/models/home-3d/technician-v3.glb';
const GIT_FALLBACK_SPEC = '4e5ac8c:apps/web/public/models/home-3d/technician.glb';

let raw;
if (fs.existsSync(INPUT_PATH)) {
  raw = fs.readFileSync(INPUT_PATH);
} else if (!INPUT_ARG) {
  try {
    console.log(`Source ${INPUT_PATH} not on disk; reading lossless source from git (${GIT_FALLBACK_SPEC})...`);
    raw = execSync(`git show ${GIT_FALLBACK_SPEC}`, { maxBuffer: 16 * 1024 * 1024 });
  } catch {
    console.error(`Input GLB not found: ${INPUT_PATH} (and git fallback failed)`);
    console.error('Usage: node scripts/optimize-home-3d-model.mjs <source.glb> [output.glb]');
    process.exit(1);
  }
} else {
  console.error(`Input GLB not found: ${INPUT_PATH}`);
  console.error('Usage: node scripts/optimize-home-3d-model.mjs <source.glb> [output.glb]');
  process.exit(1);
}

if (raw.toString('ascii', 0, 4) !== 'glTF') {
  throw new Error('Input file is not a valid GLB');
}
const jsonLen = raw.readUInt32LE(12);
const srcJson = JSON.parse(raw.toString('utf8', 20, 20 + jsonLen));
const binOffset = 20 + jsonLen + 8;

const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

function readAccessor(accIdx) {
  const acc = srcJson.accessors[accIdx];
  const bv = srcJson.bufferViews[acc.bufferView];
  const comps = TYPE_COMPS[acc.type];
  const bpc = COMP_BYTES[acc.componentType];
  const stride = bv.byteStride || comps * bpc;
  const baseOff = binOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Float32Array(acc.count * comps);
  for (let i = 0; i < acc.count; i++) {
    const off = baseOff + i * stride;
    for (let c = 0; c < comps; c++) {
      const o = off + c * bpc;
      let v;
      if (acc.componentType === 5126) v = raw.readFloatLE(o);
      else if (acc.componentType === 5123) v = raw.readUInt16LE(o);
      else if (acc.componentType === 5121) v = raw.readUInt8(o);
      else if (acc.componentType === 5125) v = raw.readUInt32LE(o);
      else if (acc.componentType === 5122) v = raw.readInt16LE(o);
      else if (acc.componentType === 5120) v = raw.readInt8(o);
      if (acc.normalized) {
        if (acc.componentType === 5123) v /= 65535;
        else if (acc.componentType === 5121) v /= 255;
        else if (acc.componentType === 5122) v = Math.max(-1, v / 32767);
        else if (acc.componentType === 5120) v = Math.max(-1, v / 127);
      }
      out[i * comps + c] = v;
    }
  }
  return { data: out, count: acc.count, comps, acc };
}

function readImageBytes(imgIdx) {
  const img = srcJson.images[imgIdx];
  const bv = srcJson.bufferViews[img.bufferView];
  const off = binOffset + (bv.byteOffset || 0);
  return raw.subarray(off, off + bv.byteLength);
}

// High-definition baked workwear/skin recoloring with twill micro-weave & preserved fold contrast
function recolorRawRgb(pixels, w, h, channels, targetRgb, mode) {
  const out = Buffer.from(pixels);
  for (let i = 0; i < out.length; i += channels) {
    const pIdx = i / channels;
    const x = pIdx % w;
    const y = Math.floor(pIdx / w);
    const u = x / w;
    const v = y / h;
    const lum = (0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]) / 255;

    if (mode === 'pants') {
      if (u > 0.48 && v < 0.14) {
        // Belt strap & brushed chrome buckle region in RPM bottom UV atlas
        const isMetal = lum > 0.44 && Math.abs(out[i] - out[i + 2]) < 48;
        if (isMetal) {
          out[i] = Math.min(255, Math.round(lum * 234));
          out[i + 1] = Math.min(255, Math.round(lum * 240));
          out[i + 2] = Math.min(255, Math.round(lum * 248));
        } else {
          out[i] = Math.round(lum * 32);
          out[i + 1] = Math.round(lum * 35);
          out[i + 2] = Math.round(lum * 42);
        }
      } else {
        // Subtle 45-degree cotton-poly twill weave modulation + preserved sculpted fold highlights
        const twill = 1.0 + 0.038 * Math.sin((x + y) * 1.5708) + 0.018 * Math.cos((x - y) * 0.7854);
        const curved = Math.pow(Math.max(0.02, lum), 0.88);
        const f = Math.min(1.75, Math.max(0.46, curved * 1.52)) * twill;
        out[i] = Math.min(255, Math.round(targetRgb[0] * f));
        out[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
        out[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
      }
    } else if (mode === 'shoes') {
      const grain = 1.0 + 0.022 * Math.sin(x * 1.9 + y * 0.7) * Math.cos(y * 1.7 - x * 0.5);
      const f = Math.min(1.62, Math.max(0.44, Math.pow(Math.max(0.02, lum), 0.9) * 1.68)) * grain;
      out[i] = Math.min(255, Math.round(targetRgb[0] * f));
      out[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
      out[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
    } else if (mode === 'skin') {
      const r = out[i];
      const g = out[i + 1];
      const b = out[i + 2];
      // Subtle organic pore micro-variation while preserving clean eyebrows/lips shading
      const pore = ((x * 73856093) ^ (y * 19349663)) & 15;
      const micro = (pore / 15 - 0.5) * 2.4;
      out[i] = Math.max(0, Math.min(255, Math.round(r * 0.96 + 6 + micro)));
      out[i + 1] = Math.max(0, Math.min(255, Math.round(g * 0.92 + 4 + micro * 0.85)));
      out[i + 2] = Math.max(0, Math.min(255, Math.round(b * 0.85 + micro * 0.7)));
    }
  }
  return out;
}

// Enhance trouser normal map with subtle high-frequency diagonal twill fabric micro-normals
function enhanceClothNormalRgb(pixels, w, h, channels) {
  const out = Buffer.from(pixels);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      if (u > 0.48 && v < 0.14) continue; // skip belt buckle region
      const idx = (y * w + x) * channels;
      let nx = (out[idx] / 255) * 2 - 1;
      let ny = (out[idx + 1] / 255) * 2 - 1;
      let nz = (out[idx + 2] / 255) * 2 - 1;
      const weave = Math.cos((x + y) * 1.5708) * 0.055;
      nx += weave;
      ny -= weave * 0.75;
      const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);
      out[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
    }
  }
  return out;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Synthesize a 512x512 photorealistic dark-brown iris + detailed stroma crypts + shaded sclera matching exact RPM eye UV.
async function generateRealisticEyeWebP(size = 512, quality = 94) {
  const buf = Buffer.alloc(size * size * 3);
  const cx = (size - 1) * 0.5;
  const cy = (size - 1) * 0.5;
  const irisR = size * 0.196;
  const pupilR = size * 0.080;
  const limbalIn = irisR * 0.83;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const normD = dist / (size * 0.5);

      // Warm shaded sclera with upper-eyelid AO & subtle outer-corner vascular warmth
      const scleraAO = smoothstep(0.35, 0.96, normD);
      const upperLidShade = smoothstep(-0.06, -0.46, dy / (size * 0.5)) * 0.24;
      const vesselWave = Math.pow(Math.max(0, Math.sin(ang * 19 + normD * 14) * Math.cos(ang * 31 - normD * 9)), 4);
      const vesselMask = smoothstep(0.46, 0.88, normD) * vesselWave * 0.07;

      let r = 240 * (1 - scleraAO * 0.34 - upperLidShade) + vesselMask * 28;
      let g = 232 * (1 - scleraAO * 0.42 - upperLidShade) - vesselMask * 14;
      let b = 228 * (1 - scleraAO * 0.45 - upperLidShade) - vesselMask * 16;

      // Soft scleral transition ring around limbus
      const outerHalo = 1 - smoothstep(irisR, irisR * 1.19, dist);
      r *= 1 - outerHalo * 0.13;
      g *= 1 - outerHalo * 0.15;
      b *= 1 - outerHalo * 0.15;

      if (dist <= irisR * 1.04) {
        const irisMask = 1 - smoothstep(irisR * 0.955, irisR * 1.03, dist);
        const rFrac = Math.min(1, dist / irisR);
        // Multi-harmonic radial iris stroma fibers + organic iris crypts
        const fibers =
          0.5 +
          0.21 * Math.sin(ang * 31.0 + rFrac * 4.5) +
          0.15 * Math.sin(ang * 59.0 - rFrac * 7.5) +
          0.11 * Math.cos(ang * 97.0 + rFrac * 3.2) +
          0.07 * Math.sin(ang * 149.0 - rFrac * 5.0);
        const crypts = Math.pow(Math.max(0, Math.sin(ang * 17.0 + 1.2) * Math.cos(rFrac * Math.PI * 2.4)), 3) * 0.28;
        // Caustic lower-right light bounce inside deep espresso-amber iris + collarette ring
        const bounce = smoothstep(-0.32, 0.82, (dx * 0.45 + dy * 0.85) / irisR) * 0.46;
        const collarette = Math.exp(-Math.pow((rFrac - 0.52) / 0.14, 2)) * 0.42;
        const limbal = smoothstep(limbalIn, irisR * 0.985, dist);

        let ir = (44 + 48 * fibers + 36 * collarette) * (1 - crypts) * (0.72 + bounce) * (1 - limbal * 0.76);
        let ig = (25 + 28 * fibers + 22 * collarette) * (1 - crypts) * (0.68 + bounce) * (1 - limbal * 0.79);
        let ib = (15 + 16 * fibers + 12 * collarette) * (1 - crypts) * (0.66 + bounce) * (1 - limbal * 0.82);

        // Soft upper eyelid shadow across top of iris
        const topShade = smoothstep(-irisR * 0.08, -irisR * 0.76, dy);
        ir *= 1 - topShade * 0.5;
        ig *= 1 - topShade * 0.5;
        ib *= 1 - topShade * 0.5;

        // Crisp dark pupil in center
        const pupilMask = 1 - smoothstep(pupilR * 0.9, pupilR * 1.05, dist);
        ir = ir * (1 - pupilMask) + 5 * pupilMask;
        ig = ig * (1 - pupilMask) + 5 * pupilMask;
        ib = ib * (1 - pupilMask) + 6 * pupilMask;

        // Primary upper-left studio softbox catchlight + subtle secondary lower-right rim pinpoint
        const glint1D = Math.hypot(dx + irisR * 0.34, dy + irisR * 0.34);
        const glint1 = (1 - smoothstep(irisR * 0.075, irisR * 0.155, glint1D)) * 0.84;
        const glint2D = Math.hypot(dx - irisR * 0.28, dy - irisR * 0.26);
        const glint2 = (1 - smoothstep(irisR * 0.03, irisR * 0.075, glint2D)) * 0.36;
        const glint = Math.min(1, glint1 + glint2);
        ir = ir * (1 - glint) + 252 * glint;
        ig = ig * (1 - glint) + 254 * glint;
        ib = ib * (1 - glint) + 255 * glint;

        r = r * (1 - irisMask) + ir * irisMask;
        g = g * (1 - irisMask) + ig * irisMask;
        b = b * (1 - irisMask) + ib * irisMask;
      }

      const off = (y * size + x) * 3;
      buf[off] = Math.max(0, Math.min(255, Math.round(r)));
      buf[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buf[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }
  return sharp(buf, { raw: { width: size, height: size, channels: 3 } })
    .webp({ quality, effort: 6 })
    .toBuffer();
}

async function processImage(imgIdx, { maxDim, quality = 88, recolor = null, sharpen = false, clothNormalWeave = false, nearLossless = false }) {
  const bytes = readImageBytes(imgIdx);
  let pipeline = sharp(bytes);
  if (recolor) {
    const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const recolored = recolorRawRgb(data, info.width, info.height, info.channels, recolor.rgb, recolor.mode);
    pipeline = sharp(recolored, { raw: { width: info.width, height: info.height, channels: info.channels } }).removeAlpha();
  } else if (clothNormalWeave) {
    const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const enhanced = enhanceClothNormalRgb(data, info.width, info.height, info.channels);
    pipeline = sharp(enhanced, { raw: { width: info.width, height: info.height, channels: info.channels } }).removeAlpha();
  }
  const meta = await sharp(bytes).metadata();
  if (maxDim && (meta.width > maxDim || meta.height > maxDim)) {
    pipeline = pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside', kernel: 'lanczos3' });
  }
  if (sharpen) {
    pipeline = pipeline.sharpen({ sigma: 0.58, m1: 0.38, m2: 0.92 });
  }
  return pipeline.webp({ quality, nearLossless, smartSubsample: true, effort: 6 }).toBuffer();
}

// Compute smooth orthonormal per-vertex UV tangents (VEC4: tx, ty, tz, handedness) for normal-mapped meshes lacking TANGENT
function computeMeshTangents(pos, norm, uv, indices, vertCount) {
  const tan1 = new Float32Array(vertCount * 3);
  const tan2 = new Float32Array(vertCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const i1 = indices[i];
    const i2 = indices[i + 1];
    const i3 = indices[i + 2];

    const x1 = pos[i2 * 3] - pos[i1 * 3];
    const y1 = pos[i2 * 3 + 1] - pos[i1 * 3 + 1];
    const z1 = pos[i2 * 3 + 2] - pos[i1 * 3 + 2];
    const x2 = pos[i3 * 3] - pos[i1 * 3];
    const y2 = pos[i3 * 3 + 1] - pos[i1 * 3 + 1];
    const z2 = pos[i3 * 3 + 2] - pos[i1 * 3 + 2];

    const s1 = uv[i2 * 2] - uv[i1 * 2];
    const t1 = uv[i2 * 2 + 1] - uv[i1 * 2 + 1];
    const s2 = uv[i3 * 2] - uv[i1 * 2];
    const t2 = uv[i3 * 2 + 1] - uv[i1 * 2 + 1];

    const denom = s1 * t2 - s2 * t1;
    if (Math.abs(denom) < 1e-8) continue;
    const r = 1.0 / denom;
    const sx = (t2 * x1 - t1 * x2) * r;
    const sy = (t2 * y1 - t1 * y2) * r;
    const sz = (t2 * z1 - t1 * z2) * r;
    const tx = (s1 * x2 - s2 * x1) * r;
    const ty = (s1 * y2 - s2 * y1) * r;
    const tz = (s1 * z2 - s2 * z1) * r;

    for (const vi of [i1, i2, i3]) {
      tan1[vi * 3] += sx;
      tan1[vi * 3 + 1] += sy;
      tan1[vi * 3 + 2] += sz;
      tan2[vi * 3] += tx;
      tan2[vi * 3 + 1] += ty;
      tan2[vi * 3 + 2] += tz;
    }
  }

  const out = new Float32Array(vertCount * 4);
  for (let i = 0; i < vertCount; i++) {
    const nx = norm[i * 3];
    const ny = norm[i * 3 + 1];
    const nz = norm[i * 3 + 2];
    const tx = tan1[i * 3];
    const ty = tan1[i * 3 + 1];
    const tz = tan1[i * 3 + 2];

    // Gram-Schmidt orthogonalize
    const ndott = nx * tx + ny * ty + nz * tz;
    let ox = tx - nx * ndott;
    let oy = ty - ny * ndott;
    let oz = tz - nz * ndott;
    const len = Math.hypot(ox, oy, oz);
    if (len > 1e-6) {
      ox /= len;
      oy /= len;
      oz /= len;
    } else {
      // Orthonormal fallback perpendicular to normal
      if (Math.abs(nx) < 0.9) {
        const fl = Math.hypot(0, nz, -ny) || 1;
        ox = 0; oy = nz / fl; oz = -ny / fl;
      } else {
        const fl = Math.hypot(-nz, 0, nx) || 1;
        ox = -nz / fl; oy = 0; oz = nx / fl;
      }
    }

    const cx = ny * tz - nz * ty;
    const cy = nz * tx - nx * tz;
    const cz = nx * ty - ny * tx;
    const handedness = cx * tan2[i * 3] + cy * tan2[i * 3 + 1] + cz * tan2[i * 3 + 2] < 0 ? -1 : 1;

    out[i * 4] = ox;
    out[i * 4 + 1] = oy;
    out[i * 4 + 2] = oz;
    out[i * 4 + 3] = handedness;
  }
  return out;
}

// Binary chunk packer (4-byte aligned segments)
const binChunks = [];
let binByteOffset = 0;
const newBufferViews = [];
const newAccessors = [];

function pushBufferView(buffer, target, byteStride) {
  const pad = (4 - (binByteOffset % 4)) % 4;
  if (pad > 0) {
    binChunks.push(Buffer.alloc(pad));
    binByteOffset += pad;
  }
  const bvIndex = newBufferViews.length;
  const bv = {
    buffer: 0,
    byteOffset: binByteOffset,
    byteLength: buffer.length,
  };
  if (target !== undefined) bv.target = target;
  if (byteStride !== undefined) bv.byteStride = byteStride;
  newBufferViews.push(bv);
  binChunks.push(buffer);
  binByteOffset += buffer.length;
  return bvIndex;
}

function addAccessor({ buffer, target, byteStride, componentType, count, type, normalized, min, max }) {
  const bvIndex = pushBufferView(buffer, target, byteStride);
  const acc = {
    bufferView: bvIndex,
    componentType,
    count,
    type,
  };
  if (normalized) acc.normalized = true;
  if (min) acc.min = min;
  if (max) acc.max = max;
  const idx = newAccessors.length;
  newAccessors.push(acc);
  return idx;
}

function encodePositionsFloat32(arr, count) {
  const buf = Buffer.alloc(count * 12);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      const v = arr[i * 3 + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
      buf.writeFloatLE(v, i * 12 + c * 4);
    }
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5126,
    count,
    type: 'VEC3',
    min,
    max,
  });
}

// 16-bit normalized signed normals (8-byte stride for WebGL/glTF 4-byte alignment; 256x smoother speculars than Int8)
function encodeNormalsInt16(arr, count) {
  const buf = Buffer.alloc(count * 8);
  for (let i = 0; i < count; i++) {
    const x = arr[i * 3];
    const y = arr[i * 3 + 1];
    const z = arr[i * 3 + 2];
    const len = Math.hypot(x, y, z) || 1;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((x / len) * 32767))), i * 8);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((y / len) * 32767))), i * 8 + 2);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((z / len) * 32767))), i * 8 + 4);
    buf.writeInt16LE(0, i * 8 + 6);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    byteStride: 8,
    componentType: 5122,
    count,
    type: 'VEC3',
    normalized: true,
  });
}

function encodeTangentsInt16(arr, count) {
  const buf = Buffer.alloc(count * 8);
  for (let i = 0; i < count; i++) {
    const x = arr[i * 4];
    const y = arr[i * 4 + 1];
    const z = arr[i * 4 + 2];
    const w = arr[i * 4 + 3];
    const len = Math.hypot(x, y, z) || 1;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((x / len) * 32767))), i * 8);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((y / len) * 32767))), i * 8 + 2);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round((z / len) * 32767))), i * 8 + 4);
    buf.writeInt16LE(w >= 0 ? 32767 : -32767, i * 8 + 6);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5122,
    count,
    type: 'VEC4',
    normalized: true,
  });
}

function encodeUvUint16(arr, count) {
  const buf = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const u = Math.max(0, Math.min(1, arr[i * 2]));
    const v = Math.max(0, Math.min(1, arr[i * 2 + 1]));
    buf.writeUInt16LE(Math.round(u * 65535), i * 4);
    buf.writeUInt16LE(Math.round(v * 65535), i * 4 + 2);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5123,
    count,
    type: 'VEC2',
    normalized: true,
  });
}

function encodeJointsUint8(arr, count) {
  const buf = Buffer.alloc(count * 4);
  for (let i = 0; i < count * 4; i++) {
    buf.writeUInt8(Math.round(arr[i]), i);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5121,
    count,
    type: 'VEC4',
  });
}

function encodeWeightsUint16(arr, count) {
  const buf = Buffer.alloc(count * 8);
  for (let i = 0; i < count; i++) {
    const w0 = Math.max(0, arr[i * 4]);
    const w1 = Math.max(0, arr[i * 4 + 1]);
    const w2 = Math.max(0, arr[i * 4 + 2]);
    const w3 = Math.max(0, arr[i * 4 + 3]);
    const sum = w0 + w1 + w2 + w3 || 1;
    const vals = [
      Math.round((w0 / sum) * 65535),
      Math.round((w1 / sum) * 65535),
      Math.round((w2 / sum) * 65535),
      Math.round((w3 / sum) * 65535),
    ];
    const diff = 65535 - (vals[0] + vals[1] + vals[2] + vals[3]);
    if (diff !== 0) {
      let maxIdx = 0;
      for (let k = 1; k < 4; k++) if (vals[k] > vals[maxIdx]) maxIdx = k;
      vals[maxIdx] = Math.max(0, Math.min(65535, vals[maxIdx] + diff));
    }
    buf.writeUInt16LE(vals[0], i * 8);
    buf.writeUInt16LE(vals[1], i * 8 + 2);
    buf.writeUInt16LE(vals[2], i * 8 + 4);
    buf.writeUInt16LE(vals[3], i * 8 + 6);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5123,
    count,
    type: 'VEC4',
    normalized: true,
  });
}

function encodeIndicesUint16(arr) {
  const buf = Buffer.alloc(arr.length * 2);
  for (let i = 0; i < arr.length; i++) {
    buf.writeUInt16LE(arr[i], i * 2);
  }
  return addAccessor({
    buffer: buf,
    target: 34963,
    componentType: 5123,
    count: arr.length,
    type: 'SCALAR',
  });
}

function compactAttribute(arr, comps, oldToNew, newCount) {
  const out = new Float32Array(newCount * comps);
  for (const [oldIdx, newIdx] of oldToNew.entries()) {
    for (let c = 0; c < comps; c++) {
      out[newIdx * comps + c] = arr[oldIdx * comps + c];
    }
  }
  return out;
}

async function main() {
  // 1. Keep skin inverseBindMatrices intact
  const srcSkin = srcJson.skins[0];
  const ibm = readAccessor(srcSkin.inverseBindMatrices);
  const ibmBuf = Buffer.alloc(ibm.data.length * 4);
  for (let i = 0; i < ibm.data.length; i++) ibmBuf.writeFloatLE(ibm.data[i], i * 4);
  const ibmAccIdx = addAccessor({
    buffer: ibmBuf,
    componentType: 5126,
    count: ibm.count,
    type: 'MAT4',
  });

  // 2. Process & pack high-DPI WebP textures
  const imageSpecs = [
    { key: 'eye', syntheticEye: true, maxDim: 512, quality: 94 },
    { key: 'skin', srcImg: 1, maxDim: 1024, quality: 92, recolor: { rgb: [222, 174, 142], mode: 'skin' }, sharpen: true },
    { key: 'teeth', srcImg: 0, maxDim: 128, quality: 88 },
    { key: 'bottomD', srcImg: 10, maxDim: 1024, quality: 90, recolor: { rgb: [34, 42, 56], mode: 'pants' }, sharpen: true },
    { key: 'bottomN', srcImg: 9, maxDim: 512, quality: 92, clothNormalWeave: true },
    { key: 'bottomMR', srcImg: 11, maxDim: 512, quality: 86 },
    { key: 'footD', srcImg: 13, maxDim: 1024, quality: 90, recolor: { rgb: [36, 44, 56], mode: 'shoes' }, sharpen: true },
    { key: 'footN', srcImg: 12, maxDim: 512, quality: 92 },
    { key: 'footR', srcImg: 14, maxDim: 512, quality: 86 },
  ];

  const newImages = [];
  const newTextures = [];
  const texIndexByKey = {};

  for (const spec of imageSpecs) {
    const webpBuf = spec.syntheticEye
      ? await generateRealisticEyeWebP(spec.maxDim, spec.quality)
      : await processImage(spec.srcImg, spec);
    const bvIdx = pushBufferView(webpBuf);
    const imgIdx = newImages.length;
    newImages.push({
      name: spec.key,
      mimeType: 'image/webp',
      bufferView: bvIdx,
    });
    const texIdx = newTextures.length;
    newTextures.push({
      sampler: 0,
      extensions: { EXT_texture_webp: { source: imgIdx } },
    });
    texIndexByKey[spec.key] = texIdx;
    console.log(`  image[${imgIdx}] ${spec.key.padEnd(10)}: ${(webpBuf.length / 1024).toFixed(1)} KB (WebP)`);
  }

  // 3. Build kept materials
  const newMaterials = [
    {
      name: 'Wolf3D_Eye',
      pbrMetallicRoughness: { metallicFactor: 0, baseColorTexture: { index: texIndexByKey.eye } },
    },
    {
      name: 'Wolf3D_Skin',
      pbrMetallicRoughness: {
        roughnessFactor: 0.46,
        metallicFactor: 0.01,
        baseColorTexture: { index: texIndexByKey.skin },
      },
    },
    {
      name: 'Wolf3D_Teeth',
      doubleSided: true,
      pbrMetallicRoughness: { metallicFactor: 0, baseColorTexture: { index: texIndexByKey.teeth } },
    },
    {
      name: 'Wolf3D_Body',
      pbrMetallicRoughness: { roughnessFactor: 0.72, metallicFactor: 0.02 },
    },
    {
      name: 'Wolf3D_Outfit_Bottom',
      pbrMetallicRoughness: {
        roughnessFactor: 0.84,
        metallicFactor: 0.03,
        baseColorTexture: { index: texIndexByKey.bottomD },
        metallicRoughnessTexture: { index: texIndexByKey.bottomMR },
      },
      normalTexture: { index: texIndexByKey.bottomN },
    },
    {
      name: 'Wolf3D_Outfit_Footwear',
      pbrMetallicRoughness: {
        roughnessFactor: 0.52,
        metallicFactor: 0.06,
        baseColorTexture: { index: texIndexByKey.footD },
        metallicRoughnessTexture: { index: texIndexByKey.footR },
      },
      normalTexture: { index: texIndexByKey.footN },
    },
  ];
  const matIdxByName = Object.fromEntries(newMaterials.map((m, i) => [m.name, i]));

  // 4. Build kept meshes with Int16 smooth normals, Uint16 joint weights, and orthonormal tangents
  const KEEP_MESHES = [
    { name: 'EyeLeft', mat: 'Wolf3D_Eye', keepTangent: false, keepUv: true },
    { name: 'EyeRight', mat: 'Wolf3D_Eye', keepTangent: false, keepUv: true },
    { name: 'Wolf3D_Head', mat: 'Wolf3D_Skin', keepTangent: true, computeTangentIfMissing: true, keepUv: true },
    { name: 'Wolf3D_Teeth', mat: 'Wolf3D_Teeth', keepTangent: false, keepUv: true },
    { name: 'Wolf3D_Body', mat: 'Wolf3D_Body', keepTangent: true, keepUv: true, filterHands: true },
    { name: 'Wolf3D_Outfit_Bottom', mat: 'Wolf3D_Outfit_Bottom', keepTangent: true, keepUv: true },
    { name: 'Wolf3D_Outfit_Footwear', mat: 'Wolf3D_Outfit_Footwear', keepTangent: true, keepUv: true },
  ];

  const newMeshes = [];
  const meshIdxByName = {};

  for (const cfg of KEEP_MESHES) {
    const srcMesh = srcJson.meshes.find((m) => m.name === cfg.name);
    if (!srcMesh) throw new Error(`Missing mesh ${cfg.name}`);
    const prim = srcMesh.primitives[0];

    let pos = readAccessor(prim.attributes.POSITION).data;
    let norm = readAccessor(prim.attributes.NORMAL).data;
    let joints = readAccessor(prim.attributes.JOINTS_0).data;
    let weights = readAccessor(prim.attributes.WEIGHTS_0).data;
    let uv = cfg.keepUv && prim.attributes.TEXCOORD_0 !== undefined ? readAccessor(prim.attributes.TEXCOORD_0).data : null;
    let tangent = cfg.keepTangent && prim.attributes.TANGENT !== undefined ? readAccessor(prim.attributes.TANGENT).data : null;
    let indices = Array.from(readAccessor(prim.indices).data);
    let vertCount = pos.length / 3;

    if (cfg.filterHands) {
      const keptTris = [];
      const oldToNew = new Map();
      let nextVert = 0;
      for (let ti = 0; ti < indices.length; ti += 3) {
        let hasHandVert = false;
        for (let k = 0; k < 3; k++) {
          const vi = indices[ti + k];
          const ax = Math.abs(pos[vi * 3]);
          const py = pos[vi * 3 + 1];
          const pz = pos[vi * 3 + 2];
          if (ax >= 0.36 && py >= 0.84 && py <= 1.15) {
            const wd = (ax - 0.45) * 0.554 + (py - 1.069) * -0.748 + (pz - 0.031) * 0.36;
            if (wd >= -0.014) {
              hasHandVert = true;
              break;
            }
          }
        }
        if (hasHandVert) {
          for (let k = 0; k < 3; k++) {
            const oldVi = indices[ti + k];
            let newVi = oldToNew.get(oldVi);
            if (newVi === undefined) {
              newVi = nextVert++;
              oldToNew.set(oldVi, newVi);
            }
            keptTris.push(newVi);
          }
        }
      }
      pos = compactAttribute(pos, 3, oldToNew, nextVert);
      norm = compactAttribute(norm, 3, oldToNew, nextVert);
      joints = compactAttribute(joints, 4, oldToNew, nextVert);
      weights = compactAttribute(weights, 4, oldToNew, nextVert);
      if (uv) uv = compactAttribute(uv, 2, oldToNew, nextVert);
      if (tangent) tangent = compactAttribute(tangent, 4, oldToNew, nextVert);
      indices = keptTris;
      vertCount = nextVert;
      console.log(`  Wolf3D_Body hand-filtered: ${vertCount} verts, ${indices.length / 3} tris`);
    }

    if (!tangent && cfg.computeTangentIfMissing && uv) {
      tangent = computeMeshTangents(pos, norm, uv, indices, vertCount);
      console.log(`  ${cfg.name}: precomputed orthonormal UV tangents (${vertCount} verts)`);
    }

    const attrs = {
      POSITION: encodePositionsFloat32(pos, vertCount),
      NORMAL: encodeNormalsInt16(norm, vertCount),
      JOINTS_0: encodeJointsUint8(joints, vertCount),
      WEIGHTS_0: encodeWeightsUint16(weights, vertCount),
    };
    if (uv) attrs.TEXCOORD_0 = encodeUvUint16(uv, vertCount);
    if (tangent) attrs.TANGENT = encodeTangentsInt16(tangent, vertCount);

    const meshIdx = newMeshes.length;
    newMeshes.push({
      name: cfg.name,
      primitives: [
        {
          attributes: attrs,
          indices: encodeIndicesUint16(indices),
          material: matIdxByName[cfg.mat],
          mode: 4,
        },
      ],
    });
    meshIdxByName[cfg.name] = meshIdx;
  }

  // 5. Rebuild nodes keeping bones 0..66 at exact indices
  const newNodes = srcJson.nodes.slice(0, 67).map((n) => ({ ...n }));
  const meshNodeIndices = [];
  for (const cfg of KEEP_MESHES) {
    const idx = newNodes.length;
    newNodes.push({ name: cfg.name, mesh: meshIdxByName[cfg.name], skin: 0 });
    meshNodeIndices.push(idx);
  }
  const armatureIdx = newNodes.length;
  newNodes.push({
    name: 'Armature',
    children: [66, ...meshNodeIndices],
  });

  // Pad BIN chunk to 4-byte boundary
  const binPad = (4 - (binByteOffset % 4)) % 4;
  if (binPad > 0) {
    binChunks.push(Buffer.alloc(binPad));
    binByteOffset += binPad;
  }
  const binBuffer = Buffer.concat(binChunks);

  const outJson = {
    asset: {
      version: '2.0',
      generator: 'minhnhat-home-3d-optimizer-hd',
      extras: {
        bakedRecolor: true,
        bakedPantsRecolor: true,
        prunedHandBody: true,
        hasHandUv: true,
        hasHeadTangent: true,
        hasSculptedBottomNormal: true,
        int16Normals: true,
      },
    },
    extensionsUsed: ['KHR_mesh_quantization', 'EXT_texture_webp'],
    extensionsRequired: ['KHR_mesh_quantization', 'EXT_texture_webp'],
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [armatureIdx] }],
    nodes: newNodes,
    skins: [{ inverseBindMatrices: ibmAccIdx, joints: srcSkin.joints }],
    meshes: newMeshes,
    materials: newMaterials,
    textures: newTextures,
    images: newImages,
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    accessors: newAccessors,
    bufferViews: newBufferViews,
    buffers: [{ byteLength: binBuffer.length }],
  };

  let jsonBytes = Buffer.from(JSON.stringify(outJson), 'utf8');
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLength = 12 + 8 + jsonBytes.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBytes.length, 0);
  jsonHeader.write('JSON', 4, 'ascii');

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.write('BIN\0', 4, 'ascii');

  const outGlb = Buffer.concat([header, jsonHeader, jsonBytes, binHeader, binBuffer]);
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, outGlb);

  const origGzip = zlib.gzipSync(raw).length;
  const optGzip = zlib.gzipSync(outGlb).length;
  const optBr = zlib.brotliCompressSync(outGlb).length;

  console.log('\n=== GLB HD OPTIMIZATION RESULT ===');
  console.log(`Original : ${(raw.length / 1024).toFixed(1)} KB raw | ${(origGzip / 1024).toFixed(1)} KB gzip`);
  console.log(`Optimized: ${(outGlb.length / 1024).toFixed(1)} KB raw | ${(optGzip / 1024).toFixed(1)} KB gzip | ${(optBr / 1024).toFixed(1)} KB brotli`);
  console.log(`Savings  : ${((1 - outGlb.length / raw.length) * 100).toFixed(1)}% raw | ${((1 - optGzip / origGzip) * 100).toFixed(1)}% gzip`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
