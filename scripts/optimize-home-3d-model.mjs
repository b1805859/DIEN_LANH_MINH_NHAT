#!/usr/bin/env node
/**
 * Optimizes the ReadyPlayerMe technician GLB for the homepage 3D scene:
 * 1. Strips meshes & textures discarded at runtime (Wolf3D_Headwear, Wolf3D_Beard, Wolf3D_Outfit_Top).
 * 2. Strips unused morph targets (weights [0,0]) and unused Wolf3D_Outfit_Bottom normal map.
 * 3. Pre-filters Wolf3D_Body to only the hand triangles used for nitrile gloves and strips unused UVs/tangents/textures.
 * 4. Bakes runtime diffuse recoloring (pants, shoes, skin) directly into textures so runtime CPU recolor is eliminated.
 * 5. Converts kept textures to WebP (EXT_texture_webp) at crisp visual resolutions.
 * 6. Compacts vertex attributes (WEIGHTS_0 -> u8 norm, NORMAL/TANGENT -> i8 norm, TEXCOORD_0 -> u16 norm via
 *    KHR_mesh_quantization) while keeping POSITION as exact Float32 so bind-space shaders and telemetry match bit-for-bit.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';

const INPUT_PATH = process.argv[2] || 'apps/web/public/models/home-3d/technician.glb';
const OUTPUT_PATH = process.argv[3] || 'apps/web/public/models/home-3d/technician-v2.glb';

if (!fs.existsSync(INPUT_PATH)) {
  console.error(`Input GLB not found: ${INPUT_PATH}`);
  console.error('Usage: node scripts/optimize-home-3d-model.mjs <source.glb> [output.glb]');
  process.exit(1);
}
const raw = fs.readFileSync(INPUT_PATH);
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

// Exact port of recolorTexturePreserveShading() from apps/web/components/home-3d/scene.js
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
        const isMetal = lum > 0.45 && Math.abs(out[i] - out[i + 2]) < 45;
        if (isMetal) {
          out[i] = Math.min(255, Math.round(lum * 225));
          out[i + 1] = Math.min(255, Math.round(lum * 232));
          out[i + 2] = Math.min(255, Math.round(lum * 242));
        } else {
          out[i] = Math.round(lum * 38);
          out[i + 1] = Math.round(lum * 42);
          out[i + 2] = Math.round(lum * 48);
        }
      } else {
        const f = Math.min(1.45, Math.max(0.45, lum * 1.38));
        out[i] = Math.min(255, Math.round(targetRgb[0] * f));
        out[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
        out[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
      }
    } else if (mode === 'shoes') {
      const f = Math.min(1.5, Math.max(0.42, lum * 1.65));
      out[i] = Math.min(255, Math.round(targetRgb[0] * f));
      out[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
      out[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
    } else if (mode === 'skin') {
      const r = out[i];
      const g = out[i + 1];
      const b = out[i + 2];
      out[i] = Math.min(255, Math.round(r * 0.96 + 6));
      out[i + 1] = Math.min(255, Math.round(g * 0.92 + 4));
      out[i + 2] = Math.min(255, Math.round(b * 0.85));
    }
  }
  return out;
}

async function processImage(imgIdx, { maxDim, quality = 84, recolor = null }) {
  const bytes = readImageBytes(imgIdx);
  let pipeline = sharp(bytes);
  if (recolor) {
    const { data, info } = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const recolored = recolorRawRgb(data, info.width, info.height, info.channels, recolor.rgb, recolor.mode);
    pipeline = sharp(recolored, { raw: { width: info.width, height: info.height, channels: info.channels } }).removeAlpha();
  }
  const meta = await sharp(bytes).metadata();
  if (maxDim && (meta.width > maxDim || meta.height > maxDim)) {
    pipeline = pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside' });
  }
  return pipeline.webp({ quality, effort: 6 }).toBuffer();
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

function encodeNormalsInt8(arr, count) {
  // 4-byte stride for WebGL/glTF 4-byte attribute alignment
  const buf = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const x = arr[i * 3];
    const y = arr[i * 3 + 1];
    const z = arr[i * 3 + 2];
    const len = Math.hypot(x, y, z) || 1;
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((x / len) * 127))), i * 4);
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((y / len) * 127))), i * 4 + 1);
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((z / len) * 127))), i * 4 + 2);
    buf.writeInt8(0, i * 4 + 3);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    byteStride: 4,
    componentType: 5120,
    count,
    type: 'VEC3',
    normalized: true,
  });
}

function encodeTangentsInt8(arr, count) {
  const buf = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const x = arr[i * 4];
    const y = arr[i * 4 + 1];
    const z = arr[i * 4 + 2];
    const w = arr[i * 4 + 3];
    const len = Math.hypot(x, y, z) || 1;
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((x / len) * 127))), i * 4);
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((y / len) * 127))), i * 4 + 1);
    buf.writeInt8(Math.max(-127, Math.min(127, Math.round((z / len) * 127))), i * 4 + 2);
    buf.writeInt8(w >= 0 ? 127 : -127, i * 4 + 3);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5120,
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

function encodeWeightsUint8(arr, count) {
  const buf = Buffer.alloc(count * 4);
  for (let i = 0; i < count; i++) {
    const w0 = Math.max(0, arr[i * 4]);
    const w1 = Math.max(0, arr[i * 4 + 1]);
    const w2 = Math.max(0, arr[i * 4 + 2]);
    const w3 = Math.max(0, arr[i * 4 + 3]);
    const sum = w0 + w1 + w2 + w3 || 1;
    const vals = [
      Math.round((w0 / sum) * 255),
      Math.round((w1 / sum) * 255),
      Math.round((w2 / sum) * 255),
      Math.round((w3 / sum) * 255),
    ];
    // Guarantee exact sum to 255 on the dominant weight
    const diff = 255 - (vals[0] + vals[1] + vals[2] + vals[3]);
    if (diff !== 0) {
      let maxIdx = 0;
      for (let k = 1; k < 4; k++) if (vals[k] > vals[maxIdx]) maxIdx = k;
      vals[maxIdx] = Math.max(0, Math.min(255, vals[maxIdx] + diff));
    }
    buf.writeUInt8(vals[0], i * 4);
    buf.writeUInt8(vals[1], i * 4 + 1);
    buf.writeUInt8(vals[2], i * 4 + 2);
    buf.writeUInt8(vals[3], i * 4 + 3);
  }
  return addAccessor({
    buffer: buf,
    target: 34962,
    componentType: 5121,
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

  // 2. Process & pack kept WebP textures
  const imageSpecs = [
    { key: 'eye', srcImg: 2, maxDim: 64, quality: 90 },
    { key: 'skin', srcImg: 1, maxDim: 512, quality: 86, recolor: { rgb: [222, 174, 142], mode: 'skin' } },
    { key: 'teeth', srcImg: 0, maxDim: 128, quality: 82 },
    { key: 'bottomD', srcImg: 10, maxDim: 512, quality: 84, recolor: { rgb: [46, 56, 70], mode: 'pants' } },
    { key: 'bottomMR', srcImg: 11, maxDim: 256, quality: 82 },
    { key: 'footD', srcImg: 13, maxDim: 512, quality: 84, recolor: { rgb: [34, 41, 52], mode: 'shoes' } },
    { key: 'footN', srcImg: 12, maxDim: 256, quality: 85 },
    { key: 'footR', srcImg: 14, maxDim: 256, quality: 82 },
  ];

  const newImages = [];
  const newTextures = [];
  const texIndexByKey = {};

  for (const spec of imageSpecs) {
    const webpBuf = await processImage(spec.srcImg, spec);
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
        roughnessFactor: 0.5,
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
        roughnessFactor: 0.86,
        metallicFactor: 0.03,
        baseColorTexture: { index: texIndexByKey.bottomD },
        metallicRoughnessTexture: { index: texIndexByKey.bottomMR },
      },
    },
    {
      name: 'Wolf3D_Outfit_Footwear',
      pbrMetallicRoughness: {
        roughnessFactor: 0.6,
        metallicFactor: 0.05,
        baseColorTexture: { index: texIndexByKey.footD },
        metallicRoughnessTexture: { index: texIndexByKey.footR },
      },
      normalTexture: { index: texIndexByKey.footN },
    },
  ];
  const matIdxByName = Object.fromEntries(newMaterials.map((m, i) => [m.name, i]));

  // 4. Build kept meshes
  const KEEP_MESHES = [
    { name: 'EyeLeft', mat: 'Wolf3D_Eye', keepTangent: false, keepUv: true },
    { name: 'EyeRight', mat: 'Wolf3D_Eye', keepTangent: false, keepUv: true },
    { name: 'Wolf3D_Head', mat: 'Wolf3D_Skin', keepTangent: false, keepUv: true },
    { name: 'Wolf3D_Teeth', mat: 'Wolf3D_Teeth', keepTangent: false, keepUv: true },
    { name: 'Wolf3D_Body', mat: 'Wolf3D_Body', keepTangent: false, keepUv: false, filterHands: true },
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
      indices = keptTris;
      vertCount = nextVert;
      console.log(`  Wolf3D_Body hand-filtered: ${vertCount} verts, ${indices.length / 3} tris`);
    }

    const attrs = {
      POSITION: encodePositionsFloat32(pos, vertCount),
      NORMAL: encodeNormalsInt8(norm, vertCount),
      JOINTS_0: encodeJointsUint8(joints, vertCount),
      WEIGHTS_0: encodeWeightsUint8(weights, vertCount),
    };
    if (uv) attrs.TEXCOORD_0 = encodeUvUint16(uv, vertCount);
    if (tangent) attrs.TANGENT = encodeTangentsInt8(tangent, vertCount);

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
      generator: 'minhnhat-home-3d-optimizer',
      extras: {
        bakedRecolor: true,
        prunedHandBody: true,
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

  console.log('\n=== GLB OPTIMIZATION RESULT ===');
  console.log(`Original : ${(raw.length / 1024).toFixed(1)} KB raw | ${(origGzip / 1024).toFixed(1)} KB gzip`);
  console.log(`Optimized: ${(outGlb.length / 1024).toFixed(1)} KB raw | ${(optGzip / 1024).toFixed(1)} KB gzip | ${(optBr / 1024).toFixed(1)} KB brotli`);
  console.log(`Savings  : ${((1 - outGlb.length / raw.length) * 100).toFixed(1)}% raw | ${((1 - optGzip / origGzip) * 100).toFixed(1)}% gzip`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
