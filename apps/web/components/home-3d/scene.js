// Home service scene with three independently posed technicians.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HOME_3D_MODEL_URL } from './constants';


/** Mount one self-contained scene. The caller owns the AbortSignal and the surrounding React UI. */
export async function mountHomeScene(root, { signal, onEquipmentChange, modelBufferPromise }) {
  // Start with inexpensive contact shadows before considering a shadow map.
  const shadowsEnabled = false;
  signal.throwIfAborted();
  // Kick off or adopt the GLB fetch immediately without blocking WebGL/room setup.
  const techGlbPromise = modelBufferPromise ?? fetch(HOME_3D_MODEL_URL, {
    mode: 'cors',
    credentials: 'same-origin',
    signal,
  }).then((response) => {
    if (!response.ok) throw new Error('Unable to load the technician model');
    return response.arrayBuffer();
  });
  const listeners = new AbortController();
  let renderer, scene, pmremGenerator, roomEnv, keySun;
  let washerPinObserver, visObs, resizeObserver;
  let disposed = false;
  let maxAnisotropy = 4;
  const pendingUpgradeTimers = new Set();
  const loadedRoots = new Set();
  const getElement = (id) => root.querySelector('#' + id);
  const listen = (target, event, callback, options = {}) =>
    target.addEventListener(event, callback, { ...options, signal: listeners.signal });

  function cancelPendingUpgrades() {
    for (const handle of pendingUpgradeTimers) {
      if (handle.idle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(handle.id);
      } else {
        window.clearTimeout(handle.id);
      }
    }
    pendingUpgradeTimers.clear();
  }

  function disposeScene() {
    if (disposed) return;
    disposed = true;
    cancelPendingUpgrades();
    listeners.abort();
    resizeObserver?.disconnect();
    visObs?.disconnect();
    washerPinObserver?.disconnect();
    renderer?.setAnimationLoop(null);
    const disposedSkeletons = new Set();
    const disposedGeos = new Set();
    const disposedMats = new Set();
    const disposedTexs = new Set();
    for (const object of [scene, ...loadedRoots]) object?.traverse((obj) => {
      if (obj.isSkinnedMesh && obj.skeleton && !disposedSkeletons.has(obj.skeleton)) {
        disposedSkeletons.add(obj.skeleton);
        obj.skeleton.dispose();
      }
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || disposedMats.has(m)) continue;
          disposedMats.add(m);
          for (const key in m) {
            const v = m[key];
            if (v && v.isTexture && !disposedTexs.has(v)) {
              disposedTexs.add(v);
              v.dispose();
            }
          }
          m.dispose();
        }
      }
    });
    if (keySun?.shadow?.map) {
      keySun.shadow.map.dispose();
      keySun.shadow.map = null;
    }
    if (scene) scene.environment = null;
    roomEnv?.dispose();
    pmremGenerator?.dispose();
    renderer?.renderLists.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
  }

  try {
    // ================= DETERMINISTIC SEEDED RANDOM =================
    function createRng(seed = 20261115) {
      let s = seed >>> 0;
      return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function updateEquipmentTray(id) {
      onEquipmentChange(id);
    }

    const roundedBoxCache = new Map();
    const cachedGeoSet = new Set();
    function roundedBox(w, h, d, segments = 3, radius = 0.01) {
      const maxDim = Math.max(w, h, d);
      const cappedSeg = maxDim >= 0.7 ? Math.min(Math.max(segments, 3), 4) : Math.min(Math.max(segments, 2), 3);
      const key = `${w}|${h}|${d}|${cappedSeg}|${radius}`;
      let geo = roundedBoxCache.get(key);
      if (!geo) {
        geo = new RoundedBoxGeometry(w, h, d, cappedSeg, radius);
        roundedBoxCache.set(key, geo);
        cachedGeoSet.add(geo);
      }
      return geo;
    }

    const _placeMat = new THREE.Matrix4();
    const _placeEuler = new THREE.Euler();
    const _placeQuat = new THREE.Quaternion();
    const _placePos = new THREE.Vector3();
    const _placeScale = new THREE.Vector3(1, 1, 1);
    function placeGeo(srcGeo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      const g = srcGeo.clone();
      _placePos.set(x, y, z);
      _placeEuler.set(rx, ry, rz);
      _placeQuat.setFromEuler(_placeEuler);
      _placeScale.set(sx, sy, sz);
      _placeMat.compose(_placePos, _placeQuat, _placeScale);
      g.applyMatrix4(_placeMat);
      return g;
    }

    // Fast indexed static geometry batcher: multiplies 3D micro-detail while reducing WebGL draw calls.
    function mergeStaticGeometries(geos, { keepUv = false, disposeInputs = true } = {}) {
      let totalVerts = 0;
      let totalIndices = 0;
      for (let i = 0; i < geos.length; i++) {
        const g = geos[i];
        if (!g.attributes.normal) g.computeVertexNormals();
        const vCount = g.attributes.position.count;
        totalVerts += vCount;
        totalIndices += g.index ? g.index.count : vCount;
      }
      const positions = new Float32Array(totalVerts * 3);
      const normals = new Float32Array(totalVerts * 3);
      const uvs = keepUv ? new Float32Array(totalVerts * 2) : null;
      const indices = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

      let vOffset = 0;
      let iOffset = 0;
      for (let i = 0; i < geos.length; i++) {
        const g = geos[i];
        const p = g.attributes.position;
        const n = g.attributes.normal;
        const u = keepUv ? g.attributes.uv : null;
        const count = p.count;
        for (let v = 0; v < count; v++) {
          const dst3 = (vOffset + v) * 3;
          positions[dst3] = p.getX(v);
          positions[dst3 + 1] = p.getY(v);
          positions[dst3 + 2] = p.getZ(v);
          normals[dst3] = n.getX(v);
          normals[dst3 + 1] = n.getY(v);
          normals[dst3 + 2] = n.getZ(v);
          if (uvs && u) {
            const dst2 = (vOffset + v) * 2;
            uvs[dst2] = u.getX(v);
            uvs[dst2 + 1] = u.getY(v);
          }
        }
        if (g.index) {
          const idxAttr = g.index;
          for (let k = 0; k < idxAttr.count; k++) {
            indices[iOffset++] = vOffset + idxAttr.getX(k);
          }
        } else {
          for (let k = 0; k < count; k++) {
            indices[iOffset++] = vOffset + k;
          }
        }
        vOffset += count;
        if (disposeInputs && !cachedGeoSet.has(g)) g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      merged.setIndex(new THREE.BufferAttribute(indices, 1));
      return merged;
    }

    // ================= PROCEDURAL PHOTOREALISTIC PBR TEXTURE GENERATORS =================
    function makeCanvas(w, h, willReadFrequently = false) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return { c, ctx: c.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined) };
    }

    function toTex(canvas, isColor = true, repeatX = 1, repeatY = 1) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = maxAnisotropy;
      if (repeatX !== 1 || repeatY !== 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
      }
      return tex;
    }

    // Fast Sobel normal map generator (no per-pixel closures or modulo; supports 1D uniform-row height maps).
    function heightCanvasToNormalTex(srcCanvas, strength = 2.0, repeatX = 1, repeatY = 1, uniformRows = false) {
      const w = srcCanvas.width;
      const h = srcCanvas.height;
      const src = srcCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
      const inv255 = 1 / 255;

      if (uniformRows) {
        const rowH = new Float32Array(w);
        for (let x = 0; x < w; x++) rowH[x] = src[x << 2] * inv255;
        const od = new Uint8Array(w * 4);
        const maskX = (w & (w - 1)) === 0 ? w - 1 : -1;
        for (let x = 0; x < w; x++) {
          const xL = maskX >= 0 ? (x - 1) & maskX : (x === 0 ? w - 1 : x - 1);
          const xR = maskX >= 0 ? (x + 1) & maskX : (x === w - 1 ? 0 : x + 1);
          const dX = 4 * (rowH[xR] - rowH[xL]) * strength;
          const nx = -dX;
          const invLen = 1 / Math.sqrt(nx * nx + 1.0);
          const idx = x << 2;
          od[idx] = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          od[idx + 1] = 128;
          od[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          od[idx + 3] = 255;
        }
        const tex = new THREE.DataTexture(od, w, 1, THREE.RGBAFormat);
        tex.colorSpace = THREE.NoColorSpace;
        tex.flipY = true;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = maxAnisotropy;
        tex.needsUpdate = true;
        return tex;
      }

      const total = w * h;
      const heights = new Float32Array(total);
      for (let i = 0; i < total; i++) heights[i] = src[i << 2] * inv255;
      const od = new Uint8Array(total * 4);
      const maskX = (w & (w - 1)) === 0 ? w - 1 : -1;
      const maskY = (h & (h - 1)) === 0 ? h - 1 : -1;

      for (let y = 0; y < h; y++) {
        const yUp = (maskY >= 0 ? (y - 1) & maskY : (y === 0 ? h - 1 : y - 1)) * w;
        const yMid = y * w;
        const yDn = (maskY >= 0 ? (y + 1) & maskY : (y === h - 1 ? 0 : y + 1)) * w;
        for (let x = 0; x < w; x++) {
          const xL = maskX >= 0 ? (x - 1) & maskX : (x === 0 ? w - 1 : x - 1);
          const xR = maskX >= 0 ? (x + 1) & maskX : (x === w - 1 ? 0 : x + 1);
          const tl = heights[yUp + xL], t = heights[yUp + x], tr = heights[yUp + xR];
          const l = heights[yMid + xL], r = heights[yMid + xR];
          const bl = heights[yDn + xL], b = heights[yDn + x], br = heights[yDn + xR];
          const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
          const nx = -dX, ny = -dY;
          const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1.0);
          const idx = (yMid + x) << 2;
          od[idx] = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          od[idx + 1] = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          od[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
          od[idx + 3] = 255;
        }
      }

      const tex = new THREE.DataTexture(od, w, h, THREE.RGBAFormat);
      tex.colorSpace = THREE.NoColorSpace;
      tex.flipY = true;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = maxAnisotropy;
      if (repeatX !== 1 || repeatY !== 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
      }
      tex.needsUpdate = true;
      return tex;
    }

    function makeBrushedMetalMaps(baseRgb = [196, 204, 214], vertical = true, size = 256) {
      const rng = createRng(410);
      const scale = size / 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const roughH = vertical ? 2 : size;
      const { c: roughC, ctx: roughCtx } = makeCanvas(size, roughH, true);

      const grad = vertical
        ? mapCtx.createLinearGradient(0, 0, size, 0)
        : mapCtx.createLinearGradient(0, 0, 0, size);
      const [r, g, b] = baseRgb;
      grad.addColorStop(0, `rgb(${r - 9}, ${g - 8}, ${b - 7})`);
      grad.addColorStop(0.28, `rgb(${r + 8}, ${g + 9}, ${b + 10})`);
      grad.addColorStop(0.55, `rgb(${r - 3}, ${g - 3}, ${b - 2})`);
      grad.addColorStop(0.82, `rgb(${r + 6}, ${g + 7}, ${b + 8})`);
      grad.addColorStop(1, `rgb(${r - 4}, ${g - 3}, ${b - 2})`);
      mapCtx.fillStyle = grad;
      mapCtx.fillRect(0, 0, size, size);

      roughCtx.fillStyle = 'rgb(64,64,64)';
      roughCtx.fillRect(0, 0, size, roughH);

      // Ultra-fine hairline stainless brushing (avoids coarse corduroy stripes on close-ups)
      const strokeCount = Math.round(950 * Math.min(2.6, scale));
      for (let i = 0; i < strokeCount; i++) {
        const pos = rng() * size;
        const delta = Math.round((rng() - 0.5) * 16);
        const alpha = 0.045 + rng() * 0.085;
        mapCtx.strokeStyle = `rgba(${r + delta}, ${g + delta}, ${b + delta}, ${alpha})`;
        mapCtx.lineWidth = (0.35 + rng() * 0.45) * Math.min(1.5, scale * 0.75 + 0.25);
        mapCtx.beginPath();
        if (vertical) {
          mapCtx.moveTo(pos, 0);
          mapCtx.lineTo(pos + (rng() - 0.5) * 0.5 * scale, size);
        } else {
          mapCtx.moveTo(0, pos);
          mapCtx.lineTo(size, pos + (rng() - 0.5) * 0.5 * scale);
        }
        mapCtx.stroke();

        const rVal = 48 + Math.round(rng() * 44);
        roughCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.22)`;
        roughCtx.lineWidth = 0.75 * Math.min(1.4, scale * 0.6 + 0.4);
        roughCtx.beginPath();
        if (vertical) {
          roughCtx.moveTo(pos, 0);
          roughCtx.lineTo(pos, roughH);
        } else {
          roughCtx.moveTo(0, pos);
          roughCtx.lineTo(size, pos);
        }
        roughCtx.stroke();
      }
      const roughTex = toTex(roughC, false);
      if (vertical) {
        roughTex.wrapS = THREE.RepeatWrapping;
        roughTex.wrapT = THREE.RepeatWrapping;
      }
      return {
        map: toTex(mapC, true),
        roughnessMap: roughTex,
        normalMap: heightCanvasToNormalTex(roughC, 0.42, 1, 1, vertical),
      };
    }

    function makeFloorTileMaps(size = 512) {
      const rng = createRng(933);
      const s = size / 512;
      const half = size / 2;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);
      const { c: roughC, ctx: roughCtx } = makeCanvas(size, size);

      mapCtx.fillStyle = '#d3cec6';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#dfdfdf';
      bumpCtx.fillRect(0, 0, size, size);
      roughCtx.fillStyle = '#484848';
      roughCtx.fillRect(0, 0, size, size);

      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const tx = col * half;
          const ty = row * half;
          const tint = Math.round((rng() - 0.5) * 8);
          const tileGrad = mapCtx.createLinearGradient(tx, ty, tx + half, ty + half);
          tileGrad.addColorStop(0, `rgb(${224 + tint}, ${220 + tint}, ${214 + tint})`);
          tileGrad.addColorStop(0.55, `rgb(${218 + tint}, ${214 + tint}, ${208 + tint})`);
          tileGrad.addColorStop(1, `rgb(${222 + tint}, ${218 + tint}, ${212 + tint})`);
          mapCtx.fillStyle = tileGrad;
          mapCtx.fillRect(tx + 3 * s, ty + 3 * s, half - 6 * s, half - 6 * s);

          // Delicate organic Calacatta marble veins across each glazed porcelain tile
          for (let v = 0; v < 4; v++) {
            const vx0 = tx + (14 + rng() * 190) * s;
            const vy0 = ty + (10 + rng() * 40) * s;
            mapCtx.strokeStyle = `rgba(176, 170, 162, ${0.12 + rng() * 0.11})`;
            mapCtx.lineWidth = (0.9 + rng() * 1.6) * s;
            mapCtx.beginPath();
            mapCtx.moveTo(vx0, vy0);
            mapCtx.bezierCurveTo(
              vx0 + (rng() - 0.4) * 70 * s,
              vy0 + 75 * s,
              vx0 + (rng() - 0.6) * 85 * s,
              vy0 + 150 * s,
              vx0 + (rng() - 0.5) * 95 * s,
              Math.min(ty + half - 8 * s, vy0 + 225 * s)
            );
            mapCtx.stroke();
          }

          // Natural subtle porcelain mineral flecks + specular micro-variation
          for (let sp = 0; sp < 360; sp++) {
            const sx = tx + 4 * s + rng() * (half - 8 * s);
            const sy = ty + 4 * s + rng() * (half - 8 * s);
            const colv = 188 + Math.round(rng() * 38);
            mapCtx.fillStyle = `rgba(${colv}, ${colv - 3}, ${colv - 7}, 0.14)`;
            mapCtx.fillRect(sx, sy, (1.4 + rng() * 2.4) * s, (1.4 + rng() * 2.4) * s);
            const rS = 54 + Math.round(rng() * 34);
            roughCtx.fillStyle = `rgba(${rS}, ${rS}, ${rS}, 0.24)`;
            roughCtx.fillRect(sx, sy, (4 + rng() * 10) * s, (2 + rng() * 7) * s);
          }
        }
      }
      // Crisp chamfered recessed grout joints
      mapCtx.strokeStyle = '#9a9388';
      mapCtx.lineWidth = 2.8 * s;
      bumpCtx.strokeStyle = '#242424';
      bumpCtx.lineWidth = 4.0 * s;
      roughCtx.strokeStyle = '#dcdcdc';
      roughCtx.lineWidth = 4.0 * s;
      for (const p of [0, half]) {
        mapCtx.beginPath();
        mapCtx.moveTo(p, 0);
        mapCtx.lineTo(p, size);
        mapCtx.moveTo(0, p);
        mapCtx.lineTo(size, p);
        mapCtx.stroke();

        bumpCtx.beginPath();
        bumpCtx.moveTo(p, 0);
        bumpCtx.lineTo(p, size);
        bumpCtx.moveTo(0, p);
        bumpCtx.lineTo(size, p);
        bumpCtx.stroke();

        roughCtx.beginPath();
        roughCtx.moveTo(p, 0);
        roughCtx.lineTo(p, size);
        roughCtx.moveTo(0, p);
        roughCtx.lineTo(size, p);
        roughCtx.stroke();
      }

      return {
        map: toTex(mapC, true, 13, 7),
        normalMap: heightCanvasToNormalTex(bumpC, 1.85, 13, 7),
        roughnessMap: toTex(roughC, false, 13, 7),
      };
    }

    function makeEvaporatorCoilMaps(w = 256, h = 128) {
      const s = w / 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(w, h);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(w, 2, true);

      mapCtx.fillStyle = '#1f2f42';
      mapCtx.fillRect(0, 0, w, h);
      bumpCtx.fillStyle = '#141414';
      bumpCtx.fillRect(0, 0, w, 2);

      // Dense hydrophilic blue-silver aluminum cooling micro-fins with subtle vertical metallic sheen
      const step = Math.max(1.5, 2 * s);
      const finW = Math.max(0.9, 1.15 * s);
      for (let x = 0.5 * s; x < w; x += step) {
        const shade = 164 + Math.round(Math.sin(x * 0.6 / s) * 24 + Math.cos(x * 0.17 / s) * 10);
        const gFin = mapCtx.createLinearGradient(0, 0, 0, h);
        gFin.addColorStop(0, `rgb(${shade - 20}, ${shade - 2}, ${shade + 16})`);
        gFin.addColorStop(0.28, `rgb(${shade + 14}, ${shade + 28}, ${shade + 42})`);
        gFin.addColorStop(0.65, `rgb(${shade - 6}, ${shade + 10}, ${shade + 26})`);
        gFin.addColorStop(1, `rgb(${shade - 26}, ${shade - 10}, ${shade + 8})`);
        mapCtx.fillStyle = gFin;
        mapCtx.fillRect(x, 0, finW, h);
        bumpCtx.fillStyle = '#f2f2f2';
        bumpCtx.fillRect(x, 0, finW, 2);
      }
      // Subtle recessed horizontal refrigerant tube shadow/highlight ridges
      for (let row = 0; row < 6; row++) {
        const y = (13 + row * 20) * s;
        const g = mapCtx.createLinearGradient(0, y - 3.5 * s, 0, y + 3.5 * s);
        g.addColorStop(0, 'rgba(15, 23, 42, 0.48)');
        g.addColorStop(0.45, 'rgba(226, 238, 250, 0.34)');
        g.addColorStop(1, 'rgba(15, 23, 42, 0.52)');
        mapCtx.fillStyle = g;
        mapCtx.fillRect(0, y - 3.5 * s, w, 7 * s);
      }
      return {
        map: toTex(mapC, true),
        normalMap: heightCanvasToNormalTex(bumpC, 2.1, 1, 1, true),
      };
    }

    function makeAcPcbTexture(w = 256, h = 384) {
      const s = w / 256;
      const { c, ctx } = makeCanvas(w, h);
      ctx.save();
      ctx.scale(s, s);
      // Deep satin emerald inverter PCB solder mask
      const bg = ctx.createLinearGradient(0, 0, 256, 384);
      bg.addColorStop(0, '#0c5236');
      bg.addColorStop(0.5, '#0f6241');
      bg.addColorStop(1, '#0a472e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 384);

      // The board face spans x = 0.60..0.92 and y = 0.18..-0.12 in the chassis.
      // Leave the footprints of the raised components and both probe pads clear.
      ctx.strokeStyle = '#248660';
      ctx.lineWidth = 1.6;
      for (let i = 16; i < 240; i += 10) {
        const turn = 133 + (i % 7) * 5;
        ctx.beginPath();
        ctx.moveTo(i, 18);
        ctx.lineTo(i, turn);
        ctx.lineTo(i + 12, turn + 18);
        ctx.lineTo(i + 12, 353);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
      ctx.strokeRect(8, 10, 240, 364);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13px monospace';
      ctx.fillText('INV-MAIN', 18, 29);
      ctx.fillText('IC1', 118, 250);
      ctx.fillText('RY1', 219, 195);
      for (const x of [64, 120, 184]) {
        ctx.beginPath();
        ctx.ellipse(x, 113, 17, 27, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Wire harness sockets along the top edge, to the right of the status LED.
      ['#e2e8f0', '#3b82f6', '#f8fafc'].forEach((color, i) => {
        const x = 116 + i * 40;
        ctx.fillStyle = '#162738';
        ctx.fillRect(x, 25, 33, 40);
        ctx.fillStyle = color;
        ctx.fillRect(x + 2, 27, 29, 36);
        ctx.fillStyle = '#64748b';
        for (let p = 0; p < 3; p++) ctx.fillRect(x + 6 + 8 * p, 36, 5, 16);
      });

      // MCU between the heat sink and relay.
      ctx.fillStyle = '#cbd5e1';
      for (let p = 0; p < 6; p++) {
        ctx.fillRect(108 + p * 8, 157, 4, 75);
        ctx.fillRect(99, 169 + p * 10, 62, 5);
      }
      ctx.fillStyle = '#151b23';
      ctx.fillRect(104, 162, 52, 65);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(110, 170, 5, 7);
      ctx.fillText('MCU', 118, 201);

      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          const x = 28 + col * 17;
          const y = 278 + row * 17;
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(x, y, 13, 9);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(x + 3, y, 7, 9);
        }
      }
      // Rings correspond to the 3D test contacts at x = 0.75 and 0.895.
      for (const x of [120, 236]) {
        ctx.beginPath();
        ctx.ellipse(x, 288, 10, 16, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // The terminal block has a dedicated strip below the transformer.
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(20, 328, 216, 37);
      ctx.textAlign = 'center';
      ctx.font = '800 14px sans-serif';
      ['L', 'N', 'S', '1', '2', 'G'].forEach((label, i) => {
        const x = 38 + i * 36;
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText(label, x, 323);
        ctx.fillStyle = '#94a3b8';
        if (i) ctx.fillRect(x - 19, 328, 2, 37);
        ctx.fillStyle = '#c58f2b';
        ctx.beginPath();
        ctx.ellipse(x, 346, 9, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c3c09';
        ctx.fillRect(x - 6, 345, 12, 3);
        ctx.fillRect(x - 1, 337, 2, 18);
      });
      ctx.restore();
      return toTex(c, true);
    }

    function makeHoneycombDrumMaps(size = 256) {
      const s = size / 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);

      const bgGrad = mapCtx.createLinearGradient(0, 0, size, size);
      bgGrad.addColorStop(0, '#b5c1ce');
      bgGrad.addColorStop(0.5, '#9eaab8');
      bgGrad.addColorStop(1, '#b8c3d0');
      mapCtx.fillStyle = bgGrad;
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#b4b4b4';
      bumpCtx.fillRect(0, 0, size, size);

      const stepX = 16 * s;
      const stepY = 14 * s;
      for (let row = 0; row < 20; row++) {
        for (let col = 0; col < 18; col++) {
          const cx = col * stepX + (row % 2) * (stepX * 0.5);
          const cy = row * stepY;
          const rg = mapCtx.createRadialGradient(cx - 1.1 * s, cy - 1.1 * s, 0.4 * s, cx, cy, 5.9 * s);
          rg.addColorStop(0, '#eef4fa');
          rg.addColorStop(0.55, '#b6c3d1');
          rg.addColorStop(0.84, '#6d7b8c');
          rg.addColorStop(1, '#4b5766');
          mapCtx.fillStyle = rg;
          mapCtx.beginPath();
          mapCtx.arc(cx, cy, 5.8 * s, 0, Math.PI * 2);
          mapCtx.fill();

          // Dark recessed drainage perforation in center of each embossed honeycomb dimple
          mapCtx.fillStyle = '#18212d';
          mapCtx.beginPath();
          mapCtx.arc(cx, cy, 1.2 * s, 0, Math.PI * 2);
          mapCtx.fill();

          const bg = bumpCtx.createRadialGradient(cx, cy, 0.5 * s, cx, cy, 5.6 * s);
          bg.addColorStop(0, '#1c1c1c');
          bg.addColorStop(0.32, '#f0f0f0');
          bg.addColorStop(0.75, '#cccccc');
          bg.addColorStop(1, '#707070');
          bumpCtx.fillStyle = bg;
          bumpCtx.beginPath();
          bumpCtx.arc(cx, cy, 5.6 * s, 0, Math.PI * 2);
          bumpCtx.fill();
        }
      }
      return {
        map: toTex(mapC, true, 3, 1.5),
        normalMap: heightCanvasToNormalTex(bumpC, 2.3, 3, 1.5),
      };
    }

    function makeWasherDisplayTexture() {
      const { c, ctx } = makeCanvas(512, 128);
      // Deep glossy smoked-glass OLED panel
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#0d1522');
      g.addColorStop(1, '#060a12');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 128);
      // Subtle top glass specular reflection strip
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, 0, 512, 34);

      ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#e8f6ff';
      ctx.font = '800 54px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('0:42', 26, 52);
      ctx.shadowBlur = 0;

      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 21px "Be Vietnam Pro", sans-serif';
      ctx.fillText('1200 RPM • 40°C • AI DD', 26, 102);

      // Realistic backlit cycle pills & status LEDs
      const badges = ['WASH', 'RINSE', 'SPIN'];
      badges.forEach((b, i) => {
        ctx.fillStyle = i === 0 ? '#38bdf8' : '#1e293b';
        ctx.fillRect(276 + i * 74, 30, 64, 24);
        ctx.fillStyle = i === 0 ? '#031326' : '#94a3b8';
        ctx.font = '800 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b, 308 + i * 74, 43);
      });
      ctx.fillStyle = '#34d399';
      ctx.shadowColor = 'rgba(52, 211, 153, 0.75)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(474, 98, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      return toTex(c, true);
    }

    function makeAcScreenTexture() {
      const { c, ctx } = makeCanvas(256, 96);
      const g = ctx.createLinearGradient(0, 0, 0, 96);
      g.addColorStop(0, '#0d1520');
      g.addColorStop(1, '#060a10');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, 252, 92);
      ctx.shadowColor = 'rgba(125, 211, 252, 0.65)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#f0f9ff';
      ctx.font = '800 50px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('24°C', 106, 50);
      ctx.shadowColor = 'rgba(34, 197, 94, 0.85)';
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(216, 48, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      return toTex(c, true);
    }

    function makeFridgeScreenTexture() {
      const { c, ctx } = makeCanvas(256, 128);
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#131c2b');
      g.addColorStop(1, '#090e17');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, 0, 256, 36);
      ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 38px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('4°C  |  -18°C', 128, 46);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 18px "Be Vietnam Pro", sans-serif';
      ctx.fillText('INVERTER COOL • ECO', 128, 96);
      return toTex(c, true);
    }

    function makeCondenserBadgeTexture() {
      const { c, ctx } = makeCanvas(256, 96);
      const g = ctx.createLinearGradient(0, 0, 256, 96);
      g.addColorStop(0, '#0f2854');
      g.addColorStop(1, '#1e3a6d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 88);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('INVERTER', 128, 44);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '700 18px "Be Vietnam Pro", sans-serif';
      ctx.fillText('R32 • ECO SILENT', 128, 74);
      return toTex(c, true);
    }

    function makeClampDisplayTexture(line1, line2) {
      const { c, ctx } = makeCanvas(192, 128);
      ctx.fillStyle = '#071b2e';
      ctx.fillRect(0, 0, 192, 128);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 184, 120);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 44px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(line1, 96, 68);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 18px sans-serif';
      ctx.fillText(line2, 96, 106);
      return toTex(c, true);
    }

    function makeTarpPleatMaps(size = 256) {
      const rng = createRng(520);
      const s = size / 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, 2, true);

      mapCtx.fillStyle = '#144982';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#808080';
      bumpCtx.fillRect(0, 0, size, 2);

      for (let x = 0; x < size; x++) {
        const sx = (x / s) * 2;
        const fold = Math.sin(sx * 0.095) * 0.52 + Math.sin(sx * 0.038 + 1.1) * 0.48;
        const l = Math.round(fold * 22);
        mapCtx.fillStyle = `rgb(${20 + l}, ${73 + l}, ${130 + l})`;
        mapCtx.fillRect(x, 0, 1, size);
        const bv = Math.round(128 + fold * 68);
        bumpCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bumpCtx.fillRect(x, 0, 1, 2);
      }
      // Reinforced upper collar seam & realistic wet glistening water beads
      mapCtx.fillStyle = '#0d345e';
      mapCtx.fillRect(0, 0, size, 10 * s);
      mapCtx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
      mapCtx.setLineDash([4 * s, 3 * s]);
      mapCtx.lineWidth = Math.max(1, s);
      mapCtx.beginPath();
      mapCtx.moveTo(0, 7 * s);
      mapCtx.lineTo(size, 7 * s);
      mapCtx.stroke();
      mapCtx.setLineDash([]);
      const drops = Math.round(140 * s);
      for (let i = 0; i < drops; i++) {
        const dx = rng() * size;
        const dy = rng() * size;
        const dr = (0.8 + rng() * 2.1) * s;
        mapCtx.fillStyle = 'rgba(224, 246, 255, 0.16)';
        mapCtx.beginPath();
        mapCtx.arc(dx, dy, dr, 0, Math.PI * 2);
        mapCtx.fill();
      }
      return {
        map: toTex(mapC, true),
        normalMap: heightCanvasToNormalTex(bumpC, 1.9, 1, 1, true),
      };
    }

    function makeManifoldDialTexture(label, accentHex, needleRad, size = 512) {
      const s = size / 512;
      const { c, ctx } = makeCanvas(size, size);
      ctx.save();
      ctx.scale(s, s);
      const cx = 256;
      const cy = 256;

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy, 250, 0, Math.PI * 2);
      ctx.fill();

      // Colored pressure scale arcs + inner R32 refrigerant temperature ring
      ctx.lineWidth = 22;
      ctx.strokeStyle = accentHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 198, Math.PI * 0.78, Math.PI * 1.95);
      ctx.stroke();

      ctx.lineWidth = 8;
      ctx.strokeStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(cx, cy, 140, Math.PI * 0.82, Math.PI * 2.05);
      ctx.stroke();

      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 174, Math.PI * 1.72, Math.PI * 2.2);
      ctx.stroke();

      // Fine tick marks & PSI graduation numbers around dial
      for (let i = 0; i <= 40; i++) {
        const a = Math.PI * 0.78 + (i / 40) * Math.PI * 1.44;
        const rIn = i % 5 === 0 ? 154 : 168;
        const rOut = 186;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = i % 5 === 0 ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.stroke();
      }

      ctx.fillStyle = '#0f172a';
      ctx.font = '800 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, 192);
      ctx.fillStyle = '#0284c7';
      ctx.font = '800 22px sans-serif';
      ctx.fillText('R32 / R410A', cx, 318);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 24px sans-serif';
      ctx.fillText('PSI / BAR', cx, 356);

      // Optional static needle (omitted when driven by live 3D manifold gauge needles)
      if (needleRad !== null && needleRad !== undefined) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(needleRad);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.moveTo(-10, 32);
        ctx.lineTo(0, -162);
        ctx.lineTo(10, 32);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return toTex(c, true);
    }

    function makeR32LabelTexture() {
      const { c, ctx } = makeCanvas(512, 256);
      ctx.fillStyle = '#0084FF';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(36, 36, 440, 184);
      ctx.fillStyle = '#16357A';
      ctx.fillRect(36, 36, 440, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MINH NHẬT • CẦN THƠ', 256, 66);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 72px sans-serif';
      ctx.fillText('R32', 256, 148);
      ctx.fillStyle = '#334155';
      ctx.font = '700 20px sans-serif';
      ctx.fillText('DUNG MÔI LẠNH INVERTER', 256, 196);
      return toTex(c, true);
    }

    function makeContactShadowTexture(roundness = 0.35) {
      const { c, ctx } = makeCanvas(256, 256, true);
      const id = ctx.createImageData(256, 256);
      const px = id.data;
      for (let y = 0; y < 256; y++) {
        const ny = (y / 255) * 2 - 1;
        for (let x = 0; x < 256; x++) {
          const nx = (x / 255) * 2 - 1;
          let d;
          if (roundness > 0.45) {
            d = Math.hypot(nx, ny);
          } else {
            // Smooth rounded-rectangle signed distance field (eliminates hard rectangular quad border!)
            const qx = Math.max(0, Math.abs(nx) - 0.56);
            const qy = Math.max(0, Math.abs(ny) - 0.56);
            d = Math.hypot(qx, qy) / 0.44;
          }
          const t = Math.max(0, Math.min(1, 1 - d));
          const core = Math.pow(t, 1.85);
          const halo = t * t * (3 - 2 * t);
          const alpha = Math.round((core * 0.68 + halo * 0.32) * 210);
          const idx = (y * 256 + x) * 4;
          px[idx] = 15;
          px[idx + 1] = 23;
          px[idx + 2] = 42;
          px[idx + 3] = alpha;
        }
      }
      ctx.putImageData(id, 0, 0);
      return toTex(c, true);
    }

    function makeBalconyBackdropTexture() {
      const { c, ctx } = makeCanvas(512, 512);
      // Sunlit tropical Cần Thơ daytime sky gradient with warm horizon bounce & soft foliage silhouette
      const sky = ctx.createLinearGradient(0, 0, 0, 512);
      sky.addColorStop(0, '#a8d5f7');
      sky.addColorStop(0.46, '#d4ecfc');
      sky.addColorStop(0.76, '#eef7fd');
      sky.addColorStop(0.88, '#e3ebe8');
      sky.addColorStop(1, '#cbd8d2');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 512, 512);

      // Warm upper-right sun bloom matching keySun direction
      const sun = ctx.createRadialGradient(410, 88, 12, 410, 88, 250);
      sun.addColorStop(0, 'rgba(255, 251, 238, 0.92)');
      sun.addColorStop(0.4, 'rgba(255, 248, 232, 0.38)');
      sun.addColorStop(1, 'rgba(255, 248, 232, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, 512, 512);

      // Soft out-of-focus distant clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.44)';
      for (const [cx, cy, rx, ry] of [[128, 134, 88, 24], [296, 168, 108, 22], [198, 118, 64, 18]]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft distant architectural skyline & lush tree canopy hints along lower balcony horizon
      ctx.fillStyle = 'rgba(186, 204, 216, 0.52)';
      ctx.fillRect(36, 366, 68, 86);
      ctx.fillRect(118, 384, 84, 68);
      ctx.fillRect(326, 358, 76, 94);
      ctx.fillRect(412, 378, 66, 74);

      const canopy = ctx.createLinearGradient(0, 390, 0, 512);
      canopy.addColorStop(0, 'rgba(128, 168, 142, 0.48)');
      canopy.addColorStop(1, 'rgba(98, 138, 114, 0.62)');
      ctx.fillStyle = canopy;
      for (const [tx, ty, tr] of [[60, 445, 58], [135, 438, 66], [220, 448, 56], [300, 442, 64], [392, 436, 68], [468, 446, 54]]) {
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();
      }
      return toTex(c, true);
    }

    function makeWasherPcbTexture(size = 256) {
      const s = size / 256;
      const { c, ctx } = makeCanvas(size, size);
      ctx.save();
      ctx.scale(s, s);
      const bg = ctx.createLinearGradient(0, 0, 256, 256);
      bg.addColorStop(0, '#0b5134');
      bg.addColorStop(1, '#083f28');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#34b378';
      ctx.lineWidth = 1.8;
      for (let i = 18; i < 238; i += 14) {
        ctx.beginPath();
        ctx.moveTo(16, i);
        ctx.lineTo(124, i);
        ctx.lineTo(144, i + 10);
        ctx.lineTo(240, i + 10);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(241,245,249,0.72)';
      ctx.strokeRect(10, 10, 236, 236);
      // Direct-Drive IPM module + MCU silkscreen
      ctx.fillStyle = '#151c24';
      ctx.fillRect(34, 38, 76, 62);
      ctx.strokeStyle = '#64748b';
      ctx.strokeRect(38, 42, 68, 54);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 11px monospace';
      ctx.fillText('DD-IPM 10KG', 42, 72);
      // White/blue harness header blocks
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(148, 28, 74, 32);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(148, 72, 74, 36);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(36, 134, 62, 48);
      // SMD bank
      for (let r = 0; r < 4; r++) {
        for (let col = 0; col < 5; col++) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(122 + col * 22, 136 + r * 18, 14, 8);
        }
      }
      ctx.restore();
      return toTex(c, true);
    }

    function drawMnMark(ctx, x, y, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      const g = ctx.createLinearGradient(0, 54, 82, 0);
      g.addColorStop(0, '#0874df');
      g.addColorStop(0.55, '#26bfff');
      g.addColorStop(1, '#a0f0ff');
      ctx.fillStyle = g;
      // Left leg of M
      ctx.beginPath();
      ctx.moveTo(1, 48);
      ctx.lineTo(25, 8);
      ctx.quadraticCurveTo(29, 1, 34, 8);
      ctx.lineTo(45, 26);
      ctx.lineTo(38, 38);
      ctx.lineTo(29, 23);
      ctx.lineTo(14, 48);
      ctx.closePath();
      ctx.fill();
      // Interlaced N arc
      ctx.beginPath();
      ctx.moveTo(30, 48);
      ctx.lineTo(47, 19);
      ctx.lineTo(65, 48);
      ctx.lineTo(80, 48);
      ctx.lineTo(80, 6);
      ctx.lineTo(69, 6);
      ctx.lineTo(69, 32);
      ctx.lineTo(53, 7);
      ctx.quadraticCurveTo(48, 0, 43, 8);
      ctx.lineTo(22, 43);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function makeUniformShirtAtlas(size = 1024) {
      const rng = createRng(407);
      const s = size / 1024;
      const { c, ctx } = makeCanvas(size, size);
      ctx.save();
      ctx.scale(s, s);
      // Deep Midnight Navy Cotton-Poly Work Shirt (#0d2550) matching real technician uniforms
      ctx.fillStyle = '#0d2550';
      ctx.fillRect(0, 0, 1024, 1024);

      // Authentic diagonal twill weave & fine cotton-poly micro-texture across UV atlas
      const { c: weaveC, ctx: weaveCtx } = makeCanvas(64, 64);
      weaveCtx.strokeStyle = 'rgba(255,255,255,0.022)';
      weaveCtx.lineWidth = 1;
      for (let i = -64; i < 128; i += 4) {
        weaveCtx.beginPath();
        weaveCtx.moveTo(i, 0);
        weaveCtx.lineTo(i + 64, 64);
        weaveCtx.stroke();
      }
      for (let y = 0; y < 64; y += 3) {
        weaveCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.015)' : 'rgba(2,8,24,0.05)';
        weaveCtx.fillRect(0, y, 64, 1);
      }
      for (let i = 0; i < 180; i++) {
        weaveCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(2,8,24,0.05)';
        weaveCtx.fillRect(rng() * 64, rng() * 64, 2, 2);
      }
      const weavePattern = ctx.createPattern(weaveC, 'repeat');
      if (weavePattern) {
        ctx.fillStyle = weavePattern;
        ctx.fillRect(0, 0, 1024, 1024);
      }

      // Subtle vertical side-seam & shoulder yoke shading (u=0..0.5 front, u=0.5..1.0 back)
      for (const sx of [0, 512, 1020]) {
        const g = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0);
        g.addColorStop(0, 'rgba(3,10,24,0)');
        g.addColorStop(0.5, 'rgba(3,10,24,0.36)');
        g.addColorStop(1, 'rgba(3,10,24,0)');
        ctx.fillStyle = g;
        ctx.fillRect(sx - 20, 0, 40, 1024);
      }

      // Upper Back Shoulder Yoke Horizontal Double-Stitching Seam + Hi-Vis Silver-Cyan Reflective Safety Piping (v ~ 0.80 -> y ~ 203)
      ctx.fillStyle = 'rgba(2,10,26,0.28)';
      ctx.fillRect(512, 196, 512, 18);
      const hiVisBack = ctx.createLinearGradient(512, 198, 512, 210);
      hiVisBack.addColorStop(0, '#94a3b8');
      hiVisBack.addColorStop(0.45, '#f1f5f9');
      hiVisBack.addColorStop(0.65, '#7dd3fc');
      hiVisBack.addColorStop(1, '#64748b');
      ctx.fillStyle = hiVisBack;
      ctx.fillRect(512, 200, 512, 9);
      // Matching front chest yoke thin reflective safety trim (y ~ 236)
      ctx.fillStyle = hiVisBack;
      ctx.fillRect(36, 234, 192, 6);
      ctx.fillRect(284, 234, 192, 6);
      ctx.strokeStyle = 'rgba(186,230,253,0.42)';
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(512, 196);
      ctx.lineTo(1024, 196);
      ctx.moveTo(512, 214);
      ctx.lineTo(1024, 214);
      ctx.stroke();
      ctx.setLineDash([]);

      // Front Center Button Placket (u = 0.25 -> canvas x = 256)
      ctx.fillStyle = '#0a1d3f';
      ctx.fillRect(236, 0, 40, 1024);
      ctx.fillStyle = 'rgba(2,8,22,0.38)';
      ctx.fillRect(234, 0, 4, 1024);
      ctx.fillRect(274, 0, 4, 1024);
      ctx.strokeStyle = 'rgba(148,163,184,0.30)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(240, 0, 32, 1024);
      ctx.setLineDash([]);

      // Realistic 4-hole Matte Charcoal-Navy Work Buttons with stitched thread cross
      for (let by = 166; by <= 915; by += 148) {
        ctx.fillStyle = 'rgba(2,8,22,0.48)';
        ctx.beginPath();
        ctx.arc(256, by + 3, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b263b';
        ctx.beginPath();
        ctx.arc(256, by, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226,232,240,0.26)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(148,163,184,0.38)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(253, by - 3);
        ctx.lineTo(259, by + 3);
        ctx.moveTo(259, by - 3);
        ctx.lineTo(253, by + 3);
        ctx.stroke();
      }

      // Chest Pocket Under-Shade & Stitching Guides (paired with 3D physical pocket flaps!)
      for (const px of [106, 308]) {
        ctx.fillStyle = 'rgba(3,10,24,0.28)';
        ctx.fillRect(px - 4, 402, 108, 122);
        ctx.fillStyle = '#112c5c';
        ctx.fillRect(px, 398, 100, 116);
        ctx.strokeStyle = 'rgba(148,163,184,0.34)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 2, 400, 96, 112);
      }

      // LEFT CHEST EMBLEM (u ~ 0.35 -> canvas x = 358, just above Left Chest Pocket y=398!)
      drawMnMark(ctx, 326, 260, 0.78);
      ctx.shadowColor = 'rgba(2, 8, 22, 0.55)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '700 16px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ĐIỆN LẠNH', 358, 318);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px "Be Vietnam Pro", sans-serif';
      ctx.fillText('MINH NHẬT', 358, 340);

      // ENLARGED UPPER-BACK EMBLEM (u = 0.75 -> canvas x = 768, crisp below yoke line!)
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      drawMnMark(ctx, 686, 240, 2.0);
      ctx.shadowColor = 'rgba(2, 8, 22, 0.55)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 34px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ĐIỆN LẠNH', 768, 388);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 42px "Be Vietnam Pro", sans-serif';
      ctx.fillText('MINH NHẬT', 768, 440);
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Lower shirt hem double topstitching line
      ctx.strokeStyle = 'rgba(148,163,184,0.26)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 992);
      ctx.lineTo(1024, 992);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      return toTex(c, true);
    }

    function makeClothNormalMap(size = 256) {
      const rng = createRng(912);
      const s = size / 256;
      const { c, ctx } = makeCanvas(size, size, true);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = Math.max(1, s * 0.85);
      const step = Math.max(2, Math.round(2 * s));
      for (let i = -size; i < size * 2; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + size, size);
        ctx.stroke();
      }
      // Subtle organic cloth drape compression folds near chest/waist/armholes
      for (let i = 0; i < 24; i++) {
        const cy = (90 + rng() * 140) * s;
        const cx = rng() * size;
        const rx = (22 + rng() * 45) * s;
        const g = ctx.createRadialGradient(cx, cy, 1 * s, cx, cy, rx);
        g.addColorStop(0, rng() > 0.5 ? 'rgba(242,242,242,0.26)' : 'rgba(20,20,20,0.26)');
        g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1.8, 0.28);
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return heightCanvasToNormalTex(c, 1.35, 1, 1);
    }

    // Lightweight tiled skin micro-pore normal map (<1ms CPU) so face & bare arms avoid flat plastic look
    function makeSkinMicroNormalMap() {
      const rng = createRng(607);
      const size = 128;
      const { c, ctx } = makeCanvas(size, size, true);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 900; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 0.6 + rng() * 1.4;
        const v = rng() > 0.48 ? 148 : 108;
        ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
        ctx.fillRect(x, y, r, r);
      }
      return heightCanvasToNormalTex(c, 0.65, 5, 5);
    }

    function makeCapBadgeTexture(size = 512) {
      const s = size / 512;
      const { c, ctx } = makeCanvas(size, size);
      ctx.save();
      ctx.scale(s, s);
      drawMnMark(ctx, 184, 186, 1.75);
      ctx.shadowColor = 'rgba(2, 8, 22, 0.55)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MINH NHẬT', 256, 326);
      ctx.restore();
      return toTex(c, true);
    }

    // ================= THREE.JS RENDERER & ARCHITECTURAL LIGHTING =================
    const wrap = getElement('hero-canvas-wrap');

    const params = new URLSearchParams(location.search);
    const frozenTimeParam = params.get('t');
    const initModeParam = params.get('mode');
    const initFocusParam = params.get('focus');


    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: frozenTimeParam !== null,
        powerPreference: 'high-performance',
      });
    } catch {
      throw new Error('WebGL not supported');
    }

    // Avoid synchronous gl.getShaderInfoLog/getProgramInfoLog GPU stalls during production first-frame compile.
    if (process.env.NODE_ENV === 'production') {
      renderer.debug.checkShaderErrors = false;
    }
    maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);

    // The small phone canvas can usually render at native density from frame one.
    // Bound the total pixels on larger screens, especially after rotation.
    const mobilePixelBudget = 1_500_000;
    const renderSize = new THREE.Vector2();
    let desktopDprLimit = 1.5;
    let targetDpr = 0;
    let minDpr = 1;
    function resizeRenderer(width, height) {
      const desktop = window.innerWidth >= 1024;
      const limit = desktop ? desktopDprLimit : Math.min(4, Math.sqrt(mobilePixelBudget / (width * height)));
      const nextDpr = Math.min(window.devicePixelRatio || 1, limit);
      minDpr = Math.min(nextDpr, desktop ? 1 : window.innerWidth <= 680 ? 2 : 1.5);

      // Dock and label observers also fire here. Leave the buffer and adaptive
      // quality alone when the actual canvas size and screen density are unchanged.
      renderer.getSize(renderSize);
      if (renderSize.x === width && renderSize.y === height && targetDpr === nextDpr) return;
      targetDpr = nextDpr;
      renderer.setDrawingBufferSize(width, height, targetDpr);
    }
    resizeRenderer(Math.max(1, wrap.clientWidth), Math.max(1, wrap.clientHeight));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.01;
    renderer.shadowMap.enabled = shadowsEnabled;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute(
      'aria-label',
      'Không gian 3D chân thực dịch vụ sửa chữa, lắp đặt, vệ sinh máy lạnh, máy giặt và tủ lạnh tại Điện Lạnh Minh Nhật'
    );
    wrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    pmremGenerator = new THREE.PMREMGenerator(renderer);

    // High-contrast Commercial Studio Softbox HDRI with vertical gradient dome & negative-fill contrast
    // so Brushed Inox (Fridge), Enamel (AC/Washer), Chrome, Curved Glass & Technician Eyes read with real photographic depth.
    function buildStudioEnvironment() {
      const envScene = new THREE.Scene();
      const tmpGeos = [];
      const tmpMats = [];
      const addLightCard = (w, h, pos, rot, r, g, b) => {
        const geo = new THREE.PlaneGeometry(w, h);
        const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
        mat.color.setRGB(r, g, b);
        const m = new THREE.Mesh(geo, mat);
        m.position.set(pos[0], pos[1], pos[2]);
        m.rotation.set(rot[0], rot[1], rot[2]);
        envScene.add(m);
        tmpGeos.push(geo);
        tmpMats.push(mat);
      };
      // Vertex-colored architectural studio dome: crisp ceiling -> slate horizon band (for metallic contrast) -> warm floor bounce
      const domeGeo = new THREE.SphereGeometry(16, 28, 18);
      const posAttr = domeGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const ny = posAttr.getY(i) / 16; // -1..+1
        let r, g, b;
        if (ny > 0.25) {
          const t = (ny - 0.25) / 0.75;
          r = THREE.MathUtils.lerp(0.36, 0.82, t);
          g = THREE.MathUtils.lerp(0.42, 0.88, t);
          b = THREE.MathUtils.lerp(0.50, 0.95, t);
        } else if (ny > -0.18) {
          const t = (ny + 0.18) / 0.43;
          const midDip = Math.sin(t * Math.PI);
          r = THREE.MathUtils.lerp(0.44, 0.36, t) - midDip * 0.16;
          g = THREE.MathUtils.lerp(0.42, 0.42, t) - midDip * 0.16;
          b = THREE.MathUtils.lerp(0.40, 0.50, t) - midDip * 0.16;
        } else {
          const t = Math.min(1, (-ny - 0.18) / 0.82);
          r = THREE.MathUtils.lerp(0.44, 0.62, t);
          g = THREE.MathUtils.lerp(0.42, 0.59, t);
          b = THREE.MathUtils.lerp(0.40, 0.55, t);
        }
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = b;
      }
      domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const domeMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true });
      envScene.add(new THREE.Mesh(domeGeo, domeMat));
      tmpGeos.push(domeGeo);
      tmpMats.push(domeMat);

      // Overhead Studio Softboxes + Vertical Appliance Highlight Strips + Balcony Sky Portal + Negative-Fill Contrast Flags
      addLightCard(10.5, 4.8, [1.5, 9.2, 2.6], [Math.PI / 2, 0, 0], 3.8, 3.75, 3.65);
      addLightCard(6.5, 3.4, [-4.5, 7.2, 4.6], [Math.PI * 0.38, 0.25, 0], 3.2, 3.6, 4.1);
      addLightCard(4.6, 6.2, [-9.0, 3.0, -1.2], [0, Math.PI / 2, 0], 2.7, 3.3, 4.0);
      // Tall front-right studio strip light angled cleanly across Brushed Inox Fridge & AC Enamel
      addLightCard(2.6, 7.8, [6.6, 3.4, 6.4], [0, -Math.PI * 0.72, 0], 3.9, 3.95, 4.05);
      // Secondary crisp front-left reflection strip for Washer curved porthole glass & Chrome Dial
      addLightCard(2.2, 6.5, [-5.6, 3.8, 6.8], [0, Math.PI * 0.76, 0], 3.4, 3.7, 4.1);
      // Subtle dark negative-fill cards creating crisp dark-to-bright metallic rolloff on Stainless Steel & Chrome
      addLightCard(3.8, 7.2, [8.8, 2.2, -0.4], [0, -Math.PI * 0.48, 0], 0.06, 0.08, 0.11);
      addLightCard(4.5, 4.8, [-1.4, 1.8, 9.2], [0, Math.PI, 0], 0.10, 0.12, 0.16);
      addLightCard(14, 14, [0, -5, 0], [-Math.PI / 2, 0, 0], 0.62, 0.59, 0.55);

      const rt = pmremGenerator.fromScene(envScene, 0.025);
      tmpGeos.forEach((g) => g.dispose());
      tmpMats.forEach((m) => m.dispose());
      return rt;
    }

    roomEnv = buildStudioEnvironment();
    pmremGenerator.dispose();
    pmremGenerator = null;
    scene.environment = roomEnv.texture;
    scene.environmentIntensity = 0.82;

    // 34mm natural architectural lens prevents boxy CGI distortion
    const camera = new THREE.PerspectiveCamera(34, wrap.clientWidth / Math.max(1, wrap.clientHeight), 0.1, 80);

    // Calibrated architectural daylight + studio key/fill/rim sculpting for appliances & technicians
    const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0xa89b8c, 0.42);
    scene.add(hemiLight);

    keySun = new THREE.DirectionalLight(0xfff7ec, 1.48);
    keySun.position.set(3.8, 9.2, 7.2);
    keySun.castShadow = shadowsEnabled;
    keySun.shadow.mapSize.set(1536, 1536);
    keySun.shadow.camera.near = 2.0;
    keySun.shadow.camera.far = 22;
    keySun.shadow.camera.left = -4.8;
    keySun.shadow.camera.right = 5.0;
    keySun.shadow.camera.top = 4.6;
    keySun.shadow.camera.bottom = -3.8;
    keySun.shadow.bias = -0.00028;
    keySun.shadow.normalBias = 0.018;
    keySun.shadow.radius = 3.2;
    scene.add(keySun);

    const skyFill = new THREE.DirectionalLight(0xd9edff, 0.44);
    skyFill.position.set(-5.8, 5.2, 4.2);
    scene.add(skyFill);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.56);
    rimLight.position.set(-3.2, 4.8, -5.8);
    scene.add(rimLight);

    // ================= REALISTIC PBR MATERIALS =================
    const stainlessMaps = makeBrushedMetalMaps([202, 210, 220], true, 256);
    const drumMaps = makeHoneycombDrumMaps(256);
    const floorMaps = makeFloorTileMaps(512);
    const coilMaps = makeEvaporatorCoilMaps(256, 128);
    const tarpMaps = makeTarpPleatMaps(256);
    // Always create lightweight analytical Contact AO textures (0 ms GPU shadow-pass cost, grounds every object on Frame 1!)
    const contactSquareTex = makeContactShadowTexture(0.2);
    const contactRoundTex = makeContactShadowTexture(0.8);

    const matWhiteEnamel = new THREE.MeshPhysicalMaterial({
      color: 0xf5f7fa,
      roughness: 0.17,
      metalness: 0.04,
      clearcoat: 0.72,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.18,
    });
    const matOutdoorCoat = new THREE.MeshPhysicalMaterial({
      color: 0xedf1f6,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.22,
      clearcoatRoughness: 0.30,
      envMapIntensity: 1.05,
    });
    const matBrushedSteel = new THREE.MeshPhysicalMaterial({
      map: stainlessMaps.map,
      roughnessMap: stainlessMaps.roughnessMap,
      normalMap: stainlessMaps.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.24,
      metalness: 0.90,
      clearcoat: 0.24,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.28,
    });
    const matChrome = new THREE.MeshStandardMaterial({
      color: 0xf0f4f8,
      roughness: 0.10,
      metalness: 0.98,
      envMapIntensity: 1.35,
    });
    const matDarkAluminum = new THREE.MeshStandardMaterial({
      color: 0x26303d,
      roughness: 0.32,
      metalness: 0.72,
      envMapIntensity: 1.15,
    });
    const matCharcoalRubber = new THREE.MeshStandardMaterial({
      color: 0x1b2028,
      roughness: 0.78,
      metalness: 0.05,
    });
    const matPianoBlack = new THREE.MeshPhysicalMaterial({
      color: 0x0a0f17,
      roughness: 0.09,
      metalness: 0.18,
      clearcoat: 0.95,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.35,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xdda844,
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.25,
    });
    const matCopper = new THREE.MeshStandardMaterial({
      color: 0xd47644,
      roughness: 0.22,
      metalness: 0.90,
      envMapIntensity: 1.25,
    });
    const matBrandBlue = new THREE.MeshStandardMaterial({
      color: 0x0b6fb8,
      roughness: 0.30,
      metalness: 0.12,
    });
    const matSmokedGlass = new THREE.MeshPhysicalMaterial({
      color: 0xe6f1fb,
      roughness: 0.04,
      metalness: 0.04,
      ior: 1.5,
      transparent: true,
      opacity: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.75,
      depthWrite: false,
    });
    const matClearGlass = new THREE.MeshPhysicalMaterial({
      color: 0xe2f3fe,
      roughness: 0.04,
      metalness: 0.04,
      transparent: true,
      opacity: 0.30,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.55,
      depthWrite: false,
    });

    const contactAoMatCache = new Map();
    function getContactAoMat(round, opacity) {
      const key = `${round ? 'r' : 's'}|${opacity.toFixed(2)}`;
      let mat = contactAoMatCache.get(key);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          map: round ? contactRoundTex : contactSquareTex,
          transparent: true,
          opacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        contactAoMatCache.set(key, mat);
      }
      return mat;
    }

    function addContactShadow(parent, w, d, x, y, z, round = false, opacity = 0.40) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), getContactAoMat(round, opacity));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      m.renderOrder = -1;
      parent.add(m);
      return m;
    }

    function addWallContactShadow(parent, w, h, x, y, z, round = false, opacity = 0.28) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), getContactAoMat(round, opacity));
      m.position.set(x, y, z);
      m.renderOrder = -1;
      parent.add(m);
      return m;
    }

    const stageRoot = new THREE.Group();
    scene.add(stageRoot);

    // ================= 1. REAL ARCHITECTURAL ROOM & BALCONY PARTITION =================
    let floorMat;
    function buildArchitecture() {
      const arch = new THREE.Group();
      arch.name = 'hero-architecture';
      stageRoot.add(arch);

      floorMat = new THREE.MeshPhysicalMaterial({
        map: floorMaps.map,
        normalMap: floorMaps.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughnessMap: floorMaps.roughnessMap,
        roughness: 0.36,
        metalness: 0.05,
        clearcoat: 0.26,
        clearcoatRoughness: 0.24,
        envMapIntensity: 0.92,
      });
      // Full-bleed architectural slab spanning wide left/right so setViewOffset never exposes empty canvas void
      const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(54.0, 0.16, 18.0), floorMat);
      floorMesh.position.set(0.5, -0.08, 2.4);
      floorMesh.receiveShadow = true;
      arch.add(floorMesh);

      // Continuous architectural contact Ambient Occlusion gradient along wall-baseboard & wall-tile junction
      addContactShadow(arch, 28.0, 0.46, 0.5, 0.0025, -1.44, false, 0.26);

      // Clean seamless matte painted interior wall with subtle warm architectural daylight tone
      const wallMat = new THREE.MeshStandardMaterial({
        color: 0xdbe3ea,
        roughness: 0.88,
        metalness: 0.01,
      });
      // Continuous rear wall plane (z = -1.68, front = -1.57) framing the recessed balcony opening x=[-3.55..-1.16], y=[1.56..3.72]
      const wallGeos = [
        placeGeo(new THREE.BoxGeometry(30.0, 9.0, 0.22), 13.84, 4.5, -1.68),
        placeGeo(new THREE.BoxGeometry(26.0, 9.0, 0.22), -16.55, 4.5, -1.68),
        placeGeo(new THREE.BoxGeometry(2.39, 5.28, 0.22), -2.355, 6.36, -1.68),
      ];
      const combinedWall = new THREE.Mesh(mergeStaticGeometries(wallGeos), wallMat);
      arch.add(combinedWall);

      // Soft studio wall-mounted drop-shadow AO behind AC indoor unit, pipe run, washing machine & refrigerator
      addWallContactShadow(arch, 2.34, 0.72, 0.34, 2.68, -1.566, false, 0.28);
      addWallContactShadow(arch, 0.92, 0.32, -1.14, 2.38, -1.566, false, 0.18);
      addWallContactShadow(arch, 1.48, 2.46, 1.88, 1.24, -1.566, false, 0.16);
      addWallContactShadow(arch, 1.26, 1.50, -1.54, 0.76, -1.566, false, 0.14);

      // Realistic Wall Washer Water Shutoff Valve + Braided Stainless Supply Hose + Dual Outlets + AC Remote Cradle
      const wallWhiteGeos = [
        // Washer wall outlet plate & AC remote wall cradle + remote body
        placeGeo(roundedBox(0.12, 0.084, 0.016, 2, 0.004), -1.32, 1.08, -1.562),
        placeGeo(roundedBox(0.12, 0.084, 0.016, 2, 0.004), 1.42, 0.44, -1.562),
        placeGeo(roundedBox(0.062, 0.095, 0.022, 2, 0.005), 1.14, 1.45, -1.559),
        placeGeo(roundedBox(0.052, 0.138, 0.018, 3, 0.006), 1.14, 1.48, -1.549),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(wallWhiteGeos), matWhiteEnamel));

      const remoteScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(0.036, 0.044),
        new THREE.MeshBasicMaterial({ color: 0x93c5fd })
      );
      remoteScreen.position.set(1.14, 1.515, -1.539);
      arch.add(remoteScreen);

      const tapChromeGeos = [
        placeGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.015, 18), -1.58, 1.06, -1.562, Math.PI / 2, 0, 0),
        placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 12), -1.58, 1.06, -1.517, Math.PI / 2, 0, 0),
        placeGeo(new THREE.CylinderGeometry(0.019, 0.019, 0.028, 12), -1.58, 1.032, -1.488),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(tapChromeGeos), matChrome));

      const tapHandle = new THREE.Mesh(roundedBox(0.052, 0.015, 0.018, 2, 0.003), matBrandBlue);
      tapHandle.position.set(-1.58, 1.092, -1.517);
      arch.add(tapHandle);

      // Braided water supply hose connecting wall tap -> rear of washing machine
      const supplyHoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.58, 1.018, -1.488),
        new THREE.Vector3(-1.62, 0.78, -1.24),
        new THREE.Vector3(-1.68, 0.84, -0.74),
        new THREE.Vector3(-1.72, 1.04, -0.26),
      ]);
      arch.add(new THREE.Mesh(new THREE.TubeGeometry(supplyHoseCurve, 22, 0.011, 8, false), matBrushedSteel));

      // Plugged appliance power cords into wall sockets (Washer & Fridge)
      const cordGeos = [
        placeGeo(roundedBox(0.032, 0.038, 0.022, 2, 0.004), -1.32, 1.08, -1.548),
        placeGeo(roundedBox(0.032, 0.038, 0.022, 2, 0.004), 1.42, 0.44, -1.548),
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
          new THREE.Vector3(-1.32, 1.06, -1.538),
          new THREE.Vector3(-1.36, 0.74, -1.32),
          new THREE.Vector3(-1.48, 0.68, -0.78),
          new THREE.Vector3(-1.56, 0.88, -0.26),
        ]), 18, 0.0065, 6, false),
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
          new THREE.Vector3(1.42, 0.42, -1.538),
          new THREE.Vector3(1.48, 0.18, -1.22),
          new THREE.Vector3(1.62, 0.16, -0.72),
          new THREE.Vector3(1.74, 0.28, -0.28),
        ]), 18, 0.007, 6, false),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(cordGeos), matCharcoalRubber));

      // Continuous Two-Tier Architectural Skirting Baseboard + Upper Shadow Reveal Lip
      const baseboardMat = new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.48, metalness: 0.08 });
      const baseboardGeos = [
        placeGeo(new THREE.BoxGeometry(56.0, 0.125, 0.038), 0.5, 0.0625, -1.551),
        placeGeo(new THREE.BoxGeometry(56.0, 0.018, 0.048), 0.5, 0.131, -1.548),
      ];
      const baseboard = new THREE.Mesh(mergeStaticGeometries(baseboardGeos), baseboardMat);
      baseboard.receiveShadow = true;
      arch.add(baseboard);

      // Recessed Sunlit Exterior Balcony Loggia with Sky/Horizon Backdrop, Glass/Steel Safety Railing & Potted Palm
      const balconySideMat = new THREE.MeshStandardMaterial({ color: 0xd5dfe8, roughness: 0.84 });
      const balconySky = new THREE.Mesh(
        new THREE.PlaneGeometry(3.1, 2.8),
        new THREE.MeshBasicMaterial({ map: makeBalconyBackdropTexture() })
      );
      balconySky.position.set(-2.355, 2.68, -2.58);
      arch.add(balconySky);

      const balconyRevealGeos = [
        placeGeo(new THREE.BoxGeometry(0.05, 2.24, 0.90), -3.56, 2.66, -2.18),
        placeGeo(new THREE.BoxGeometry(0.05, 2.24, 0.90), -1.15, 2.66, -2.18),
        placeGeo(new THREE.BoxGeometry(2.46, 0.05, 0.90), -2.355, 3.74, -2.18),
        placeGeo(new THREE.BoxGeometry(2.46, 0.06, 0.90), -2.355, 1.57, -2.18),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(balconyRevealGeos), balconySideMat));

      // Exterior Brushed-Stainless Balcony Safety Handrail & Balusters behind glass partition
      const railingGeos = [
        placeGeo(new THREE.CylinderGeometry(0.018, 0.018, 2.38, 12), -2.355, 2.34, -2.38, 0, 0, Math.PI / 2),
        placeGeo(new THREE.CylinderGeometry(0.012, 0.012, 2.38, 10), -2.355, 2.18, -2.38, 0, 0, Math.PI / 2),
      ];
      for (let rx = -3.36; rx <= -1.34; rx += 0.336) {
        railingGeos.push(placeGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.74, 8), rx, 1.97, -2.38));
      }
      arch.add(new THREE.Mesh(mergeStaticGeometries(railingGeos), matBrushedSteel));

      const balconyRailGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 0.56), matClearGlass);
      balconyRailGlass.position.set(-2.355, 1.89, -2.39);
      arch.add(balconyRailGlass);

      // Sleek Matte Anodized Xingfa Aluminum Sliding Glass Partition with Center Sliding Sash, Track & D-Handle
      const xingfaMat = new THREE.MeshStandardMaterial({ color: 0x3b4758, roughness: 0.36, metalness: 0.62 });
      const xingfaGeos = [
        placeGeo(new THREE.BoxGeometry(0.058, 2.12, 0.125), -1.1875, 2.66, -1.67),
        placeGeo(new THREE.BoxGeometry(0.058, 2.12, 0.125), -3.5225, 2.66, -1.67),
        placeGeo(new THREE.BoxGeometry(2.39, 0.058, 0.125), -2.355, 3.692, -1.67),
        placeGeo(new THREE.BoxGeometry(2.39, 0.052, 0.125), -2.355, 1.624, -1.67),
        placeGeo(new THREE.BoxGeometry(0.046, 2.04, 0.096), -2.68, 2.66, -1.67),
        placeGeo(new THREE.BoxGeometry(0.032, 2.04, 0.052), -1.23, 2.66, -1.65),
        // Interior Xingfa window sill trim ledge
        placeGeo(roundedBox(2.46, 0.028, 0.16, 2, 0.005), -2.355, 1.602, -1.63),
      ];
      const xingfaFrame = new THREE.Mesh(mergeStaticGeometries(xingfaGeos), xingfaMat);
      xingfaFrame.castShadow = true;
      arch.add(xingfaFrame);

      // Brushed stainless D-handle on sliding door mullion
      const doorHandleGeos = [
        placeGeo(roundedBox(0.014, 0.18, 0.016, 2, 0.004), -2.64, 2.48, -1.604),
        placeGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.024, 8), -2.64, 2.54, -1.616, Math.PI / 2, 0, 0),
        placeGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.024, 8), -2.64, 2.42, -1.616, Math.PI / 2, 0, 0),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(doorHandleGeos), matChrome));

      const balconyGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.30, 2.04), matClearGlass);
      balconyGlass.position.set(-2.355, 2.66, -1.67);
      arch.add(balconyGlass);

      // Architectural Balcony Planter, Dark Soil & Lush Multi-Tiered Tropical Leaves (merged into 1 draw call!)
      const potMat = new THREE.MeshStandardMaterial({ color: 0xc8c1b6, roughness: 0.72 });
      const potGeos = [
        placeGeo(new THREE.CylinderGeometry(0.185, 0.14, 0.30, 20), -3.08, 1.75, -2.08),
        placeGeo(new THREE.TorusGeometry(0.185, 0.014, 10, 22), -3.08, 1.895, -2.08, Math.PI / 2, 0, 0),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(potGeos), potMat));
      const soilDisk = new THREE.Mesh(
        new THREE.CircleGeometry(0.17, 18),
        new THREE.MeshStandardMaterial({ color: 0x3e2c20, roughness: 0.95 })
      );
      soilDisk.rotation.x = -Math.PI / 2;
      soilDisk.position.set(-3.08, 1.885, -2.08);
      arch.add(soilDisk);

      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2b6e3c, roughness: 0.44, side: THREE.DoubleSide });
      const leafGeos = [];
      for (let lf = 0; lf < 12; lf++) {
        const ang = (lf / 12) * Math.PI * 2;
        const tier = lf % 3;
        leafGeos.push(placeGeo(
          roundedBox(0.095, 0.44 + tier * 0.07, 0.012, 2, 0.005),
          -3.08 + Math.cos(ang) * (0.08 + tier * 0.025),
          2.05 + tier * 0.08,
          -2.08 + Math.sin(ang) * (0.07 + tier * 0.02),
          Math.sin(ang) * (0.34 + tier * 0.1),
          ang,
          Math.cos(ang) * (0.44 + tier * 0.08)
        ));
      }
      arch.add(new THREE.Mesh(mergeStaticGeometries(leafGeos), leafMat));

      // Balcony parapet wall flush with mainWall/leftWall + stone coping cap supporting outdoor unit stanchion legs (top y = 1.60)
      const ledgeWall = new THREE.Mesh(new THREE.BoxGeometry(2.39, 1.56, 0.22), wallMat);
      ledgeWall.position.set(-2.355, 0.78, -1.68);
      ledgeWall.receiveShadow = true;
      arch.add(ledgeWall);
      const parapetCap = new THREE.Mesh(roundedBox(2.48, 0.06, 0.30, 3, 0.008), new THREE.MeshStandardMaterial({ color: 0xd8e0e8, roughness: 0.60 }));
      parapetCap.position.set(-2.355, 1.57, -1.66);
      parapetCap.receiveShadow = true;
      arch.add(parapetCap);

      // Wall AC Grommet Sleeve + Flanged Escutcheon Ring where copper lines pass through to balcony condenser
      const sleeveGeos = [
        placeGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 22), -1.02, 2.48, -1.55, Math.PI / 2, 0, 0),
        placeGeo(new THREE.TorusGeometry(0.088, 0.012, 10, 24), -1.02, 2.48, -1.535),
      ];
      arch.add(new THREE.Mesh(mergeStaticGeometries(sleeveGeos), matWhiteEnamel));
    }
    buildArchitecture();

    // ================= 2. STATION A: REAL SPLIT AC + BALCONY CONDENSER + PRESSURE CLEAN =================
    const acGroup = new THREE.Group();
    acGroup.name = 'ac-station';
    acGroup.userData.appliance = 'ac';
    stageRoot.add(acGroup);

    // Aerodynamic Curved Split AC Indoor Unit (Daikin/Panasonic shape profile)
    const acBodyGroup = new THREE.Group();
    acBodyGroup.position.set(0.32, 2.74, -1.32);
    acGroup.add(acBodyGroup);

    // Wall mounting galvanized bracket behind unit
    const acWallPlate = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.48, 0.025), matBrushedSteel);
    acWallPlate.position.set(0, 0.02, -0.23);
    acBodyGroup.add(acWallPlate);

    // Realistic Brushed Aluminum & Hi-Vis Yellow Box-Beam Spirit Level with Dual Rubber End-Caps + Bubble Vial
    const spiritLevel = new THREE.Group();
    spiritLevel.position.set(0, 0.326, -0.06);
    const levelBody = new THREE.Mesh(
      roundedBox(1.16, 0.072, 0.042, 3, 0.008),
      new THREE.MeshPhysicalMaterial({ color: 0xeab308, roughness: 0.28, metalness: 0.45, clearcoat: 0.25 })
    );
    spiritLevel.add(levelBody);
    const levelTopRail = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.008, 0.044), matBrushedSteel);
    levelTopRail.position.y = 0.036;
    spiritLevel.add(levelTopRail);
    for (const sx of [-0.56, 0.56]) {
      const cap = new THREE.Mesh(roundedBox(0.068, 0.078, 0.048, 2, 0.01), matCharcoalRubber);
      cap.position.set(sx, 0, 0);
      spiritLevel.add(cap);
    }
    const levelWindow = new THREE.Mesh(roundedBox(0.12, 0.034, 0.046, 2, 0.006), matClearGlass);
    spiritLevel.add(levelWindow);
    const levelVial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.085, 12),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x16a34a, emissiveIntensity: 0.4, roughness: 0.15, transparent: true, opacity: 0.88 })
    );
    levelVial.rotation.z = Math.PI / 2;
    spiritLevel.add(levelVial);
    const bubbleDot = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), matWhiteEnamel);
    bubbleDot.scale.set(1.4, 0.85, 0.85);
    bubbleDot.position.y = 0.004;
    spiritLevel.add(bubbleDot);
    acBodyGroup.add(spiritLevel);

    // Tapered C-Shaped Split AC Chassis with Open Recessed Service Cavity (never buries coil/PCB!)
    const acShape = new THREE.Shape();
    acShape.moveTo(-0.22, -0.27);
    acShape.lineTo(0.16, -0.27);
    acShape.quadraticCurveTo(0.24, -0.24, 0.24, -0.15);
    acShape.lineTo(0.03, -0.15);
    acShape.lineTo(0.03, 0.19);
    acShape.lineTo(0.18, 0.23);
    acShape.lineTo(0.14, 0.28);
    acShape.lineTo(-0.22, 0.28);
    acShape.closePath();

    const acChassisGeo = new THREE.ExtrudeGeometry(acShape, {
      depth: 2.08,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.012,
      bevelThickness: 0.012,
    });
    acChassisGeo.center();
    // Rotate -PI/2 so +X (curved front) points cleanly toward +Z (the room/camera)!
    acChassisGeo.rotateY(-Math.PI / 2);
    const acChassis = new THREE.Mesh(acChassisGeo, matWhiteEnamel);
    acChassis.castShadow = true;
    acChassis.receiveShadow = true;
    acBodyGroup.add(acChassis);

    // Molded Side Cheek Caps framing the Split AC Ends
    for (const sideX of [-1.045, 1.045]) {
      const sideCap = new THREE.Mesh(roundedBox(0.045, 0.54, 0.46, 3, 0.012), matWhiteEnamel);
      sideCap.position.set(sideX, 0, 0.01);
      sideCap.castShadow = true;
      acBodyGroup.add(sideCap);
    }

    // Dark Charcoal Interior Service Tub & Air Outlet Plinth inside Cavity
    const acCavityBack = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.34, 0.04), matCharcoalRubber);
    acCavityBack.position.set(0, 0.03, 0.05);
    acBodyGroup.add(acCavityBack);

    const acOutletCavity = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.095, 0.14), matCharcoalRubber);
    acOutletCavity.position.set(0, -0.21, 0.16);
    acBodyGroup.add(acOutletCavity);

    // Internal Brushed Aluminum Evaporator Fin Coil (crisp metallic sheen exposed when front cover lifts!)
    const coilMat = new THREE.MeshStandardMaterial({
      map: coilMaps.map,
      normalMap: coilMaps.normalMap,
      // Keep specular highlights from aliasing as the fine fins move across pixels.
      normalScale: new THREE.Vector2(0.10, 0.10),
      roughness: 0.26,
      metalness: 0.90,
      envMapIntensity: 1.35,
    });
    const evapCoil = new THREE.Mesh(roundedBox(1.44, 0.31, 0.1, 2, 0.01), coilMat);
    evapCoil.position.set(-0.2, 0.03, 0.12);
    evapCoil.rotation.x = -0.22;
    acBodyGroup.add(evapCoil);

    // Both Left & Right Copper U-Return Coil Bends + Distributor Manifold Tubes (merged into 1 draw call!)
    const acCopperGeos = [];
    for (let u = 0; u < 4; u++) {
      acCopperGeos.push(placeGeo(new THREE.TorusGeometry(0.026, 0.0075, 8, 16, Math.PI), -0.93, -0.075 + u * 0.068, 0.14, 0, Math.PI / 2, Math.PI / 2));
      acCopperGeos.push(placeGeo(new THREE.TorusGeometry(0.025, 0.0072, 8, 16, Math.PI), 0.53, -0.075 + u * 0.068, 0.14, 0, Math.PI / 2, -Math.PI / 2));
    }
    // Route the header behind the coil, clear of the electronics compartment.
    acCopperGeos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.51, 0.09, 0.14),
      new THREE.Vector3(0.55, 0.08, 0.11),
      new THREE.Vector3(0.55, 0.06, 0.06),
    ]), 10, 0.0065, 8, false));
    acBodyGroup.add(new THREE.Mesh(mergeStaticGeometries(acCopperGeos), matCopper));

    // Curved Translucent Pre-Filter Rib Frames + Condensate Drain Pan Lip + Hinged Cover Prop Struts
    const acDetailDarkGeos = [
      // Evaporator end tube-sheet plates
      placeGeo(new THREE.BoxGeometry(0.016, 0.30, 0.095), -0.915, 0.03, 0.12, -0.22, 0, 0),
      placeGeo(new THREE.BoxGeometry(0.016, 0.30, 0.095), 0.515, 0.03, 0.12, -0.22, 0, 0),
      // Front condensate drain trough lip under evaporator
      placeGeo(roundedBox(1.52, 0.022, 0.038, 2, 0.004), -0.20, -0.122, 0.165),
      // NTC room thermistor sensor clipped onto coil
      placeGeo(new THREE.CylinderGeometry(0.005, 0.005, 0.032, 8), 0.36, 0.04, 0.176, 0, 0, Math.PI / 2),
    ];
    // 12 Vertical motorized air-swing deflector vanes inside lower air outlet throat
    for (let vx = -0.82; vx <= 0.82; vx += 0.148) {
      acDetailDarkGeos.push(placeGeo(new THREE.BoxGeometry(0.006, 0.056, 0.042), vx, -0.21, 0.175, 0, 0.24, 0));
    }
    acBodyGroup.add(new THREE.Mesh(mergeStaticGeometries(acDetailDarkGeos), matDarkAluminum));

    // Spinning Tangential Cross-Flow Blower Fan Roller (Quạt lồng sóc) visible inside lower outlet throat!
    const blowerBladeGeos = [
      placeGeo(new THREE.CylinderGeometry(0.030, 0.030, 1.76, 12), 0, 0, 0, 0, 0, Math.PI / 2),
    ];
    for (let bi = 0; bi < 12; bi++) {
      const ang = (bi / 12) * Math.PI * 2;
      blowerBladeGeos.push(placeGeo(
        new THREE.BoxGeometry(1.74, 0.004, 0.012),
        0,
        Math.sin(ang) * 0.033,
        Math.cos(ang) * 0.033,
        -ang + 0.35,
        0,
        0
      ));
    }
    const acBlowerRoller = new THREE.Mesh(mergeStaticGeometries(blowerBladeGeos), matDarkAluminum);
    acBlowerRoller.position.set(-0.04, -0.196, 0.135);
    acBodyGroup.add(acBlowerRoller);

    // The removable cover protects the control board during washing.
    const acElectronics = new THREE.Group();
    acBodyGroup.add(acElectronics);
    const pcbTex = makeAcPcbTexture(256, 384);
    const acPcbMat = new THREE.MeshPhysicalMaterial({
      map: pcbTex,
      roughness: 0.32,
      metalness: 0.22,
      clearcoat: 0.38,
      clearcoatRoughness: 0.20,
    });
    // Only the front face carries the printed artwork.
    const pcbFace = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.30), acPcbMat);
    pcbFace.position.set(0.76, 0.03, 0.131);
    acElectronics.add(pcbFace);

    const heatsinkGeos = [
      placeGeo(new THREE.BoxGeometry(0.076, 0.084, 0.010), 0.675, 0.010, 0.136),
    ];
    for (let hf = 0; hf < 6; hf++) {
      heatsinkGeos.push(placeGeo(new THREE.BoxGeometry(0.004, 0.084, 0.026), 0.644 + hf * 0.0124, 0.010, 0.148));
    }
    acElectronics.add(new THREE.Mesh(mergeStaticGeometries(heatsinkGeos, { keepUv: true }), matBrushedSteel));

    // Electrolytic capacitors + silver K-vent tops + 3D compressor relay + high-freq transformer on PCB
    const pcbBodyGeos = [
      placeGeo(new THREE.BoxGeometry(0.32, 0.30, 0.06), 0.76, 0.03, 0.10),
    ];
    const pcbCapTopGeos = [];
    for (const cx of [0.68, 0.75, 0.83]) {
      pcbBodyGeos.push(placeGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.044, 14), cx, 0.092, 0.145, Math.PI / 2, 0, 0));
      pcbCapTopGeos.push(placeGeo(new THREE.CylinderGeometry(0.0165, 0.0165, 0.003, 14), cx, 0.092, 0.167, Math.PI / 2, 0, 0));
    }
    acElectronics.add(new THREE.Mesh(mergeStaticGeometries(pcbBodyGeos), matDarkAluminum));
    acElectronics.add(new THREE.Mesh(mergeStaticGeometries(pcbCapTopGeos), matChrome));

    const pcbRelay = new THREE.Mesh(roundedBox(0.056, 0.066, 0.032, 2, 0.004), matBrandBlue);
    pcbRelay.position.set(0.84, 0.02, 0.144);
    acElectronics.add(pcbRelay);

    const pcbChoke = new THREE.Mesh(
      roundedBox(0.058, 0.032, 0.030, 2, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.36 })
    );
    pcbChoke.position.set(0.84, -0.037, 0.143);
    acElectronics.add(pcbChoke);

    const acPcbLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    const acPcbLed = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 8), acPcbLedMat);
    acPcbLed.position.set(0.71, 0.145, 0.134);
    acElectronics.add(acPcbLed);

    const acTestPads = [0.75, 0.895].map((x) => {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10), matBrass);
      pad.rotation.x = Math.PI / 2;
      pad.position.set(x, -0.045, 0.134);
      acElectronics.add(pad);
      return pad;
    });

    const acServiceCover = new THREE.Group();
    acBodyGroup.add(acServiceCover);
    const acCoverParts = [
      placeGeo(roundedBox(0.444, 0.344, 0.126, 3, 0.012), 0.795, 0.028, 0.13),
    ];
    for (let i = 0; i < 3; i++) {
      acCoverParts.push(placeGeo(roundedBox(0.224, 0.012, 0.009, 2, 0.004), 0.795, 0.036 - i * 0.031, 0.196));
    }
    acServiceCover.add(new THREE.Mesh(mergeStaticGeometries(acCoverParts), matOutdoorCoat));
    const acCoverScrews = [];
    const screwSlots = [];
    for (const x of [0.612, 0.978]) {
      acCoverScrews.push(placeGeo(new THREE.CylinderGeometry(0.010, 0.012, 0.006, 16), x, -0.095, 0.195, Math.PI / 2));
      for (const angle of [Math.PI / 4, -Math.PI / 4]) {
        screwSlots.push(placeGeo(new THREE.PlaneGeometry(0.014, 0.003), x, -0.095, 0.1985, 0, 0, angle));
      }
    }
    acServiceCover.add(new THREE.Mesh(mergeStaticGeometries(screwSlots), matDarkAluminum));
    acServiceCover.add(new THREE.Mesh(mergeStaticGeometries(acCoverScrews), matChrome));

    // Hinged Front Cover Panel (smoothly closed in Install, lifts UPWARD-OUTWARD -1.05 rad in Clean/Repair!)
    const acFrontPivot = new THREE.Group();
    acFrontPivot.position.set(0, 0.24, 0.22);
    acBodyGroup.add(acFrontPivot);

    const acFrontCover = new THREE.Mesh(roundedBox(2.12, 0.4, 0.034, 4, 0.012), matWhiteEnamel);
    acFrontCover.position.set(0, -0.19, 0.015);
    acFrontCover.castShadow = true;
    acFrontPivot.add(acFrontCover);

    const acFrontTrim = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.016, 0.01), matChrome);
    acFrontTrim.position.set(0, -0.34, 0.033);
    acFrontPivot.add(acFrontTrim);

    // Subtle dark architectural shadow-reveal groove above the chrome lip + center chrome brand accent bar
    const acFrontGroove = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.006, 0.006), matDarkAluminum);
    acFrontGroove.position.set(0, -0.328, 0.031);
    acFrontPivot.add(acFrontGroove);

    const acBrandBar = new THREE.Mesh(roundedBox(0.24, 0.012, 0.006, 2, 0.002), matChrome);
    acBrandBar.position.set(0, -0.25, 0.033);
    acFrontPivot.add(acBrandBar);

    const acLedBezel = new THREE.Mesh(roundedBox(0.228, 0.092, 0.008, 2, 0.003), matPianoBlack);
    acLedBezel.position.set(0.76, -0.25, 0.032);
    acFrontPivot.add(acLedBezel);

    const acLedScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.078),
      new THREE.MeshBasicMaterial({ map: makeAcScreenTexture() })
    );
    acLedScreen.position.set(0.76, -0.25, 0.037);
    acFrontPivot.add(acLedScreen);

    // 5-Star Energy Efficiency Sticker + Inverter Badge on front panel
    const energyLabelTex = (() => {
      const { c, ctx } = makeCanvas(128, 160);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, 128, 160);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 6, 116, 148);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(6, 6, 116, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('5 SAO', 64, 30);
      ctx.fillStyle = '#facc15';
      ctx.font = '900 22px sans-serif';
      ctx.fillText('★★★★★', 64, 72);
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 18px sans-serif';
      ctx.fillText('INVERTER', 64, 112);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 14px sans-serif';
      ctx.fillText('R32 ECO', 64, 138);
      return toTex(c, true);
    })();
    const acEnergyBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.102), new THREE.MeshStandardMaterial({ map: energyLabelTex, roughness: 0.3 }));
    acEnergyBadge.position.set(-0.91, -0.1, 0.034);
    acFrontPivot.add(acEnergyBadge);

    // Dual Air Outlet Louver Blades (Primary + Inner Secondary Airfoil Blade)
    const acVane = new THREE.Mesh(roundedBox(1.94, 0.052, 0.02, 2, 0.006), matWhiteEnamel);
    acVane.position.set(0, -0.225, 0.225);
    acBodyGroup.add(acVane);
    const acInnerVane = new THREE.Mesh(roundedBox(1.90, 0.034, 0.014, 2, 0.004), matWhiteEnamel);
    acInnerVane.position.set(0, -0.195, 0.205);
    acInnerVane.rotation.x = 0.34;
    acBodyGroup.add(acInnerVane);

    // Flat-Backed Pleated Navy Waterproof AC Cleaning Tarp Pocket + Clear Hose -> Bucket & Pump (Vệ sinh)
    const cleaningRig = new THREE.Group();
    acGroup.add(cleaningRig);

    const tarpMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e5c99,
      map: tarpMaps.map,
      normalMap: tarpMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.52,
      metalness: 0.02,
      clearcoat: 0.16,
      clearcoatRoughness: 0.3,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });

    function buildFlatBackTarpGeometry() {
      const segU = 38;
      const segV = 10;
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV; // 0 = snug AC lower collar, 1 = soft rounded drain trough
        // Wide U-shaped pouch curve instead of a steep funnel triangle!
        const w = 0.22 + 0.87 * Math.cos(v * Math.PI * 0.44);
        const depthF = THREE.MathUtils.lerp(0.28, 0.1, Math.pow(v, 1.35));
        const y = THREE.MathUtils.lerp(2.5, 2.15, v);
        const centerZ = THREE.MathUtils.lerp(-1.535, -1.44, v);
        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU;
          const ang = u * Math.PI * 2;
          const sinA = Math.sin(ang);
          const cosA = Math.cos(ang);
          const pleat = Math.sin(iu * 1.45) * 0.011 * (1 - v * 0.35);
          const x = 0.32 + cosA * w;
          const z = sinA < 0
            ? -1.535 + sinA * 0.018
            : centerZ + sinA * (depthF + pleat);
          positions.push(x, y, z);
          uvs.push(u * 2, v);
        }
      }
      const rowStride = segU + 1;
      for (let iv = 0; iv < segV; iv++) {
        for (let iu = 0; iu < segU; iu++) {
          const a = iv * rowStride + iu;
          const b = a + 1;
          const c = (iv + 1) * rowStride + iu;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    const tarpSkirt = new THREE.Mesh(buildFlatBackTarpGeometry(), tarpMat);
    tarpSkirt.castShadow = true;
    cleaningRig.add(tarpSkirt);

    // Anchor the two rear corners of the pouch to the outside of the end caps.
    const tarpStrapGeos = [];
    for (const side of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 1.09, -0.24, -0.215),
        new THREE.Vector3(side * 1.076, -0.10, -0.165),
        new THREE.Vector3(side * 1.076, 0.16, -0.105),
        new THREE.Vector3(side * 1.061, 0.18, -0.105),
      ]);
      tarpStrapGeos.push(new THREE.TubeGeometry(path, 16, 0.008, 8, false));
      tarpStrapGeos.push(placeGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 12), side * 1.07, 0.18, -0.105, 0, 0, Math.PI / 2));
      tarpStrapGeos.push(placeGeo(new THREE.SphereGeometry(0.013, 10, 6), side * 1.09, -0.24, -0.215));
    }
    const tarpStraps = new THREE.Mesh(mergeStaticGeometries(tarpStrapGeos), matDarkAluminum);
    tarpStraps.position.copy(acBodyGroup.position);
    cleaningRig.add(tarpStraps);

    // Both hoses share the bucket's origin. Keep the return clear of the ladder.
    const bucketGroup = new THREE.Group();
    bucketGroup.position.set(0.93, 0, -0.82);
    cleaningRig.add(bucketGroup);
    const inBucket = (x, y, z) => new THREE.Vector3(x, y, z).add(bucketGroup.position);

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.32, 2.15, -1.36),
      new THREE.Vector3(0.44, 1.65, -1.26),
      new THREE.Vector3(0.74, 1.03, -1.06),
      inBucket(0.02, 0.58, -0.05),
      inBucket(0.04, 0.23, -0.04),
    ]);
    const drainHoseMat = new THREE.MeshPhysicalMaterial({
      color: 0xbfe2fa,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.65,
      transparent: true,
      opacity: 0.66,
    });
    const tarpDrainHose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 32, 0.02, 10, false), drainHoseMat);
    tarpDrainHose.castShadow = true;
    cleaningRig.add(tarpDrainHose);

    // Drain Collar Fitting at center-bottom of U-pouch
    const drainCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.045, 16), matCharcoalRubber);
    drainCollar.position.set(0.32, 2.15, -1.36);
    cleaningRig.add(drainCollar);

    addContactShadow(bucketGroup, 0.72, 0.72, 0, 0.004, 0, true, 0.64);

    const bucketPoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.158, 0),
      new THREE.Vector2(0.158, 0.016),
      new THREE.Vector2(0.154, 0.021),
      new THREE.Vector2(0.187, 0.325),
      new THREE.Vector2(0.196, 0.327),
      new THREE.Vector2(0.196, 0.335),
      new THREE.Vector2(0.189, 0.337),
      new THREE.Vector2(0.195, 0.38),
      new THREE.Vector2(0.21, 0.39),
      new THREE.Vector2(0.21, 0.41),
      new THREE.Vector2(0.19, 0.41),
      new THREE.Vector2(0.15, 0.03),
      new THREE.Vector2(0, 0.03),
    ];
    const bucketBody = new THREE.Mesh(
      new THREE.LatheGeometry(bucketPoints, 28),
      new THREE.MeshStandardMaterial({ color: 0x0e4d82, roughness: 0.36, metalness: 0.06 })
    );
    bucketBody.castShadow = true;
    bucketBody.receiveShadow = true;
    bucketGroup.add(bucketBody);

    const bucketWater = new THREE.Mesh(
      new THREE.CircleGeometry(0.172, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x7dd3fc, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.82 })
    );
    bucketWater.rotation.x = -Math.PI / 2;
    bucketWater.position.y = 0.27;
    bucketGroup.add(bucketWater);

    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.007, 8, 24, Math.PI), matChrome);
    bail.position.y = 0.39;
    bail.scale.y = 1.26;
    bail.rotation.x = 2.28;
    bucketGroup.add(bail);

    // Shared Portable High-Pressure Washer Pump Builder (reused cleanly for AC & Washing Machine cleaning!)
    function buildPortablePumpGroup(withIntake = false) {
      const pump = new THREE.Group();
      addContactShadow(pump, 0.52, 0.46, 0, 0.004, 0, false, 0.52);
      // A rear axle and two front feet support both the AC and drum-wash pumps.
      const rubberParts = [];
      const hubs = [];
      for (const side of [-1, 1]) {
        rubberParts.push(
          placeGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.036, 20), side * 0.16, 0.06, -0.06, 0, 0, Math.PI / 2),
          placeGeo(roundedBox(0.05, 0.048, 0.056, 2, 0.006), side * 0.10, 0.024, 0.095)
        );
        hubs.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.044, 14), side * 0.16, 0.06, -0.06, 0, 0, Math.PI / 2));
        for (let i = -2; i <= 2; i++) {
          rubberParts.push(placeGeo(new THREE.BoxGeometry(0.005, 0.064, 0.009), side * 0.119, 0.175, i * 0.023));
        }
      }
      pump.add(new THREE.Mesh(mergeStaticGeometries(rubberParts), matCharcoalRubber));
      pump.add(new THREE.Mesh(mergeStaticGeometries(hubs), matChrome));
      const pumpChassis = new THREE.Mesh(roundedBox(0.28, 0.03, 0.24, 2, 0.008), matDarkAluminum);
      pumpChassis.position.set(0, 0.06, 0.01);
      pump.add(pumpChassis);
      const pumpBody = new THREE.Mesh(
        roundedBox(0.24, 0.17, 0.2, 3, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.14 })
      );
      pumpBody.position.set(0, 0.16, -0.01);
      pumpBody.castShadow = true;
      pump.add(pumpBody);
      const pumpBrassHead = new THREE.Mesh(roundedBox(0.11, 0.09, 0.08, 2, 0.008), matBrass);
      pumpBrassHead.position.set(0, 0.14, 0.11);
      pump.add(pumpBrassHead);
      const outletCoupling = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.025, 10), matBrass);
      outletCoupling.rotation.x = Math.PI / 2;
      outletCoupling.position.set(0, 0.14, 0.16);
      pump.add(outletCoupling);
      const outlet = new THREE.Object3D();
      outlet.position.set(0, 0.14, 0.1725);
      pump.add(outlet);
      const pumpGauge = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.02, 16), matChrome);
      pumpGauge.rotation.x = Math.PI / 2;
      pumpGauge.position.set(0.06, 0.19, 0.12);
      pump.add(pumpGauge);
      const pumpHandle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 8, 18, Math.PI), matDarkAluminum);
      pumpHandle.position.set(0, 0.25, -0.01);
      pump.add(pumpHandle);
      const intake = new THREE.Object3D();
      if (withIntake) {
        const coupling = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 10), matBrass);
        coupling.rotation.x = Math.PI / 2;
        coupling.position.set(0, 0.14, -0.13);
        pump.add(coupling);
        intake.position.set(0, 0.14, -0.155);
        pump.add(intake);
      }
      return { pump, outlet, intake };
    }

    const { pump: acPump, outlet: acPumpOutlet, intake: acIntake } = buildPortablePumpGroup(true);
    acPump.position.set(0.48, 0, -0.32);
    acPump.rotation.y = -0.52;
    cleaningRig.add(acPump);

    // Rise outside the wall, crest above the rim, then descend inside the bucket.
    const inlet = cleaningRig.worldToLocal(acIntake.getWorldPosition(new THREE.Vector3()));
    const suctionIntakeCurve = new THREE.CatmullRomCurve3([
      inlet,
      inlet.clone().add(new THREE.Vector3(0.05, 0.025, -0.07)),
      inBucket(-0.265, 0.33, 0.18),
      inBucket(-0.19, 0.475, 0.13),
      inBucket(-0.10, 0.49, 0.075),
      inBucket(-0.057, 0.39, 0.046),
      inBucket(-0.05, 0.10, 0.04),
    ]);
    cleaningRig.add(new THREE.Mesh(new THREE.TubeGeometry(suctionIntakeCurve, 36, 0.011, 8, false), drainHoseMat));

    // Outdoor Condenser Unit (Dàn nóng trên ban công trái — high realism steel shell + visible radiator coil + wire grille)
    const condenserGroup = new THREE.Group();
    condenserGroup.position.set(-2.12, 2.38, -1.35);
    acGroup.add(condenserGroup);

    const condenserShell = new THREE.Mesh(roundedBox(1.18, 0.92, 0.52, 4, 0.024), matOutdoorCoat);
    condenserShell.castShadow = true;
    condenserShell.receiveShadow = true;
    condenserGroup.add(condenserShell);

    // Stamped sheet-metal top lid + L-frame stanchions + tie bar + service valve cover + louver frame (merged into 1 steel draw call!)
    const matCondenserBlade = new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      roughness: 0.26,
      metalness: 0.42,
      clearcoat: 0.38,
      clearcoatRoughness: 0.20,
    });
    const condenserSteelGeos = [
      placeGeo(roundedBox(1.20, 0.045, 0.54, 3, 0.012), 0, 0.46, 0),
      placeGeo(new THREE.BoxGeometry(0.88, 0.035, 0.04), 0, -0.64, -0.31),
      placeGeo(roundedBox(0.06, 0.26, 0.19, 2, 0.01), 0.605, -0.29, -0.06),
      placeGeo(roundedBox(0.28, 0.52, 0.012, 2, 0.004), 0.38, 0.02, 0.258),
    ];
    const condenserDarkGeos = [];
    const condenserBoltGeos = [];
    const condenserRubberGeos = [];
    for (const bx of [-0.42, 0.42]) {
      condenserSteelGeos.push(placeGeo(new THREE.BoxGeometry(0.055, 0.045, 0.58), bx, -0.49, -0.04));
      condenserSteelGeos.push(placeGeo(new THREE.BoxGeometry(0.055, 0.295, 0.052), bx, -0.635, -0.31));
      condenserSteelGeos.push(placeGeo(new THREE.BoxGeometry(0.036, 0.032, 0.24), bx, -0.57, -0.19, -0.68, 0, 0));
      condenserDarkGeos.push(placeGeo(roundedBox(0.13, 0.018, 0.13, 2, 0.004), bx, -0.771, -0.31));
      for (const [hx, hz] of [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]]) {
        condenserBoltGeos.push(placeGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6), bx + hx, -0.758, -0.31 + hz));
      }
      condenserRubberGeos.push(placeGeo(new THREE.BoxGeometry(0.075, 0.025, 0.08), bx, -0.46, 0.14));
      condenserRubberGeos.push(placeGeo(new THREE.BoxGeometry(0.075, 0.025, 0.08), bx, -0.46, -0.18));
    }
    // Stamped hex sheet-metal screws along top lid & service cover + side carry handle pockets
    for (const sx of [-0.52, 0, 0.52]) {
      condenserBoltGeos.push(placeGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.008, 6), sx, 0.44, 0.264, Math.PI / 2, 0, 0));
    }
    condenserDarkGeos.push(placeGeo(roundedBox(0.012, 0.09, 0.14, 2, 0.004), -0.592, 0.22, 0));
    condenserDarkGeos.push(placeGeo(roundedBox(0.012, 0.09, 0.14, 2, 0.004), 0.592, 0.22, 0));
    for (let gl = 0; gl < 6; gl++) {
      condenserDarkGeos.push(placeGeo(new THREE.BoxGeometry(0.23, 0.022, 0.014), 0.38, -0.18 + gl * 0.08, 0.264, 0.28, 0, 0));
    }
    // Bell-mouth aerodynamic venturi fan shroud ring
    condenserDarkGeos.push(placeGeo(new THREE.TorusGeometry(0.332, 0.022, 14, 48), -0.14, -0.02, 0.266));

    const condenserSteelMesh = new THREE.Mesh(mergeStaticGeometries(condenserSteelGeos), matBrushedSteel);
    condenserSteelMesh.castShadow = true;
    condenserGroup.add(condenserSteelMesh);
    condenserGroup.add(new THREE.Mesh(mergeStaticGeometries(condenserDarkGeos), matDarkAluminum));
    condenserGroup.add(new THREE.Mesh(mergeStaticGeometries(condenserBoltGeos), matChrome));
    condenserGroup.add(new THREE.Mesh(mergeStaticGeometries(condenserRubberGeos), matCharcoalRubber));

    // Recessed Fan Well + Visible Rear Metallic Blue-Fin Condenser Radiator Coil behind spinning impeller!
    const fanWell = new THREE.Mesh(new THREE.CylinderGeometry(0.326, 0.326, 0.08, 40, 1, true), matCharcoalRubber);
    fanWell.rotation.x = Math.PI / 2;
    fanWell.position.set(-0.14, -0.02, 0.225);
    condenserGroup.add(fanWell);

    const rearRadiatorBacking = new THREE.Mesh(new THREE.CircleGeometry(0.324, 36), coilMat);
    rearRadiatorBacking.position.set(-0.14, -0.02, 0.205);
    condenserGroup.add(rearRadiatorBacking);

    const condenserFan = new THREE.Group();
    condenserFan.position.set(-0.14, -0.02, 0.246);
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.quadraticCurveTo(0.14, 0.095, 0.285, 0.045);
    bladeShape.quadraticCurveTo(0.295, -0.065, 0.165, -0.095);
    bladeShape.quadraticCurveTo(0.06, -0.04, 0, 0);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003 });
    const fanBladesGeos = [];
    for (let b = 0; b < 3; b++) {
      fanBladesGeos.push(placeGeo(bladeGeo, 0, 0, 0, 0.28, 0, (b * Math.PI * 2) / 3));
    }
    bladeGeo.dispose();
    condenserFan.add(new THREE.Mesh(mergeStaticGeometries(fanBladesGeos), matCondenserBlade));
    const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.036, 22), matBrushedSteel);
    fanHub.rotation.x = Math.PI / 2;
    condenserFan.add(fanHub);
    condenserGroup.add(condenserFan);

    // Photorealistic Satin-Metallic Concentric Wire + 12-Spoke Condenser Guard Grille (merged into 1 draw call!)
    const matBrightGrille = new THREE.MeshStandardMaterial({
      color: 0x9aa6b5,
      roughness: 0.24,
      metalness: 0.84,
      envMapIntensity: 1.35,
    });
    const grilleGeos = [];
    for (let r = 0.072; r <= 0.318; r += 0.035) {
      grilleGeos.push(placeGeo(new THREE.TorusGeometry(r, 0.0046, 8, 42), -0.14, -0.02, 0.278));
    }
    for (let s = 0; s < 12; s++) {
      grilleGeos.push(placeGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.648, 6), -0.14, -0.02, 0.276, 0, 0, (s * Math.PI) / 6));
    }
    condenserGroup.add(new THREE.Mesh(mergeStaticGeometries(grilleGeos), matBrightGrille));

    const centerEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.016, 24), matBrandBlue);
    centerEmblem.rotation.x = Math.PI / 2;
    centerEmblem.position.set(-0.14, -0.02, 0.282);
    condenserGroup.add(centerEmblem);
    const centerEmblemRing = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.004, 8, 24), matChrome);
    centerEmblemRing.position.set(-0.14, -0.02, 0.289);
    condenserGroup.add(centerEmblemRing);

    // Exposed Brass Hex Service Valves, Flare Fittings & Service Port Caps (merged into 1 brass draw call!)
    const flareNut = new THREE.Object3D();
    flareNut.position.set(0.695, -0.35, -0.06);
    condenserGroup.add(flareNut);
    const condenserBrassGeos = [];
    for (const vy of [-0.24, flareNut.position.y]) {
      condenserBrassGeos.push(placeGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.085, 6), 0.64, vy, -0.06, 0, 0, Math.PI / 2));
      condenserBrassGeos.push(placeGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.035, 6), flareNut.position.x, vy, flareNut.position.z, 0, 0, Math.PI / 2));
      condenserBrassGeos.push(placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 6), 0.645, vy + 0.028, -0.04));
    }
    condenserGroup.add(new THREE.Mesh(mergeStaticGeometries(condenserBrassGeos), matBrass));

    const condenserBadge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.082),
      new THREE.MeshStandardMaterial({ map: makeCondenserBadgeTexture(), roughness: 0.30, metalness: 0.14 })
    );
    condenserBadge.position.set(0.38, 0.35, 0.263);
    condenserGroup.add(condenserBadge);

    // Dual-Pipe Insulated Refrigerant Line-Set (Liquid + Gas) + Grey Interconnect Electrical Conduit
    const insulatedRun = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.46, 2.06, -1.41),
      new THREE.Vector3(-1.25, 2.08, -1.45),
      new THREE.Vector3(-1.12, 2.38, -1.5),
      new THREE.Vector3(-1.02, 2.48, -1.52),
      new THREE.Vector3(-0.76, 2.54, -1.48),
    ]);
    const whiteTapeWrapMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.54 });
    const lineSetTube = new THREE.Mesh(new THREE.TubeGeometry(insulatedRun, 32, 0.036, 12, false), whiteTapeWrapMat);
    lineSetTube.castShadow = true;
    acGroup.add(lineSetTube);

    const elecConduitCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.50, 2.18, -1.42),
      new THREE.Vector3(-1.28, 2.19, -1.46),
      new THREE.Vector3(-1.14, 2.42, -1.51),
      new THREE.Vector3(-1.02, 2.50, -1.53),
    ]);
    acGroup.add(new THREE.Mesh(new THREE.TubeGeometry(elecConduitCurve, 20, 0.009, 8, false), matDarkAluminum));

    // Dual bare copper liquid (1/4") & suction (3/8") flare tubes entering condenser service valves
    const copperStubGeos = [
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.43, 2.14, -1.41),
        new THREE.Vector3(-1.31, 2.13, -1.43),
      ]), 10, 0.010, 8, false),
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.43, 2.03, -1.41),
        new THREE.Vector3(-1.31, 2.05, -1.43),
      ]), 10, 0.015, 8, false),
    ];
    acGroup.add(new THREE.Mesh(mergeStaticGeometries(copperStubGeos), matCopper));

    // ================= 3. STATION B: REAL FRONT-LOAD WASHING MACHINE + TECH TOOL KIT =================
    const washerGroup = new THREE.Group();
    washerGroup.position.set(-1.62, 0, 0.42);
    washerGroup.rotation.y = 0.26;
    washerGroup.userData.appliance = 'washer';
    stageRoot.add(washerGroup);
    addContactShadow(washerGroup, 1.32, 1.18, 0, 0.004, 0, false, 0.42);

    // Four black anti-vibration rubber leveling feet (merged into 1 draw call!)
    const washerFeetGeos = [];
    for (const fx of [-0.41, 0.41]) {
      for (const fz of [-0.36, 0.36]) {
        washerFeetGeos.push(placeGeo(new THREE.CylinderGeometry(0.038, 0.044, 0.035, 16), fx, 0.018, fz));
      }
    }
    washerGroup.add(new THREE.Mesh(mergeStaticGeometries(washerFeetGeos), matCharcoalRubber));

    // Enameled Pearl-White Cabinet Body + Stamped Side-Panel Anti-Vibration Rings (signature front-load washer detail!)
    const washerRearCabinet = new THREE.Mesh(roundedBox(0.96, 1.32, 0.62, 5, 0.024), matWhiteEnamel);
    washerRearCabinet.position.set(0, 0.69, -0.13);
    washerRearCabinet.castShadow = true;
    washerRearCabinet.receiveShadow = true;
    washerGroup.add(washerRearCabinet);

    const washerSideRibGeos = [];
    for (const sideX of [-0.481, 0.481]) {
      for (const r of [0.16, 0.25, 0.34]) {
        washerSideRibGeos.push(placeGeo(new THREE.TorusGeometry(r, 0.005, 8, 32), sideX, 0.66, -0.02, 0, Math.PI / 2, 0));
      }
    }
    washerGroup.add(new THREE.Mesh(mergeStaticGeometries(washerSideRibGeos), matWhiteEnamel));

    const washerFrontWall = (() => {
      const bevS = 0.008;
      const bevT = 0.012;
      const hw = 0.48 - bevS;
      const hh = 0.66 - bevS;
      const cr = 0.02;
      const s = new THREE.Shape();
      s.moveTo(-hw + cr, -hh);
      s.lineTo(hw - cr, -hh);
      s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
      s.lineTo(hw, hh - cr);
      s.quadraticCurveTo(hw, hh, hw - cr, hh);
      s.lineTo(-hw + cr, hh);
      s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
      s.lineTo(-hw, -hh + cr);
      s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
      const hole = new THREE.Path();
      hole.absarc(0, -0.04, 0.296 + bevS, 0, Math.PI * 2, true);
      s.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(s, {
        depth: 0.244,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: bevS,
        bevelThickness: bevT,
        curveSegments: 48,
      });
      const m = new THREE.Mesh(geo, matWhiteEnamel);
      m.position.set(0, 0.69, 0.184);
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    })();
    washerGroup.add(washerFrontWall);

    // Molded Top Countertop Work Lid with crisp dark reveal seam separating lid from white cabinet
    const washerTopLid = new THREE.Mesh(roundedBox(0.97, 0.045, 0.9, 3, 0.01), matWhiteEnamel);
    washerTopLid.position.set(0, 1.355, 0.005);
    washerTopLid.castShadow = true;
    washerGroup.add(washerTopLid);

    const washerLidSeam = new THREE.Mesh(new THREE.BoxGeometry(0.952, 0.007, 0.875), matDarkAluminum);
    washerLidSeam.position.set(0, 1.331, 0.006);
    washerGroup.add(washerLidSeam);

    // Top-Right Hinged Inverter Diagnostic Hatch + Exposed Green Control PCB & Brass Terminal Screws
    const washerServiceHatch = new THREE.Group();
    washerServiceHatch.position.set(0.31, 1.379, -0.02);
    washerGroup.add(washerServiceHatch);

    const hatchTray = new THREE.Mesh(roundedBox(0.24, 0.014, 0.28, 2, 0.003), matDarkAluminum);
    hatchTray.position.y = 0.005;
    washerServiceHatch.add(hatchTray);

    const washerPcbMat = new THREE.MeshPhysicalMaterial({
      map: makeWasherPcbTexture(256),
      roughness: 0.34,
      metalness: 0.20,
      clearcoat: 0.32,
    });
    const hatchPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.012, 0.21),
      washerPcbMat
    );
    hatchPcb.position.y = 0.014;
    washerServiceHatch.add(hatchPcb);

    // Extruded IPM aluminum heatsink fins inside top diagnostic hatch (merged)
    const hatchSinkGeos = [placeGeo(new THREE.BoxGeometry(0.052, 0.008, 0.058), -0.035, 0.022, -0.045)];
    for (let sf = 0; sf < 5; sf++) {
      hatchSinkGeos.push(placeGeo(new THREE.BoxGeometry(0.003, 0.018, 0.058), -0.054 + sf * 0.0095, 0.029, -0.045));
    }
    washerServiceHatch.add(new THREE.Mesh(mergeStaticGeometries(hatchSinkGeos), matBrushedSteel));

    const washerTestTerminal = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 8), matBrass);
    washerTestTerminal.position.set(0.03, 0.026, 0.03);
    washerServiceHatch.add(washerTestTerminal);

    const washerProbeTerminal = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 10), matBrass);
    washerProbeTerminal.position.set(0.072, 0.024, -0.025);
    washerServiceHatch.add(washerProbeTerminal);

    const hatchDiagLedMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.4,
      roughness: 0.25,
    });
    const hatchDiagLed = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), hatchDiagLedMat);
    hatchDiagLed.position.set(0.048, 0.024, 0.064);
    washerServiceHatch.add(hatchDiagLed);

    for (const [cx, cz, col] of [[-0.045, -0.05, 0x0284c7], [-0.045, 0.02, 0xea580c], [0.03, -0.04, 0x1e293b]]) {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.011, 0.024, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.35 })
      );
      cap.position.set(cx, 0.03, cz);
      washerServiceHatch.add(cap);
    }
    const washerHatchLidPivot = new THREE.Group();
    washerHatchLidPivot.position.set(-0.12, 0.012, 0);
    washerHatchLidPivot.rotation.z = 1.12;
    washerServiceHatch.add(washerHatchLidPivot);
    const washerHatchDoor = new THREE.Mesh(roundedBox(0.24, 0.012, 0.28, 2, 0.003), matBrushedSteel);
    washerHatchDoor.position.set(0.12, 0, 0);
    washerHatchDoor.castShadow = true;
    washerHatchLidPivot.add(washerHatchDoor);

    // Upper Left: Detergent Dispenser Drawer + Chrome Pull Accent
    const drawerPanel = new THREE.Mesh(roundedBox(0.28, 0.135, 0.024, 3, 0.006), matWhiteEnamel);
    drawerPanel.position.set(-0.31, 1.24, 0.438);
    washerGroup.add(drawerPanel);

    const drawerSeam = new THREE.Mesh(new THREE.BoxGeometry(0.286, 0.141, 0.012), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 }));
    drawerSeam.position.set(-0.31, 1.24, 0.432);
    washerGroup.add(drawerSeam);

    const drawerChrome = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.012, 0.008), matChrome);
    drawerChrome.position.set(-0.31, 1.29, 0.452);
    washerGroup.add(drawerChrome);

    // Recessed drawer finger pocket & blue Inverter warranty decal
    const drawerPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.022, 0.014),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
    );
    drawerPocket.position.set(-0.31, 1.21, 0.448);
    washerGroup.add(drawerPocket);

    const washerBadge = (() => {
      const { c, ctx } = makeCanvas(256, 128);
      ctx.fillStyle = '#0f2854';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, 246, 118);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 32px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('INVERTER', 128, 52);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 22px "Be Vietnam Pro", sans-serif';
      ctx.fillText('DIRECT DRIVE 10KG', 128, 92);
      return new THREE.Mesh(
        new THREE.PlaneGeometry(0.13, 0.064),
        new THREE.MeshBasicMaterial({ map: toTex(c, true) })
      );
    })();
    washerBadge.position.set(-0.32, 1.05, 0.444);
    washerGroup.add(washerBadge);

    // Right: Sleek Dark Smoked Glass Control Panel + Crisp OLED Readout
    const controlStrip = new THREE.Mesh(roundedBox(0.58, 0.138, 0.022, 3, 0.006), matPianoBlack);
    controlStrip.position.set(0.16, 1.24, 0.438);
    washerGroup.add(controlStrip);

    const washerOled = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.082),
      new THREE.MeshBasicMaterial({ map: makeWasherDisplayTexture() })
    );
    washerOled.position.set(0.26, 1.24, 0.451);
    washerGroup.add(washerOled);

    // Central Knurled Metallic Rotary Selector Dial + Backlit Cyan Accent Ring
    const dialCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.018, 32), matChrome);
    dialCollar.rotation.x = Math.PI / 2;
    dialCollar.position.set(-0.02, 1.24, 0.45);
    washerGroup.add(dialCollar);

    const dialGlowRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.061, 0.0025, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    dialGlowRing.position.set(-0.02, 1.24, 0.451);
    washerGroup.add(dialGlowRing);

    const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.028, 32), matPianoBlack);
    dialFace.rotation.x = Math.PI / 2;
    dialFace.position.set(-0.02, 1.24, 0.456);
    washerGroup.add(dialFace);

    const dialMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.022, 0.006),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    dialMarker.position.set(-0.02, 1.266, 0.471);
    washerGroup.add(dialMarker);

    const tickChromeGeos = [];
    for (let t = 0; t < 11; t++) {
      const ang = -Math.PI * 0.72 + (t / 10) * Math.PI * 1.44;
      if (t === 5) {
        const activeTick = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.011, 0.0045), dialMarker.material);
        activeTick.position.set(-0.02 + Math.sin(ang) * 0.068, 1.24 + Math.cos(ang) * 0.068, 0.453);
        activeTick.rotation.z = -ang;
        washerGroup.add(activeTick);
      } else {
        tickChromeGeos.push(placeGeo(
          new THREE.BoxGeometry(0.004, 0.01, 0.004),
          -0.02 + Math.sin(ang) * 0.068,
          1.24 + Math.cos(ang) * 0.068,
          0.453,
          0,
          0,
          -ang
        ));
      }
    }
    // Power & Start/Pause tactile chrome buttons flanking OLED display
    tickChromeGeos.push(placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 16), 0.095, 1.26, 0.451, Math.PI / 2, 0, 0));
    tickChromeGeos.push(placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 16), 0.095, 1.22, 0.451, Math.PI / 2, 0, 0));
    washerGroup.add(new THREE.Mesh(mergeStaticGeometries(tickChromeGeos), matChrome));

    // Hinged Bottom-Right Drain Pump Service Flap + Exposed Cleanout Filter Cap (opens in Washer-Repair mode)
    const drainPumpBay = new THREE.Group();
    drainPumpBay.position.set(0.31, 0.14, 0.4408);
    drainPumpBay.visible = false;
    washerGroup.add(drainPumpBay);
    const drainPumpRecess = new THREE.Mesh(
      new THREE.PlaneGeometry(0.118, 0.118),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 })
    );
    drainPumpBay.add(drainPumpRecess);
    const drainPumpCollar = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.007, 10, 22), matCharcoalRubber);
    drainPumpCollar.position.z = 0.004;
    drainPumpBay.add(drainPumpCollar);
    const drainPumpPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.016, 20), matBrushedSteel);
    drainPumpPlug.rotation.x = Math.PI / 2;
    drainPumpPlug.position.z = 0.008;
    drainPumpBay.add(drainPumpPlug);
    const drainPumpGrip = new THREE.Mesh(roundedBox(0.062, 0.014, 0.014, 2, 0.003), matDarkAluminum);
    drainPumpGrip.position.z = 0.016;
    drainPumpBay.add(drainPumpGrip);

    const washerDrainFlapPivot = new THREE.Group();
    washerDrainFlapPivot.position.set(0.38, 0.14, 0.438);
    washerGroup.add(washerDrainFlapPivot);
    const filterFlap = new THREE.Mesh(roundedBox(0.14, 0.14, 0.014, 2, 0.005), matWhiteEnamel);
    filterFlap.position.set(-0.07, 0, 0);
    filterFlap.castShadow = true;
    washerDrainFlapPivot.add(filterFlap);

    // Multi-Layer Real Porthole Door (Open-Front Recessed Tub + Gasket + Rotating Honeycomb Drum + Crystal Clear Dome Glass)
    const tubVoidMat = new THREE.MeshStandardMaterial({ color: 0x16202e, roughness: 0.7, side: THREE.DoubleSide });
    const drumBackVoid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.305, 0.305, 0.23, 36, 1, true),
      tubVoidMat
    );
    drumBackVoid.rotation.x = Math.PI / 2;
    drumBackVoid.position.set(0, 0.65, 0.33);
    washerGroup.add(drumBackVoid);
    const drumRearDisk = new THREE.Mesh(new THREE.CircleGeometry(0.305, 36), tubVoidMat);
    drumRearDisk.position.set(0, 0.65, 0.215);
    washerGroup.add(drumRearDisk);

    // Rotating Honeycomb Stainless Inner Drum
    const washerDrumSpin = new THREE.Group();
    washerDrumSpin.position.set(0, 0.65, 0.35);
    washerGroup.add(washerDrumSpin);

    // Bright cool LED interior light illuminating stainless honeycomb dimples clearly through glass dome
    const drumLight = new THREE.PointLight(0xe0f2fe, 1.9, 1.45, 1.7);
    drumLight.position.set(0, 0.72, 0.36);
    washerGroup.add(drumLight);

    const drumWallMat = new THREE.MeshStandardMaterial({
      map: drumMaps.map,
      normalMap: drumMaps.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.16,
      metalness: 0.94,
      envMapIntensity: 1.38,
      side: THREE.DoubleSide,
    });
    const innerDrumCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.285, 0.285, 0.22, 36, 1, true),
      drumWallMat
    );
    innerDrumCylinder.rotation.x = Math.PI / 2;
    washerDrumSpin.add(innerDrumCylinder);

    const innerDrumBackPlate = new THREE.Mesh(new THREE.CircleGeometry(0.285, 36), drumWallMat);
    innerDrumBackPlate.position.z = -0.1;
    washerDrumSpin.add(innerDrumBackPlate);

    const innerDrumPaddleGeos = [
      // Rear 3-lobe stamped stainless boss dome
      placeGeo(new THREE.TorusGeometry(0.11, 0.008, 8, 28), 0, 0, -0.096),
    ];
    for (let f = 0; f < 3; f++) {
      const ang = (f * Math.PI * 2) / 3;
      innerDrumPaddleGeos.push(placeGeo(
        roundedBox(0.038, 0.12, 0.16, 2, 0.008),
        Math.cos(ang) * 0.22,
        Math.sin(ang) * 0.22,
        -0.01,
        0,
        0,
        ang + Math.PI / 2
      ));
    }
    washerDrumSpin.add(new THREE.Mesh(mergeStaticGeometries(innerDrumPaddleGeos), matBrushedSteel));

    // Translucent Iridescent Soap Suds & Fine Foam Cluster along lower waterline (replaces opaque white balls)
    const sudRng = createRng(303);
    const bubbleCount = 38;
    const bubbleGeo = new THREE.SphereGeometry(0.014, 10, 10);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4faff,
      roughness: 0.05,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      iridescence: 0.65,
      iridescenceIOR: 1.33,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      envMapIntensity: 1.4,
    });
    const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
    const bubbleData = [];
    for (let i = 0; i < bubbleCount; i++) {
      const a = Math.PI * 1.5 + (sudRng() - 0.5) * Math.PI * 0.68;
      const r = 0.14 + sudRng() * 0.115;
      const s = 0.42 + sudRng() * 0.88;
      bubbleData.push({ a, r, s, z: 0.01 + sudRng() * 0.075, phase: sudRng() * Math.PI * 2 });
    }
    washerDrumSpin.add(bubbleMesh);

    // Exposed Outer Tub Drive Spindle + Cast Bearing Spider Seal + Radial Polymer Ribs + Incoloy Sump Heater (Washer-Clean Mode)
    const washerEmptyTubGroup = new THREE.Group();
    washerEmptyTubGroup.position.set(0, 0.65, 0.22);
    washerEmptyTubGroup.visible = false;
    washerGroup.add(washerEmptyTubGroup);

    const emptyTubDarkGeos = [
      // Recessed lower heater sump channel + radial outer-tub stiffening ribs
      placeGeo(roundedBox(0.18, 0.06, 0.16, 2, 0.01), 0, -0.235, 0.08),
    ];
    for (let r = 0; r < 6; r++) {
      const ang = (r / 6) * Math.PI * 2;
      emptyTubDarkGeos.push(placeGeo(
        new THREE.BoxGeometry(0.018, 0.17, 0.012),
        Math.cos(ang) * 0.19,
        Math.sin(ang) * 0.19,
        0.008,
        0,
        0,
        ang + Math.PI / 2
      ));
    }
    washerEmptyTubGroup.add(new THREE.Mesh(mergeStaticGeometries(emptyTubDarkGeos), matDarkAluminum));

    const emptyTubSteelGeos = [
      placeGeo(new THREE.CylinderGeometry(0.085, 0.105, 0.032, 24), 0, 0, 0.015, Math.PI / 2, 0, 0),
      placeGeo(new THREE.TorusGeometry(0.052, 0.008, 8, 22), 0, 0, 0.032),
      // Dual-loop Incoloy stainless tubular heating element nested inside 6-o'clock lower sump (replaces bright yellow smile arc!)
      placeGeo(roundedBox(0.012, 0.012, 0.13, 2, 0.004), -0.026, -0.245, 0.085),
      placeGeo(roundedBox(0.012, 0.012, 0.13, 2, 0.004), 0.026, -0.245, 0.085),
      placeGeo(new THREE.TorusGeometry(0.026, 0.006, 8, 16, Math.PI), 0, -0.245, 0.148, Math.PI / 2, 0, 0),
      placeGeo(roundedBox(0.072, 0.018, 0.016, 2, 0.003), 0, -0.245, 0.022),
    ];
    washerEmptyTubGroup.add(new THREE.Mesh(mergeStaticGeometries(emptyTubSteelGeos), matBrushedSteel));

    const outerTubSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.13, 16), matChrome);
    outerTubSpindle.rotation.x = Math.PI / 2;
    outerTubSpindle.position.z = 0.075;
    washerEmptyTubGroup.add(outerTubSpindle);

    // Dark Matte Rubber EPDM 3-Ring Accordion Door Gasket Bellows + Smoked Black & Chrome Porthole + Door Catch
    const washerDoorCabinetGroup = new THREE.Group();
    washerGroup.add(washerDoorCabinetGroup);
    const matEpdmBellows = new THREE.MeshStandardMaterial({
      color: 0x1e242c,
      roughness: 0.88,
      metalness: 0.04,
    });
    for (const [r, tube, zPos] of [
      [0.292, 0.024, 0.415],
      [0.304, 0.026, 0.434],
      [0.314, 0.02, 0.448],
    ]) {
      const bellowsRing = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 14, 48), matEpdmBellows);
      bellowsRing.position.set(0, 0.65, zPos);
      washerDoorCabinetGroup.add(bellowsRing);
    }

    const doorBezelOuter = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.038, 18, 48), matPianoBlack);
    doorBezelOuter.position.set(0, 0.65, 0.452);
    doorBezelOuter.castShadow = true;
    washerDoorCabinetGroup.add(doorBezelOuter);

    const doorChromeTrim = new THREE.Mesh(new THREE.TorusGeometry(0.328, 0.01, 12, 48), matChrome);
    doorChromeTrim.position.set(0, 0.65, 0.476);
    washerDoorCabinetGroup.add(doorChromeTrim);

    const doorHinge = new THREE.Mesh(roundedBox(0.04, 0.15, 0.036, 2, 0.008), matChrome);
    doorHinge.position.set(-0.355, 0.65, 0.448);
    washerDoorCabinetGroup.add(doorHinge);

    const doorCatchGeos = [
      placeGeo(roundedBox(0.036, 0.11, 0.03, 2, 0.008), 0.355, 0.65, 0.448),
      // Ergonomic 3-o'clock recessed finger pull pocket on porthole bezel
      placeGeo(roundedBox(0.026, 0.14, 0.022, 2, 0.006), 0.332, 0.65, 0.482),
    ];
    washerDoorCabinetGroup.add(new THREE.Mesh(mergeStaticGeometries(doorCatchGeos), matDarkAluminum));

    const matWasherGlass = new THREE.MeshPhysicalMaterial({
      color: 0xdff0ff,
      roughness: 0.02,
      metalness: 0.04,
      ior: 1.52,
      transparent: true,
      opacity: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
      depthWrite: false,
    });
    const portholeGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.36),
      matWasherGlass
    );
    portholeGlass.rotation.x = Math.PI / 2;
    portholeGlass.position.set(0, 0.65, 0.34);
    washerDoorCabinetGroup.add(portholeGlass);

    // ---- Disassembled Washing Machine Drum + Service Tarp + Removed Porthole Door (Washer-Clean Mode!) ----
    const washerDisassembledRig = new THREE.Group();
    washerDisassembledRig.visible = false;
    stageRoot.add(washerDisassembledRig);

    const washMatGroup = new THREE.Group();
    washMatGroup.position.set(-1.14, 0.0, 1.12);
    washMatGroup.rotation.y = 0.18;
    washerDisassembledRig.add(washMatGroup);
    addContactShadow(washMatGroup, 1.08, 0.92, 0, 0.003, 0, false, 0.34);

    const washMatBase = new THREE.Mesh(roundedBox(0.94, 0.012, 0.78, 2, 0.004), tarpMat);
    washMatBase.position.y = 0.006;
    washMatBase.receiveShadow = true;
    washMatGroup.add(washMatBase);

    for (const [rx, rz, rw, rd] of [[0, 0.38, 0.94, 0.028], [0, -0.38, 0.94, 0.028], [0.46, 0, 0.028, 0.78], [-0.46, 0, 0.028, 0.78]]) {
      const rim = new THREE.Mesh(roundedBox(rw, 0.032, rd, 2, 0.008), matDarkAluminum);
      rim.position.set(rx, 0.016, rz);
      washMatGroup.add(rim);
    }
    const washPuddleFilm = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 28),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.36 })
    );
    washPuddleFilm.rotation.x = -Math.PI / 2;
    washPuddleFilm.position.set(0.02, 0.014, 0.04);
    washMatGroup.add(washPuddleFilm);

    for (const cx of [-0.18, 0.18]) {
      const chock = new THREE.Mesh(roundedBox(0.11, 0.055, 0.32, 2, 0.01), matCharcoalRubber);
      chock.position.set(cx, 0.036, 0.0);
      chock.castShadow = true;
      washMatGroup.add(chock);
    }

    // Extracted Stainless-Steel Honeycomb Wash Drum + 3 Lifter Paddles + Cast 3-Arm Spider Shaft Hub
    const extractedDrumGroup = new THREE.Group();
    extractedDrumGroup.position.set(-1.14, 0.33, 1.12);
    extractedDrumGroup.rotation.set(-0.62, 0.68, 0.08);
    washerDisassembledRig.add(extractedDrumGroup);

    const extDrumShell = new THREE.Mesh(new THREE.CylinderGeometry(0.288, 0.288, 0.30, 36, 1, true), drumWallMat);
    extDrumShell.rotation.x = Math.PI / 2;
    extDrumShell.castShadow = true;
    extractedDrumGroup.add(extDrumShell);

    const extDrumOuterCollar = new THREE.Mesh(new THREE.TorusGeometry(0.288, 0.015, 14, 40), matChrome);
    extDrumOuterCollar.position.z = 0.15;
    extractedDrumGroup.add(extDrumOuterCollar);

    const extDrumBack = new THREE.Mesh(new THREE.CircleGeometry(0.288, 36), drumWallMat);
    extDrumBack.position.z = -0.145;
    extractedDrumGroup.add(extDrumBack);

    const extDrumPaddleGeos = [
      placeGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.04, 18), 0, 0, -0.17, Math.PI / 2, 0, 0),
      // Front hydro-balance fluid ring + rear stamped reinforcement ring
      placeGeo(new THREE.TorusGeometry(0.278, 0.018, 12, 40), 0, 0, 0.132),
      placeGeo(new THREE.TorusGeometry(0.18, 0.008, 8, 32), 0, 0, -0.148),
    ];
    const extSpiderArmGeos = [];
    const extSpiderBoltGeos = [
      placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 16), 0, 0, -0.24, Math.PI / 2, 0, 0),
    ];
    for (let f = 0; f < 3; f++) {
      const ang = (f * Math.PI * 2) / 3;
      extDrumPaddleGeos.push(placeGeo(
        roundedBox(0.042, 0.075, 0.24, 2, 0.009),
        Math.cos(ang) * 0.225,
        Math.sin(ang) * 0.225,
        0.0,
        0,
        0,
        ang + Math.PI / 2
      ));
      // 3-Arm Cast Aluminum Rear Spider Bracket & Hex Flange Bolts
      extSpiderArmGeos.push(placeGeo(
        roundedBox(0.048, 0.265, 0.024, 2, 0.006),
        Math.cos(ang) * 0.135,
        Math.sin(ang) * 0.135,
        -0.16,
        0,
        0,
        ang - Math.PI / 2
      ));
      extSpiderBoltGeos.push(placeGeo(
        new THREE.CylinderGeometry(0.009, 0.009, 0.016, 6),
        Math.cos(ang) * 0.255,
        Math.sin(ang) * 0.255,
        -0.165,
        Math.PI / 2,
        0,
        0
      ));
    }
    extractedDrumGroup.add(new THREE.Mesh(mergeStaticGeometries(extDrumPaddleGeos), matBrushedSteel));
    extractedDrumGroup.add(new THREE.Mesh(mergeStaticGeometries(extSpiderArmGeos), matDarkAluminum));
    extractedDrumGroup.add(new THREE.Mesh(mergeStaticGeometries(extSpiderBoltGeos), matChrome));

    // Propped Disassembled Porthole Door & EPDM Gasket neatly beside left side of Washer Cabinet (clear of open tub!)
    const disassembledDoorGroup = new THREE.Group();
    disassembledDoorGroup.position.set(-2.14, 0.33, 0.56);
    disassembledDoorGroup.rotation.set(-0.12, 0.88, 0.14);
    washerDisassembledRig.add(disassembledDoorGroup);
    const dDoorFrame = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.036, 16, 42), matPianoBlack);
    dDoorFrame.castShadow = true;
    disassembledDoorGroup.add(dDoorFrame);
    const dDoorTrim = new THREE.Mesh(new THREE.TorusGeometry(0.308, 0.01, 10, 42), matChrome);
    dDoorTrim.position.z = 0.024;
    disassembledDoorGroup.add(dDoorTrim);
    const dDoorGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.30, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.34),
      matWasherGlass
    );
    dDoorGlass.rotation.x = Math.PI / 2;
    dDoorGlass.position.z = -0.10;
    disassembledDoorGroup.add(dDoorGlass);
    const dGasketRing = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.026, 14, 40), matEpdmBellows);
    dGasketRing.position.set(-1.74, 0.026, 0.98);
    dGasketRing.rotation.x = Math.PI / 2;
    washerDisassembledRig.add(dGasketRing);

    // Portable Blue High-Pressure Washer Pump feeding the Drum-Wash Spray Gun
    const { pump: washerCleanPumpGroup, outlet: washerPumpOutlet } = buildPortablePumpGroup();
    washerCleanPumpGroup.position.set(-1.92, 0.0, 1.24);
    washerCleanPumpGroup.rotation.y = 0.68;
    washerDisassembledRig.add(washerCleanPumpGroup);

    // Leave the washer door, service flap and both boots clear of the open case.
    const techKitGroup = new THREE.Group();
    techKitGroup.position.set(1.16, 0, 0.78);
    techKitGroup.rotation.y = -0.60;
    washerGroup.add(techKitGroup);
    addContactShadow(techKitGroup, 0.72, 0.52, 0, 0.004, 0, false, 0.55);

    const trayParts = [
      placeGeo(roundedBox(0.46, 0.105, 0.32, 3, 0.014), 0, 0.0525, 0),
      placeGeo(roundedBox(0.145, 0.022, 0.022, 2, 0.007), 0, 0.056, 0.191),
    ];
    for (const side of [-1, 1]) {
      trayParts.push(
        placeGeo(roundedBox(0.018, 0.036, 0.31, 2, 0.005), side * 0.221, 0.113, 0),
        placeGeo(roundedBox(0.43, 0.036, 0.018, 2, 0.005), 0, 0.113, side * 0.151),
        placeGeo(roundedBox(0.02, 0.024, 0.04, 2, 0.005), side * 0.065, 0.056, 0.174)
      );
    }
    const toolTray = new THREE.Mesh(mergeStaticGeometries(trayParts), matCharcoalRubber);
    toolTray.castShadow = true;
    techKitGroup.add(toolTray);

    // The lid rotates about the back lip of the case, with a recessed tool panel.
    const lidHinge = new THREE.Group();
    lidHinge.position.set(0, 0.122, -0.155);
    lidHinge.rotation.x = -0.94;
    techKitGroup.add(lidHinge);
    const toolTrayLid = new THREE.Mesh(roundedBox(0.46, 0.30, 0.032, 3, 0.012), matBrandBlue);
    toolTrayLid.position.y = 0.15;
    toolTrayLid.castShadow = true;
    lidHinge.add(toolTrayLid);
    const lidLiner = new THREE.Mesh(roundedBox(0.416, 0.256, 0.014, 2, 0.006), matDarkAluminum);
    lidLiner.position.set(0, 0.15, 0.018);
    lidHinge.add(lidLiner);
    const sockets = [];
    for (let i = 0; i < 7; i++) {
      const radius = 0.013 + i * 0.0016;
      sockets.push(placeGeo(new THREE.CylinderGeometry(radius, radius, 0.075 + i * 0.008, 12),
        -0.155 + i * 0.05, 0.14, 0.024 + radius));
    }
    lidHinge.add(new THREE.Mesh(mergeStaticGeometries(sockets), matChrome));
    const socketRail = new THREE.Mesh(roundedBox(0.36, 0.038, 0.036, 2, 0.005), matBrandBlue);
    socketRail.position.set(0, 0.13, 0.063);
    lidHinge.add(socketRail);

    // Yellow/Black Digital Clamp Meter (Ampe kìm) resting neatly inside/on tray
    const clampMeterBody = new THREE.Mesh(
      roundedBox(0.075, 0.03, 0.19, 2, 0.006),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 })
    );
    clampMeterBody.position.set(-0.08, 0.12, 0.036);
    clampMeterBody.rotation.y = 0.15;
    techKitGroup.add(clampMeterBody);
    const clampJaw = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 16, Math.PI * 1.65), matCharcoalRubber);
    clampJaw.rotation.x = Math.PI / 2;
    clampJaw.position.set(-0.096, 0.121, -0.094);
    techKitGroup.add(clampJaw);

    // Chrome Wrench + Clasps + Screwdriver Shaft + Pliers Jaws + Spare Run Capacitor (merged into 1 chrome draw call!)
    const kitChromeGeos = [
      placeGeo(roundedBox(0.025, 0.012, 0.24, 2, 0.004), 0.063, 0.111, 0.01, 0, -0.20, 0),
      placeGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 8), 0.155, 0.122, -0.055, Math.PI / 2),
      // Front metal latches on toolbox + carry handle bar + spare aluminum motor capacitor
      placeGeo(roundedBox(0.028, 0.036, 0.012, 2, 0.003), -0.13, 0.102, 0.162),
      placeGeo(roundedBox(0.028, 0.036, 0.012, 2, 0.003), 0.13, 0.102, 0.162),
      placeGeo(new THREE.CylinderGeometry(0.020, 0.020, 0.068, 14), -0.17, 0.125, 0.06, Math.PI / 2, 0.12, 0),
    ];
    techKitGroup.add(new THREE.Mesh(mergeStaticGeometries(kitChromeGeos), matChrome));

    const screwdriverGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.018, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 })
    );
    screwdriverGrip.rotation.x = Math.PI / 2;
    screwdriverGrip.position.set(0.155, 0.122, 0.05);
    techKitGroup.add(screwdriverGrip);

    // PTFE Teflon thread seal tape spool + LCD screen on resting clamp meter
    const ptfeTape = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.009, 10, 20), matWhiteEnamel);
    ptfeTape.rotation.x = Math.PI / 2;
    ptfeTape.position.set(0.002, 0.114, 0.069);
    techKitGroup.add(ptfeTape);
    const restingClampLcd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.044, 0.038),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    restingClampLcd.rotation.set(-Math.PI / 2, 0, 0.15);
    restingClampLcd.position.set(-0.084, 0.136, 0.01);
    techKitGroup.add(restingClampLcd);

    // ================= 4. STATION C: BRUSHED INOX FRIDGE + R32 GAS CYLINDER + MANIFOLD GAUGE & COMPRESSOR =================
    const fridgeGroup = new THREE.Group();
    fridgeGroup.position.set(1.82, 0, 0.22);
    fridgeGroup.rotation.y = -0.32;
    fridgeGroup.userData.appliance = 'fridge';
    stageRoot.add(fridgeGroup);
    addContactShadow(fridgeGroup, 1.48, 1.35, 0, 0.004, -0.04, false, 0.42);

    // Leveling Feet under Refrigerator (merged into 1 draw call!)
    const fridgeFeetGeos = [];
    for (const fx of [-0.46, 0.46]) {
      for (const fz of [-0.38, 0.34]) {
        fridgeFeetGeos.push(placeGeo(new THREE.CylinderGeometry(0.036, 0.042, 0.035, 14), fx, 0.018, fz));
      }
    }
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(fridgeFeetGeos), matCharcoalRubber));

    // Solid Lower Freezer Cabinet + True Deep Hollow U-Shaped Upper Refrigerator Cavity + Tower + Hinges (merged into 1 steel draw call!)
    const fridgeCabinetSteelGeos = [
      placeGeo(roundedBox(1.06, 1.02, 0.96, 4, 0.03), 0, 0.54, -0.06),
      placeGeo(roundedBox(1.06, 1.36, 0.14, 3, 0.025), 0, 1.69, -0.47),
      placeGeo(roundedBox(0.07, 1.36, 0.96, 3, 0.02), -0.495, 1.69, -0.06),
      placeGeo(roundedBox(0.07, 1.36, 0.96, 3, 0.02), 0.495, 1.69, -0.06),
      placeGeo(roundedBox(1.06, 0.08, 0.96, 3, 0.02), 0, 2.33, -0.06),
      placeGeo(roundedBox(0.18, 1.06, 0.024, 2, 0.006), 0, 1.72, -0.34),
      placeGeo(roundedBox(0.085, 0.036, 0.095, 2, 0.008), 0.49, 2.385, 0.435),
      placeGeo(roundedBox(0.085, 0.036, 0.095, 2, 0.008), 0.495, 1.03, 0.455),
    ];
    const fridgeCabinetMesh = new THREE.Mesh(mergeStaticGeometries(fridgeCabinetSteelGeos, { keepUv: true }), matBrushedSteel);
    fridgeCabinetMesh.castShadow = true;
    fridgeCabinetMesh.receiveShadow = true;
    fridgeGroup.add(fridgeCabinetMesh);

    // Crisp Glossy White ABS Inner Liner Cavity Walls (5 walls merged into 1 draw call!)
    const absWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6faff,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18,
    });
    const absLinerGeos = [
      placeGeo(new THREE.BoxGeometry(0.92, 1.24, 0.04), 0, 1.69, -0.37),
      placeGeo(new THREE.BoxGeometry(0.025, 1.24, 0.78), -0.455, 1.69, 0.01),
      placeGeo(new THREE.BoxGeometry(0.025, 1.24, 0.78), 0.455, 1.69, 0.01),
      placeGeo(new THREE.BoxGeometry(0.92, 0.03, 0.78), 0, 1.07, 0.01),
      placeGeo(new THREE.BoxGeometry(0.92, 0.03, 0.78), 0, 2.29, 0.01),
    ];
    const absLinerMesh = new THREE.Mesh(mergeStaticGeometries(absLinerGeos), absWhiteMat);
    absLinerMesh.receiveShadow = true;
    fridgeGroup.add(absLinerMesh);

    const fridgeDarkDetailGeos = [
      // Lower front kickplate ventilation grille, freezer pocket handle & crisper Fresh-Zone humidity control rail
      placeGeo(roundedBox(0.92, 0.034, 0.018, 2, 0.004), 0, 0.052, 0.44),
      placeGeo(roundedBox(0.76, 0.020, 0.016, 2, 0.004), 0, 1.335, 0.335),
      placeGeo(new THREE.BoxGeometry(0.96, 0.038, 0.022), 0, 0.985, 0.488),
    ];
    for (let lv = 0; lv < 7; lv++) {
      fridgeDarkDetailGeos.push(placeGeo(new THREE.BoxGeometry(0.11, 0.012, 0.006), 0, 1.38 + lv * 0.11, -0.326));
    }
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(fridgeDarkDetailGeos), matDarkAluminum));

    // Dual vertical cold-LED diffuser light strips flanking Multi-Air-Flow stainless tower + top diffuser bar
    const towerLedGeos = [
      placeGeo(new THREE.BoxGeometry(0.010, 0.92, 0.008), -0.105, 1.72, -0.345),
      placeGeo(new THREE.BoxGeometry(0.010, 0.92, 0.008), 0.105, 1.72, -0.345),
      placeGeo(new THREE.BoxGeometry(0.62, 0.024, 0.07), 0, 2.265, 0.16),
    ];
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(towerLedGeos), new THREE.MeshBasicMaterial({ color: 0xf0f9ff })));

    const fridgeInteriorLight = new THREE.PointLight(0xe0f2fe, 2.15, 2.6, 1.8);
    fridgeInteriorLight.position.set(0, 2.15, 0.36);
    fridgeGroup.add(fridgeInteriorLight);

    // Deep Tempered Glass Shelves (merged 3 glass shelves -> 1 draw call) + Brushed Chrome Trims & Brackets (merged!)
    const shelfGlassGeos = [];
    const shelfChromeGeos = [
      placeGeo(roundedBox(0.32, 0.014, 0.018, 2, 0.004), 0, 1.31, 0.34),
      placeGeo(new THREE.BoxGeometry(0.96, 0.009, 0.012), 0, 0.964, 0.499),
    ];
    for (const sy of [1.46, 1.76, 2.04]) {
      shelfGlassGeos.push(placeGeo(new THREE.BoxGeometry(0.86, 0.018, 0.56), 0, sy, 0.05));
      shelfChromeGeos.push(placeGeo(new THREE.BoxGeometry(0.86, 0.018, 0.018), 0, sy, 0.335));
      shelfChromeGeos.push(placeGeo(new THREE.BoxGeometry(0.016, 0.036, 0.045), -0.38, sy - 0.014, -0.22));
      shelfChromeGeos.push(placeGeo(new THREE.BoxGeometry(0.016, 0.036, 0.045), 0.38, sy - 0.014, -0.22));
    }
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(shelfGlassGeos), matClearGlass));
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(shelfChromeGeos), matChrome));

    const crisperDrawer = new THREE.Mesh(
      roundedBox(0.82, 0.24, 0.54, 2, 0.01),
      new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, roughness: 0.14, transparent: true, opacity: 0.54, clearcoat: 0.8 })
    );
    crisperDrawer.position.set(0, 1.22, 0.06);
    fridgeGroup.add(crisperDrawer);

    // Digital Evaporator & R32 Superheat Diagnostic Thermometer clipped onto Middle Shelf (visible in Fridge Repair)
    const fridgeDiagMeter = new THREE.Group();
    fridgeDiagMeter.position.set(0.16, 1.495, 0.28);
    fridgeDiagMeter.visible = false;
    fridgeGroup.add(fridgeDiagMeter);
    const thermBody = new THREE.Mesh(roundedBox(0.14, 0.088, 0.036, 2, 0.008), new THREE.MeshStandardMaterial({ color: 0x0f2854, roughness: 0.35 }));
    thermBody.position.y = 0.044;
    thermBody.castShadow = true;
    fridgeDiagMeter.add(thermBody);
    const thermScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.114, 0.056),
      new THREE.MeshBasicMaterial({ map: makeClampDisplayTexture('-18.4°C', 'EVAP R32 OK') })
    );
    thermScreen.position.set(0, 0.05, 0.019);
    fridgeDiagMeter.add(thermScreen);
    const thermWire = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.04, 0.04, -0.02),
          new THREE.Vector3(-0.08, 0.02, -0.24),
          new THREE.Vector3(-0.14, 0.01, -0.58),
        ]),
        14,
        0.004,
        6,
        false
      ),
      matCharcoalRubber
    );
    fridgeDiagMeter.add(thermWire);

    function makeFoodLabelTex(title, sub, bgHex, accentHex) {
      const { c, ctx } = makeCanvas(256, 128);
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, 256, 26);
      ctx.fillRect(0, 108, 256, 20);
      ctx.fillStyle = '#0f172a';
      ctx.font = '800 30px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, 128, 66);
      ctx.fillStyle = '#334155';
      ctx.font = '700 18px "Be Vietnam Pro", sans-serif';
      ctx.fillText(sub, 128, 96);
      return toTex(c, true);
    }

    // Authentic organic produce visible clearly inside deep crisper drawer (merged per material!)
    // 1) Layered leafy green lettuce / napa cabbage head
    const lettuceGroup = new THREE.Group();
    lettuceGroup.position.set(-0.22, 1.21, 0.16);
    fridgeGroup.add(lettuceGroup);
    const lettuceMatOuter = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.54, side: THREE.DoubleSide });
    const lettuceMatInner = new THREE.MeshStandardMaterial({ color: 0x65c97a, roughness: 0.46, side: THREE.DoubleSide });
    const lettuceOuterGeos = [];
    const lettuceInnerGeos = [new THREE.SphereGeometry(0.052, 14, 12)];
    for (let lp = 0; lp < 8; lp++) {
      const ang = (lp / 8) * Math.PI * 2;
      const petalGeo = placeGeo(
        new THREE.SphereGeometry(0.056, 12, 10, 0, Math.PI, 0.25, Math.PI * 0.65),
        Math.cos(ang) * 0.012,
        0.008,
        Math.sin(ang) * 0.012,
        0.32,
        ang,
        0
      );
      if (lp % 2 === 0) lettuceOuterGeos.push(petalGeo);
      else lettuceInnerGeos.push(petalGeo);
    }
    lettuceGroup.add(new THREE.Mesh(mergeStaticGeometries(lettuceOuterGeos), lettuceMatOuter));
    lettuceGroup.add(new THREE.Mesh(mergeStaticGeometries(lettuceInnerGeos), lettuceMatInner));

    // 2) Two stemmed orchard apples + 3) Bunch of curved ripe bananas (merged per material!)
    const applePts = [
      new THREE.Vector2(0, 0.006),
      new THREE.Vector2(0.036, 0),
      new THREE.Vector2(0.048, 0.025),
      new THREE.Vector2(0.046, 0.062),
      new THREE.Vector2(0.026, 0.078),
      new THREE.Vector2(0, 0.068),
    ];
    const appleBaseGeo = new THREE.LatheGeometry(applePts, 16);
    const appleMat = new THREE.MeshPhysicalMaterial({ color: 0xc81e1e, roughness: 0.30, clearcoat: 0.36, clearcoatRoughness: 0.22 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 });
    const appleGeos = [];
    const stemGeos = [];
    for (const [ax, az] of [[-0.04, 0.2], [0.05, 0.14]]) {
      appleGeos.push(placeGeo(appleBaseGeo, ax, 1.16, az));
      stemGeos.push(placeGeo(new THREE.CylinderGeometry(0.003, 0.003, 0.022, 6), ax, 1.24, az, 0, 0, 0.2));
    }
    appleBaseGeo.dispose();
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(appleGeos), appleMat));
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(stemGeos), stemMat));

    const bananaMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.52 });
    const bananaGeos = [];
    for (let b = 0; b < 3; b++) {
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14 + b * 0.022, 1.24, 0.14),
        new THREE.Vector3(0.2 + b * 0.018, 1.19, 0.19),
        new THREE.Vector3(0.27 + b * 0.012, 1.21, 0.24),
      ]);
      bananaGeos.push(placeGeo(new THREE.TubeGeometry(bCurve, 12, 0.016, 8, false), 0, 0, 0, 0.08 * b, 0, 0));
    }
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(bananaGeos), bananaMat));

    // Lathe-Turned Labeled Bottles, Gable-Top Milk Carton, Egg Tray & Metal Cans
    const bottlePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.04, 0),
      new THREE.Vector2(0.04, 0.14),
      new THREE.Vector2(0.02, 0.185),
      new THREE.Vector2(0.018, 0.212),
      new THREE.Vector2(0, 0.212),
    ];
    const bottleGeo = new THREE.LatheGeometry(bottlePts, 18);
    const labelGeo = new THREE.CylinderGeometry(0.0415, 0.0415, 0.075, 18, 1, true);
    const capGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.018, 14);
    const shelfBottles = [
      { x: -0.24, z: 0.18, liquid: 0x38bdf8, capCol: 0x0284c7, title: 'AQUA', sub: '500ML', bg: '#ffffff', acc: '#0ea5e9' },
      { x: -0.1, z: 0.18, liquid: 0x22c55e, capCol: 0x15803d, title: 'TRÀ XANH', sub: 'KHÔNG ĐỘ', bg: '#f0fdf4', acc: '#16a34a' },
      { x: 0.08, z: 0.16, liquid: 0xf97316, capCol: 0xea580c, title: 'CAM ÉP', sub: '100% TƯƠI', bg: '#fff7ed', acc: '#f97316' },
    ];
    for (const b of shelfBottles) {
      const bot = new THREE.Mesh(bottleGeo, new THREE.MeshPhysicalMaterial({ color: b.liquid, roughness: 0.12, transparent: true, opacity: 0.86, clearcoat: 0.9 }));
      bot.position.set(b.x, 1.47, b.z);
      fridgeGroup.add(bot);
      const wrap = new THREE.Mesh(labelGeo, new THREE.MeshStandardMaterial({ map: makeFoodLabelTex(b.title, b.sub, b.bg, b.acc), roughness: 0.35 }));
      wrap.position.set(b.x, 1.545, b.z);
      fridgeGroup.add(wrap);
      const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: b.capCol, roughness: 0.32 }));
      cap.position.set(b.x, 1.686, b.z);
      fridgeGroup.add(cap);
    }

    // Open 6-Egg Tray beside bottles on middle glass shelf (merged 6 eggs into 1 draw call!)
    const eggTray = new THREE.Mesh(
      roundedBox(0.16, 0.026, 0.11, 2, 0.006),
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.25, transparent: true, opacity: 0.65 })
    );
    eggTray.position.set(0.24, 1.48, 0.18);
    fridgeGroup.add(eggTray);
    const eggMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.36 });
    const eggBaseGeo = new THREE.SphereGeometry(0.021, 12, 10);
    const eggGeos = [];
    for (let er = 0; er < 2; er++) {
      for (let ec = 0; ec < 3; ec++) {
        eggGeos.push(placeGeo(eggBaseGeo, 0.195 + ec * 0.044, 1.502, 0.155 + er * 0.048, 0, 0, 0, 0.86, 1.18, 0.86));
      }
    }
    eggBaseGeo.dispose();
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(eggGeos), eggMat));

    // Gable-top Fresh Milk Carton + Labeled Aluminum Cans + Lidded Glass Jar on top glass shelf
    const milkTex = makeFoodLabelTex('SỮA TƯƠI', '100% NGUYÊN CHẤT', '#ffffff', '#0284c7');
    const milkCarton = new THREE.Mesh(
      roundedBox(0.082, 0.18, 0.082, 2, 0.004),
      new THREE.MeshStandardMaterial({ map: milkTex, roughness: 0.38 })
    );
    milkCarton.position.set(0.22, 1.86, 0.18);
    fridgeGroup.add(milkCarton);
    const milkGable = new THREE.Mesh(
      new THREE.ConeGeometry(0.056, 0.055, 4),
      matWhiteEnamel
    );
    milkGable.rotation.y = Math.PI / 4;
    milkGable.position.set(0.22, 1.976, 0.18);
    fridgeGroup.add(milkGable);

    const canTopGeos = [];
    for (const [cx, cz, cCol, cTitle] of [[-0.22, 0.2, '#e11d48', 'COLA'], [-0.12, 0.19, '#0284c7', 'SODA']]) {
      const can = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 0.115, 18),
        new THREE.MeshStandardMaterial({ map: makeFoodLabelTex(cTitle, '330ML', cCol, '#ffffff'), metalness: 0.55, roughness: 0.26 })
      );
      can.position.set(cx, 1.828, cz);
      fridgeGroup.add(can);
      canTopGeos.push(placeGeo(new THREE.CylinderGeometry(0.032, 0.034, 0.008, 18), cx, 1.888, cz));
    }
    fridgeGroup.add(new THREE.Mesh(mergeStaticGeometries(canTopGeos), matChrome));

    const jarGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.115, 18),
      new THREE.MeshPhysicalMaterial({ color: 0xfde047, roughness: 0.15, transparent: true, opacity: 0.85, clearcoat: 0.85 })
    );
    jarGlass.position.set(0.04, 1.828, 0.16);
    fridgeGroup.add(jarGlass);
    const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 18), matBrass);
    jarLid.position.set(0.04, 1.894, 0.16);
    fridgeGroup.add(jarLid);

    // Lower Freezer Door (Brushed Steel; pocket handle & chrome lip merged into cabinet meshes above)
    const freezerDoor = new THREE.Mesh(roundedBox(1.03, 0.92, 0.075, 4, 0.025), matBrushedSteel);
    freezerDoor.position.set(0, 0.54, 0.465);
    freezerDoor.castShadow = true;
    fridgeGroup.add(freezerDoor);

    // Upper Door Hinged on RIGHT EDGE (swings outward-right +0.82 rad so open fridge faces camera directly!)
    const fridgeDoorPivot = new THREE.Group();
    fridgeDoorPivot.position.set(0.515, 1.72, 0.465);
    fridgeDoorPivot.rotation.y = 0.82;
    fridgeGroup.add(fridgeDoorPivot);

    const upperDoor = new THREE.Mesh(roundedBox(1.03, 1.32, 0.075, 4, 0.025), matBrushedSteel);
    upperDoor.position.set(-0.515, 0, 0);
    upperDoor.castShadow = true;
    fridgeDoorPivot.add(upperDoor);

    // Inner Rubber Door Gasket Perimeter lining the inside of the open door
    const innerDoorGasket = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.24, 0.018), matCharcoalRubber);
    innerDoorGasket.position.set(-0.515, 0, -0.042);
    fridgeDoorPivot.add(innerDoorGasket);

    const screenBezel = new THREE.Mesh(
      roundedBox(0.31, 0.16, 0.014, 2, 0.004),
      matPianoBlack
    );
    screenBezel.position.set(-0.515, 0.26, 0.036);
    fridgeDoorPivot.add(screenBezel);

    const fridgeScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.13),
      new THREE.MeshBasicMaterial({ map: makeFridgeScreenTexture() })
    );
    fridgeScreen.position.set(-0.515, 0.26, 0.044);
    fridgeDoorPivot.add(fridgeScreen);

    // Inner Door Bottle Balconies + Chrome Handle/Lips/Rails (merged per material!) + Mini Condiment Bottles!
    const doorTrayGeos = [];
    const doorChromeGeos = [
      placeGeo(roundedBox(0.016, 0.56, 0.012, 2, 0.003), -0.995, -0.22, 0.038),
      placeGeo(new THREE.BoxGeometry(0.98, 0.01, 0.012), -0.515, -0.646, 0.036),
    ];
    for (const dy of [-0.36, 0.06]) {
      doorTrayGeos.push(placeGeo(roundedBox(0.76, 0.09, 0.11, 2, 0.008), -0.515, dy, -0.1));
      doorChromeGeos.push(placeGeo(new THREE.BoxGeometry(0.74, 0.012, 0.008), -0.515, dy + 0.045, -0.152));
    }
    fridgeDoorPivot.add(new THREE.Mesh(mergeStaticGeometries(doorTrayGeos), matClearGlass));
    fridgeDoorPivot.add(new THREE.Mesh(mergeStaticGeometries(doorChromeGeos), matChrome));
    for (const [bx, col, capC] of [[-0.68, 0xdc2626, 0x991b1b], [-0.54, 0x78350f, 0xfbbf24], [-0.36, 0xeab308, 0xfef08a]]) {
      const sBot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.032, 0.15, 14),
        new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.22, clearcoat: 0.55 })
      );
      sBot.position.set(bx, -0.285, -0.1);
      fridgeDoorPivot.add(sBot);
      const sCap = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.034, 12), new THREE.MeshStandardMaterial({ color: capC, roughness: 0.35 }));
      sCap.position.set(bx, -0.194, -0.1);
      fridgeDoorPivot.add(sCap);
    }

    // ================= AUTHENTIC REFRIGERATION SERVICE BAY (R32 GAS CYLINDER + DUAL MANIFOLD GAUGE + HERMETIC COMPRESSOR) =================
    const serviceBay = new THREE.Group();
    serviceBay.position.set(0.84, 0, 0.44);
    serviceBay.rotation.y = 0.14;
    fridgeGroup.add(serviceBay);

    // Black Anti-Static Technician Rubber Floor Mat grounding Compressor, Tank & Tools
    const workMat = new THREE.Mesh(roundedBox(0.76, 0.014, 0.56, 2, 0.005), matCharcoalRubber);
    workMat.position.set(0.06, 0.007, 0.05);
    workMat.receiveShadow = true;
    serviceBay.add(workMat);
    addContactShadow(serviceBay, 0.86, 0.66, 0.06, 0.003, 0.05, false, 0.36);

    // Real Steel R32 Refrigerant Gas Cylinder (LatheGeometry tank + Top Collar Handle + Brass Valve)
    const tankGroup = new THREE.Group();
    tankGroup.position.set(0.22, 0.014, 0.06);
    serviceBay.add(tankGroup);

    const tankPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.145, 0),
      new THREE.Vector2(0.145, 0.04),
      new THREE.Vector2(0.155, 0.06),
      new THREE.Vector2(0.155, 0.42),
      new THREE.Vector2(0.125, 0.51),
      new THREE.Vector2(0.04, 0.55),
      new THREE.Vector2(0.035, 0.59),
      new THREE.Vector2(0, 0.59),
    ];
    const r32TankBody = new THREE.Mesh(
      new THREE.LatheGeometry(tankPts, 28),
      new THREE.MeshPhysicalMaterial({
        color: 0x4fb5ae,
        roughness: 0.22,
        metalness: 0.38,
        clearcoat: 0.58,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.25,
      })
    );
    r32TankBody.castShadow = true;
    tankGroup.add(r32TankBody);

    // Commercial R32 Label Band wrapped around cylinder middle
    const r32Label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.157, 0.157, 0.22, 28, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
      new THREE.MeshStandardMaterial({ map: makeR32LabelTexture(), roughness: 0.38 })
    );
    r32Label.position.y = 0.24;
    tankGroup.add(r32Label);

    // Top Steel Protective Collar Handle + Brass Valve Handwheel
    const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.011, 10, 24), new THREE.MeshStandardMaterial({ color: 0x52b6af, roughness: 0.3, metalness: 0.4 }));
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.y = 0.6;
    tankGroup.add(collarRing);
    for (const cx of [-0.085, 0.085]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.1, 10), new THREE.MeshStandardMaterial({ color: 0x52b6af, roughness: 0.3, metalness: 0.4 }));
      post.position.set(cx, 0.55, 0);
      tankGroup.add(post);
    }
    const brassValveStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.07, 12), matBrass);
    brassValveStem.position.y = 0.59;
    tankGroup.add(brassValveStem);
    const tankSidePort = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.045, 6), matBrass);
    tankSidePort.rotation.z = Math.PI / 2;
    tankSidePort.position.set(-0.024, 0.61, 0.01);
    tankGroup.add(tankSidePort);
    const tankValveWheelPivot = new THREE.Group();
    tankValveWheelPivot.position.y = 0.635;
    tankGroup.add(tankValveWheelPivot);
    const valveWheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 10, 22), matDarkAluminum);
    valveWheelRing.rotation.x = Math.PI / 2;
    tankValveWheelPivot.add(valveWheelRing);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.008, 0.01), matDarkAluminum);
      spoke.rotation.y = (s * Math.PI) / 3;
      tankValveWheelPivot.add(spoke);
    }
    const valveCapNut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 6), matBrass);
    valveCapNut.position.y = 0.638;
    tankGroup.add(valveCapNut);

    // Real Hermetic Inverter Compressor (Block tủ lạnh) resting cleanly on 4 rubber vibration pads + weld seam + copper filter-drier
    const compressorGroup = new THREE.Group();
    compressorGroup.position.set(-0.14, 0.014, 0.08);
    serviceBay.add(compressorGroup);

    const compFootGeos = [];
    for (const [fx, fz] of [[-0.085, -0.07], [0.085, -0.07], [-0.085, 0.07], [0.085, 0.07]]) {
      compFootGeos.push(placeGeo(new THREE.CylinderGeometry(0.02, 0.024, 0.018, 12), fx, 0.009, fz));
    }
    compressorGroup.add(new THREE.Mesh(mergeStaticGeometries(compFootGeos), matCharcoalRubber));

    const compPts = [
      new THREE.Vector2(0, 0.014),
      new THREE.Vector2(0.125, 0.014),
      new THREE.Vector2(0.135, 0.06),
      new THREE.Vector2(0.133, 0.142),
      new THREE.Vector2(0.142, 0.148),
      new THREE.Vector2(0.132, 0.154),
      new THREE.Vector2(0.13, 0.225),
      new THREE.Vector2(0.095, 0.275),
      new THREE.Vector2(0, 0.29),
    ];
    const compBody = new THREE.Mesh(
      new THREE.LatheGeometry(compPts, 28),
      new THREE.MeshPhysicalMaterial({
        color: 0x151b24,
        roughness: 0.20,
        metalness: 0.62,
        clearcoat: 0.68,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.38,
      })
    );
    compBody.castShadow = true;
    compressorGroup.add(compBody);

    const terminalBoxGeos = [
      placeGeo(roundedBox(0.065, 0.095, 0.045, 2, 0.008), -0.125, 0.14, -0.01),
      // HVAC Tube Cutter & Flaring Bar resting neatly on foreground of rubber service mat
      placeGeo(roundedBox(0.11, 0.022, 0.032, 2, 0.005), 0.18, 0.011, 0.15, 0, 0.34, 0),
    ];
    compressorGroup.add(new THREE.Mesh(mergeStaticGeometries(terminalBoxGeos), matDarkAluminum));

    // Copper process/suction/discharge stubs + spun copper filter-drier (phin lọc đồng) + capillary coil (merged!)
    const compCopperGeos = [
      placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10), 0.11, 0.19, 0.03, 0, 0, 0.4),
      placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10), -0.09, 0.18, 0.07, 0, 0, -0.35),
      // Spun copper filter-drier capsule & capillary pigtail beside compressor
      placeGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.095, 12), 0.145, 0.12, 0.065, 0.18, 0, 0.12),
      placeGeo(new THREE.SphereGeometry(0.014, 10, 8), 0.139, 0.166, 0.057),
      placeGeo(new THREE.SphereGeometry(0.014, 10, 8), 0.151, 0.074, 0.073),
    ];
    compressorGroup.add(new THREE.Mesh(mergeStaticGeometries(compCopperGeos), matCopper));

    const compFlareNut = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.024, 6), matBrass);
    compFlareNut.position.set(0.04, 0.23, 0.06);
    compFlareNut.rotation.z = 0.25;
    compressorGroup.add(compFlareNut);

    // Real Dual Brass Manifold Pressure Gauge + Curved Top Hanging Hook + Convex Glass Lens Domes
    const manifoldGroup = new THREE.Group();
    manifoldGroup.position.set(0.06, 0.80, 0.08);
    serviceBay.add(manifoldGroup);

    const standRod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.82, 10), matChrome);
    standRod.position.set(-0.14, -0.39, -0.05);
    manifoldGroup.add(standRod);

    const hookCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.035, 0),
      new THREE.Vector3(0, 0.21, 0),
      new THREE.Vector3(0.022, 0.255, 0),
      new THREE.Vector3(-0.012, 0.265, 0),
    ]);
    const hookMesh = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 14, 0.006, 8, false), matChrome);
    manifoldGroup.add(hookMesh);

    const manifoldBody = new THREE.Mesh(roundedBox(0.28, 0.068, 0.052, 2, 0.008), matBrass);
    manifoldBody.castShadow = true;
    manifoldGroup.add(manifoldBody);

    function addManifoldHosePort(x, y) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.028, 6), matBrass);
      port.position.set(x, y, 0.01);
      manifoldGroup.add(port);
      return port;
    }
    const lowHosePort = addManifoldHosePort(-0.08, -0.044);
    const highHosePort = addManifoldHosePort(0.08, -0.044);

    const loDialTex = makeManifoldDialTexture('LO', '#0284c7', null);
    const hiDialTex = makeManifoldDialTexture('HI', '#dc2626', null);

    const dials = [
      { key: 'lo', x: -0.085, bootCol: 0x0284c7, tex: loDialTex, wheelCol: 0x0ea5e9, baseNeedleRot: 0.45 },
      { key: 'hi', x: 0.085, bootCol: 0xdc2626, tex: hiDialTex, wheelCol: 0xef4444, baseNeedleRot: -0.55 },
    ];
    const dialFaceMeshes = {};
    const manifoldNeedles = {};
    const manifoldWheels = {};
    const lensDomeGeo = new THREE.SphereGeometry(0.068, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.28);
    for (const d of dials) {
      const boot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082, 0.082, 0.042, 24),
        new THREE.MeshStandardMaterial({ color: d.bootCol, roughness: 0.42 })
      );
      boot.rotation.x = Math.PI / 2;
      boot.position.set(d.x, 0.11, 0);
      boot.castShadow = true;
      manifoldGroup.add(boot);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.007, 8, 24), matChrome);
      bezel.position.set(d.x, 0.11, 0.022);
      manifoldGroup.add(bezel);

      const dialFaceMat = new THREE.MeshBasicMaterial({ map: d.tex });
      const dialFaceMesh = new THREE.Mesh(new THREE.CircleGeometry(0.068, 24), dialFaceMat);
      dialFaceMesh.position.set(d.x, 0.11, 0.023);
      manifoldGroup.add(dialFaceMesh);
      dialFaceMeshes[d.key] = dialFaceMat;

      // Live 3D rotating pressure gauge needle inside dial
      const needlePivot = new THREE.Group();
      needlePivot.position.set(d.x, 0.11, 0.0255);
      needlePivot.rotation.z = d.baseNeedleRot;
      const needleArm = new THREE.Mesh(
        new THREE.BoxGeometry(0.005, 0.048, 0.002),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      needleArm.position.y = 0.017;
      needlePivot.add(needleArm);
      const needleHub = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 12), matBrass);
      needleHub.rotation.x = Math.PI / 2;
      needlePivot.add(needleHub);
      manifoldGroup.add(needlePivot);
      manifoldNeedles[d.key] = { pivot: needlePivot, base: d.baseNeedleRot };

      const dialLens = new THREE.Mesh(lensDomeGeo, matSmokedGlass);
      dialLens.rotation.x = Math.PI / 2;
      dialLens.position.set(d.x, 0.11, -0.02);
      manifoldGroup.add(dialLens);

      const wheelMat = new THREE.MeshStandardMaterial({ color: d.wheelCol, roughness: 0.35 });
      const wheelX = d.x < 0 ? -0.165 : 0.165;
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, 0.025, 16),
        wheelMat
      );
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wheelX, 0, 0);
      manifoldGroup.add(wheel);
      manifoldWheels[d.key] = wheel;

      const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 6), matBrass);
      wheelHub.rotation.z = Math.PI / 2;
      wheelHub.position.set(wheelX + (d.x < 0 ? -0.005 : 0.005), 0, 0);
      manifoldGroup.add(wheelHub);
    }

    // Inline Brass/Glass Sight Glass directly below Manifold Center Block for R32 Refrigerant Flow Inspection
    const sightGlassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.12,
      metalness: 0.1,
    });
    const sightGlassCore = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 14), sightGlassMat);
    sightGlassCore.position.set(0, -0.068, 0.01);
    manifoldGroup.add(sightGlassCore);
    const sightUpperCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.027, 8), matBrass);
    sightUpperCollar.position.set(0, -0.045, 0.01);
    manifoldGroup.add(sightUpperCollar);
    const sightCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 6), matBrass);
    sightCollar.position.set(0, -0.084, 0.01);
    manifoldGroup.add(sightCollar);

    const centerHosePort = addManifoldHosePort(0, -0.102);
    function addCompressorHosePort(x, z) {
      const port = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.044, 8), matBrass);
      port.position.set(x, 0.28, z);
      compressorGroup.add(port);
      return port;
    }
    const lowCompressorPort = addCompressorHosePort(-0.056, 0.06);
    const highCompressorPort = addCompressorHosePort(0.069, -0.029);

    // Route the hoses between the actual fitting faces in service-bay coordinates.
    function fittingPoint(port, offset) {
      return serviceBay.worldToLocal(port.localToWorld(new THREE.Vector3(0, offset, 0)));
    }
    const hoseSpecs = [
      {
        col: 0x0284c7,
        pts: [
          fittingPoint(lowHosePort, -0.014),
          fittingPoint(lowHosePort, -0.065),
          new THREE.Vector3(-0.15, 0.51, 0.17),
          fittingPoint(lowCompressorPort, 0.077),
          fittingPoint(lowCompressorPort, 0.022),
        ],
      },
      {
        col: 0xeab308,
        pts: [
          fittingPoint(centerHosePort, -0.014),
          fittingPoint(centerHosePort, -0.047),
          new THREE.Vector3(0.075, 0.574, 0.076),
          new THREE.Vector3(0.134, 0.573, 0.071),
          new THREE.Vector3(0.152, 0.602, 0.07),
          fittingPoint(tankSidePort, 0.046),
          fittingPoint(tankSidePort, 0.0225),
        ],
      },
      {
        col: 0xdc2626,
        pts: [
          fittingPoint(highHosePort, -0.014),
          fittingPoint(highHosePort, -0.046),
          new THREE.Vector3(0.124, 0.671, 0.064),
          new THREE.Vector3(0.095, 0.62, 0.023),
          new THREE.Vector3(0.065, 0.48, 0.025),
          fittingPoint(highCompressorPort, 0.078),
          fittingPoint(highCompressorPort, 0.022),
        ],
      },
    ];
    const hoseFerruleGeos = [];
    for (const h of hoseSpecs) {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(h.pts), 44, 0.011, 10, false),
        new THREE.MeshStandardMaterial({ color: h.col, roughness: 0.42 })
      );
      tube.castShadow = true;
      serviceBay.add(tube);
      const p0 = h.pts[0];
      const pN = h.pts[h.pts.length - 1];
      hoseFerruleGeos.push(placeGeo(new THREE.CylinderGeometry(0.0145, 0.0145, 0.024, 8), p0.x, p0.y, p0.z));
      hoseFerruleGeos.push(placeGeo(new THREE.CylinderGeometry(0.0145, 0.0145, 0.024, 8), pN.x, pN.y, pN.z));
    }
    serviceBay.add(new THREE.Mesh(mergeStaticGeometries(hoseFerruleGeos), matBrass));

    // ================= 4A. AUTHENTIC 4-STEP ALUMINUM A-FRAME STEP LADDER (THANG CHỮ A NHÔM) =================
    const stepLadderGroup = new THREE.Group();
    stepLadderGroup.userData.appliance = 'ac';
    stageRoot.add(stepLadderGroup);
    addContactShadow(stepLadderGroup, 0.88, 1.16, 0, 0.0035, 0, false, 0.34);

    const matLadderRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.12 });
    const ladderRubberGeos = [
      placeGeo(roundedBox(0.35, 0.012, 0.105, 2, 0.004), 0, 1.145, 0.19),
    ];
    const ladderRedGeos = [
      placeGeo(roundedBox(0.44, 0.036, 0.16, 2, 0.008), 0, 1.125, 0.19),
    ];
    function addLadderRail(p0, p1) {
      const len = p0.distanceTo(p1);
      const mesh = new THREE.Mesh(roundedBox(0.032, len, 0.048, 2, 0.004), matBrushedSteel);
      mesh.position.copy(p0).add(p1).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      stepLadderGroup.add(mesh);
    }

    const ladderFrontY0 = 0.015, ladderFrontY1 = 1.11, ladderFrontZ0 = -0.50, ladderFrontZ1 = 0.17;
    const ladderRearY0 = 0.015, ladderRearY1 = 1.10, ladderRearZ0 = 0.49, ladderRearZ1 = 0.21;
    const railX0 = 0.265, railX1 = 0.20;
    const frontRailX = (y) => THREE.MathUtils.lerp(railX0, railX1, (y - ladderFrontY0) / (ladderFrontY1 - ladderFrontY0));
    const frontRailZ = (y) => THREE.MathUtils.lerp(ladderFrontZ0, ladderFrontZ1, (y - ladderFrontY0) / (ladderFrontY1 - ladderFrontY0));
    const rearRailX = (y) => THREE.MathUtils.lerp(railX0, railX1, (y - ladderRearY0) / (ladderRearY1 - ladderRearY0));
    const rearRailZ = (y) => THREE.MathUtils.lerp(ladderRearZ0, ladderRearZ1, (y - ladderRearY0) / (ladderRearY1 - ladderRearY0));

    const ladderLevels = [
      { y: 0.26, d: 0.140, zOff: 0.010, ribs: 3 },
      { y: 0.52, d: 0.36, zOff: 0.032, ribs: 5 },
      { y: 0.74, d: 0.36, zOff: 0.052, ribs: 5 },
    ];
    for (const sideX of [-1, 1]) {
      const fBot = new THREE.Vector3(sideX * railX0, ladderFrontY0, ladderFrontZ0);
      const fTop = new THREE.Vector3(sideX * railX1, ladderFrontY1, ladderFrontZ1);
      addLadderRail(fBot, fTop);
      const rBot = new THREE.Vector3(sideX * railX0, ladderRearY0, ladderRearZ0);
      const rTop = new THREE.Vector3(sideX * railX1, ladderRearY1, ladderRearZ1);
      addLadderRail(rBot, rTop);

      // Serrated black EPDM non-slip rubber floor shoes + dedicated per-foot Contact AO spots
      for (const fz of [ladderFrontZ0, ladderRearZ0]) {
        ladderRubberGeos.push(placeGeo(roundedBox(0.048, 0.036, 0.072, 2, 0.008), sideX * railX0, 0.018, fz));
        addContactShadow(stepLadderGroup, 0.16, 0.19, sideX * railX0, 0.0045, fz, true, 0.48);
      }

      ladderRedGeos.push(placeGeo(roundedBox(0.018, 0.095, 0.088, 2, 0.004), sideX * (railX1 + 0.014), 1.09, 0.19));
      const spY = 0.48;
      const pF = new THREE.Vector3(sideX * (frontRailX(spY) - 0.016), spY, frontRailZ(spY));
      const pR = new THREE.Vector3(sideX * (rearRailX(spY) - 0.016), spY, rearRailZ(spY));
      const spLen = pF.distanceTo(pR);
      const spreader = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, spLen), matBrushedSteel);
      spreader.position.copy(pF).add(pR).multiplyScalar(0.5);
      spreader.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pR.clone().sub(pF).normalize());
      stepLadderGroup.add(spreader);
    }

    // Extruded Ribbed Anti-Slip Aluminum Steps welded flush between stiles (18 rubber parts merged into 1 draw call!)
    for (const st of ladderLevels) {
      const treadW = 2 * frontRailX(st.y) - 0.012;
      const treadZ = frontRailZ(st.y) + st.zOff;
      st.z = treadZ;
      const tread = new THREE.Mesh(roundedBox(treadW, 0.028, st.d, 2, 0.005), matBrushedSteel);
      tread.position.set(0, st.y - 0.014, treadZ);
      tread.castShadow = true;
      tread.receiveShadow = true;
      stepLadderGroup.add(tread);
      for (let ri = 0; ri < st.ribs; ri++) {
        const rz = -st.d * 0.34 + (ri / Math.max(1, st.ribs - 1)) * st.d * 0.68;
        ladderRubberGeos.push(placeGeo(new THREE.BoxGeometry(treadW - 0.024, 0.004, 0.011), 0, st.y + 0.001, treadZ + rz));
      }
      const rx = rearRailX(st.y);
      const rz = rearRailZ(st.y);
      const rBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2 * rx, 10), matBrushedSteel);
      rBrace.rotation.z = Math.PI / 2;
      rBrace.position.set(0, st.y, rz);
      stepLadderGroup.add(rBrace);
    }
    const ladderRedMesh = new THREE.Mesh(mergeStaticGeometries(ladderRedGeos), matLadderRed);
    ladderRedMesh.castShadow = true;
    stepLadderGroup.add(ladderRedMesh);
    const ladderRubberMesh = new THREE.Mesh(mergeStaticGeometries(ladderRubberGeos), matCharcoalRubber);
    ladderRubberMesh.castShadow = true;
    stepLadderGroup.add(ladderRubberMesh);

    // ================= 4B. REALISTIC RIGGED 3D SERVICE TECHNICIANS (3-TECH CREW: AC + WASHER + FRIDGE) =================
    const clothNormalTex = makeClothNormalMap(256);
    const skinMicroNormalTex = makeSkinMicroNormalMap();
    const uniformShirtTex = makeUniformShirtAtlas(1024);
    const capBadgeTex = makeCapBadgeTexture(512);

    const matUniformNavy = new THREE.MeshPhysicalMaterial({
      color: 0x0d2550,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.18,
      sheenColor: new THREE.Color(0x24467d),
      sheenRoughness: 0.88,
    });
    const matUniformTorso = new THREE.MeshPhysicalMaterial({
      map: uniformShirtTex,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughness: 0.82,
      metalness: 0.02,
      sheen: 0.18,
      sheenColor: new THREE.Color(0x24467d),
      sheenRoughness: 0.88,
    });
    const matTechSkin = new THREE.MeshPhysicalMaterial({
      color: 0xc9926c,
      normalMap: skinMicroNormalTex,
      normalScale: new THREE.Vector2(0.09, 0.09),
      roughness: 0.48,
      metalness: 0.01,
      sheen: 0.22,
      sheenColor: new THREE.Color(0xf5bf9a),
      sheenRoughness: 0.66,
      clearcoat: 0.07,
      clearcoatRoughness: 0.44,
    });
    const matCargoPocket = new THREE.MeshPhysicalMaterial({
      color: 0x1e2533,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.30, 0.30),
      roughness: 0.84,
      sheen: 0.14,
      sheenColor: new THREE.Color(0x384a66),
      sheenRoughness: 0.86,
    });
    const matCapEmblem = new THREE.MeshPhysicalMaterial({
      map: capBadgeTex,
      alphaTest: 0.35,
      roughness: 0.78,
      sheen: 0.16,
      sheenColor: new THREE.Color(0x38bdf8),
      sheenRoughness: 0.82,
    });
    const matCapVisor = new THREE.MeshPhysicalMaterial({
      color: 0x0d2550,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.88,
      sheen: 0.16,
      sheenColor: new THREE.Color(0x24467d),
      sheenRoughness: 0.88,
    });
    const matCapThread = new THREE.MeshStandardMaterial({ color: 0x243b5b, roughness: 0.95 });
    const matCapBand = new THREE.MeshStandardMaterial({ color: 0x142a4d, roughness: 0.96, side: THREE.DoubleSide });
    const matHolsterYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
    const matHolsterRed = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.42 });
    const matClampYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.34 });
    const matProbeRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });

    const matNitrileGlove = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.72,
      metalness: 0.02,
      clearcoat: 0.14,
      clearcoatRoughness: 0.36,
    });
    matNitrileGlove.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGloveBindPos;\nvarying vec3 vGloveBindNorm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloveBindPos = position;\nvGloveBindNorm = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGloveBindPos;\nvarying vec3 vGloveBindNorm;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float handAbsX = abs(vGloveBindPos.x);
          if (handAbsX < 0.36 || vGloveBindPos.y < 0.84 || vGloveBindPos.y > 1.15) discard;
          // Perpendicular wrist plane along A-pose forearm axis from Right/LeftHand (0.450, 1.069, 0.031)
          float wristDist = dot(vec3(handAbsX, vGloveBindPos.y, vGloveBindPos.z) - vec3(0.450, 1.069, 0.031), vec3(0.554, -0.748, 0.360));
          if (wristDist < -0.0115) discard;
          vec3 whiteKnit = vec3(0.90, 0.93, 0.96);
          vec3 ribBand = vec3(0.11, 0.46, 0.78);
          float stipple = 0.90 + 0.10 * sin(vGloveBindPos.x * 780.0) * sin(vGloveBindPos.y * 780.0);
          vec3 navyDip = vec3(0.045, 0.135, 0.31) * stipple;
          float ribStripe = 0.94 + 0.06 * sin(vGloveBindPos.x * 460.0 + vGloveBindPos.z * 180.0);
          vec3 symNorm = vec3(sign(vGloveBindPos.x) * vGloveBindNorm.x, vGloveBindNorm.y, vGloveBindNorm.z);
          float palmDot = dot(symNorm, vec3(-0.74, -0.58, 0.22));
          float palmMask = clamp(smoothstep(-0.14, 0.14, palmDot) + smoothstep(0.115, 0.142, wristDist), 0.0, 1.0);
          vec3 gCol = mix(whiteKnit * ribStripe, navyDip, palmMask);
          if (wristDist < -0.0025) gCol = ribBand * (0.92 + 0.08 * sin(vGloveBindPos.z * 420.0));
          diffuseColor.rgb = gCol;
        `)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          // Matte cotton-knit glove back (0.86) vs semi-gloss textured nitrile-dipped palm/fingers (0.32)
          roughnessFactor = mix(0.86, 0.32, palmMask);
        `);
    };

    function recolorTexturePreserveShading(oldTex, targetRgb, mode) {
      if (!oldTex || !oldTex.image) return null;
      const img = oldTex.image;
      const w = img.width || 512;
      const h = img.height || 512;
      const { c, ctx } = makeCanvas(w, h, true);
      ctx.drawImage(img, 0, 0, w, h);
      const id = ctx.getImageData(0, 0, w, h);
      const px = id.data;
      for (let i = 0; i < px.length; i += 4) {
        const pIdx = i / 4;
        const x = pIdx % w;
        const y = Math.floor(pIdx / w);
        const u = x / w;
        const v = y / h;
        const lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;

        if (mode === 'pants') {
          if (u > 0.48 && v < 0.14) {
            const isMetal = lum > 0.45 && Math.abs(px[i] - px[i + 2]) < 45;
            if (isMetal) {
              px[i] = Math.min(255, Math.round(lum * 225));
              px[i + 1] = Math.min(255, Math.round(lum * 232));
              px[i + 2] = Math.min(255, Math.round(lum * 242));
            } else {
              px[i] = Math.round(lum * 38);
              px[i + 1] = Math.round(lum * 42);
              px[i + 2] = Math.round(lum * 48);
            }
          } else {
            const f = Math.min(1.45, Math.max(0.45, lum * 1.38));
            px[i] = Math.min(255, Math.round(targetRgb[0] * f));
            px[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
            px[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
          }
        } else if (mode === 'shoes') {
          const f = Math.min(1.5, Math.max(0.42, lum * 1.65));
          px[i] = Math.min(255, Math.round(targetRgb[0] * f));
          px[i + 1] = Math.min(255, Math.round(targetRgb[1] * f));
          px[i + 2] = Math.min(255, Math.round(targetRgb[2] * f));
        } else if (mode === 'skin') {
          const r = px[i], g = px[i + 1], b = px[i + 2];
          px[i] = Math.min(255, Math.round(r * 0.96 + 6));
          px[i + 1] = Math.min(255, Math.round(g * 0.92 + 4));
          px[i + 2] = Math.min(255, Math.round(b * 0.85));
        }
      }
      ctx.putImageData(id, 0, 0);
      const tex = toTex(c, true);
      tex.flipY = oldTex.flipY;
      tex.needsUpdate = true;
      return tex;
    }

    function disposeUnusedMaterial(mat, keepTextures) {
      if (!mat) return;
      for (const k in mat) {
        const v = mat[k];
        if (v && v.isTexture && (!keepTextures || !keepTextures.has(v))) v.dispose();
      }
      mat.dispose();
    }

    const gltfLoader = new GLTFLoader();

    const sharedGlbMats = {};
    const sharedGlbTextures = new Set();

    const TECHNICIAN_SCALE = 0.975;

    function cloneSkinnedRoot(source) {
      const sourceLookup = new Map();
      const cloneLookup = new Map();
      const clone = source.clone(true);
      const stack = [[source, clone]];
      while (stack.length) {
        const [a, b] = stack.pop();
        sourceLookup.set(b, a);
        cloneLookup.set(a, b);
        for (let i = 0; i < a.children.length; i++) {
          stack.push([a.children[i], b.children[i]]);
        }
      }
      // Preserve single shared Skeleton per technician instead of creating one Skeleton per SkinnedMesh.
      const skeletonMap = new Map();
      clone.traverse((node) => {
        if (!node.isSkinnedMesh) return;
        const sourceMesh = sourceLookup.get(node);
        let clonedSkeleton = skeletonMap.get(sourceMesh.skeleton);
        if (!clonedSkeleton) {
          clonedSkeleton = sourceMesh.skeleton.clone();
          clonedSkeleton.bones = sourceMesh.skeleton.bones.map((bone) => cloneLookup.get(bone));
          skeletonMap.set(sourceMesh.skeleton, clonedSkeleton);
        }
        node.skeleton = clonedSkeleton;
        node.bindMatrix.copy(sourceMesh.bindMatrix);
        node.bind(clonedSkeleton, node.bindMatrix);
      });
      return clone;
    }

    function mergePosNormGeometries(geos) {
      let totalVerts = 0;
      const nonIndexed = geos.map((g) => {
        const ni = g.index ? g.toNonIndexed() : g;
        if (!ni.attributes.normal) ni.computeVertexNormals();
        totalVerts += ni.attributes.position.count;
        return ni;
      });
      const positions = new Float32Array(totalVerts * 3);
      const normals = new Float32Array(totalVerts * 3);
      let offset = 0;
      for (let i = 0; i < nonIndexed.length; i++) {
        const ni = nonIndexed[i];
        const p = ni.attributes.position;
        const n = ni.attributes.normal;
        for (let v = 0; v < p.count; v++) {
          const dst = (offset + v) * 3;
          positions[dst] = p.getX(v);
          positions[dst + 1] = p.getY(v);
          positions[dst + 2] = p.getZ(v);
          normals[dst] = n.getX(v);
          normals[dst + 1] = n.getY(v);
          normals[dst + 2] = n.getZ(v);
        }
        offset += p.count;
        if (ni !== geos[i]) ni.dispose();
        geos[i].dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      return merged;
    }

    // Kick off parallel background GPU shader compilation for room & appliances while GLB parses & poses bake.
    renderer.compile(scene, camera);

    // Wait for the preloaded technician GLB right when needed, then parse & assemble uniform/cap ONCE.
    const techGlbBuffer = await techGlbPromise;
    signal.throwIfAborted();
    const baseGltf = await gltfLoader.parseAsync(techGlbBuffer, '/models/home-3d/');
    signal.throwIfAborted();
    const hasBakedRecolor = Boolean(baseGltf.asset?.extras?.bakedRecolor);
    const hasBakedPantsRecolor = Boolean(baseGltf.asset?.extras?.bakedPantsRecolor);
    const hasPrunedHandBody = Boolean(baseGltf.asset?.extras?.prunedHandBody);
    const hasSculptedBottomNormal = Boolean(baseGltf.asset?.extras?.hasSculptedBottomNormal);
    const baseTechRoot = baseGltf.scene;
    baseTechRoot.updateMatrixWorld(true);

    let templateSkeleton = null;
    const discardedMats = new Set();
    const boostTexAnisotropy = (mat) => {
      for (const k in mat) {
        if (mat[k]?.isTexture) {
          mat[k].anisotropy = maxAnisotropy;
          sharedGlbTextures.add(mat[k]);
        }
      }
    };
    baseTechRoot.traverse((obj) => {
      if (obj.name === 'Wolf3D_Headwear' || obj.name === 'Wolf3D_Beard' || obj.name === 'Wolf3D_Outfit_Top') {
        obj.visible = false;
        if (obj.material) discardedMats.add(obj.material);
        return;
      }
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.isSkinnedMesh && !templateSkeleton && obj.name === 'Wolf3D_Outfit_Bottom') {
        templateSkeleton = obj.skeleton;
      }

      if (obj.name === 'Wolf3D_Body') {
        if (obj.material) discardedMats.add(obj.material);
        obj.material = matNitrileGlove;
        if (!hasPrunedHandBody) {
          const idxAttr = obj.geometry.getIndex();
          const posAttr = obj.geometry.attributes.position;
          if (idxAttr && posAttr) {
            const keptTris = [];
            for (let ti = 0; ti < idxAttr.count; ti += 3) {
              let hasHandVert = false;
              for (let k = 0; k < 3; k++) {
                const vi = idxAttr.getX(ti + k);
                const ax = Math.abs(posAttr.getX(vi));
                const py = posAttr.getY(vi);
                const pz = posAttr.getZ(vi);
                if (ax >= 0.36 && py >= 0.84 && py <= 1.15) {
                  const wd = (ax - 0.450) * 0.554 + (py - 1.069) * -0.748 + (pz - 0.031) * 0.360;
                  if (wd >= -0.014) {
                    hasHandVert = true;
                    break;
                  }
                }
              }
              if (hasHandVert) {
                keptTris.push(idxAttr.getX(ti), idxAttr.getX(ti + 1), idxAttr.getX(ti + 2));
              }
            }
            obj.geometry.setIndex(keptTris);
          }
        }
        return;
      }

      if (obj.name === 'Wolf3D_Outfit_Bottom') {
        const oldMat = obj.material;
        let diffuseMap = oldMat.map;
        if (!hasBakedPantsRecolor) {
          diffuseMap = recolorTexturePreserveShading(oldMat.map, [34, 42, 56], 'pants') || oldMat.map;
          if (oldMat.map && diffuseMap !== oldMat.map) oldMat.map.dispose();
        }
        const useSculptedNormal = hasSculptedBottomNormal && oldMat.normalMap;
        const m = new THREE.MeshPhysicalMaterial({
          name: 'Wolf3D_Outfit_Bottom',
          color: new THREE.Color(0xffffff),
          map: diffuseMap,
          normalMap: useSculptedNormal ? oldMat.normalMap : clothNormalTex,
          normalScale: useSculptedNormal ? new THREE.Vector2(0.88, 0.88) : new THREE.Vector2(0.36, 0.36),
          roughnessMap: oldMat.roughnessMap || null,
          metalnessMap: oldMat.metalnessMap || null,
          roughness: 0.82,
          metalness: 0.02,
          sheen: 0.16,
          sheenColor: new THREE.Color(0x364660),
          sheenRoughness: 0.84,
        });
        // Add subtle technical workwear reflective silver-cyan safety piping ring below the knee
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPantsBindPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPantsBindPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPantsBindPos;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                float piping = smoothstep(0.352, 0.356, vPantsBindPos.y) * smoothstep(0.366, 0.362, vPantsBindPos.y);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.80, 0.90), piping * 0.72);
              `)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                roughnessFactor = mix(roughnessFactor, 0.28, smoothstep(0.352, 0.356, vPantsBindPos.y) * smoothstep(0.366, 0.362, vPantsBindPos.y));
              `);
        };
        boostTexAnisotropy(m);
        discardedMats.add(oldMat);
        obj.material = m;
        sharedGlbMats[obj.name] = m;
      } else if (obj.name === 'Wolf3D_Outfit_Footwear') {
        const m = obj.material;
        if (!hasBakedRecolor) {
          const oldMap = m.map;
          m.map = recolorTexturePreserveShading(oldMap, [36, 44, 56], 'shoes') || oldMap;
          if (oldMap && m.map !== oldMap) oldMap.dispose();
        }
        m.roughness = 0.46;
        m.metalness = 0.08;
        if (m.normalMap) m.normalScale = new THREE.Vector2(0.92, 0.92);
        boostTexAnisotropy(m);
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFootBindPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFootBindPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFootBindPos;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                float outsoleMask = smoothstep(0.036, 0.024, vFootBindPos.y);
                float lugTeeth = 0.82 + 0.18 * step(0.0, sin(vFootBindPos.z * 230.0));
                float weltStripe = smoothstep(0.026, 0.032, vFootBindPos.y) * smoothstep(0.047, 0.039, vFootBindPos.y);
                float toeCapGuard = smoothstep(0.105, 0.128, vFootBindPos.z) * smoothstep(0.082, 0.052, vFootBindPos.y);
                float heelReflect = smoothstep(-0.068, -0.082, vFootBindPos.z) * smoothstep(0.058, 0.066, vFootBindPos.y) * smoothstep(0.084, 0.076, vFootBindPos.y);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.085, 0.11) * lugTeeth, outsoleMask);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.13, 0.17), toeCapGuard * 0.65);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.80, 0.86), weltStripe * 0.82);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.88, 0.98), heelReflect * 0.85);
              `);
        };
        m.needsUpdate = true;
        sharedGlbMats[obj.name] = m;
      } else if (obj.name === 'EyeLeft' || obj.name === 'EyeRight') {
        const oldMat = obj.material;
        if (sharedGlbMats.Wolf3D_Eye) {
          if (oldMat && oldMat !== sharedGlbMats.Wolf3D_Eye) discardedMats.add(oldMat);
          obj.material = sharedGlbMats.Wolf3D_Eye;
          return;
        }
        // Upgrade GLB eye MeshStandardMaterial -> MeshPhysicalMaterial so clearcoat corneal gloss actually renders!
        const em = new THREE.MeshPhysicalMaterial({
          name: 'Wolf3D_Eye',
          map: oldMat.map,
          roughness: 0.04,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
          ior: 1.42,
          envMapIntensity: 1.8,
        });
        boostTexAnisotropy(em);
        discardedMats.add(oldMat);
        obj.material = em;
        sharedGlbMats.Wolf3D_Eye = em;
      } else if (obj.name === 'Wolf3D_Head') {
        const oldMat = obj.material;
        let skinMap = oldMat.map;
        if (!hasBakedRecolor) {
          skinMap = recolorTexturePreserveShading(oldMat.map, [206, 154, 118], 'skin') || oldMat.map;
          if (oldMat.map && skinMap !== oldMat.map) oldMat.map.dispose();
        }
        // Use the skinned head for both the face and the short haircut under the cap.
        const m = new THREE.MeshPhysicalMaterial({
          name: 'Wolf3D_Head',
          map: skinMap,
          normalMap: skinMicroNormalTex,
          normalScale: new THREE.Vector2(0.07, 0.07),
          roughness: 0.46,
          metalness: 0.01,
          sheen: 0.24,
          sheenColor: new THREE.Color(0xffd0b5),
          sheenRoughness: 0.64,
          clearcoat: 0.08,
          clearcoatRoughness: 0.42,
        });
        boostTexAnisotropy(m);
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vHeadBindPos;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vHeadBindPos = position;
                // Add a few millimetres of volume only at the back of the scalp.
                float crop = smoothstep(1.647, 1.694, position.y)
                  * (1.0 - smoothstep(1.715, 1.755, position.y))
                  * (1.0 - smoothstep(-0.034, -0.005, position.z));
                transformed.xz += normal.xz * (0.009 * crop);
              `);
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vHeadBindPos;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                // Smooth subtle multi-scale skin tone micro-variation + gentle warm cheek/nose subsurface tint
                float micro = 0.5 + 0.5 * sin(vHeadBindPos.x * 240.0) * cos(vHeadBindPos.y * 240.0);
                diffuseColor.rgb *= (0.985 + 0.015 * micro);
                diffuseColor.rgb += vec3(0.022, 0.007, 0.002) * smoothstep(1.52, 1.68, vHeadBindPos.y);

                // Millimetres in the v3 head's bind pose. Leave the ear between
                // the curved nape and the tapered sideburn on both sides.
                vec3 p = vHeadBindPos * 1000.0;
                float nape = 1643.0 + 14.0 * smoothstep(12.0, 56.0, abs(p.x));
                float earBack = -25.0 + 24.0 * smoothstep(1652.0, 1718.0, p.y);
                float back = min(p.y - nape, earBack - p.z);
                float temple = smoothstep(1698.0, 1748.0, p.y);
                float earFront = 30.0 - 4.0 * temple;
                float hairline = 45.0 + 18.0 * temple;
                float sideburn = min(p.y - 1694.0, min(p.z - earFront, hairline - p.z));
                float edge = max(back, sideburn);
                float aa = clamp(fwidth(edge) * 0.5, 0.6, 3.5);
                // Fade strand detail at a distance to avoid shimmer as the head moves.
                float detail = 1.0 - smoothstep(0.9, 2.2, length(fwidth(p)));
                float grain = detail * sin((p.x + p.z) * 2.1 + p.y * 0.41) * sin(p.z * 1.7 - p.x * 1.3);
                float fade = mix(17.0, 6.0, smoothstep(1652.0, 1694.0, p.y));
                float density = smoothstep(-aa, fade + aa, edge + 0.9 * grain);
                float hairAlpha = density * (0.88 + 0.12 * smoothstep(1655.0, 1710.0, p.y));
                vec3 hair = vec3(0.012, 0.011, 0.014) * (1.0 + 0.20 * grain);
                diffuseColor.rgb = mix(diffuseColor.rgb, hair, hairAlpha);
              `)
            .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
                roughnessFactor = mix(roughnessFactor, 0.78, hairAlpha);
              `)
            .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
                #ifdef USE_SHEEN
                  material.sheenColor *= 1.0 - 0.90 * hairAlpha;
                #endif
                #ifdef USE_CLEARCOAT
                  material.clearcoat *= 1.0 - hairAlpha;
                #endif
              `);
        };
        discardedMats.add(oldMat);
        obj.material = m;
        sharedGlbMats[obj.name] = m;
      }
    });
    for (const dm of discardedMats) {
      if (!Object.values(sharedGlbMats).includes(dm)) disposeUnusedMaterial(dm, sharedGlbTextures);
    }

    // Assemble uniform shirt, bare arms, cargo pockets, holster, and baseball cap ONCE on the bind-pose template.
    (function assembleTemplateUniformAndCap(techHumanRoot, baseSkeleton) {
      techHumanRoot.updateMatrixWorld(true);
      const boneByName = {};
      const boneIdx = {};
      baseSkeleton.bones.forEach((b, i) => {
        boneByName[b.name] = b;
        boneIdx[b.name] = i;
      });

      function getBoneBindPos(name) {
        return boneByName[name].getWorldPosition(new THREE.Vector3());
      }

    // Build Anatomically Contoured Short-Sleeve Work Shirt + Rolled Cuffs + 3D Collar + Pockets Skinned Directly to Skeleton!
    function buildSkinnedUniformShirt() {
      const segU = 72;
      const segV = 52;
      const positions = [];
      const uvs = [];
      const indices = [];
      const skinIndices = [];
      const skinWeights = [];

      // Ring stations calibrated to exact RPM torso/clavicle/neck bounds (y: 0.990 -> 1.576, LeftArm at y=1.503!)
      const stations = [];
      for (let iv = 0; iv <= segV; iv++) {
        const t = iv / segV;
        const y = THREE.MathUtils.lerp(0.99, 1.576, t);
        let rx, rzF, rzB, cz, arch;
        if (t < 0.22) {
          const s = t / 0.22;
          rx = THREE.MathUtils.lerp(0.175, 0.158, Math.sin(s * Math.PI * 0.5));
          rzF = THREE.MathUtils.lerp(0.152, 0.136, s);
          rzB = THREE.MathUtils.lerp(0.128, 0.114, s);
          cz = THREE.MathUtils.lerp(0.012, 0.004, s);
          arch = 0.0;
        } else if (t < 0.72) {
          const s = (t - 0.22) / 0.5;
          const es = s * s * (3 - 2 * s);
          rx = THREE.MathUtils.lerp(0.158, 0.2, es);
          rzF = THREE.MathUtils.lerp(0.136, 0.148, es);
          rzB = THREE.MathUtils.lerp(0.114, 0.126, es);
          cz = THREE.MathUtils.lerp(0.004, -0.022, es);
          arch = es;
        } else if (t < 0.86) {
          // Broad upper-chest & shoulder shelf staying full width right up to LeftArm/RightArm height (y=1.50)
          const s = (t - 0.72) / 0.14;
          const es = s * s * (3 - 2 * s);
          rx = THREE.MathUtils.lerp(0.2, 0.214, es);
          rzF = THREE.MathUtils.lerp(0.148, 0.132, es);
          rzB = THREE.MathUtils.lerp(0.126, 0.118, es);
          cz = THREE.MathUtils.lerp(-0.022, -0.032, es);
          arch = 1.0;
        } else if (t < 0.945) {
          // Smooth convex trapezius-to-deltoid slope keeping full shoulder volume out across x=0.14..0.19
          const s = (t - 0.86) / 0.085;
          const es = Math.pow(s, 0.92);
          rx = THREE.MathUtils.lerp(0.214, 0.142, es);
          rzF = THREE.MathUtils.lerp(0.132, 0.094, es);
          rzB = THREE.MathUtils.lerp(0.118, 0.092, es);
          cz = THREE.MathUtils.lerp(-0.032, -0.022, s);
          arch = 1.0 - s * 0.65;
        } else {
          // Snug neck ring enclosing Wolf3D_Head neck cylinder cleanly up to y=1.576
          const s = (t - 0.945) / 0.055;
          rx = THREE.MathUtils.lerp(0.142, 0.076, s);
          rzF = THREE.MathUtils.lerp(0.094, 0.072, s);
          rzB = THREE.MathUtils.lerp(0.092, 0.072, s);
          cz = THREE.MathUtils.lerp(-0.022, -0.01, s);
          arch = 0.05;
        }
        stations.push({ t, y, rx, rzF, rzB, cz, arch });
      }

      const bH = boneIdx.Hips, bS0 = boneIdx.Spine, bS1 = boneIdx.Spine1, bS2 = boneIdx.Spine2, bNk = boneIdx.Neck;
      const bLS = boneIdx.LeftShoulder, bRS = boneIdx.RightShoulder;

      function pushVertex(x, y, z, u, v) {
        positions.push(x, y, z);
        uvs.push(u, v);
        // Smooth cubic spine weighting + gentle shoulder drag near shoulder cap
        let wH = 0, w0 = 0, w1 = 0, w2 = 0, wN = 0, wSh = 0;
        if (y < 1.11) {
          const f = THREE.MathUtils.clamp((y - 1.0) / 0.11, 0, 1);
          wH = 1 - f; w0 = f;
        } else if (y < 1.24) {
          const f = THREE.MathUtils.clamp((y - 1.11) / 0.13, 0, 1);
          w0 = 1 - f; w1 = f;
        } else if (y < 1.38) {
          const f = THREE.MathUtils.clamp((y - 1.24) / 0.14, 0, 1);
          w1 = 1 - f; w2 = f;
        } else if (y < 1.525) {
          const f = THREE.MathUtils.clamp((y - 1.38) / 0.145, 0, 1);
          w2 = 1 - f * 0.28; wN = f * 0.28;
        } else {
          const f = THREE.MathUtils.clamp((y - 1.525) / 0.055, 0, 1);
          w2 = (1 - f) * 0.72; wN = 0.28 + f * 0.72;
        }
        if (Math.abs(x) > 0.11 && y > 1.43) {
          wSh = THREE.MathUtils.clamp((Math.abs(x) - 0.11) / 0.1, 0, 0.24);
          w2 *= 1 - wSh;
          wN *= 1 - wSh;
        }
        const pairs = [];
        if (wH > 0) pairs.push([bH, wH]);
        if (w0 > 0) pairs.push([bS0, w0]);
        if (w1 > 0) pairs.push([bS1, w1]);
        if (w2 > 0) pairs.push([bS2, w2]);
        if (wN > 0) pairs.push([bNk, wN]);
        if (wSh > 0) pairs.push([x > 0 ? bLS : bRS, wSh]);
        pairs.sort((a, b) => b[1] - a[1]);
        while (pairs.length < 4) pairs.push([bS2, 0]);
        const top4 = pairs.slice(0, 4);
        const sum = top4.reduce((s, p) => s + p[1], 0) || 1;
        skinIndices.push(top4[0][0], top4[1][0], top4[2][0], top4[3][0]);
        skinWeights.push(top4[0][1] / sum, top4[1][1] / sum, top4[2][1] / sum, top4[3][1] / sum);
      }

      for (let iv = 0; iv <= segV; iv++) {
        const st = stations[iv];
        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU;
          const ang = Math.PI - u * Math.PI * 2; // u=0.25 front (+Z), u=0.75 back (-Z)
          const sinA = Math.sin(ang);
          const cosA = Math.cos(ang);
          const rz = sinA >= 0 ? st.rzF : st.rzB;
          // Pectoral & shoulder blade anatomical sculpting + subtle shirt side-slit & waist drape folds
          const pecSculpt = st.arch * (sinA > 0 ? Math.pow(Math.sin(Math.abs(cosA) * Math.PI * 0.9), 1.4) * 0.012 : 0);
          const backHollow = st.arch * (sinA < 0 ? -Math.exp(-Math.pow(cosA / 0.28, 2)) * 0.011 : 0);
          const waistCrease = Math.sin(st.t * 16 + Math.cos(ang * 3)) * 0.0022 * Math.sin(st.t * Math.PI);
          // Front V-placket collar dip cleanly exposing inner white crewneck tee in front throat only
          const frontNeckDip = (st.t > 0.88 && sinA > 0.62) ? Math.pow((st.t - 0.88) / 0.12, 1.1) * (sinA - 0.62) * 0.105 : 0;
          const x = cosA * st.rx;
          const z = st.cz + sinA * (rz + pecSculpt + backHollow + waistCrease);
          const y = st.y - frontNeckDip;
          pushVertex(x, y, z, u, st.t);
        }
      }
      const row = segU + 1;
      for (let iv = 0; iv < segV; iv++) {
        for (let iu = 0; iu < segU; iu++) {
          const a = iv * row + iu;
          const b = a + 1;
          const c = (iv + 1) * row + iu;
          const d = c + 1;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const shirtMesh = new THREE.SkinnedMesh(geo, matUniformTorso);
      shirtMesh.castShadow = true;
      shirtMesh.receiveShadow = true;
      shirtMesh.frustumCulled = false;
      shirtMesh.bind(baseSkeleton, new THREE.Matrix4());
      techHumanRoot.add(shirtMesh);

      // 3D Sculpted Folded Collar + White Inner Tee Trim + Physical 3D Pocket Flaps + Buttons (skinned to Spine2/Neck)
      const trimGeoPositions = [];
      const trimIndices = [];
      const trimSkinIdx = [];
      const trimSkinWt = [];
      let vOff = 0;
      function appendStaticRiggedGeo(subGeo, boneNamePrimary, boneNameSecondary, blendW) {
        const g = subGeo.index ? subGeo.toNonIndexed() : subGeo;
        const pos = g.attributes.position;
        const i1 = boneIdx[boneNamePrimary];
        const i2 = boneIdx[boneNameSecondary];
        for (let i = 0; i < pos.count; i++) {
          trimGeoPositions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          trimSkinIdx.push(i1, i2, 0, 0);
          trimSkinWt.push(1 - blendW, blendW, 0, 0);
          trimIndices.push(vOff++);
        }
        if (g !== subGeo) g.dispose();
        subGeo.dispose();
      }

      // Inner throat base skin cylinder inside open front V-collar (no white undershirt)
      const innerTeeGeo = new THREE.CylinderGeometry(0.062, 0.066, 0.044, 24, 1, false);
      innerTeeGeo.translate(0, 1.545, -0.008);
      const teeSkinMesh = new THREE.SkinnedMesh(innerTeeGeo.toNonIndexed(), matTechSkin);
      innerTeeGeo.dispose();
      const teeCount = teeSkinMesh.geometry.attributes.position.count;
      const tSI = new Uint16Array(teeCount * 4);
      const tSW = new Float32Array(teeCount * 4);
      for (let i = 0; i < teeCount; i++) {
        tSI[i * 4] = bNk; tSI[i * 4 + 1] = bS2;
        tSW[i * 4] = 0.65; tSW[i * 4 + 1] = 0.35;
      }
      teeSkinMesh.geometry.setAttribute('skinIndex', new THREE.BufferAttribute(tSI, 4));
      teeSkinMesh.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(tSW, 4));
      teeSkinMesh.frustumCulled = false;
      teeSkinMesh.bind(baseSkeleton, new THREE.Matrix4());
      techHumanRoot.add(teeSkinMesh);

      // Folded Shirt Collar Stand seated directly into raised anatomical shoulder/neck seam (y=1.574)
      const collarPts = [];
      for (let i = 0; i <= 26; i++) {
        const s = i / 26;
        const ang = THREE.MathUtils.lerp(Math.PI * 0.68, Math.PI * 2.32, s);
        collarPts.push(new THREE.Vector3(Math.cos(ang) * 0.078, 1.574 - Math.max(0, Math.sin(ang)) * 0.032, -0.011 + Math.sin(ang) * 0.074));
      }
      const collarTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(collarPts), 28, 0.013, 8, false);
      collarTube.translate(0, -1.574, 0);
      collarTube.scale(1.0, 1.25, 1.0);
      collarTube.translate(0, 1.574, 0);
      appendStaticRiggedGeo(collarTube, 'Neck', 'Spine2', 0.35);

      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(new RoundedBoxGeometry(0.048, 0.04, 0.008, 2, 0.003));
        const lg = lapel.geometry;
        lg.rotateZ(side * -0.44);
        lg.rotateY(side * -0.26);
        lg.rotateX(0.32);
        lg.translate(side * 0.048, 1.538, 0.054);
        appendStaticRiggedGeo(lg, 'Spine2', 'Neck', 0.25);

        // 3D Beveled Chest Pocket Flap + 3D Pleated Pocket Body tucked flush onto anatomical pectoral contour
        const flap = new RoundedBoxGeometry(0.078, 0.028, 0.012, 2, 0.003);
        flap.rotateY(side * 0.26);
        flap.rotateX(-0.08);
        flap.translate(side * 0.088, 1.35, 0.116);
        appendStaticRiggedGeo(flap, 'Spine2', 'Spine1', 0.2);

        const pocketBody = new RoundedBoxGeometry(0.072, 0.076, 0.007, 2, 0.002);
        pocketBody.rotateY(side * 0.26);
        pocketBody.rotateX(-0.04);
        pocketBody.translate(side * 0.088, 1.304, 0.118);
        appendStaticRiggedGeo(pocketBody, 'Spine2', 'Spine1', 0.25);

        const pocketBtn = new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 10);
        pocketBtn.rotateX(Math.PI / 2);
        pocketBtn.rotateY(side * 0.26);
        pocketBtn.translate(side * 0.088, 1.344, 0.123);
        appendStaticRiggedGeo(pocketBtn, 'Spine2', 'Spine1', 0.2);
      }

      // Clipped Chrome Non-Contact Voltage Tester Pen peeking out of Left Chest Pocket (attached to Spine2 bone)
      const spine2Bone = boneByName.Spine2;
      const chestGearHolder = new THREE.Group();
      chestGearHolder.applyMatrix4(spine2Bone.matrixWorld.clone().invert());
      spine2Bone.add(chestGearHolder);
      const penCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.036, 10), matBrandBlue);
      penCap.position.set(0.064, 1.366, 0.123);
      penCap.rotation.z = -0.08;
      chestGearHolder.add(penCap);
      const penClip = new THREE.Mesh(roundedBox(0.0035, 0.028, 0.004, 2, 0.001), matChrome);
      penClip.position.set(0.064, 1.356, 0.128);
      penClip.rotation.z = -0.08;
      chestGearHolder.add(penClip);

      // 4 Physical 3D Shirt Placket Buttons down center front chest
      const btnZFwdMap = { 1.46: 0.112, 1.36: 0.128, 1.25: 0.132, 1.14: 0.135 };
      for (const by of [1.46, 1.36, 1.25, 1.14]) {
        const btn = new THREE.CylinderGeometry(0.0078, 0.0078, 0.005, 12);
        btn.rotateX(Math.PI / 2);
        const zFwd = btnZFwdMap[by];
        btn.translate(0, by, zFwd);
        appendStaticRiggedGeo(btn, by > 1.3 ? 'Spine2' : 'Spine1', 'Spine', 0.18);
      }

      const trimGeo = new THREE.BufferGeometry();
      trimGeo.setAttribute('position', new THREE.Float32BufferAttribute(trimGeoPositions, 3));
      trimGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(trimSkinIdx, 4));
      trimGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(trimSkinWt, 4));
      trimGeo.setIndex(trimIndices);
      trimGeo.computeVertexNormals();
      const trimMesh = new THREE.SkinnedMesh(trimGeo, matUniformNavy);
      trimMesh.castShadow = true;
      trimMesh.frustumCulled = false;
      trimMesh.bind(baseSkeleton, new THREE.Matrix4());
      techHumanRoot.add(trimMesh);

      // Rolled Short Sleeves + Muscular Bare Forearms on Both Arms!
      for (const side of [-1, 1]) {
        const prefix = side > 0 ? 'Left' : 'Right';
        const pArm = getBoneBindPos(prefix + 'Arm');
        const pFore = getBoneBindPos(prefix + 'ForeArm');
        const pHand = getBoneBindPos(prefix + 'Hand');
        const armDir = pFore.clone().sub(pArm).normalize();
        const foreDir = pHand.clone().sub(pFore).normalize();
        const armLen = pFore.distanceTo(pArm);
        const foreLen = pHand.distanceTo(pFore);

        // Helper to loft tube along 3D skeletal path with elliptical anatomical radii
        function buildSkinnedLoftedTube(samples, segR, material, boneAssignFn) {
          const pos = [], uvsArr = [], idx = [], sIdx = [], sWt = [];
          const upRef = new THREE.Vector3(0, 0, 1);
          for (let i = 0; i < samples.length; i++) {
            const sp = samples[i];
            const tangent = sp.tangent;
            const binorm = new THREE.Vector3().crossVectors(tangent, upRef).normalize();
            const norm = new THREE.Vector3().crossVectors(binorm, tangent).normalize();
            const [bi, bw] = boneAssignFn(sp);
            for (let j = 0; j <= segR; j++) {
              const a = (j / segR) * Math.PI * 2;
              const px = sp.pos.x + binorm.x * Math.cos(a) * sp.rx + norm.x * Math.sin(a) * sp.rz;
              const py = sp.pos.y + binorm.y * Math.cos(a) * sp.rx + norm.y * Math.sin(a) * sp.rz;
              const pz = sp.pos.z + binorm.z * Math.cos(a) * sp.rx + norm.z * Math.sin(a) * sp.rz;
              pos.push(px, py, pz);
              uvsArr.push(j / segR, i / (samples.length - 1));
              sIdx.push(bi[0], bi[1], bi[2], bi[3]);
              sWt.push(bw[0], bw[1], bw[2], bw[3]);
            }
          }
          const stride = segR + 1;
          for (let i = 0; i < samples.length - 1; i++) {
            for (let j = 0; j < segR; j++) {
              const a = i * stride + j;
              const b = a + 1;
              const c = (i + 1) * stride + j;
              const d = c + 1;
              idx.push(a, c, b, b, c, d);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uvsArr, 2));
          g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
          g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWt, 4));
          g.setIndex(idx);
          g.computeVertexNormals();
          const m = new THREE.SkinnedMesh(g, material);
          m.castShadow = true;
          m.receiveShadow = true;
          m.frustumCulled = false;
          m.bind(baseSkeleton, new THREE.Matrix4());
          techHumanRoot.add(m);
        }

        const iS2 = boneIdx.Spine2, iSh = boneIdx[prefix + 'Shoulder'], iArm = boneIdx[prefix + 'Arm'];
        const iFore = boneIdx[prefix + 'ForeArm'], iHand = boneIdx[prefix + 'Hand'];

        // A. Tailored Short Sleeve nestled seamlessly under torso shoulder slope (zero gap, zero boxy shoulder pad!)
        const sleeveSteps = [
          { t: -0.1, pos: new THREE.Vector3(side * 0.102, 1.484, -0.034), tan: armDir.clone(), rx: 0.058, rz: 0.064 },
          { t: 0.04, pos: new THREE.Vector3(side * 0.156, 1.478, -0.037), tan: armDir.clone(), rx: 0.059, rz: 0.065 },
          { t: 0.18, pos: pArm.clone().addScaledVector(armDir, 0.18 * armLen), tan: armDir.clone(), rx: 0.059, rz: 0.063 },
          { t: 0.42, pos: pArm.clone().addScaledVector(armDir, 0.42 * armLen), tan: armDir.clone(), rx: 0.057, rz: 0.06 },
          { t: 0.54, pos: pArm.clone().addScaledVector(armDir, 0.54 * armLen), tan: armDir.clone(), rx: 0.062, rz: 0.064 },
          { t: 0.58, pos: pArm.clone().addScaledVector(armDir, 0.58 * armLen), tan: armDir.clone(), rx: 0.06, rz: 0.062 },
          { t: 0.565, pos: pArm.clone().addScaledVector(armDir, 0.565 * armLen), tan: armDir.clone(), rx: 0.042, rz: 0.043 },
        ];
        const sleeveSamples = sleeveSteps.map((s) => ({
          t: s.t,
          pos: s.pos,
          tangent: s.tan,
          rx: s.rx,
          rz: s.rz,
        }));
        buildSkinnedLoftedTube(sleeveSamples, 24, matUniformNavy, (sp) => {
          if (sp.t < 0.0) return [[iS2, iSh, 0, 0], [0.85, 0.15, 0, 0]];
          if (sp.t < 0.12) return [[iArm, iSh, iS2, 0], [0.42, 0.34, 0.24, 0]];
          return [[iArm, iSh, 0, 0], [0.95, 0.05, 0, 0]];
        });

        // B. Sculpted Muscular Bare Arm & Wrist (smooth Bezier elbow fillet + slim oval wrist tucked snugly under glove cuff)
        const armSkinSamples = [];
        const ptsCount = 28;
        const pElbowIn = pArm.clone().addScaledVector(armDir, 0.85 * armLen);
        const pElbowOut = pFore.clone().addScaledVector(foreDir, 0.15 * foreLen);
        for (let k = 0; k <= ptsCount; k++) {
          const u = k / ptsCount; // 0..0.34 bicep; 0.34..0.52 elbow fillet; 0.52..1.00 forearm into cuff
          let pos, tan, rx, rz, armW, foreW, handW;
          if (u <= 0.34) {
            const f = THREE.MathUtils.lerp(0.48, 0.85, u / 0.34);
            pos = pArm.clone().addScaledVector(armDir, f * armLen);
            tan = armDir.clone();
            const bf = THREE.MathUtils.clamp((f - 0.54) / 0.31, 0, 1);
            const tuckScale = f < 0.59 ? THREE.MathUtils.lerp(0.80, 1.0, THREE.MathUtils.clamp((f - 0.48) / 0.11, 0, 1)) : 1.0;
            rx = THREE.MathUtils.lerp(0.0435, 0.041, bf) * tuckScale;
            rz = THREE.MathUtils.lerp(0.044, 0.040, bf) * tuckScale;
            armW = 1; foreW = 0; handW = 0;
          } else if (u < 0.52) {
            const e = (u - 0.34) / 0.18;
            const omt = 1 - e;
            pos = pElbowIn.clone().multiplyScalar(omt * omt)
              .addScaledVector(pFore, 2 * omt * e)
              .addScaledVector(pElbowOut, e * e);
            tan = pFore.clone().sub(pElbowIn).multiplyScalar(2 * omt)
              .addScaledVector(pElbowOut.clone().sub(pFore), 2 * e).normalize();
            const elbowSwell = Math.sin(e * Math.PI) * 0.007;
            rx = THREE.MathUtils.lerp(0.041, 0.04, e) + elbowSwell;
            rz = THREE.MathUtils.lerp(0.04, 0.041, e) + elbowSwell * 0.85;
            const smoothE = e * e * (3 - 2 * e);
            armW = 1 - smoothE; foreW = smoothE; handW = 0;
          } else {
            const f = THREE.MathUtils.lerp(0.15, 0.985, (u - 0.52) / 0.48);
            pos = pFore.clone().addScaledVector(foreDir, f * foreLen);
            tan = foreDir.clone();
            // Anatomical forearm taper -> balanced oval wrist rx=0.0215, rz=0.0285 entering glove cuff without hourglass pinch
            const muscleBulge = Math.sin(Math.min(1, f * 1.05) * Math.PI) * 0.007 * Math.max(0, 1 - f * 0.8);
            const taper = Math.pow(f, 0.92);
            rx = THREE.MathUtils.lerp(0.041, 0.0215, taper) + muscleBulge;
            rz = THREE.MathUtils.lerp(0.041, 0.0285, taper) + muscleBulge * 0.8;
            armW = 0;
            handW = THREE.MathUtils.clamp((f - 0.72) / 0.265, 0, 1) * 0.35;
            foreW = 1 - handW;
          }
          armSkinSamples.push({ pos, tangent: tan, rx, rz, armW, foreW, handW });
        }
        buildSkinnedLoftedTube(armSkinSamples, 24, matTechSkin, (sp) => [[iArm, iFore, iHand, 0], [sp.armW, sp.foreW, sp.handW, 0]]);
      }

      // Contoured 3D Side Cargo Pockets + Beveled Pocket Flaps tucked flush onto outer thighs & Hip Utility Tool Holster + Wristwatch
      for (const side of [-1, 1]) {
        const legBone = boneByName[side > 0 ? 'LeftUpLeg' : 'RightUpLeg'];
        const thighHolder = new THREE.Group();
        thighHolder.applyMatrix4(legBone.matrixWorld.clone().invert());
        legBone.add(thighHolder);
        const legPos = getBoneBindPos(side > 0 ? 'LeftUpLeg' : 'RightUpLeg');
        const cargoGeos = [
          placeGeo(roundedBox(0.018, 0.145, 0.102, 2, 0.005), legPos.x + side * 0.069, 0.72, 0.006, 0, 0, side * 0.055),
          placeGeo(roundedBox(0.022, 0.036, 0.108, 2, 0.004), legPos.x + side * 0.073, 0.782, 0.006, 0, 0, side * 0.055),
        ];
        const cargoPocket = new THREE.Mesh(mergeStaticGeometries(cargoGeos), matCargoPocket);
        cargoPocket.castShadow = true;
        thighHolder.add(cargoPocket);
      }

      // Rugged Technician Digital Wristwatch on Left Wrist (parented cleanly to LeftForeArm)
      const leftForeBone = boneByName.LeftForeArm;
      if (leftForeBone) {
        const watchHolder = new THREE.Group();
        watchHolder.applyMatrix4(leftForeBone.matrixWorld.clone().invert());
        leftForeBone.add(watchHolder);
        const pF = getBoneBindPos('LeftForeArm');
        const pH = getBoneBindPos('LeftHand');
        const wristPos = pF.clone().lerp(pH, 0.86);
        const foreDir = pH.clone().sub(pF).normalize();
        const watchQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), foreDir);
        const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0285, 0.0285, 0.016, 16), matCharcoalRubber);
        watchBand.position.copy(wristPos);
        watchBand.quaternion.copy(watchQuat);
        watchHolder.add(watchBand);
        const watchBezel = new THREE.Mesh(roundedBox(0.026, 0.010, 0.030, 2, 0.003), matDarkAluminum);
        watchBezel.position.copy(wristPos).add(new THREE.Vector3(0.006, 0.012, 0.022));
        watchBezel.quaternion.copy(watchQuat);
        watchHolder.add(watchBezel);
      }

      const hipsBone = boneByName.Hips;
      const hipHolster = new THREE.Group();
      hipHolster.applyMatrix4(hipsBone.matrixWorld.clone().invert());
      hipsBone.add(hipHolster);
      const pouchGeos = [
        placeGeo(roundedBox(0.048, 0.115, 0.085, 2, 0.008), -0.184, 0.96, 0.02),
        placeGeo(roundedBox(0.024, 0.055, 0.046, 2, 0.004), -0.172, 1.022, 0.02),
        // Black PVC electrical tape roll clipped on hip
        placeGeo(new THREE.TorusGeometry(0.022, 0.008, 8, 16), -0.188, 0.92, -0.038, 0, Math.PI / 2, 0),
      ];
      const pouchBody = new THREE.Mesh(mergeStaticGeometries(pouchGeos), matCharcoalRubber);
      pouchBody.castShadow = true;
      hipHolster.add(pouchBody);
      for (const [pz, mat] of [[-0.014, matHolsterYellow], [0.018, matHolsterRed]]) {
        const toolTip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.075, 10), mat);
        toolTip.position.set(-0.186, 1.03, 0.02 + pz);
        hipHolster.add(toolTip);
      }
    }

    buildSkinnedUniformShirt();

    // Keep the stitched baseball cap and visor attached to the head bone.
    (function buildHeadwear() {
      const headBone = boneByName.Head;
      const holder = new THREE.Group();
      holder.applyMatrix4(headBone.matrixWorld.clone().invert());
      headBone.add(holder);

      // 6-Panel Baseball Cap Crown sculpted snugly over forehead + crown
      const crownRadius = 0.095;
      const crownHem = Math.PI * 0.54;
      const capCrown = new THREE.Mesh(
        new THREE.SphereGeometry(crownRadius, 28, 18, 0, Math.PI * 2, 0, crownHem),
        matUniformNavy
      );
      capCrown.scale.set(0.96, 1.04, 1.18);
      capCrown.position.set(0, 1.751, 0.024);
      capCrown.rotation.x = -0.14;
      capCrown.castShadow = true;
      holder.add(capCrown);
      capCrown.updateMatrix();

      // The folded inner band bridges the crown hem and the head.
      const hemRadius = crownRadius * Math.sin(crownHem);
      const hemHeight = crownRadius * Math.cos(crownHem);
      const band = new THREE.Mesh(new THREE.LatheGeometry([
        new THREE.Vector2(hemRadius - 0.019, hemHeight - 0.004),
        new THREE.Vector2(hemRadius - 0.0025, hemHeight - 0.004),
        new THREE.Vector2(hemRadius, hemHeight),
        new THREE.Vector2(hemRadius - 0.0004, hemHeight + 0.002),
      ], 28), matCapBand);
      band.applyMatrix4(capCrown.matrix);
      holder.add(band);

      function crownPoint(angle, polar, radius) {
        const ring = radius * Math.sin(polar);
        return new THREE.Vector3(ring * Math.sin(angle), radius * Math.cos(polar), ring * Math.cos(angle))
          .applyMatrix4(capCrown.matrix);
      }

      const capThreadGeos = [];
      function addCapStitch(points, radius) {
        const path = new THREE.CatmullRomCurve3(points);
        capThreadGeos.push(new THREE.TubeGeometry(path, points.length * 2, radius, 4, false));
      }

      // Crown seams follow the fabric panels from the top button to the hem.
      const topButton = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), matUniformNavy);
      topButton.scale.set(1, 0.45, 1);
      topButton.position.copy(crownPoint(0, 0, 0.096));
      holder.add(topButton);

      for (let panel = 0; panel < 6; panel++) {
        const angle = (panel + 0.5) * Math.PI / 3;
        const points = Array.from({ length: 13 }, (_, i) =>
          crownPoint(angle, THREE.MathUtils.lerp(0.11, Math.PI * 0.533, i / 12), 0.0955));
        addCapStitch(points, 0.00065);
      }
      const eyeletGeo = new THREE.TorusGeometry(0.0032, 0.0009, 6, 12);
      const tmpEyeletMat = new THREE.Matrix4();
      const tmpEyeletQuat = new THREE.Quaternion();
      const tmpEyeletScale = new THREE.Vector3(1, 1, 1);
      for (const angle of [-2.15, -1.15, 1.15, 2.15]) {
        const polar = Math.PI * 0.36;
        const pos = crownPoint(angle, polar, 0.0958);
        const normal = crownPoint(angle, polar, 0.106).sub(pos).normalize();
        tmpEyeletQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        tmpEyeletMat.compose(pos, tmpEyeletQuat, tmpEyeletScale);
        const g = eyeletGeo.clone();
        g.applyMatrix4(tmpEyeletMat);
        capThreadGeos.push(g);
      }
      eyeletGeo.dispose();

      // Stitched Front Crown Panel with Crisp Minh Nhat MN Logo hugging curved spherical cap crown flush
      const capFrontEmblem = new THREE.Mesh(
        new THREE.SphereGeometry(0.0968, 18, 12, Math.PI * 0.5 - 0.44, 0.88, 0.46, 0.62),
        matCapEmblem
      );
      capFrontEmblem.scale.set(0.962, 1.042, 1.182);
      capFrontEmblem.position.set(0, 1.751, 0.024);
      capFrontEmblem.rotation.x = -0.14;
      holder.add(capFrontEmblem);

      // The brim starts at the crown, then arches across the width as it extends.
      const visorSegU = 36, visorSegV = 10;
      const visorThickness = 0.0032;
      const vPos = [], vIdx = [], vUv = [];
      const crownArc = 1.10;
      // Half of the rounded, D-shaped front edge, from the nose back to the temple.
      const frontEdge = new THREE.CubicBezierCurve(
        new THREE.Vector2(0, 0.205),
        new THREE.Vector2(0.044, 0.205),
        new THREE.Vector2(0.099, 0.161),
        new THREE.Vector2(0.082, 0.082),
      );
      function visorPoint(u, reach) {
        const lateral = u * 2 - 1;
        const side = Math.abs(lateral);
        const angle = crownArc * lateral;
        const root = crownPoint(angle, Math.PI * 0.52, 0.093);
        const edge = frontEdge.getPoint(side);
        const extension = edge.y - root.z;
        const crosswise = Math.sin(Math.abs(angle)) / Math.sin(crownArc);
        const curl = 0.044 * crosswise ** 1.7 * reach ** 1.27 *
          THREE.MathUtils.smoothstep(extension, 0.009, 0.052);
        const slope = 0.010 * (extension * reach / 0.076) ** 1.65;
        return new THREE.Vector3(
          THREE.MathUtils.lerp(root.x, Math.sign(lateral) * edge.x, reach),
          root.y - slope - curl,
          root.z + extension * reach,
        );
      }
      for (let iv = 0; iv <= visorSegV; iv++) {
        const reach = iv / visorSegV;
        for (let iu = 0; iu <= visorSegU; iu++) {
          const u = iu / visorSegU;
          const point = visorPoint(u, reach);
          vPos.push(point.x, point.y, point.z);
          vUv.push(u, reach);
        }
      }

      const vStride = visorSegU + 1;
      const surfaceSize = vPos.length / 3;
      for (let i = 0; i < surfaceSize * 3; i += 3) {
        vPos.push(vPos[i], vPos[i + 1] - visorThickness, vPos[i + 2]);
      }
      vUv.push(...vUv);
      for (let iv = 0; iv < visorSegV; iv++) {
        for (let iu = 0; iu < visorSegU; iu++) {
          const a = iv * vStride + iu, b = a + 1, c = (iv + 1) * vStride + iu, d = c + 1;
          vIdx.push(a, c, b, b, c, d);
          vIdx.push(a + surfaceSize, b + surfaceSize, c + surfaceSize,
            b + surfaceSize, d + surfaceSize, c + surfaceSize);
        }
      }
      // Join both faces around the perimeter so the bound edge is visible from below.
      function closeVisorEdge(a, b) {
        vIdx.push(b, a, a + surfaceSize, b, a + surfaceSize, b + surfaceSize);
      }
      const frontRow = visorSegV * vStride;
      for (let iu = 0; iu < visorSegU; iu++) {
        closeVisorEdge(iu + 1, iu);
        closeVisorEdge(frontRow + iu, frontRow + iu + 1);
      }
      for (let iv = 0; iv < visorSegV; iv++) {
        const row = iv * vStride;
        closeVisorEdge(row, row + vStride);
        closeVisorEdge(row + vStride + visorSegU, row + visorSegU);
      }

      const visorGeo = new THREE.BufferGeometry();
      visorGeo.setAttribute('position', new THREE.Float32BufferAttribute(vPos, 3));
      visorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vUv, 2));
      visorGeo.setIndex(vIdx);
      visorGeo.computeVertexNormals();
      const visorMesh = new THREE.Mesh(visorGeo, matCapVisor);
      visorMesh.castShadow = true;
      visorMesh.receiveShadow = true;
      holder.add(visorMesh);
      for (const reach of [0.75, 0.84, 0.93]) {
        const points = Array.from({ length: 33 }, (_, i) => {
          const point = visorPoint(THREE.MathUtils.lerp(0.075, 0.925, i / 32), reach);
          point.y += 0.0007;
          return point;
        });
        addCapStitch(points, 0.00045);
      }
      holder.add(new THREE.Mesh(mergePosNormGeometries(capThreadGeos), matCapThread));

      // Cap Rear Adjustment Strap + Brushed Brass Slide Buckle at back hem (angle = PI, visible from rear/3-quarter angles!)
      const rearBackPt = crownPoint(Math.PI, Math.PI * 0.51, 0.0958);
      const rearStrap = new THREE.Mesh(roundedBox(0.044, 0.011, 0.005, 2, 0.002), matUniformNavy);
      rearStrap.position.set(rearBackPt.x, rearBackPt.y + 0.002, rearBackPt.z - 0.002);
      rearStrap.rotation.x = 0.16;
      holder.add(rearStrap);
      const rearBuckle = new THREE.Mesh(roundedBox(0.012, 0.014, 0.006, 2, 0.002), matBrass);
      rearBuckle.position.set(rearBackPt.x + 0.006, rearBackPt.y + 0.002, rearBackPt.z - 0.003);
      rearBuckle.rotation.x = 0.16;
      holder.add(rearBuckle);
    })();
    })(baseTechRoot, templateSkeleton);

    // Clone the bind-pose template twice BEFORE posing tech #1 so all 3 rigs share every geometry & material.
    const washerTechRoot = cloneSkinnedRoot(baseTechRoot);
    const fridgeTechRoot = cloneSkinnedRoot(baseTechRoot);
    const acTechRoot = baseTechRoot;

    function createTechnicianRig(techHumanRoot, appliance, initPos, initYaw) {
      const rigGroup = new THREE.Group();
      rigGroup.position.set(initPos[0], initPos[1], initPos[2]);
      rigGroup.rotation.y = initYaw;
      rigGroup.userData.appliance = appliance;
      stageRoot.add(rigGroup);

      loadedRoots.add(techHumanRoot);
      techHumanRoot.updateMatrixWorld(true);

      let baseSkeleton = null;
      let footwearMesh = null;
      techHumanRoot.traverse((obj) => {
        if (obj.isSkinnedMesh && !baseSkeleton && obj.name === 'Wolf3D_Outfit_Bottom') {
          baseSkeleton = obj.skeleton;
        }
        if (obj.name === 'Wolf3D_Outfit_Footwear') footwearMesh = obj;
      });
      const boneByName = {};
      baseSkeleton.bones.forEach((b) => {
        boneByName[b.name] = b;
      });

      // Save Rest-Pose Quaternions + Precompute Clean 2-Bone Analytical IK Snapshots for Smooth 60fps Slerping!
      const POSE_BONES = [
        'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
        'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
        'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
        'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
        'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
      ];
      for (const side of ['Left', 'Right']) {
        for (const f of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
          for (const s of ['1', '2', '3']) POSE_BONES.push(`${side}Hand${f}${s}`);
        }
      }
      const restQuats = {};
      const restHipsPos = boneByName.Hips.position.clone();
      const headForward = new THREE.Vector3(0, 0, 1)
        .transformDirection(techHumanRoot.matrixWorld)
        .transformDirection(boneByName.Head.matrixWorld.clone().invert());
      POSE_BONES.forEach((bn) => {
        if (boneByName[bn]) restQuats[bn] = boneByName[bn].quaternion.clone();
      });

      function swingBoneDirWorld(bone, fromDirRig, toDirRig) {
        const f = fromDirRig.clone().normalize();
        const t = toDirRig.clone().normalize();
        if (f.distanceToSquared(t) < 1e-6) return;
        const qDelta = new THREE.Quaternion().setFromUnitVectors(f, t);
        const parentWq = new THREE.Quaternion();
        bone.parent.getWorldQuaternion(parentWq);
        const rootWqInv = new THREE.Quaternion();
        techHumanRoot.getWorldQuaternion(rootWqInv).invert();
        const localParentWq = rootWqInv.clone().multiply(parentWq);
        const boneCharWq = new THREE.Quaternion();
        bone.getWorldQuaternion(boneCharWq);
        boneCharWq.premultiply(rootWqInv);
        bone.quaternion.copy(localParentWq.invert().multiply(qDelta).multiply(boneCharWq));
      }

      function getRigLocalPos(obj) {
        techHumanRoot.updateMatrixWorld(true);
        return techHumanRoot.worldToLocal(obj.getWorldPosition(new THREE.Vector3()));
      }

      function solveTwoBoneRigIK(rootName, midName, endName, targetPos, polePos) {
        const bRoot = boneByName[rootName], bMid = boneByName[midName], bEnd = boneByName[endName];
        const A = getRigLocalPos(bRoot), B = getRigLocalPos(bMid), C = getRigLocalPos(bEnd);
        const l1 = B.distanceTo(A);
        const l2 = C.distanceTo(B);
        const toT = targetPos.clone().sub(A);
        const d = THREE.MathUtils.clamp(toT.length(), 0.08, (l1 + l2) * 0.992);
        const dirT = toT.normalize();
        const cosAlpha = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
        const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
        const poleProj = polePos.clone().sub(A).addScaledVector(dirT, -polePos.clone().sub(A).dot(dirT));
        if (poleProj.lengthSq() < 1e-5) poleProj.set(0, 0, -1);
        poleProj.normalize();
        const desiredUpper = dirT.clone().multiplyScalar(cosAlpha).addScaledVector(poleProj, sinAlpha);
        swingBoneDirWorld(bRoot, B.clone().sub(A), desiredUpper);
        const B2 = getRigLocalPos(bMid), C2 = getRigLocalPos(bEnd);
        swingBoneDirWorld(bMid, C2.clone().sub(B2), targetPos.clone().sub(B2));
      }

      function curlRigFingers(side, amount, flexion) {
        const sign = side === 'Right' ? 1 : -1;
        for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
          for (let seg = 1; seg <= 3; seg++) {
            const b = boneByName[`${side}Hand${f}${seg}`];
            if (b) b.rotateX(flexion?.[f]?.[seg - 1] ?? amount * (seg === 1 ? 0.68 : (seg === 2 ? 0.92 : 0.64)));
          }
        }
        const t1 = boneByName[`${side}HandThumb1`];
        const t2 = boneByName[`${side}HandThumb2`];
        const t3 = boneByName[`${side}HandThumb3`];
        if (t1) {
          t1.rotateZ(sign * amount * 0.50);
          t1.rotateX(flexion?.Thumb?.[0] ?? amount * 0.36);
        }
        if (t2) {
          t2.rotateZ(-sign * amount * 0.14);
          t2.rotateX(flexion?.Thumb?.[1] ?? amount * 0.38);
        }
        if (t3) t3.rotateX(flexion?.Thumb?.[2] ?? amount * 0.28);
      }

      const restFootCharQ = {
        Left: boneByName.LeftFoot.getWorldQuaternion(new THREE.Quaternion()),
        Right: boneByName.RightFoot.getWorldQuaternion(new THREE.Quaternion()),
      };
      const ankleToSoleY = (() => {
        if (!footwearMesh) return 0.112;
        const pAttr = footwearMesh.geometry.attributes.position;
        let minY = 9;
        for (let i = 0; i < pAttr.count; i++) {
          const y = pAttr.getY(i);
          if (y < minY) minY = y;
        }
        return boneByName.LeftFoot.getWorldPosition(new THREE.Vector3()).y - minY;
      })();

      function setBoneCharQuat(bone, charTargetQ) {
        techHumanRoot.updateMatrixWorld(true);
        const rootWqInv = techHumanRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
        const parentWq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        const localParentCharQ = rootWqInv.clone().multiply(parentWq);
        bone.quaternion.copy(localParentCharQ.invert().multiply(charTargetQ));
      }

      function applyBoneCharDelta(bone, qDeltaChar) {
        techHumanRoot.updateMatrixWorld(true);
        const rootInv = techHumanRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
        const pWq = new THREE.Quaternion();
        bone.parent.getWorldQuaternion(pWq);
        const pCharQ = rootInv.clone().multiply(pWq);
        const bWq = new THREE.Quaternion();
        bone.getWorldQuaternion(bWq);
        const bCharQ = rootInv.clone().multiply(bWq);
        bone.quaternion.copy(pCharQ.invert().multiply(qDeltaChar).multiply(bCharQ));
      }

      function makeFrameDelta(a1, a2, b1, b2) {
        const u1 = a1.clone().normalize();
        const u2p = a2.clone().addScaledVector(u1, -a2.dot(u1));
        if (u2p.lengthSq() < 1e-6) return new THREE.Quaternion().setFromUnitVectors(u1, b1.clone().normalize());
        u2p.normalize();
        const u3 = new THREE.Vector3().crossVectors(u1, u2p).normalize();

        const v1 = b1.clone().normalize();
        let v2p = b2.clone().addScaledVector(v1, -b2.dot(v1));
        if (v2p.lengthSq() < 1e-6) {
          const fb = Math.abs(v1.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, -1);
          v2p = fb.addScaledVector(v1, -fb.dot(v1));
        }
        v2p.normalize();
        const v3 = new THREE.Vector3().crossVectors(v1, v2p).normalize();

        const mCur = new THREE.Matrix4().makeBasis(u1, u2p, u3);
        const mTgt = new THREE.Matrix4().makeBasis(v1, v2p, v3);
        return new THREE.Quaternion().setFromRotationMatrix(mTgt.multiply(mCur.transpose()));
      }

      function orientHandWithForearmTwist(side, curAxis1, curAxis2Opt, tgtAxis1, tgtAxis2) {
        const foreBone = boneByName[`${side}ForeArm`];
        const handBone = boneByName[`${side}Hand`];
        const midBone = boneByName[`${side}HandMiddle1`];
        techHumanRoot.updateMatrixWorld(true);
        const rootInv = techHumanRoot.getWorldQuaternion(new THREE.Quaternion()).invert();
        const getHandBackCur = () => {
          const hwq = new THREE.Quaternion();
          handBone.getWorldQuaternion(hwq);
          return new THREE.Vector3(0, 0, -1).applyQuaternion(rootInv.clone().multiply(hwq));
        };
        const curA2 = curAxis2Opt ? curAxis2Opt.clone() : getHandBackCur();

        const qFull = makeFrameDelta(curAxis1, curA2, tgtAxis1, tgtAxis2);
        if (qFull.w < 0) qFull.set(-qFull.x, -qFull.y, -qFull.z, -qFull.w);

        const foreAxis = getRigLocalPos(handBone).sub(getRigLocalPos(foreBone));
        if (foreAxis.lengthSq() > 1e-5) {
          foreAxis.normalize();
          const proj = foreAxis.x * qFull.x + foreAxis.y * qFull.y + foreAxis.z * qFull.z;
          const qTwist = new THREE.Quaternion(foreAxis.x * proj, foreAxis.y * proj, foreAxis.z * proj, qFull.w);
          if (qTwist.lengthSq() > 1e-6) {
            qTwist.normalize();
            // Shift 90% of pronation/supination into ForeArm (radius/ulna), preventing unnatural wrist wringing
            const qFore = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), qTwist, 0.90);
            const axis1AfterFore = curAxis1.clone().applyQuaternion(qFore);
            const axis2AfterFore = curA2.clone().applyQuaternion(qFore);
            applyBoneCharDelta(foreBone, qFore);
            techHumanRoot.updateMatrixWorld(true);
            const qHand = makeFrameDelta(axis1AfterFore, axis2AfterFore, tgtAxis1, tgtAxis2);
            applyBoneCharDelta(handBone, qHand);
          } else {
            applyBoneCharDelta(handBone, qFull);
          }
        } else {
          applyBoneCharDelta(handBone, qFull);
        }

        // Anatomical wrist flexion/deviation guardrail (never allow ForeArm -> Middle1 bend beyond 34 deg)
        techHumanRoot.updateMatrixWorld(true);
        const pF = getRigLocalPos(foreBone);
        const pH = getRigLocalPos(handBone);
        const pM = getRigLocalPos(midBone);
        const vF = pH.clone().sub(pF).normalize();
        const vH = pM.clone().sub(pH).normalize();
        const bendRad = Math.acos(THREE.MathUtils.clamp(vF.dot(vH), -1, 1));
        const maxBendRad = THREE.MathUtils.degToRad(34);
        if (bendRad > maxBendRad) {
          const corrAxis = new THREE.Vector3().crossVectors(vH, vF);
          if (corrAxis.lengthSq() > 1e-6) {
            corrAxis.normalize();
            const qClamp = new THREE.Quaternion().setFromAxisAngle(corrAxis, bendRad - maxBendRad);
            applyBoneCharDelta(handBone, qClamp);
          }
        }
      }

      function poseReadingMeter({ base, tip, upFrom, upTo }) {
        const head = boneByName.Head;
        const up = new THREE.Vector3(0, 1, 0);
        // Moving the hand shifts the screen, and tilting the head shifts the eyes.
        // Recompute both targets while baking the pose.
        for (let pass = 0; pass < 4; pass++) {
          const screen = getRigLocalPos(base);
          const eyes = getRigLocalPos(boneByName.LeftEye).lerp(getRigLocalPos(boneByName.RightEye), 0.5);
          const screenNormal = getRigLocalPos(tip).sub(screen);
          const screenUp = getRigLocalPos(upTo).sub(getRigLocalPos(upFrom));
          orientHandWithForearmTwist('Left', screenNormal, screenUp, eyes.clone().sub(screen), up);

          const look = getRigLocalPos(base).sub(eyes);
          const facing = headForward.clone()
            .transformDirection(head.matrixWorld)
            .transformDirection(techHumanRoot.matrixWorld.clone().invert());
          swingBoneDirWorld(head, facing, look);
        }
      }

      function bakePose(spec) {
        const savedYaw = rigGroup.rotation.y;
        rigGroup.rotation.y = 0;
        techHumanRoot.updateMatrixWorld(true);

        POSE_BONES.forEach((bn) => {
          if (boneByName[bn]) boneByName[bn].quaternion.copy(restQuats[bn]);
        });
        boneByName.Hips.position.copy(restHipsPos).add(new THREE.Vector3(0, spec.hipDrop || -0.032, 0));
        boneByName.Spine.rotateX(spec.spinePitch || 0.04);
        boneByName.Spine1.rotateY(spec.spineYaw || 0);
        boneByName.Neck.rotateX(spec.headPitch ? spec.neckPitch || 0 : (spec.neckPitch || 0));
        boneByName.Head.rotateX(spec.headPitch || 0);
        boneByName.Head.rotateY(spec.headYaw || 0);

        solveTwoBoneRigIK('LeftUpLeg', 'LeftLeg', 'LeftFoot', spec.lFoot, spec.lLegPole || new THREE.Vector3(0.14, 0.55, 0.44));
        solveTwoBoneRigIK('RightUpLeg', 'RightLeg', 'RightFoot', spec.rFoot, spec.rLegPole || new THREE.Vector3(-0.14, 0.55, 0.44));
        const yawLQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spec.lFootYaw ?? 0.04);
        const pitchLQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spec.lFootPitch ?? 0);
        const yawRQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spec.rFootYaw ?? -0.04);
        const pitchRQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), spec.rFootPitch ?? 0);
        setBoneCharQuat(boneByName.LeftFoot, yawLQ.multiply(pitchLQ).multiply(restFootCharQ.Left));
        setBoneCharQuat(boneByName.RightFoot, yawRQ.multiply(pitchRQ).multiply(restFootCharQ.Right));
        if (spec.lToePitch && boneByName.LeftToeBase) boneByName.LeftToeBase.rotateX(spec.lToePitch);
        if (spec.rToePitch && boneByName.RightToeBase) boneByName.RightToeBase.rotateX(spec.rToePitch);

        solveTwoBoneRigIK('LeftArm', 'LeftForeArm', 'LeftHand', spec.lHand, spec.lPole);

        const defaultRBack = new THREE.Vector3(-0.60, 0.65, -0.45);
        const defaultLBack = new THREE.Vector3(0.60, 0.65, -0.45);
        const wrist = spec.rHand.clone();
        const { aimTool } = spec;
        const passes = aimTool?.contact || aimTool?.lookAt ? 7 : 1;
        let previousTip;
        for (let pass = 0; pass < passes; pass++) {
          for (const name of ['RightArm', 'RightForeArm', 'RightHand']) {
            boneByName[name].quaternion.copy(restQuats[name]);
          }
          solveTwoBoneRigIK('RightArm', 'RightForeArm', 'RightHand', wrist, spec.rPole);
          if (aimTool) {
            const tip = getRigLocalPos(aimTool.tip);
            const axis = tip.clone().sub(getRigLocalPos(aimTool.base));
            const up = aimTool.upFrom ? getRigLocalPos(aimTool.upTo).sub(getRigLocalPos(aimTool.upFrom)) : null;
            const direction = aimTool.lookAt
              ? aimTool.lookAt.clone().sub(pass === 0 ? tip : previousTip)
              : aimTool.dir;
            orientHandWithForearmTwist('Right', axis, up, direction, aimTool.upDir || aimTool.backDir || defaultRBack);
            if (passes > 1) previousTip = getRigLocalPos(aimTool.tip);
            if (aimTool.contact) wrist.add(aimTool.contact.clone().sub(previousTip));
          } else if (spec.rWristAim) {
            const axis = getRigLocalPos(boneByName.RightHandMiddle1).sub(getRigLocalPos(boneByName.RightHand));
            orientHandWithForearmTwist('Right', axis, null, spec.rWristAim, spec.rBackDir || defaultRBack);
          }
        }
        if (spec.readMeter) {
          poseReadingMeter(spec.readMeter);
        } else if (spec.lWristAim) {
          techHumanRoot.updateMatrixWorld(true);
          const curHandAxis = getRigLocalPos(boneByName.LeftHandMiddle1).sub(getRigLocalPos(boneByName.LeftHand));
          orientHandWithForearmTwist('Left', curHandAxis, null, spec.lWristAim, spec.lBackDir || defaultLBack);
        }
        curlRigFingers('Right', spec.rCurl ?? 0.92);
        curlRigFingers('Left', spec.lCurl ?? 0.35, spec.lFingerFlexion);

        const out = { hipPos: boneByName.Hips.position.clone(), quats: {} };
        POSE_BONES.forEach((bn) => {
          if (boneByName[bn]) out.quats[bn] = boneByName[bn].quaternion.clone();
        });
        rigGroup.rotation.y = savedYaw;
        return out;
      }

      function mountRig() {
        techHumanRoot.scale.setScalar(TECHNICIAN_SCALE);
        rigGroup.add(techHumanRoot);
      }

      function applyBakedPose(pose, k) {
        boneByName.Hips.position.lerp(pose.hipPos, k);
        for (const bn of POSE_BONES) {
          if (boneByName[bn] && pose.quats[bn]) {
            boneByName[bn].quaternion.slerp(pose.quats[bn], k);
          }
        }
      }

      function getShoeStats(refGroup = stageRoot) {
        const shoeStats = { leftMinY: 9, leftMaxY: -9, leftRefZ: [9, -9], rightMinY: 9, rightMaxY: -9, rightRefZ: [9, -9] };
        if (!footwearMesh || typeof footwearMesh.getVertexPosition !== 'function') return shoeStats;
        footwearMesh.skeleton.update();
        const posAttr = footwearMesh.geometry.attributes.position;
        const vTmp = new THREE.Vector3();
        const vRef = new THREE.Vector3();
        for (let i = 0; i < posAttr.count; i++) {
          const bindX = posAttr.getX(i);
          footwearMesh.getVertexPosition(i, vTmp).applyMatrix4(footwearMesh.matrixWorld);
          vRef.copy(vTmp);
          refGroup.worldToLocal(vRef);
          if (bindX >= 0) {
            if (vTmp.y < shoeStats.leftMinY) shoeStats.leftMinY = +vTmp.y.toFixed(3);
            if (vTmp.y > shoeStats.leftMaxY) shoeStats.leftMaxY = +vTmp.y.toFixed(3);
            if (vRef.z < shoeStats.leftRefZ[0]) shoeStats.leftRefZ[0] = +vRef.z.toFixed(3);
            if (vRef.z > shoeStats.leftRefZ[1]) shoeStats.leftRefZ[1] = +vRef.z.toFixed(3);
          } else {
            if (vTmp.y < shoeStats.rightMinY) shoeStats.rightMinY = +vTmp.y.toFixed(3);
            if (vTmp.y > shoeStats.rightMaxY) shoeStats.rightMaxY = +vTmp.y.toFixed(3);
            if (vRef.z < shoeStats.rightRefZ[0]) shoeStats.rightRefZ[0] = +vRef.z.toFixed(3);
            if (vRef.z > shoeStats.rightRefZ[1]) shoeStats.rightRefZ[1] = +vRef.z.toFixed(3);
          }
        }
        return shoeStats;
      }

      function getWristStats() {
        techHumanRoot.updateMatrixWorld(true);
        const res = {};
        for (const side of ['Left', 'Right']) {
          const foreBone = boneByName[`${side}ForeArm`];
          const handBone = boneByName[`${side}Hand`];
          const midBone = boneByName[`${side}HandMiddle1`];
          const pF = foreBone.getWorldPosition(new THREE.Vector3());
          const pH = handBone.getWorldPosition(new THREE.Vector3());
          const pM = midBone.getWorldPosition(new THREE.Vector3());
          const vFore = pH.clone().sub(pF).normalize();
          const vHand = pM.clone().sub(pH).normalize();
          const bendDeg = +(THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(vFore.dot(vHand), -1, 1)))).toFixed(1);
          const qRestInv = restQuats[`${side}Hand`].clone().invert();
          const qRel = qRestInv.multiply(handBone.quaternion);
          const devDeg = +(THREE.MathUtils.radToDeg(2 * Math.acos(THREE.MathUtils.clamp(Math.abs(qRel.w), 0, 1)))).toFixed(1);
          res[side.toLowerCase()] = { bendDeg, devDeg };
        }
        return res;
      }

      return {
        root: rigGroup,
        boneByName,
        footwearMesh,
        ankleToSoleY,
        rightHandBone: boneByName.RightHand,
        leftHandBone: boneByName.LeftHand,
        bakePose,
        mountRig,
        applyBakedPose,
        getShoeStats,
        getWristStats,
      };
    }

    // Reusable Handheld Tool Builders Mounted Inside Real Articulated 5-Finger Curled Hands
    function attachSprayerGun(rightHandBone) {
      const group = new THREE.Group();
      group.position.set(0.004, 0.074, 0.040);
      group.rotation.set(0.0, 0.0, -1.15);
      rightHandBone.add(group);
      const grip = new THREE.Mesh(roundedBox(0.036, 0.125, 0.030, 3, 0.009), matCharcoalRubber);
      grip.castShadow = true;
      group.add(grip);
      const hoseCoupling = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 10), matDarkAluminum);
      hoseCoupling.position.set(0, -0.068, 0);
      grip.add(hoseCoupling);
      const hosePort = new THREE.Object3D();
      hosePort.position.set(0, -0.079, 0);
      grip.add(hosePort);
      const trigger = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0045, 6, 14, Math.PI * 1.15), matDarkAluminum);
      trigger.rotation.z = Math.PI;
      trigger.position.set(-0.040, 0.018, 0.0);
      group.add(trigger);
      const mount = new THREE.Group();
      mount.position.set(-0.008, 0.048, 0.0);
      mount.rotation.set(0.14, 0, 0.88);
      group.add(mount);
      const brassCoupler = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.048, 12), matBrass);
      brassCoupler.position.y = 0.048;
      mount.add(brassCoupler);
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0105, 0.21, 12), matChrome);
      lance.position.y = 0.165;
      mount.add(lance);
      const nozzleHead = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.0115, 0.032, 12), matBrass);
      nozzleHead.position.y = 0.285;
      mount.add(nozzleHead);
      const nozzleOrifice = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0115, 0.018, 12), matChrome);
      nozzleOrifice.position.y = 0.308;
      mount.add(nozzleOrifice);
      const nozzleTip = new THREE.Object3D();
      nozzleTip.position.y = 0.312;
      mount.add(nozzleTip);
      return { group, hosePort, brassCoupler, nozzleTip };
    }

    // Fit each digit around the meter's sides while the palm supports its back.
    const CLAMP_METER_FLEXION = {
      Index: [0.098, 0.594, 0.405],
      Middle: [0.338, 0.604, 0.405],
      Ring: [0.428, 0.634, 0.445],
      Pinky: [0.318, 0.514, 0.465],
      Thumb: [0.615, 0.312, 0.070],
    };

    function attachClampMeter(leftHandBone, line1 = '12.4A', line2 = 'INVERTER 224V AC') {
      const group = new THREE.Group();
      group.position.set(-0.006, 0.090, 0.048);
      group.rotation.set(-0.08, 0.01, 1.24);
      leftHandBone.add(group);
      const lcdTex = makeClampDisplayTexture(line1, line2);
      const body = new THREE.Mesh(roundedBox(0.064, 0.155, 0.032, 2, 0.008), matClampYellow);
      body.castShadow = true;
      group.add(body);
      const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.036), new THREE.MeshBasicMaterial({ map: lcdTex }));
      lcd.position.set(0, 0.043, 0.0175);
      group.add(lcd);
      const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0075, 8, 16, Math.PI * 1.6), matCharcoalRubber);
      jaw.position.set(0, 0.095, 0);
      group.add(jaw);
      const bottomAnchor = new THREE.Object3D();
      bottomAnchor.position.set(0.012, -0.078, 0.006);
      group.add(bottomAnchor);
      const jawTip = new THREE.Object3D();
      jawTip.position.set(0, 0.11, 0);
      group.add(jawTip);
      const centerAnchor = new THREE.Object3D();
      centerAnchor.position.set(0, lcd.position.y, 0);
      group.add(centerAnchor);
      const screenTip = new THREE.Object3D();
      screenTip.position.set(0, lcd.position.y, 0.14);
      group.add(screenTip);
      return { group, bottomAnchor, jawTip, centerAnchor, screenTip };
    }

    function attachTestProbe(rightHandBone) {
      const group = new THREE.Group();
      group.position.set(0.004, 0.082, 0.024);
      group.rotation.set(0.12, 0.0, -0.42);
      rightHandBone.add(group);
      const rearAnchor = new THREE.Object3D();
      rearAnchor.position.set(0, -0.055, 0);
      group.add(rearAnchor);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.13, 12), matProbeRed);
      handle.position.y = 0.02;
      handle.castShadow = true;
      group.add(handle);
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 12), matDarkAluminum);
      guard.position.y = 0.076;
      group.add(guard);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0042, 0.145, 10), matChrome);
      shaft.position.y = 0.148;
      group.add(shaft);
      const tipAnchor = new THREE.Object3D();
      tipAnchor.position.set(0, 0.222, 0);
      group.add(tipAnchor);
      return { group, rearAnchor, tipAnchor };
    }

    function attachAdjustableWrench(rightHandBone, scale = 1.0) {
      const group = new THREE.Group();
      group.position.set(0.004, 0.082, 0.022);
      group.rotation.set(0.12, 0, -0.42);
      group.scale.setScalar(scale);
      rightHandBone.add(group);
      const baseAnchor = new THREE.Object3D();
      baseAnchor.position.set(0, -0.02, 0);
      group.add(baseAnchor);
      const shaft = new THREE.Mesh(roundedBox(0.026, 0.25, 0.012, 2, 0.004), matChrome);
      shaft.position.y = 0.075;
      shaft.castShadow = true;
      group.add(shaft);
      const jawFixed = new THREE.Mesh(roundedBox(0.036, 0.056, 0.016, 2, 0.004), matChrome);
      jawFixed.position.set(-0.012, 0.205, 0);
      jawFixed.rotation.z = 0.25;
      group.add(jawFixed);
      const jawSlide = new THREE.Mesh(roundedBox(0.028, 0.044, 0.015, 2, 0.004), matChrome);
      jawSlide.position.set(0.022, 0.195, 0);
      jawSlide.rotation.z = 0.25;
      group.add(jawSlide);
      const worm = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 12), matDarkAluminum);
      worm.rotation.z = Math.PI / 2;
      worm.position.set(0.008, 0.168, 0);
      group.add(worm);
      const jawCenter = new THREE.Object3D();
      jawCenter.position.set(0.005, 0.215, 0);
      group.add(jawCenter);
      return { group, baseAnchor, jawCenter };
    }

    const MODE_STAGE_PLACEMENT = {
      clean: { x: -0.20, y: 0.74, z: -0.78, yaw: 2.60, stepZ: -0.095 },
      repair: { x: 0.73, y: 0.74, z: -0.84, yaw: 2.52, stepZ: -0.095 },
      install: { x: -0.86, y: 0.52, z: -1.22, yaw: -1.68, stepZ: -0.250 },
    };

    const washerRepairPlacement = { x: -0.70, y: 0, z: 0.12, yaw: -1.24 };
    const washerCleanPlacement = { x: -0.49, y: 0, z: 0.74, yaw: -0.94 };
    const acSweepTarget = new THREE.Vector3();
    const washerWashTarget = new THREE.Vector3(-1.1973, 0.2694, 1.2942);
    const washerWashLeftTarget = new THREE.Vector3(-1.275, 0.355, 1.275);
    const washerWashRightTarget = new THREE.Vector3(-1.035, 0.235, 1.215);
    const washerSweepTarget = new THREE.Vector3();

    function posePoint(parent, point, { x, y, z, yaw }) {
      return stageRoot.worldToLocal(parent.localToWorld(point.clone()))
        .sub(new THREE.Vector3(x, y, z))
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw)
        .divideScalar(TECHNICIAN_SCALE);
    }

    // ---- Instantiate Technician 1: AC Specialist (on 4-step Aluminum Ladder) ----
    const acTech = createTechnicianRig(acTechRoot, 'ac', [-0.22, 0.74, -0.78], 2.6);
    const technicianGroup = acTech.root;
    const boneByName = acTech.boneByName;
    const ankleToSoleY = acTech.ankleToSoleY;

    const { group: techGunGroup, hosePort: tGunPort, brassCoupler: tBrassCoupler, nozzleTip: tNozzleTip } = attachSprayerGun(acTech.rightHandBone);
    const { group: techClampGroup, bottomAnchor: tClampBottom, jawTip: tClampJawTip, centerAnchor: tClampCenter, screenTip: tClampScreenTip } = attachClampMeter(acTech.leftHandBone, '12.4A', 'INVERTER 224V AC');
    const { group: techProbeGroup, rearAnchor: tProbeRear, tipAnchor: tProbeTip } = attachTestProbe(acTech.rightHandBone);
    const { group: techWrenchGroup, baseAnchor: tWrenchBase, jawCenter: tWrenchJawCenter } = attachAdjustableWrench(acTech.rightHandBone, 1.0);
    const tmpDrumOffset = new THREE.Vector3();
    const tmpCouplerPos = new THREE.Vector3();
    const tmpNozzlePos = new THREE.Vector3();
    const tmpJetDir = new THREE.Vector3();

    // Solve each reach once in rig space before mounting. All keyframes share
    // the same foot constraints, so only the upper body works on the ladder.
    const ladderStance = {
      hipDrop: -0.032,
      lFoot: new THREE.Vector3(0.105, ankleToSoleY, 0),
      rFoot: new THREE.Vector3(-0.105, ankleToSoleY, 0),
      rCurl: 0.96,
    };

    function bakeAcWash(sweep) {
      const target = new THREE.Vector3(0.10 + 0.31 * sweep, 2.76, -1.16);
      return acTech.bakePose({
        ...ladderStance,
        spinePitch: 0.06 + 0.025 * sweep,
        spineYaw: -0.04 - 0.09 * sweep,
        headPitch: -0.22,
        headYaw: -0.08 - 0.21 * sweep,
        rHand: new THREE.Vector3(-0.17 - 0.115 * sweep, 1.50 + 0.035 * sweep, 0.135 + 0.053 * sweep),
        rPole: new THREE.Vector3(-0.32 - 0.10 * sweep, 1.29, 0.34),
        aimTool: {
          base: tBrassCoupler, tip: tNozzleTip,
          lookAt: posePoint(acGroup, target, MODE_STAGE_PLACEMENT.clean),
          backDir: new THREE.Vector3(-0.84, 0.40, -0.81),
        },
        lHand: new THREE.Vector3(0.24, 1.62, 0.28),
        lPole: new THREE.Vector3(0.34, 1.30, 0.06),
        lWristAim: new THREE.Vector3(-0.34, 0.56, 0.76),
        lBackDir: new THREE.Vector3(0.62, 0.48, -0.62),
        lCurl: 0.84,
      });
    }
    // Bias the arc to the right so the lance clears the brim of the cap.
    const acWashPoses = [-0.24, 0.4, 1.04].map(bakeAcWash);

    const flareContact = posePoint(flareNut, new THREE.Vector3(), MODE_STAGE_PLACEMENT.install);
    function bakeWrenchStroke(turn, release = 0) {
      return acTech.bakePose({
        ...ladderStance,
        spinePitch: 0.08 + 0.044 * turn - 0.077 * release,
        spineYaw: -0.04 + 0.10 * turn,
        headPitch: 0.02 + 0.12 * turn - 0.16 * release,
        headYaw: 0.04 - 0.14 * turn,
        rHand: new THREE.Vector3(-0.07, 1.365, 0.415),
        rPole: new THREE.Vector3(-0.16 - 0.05 * turn, 1.22 - 0.05 * turn, 0.06),
        aimTool: {
          base: tWrenchBase, tip: tWrenchJawCenter,
          contact: flareContact.clone().add(new THREE.Vector3(0, -0.10 * release, -0.08 * release)),
          dir: new THREE.Vector3(0.12 + 0.32 * turn, 0.88 - 0.44 * turn, 0.57 + 0.16 * turn),
          backDir: new THREE.Vector3(-0.86, 0.35, -0.36),
        },
        lHand: new THREE.Vector3(-0.05, 1.59, 0.405),
        lPole: new THREE.Vector3(0.24, 1.26, 0.08),
        lWristAim: new THREE.Vector3(-0.28, 0.24, 0.93),
        lBackDir: new THREE.Vector3(0.65, 0.52, -0.55),
        lCurl: 0.92,
      });
    }
    const installPoses = [bakeWrenchStroke(0), bakeWrenchStroke(0.5), bakeWrenchStroke(1), bakeWrenchStroke(0.6, 1)];
    const installTimeline = [
      { at: 0, pose: 0 }, { at: 0.20, pose: 1 }, { at: 0.39, pose: 2 },
      { at: 0.48, pose: 2 }, { at: 0.66, pose: 3 }, { at: 0.77, pose: 3 }, { at: 1, pose: 0 },
    ];

    // Lift the probe clear of the components between contacts and bring
    // the meter up to eye level only while the probe is seated.
    function bakeAcProbe(pad, read = false) {
      const contact = pad
        ? posePoint(pad, new THREE.Vector3(0, 0.006, 0), MODE_STAGE_PLACEMENT.repair)
        : null;
      return acTech.bakePose({
        ...ladderStance,
        spinePitch: pad ? 0.055 : -0.02,
        spineYaw: read ? 0.10 : -0.06,
        headPitch: pad ? -0.39 : -0.12,
        headYaw: pad === acTestPads[1] ? -0.30 : -0.16,
        rHand: pad ? new THREE.Vector3(-0.11, 1.89, 0.31) : new THREE.Vector3(-0.29, 1.66, 0.075),
        rPole: new THREE.Vector3(-0.27, 1.48, -0.06),
        aimTool: {
          base: tProbeRear, tip: tProbeTip, contact,
          dir: new THREE.Vector3(0.10, 0.45, 0.94),
          backDir: new THREE.Vector3(-0.84, 0.24, -0.48),
        },
        lHand: read ? new THREE.Vector3(0.32, 1.57, 0.34) : new THREE.Vector3(0.38, 1.29, 0.25),
        lPole: new THREE.Vector3(0.48, 1.25, 0.04),
        readMeter: read && { base: tClampCenter, tip: tClampScreenTip, upFrom: tClampBottom, upTo: tClampJawTip },
        lWristAim: new THREE.Vector3(-0.22, 0.36, 0.90),
        lBackDir: new THREE.Vector3(0.68, 0.42, -0.58),
        lCurl: 0.82,
        lFingerFlexion: CLAMP_METER_FLEXION,
      });
    }
    const repairPoses = [
      bakeAcProbe(acTestPads[0]), bakeAcProbe(acTestPads[0], true), bakeAcProbe(null),
      bakeAcProbe(acTestPads[1]), bakeAcProbe(acTestPads[1], true),
    ];
    const repairTimeline = [
      { at: 0, pose: 0 }, { at: 0.14, pose: 1 }, { at: 0.22, pose: 1 },
      { at: 0.35, pose: 2 }, { at: 0.49, pose: 3 }, { at: 0.64, pose: 4 },
      { at: 0.72, pose: 4 }, { at: 0.86, pose: 2 }, { at: 1, pose: 0 },
    ];
    acTech.mountRig();

    // ---- Instantiate Technician 2: Washing Machine Repair Specialist (grounded beside Washer) ----
    const washerTech = createTechnicianRig(washerTechRoot, 'washer', [-0.70, 0.0, 0.12], -1.24);
    const { group: wProbeGroup, rearAnchor: wProbeRear, tipAnchor: wProbeTip } = attachTestProbe(washerTech.rightHandBone);
    const { group: wClampGroup, bottomAnchor: wClampBottom, jawTip: wClampJawTip, centerAnchor: wClampCenter, screenTip: wClampScreenTip } = attachClampMeter(washerTech.leftHandBone, '224V', 'WASH INVERTER OK');
    const wProbeSocket = new THREE.Object3D();
    wProbeSocket.position.set(-0.012, -0.078, 0.006);
    wClampGroup.add(wProbeSocket);
    const { group: wSprayGunGroup, hosePort: wGunPort, brassCoupler: wBrassCoupler, nozzleTip: wNozzleTip } = attachSprayerGun(washerTech.rightHandBone);
    wSprayGunGroup.visible = false;
    const washerStandingFeet = {
      hipDrop: -0.003,
      lFoot: new THREE.Vector3(0.12, washerTech.ankleToSoleY, 0.035),
      rFoot: new THREE.Vector3(-0.12, washerTech.ankleToSoleY, -0.035),
      lLegPole: new THREE.Vector3(0.24, 0.46, 0.56),
      rLegPole: new THREE.Vector3(-0.24, 0.46, 0.54),
      lFootYaw: 0.08,
      rFootYaw: -0.08,
    };
    const WASHER_TECH_POSE = washerTech.bakePose({
      ...washerStandingFeet,
      spinePitch: 0.22,
      spineYaw: 0.04,
      neckPitch: -0.02,
      headPitch: 0.29,
      headYaw: 0.58,
      rHand: new THREE.Vector3(-0.0314, 1.5814, 0.3787),
      rPole: new THREE.Vector3(-0.3524, 1.39, 0.0684),
      aimTool: {
        base: wProbeRear,
        tip: wProbeTip,
        contact: posePoint(washerProbeTerminal, new THREE.Vector3(0, 0.006, 0), washerRepairPlacement),
        dir: new THREE.Vector3(0.7539, -0.37, 0.9793),
        backDir: new THREE.Vector3(-0.141, 0.13, -0.53),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.27, 1.26, 0.30),
      lPole: new THREE.Vector3(0.40, 1.08, 0.02),
      readMeter: { base: wClampCenter, tip: wClampScreenTip, upFrom: wClampBottom, upTo: wClampJawTip },
      lCurl: 0.82,
      lFingerFlexion: CLAMP_METER_FLEXION,
    });
    const WASHER_TECH_LIFT_POSE = washerTech.bakePose({
      ...washerStandingFeet,
      spinePitch: 0.28,
      spineYaw: -0.08,
      neckPitch: 0.04,
      headPitch: 0.34,
      headYaw: 0.04,
      rHand: new THREE.Vector3(0.03, 1.66, 0.38),
      rPole: new THREE.Vector3(-0.32, 1.44, 0.05),
      aimTool: {
        base: wProbeRear,
        tip: wProbeTip,
        contact: posePoint(washerServiceHatch, new THREE.Vector3(0.082, 0.132, 0.025), washerRepairPlacement),
        dir: new THREE.Vector3(0.68, -0.44, 0.96),
        backDir: new THREE.Vector3(-0.18, 0.15, -0.52),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.30, 1.17, 0.27),
      lPole: new THREE.Vector3(0.42, 1.02, 0.00),
      lWristAim: new THREE.Vector3(-0.22, 0.28, 0.92),
      lBackDir: new THREE.Vector3(0.68, 0.42, -0.58),
      lCurl: 0.82,
      lFingerFlexion: CLAMP_METER_FLEXION,
    });
    const WASHER_TECH_FRONT_POSE = washerTech.bakePose({
      ...washerStandingFeet,
      spinePitch: 0.14,
      spineYaw: 0.15,
      neckPitch: -0.03,
      headPitch: 0.22,
      headYaw: 0.62,
      rHand: new THREE.Vector3(0.06, 1.59, 0.39),
      rPole: new THREE.Vector3(-0.31, 1.38, 0.06),
      aimTool: {
        base: wProbeRear,
        tip: wProbeTip,
        contact: posePoint(washerServiceHatch, new THREE.Vector3(0.068, 0.032, 0.074), washerRepairPlacement),
        dir: new THREE.Vector3(0.72, -0.38, 0.96),
        backDir: new THREE.Vector3(-0.16, 0.14, -0.53),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.22, 1.37, 0.35),
      lPole: new THREE.Vector3(0.38, 1.16, 0.04),
      readMeter: { base: wClampCenter, tip: wClampScreenTip, upFrom: wClampBottom, upTo: wClampJawTip },
      lCurl: 0.82,
      lFingerFlexion: CLAMP_METER_FLEXION,
    });
    const WASHER_TECH_PANEL_POSE = washerTech.bakePose({
      ...washerStandingFeet,
      spinePitch: 0.19,
      spineYaw: 0.20,
      neckPitch: 0.02,
      headPitch: 0.32,
      headYaw: 0.05,
      rHand: new THREE.Vector3(0.02, 1.63, 0.385),
      rPole: new THREE.Vector3(-0.32, 1.41, 0.06),
      aimTool: {
        base: wProbeRear,
        tip: wProbeTip,
        contact: posePoint(washerServiceHatch, new THREE.Vector3(0.070, 0.078, 0.022), washerRepairPlacement),
        dir: new THREE.Vector3(0.72, -0.40, 0.96),
        backDir: new THREE.Vector3(-0.16, 0.14, -0.53),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.25, 1.30, 0.32),
      lPole: new THREE.Vector3(0.39, 1.11, 0.03),
      lWristAim: new THREE.Vector3(-0.24, 0.30, 0.90),
      lBackDir: new THREE.Vector3(0.68, 0.42, -0.58),
      lCurl: 0.82,
      lFingerFlexion: CLAMP_METER_FLEXION,
    });
    const WASHER_DIAG_POSES = [
      WASHER_TECH_POSE,
      WASHER_TECH_LIFT_POSE,
      WASHER_TECH_FRONT_POSE,
      WASHER_TECH_PANEL_POSE,
    ];
    const WASHER_DIAG_TIMELINE = [
      { at: 0.00, pose: 0 },
      { at: 0.10, pose: 0 },
      { at: 0.30, pose: 1 },
      { at: 0.50, pose: 2 },
      { at: 0.62, pose: 2 },
      { at: 0.80, pose: 3 },
      { at: 1.00, pose: 0 },
    ];
    const WASHER_DIAG_PERIOD = 6.8;

    const washerKneelingFeet = {
      hipDrop: -0.51,
      lFoot: new THREE.Vector3(0.22, washerTech.ankleToSoleY, 0.16),
      rFoot: new THREE.Vector3(-0.13, 0.295, -0.35),
      lLegPole: new THREE.Vector3(0.29, 0.86, 0.48),
      rLegPole: new THREE.Vector3(-0.14, 0.04, 0.58),
      lFootYaw: 0.18,
      rFootYaw: -0.06,
      rFootPitch: 0.88,
      rToePitch: -0.32,
    };
    const WASHER_TECH_CLEAN_POSE = washerTech.bakePose({
      ...washerKneelingFeet,
      spinePitch: 0.32,
      spineYaw: 0.04,
      neckPitch: 0.08,
      headPitch: 0.14,
      headYaw: 0.02,
      rHand: new THREE.Vector3(-0.175, 0.725, 0.21168),
      rPole: new THREE.Vector3(-0.39, 0.662, -0.10),
      aimTool: {
        base: wBrassCoupler,
        tip: wNozzleTip,
        lookAt: posePoint(washerDisassembledRig, washerWashTarget, washerCleanPlacement),
        backDir: new THREE.Vector3(-0.5612, 0.26, 0.5614),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.10, 0.39, 0.60),
      lPole: new THREE.Vector3(0.34, 0.68, 0.14),
      lWristAim: new THREE.Vector3(-0.24, -0.46, 0.85),
      lBackDir: new THREE.Vector3(0.55, 0.68, -0.48),
      lCurl: 0.90,
    });
    const WASHER_TECH_CLEAN_LEFT_POSE = washerTech.bakePose({
      ...washerKneelingFeet,
      spinePitch: 0.23,
      spineYaw: 0.16,
      neckPitch: 0.06,
      headPitch: 0.09,
      headYaw: 0.14,
      rHand: new THREE.Vector3(-0.126, 0.769, 0.234),
      rPole: new THREE.Vector3(-0.36, 0.685, -0.09),
      aimTool: {
        base: wBrassCoupler,
        tip: wNozzleTip,
        lookAt: posePoint(washerDisassembledRig, washerWashLeftTarget, washerCleanPlacement),
        backDir: new THREE.Vector3(-0.54, 0.28, 0.56),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.115, 0.405, 0.585),
      lPole: new THREE.Vector3(0.35, 0.69, 0.14),
      lWristAim: new THREE.Vector3(-0.22, -0.44, 0.86),
      lBackDir: new THREE.Vector3(0.55, 0.68, -0.48),
      lCurl: 0.90,
    });
    const WASHER_TECH_CLEAN_RIGHT_POSE = washerTech.bakePose({
      ...washerKneelingFeet,
      spinePitch: 0.42,
      spineYaw: -0.09,
      neckPitch: 0.10,
      headPitch: 0.19,
      headYaw: -0.10,
      rHand: new THREE.Vector3(-0.22, 0.681, 0.19),
      rPole: new THREE.Vector3(-0.41, 0.642, -0.11),
      aimTool: {
        base: wBrassCoupler,
        tip: wNozzleTip,
        lookAt: posePoint(washerDisassembledRig, washerWashRightTarget, washerCleanPlacement),
        backDir: new THREE.Vector3(-0.58, 0.24, 0.55),
      },
      rCurl: 0.96,
      lHand: new THREE.Vector3(0.088, 0.378, 0.612),
      lPole: new THREE.Vector3(0.33, 0.67, 0.14),
      lWristAim: new THREE.Vector3(-0.26, -0.48, 0.84),
      lBackDir: new THREE.Vector3(0.55, 0.68, -0.48),
      lCurl: 0.90,
    });
    washerTech.mountRig();
    washerTech.applyBakedPose(WASHER_TECH_POSE, 1);

    // ---- Instantiate Technician 3: Refrigerator & R32 Gas Service Specialist (one-knee-down beside Service Bay) ----
    const fridgeTech = createTechnicianRig(fridgeTechRoot, 'fridge', [3.22, 0.0, 0.91], -1.30);
    const fridgeKneelingFeet = {
      hipDrop: -0.51,
      lFoot: new THREE.Vector3(0.24, fridgeTech.ankleToSoleY, 0.25),
      rFoot: new THREE.Vector3(-0.13, 0.295, -0.35),
      lLegPole: new THREE.Vector3(0.29, 0.86, 0.54),
      rLegPole: new THREE.Vector3(-0.14, 0.04, 0.58),
      lFootYaw: 0.26,
      rFootYaw: -0.06,
      rFootPitch: 0.88,
      rToePitch: -0.32,
    };
    const FRIDGE_TECH_POSE = fridgeTech.bakePose({
      ...fridgeKneelingFeet,
      spinePitch: 0.28,
      spineYaw: 0.04,
      neckPitch: 0.06,
      headPitch: 0.14,
      headYaw: 0.04,
      rHand: new THREE.Vector3(-0.055, 0.742, 0.459),
      rPole: new THREE.Vector3(-0.18, 0.82, 0.10),
      rWristAim: new THREE.Vector3(0.10, -0.15, 1.34),
      rBackDir: new THREE.Vector3(0, 1.0384, 0.24),
      rCurl: 0.415,
      // Rest the spare hand on the thigh, clear of the collar and the hand on the valve.
      lHand: new THREE.Vector3(0.15227, 0.68176, 0.24056),
      lPole: new THREE.Vector3(0.22, 0.86, 0.14),
      lWristAim: new THREE.Vector3(0.11685, -0.17515, 0.71636),
      lBackDir: new THREE.Vector3(0.27, 1.1134, 0),
      lCurl: 0.5072,
    });
    const FRIDGE_TECH_VALVE_TURN_POSE = fridgeTech.bakePose({
      ...fridgeKneelingFeet,
      spinePitch: 0.34,
      spineYaw: -0.05,
      neckPitch: 0.08,
      headPitch: 0.20,
      headYaw: -0.05,
      rHand: new THREE.Vector3(-0.065, 0.736, 0.467),
      rPole: new THREE.Vector3(-0.23, 0.80, 0.12),
      rWristAim: new THREE.Vector3(-0.18, -0.16, 1.32),
      rBackDir: new THREE.Vector3(-0.24, 1.00, 0.20),
      rCurl: 0.54,
      lHand: new THREE.Vector3(0.160, 0.686, 0.252),
      lPole: new THREE.Vector3(0.24, 0.86, 0.14),
      lWristAim: new THREE.Vector3(0.08, -0.18, 0.72),
      lBackDir: new THREE.Vector3(0.27, 1.11, 0),
      lCurl: 0.52,
    });
    const FRIDGE_TECH_GAUGE_POSE = fridgeTech.bakePose({
      ...fridgeKneelingFeet,
      spinePitch: 0.17,
      spineYaw: 0.15,
      neckPitch: -0.02,
      headPitch: 0.15,
      headYaw: -0.24,
      rHand: new THREE.Vector3(-0.013, 0.87, 0.471),
      rPole: new THREE.Vector3(-0.20, 0.84, 0.08),
      rWristAim: new THREE.Vector3(-0.16, -0.06, 1.30),
      rBackDir: new THREE.Vector3(-0.12, 0.98, 0.22),
      rCurl: 0.56,
      lHand: new THREE.Vector3(0.176, 0.722, 0.292),
      lPole: new THREE.Vector3(0.26, 0.88, 0.12),
      lWristAim: new THREE.Vector3(-0.04, -0.08, 0.74),
      lBackDir: new THREE.Vector3(0.28, 1.08, 0),
      lCurl: 0.48,
    });
    const FRIDGE_TECH_CABINET_CHECK_POSE = fridgeTech.bakePose({
      ...fridgeKneelingFeet,
      spinePitch: 0.14,
      spineYaw: -0.09,
      neckPitch: -0.04,
      headPitch: -0.23,
      headYaw: -0.38,
      rHand: new THREE.Vector3(-0.027, 0.83, 0.395),
      rPole: new THREE.Vector3(-0.18, 0.83, 0.09),
      rWristAim: new THREE.Vector3(-0.04, -0.08, 1.30),
      rBackDir: new THREE.Vector3(-0.04, 1.00, 0.22),
      rCurl: 0.48,
      lHand: new THREE.Vector3(0.188, 0.742, 0.312),
      lPole: new THREE.Vector3(0.28, 0.89, 0.11),
      lWristAim: new THREE.Vector3(-0.08, -0.05, 0.74),
      lBackDir: new THREE.Vector3(0.30, 1.06, 0),
      lCurl: 0.45,
    });
    const FRIDGE_SERVICE_POSES = [
      FRIDGE_TECH_POSE,
      FRIDGE_TECH_VALVE_TURN_POSE,
      FRIDGE_TECH_GAUGE_POSE,
      FRIDGE_TECH_CABINET_CHECK_POSE,
    ];
    const FRIDGE_SERVICE_TIMELINE = [
      { at: 0.00, pose: 0, valve: 0 },
      { at: 0.11, pose: 1, valve: 0.45 },
      { at: 0.21, pose: 0, valve: 0 },
      { at: 0.31, pose: 1, valve: 0.45 },
      { at: 0.48, pose: 2, valve: 0.45 },
      { at: 0.60, pose: 2, valve: 0.45 },
      { at: 0.78, pose: 3, valve: 0.45 },
      { at: 0.86, pose: 3, valve: 0.45 },
      { at: 0.93, pose: 1, valve: 0.45 },
      { at: 1.00, pose: 0, valve: 0 },
    ];
    const FRIDGE_SERVICE_PERIOD = 7.6;
    fridgeTech.mountRig();
    fridgeTech.applyBakedPose(FRIDGE_TECH_POSE, 1);

    function blendPoseTimeline(tech, poses, timeline, phase, valve = null) {
      let idx = 0;
      while (idx < timeline.length - 2 && phase >= timeline[idx + 1].at) idx++;
      const seg0 = timeline[idx];
      const seg1 = timeline[idx + 1];
      const span = Math.max(1e-5, seg1.at - seg0.at);
      const rawT = THREE.MathUtils.clamp((phase - seg0.at) / span, 0, 1);
      const smoothT = rawT * rawT * (3 - 2 * rawT);
      if (valve) valve.rotation.y = THREE.MathUtils.lerp(seg0.valve, seg1.valve, smoothT);
      tech.applyBakedPose(poses[seg0.pose], 1);
      if (seg1.pose !== seg0.pose && smoothT > 0) {
        tech.applyBakedPose(poses[seg1.pose], smoothT);
      }
    }

    function addKneePad(parent) {
      const padGroup = new THREE.Group();
      const pad = new THREE.Mesh(roundedBox(0.22, 0.022, 0.18, 3, 0.008), matCharcoalRubber);
      pad.castShadow = true;
      pad.receiveShadow = true;
      padGroup.add(pad);
      addContactShadow(padGroup, 0.34, 0.30, 0, -0.007, 0, true, 0.44);
      parent.add(padGroup);
      return padGroup;
    }

    // Grounded soft Contact AO ovals under standing & kneeling technicians' boots
    addContactShadow(washerTech.root, 0.56, 0.48, 0, 0.0035, 0.02, true, 0.40);
    addContactShadow(fridgeTech.root, 0.62, 0.76, 0.04, 0.0035, -0.04, true, 0.38);

    const washerKneePad = addKneePad(washerDisassembledRig);
    const fridgeKneePad = addKneePad(stageRoot);
    function seatKneePad(pad, technician) {
      const position = technician.boneByName.RightLeg.getWorldPosition(new THREE.Vector3());
      pad.parent.worldToLocal(position);
      pad.position.set(position.x, 0.011, position.z);
      pad.rotation.y = technician.root.rotation.y;
    }
    seatKneePad(fridgeKneePad, fridgeTech);

    function applyTechnicianPose(modeKey, motion) {
      const isInstall = modeKey === 'install';
      const isRepair = modeKey === 'repair';
      const isWasherClean = modeKey === 'washer-clean';
      const poseKey = isRepair ? 'repair' : (isInstall ? 'install' : 'clean');
      const place = MODE_STAGE_PLACEMENT[poseKey];

      // Each service depicts a separate setup. Swap the supported stance and
      // its tools together while the camera eases between the setups.
      technicianGroup.position.set(place.x, place.y, place.z);
      technicianGroup.rotation.y = place.yaw;

      // Align A-frame ladder active step tread cleanly directly beneath AC technician's boots
      const curYaw = technicianGroup.rotation.y;
      stepLadderGroup.position.set(
        technicianGroup.position.x - Math.sin(curYaw) * place.stepZ,
        0,
        technicianGroup.position.z - Math.cos(curYaw) * place.stepZ
      );
      stepLadderGroup.rotation.y = curYaw;

      if (isRepair) {
        blendPoseTimeline(acTech, repairPoses, repairTimeline, (motion / 6.4) % 1);
      } else if (isInstall) {
        blendPoseTimeline(acTech, installPoses, installTimeline, (motion / 3.6) % 1);
      } else {
        const sweep = Math.sin(motion * 1.03);
        acTech.applyBakedPose(acWashPoses[1], 1);
        acTech.applyBakedPose(acWashPoses[sweep > 0 ? 2 : 0], Math.abs(sweep));
      }

      const liveMotionAmp = Math.min(1, motion * 2.0);
      const washerPlace = isWasherClean ? washerCleanPlacement : washerRepairPlacement;
      washerTech.root.position.set(washerPlace.x, washerPlace.y, washerPlace.z);
      washerTech.root.rotation.y = washerPlace.yaw;
      if (isWasherClean) {
        const cleanSweep = Math.sin(motion * 1.15);
        washerTech.applyBakedPose(WASHER_TECH_CLEAN_POSE, 1);
        if (cleanSweep >= 0) {
          washerTech.applyBakedPose(WASHER_TECH_CLEAN_LEFT_POSE, cleanSweep);
        } else {
          washerTech.applyBakedPose(WASHER_TECH_CLEAN_RIGHT_POSE, -cleanSweep);
        }
        washerTech.boneByName.Spine2.rotateX(Math.sin(motion * 2.3) * 0.018 * liveMotionAmp);
        washerTech.boneByName.Head.rotateX(Math.sin(motion * 2.3 + 0.6) * 0.025 * liveMotionAmp);
        seatKneePad(washerKneePad, washerTech);
      } else {
        const washerPhase = ((motion / WASHER_DIAG_PERIOD) % 1 + 1) % 1;
        blendPoseTimeline(washerTech, WASHER_DIAG_POSES, WASHER_DIAG_TIMELINE, washerPhase);
        washerTech.boneByName.Spine2.rotateX(Math.sin(motion * 1.85) * 0.015 * liveMotionAmp);
        washerTech.boneByName.Head.rotateX(Math.sin(motion * 3.1) * 0.022 * liveMotionAmp);
      }

      const fridgePhase = ((motion / FRIDGE_SERVICE_PERIOD) % 1 + 1) % 1;
      blendPoseTimeline(fridgeTech, FRIDGE_SERVICE_POSES, FRIDGE_SERVICE_TIMELINE, fridgePhase, tankValveWheelPivot);
      fridgeTech.boneByName.Spine2.rotateX(Math.sin(motion * 1.65 + 1.1) * 0.016 * liveMotionAmp);
      fridgeTech.boneByName.Head.rotateX(Math.sin(motion * 2.85 + 0.4) * 0.024 * liveMotionAmp);
      if (manifoldWheels.hi) {
        const gaugeActive = fridgePhase >= 0.46 && fridgePhase <= 0.64
          ? Math.sin(((fridgePhase - 0.46) / 0.18) * Math.PI)
          : 0;
        manifoldWheels.hi.rotation.x = Math.sin(motion * 5.2) * 0.42 * gaugeActive * liveMotionAmp;
      }

      techGunGroup.visible = poseKey === 'clean';
      techClampGroup.visible = isRepair;
      techProbeGroup.visible = isRepair;
      techWrenchGroup.visible = isInstall;
      wProbeGroup.visible = !isWasherClean;
      wClampGroup.visible = !isWasherClean;
      wSprayGunGroup.visible = isWasherClean;
    }

    // Update flexible cables in place while their attachment points move with the hands.
    function createDynamicTube(pointCount, radius, tubularSegs, radialSegs, material) {
      const initPts = [];
      for (let i = 0; i < pointCount; i++) initPts.push(new THREE.Vector3(0, i * 0.1, 0));
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(initPts), tubularSegs, radius, radialSegs, false);
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = true;
      mesh.userData.tubeCfg = { radius, tubularSegs, radialSegs, curve: new THREE.CatmullRomCurve3(initPts) };
      return mesh;
    }
    const tmpTubePt = new THREE.Vector3();
    const tmpTubeNormal = new THREE.Vector3();
    function updateDynamicTube(mesh, points) {
      const cfg = mesh.userData.tubeCfg;
      cfg.curve.points = points;
      cfg.curve.updateArcLengths();
      const { tubularSegs, radialSegs, radius } = cfg;
      const frames = cfg.curve.computeFrenetFrames(tubularSegs, false);
      const posArr = mesh.geometry.attributes.position.array;
      const normArr = mesh.geometry.attributes.normal.array;
      let ptr = 0;
      for (let i = 0; i <= tubularSegs; i++) {
        cfg.curve.getPointAt(i / tubularSegs, tmpTubePt);
        const N = frames.normals[i];
        const B = frames.binormals[i];
        for (let j = 0; j <= radialSegs; j++) {
          const v = (j / radialSegs) * Math.PI * 2;
          const sin = Math.sin(v);
          const cos = -Math.cos(v);
          tmpTubeNormal.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
          posArr[ptr] = tmpTubePt.x + radius * tmpTubeNormal.x;
          posArr[ptr + 1] = tmpTubePt.y + radius * tmpTubeNormal.y;
          posArr[ptr + 2] = tmpTubePt.z + radius * tmpTubeNormal.z;
          normArr[ptr] = tmpTubeNormal.x;
          normArr[ptr + 1] = tmpTubeNormal.y;
          normArr[ptr + 2] = tmpTubeNormal.z;
          ptr += 3;
        }
      }
      mesh.geometry.attributes.position.needsUpdate = true;
      mesh.geometry.attributes.normal.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }

    // Guide each cable away from the bottom of its tool before bending toward the other endpoint.
    function cablePoint(tube, port, yOffset = 0) {
      return tube.worldToLocal(port.localToWorld(new THREE.Vector3(0, yOffset, 0)));
    }

    const gunFeedHose = createDynamicTube(8, 0.011, 64, 8, matCharcoalRubber);
    cleaningRig.add(gunFeedHose);

    const probeLeadTube = createDynamicTube(6, 0.0045, 24, 6, matProbeRed);
    stageRoot.add(probeLeadTube);

    const washerLeadTube = createDynamicTube(7, 0.0038, 32, 6, matCharcoalRubber);
    stageRoot.add(washerLeadTube);
    const washerProbeLead = createDynamicTube(6, 0.0038, 32, 6, matProbeRed);
    stageRoot.add(washerProbeLead);

    const washerGunHose = createDynamicTube(8, 0.010, 48, 8, matCharcoalRubber);
    washerGunHose.visible = false;
    washerDisassembledRig.add(washerGunHose);

    applyTechnicianPose('overview', 0);
    stageRoot.updateMatrixWorld(true);

    // ================= 5. REAL ATOMIZED MIST & COLD VAPOR PARTICLES (SHARED BUILDER) =================
    const particleRng = createRng(777);
    const dropCanvas = document.createElement('canvas');
    dropCanvas.width = 32;
    dropCanvas.height = 32;
    const dc = dropCanvas.getContext('2d');
    const dg = dc.createRadialGradient(16, 16, 1, 16, 16, 15);
    dg.addColorStop(0, 'rgba(255,255,255,1.0)');
    dg.addColorStop(0.36, 'rgba(224,242,254,0.92)');
    dg.addColorStop(0.72, 'rgba(56,189,248,0.68)');
    dg.addColorStop(1, 'rgba(14,165,233,0)');
    dc.fillStyle = dg;
    dc.fillRect(0, 0, 32, 32);
    const dropTex = new THREE.CanvasTexture(dropCanvas);

    // Feathered Gaussian Flat-Fan Spray Texture (dissolves lateral cone edges organically so spray never looks like a hard geometric cone!)
    const sprayConeCanvas = document.createElement('canvas');
    sprayConeCanvas.width = 256;
    sprayConeCanvas.height = 128;
    const scCtx = sprayConeCanvas.getContext('2d');
    const scImg = scCtx.createImageData(256, 128);
    const scPx = scImg.data;
    const streakRng = createRng(808);
    const streakWeights = new Float32Array(256);
    for (let x = 0; x < 256; x++) {
      streakWeights[x] = 0.74 + 0.26 * Math.sin(x * 0.62) * Math.cos(x * 0.27) + (streakRng() - 0.5) * 0.16;
    }
    for (let y = 0; y < 128; y++) {
      const axial = 1 - y / 127; // 1.0 at nozzle tip (bottom y=127 -> v=0), 0.0 at target impact (top y=0 -> v=1)
      // Wait: CylinderGeometry UV has v=1 at top (target) and v=0 at bottom (nozzle)
      const fromNozzle = 1 - axial; // 0 at nozzle, 1 at target
      const axialFade = Math.pow(Math.max(0, 1 - Math.pow(fromNozzle, 1.35)), 0.85) * Math.min(1, fromNozzle * 14 + 0.35);
      for (let x = 0; x < 256; x++) {
        // Cylinder wraps u=0..1 around 2*PI; squashed along Z means u=0.25 and u=0.75 are the visible lateral fan edges!
        const ang = (x / 256) * Math.PI * 2;
        const edgeCos = Math.abs(Math.cos(ang)); // 1 at center of flat fan, 0 at left/right lateral edges!
        const lateralFeather = Math.pow(edgeCos, 0.72);
        const streak = streakWeights[x];
        const alpha = Math.max(0, Math.min(1, axialFade * (0.28 + 0.72 * lateralFeather) * streak));
        const whiten = Math.max(0, 1 - fromNozzle * 1.15);
        const idx = (y * 256 + x) * 4;
        scPx[idx] = Math.round(110 + 145 * whiten);
        scPx[idx + 1] = Math.round(208 + 47 * whiten);
        scPx[idx + 2] = Math.round(250 + 5 * whiten);
        scPx[idx + 3] = Math.round(alpha * 235);
      }
    }
    scCtx.putImageData(scImg, 0, 0);
    const sprayConeTex = new THREE.CanvasTexture(sprayConeCanvas);
    sprayConeTex.colorSpace = THREE.SRGBColorSpace;

    const sprayCoreGeo = new THREE.CylinderGeometry(0.08, 0.004, 1, 20, 1, true);
    sprayCoreGeo.translate(0, 0.5, 0);
    const sprayFanGeo = new THREE.CylinderGeometry(0.15, 0.006, 1, 24, 1, true);
    sprayFanGeo.translate(0, 0.5, 0);
    const sprayOuterMistGeo = new THREE.CylinderGeometry(0.19, 0.008, 1, 24, 1, true);
    sprayOuterMistGeo.translate(0, 0.5, 0);

    function createFlatFanWaterSpray({ parent, count, pointSize, fanScale = 1, seeds }) {
      const positions = new Float32Array(count * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        map: dropTex,
        size: pointSize,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      const points = new THREE.Points(geo, pMat);
      parent.add(points);

      const group = new THREE.Group();
      parent.add(group);
      const makeLayer = (layerGeo, color, opacity, sx, sz) => {
        const mat = new THREE.MeshBasicMaterial({
          map: sprayConeTex,
          color,
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(layerGeo, mat);
        mesh.scale.set(sx * fanScale, 1, sz * fanScale);
        group.add(mesh);
        return mat;
      };
      const coreMat = makeLayer(sprayCoreGeo, 0xf0f9ff, 0.96, 1.0, 0.10);
      const fanMat = makeLayer(sprayFanGeo, 0x38bdf8, 0.84, 1.0, 0.12);
      const outerMat = makeLayer(sprayOuterMistGeo, 0xbae6fd, 0.56, 1.0, 0.14);
      return { points, geo, pMat, group, coreMat, fanMat, outerMat, seeds, count };
    }

    const tmpSprayJet = new THREE.Vector3();
    const tmpSpraySide = new THREE.Vector3();
    const tmpSprayThin = new THREE.Vector3();
    const tmpSprayMat4 = new THREE.Matrix4();
    function orientFlatFanSpray(sprayRig, origin, target, pulse, intensity) {
      sprayRig.pMat.opacity = 0.96 * intensity * pulse;
      sprayRig.coreMat.opacity = 0.94 * intensity * pulse;
      sprayRig.fanMat.opacity = 0.78 * intensity * pulse;
      sprayRig.outerMat.opacity = 0.52 * intensity * pulse;
      tmpSprayJet.copy(target).sub(origin);
      const jetLen = Math.max(0.05, tmpSprayJet.length());
      tmpSprayJet.normalize();
      tmpSpraySide.set(0, 1, 0).cross(tmpSprayJet);
      if (tmpSpraySide.lengthSq() < 1e-5) tmpSpraySide.set(1, 0, 0);
      tmpSpraySide.normalize();
      tmpSprayThin.crossVectors(tmpSpraySide, tmpSprayJet).normalize();
      const fanWidth = THREE.MathUtils.clamp(jetLen / 0.34, 0.55, 1.15);
      sprayRig.group.position.copy(origin);
      sprayRig.group.scale.set(fanWidth, jetLen, fanWidth);
      sprayRig.group.quaternion.setFromRotationMatrix(tmpSprayMat4.makeBasis(tmpSpraySide, tmpSprayJet, tmpSprayThin));
    }

    const acSpraySeeds = Array.from({ length: 640 }, (_, i) => {
      const isRunoff = i >= 430;
      return {
        isRunoff,
        spreadX: isRunoff ? ((particleRng() - 0.5) * 0.34) : ((particleRng() - 0.5) * 0.24),
        spreadY: (particleRng() - 0.5) * 0.08,
        spreadZ: (particleRng() - 0.5) * 0.02,
        splashDrop: isRunoff ? (0.24 + particleRng() * 0.16) : (0.04 + particleRng() * 0.07),
        runoffStartY: 2.57 + particleRng() * 0.08,
        phase: particleRng(),
        speed: isRunoff ? (1.05 + particleRng() * 0.85) : (1.9 + particleRng() * 1.6),
      };
    });
    const acSpray = createFlatFanWaterSpray({ parent: acGroup, count: 640, pointSize: 0.026, fanScale: 1.0, seeds: acSpraySeeds });

    const washerSpraySeeds = Array.from({ length: 580 }, (_, i) => {
      const isRunoff = i >= 380;
      return {
        isRunoff,
        spreadX: isRunoff ? ((particleRng() - 0.5) * 0.26) : ((particleRng() - 0.5) * 0.22),
        spreadY: (particleRng() - 0.5) * 0.16,
        spreadZ: isRunoff ? ((particleRng() - 0.5) * 0.20) : ((particleRng() - 0.5) * 0.12),
        splashDrop: isRunoff ? (0.18 + particleRng() * 0.10) : (0.03 + particleRng() * 0.06),
        runoffStartY: 0.22 + particleRng() * 0.08,
        phase: particleRng(),
        speed: isRunoff ? (0.95 + particleRng() * 0.75) : (1.85 + particleRng() * 1.4),
      };
    });
    const washerSpray = createFlatFanWaterSpray({ parent: washerDisassembledRig, count: 580, pointSize: 0.036, fanScale: 0.85, seeds: washerSpraySeeds });
    washerSpray.points.visible = false;
    washerSpray.group.visible = false;

    // ================= 6. CAMERA PRESETS & INTERACTION STATE =================
    const CAMERA_PRESETS = {
      overview: {
        pos: new THREE.Vector3(0.42, 2.04, 10.60),
        target: new THREE.Vector3(0.32, 1.22, -0.05),
        posPhone: new THREE.Vector3(0.72, 1.72, 6.30),
        targetPhone: new THREE.Vector3(0.70, 1.35, -0.05),
      },
      ac: {
        pos: new THREE.Vector3(-0.35, 2.45, 5.35),
        target: new THREE.Vector3(-0.32, 2.28, -1.2),
      },
      washer: {
        pos: new THREE.Vector3(-0.82, 1.42, 4.95),
        target: new THREE.Vector3(-1.22, 0.78, 0.28),
      },
      fridge: {
        pos: new THREE.Vector3(1.62, 1.55, 6.10),
        target: new THREE.Vector3(2.24, 1.04, 0.35),
      },
      repair: {
        pos: new THREE.Vector3(-1.35, 2.54, 2.20),
        target: new THREE.Vector3(0.60, 2.06, -1.08),
      },
      install: {
        pos: new THREE.Vector3(-1.78, 2.46, 1.64),
        target: new THREE.Vector3(-1.56, 2.155, -1.24),
      },
      clean: {
        pos: new THREE.Vector3(0.96, 2.52, 3.14),
        target: new THREE.Vector3(0.24, 1.96, -1.0),
      },
      'washer-repair': {
        pos: new THREE.Vector3(-0.70, 1.65, 4.38),
        target: new THREE.Vector3(-1.10, 0.89, 0.35),
      },
      'washer-clean': {
        pos: new THREE.Vector3(-0.61, 1.56, 4.26),
        target: new THREE.Vector3(-1.06, 0.72, 0.76),
      },
      'fridge-repair': {
        pos: new THREE.Vector3(2.06, 1.38, 4.82),
        target: new THREE.Vector3(2.42, 1.05, 0.46),
      },
    };

    const MODE_EQUIPMENT_MAP = {
      repair: 'may-lanh',
      install: 'may-lanh',
      clean: 'may-lanh',
      'washer-repair': 'may-giat',
      'washer-clean': 'may-giat',
      'fridge-repair': 'tu-lanh',
      ac: 'may-lanh',
      washer: 'may-giat',
      fridge: 'tu-lanh',
    };
    const FOCUS_PIN_MAP = {
      ac: 'ac',
      repair: 'ac',
      install: 'ac',
      clean: 'ac',
      washer: 'washer',
      'washer-repair': 'washer',
      'washer-clean': 'washer',
      fridge: 'fridge',
      'fridge-repair': 'fridge',
    };

    let activeMode = initModeParam && CAMERA_PRESETS[initModeParam] ? initModeParam : 'overview';
    let activeFocus = initFocusParam && CAMERA_PRESETS[initFocusParam] ? initFocusParam : activeMode;
    let targetYaw = 0;
    let currentYaw = 0;
    let pointerNormX = 0;
    let pointerNormY = 0;
    let isDragging = false;
    let dragStartX = 0;
    let dragBaseYaw = 0;

    const currentCamPos = new THREE.Vector3();
    const currentCamTarget = new THREE.Vector3();

    const stageDock = root.querySelector('.stageDock');
    let dockLeftX = 0;
    let heroCopyRightX = 0;
    function updateDockLayout() {
      const stageWidth = wrap.clientWidth;
      if (!stageDock || window.innerWidth <= 720) {
        dockLeftX = 0;
      } else if (stageWidth > 0 && stageDock.offsetWidth > 0) {
        dockLeftX = stageDock.offsetLeft;
      } else {
        dockLeftX = 0;
      }
      const heroHeading = root.parentElement?.querySelector('h1');
      if (heroHeading && window.innerWidth > 1024 && stageWidth > 0) {
        const stageRect = wrap.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(heroHeading);
        const textRect = range.getBoundingClientRect();
        heroCopyRightX = textRect.width > 0 ? Math.max(0, textRect.right - stageRect.left) : 0;
      } else {
        heroCopyRightX = 0;
      }
    }
    updateDockLayout();

    // Exact 3D visual hull of all 3 service stations (outdoor + indoor AC & ladder technician,
    // front-load washer + technician + open tool kit, and open-door fridge + R32 gas bay + kneeling
    // technician), excluding background room walls, left balcony plant, and upper window frame.
    function collectOverviewSubjectPoints() {
      acFrontPivot.rotation.x = -1.08;
      cleaningRig.visible = true;
      acElectronics.visible = false;
      acServiceCover.visible = true;
      spiritLevel.visible = false;
      washerDisassembledRig.visible = false;
      washerDrumSpin.visible = true;
      washerDoorCabinetGroup.visible = true;
      washerEmptyTubGroup.visible = false;
      techKitGroup.visible = true;
      washerHatchLidPivot.rotation.z = 1.12;
      drainPumpBay.visible = false;
      washerDrainFlapPivot.rotation.y = 0.0;
      fridgeDiagMeter.visible = false;
      fridgeDoorPivot.rotation.y = 1.66;
      stageRoot.rotation.y = 0;
      applyTechnicianPose('overview', 0);
      seatKneePad(fridgeKneePad, fridgeTech);
      stageRoot.updateMatrixWorld(true);

      const rawPoints = [];
      const cornerTmp = new THREE.Vector3();
      const bonePosTmp = new THREE.Vector3();

      function pushMeshBounds(obj) {
        if (
          !obj.isMesh ||
          obj.isInstancedMesh ||
          obj.isPoints ||
          obj.renderOrder === -1 ||
          obj.userData?.tubeCfg
        ) {
          return;
        }
        if (obj.isSkinnedMesh) {
          if (typeof obj.getVertexPosition !== 'function') return;
          obj.skeleton?.update();
          const posAttr = obj.geometry?.attributes?.position;
          if (!posAttr || posAttr.count === 0) return;
          const step = obj.name?.includes('Footwear')
            ? 3
            : Math.max(1, Math.floor(posAttr.count / 240));
          for (let i = 0; i < posAttr.count; i += step) {
            obj.getVertexPosition(i, cornerTmp).applyMatrix4(obj.matrixWorld);
            rawPoints.push(
              new THREE.Vector3(cornerTmp.x - 0.025, Math.max(0, cornerTmp.y - 0.015), cornerTmp.z - 0.025),
              new THREE.Vector3(cornerTmp.x + 0.025, cornerTmp.y + 0.025, cornerTmp.z + 0.025),
            );
          }
          return;
        }
        const geo = obj.geometry;
        if (!geo) return;
        if (!geo.boundingBox) geo.computeBoundingBox();
        const bb = geo.boundingBox;
        if (!bb || bb.isEmpty()) return;
        for (let ix = 0; ix < 2; ix++) {
          const x = ix === 0 ? bb.min.x : bb.max.x;
          for (let iy = 0; iy < 2; iy++) {
            const y = iy === 0 ? bb.min.y : bb.max.y;
            for (let iz = 0; iz < 2; iz++) {
              const z = iz === 0 ? bb.min.z : bb.max.z;
              cornerTmp.set(x, y, z).applyMatrix4(obj.matrixWorld);
              rawPoints.push(new THREE.Vector3(cornerTmp.x, Math.max(0, cornerTmp.y), cornerTmp.z));
            }
          }
        }
      }

      function walkVisible(node) {
        if (!node || node.visible === false || node === acSpray.group || node === washerSpray.group) {
          return;
        }
        pushMeshBounds(node);
        for (let i = 0; i < node.children.length; i++) {
          walkVisible(node.children[i]);
        }
      }

      for (const stationRoot of [acGroup, stepLadderGroup, washerGroup, fridgeGroup]) {
        walkVisible(stationRoot);
      }

      const boneEnvelopes = [
        ['Head', 0.11, 0.17, 0.06],
        ['Spine2', 0.17, 0.10, 0.10],
        ['Hips', 0.17, 0.10, 0.10],
        ['LeftArm', 0.09, 0.09, 0.09],
        ['RightArm', 0.09, 0.09, 0.09],
        ['LeftForeArm', 0.08, 0.08, 0.08],
        ['RightForeArm', 0.08, 0.08, 0.08],
        ['LeftHand', 0.09, 0.09, 0.09],
        ['RightHand', 0.09, 0.09, 0.09],
        ['LeftLeg', 0.10, 0.08, 0.08],
        ['RightLeg', 0.10, 0.08, 0.08],
        ['LeftFoot', 0.11, 0.06, 0.06],
        ['RightFoot', 0.11, 0.06, 0.06],
        ['LeftToeBase', 0.10, 0.05, 0.04],
        ['RightToeBase', 0.10, 0.05, 0.04],
      ];

      for (const sampleT of [0, 1.9, 3.8, 5.7]) {
        applyTechnicianPose('overview', sampleT);
        seatKneePad(fridgeKneePad, fridgeTech);
        stageRoot.updateMatrixWorld(true);
        for (const rigNode of [technicianGroup, washerTech.root, fridgeTech.root, fridgeKneePad]) {
          walkVisible(rigNode);
        }
        for (const tech of [acTech, washerTech, fridgeTech]) {
          for (const [boneName, rXZ, rUp, rDown] of boneEnvelopes) {
            const bone = tech.boneByName[boneName];
            if (!bone) continue;
            bone.getWorldPosition(bonePosTmp);
            for (const sx of [-rXZ, rXZ]) {
              for (const sz of [-rXZ, rXZ]) {
                rawPoints.push(
                  new THREE.Vector3(bonePosTmp.x + sx, bonePosTmp.y + rUp, bonePosTmp.z + sz),
                  new THREE.Vector3(bonePosTmp.x + sx, Math.max(0, bonePosTmp.y - rDown), bonePosTmp.z + sz),
                );
              }
            }
          }
        }
      }

      applyTechnicianPose('overview', 0);
      seatKneePad(fridgeKneePad, fridgeTech);
      stageRoot.updateMatrixWorld(true);

      if (rawPoints.length === 0) {
        return [
          new THREE.Vector3(-2.73, 0, -1.62),
          new THREE.Vector3(-2.73, 3.04, -1.08),
          new THREE.Vector3(3.64, 0, 1.20),
          new THREE.Vector3(3.64, 3.04, 1.83),
        ];
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < rawPoints.length; i++) {
        const p = rawPoints[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const cols = 14;
      const rows = 10;
      const spanX = Math.max(1e-4, maxX - minX);
      const spanY = Math.max(1e-4, maxY - minY);
      const buckets = new Array(cols * rows);
      for (let i = 0; i < rawPoints.length; i++) {
        const p = rawPoints[i];
        const cx = Math.min(cols - 1, Math.max(0, Math.floor(((p.x - minX) / spanX) * cols)));
        const cy = Math.min(rows - 1, Math.max(0, Math.floor(((p.y - minY) / spanY) * rows)));
        const idx = cy * cols + cx;
        let b = buckets[idx];
        if (!b) {
          b = { minX: p, maxX: p, minY: p, maxY: p, minZ: p, maxZ: p };
          buckets[idx] = b;
        } else {
          if (p.x < b.minX.x) b.minX = p;
          if (p.x > b.maxX.x) b.maxX = p;
          if (p.y < b.minY.y) b.minY = p;
          if (p.y > b.maxY.y) b.maxY = p;
          if (p.z < b.minZ.z) b.minZ = p;
          if (p.z > b.maxZ.z) b.maxZ = p;
        }
      }
      const unique = new Set();
      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i];
        if (!b) continue;
        unique.add(b.minX);
        unique.add(b.maxX);
        unique.add(b.minY);
        unique.add(b.maxY);
        unique.add(b.minZ);
        unique.add(b.maxZ);
      }
      return Array.from(unique);
    }
    const overviewSubjectPoints = collectOverviewSubjectPoints();

    const heroSafeFrame = root.parentElement?.querySelector('[data-hero-safe-frame]') || null;
    const heroCopyEl = root.parentElement?.querySelector('[data-hero-copy]') || null;
    const heroChooserEl =
      root.closest('[class*="firstScreen"]')?.querySelector('[data-hero-chooser]') ||
      document.querySelector('[data-hero-chooser]') ||
      null;
    const mobileOverviewBtnEl = root.querySelector('.mobileOverviewBtn');
    const safeMetrics = {
      active: false,
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      fullWidth: 0,
      fullHeight: 0,
      cornerCutout: null,
    };
    function updateCameraSafeFrame() {
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      camera.aspect = w / h;
      const wrapRect = wrap.getBoundingClientRect();
      const vw = window.innerWidth;

      let left = vw <= 680 ? 8 : 16;
      let right = w - (vw <= 680 ? 8 : 16);
      let top = vw <= 680 ? 8 : 14;
      let bottom = h - (vw <= 680 ? 8 : 16);
      let cornerCutout = null;

      if (vw >= 1024 && w > 0) {
        if (heroSafeFrame) {
          const safeRect = heroSafeFrame.getBoundingClientRect();
          if (safeRect.width > 80 && safeRect.height > 80) {
            left = Math.max(left, safeRect.left - wrapRect.left);
            right = Math.min(right, safeRect.right - wrapRect.left);
          }
        }
        if (heroCopyEl) {
          const copyRect = heroCopyEl.getBoundingClientRect();
          if (copyRect.width > 40 && copyRect.right > wrapRect.left && copyRect.left < wrapRect.left + w * 0.6) {
            left = Math.max(left, (copyRect.right - wrapRect.left) + 18);
          }
        }
        if (stageDock) {
          const dockRect = stageDock.getBoundingClientRect();
          if (dockRect.width > 40 && dockRect.left < wrapRect.right && dockRect.left > wrapRect.left + w * 0.4) {
            right = Math.min(right, (dockRect.left - wrapRect.left) - 20);
          }
        }
        if (heroChooserEl) {
          const chooserRect = heroChooserEl.getBoundingClientRect();
          if (chooserRect.height > 20 && chooserRect.top < wrapRect.bottom && chooserRect.top > wrapRect.top + 120) {
            bottom = Math.min(bottom, (chooserRect.top - wrapRect.top) - 16);
          }
        }
      } else if (vw > 680 && w > 0) {
        if (stageDock) {
          const dockRect = stageDock.getBoundingClientRect();
          if (dockRect.width > 40 && dockRect.height > 20) {
            if (vw > 720 && dockRect.left > wrapRect.left + w * 0.45) {
              right = Math.min(right, (dockRect.left - wrapRect.left) - 20);
            } else if (dockRect.top > wrapRect.top + h * 0.45) {
              bottom = Math.min(bottom, (dockRect.top - wrapRect.top) - 16);
            }
          }
        }
        if (heroChooserEl) {
          const chooserRect = heroChooserEl.getBoundingClientRect();
          if (chooserRect.height > 20 && chooserRect.top < wrapRect.bottom && chooserRect.top > wrapRect.top + 120) {
            bottom = Math.min(bottom, (chooserRect.top - wrapRect.top) - 16);
          }
        }
      } else if (mobileOverviewBtnEl && w > 0) {
        const btnRect = mobileOverviewBtnEl.getBoundingClientRect();
        if (btnRect.width > 20 && btnRect.height > 14 && btnRect.right <= wrapRect.right + 4) {
          cornerCutout = {
            left: (btnRect.left - wrapRect.left) - 6,
            bottom: (btnRect.bottom - wrapRect.top) + 6,
          };
        }
      }

      if (right - left < 120) {
        const midX = Math.max(60, Math.min(w - 60, (left + right) * 0.5));
        left = Math.max(6, midX - 60);
        right = Math.min(w - 6, midX + 60);
      }
      if (bottom - top < 96) {
        const midY = Math.max(48, Math.min(h - 48, (top + bottom) * 0.5));
        top = Math.max(6, midY - 48);
        bottom = Math.min(h - 6, midY + 48);
      }

      const safeW = right - left;
      const safeH = bottom - top;
      const safeCenterX = left + safeW * 0.5;
      const safeCenterY = top + safeH * 0.5;
      const shiftX = (w * 0.5) - safeCenterX;
      const shiftY = (h * 0.5) - safeCenterY;

      if (Math.abs(shiftX) > 0.5 || Math.abs(shiftY) > 0.5) {
        camera.setViewOffset(w, h, shiftX, shiftY, w, h);
        safeMetrics.active = true;
      } else {
        camera.clearViewOffset();
        safeMetrics.active = false;
      }
      safeMetrics.left = left;
      safeMetrics.top = top;
      safeMetrics.right = right;
      safeMetrics.bottom = bottom;
      safeMetrics.width = safeW;
      safeMetrics.height = safeH;
      safeMetrics.fullWidth = w;
      safeMetrics.fullHeight = h;
      safeMetrics.cornerCutout = cornerCutout;
    }
    updateCameraSafeFrame();

    const fitRefOrigin = new THREE.Vector3(0.35, 1.50, -0.10);
    const fitViewDir = new THREE.Vector3(0.02, 0.08, 1.0).normalize();
    const fitWorldUp = new THREE.Vector3(0, 1, 0);
    const fitCamRight = new THREE.Vector3().crossVectors(fitWorldUp, fitViewDir).normalize();
    const fitCamUp = new THREE.Vector3().crossVectors(fitViewDir, fitCamRight).normalize();
    const fitTmpPt = new THREE.Vector3();
    const cachedOverviewFit = {
      key: '',
      pos: new THREE.Vector3(),
      target: new THREE.Vector3(),
    };
    function getAutoFitOverviewPreset(yaw = 0) {
      const fullH = Math.max(1, safeMetrics.fullHeight || wrap.clientHeight);
      const safeW = Math.max(100, safeMetrics.width || wrap.clientWidth);
      const safeH = Math.max(88, safeMetrics.height || fullH);
      const cutout = safeMetrics.cornerCutout;
      const quantizedYaw = Math.abs(yaw) < 0.002 ? 0 : Math.round(yaw * 250) / 250;
      const cacheKey = `${fullH}|${Math.round(safeW)}|${Math.round(safeH)}|${quantizedYaw}|${cutout ? `${Math.round(cutout.left)},${Math.round(cutout.bottom)}` : '0'}`;
      if (cachedOverviewFit.key === cacheKey) {
        return { pos: cachedOverviewFit.pos, target: cachedOverviewFit.target };
      }

      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const tanHalfVFull = Math.tan(vFovRad * 0.5);
      const focalPx = (fullH * 0.5) / tanHalfVFull;
      const alphaH = tanHalfVFull * (safeW / fullH);
      const alphaV = tanHalfVFull * (safeH / fullH);

      const swayAngles = quantizedYaw === 0 ? [-0.016, 0.016] : [quantizedYaw - 0.016, quantizedYaw + 0.016];
      const parallaxMarginX = window.innerWidth >= 1024 ? 0.05 : 0.02;
      const parallaxMarginY = window.innerWidth >= 1024 ? 0.028 : 0.015;

      const projX = [];
      const projY = [];
      const projZ = [];
      for (const ang of swayAngles) {
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        for (let i = 0; i < overviewSubjectPoints.length; i++) {
          const p = overviewSubjectPoints[i];
          const wx = p.x * cosA + p.z * sinA;
          const wy = p.y;
          const wz = -p.x * sinA + p.z * cosA;
          fitTmpPt.set(wx - fitRefOrigin.x, wy - fitRefOrigin.y, wz - fitRefOrigin.z);
          projX.push(fitTmpPt.dot(fitCamRight));
          projY.push(fitTmpPt.dot(fitCamUp));
          projZ.push(fitTmpPt.dot(fitViewDir));
        }
      }

      const count = projX.length;
      const safeCenterX = safeMetrics.left + safeW * 0.5;
      const safeCenterY = safeMetrics.top + safeH * 0.5;

      function solveAtDist(dist) {
        let uMin = -1e9;
        let uMax = 1e9;
        let vMin = -1e9;
        let vMax = 1e9;
        for (let i = 0; i < count; i++) {
          const depth = dist - projZ[i];
          if (depth <= 0.4) return null;
          const spanH = alphaH * depth;
          const spanV = alphaV * depth;
          const xi = projX[i];
          const yi = projY[i];
          const reqUMin = (xi + parallaxMarginX) - spanH;
          const reqUMax = (xi - parallaxMarginX) + spanH;
          const reqVMin = (yi + parallaxMarginY) - spanV;
          const reqVMax = (yi - parallaxMarginY) + spanV;
          if (reqUMin > uMin) uMin = reqUMin;
          if (reqUMax < uMax) uMax = reqUMax;
          if (reqVMin > vMin) vMin = reqVMin;
          if (reqVMax < vMax) vMax = reqVMax;
          if (uMin > uMax || vMin > vMax) return null;
        }
        const u = (uMin + uMax) * 0.5;
        const v = (vMin + vMax) * 0.5;
        if (cutout) {
          for (let i = 0; i < count; i++) {
            const depth = dist - projZ[i];
            const px = safeCenterX + ((projX[i] + parallaxMarginX - u) / depth) * focalPx;
            const py = safeCenterY - ((projY[i] + parallaxMarginY - v) / depth) * focalPx;
            if (px > cutout.left && py < cutout.bottom) return null;
          }
        }
        return { u, v };
      }

      let lo = 3.6;
      let hi = 24.0;
      let best = solveAtDist(hi) || { u: 0, v: 0 };
      for (let it = 0; it < 20; it++) {
        const mid = (lo + hi) * 0.5;
        const res = solveAtDist(mid);
        if (res) {
          hi = mid;
          best = res;
        } else {
          lo = mid;
        }
      }

      cachedOverviewFit.target
        .copy(fitRefOrigin)
        .addScaledVector(fitCamRight, best.u)
        .addScaledVector(fitCamUp, best.v);
      cachedOverviewFit.pos
        .copy(cachedOverviewFit.target)
        .addScaledVector(fitViewDir, hi);
      cachedOverviewFit.key = cacheKey;
      return { pos: cachedOverviewFit.pos, target: cachedOverviewFit.target };
    }

    function getPresetForViewport(key, yaw = 0) {
      if (key === 'overview') {
        return getAutoFitOverviewPreset(yaw);
      }
      const p = CAMERA_PRESETS[key] || CAMERA_PRESETS.overview;
      const aspect = wrap.clientWidth / Math.max(1, wrap.clientHeight);
      if (window.innerWidth <= 680) {
        const basePos = p.pos;
        const baseTarget = p.target;
        if (MODE_EQUIPMENT_MAP[key] && FOCUS_PIN_MAP[key] !== key) {
          const target = baseTarget.clone();
          const offset = basePos.clone().sub(baseTarget);
          const pullBack = Math.max(1.10, 1.45 / Math.max(0.9, aspect));
          return { pos: offset.multiplyScalar(pullBack).add(baseTarget), target };
        }
        if (aspect < 1.45) {
          const pullBack = Math.min(1.42, 1.42 / Math.max(0.85, aspect));
          const offset = basePos.clone().sub(baseTarget).multiplyScalar(pullBack);
          return { pos: baseTarget.clone().add(offset), target: baseTarget };
        }
        return { pos: basePos, target: baseTarget };
      }

      const fullH = Math.max(1, safeMetrics.fullHeight || wrap.clientHeight);
      const safeW = Math.max(120, safeMetrics.width || wrap.clientWidth);
      const safeH = Math.max(120, safeMetrics.height || fullH);
      const basePos = p.pos;
      const baseTarget = p.target;
      const fitScale = Math.min(1.65, Math.max(fullH / safeH, (1.36 * fullH) / safeW));
      const offset = basePos.clone().sub(baseTarget).multiplyScalar(fitScale);
      return { pos: baseTarget.clone().add(offset), target: baseTarget };
    }

    const initP = getPresetForViewport(activeFocus);
    currentCamPos.copy(initP.pos);
    currentCamTarget.copy(initP.target);

    function syncResettableState() {
      const isOverviewView = activeFocus === 'overview' && activeMode === 'overview';
      const isResettable = !isOverviewView || Math.abs(targetYaw) > 0.02;
      root.dataset.sceneView = isOverviewView ? 'overview' : activeFocus;
      root.dataset.sceneResettable = isResettable ? 'true' : 'false';
      const mobileOverviewBtn = root.querySelector('.mobileOverviewBtn');
      if (mobileOverviewBtn) {
        mobileOverviewBtn.setAttribute('aria-pressed', !isResettable ? 'true' : 'false');
      }
      return isOverviewView;
    }

    function syncControlHighlights(focusKey, modeKey) {
      const activePin = FOCUS_PIN_MAP[focusKey] || null;
      const isOverviewView = syncResettableState();
      root.querySelectorAll('.stageDockBtn[data-mode]').forEach((btn) => {
        const pressed = btn.dataset.mode === 'overview'
          ? isOverviewView
          : btn.dataset.mode === modeKey && !isOverviewView;
        btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      });
      root.querySelectorAll('.calloutPin').forEach((pin) => {
        pin.setAttribute('data-active', pin.dataset.focus === activePin ? 'true' : 'false');
      });
    }

    let shadowFrameTick = 0;
    let shadowForceDirty = false;

    function setServiceMode(modeKey) {
      activeMode = modeKey;
      activeFocus = modeKey;
      targetYaw = 0;
      shadowForceDirty = true;
      if (MODE_EQUIPMENT_MAP[modeKey]) updateEquipmentTray(MODE_EQUIPMENT_MAP[modeKey]);
      syncControlHighlights(activeFocus, activeMode);
    }

    function focusAppliance(focusKey) {
      activeFocus = focusKey;
      if (focusKey === 'overview' || (activeMode === 'washer-clean' && focusKey !== 'washer')) {
        activeMode = 'overview';
      }
      targetYaw = 0;
      shadowForceDirty = true;
      syncControlHighlights(activeFocus, activeFocus === 'overview' ? 'overview' : activeMode);
    }

    setServiceMode(activeMode);
    if (initFocusParam && CAMERA_PRESETS[initFocusParam]) {
      focusAppliance(initFocusParam);
      if (MODE_EQUIPMENT_MAP[initFocusParam]) updateEquipmentTray(MODE_EQUIPMENT_MAP[initFocusParam]);
    }

    // ================= 7. RAYCASTING & POINTER / TOUCH INTERACTION =================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const interactiveRoots = [acGroup, washerGroup, fridgeGroup, technicianGroup, washerTech.root, fridgeTech.root];
    let hoveredAppliance = null;
    let pointerActive = false;
    let raycastDirty = false;

    function pickHoveredAppliance() {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(interactiveRoots, true);
      if (hits.length > 0) {
        let obj = hits[0].object;
        while (obj && !obj.userData.appliance) obj = obj.parent;
        hoveredAppliance = obj?.userData?.appliance || null;
        wrap.style.cursor = hoveredAppliance ? 'pointer' : 'grab';
      } else {
        hoveredAppliance = null;
        wrap.style.cursor = 'grab';
      }
      raycastDirty = false;
    }

    function updatePointerNdc(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      pointerNormX = THREE.MathUtils.clamp(pointerNdc.x, -1, 1);
      pointerNormY = THREE.MathUtils.clamp(pointerNdc.y, -1, 1);
      pointerActive = true;
      raycastDirty = Math.abs(pointerNdc.x) <= 1 && Math.abs(pointerNdc.y) <= 1;
    }

    listen(wrap, 'pointerdown', (e) => {
      if (e.target !== renderer.domElement) return;
      updatePointerNdc(e.clientX, e.clientY);
      isDragging = true;
      dragStartX = e.clientX;
      dragBaseYaw = targetYaw;
    });
    listen(window, 'pointermove', (e) => {
      updatePointerNdc(e.clientX, e.clientY);
      if (isDragging) {
        const dx = (e.clientX - dragStartX) / Math.max(300, wrap.clientWidth);
        targetYaw = THREE.MathUtils.clamp(dragBaseYaw + dx * 1.35, -0.52, 0.52);
        syncResettableState();
      }
    });
    listen(window, 'pointerup', (e) => {
      if (isDragging && Math.abs(e.clientX - dragStartX) < 5) {
        if (raycastDirty) pickHoveredAppliance();
        if (hoveredAppliance) {
          focusAppliance(hoveredAppliance);
          if (hoveredAppliance === 'ac') updateEquipmentTray('may-lanh');
          if (hoveredAppliance === 'washer') updateEquipmentTray('may-giat');
          if (hoveredAppliance === 'fridge') updateEquipmentTray('tu-lanh');
        }
      }
      isDragging = false;
    });

    listen(wrap, 'touchstart', (e) => {
      if (e.touches.length === 1) {
        updatePointerNdc(e.touches[0].clientX, e.touches[0].clientY);
        dragStartX = e.touches[0].clientX;
        dragBaseYaw = targetYaw;
      }
    }, { passive: true });
    listen(wrap, 'touchmove', (e) => {
      if (e.touches.length === 1) {
        const dx = (e.touches[0].clientX - dragStartX) / Math.max(280, wrap.clientWidth);
        targetYaw = THREE.MathUtils.clamp(dragBaseYaw + dx * 1.2, -0.52, 0.52);
        syncResettableState();
      }
    }, { passive: true });

    // ================= 8. PROJECT 3D CALLOUT ANCHORS (CLEAR OF APPLIANCE FACES) =================
    const washerPin = getElement('pin-washer');
    const anchors = [
      { el: getElement('pin-ac'), localPos: new THREE.Vector3(0.26, 3.36, -1.25) },
      { el: washerPin, localPos: new THREE.Vector3(-1.93, 1.48, 0.48) },
      { el: getElement('pin-fridge'), localPos: new THREE.Vector3(2.38, 2.66, 0.25) },
    ];
    const tmpVec = new THREE.Vector3();
    const pinProjection = new THREE.Vector3();
    const washerPinClearance = [
      ['Head', 0.20], ['Spine2', 0.17], ['Hips', 0.20],
      ['LeftArm', 0.09], ['RightArm', 0.09],
      ['LeftForeArm', 0.07], ['RightForeArm', 0.07],
      ['LeftHand', 0.14], ['RightHand', 0.14],
      ['LeftLeg', 0.09], ['RightLeg', 0.09],
      ['LeftFoot', 0.12], ['RightFoot', 0.12],
    ];
    const projectedWasherTech = {};
    let washerPinWidth = washerPin.offsetWidth;
    let washerPinHeight = washerPin.offsetHeight;
    washerPinObserver = new ResizeObserver(() => {
      washerPinWidth = washerPin.offsetWidth;
      washerPinHeight = washerPin.offsetHeight;
    });
    washerPinObserver.observe(washerPin);

    function projectWasherTechnician(w, h) {
      const bounds = projectedWasherTech;
      bounds.left = bounds.top = Infinity;
      bounds.right = bounds.bottom = -Infinity;
      const focalLength = camera.projectionMatrix.elements[5] * h / 2;
      for (const [name, radius] of washerPinClearance) {
        washerTech.boneByName[name].getWorldPosition(pinProjection);
        pinProjection.applyMatrix4(camera.matrixWorldInverse);
        const depth = -pinProjection.z;
        if (depth <= camera.near) continue;
        const padding = radius * focalLength / depth;
        pinProjection.applyMatrix4(camera.projectionMatrix);
        const x = (pinProjection.x + 1) * w / 2;
        const y = (1 - pinProjection.y) * h / 2;
        bounds.left = Math.min(bounds.left, x - padding);
        bounds.right = Math.max(bounds.right, x + padding);
        bounds.top = Math.min(bounds.top, y - padding);
        bounds.bottom = Math.max(bounds.bottom, y + padding);
      }
      return bounds;
    }

    function positionWasherPin(x, y, minX, maxX, minY, maxY, w, h) {
      const bounds = projectWasherTechnician(w, h);
      // Include the active scale, the pin stem and a small visual gap.
      const halfWidth = washerPinWidth * 0.52 + 5;
      const above = washerPinHeight * 1.09 + 5;
      const below = 16;
      const overlaps = (x, y) => x + halfWidth > bounds.left && x - halfWidth < bounds.right &&
        y + below > bounds.top && y - above < bounds.bottom;
      if (!overlaps(x, y)) return [x, y];

      const candidates = [
        [bounds.left - halfWidth - 1, y],
        [x, bounds.top - below - 1],
        [bounds.right + halfWidth + 1, y],
        [x, bounds.bottom + above + 1],
      ];
      return candidates.find(([px, py]) => px >= minX && px <= maxX &&
        py >= minY && py <= maxY && !overlaps(px, py));
    }

    const pinHalfWidths = new Map();
    function updatePinMetrics() {
      for (const { el } of anchors) {
        if (el.offsetWidth > 0) {
          pinHalfWidths.set(el, el.offsetWidth * 0.5);
        }
      }
    }
    updatePinMetrics();

    function updateProjectedPins() {
      // Desktop & tablet (> 680px) hide floating callout pins so the 3D scene stays completely unobstructed.
      if (window.innerWidth > 680) return;
      // Mobile labels live below the canvas so they never cover an appliance,
      // including while the camera rotates or focuses on a service.
      if (window.innerWidth <= 680) {
        for (const a of anchors) {
          a.el.style.translate = '';
          a.el.style.opacity = '1';
          a.el.style.visibility = '';
          a.el.style.pointerEvents = 'auto';
          a.lastX = undefined;
          a.lastY = undefined;
        }
        return;
      }
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      const isDesktopWide = window.innerWidth > 1024;
      const hasRightRail = window.innerWidth > 720;
      const focusedPin = FOCUS_PIN_MAP[activeFocus] || null;
      const baseMinX = isDesktopWide ? w * 0.45 : 70;
      const getPinMinX = (el) => {
        if (!isDesktopWide || heroCopyRightX <= 0) return baseMinX;
        const halfW = pinHalfWidths.get(el) || 96;
        return Math.max(baseMinX, heroCopyRightX + halfW + 14);
      };
      const getPinMaxX = (el, pinMinX) => {
        if (!hasRightRail) return w - 108;
        if (dockLeftX > 0) {
          const halfW = pinHalfWidths.get(el) || (isDesktopWide ? 96 : 64);
          return Math.max(pinMinX, dockLeftX - halfW - 14);
        }
        return Math.max(pinMinX, w - (isDesktopWide ? 245 : 195));
      };
      for (const a of anchors) {
        tmpVec.copy(a.localPos);
        stageRoot.localToWorld(tmpVec);
        tmpVec.project(camera);
        if (tmpVec.z > 1) {
          a.el.style.opacity = '0';
          a.el.style.pointerEvents = 'none';
          continue;
        }
        const sx = (tmpVec.x * 0.5 + 0.5) * w;
        const sy = (-tmpVec.y * 0.5 + 0.5) * h;
        const minX = getPinMinX(a.el);
        const maxX = getPinMaxX(a.el, minX);
        const minY = isDesktopWide ? 78 : 74;
        const maxY = isDesktopWide ? h - 84 : h - 70;
        const offScreen = sx < minX - 24 || sx > w - 42 || sy < 38 || sy > maxY + 32;
        if (focusedPin && a.el.dataset.focus !== focusedPin && offScreen) {
          a.el.style.opacity = '0';
          a.el.style.pointerEvents = 'none';
          continue;
        }
        let clampedX = Math.max(minX, Math.min(maxX, sx));
        let clampedY = Math.max(minY, Math.min(maxY, sy));
        if (a.el === washerPin) {
          const position = positionWasherPin(clampedX, clampedY, minX, maxX, minY, maxY, w, h);
          a.el.style.visibility = position ? '' : 'hidden';
          if (!position) continue;
          [clampedX, clampedY] = position;
        }
        a.el.style.opacity = '1';
        a.el.style.pointerEvents = 'auto';
        a.px = clampedX;
        a.py = clampedY;
      }
      // Guarantee zero collision between AC & Fridge pins when both are visible
      const acAnchor = anchors[0];
      const fridgeAnchor = anchors[2];
      if (acAnchor.el.style.opacity !== '0' && fridgeAnchor.el.style.opacity !== '0' &&
          acAnchor.px !== undefined && fridgeAnchor.px !== undefined) {
        const xGap = isDesktopWide ? 185 : 120;
        const maxPinX = getPinMaxX(fridgeAnchor.el, getPinMinX(fridgeAnchor.el));
        if (Math.abs(fridgeAnchor.py - acAnchor.py) < 38 && Math.abs(fridgeAnchor.px - acAnchor.px) < xGap) {
          fridgeAnchor.py = Math.min(h - 70, acAnchor.py + (isDesktopWide ? 42 : 40));
          fridgeAnchor.px = Math.min(maxPinX, acAnchor.px + (isDesktopWide ? 168 : 92));
        }
      }
      // Apply GPU-composited translate instead of layout-triggering left/top.
      for (const a of anchors) {
        if (a.px === undefined || a.py === undefined) continue;
        if (a.lastX !== undefined && Math.abs(a.px - a.lastX) < 0.25 && Math.abs(a.py - a.lastY) < 0.25) continue;
        a.lastX = a.px;
        a.lastY = a.py;
        a.el.style.translate = `${a.px.toFixed(1)}px ${a.py.toFixed(1)}px`;
      }
    }

    // ================= 9. DETERMINISTIC FRAME & REALISTIC MOTION LOOP =================
    const dummy = new THREE.Object3D();
    const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReduced = reduceMotionQuery.matches;
    listen(reduceMotionQuery, 'change', (e) => { prefersReduced = e.matches; });

    let inspectCamOverride = null;
    function applySceneState(elapsed, dt, immediate = false) {
      const motion = prefersReduced && frozenTimeParam === null ? 0 : elapsed;

      const isOverview = activeFocus === 'overview';
      const preset = getPresetForViewport(activeFocus, isOverview ? targetYaw : 0);
      const maxPx = isOverview ? (window.innerWidth >= 1024 ? 0.045 : 0.018) : 0.12;
      const maxPy = isOverview ? (window.innerWidth >= 1024 ? 0.024 : 0.012) : 0.06;
      const pxShift = prefersReduced ? 0 : pointerNormX * maxPx;
      const pyShift = prefersReduced ? 0 : pointerNormY * maxPy;
      const desiredPos = tmpVec.copy(preset.pos).add(new THREE.Vector3(pxShift, pyShift, 0));
      if (inspectCamOverride) {
        camera.position.copy(inspectCamOverride.pos);
        camera.lookAt(inspectCamOverride.target);
        stageRoot.rotation.y = 0;
      } else {
        if (immediate) {
          currentCamPos.copy(desiredPos);
          currentCamTarget.copy(preset.target);
          currentYaw = targetYaw;
        } else {
          const lambda = 1 - Math.exp(-5.0 * Math.min(dt, 0.1));
          currentCamPos.lerp(desiredPos, lambda);
          currentCamTarget.lerp(preset.target, lambda);
          currentYaw = THREE.MathUtils.lerp(currentYaw, targetYaw, lambda);
        }
        camera.position.copy(currentCamPos);
        camera.lookAt(currentCamTarget);
        stageRoot.rotation.y = currentYaw + (prefersReduced ? 0 : Math.sin(motion * 0.32) * (isOverview ? 0.015 : 0.02));
      }

      const isCleanMode = activeMode === 'clean';
      const isInstallMode = activeMode === 'install';
      const isRepairMode = activeMode === 'repair';
      const isWasherCleanMode = activeMode === 'washer-clean';
      const isWasherRepairMode = activeMode === 'washer-repair';
      const isFridgeRepairMode = activeMode === 'fridge-repair';

      // AC indoor louvers, spinning cross-flow blower roller, PCB status LED & hinged upward front maintenance panel
      acVane.rotation.x = 0.28 + Math.sin(motion * 1.4) * 0.18;
      acBlowerRoller.rotation.x = motion * 11.0;
      acPcbLedMat.emissiveIntensity = isRepairMode ? 1.45 + Math.sin(motion * 7.5) * 0.65 : 0.65;
      condenserFan.rotation.z = -motion * 9.5;
      // The AC technician is still visible behind the washer and refrigerator.
      acFrontPivot.rotation.x = isInstallMode ? 0 : -1.08;
      cleaningRig.visible = !isInstallMode && !isRepairMode;
      acElectronics.visible = isRepairMode;
      acServiceCover.visible = !isRepairMode;
      spiritLevel.visible = isInstallMode;

      // Washer Disassembly & High-Pressure Drum Wash + Inverter/Pump Repair State
      washerDisassembledRig.visible = isWasherCleanMode;
      washerDrumSpin.visible = !isWasherCleanMode;
      washerDoorCabinetGroup.visible = !isWasherCleanMode;
      washerEmptyTubGroup.visible = isWasherCleanMode;
      techKitGroup.visible = !isWasherCleanMode;
      washerHatchLidPivot.rotation.z = isWasherCleanMode ? 0.0 : (isWasherRepairMode ? 1.24 : 1.12);
      drainPumpBay.visible = isWasherRepairMode;
      const drainFlapTarget = isWasherRepairMode ? 1.45 : 0.0;
      washerDrainFlapPivot.rotation.y = immediate ? drainFlapTarget : THREE.MathUtils.lerp(washerDrainFlapPivot.rotation.y, drainFlapTarget, 0.14);
      hatchDiagLedMat.emissiveIntensity = isWasherRepairMode ? 1.35 + Math.sin(motion * 6.0) * 0.55 : 0.35;

      // Fridge R32 Manifold Needles, Sight Glass & Evaporator Diagnostic Probe
      fridgeDiagMeter.visible = isFridgeRepairMode || activeFocus === 'fridge';
      const needleJitter = isFridgeRepairMode ? 0.12 : 0.05;
      const r32FlowPulse = Math.sin(motion * 0.83) * 0.04;
      manifoldNeedles.lo.pivot.rotation.z = manifoldNeedles.lo.base + r32FlowPulse + Math.sin(motion * 2.4) * needleJitter;
      manifoldNeedles.hi.pivot.rotation.z = manifoldNeedles.hi.base - r32FlowPulse * 0.8 + Math.cos(motion * 2.1) * needleJitter;
      sightGlassMat.emissiveIntensity = isFridgeRepairMode ? 0.95 + Math.sin(motion * 7.5) * 0.45 : 0.35 + Math.sin(motion * 4.2) * 0.15;

      applyTechnicianPose(activeMode, motion);
      gunFeedHose.visible = techGunGroup.visible && cleaningRig.visible;
      probeLeadTube.visible = isRepairMode;
      washerLeadTube.visible = wClampGroup.visible;
      washerProbeLead.visible = wProbeGroup.visible;
      washerGunHose.visible = isWasherCleanMode;

      stageRoot.updateMatrixWorld(true);
      if (gunFeedHose.visible) {
        const gBot = cablePoint(gunFeedHose, tGunPort);
        updateDynamicTube(gunFeedHose, [
          cleaningRig.worldToLocal(acPumpOutlet.getWorldPosition(new THREE.Vector3())),
          new THREE.Vector3(0.34, 0.074, -0.105),
          new THREE.Vector3(0.235, 0.022, -0.065),
          new THREE.Vector3(0.10, 0.022, -0.106),
          new THREE.Vector3(0.075, 0.16, -0.26),
          new THREE.Vector3(0.14, Math.max(0.95, gBot.y * 0.52), -0.66),
          cablePoint(gunFeedHose, tGunPort, -0.10),
          gBot,
        ]);
      }
      if (probeLeadTube.visible) {
        const pStart = cablePoint(probeLeadTube, tClampBottom);
        const pEnd = cablePoint(probeLeadTube, tProbeRear);
        const pMid1 = pStart.clone().lerp(pEnd, 0.32).add(new THREE.Vector3(-0.04, -0.14, 0.08));
        const pMid2 = pStart.clone().lerp(pEnd, 0.7).add(new THREE.Vector3(0.02, -0.1, 0.06));
        updateDynamicTube(probeLeadTube, [
          pStart,
          cablePoint(probeLeadTube, tClampBottom, -0.065),
          pMid1,
          pMid2,
          cablePoint(probeLeadTube, tProbeRear, -0.055),
          pEnd,
        ]);
      }
      if (washerLeadTube.visible) {
        // Loop past the glove and over the cabinet edge before reaching the terminal from above.
        const wLeadStart = cablePoint(washerLeadTube, wClampBottom);
        const wLeadOut = cablePoint(washerLeadTube, wClampBottom, -0.085);
        const sagY1 = THREE.MathUtils.clamp(wLeadOut.y - 0.015, 1.04, 1.24);
        const sagY2 = THREE.MathUtils.clamp(wLeadOut.y + 0.06, 1.18, 1.32);
        updateDynamicTube(washerLeadTube, [
          wLeadStart,
          wLeadOut,
          new THREE.Vector3(Math.max(-0.94, wLeadOut.x - 0.01), sagY1, 0.65),
          new THREE.Vector3(-1.00, sagY2, 0.65),
          new THREE.Vector3(-1.08, 1.43, 0.58),
          cablePoint(washerLeadTube, washerTestTerminal, 0.07),
          cablePoint(washerLeadTube, washerTestTerminal, 0.009),
        ]);
      }
      if (washerProbeLead.visible) {
        const start = cablePoint(washerProbeLead, wProbeSocket);
        const startOut = cablePoint(washerProbeLead, wProbeSocket, -0.05);
        const endOut = cablePoint(washerProbeLead, wProbeRear, -0.052);
        const end = cablePoint(washerProbeLead, wProbeRear);
        const mid1 = startOut.clone().lerp(endOut, 0.36).add(new THREE.Vector3(0.03, -0.08, 0.09));
        const mid2 = startOut.clone().lerp(endOut, 0.72).add(new THREE.Vector3(0.02, -0.04, 0.07));
        mid1.x = Math.max(-0.96, mid1.x);
        mid2.x = Math.max(-1.03, mid2.x);
        updateDynamicTube(washerProbeLead, [
          start,
          startOut,
          mid1,
          mid2,
          endOut,
          end,
        ]);
      }
      if (washerGunHose.visible) {
        const wGunBot = cablePoint(washerGunHose, wGunPort);
        updateDynamicTube(washerGunHose, [
          washerDisassembledRig.worldToLocal(washerPumpOutlet.getWorldPosition(new THREE.Vector3())),
          new THREE.Vector3(-1.67, 0.045, 1.57),
          new THREE.Vector3(-1.48, 0.026, 1.66),
          new THREE.Vector3(-0.85, 0.026, 1.56),
          new THREE.Vector3(-0.62, 0.11, 1.34),
          new THREE.Vector3(-0.62, Math.max(0.36, wGunBot.y * 0.62), 0.96),
          cablePoint(washerGunHose, wGunPort, -0.075),
          wGunBot,
        ]);
      }

      // Real atomized water jet spray particles shooting cleanly from AC Technician's Brass Nozzle -> Evaporator!
      const sprayActive = cleaningRig.visible;
      acSpray.points.visible = sprayActive;
      acSpray.group.visible = sprayActive;
      const sprayPulse = 0.92 + 0.08 * Math.sin(motion * 18);
      if (sprayActive) {
        const couplerPos = acGroup.worldToLocal(tBrassCoupler.getWorldPosition(tmpCouplerPos));
        const nozzleOrigin = acGroup.worldToLocal(tNozzleTip.getWorldPosition(tmpNozzlePos));
        tmpJetDir.copy(nozzleOrigin).sub(couplerPos).normalize();
        const dz = -1.155 - nozzleOrigin.z;
        const tHit = tmpJetDir.z < -0.08 ? THREE.MathUtils.clamp(dz / tmpJetDir.z, 0.14, 0.55) : 0.30;
        const coilTarget = acSweepTarget.copy(nozzleOrigin).addScaledVector(tmpJetDir, tHit);
        coilTarget.x = THREE.MathUtils.clamp(coilTarget.x, -0.46, 0.52);
        coilTarget.y = THREE.MathUtils.clamp(coilTarget.y, 2.65, 2.86);
        coilTarget.z = THREE.MathUtils.clamp(coilTarget.z, -1.19, -1.14);
        orientFlatFanSpray(acSpray, nozzleOrigin, coilTarget, sprayPulse, isCleanMode ? 1.0 : 0.90);
        const sPosAttr = acSpray.geo.getAttribute('position');
        for (let i = 0; i < acSpray.count; i++) {
          const sd = acSpray.seeds[i];
          const prog = (sd.phase + motion * sd.speed) % 1.0;
          if (sd.isRunoff) {
            const dropT = prog * prog;
            sPosAttr.setXYZ(
              i,
              THREE.MathUtils.clamp(coilTarget.x + sd.spreadX, -0.52, 0.58),
              sd.runoffStartY - dropT * sd.splashDrop,
              -1.24 + sd.spreadZ * 0.6 - dropT * 0.055
            );
          } else {
            const flight = Math.min(1, prog / 0.72);
            const splash = Math.max(0, (prog - 0.72) / 0.28);
            sPosAttr.setXYZ(
              i,
              THREE.MathUtils.lerp(nozzleOrigin.x, coilTarget.x + sd.spreadX, flight) + sd.spreadX * splash * 0.22,
              THREE.MathUtils.lerp(nozzleOrigin.y, coilTarget.y + sd.spreadY, flight) - splash * sd.splashDrop,
              THREE.MathUtils.lerp(nozzleOrigin.z, coilTarget.z + sd.spreadZ, flight) + splash * 0.012
            );
          }
        }
        sPosAttr.needsUpdate = true;
      }

      // Disassembled Washing Machine Stainless Drum High-Pressure Wash Jet & Mist!
      washerSpray.points.visible = isWasherCleanMode;
      washerSpray.group.visible = isWasherCleanMode;
      if (isWasherCleanMode) {
        const wCouplerPos = washerDisassembledRig.worldToLocal(wBrassCoupler.getWorldPosition(tmpCouplerPos));
        const wNozOrigin = washerDisassembledRig.worldToLocal(wNozzleTip.getWorldPosition(tmpNozzlePos));
        tmpJetDir.copy(wNozOrigin).sub(wCouplerPos).normalize();
        const wProjDist = THREE.MathUtils.clamp(
          tmpDrumOffset.copy(washerWashTarget).sub(wNozOrigin).dot(tmpJetDir),
          0.18,
          0.46
        );
        const wDrumTarget = washerSweepTarget.copy(wNozOrigin).addScaledVector(tmpJetDir, wProjDist);
        // Keep the spray on the drum even at the wrist's maximum bend.
        wDrumTarget.y = THREE.MathUtils.clamp(wDrumTarget.y, 0.19, 0.48);
        orientFlatFanSpray(washerSpray, wNozOrigin, wDrumTarget, sprayPulse, 1.0);
        const wPosAttr = washerSpray.geo.getAttribute('position');
        for (let i = 0; i < washerSpray.count; i++) {
          const sd = washerSpray.seeds[i];
          const prog = (sd.phase + motion * sd.speed) % 1.0;
          if (sd.isRunoff) {
            const dropT = prog * prog;
            wPosAttr.setXYZ(
              i,
              -1.14 + sd.spreadX,
              Math.max(0.02, sd.runoffStartY - dropT * sd.splashDrop),
              1.12 + sd.spreadZ
            );
          } else {
            const flight = Math.min(1, prog / 0.72);
            const splash = Math.max(0, (prog - 0.72) / 0.28);
            wPosAttr.setXYZ(
              i,
              THREE.MathUtils.lerp(wNozOrigin.x, wDrumTarget.x + sd.spreadX, flight) + sd.spreadX * splash * 0.18,
              THREE.MathUtils.lerp(wNozOrigin.y, wDrumTarget.y + sd.spreadY, flight) + splash * 0.04 - splash * splash * 0.07,
              THREE.MathUtils.lerp(wNozOrigin.z, wDrumTarget.z + sd.spreadZ, flight) + splash * 0.025
            );
          }
        }
        wPosAttr.needsUpdate = true;
        extractedDrumGroup.rotation.z = 0.08 + Math.sin(motion * 1.4) * 0.03;
      }

      // Front-Load Washing Machine Stainless Drum & Lower Soapy Foam (runs bidirectional diagnostic test cycle in Washer-Repair)
      washerDrumSpin.rotation.z = isWasherRepairMode ? Math.sin(motion * 2.2) * 0.72 : -motion * (isCleanMode ? 5.2 : 2.6);
      for (let i = 0; i < bubbleCount; i++) {
        const b = bubbleData[i];
        const ang = b.a + Math.sin(motion * 2.2 + b.phase) * 0.22;
        dummy.position.set(Math.cos(ang) * b.r, Math.sin(ang) * b.r, b.z);
        dummy.scale.setScalar(b.s * (0.9 + 0.15 * Math.sin(motion * 4 + i)));
        dummy.updateMatrix();
        bubbleMesh.setMatrixAt(i, dummy.matrix);
      }
      bubbleMesh.instanceMatrix.needsUpdate = true;

      // Refrigerator Door swings outward-right (+1.56 rad) in fridge-repair/focus so cold interior, thermometer & manifold bay stay clear
      const openAngle = isFridgeRepairMode ? 1.56 : (activeFocus === 'fridge' ? 1.76 : (isInstallMode ? 0.36 : (isRepairMode ? 1.04 : 1.66)));
      fridgeDoorPivot.rotation.y = openAngle + Math.sin(motion * 0.8) * 0.018;

      // Hover Highlight & Raycasting (only when pointer has moved to avoid SkinnedMesh raycasts on frame 1 / idle)
      if (!isDragging && frozenTimeParam === null && pointerActive && raycastDirty) {
        pickHoveredAppliance();
      }

      if (renderer.shadowMap.enabled) {
        shadowFrameTick = (shadowFrameTick + 1) & 1;
        if (immediate || shadowForceDirty || shadowFrameTick === 0) {
          renderer.shadowMap.needsUpdate = true;
          shadowForceDirty = false;
        }
      }

      renderer.render(scene, camera);
      updateProjectedPins();
    }

    const statsProjTmp = new THREE.Vector3();
    function syncDomRenderStats() {
      if (!renderer || disposed) return;
      root.dataset.renderCalls = String(renderer.info.render.calls);
      root.dataset.renderTriangles = String(renderer.info.render.triangles);
      root.dataset.renderGeometries = String(renderer.info.memory.geometries);
      root.dataset.renderTextures = String(renderer.info.memory.textures);
      root.dataset.renderDpr = renderer.getPixelRatio().toFixed(2);
      root.dataset.shadowsActive = renderer.shadowMap.enabled ? 'true' : 'false';
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      let minPx = Infinity, maxPx = -Infinity, minPy = Infinity, maxPy = -Infinity;
      for (let i = 0; i < overviewSubjectPoints.length; i++) {
        statsProjTmp.copy(overviewSubjectPoints[i]);
        stageRoot.localToWorld(statsProjTmp);
        statsProjTmp.project(camera);
        const px = (statsProjTmp.x * 0.5 + 0.5) * w;
        const py = (-statsProjTmp.y * 0.5 + 0.5) * h;
        if (px < minPx) minPx = px;
        if (px > maxPx) maxPx = px;
        if (py < minPy) minPy = py;
        if (py > maxPy) maxPy = py;
      }
      root.dataset.safeFrame = `${safeMetrics.left.toFixed(1)},${safeMetrics.top.toFixed(1)},${safeMetrics.right.toFixed(1)},${safeMetrics.bottom.toFixed(1)}`;
      root.dataset.subjectFrame = `${minPx.toFixed(1)},${minPy.toFixed(1)},${maxPx.toFixed(1)},${maxPy.toFixed(1)}`;
    }

    function handleResize() {
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      updateDockLayout();
      updatePinMetrics();
      camera.aspect = w / h;
      updateCameraSafeFrame();
      camera.updateProjectionMatrix();
      resizeRenderer(w, h);
      shadowForceDirty = true;
      if (frozenTimeParam !== null) {
        applySceneState(parseFloat(frozenTimeParam) || 0, 0.016, true);
      } else if (!inspectCamOverride) {
        const isOverview = activeFocus === 'overview';
        const nextP = getPresetForViewport(activeFocus, isOverview ? targetYaw : 0);
        currentCamPos.copy(nextP.pos);
        currentCamTarget.copy(nextP.target);
        camera.position.copy(currentCamPos);
        camera.lookAt(currentCamTarget);
        camera.updateMatrixWorld(true);
      }
      syncDomRenderStats();
    }
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(wrap);
    if (heroSafeFrame) resizeObserver.observe(heroSafeFrame);
    if (heroCopyEl) resizeObserver.observe(heroCopyEl);
    if (heroChooserEl) resizeObserver.observe(heroChooserEl);
    if (stageDock) resizeObserver.observe(stageDock);
    if (mobileOverviewBtnEl) resizeObserver.observe(mobileOverviewBtnEl);
    for (const { el } of anchors) resizeObserver.observe(el);
    listen(window, 'resize', handleResize);

    // Drop shadows before reducing pixel density. Restore detail after a sustained recovery.
    let emaFrameDt = 0.0166;
    let slowFrameStreak = 0;
    let smoothFrameStreak = 0;
    let statsSyncCounter = 0;

    const clock = new THREE.Clock();
    let isHeroVisible = true;
    let loopRunning = false;
    const renderTick = () => {
      if (disposed || document.hidden || !isHeroVisible) {
        stopRenderLoop();
        return;
      }
      const rawDt = clock.getDelta();
      // Ignore tab-focus / idle spikes (> 120ms) when measuring GPU frame budget
      if (rawDt > 0.004 && rawDt < 0.12) {
        emaFrameDt = emaFrameDt * 0.92 + rawDt * 0.08;
        const currentDpr = renderer.getPixelRatio();
        if (emaFrameDt > 0.0225) {
          slowFrameStreak++;
          if (slowFrameStreak >= 42) {
            slowFrameStreak = 0;
            emaFrameDt = 0.017;
            if (renderer.shadowMap.enabled) {
              renderer.shadowMap.enabled = false;
              keySun.castShadow = false;
              scene.traverse((o) => {
                if (o.material) {
                  const mats = Array.isArray(o.material) ? o.material : [o.material];
                  mats.forEach((m) => { if (m) m.needsUpdate = true; });
                }
              });
              syncDomRenderStats();
            } else if (currentDpr > minDpr) {
              renderer.setPixelRatio(Math.max(minDpr, currentDpr - 0.25));
              syncDomRenderStats();
            }
          }
        } else {
          slowFrameStreak = Math.max(0, slowFrameStreak - 1);
        }
        if (currentDpr < targetDpr && emaFrameDt < 0.0185) {
          if (++smoothFrameStreak >= 240) {
            smoothFrameStreak = 0;
            renderer.setPixelRatio(Math.min(targetDpr, currentDpr + 0.25));
            syncDomRenderStats();
          }
        } else {
          smoothFrameStreak = 0;
        }
      }
      const dt = Math.min(rawDt, 0.05);
      applySceneState(clock.getElapsedTime(), dt, false);
      if (++statsSyncCounter >= 90) {
        statsSyncCounter = 0;
        syncDomRenderStats();
      }
    };
    const stopRenderLoop = () => {
      if (!loopRunning) return;
      loopRunning = false;
      renderer.setAnimationLoop(null);
    };
    const startRenderLoop = () => {
      if (disposed || frozenTimeParam !== null || loopRunning || document.hidden || !isHeroVisible) return;
      loopRunning = true;
      clock.getDelta();
      renderer.setAnimationLoop(renderTick);
    };
    const onVisibilityChange = () => {
      if (document.hidden) stopRenderLoop();
      else startRenderLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange, { signal: listeners.signal });
    if (typeof IntersectionObserver === 'function') {
      visObs = new IntersectionObserver(([entry]) => {
        isHeroVisible = Boolean(entry?.isIntersecting);
        if (isHeroVisible) startRenderLoop();
        else stopRenderLoop();
      }, { threshold: 0.05 });
      visObs.observe(wrap);
    }

    // Progressive High-Res Procedural Texture Upgrade after Frame 1 paints (0 ms impact on initial load!)
    function swapTexture(mat, slot, nextTex) {
      const prev = mat[slot];
      mat[slot] = nextTex;
      if (prev && prev !== nextTex) prev.dispose();
    }
    function scheduleProgressiveUpgrades() {
      const hwCores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
      const isCapableDevice = hwCores >= 6 || window.innerWidth >= 1024;
      const tasks = [
        // 1. Hairline brushed stainless steel (Fridge doors/sides, AC bracket, ladder) 256 -> 1024
        () => {
          const hi = makeBrushedMetalMaps([202, 210, 220], true, 1024);
          swapTexture(matBrushedSteel, 'map', hi.map);
          swapTexture(matBrushedSteel, 'roughnessMap', hi.roughnessMap);
          swapTexture(matBrushedSteel, 'normalMap', hi.normalMap);
        },
        // 2. AC Evaporator cooling micro-fins 256x128 -> 1024x512
        () => {
          const hi = makeEvaporatorCoilMaps(1024, 512);
          swapTexture(coilMat, 'map', hi.map);
          swapTexture(coilMat, 'normalMap', hi.normalMap);
        },
        // 3. Washing machine stainless honeycomb drum 256 -> 1024 + Washer Direct-Drive PCB 256 -> 512
        () => {
          const hi = makeHoneycombDrumMaps(isCapableDevice ? 1024 : 512);
          swapTexture(drumWallMat, 'map', hi.map);
          swapTexture(drumWallMat, 'normalMap', hi.normalMap);
          swapTexture(washerPcbMat, 'map', makeWasherPcbTexture(512));
        },
        // 4. Architectural Calacatta glazed porcelain floor tiles 512 -> 1024
        () => {
          if (!isCapableDevice || !floorMat) return;
          const hiFloor = makeFloorTileMaps(1024);
          swapTexture(floorMat, 'map', hiFloor.map);
          swapTexture(floorMat, 'normalMap', hiFloor.normalMap);
          swapTexture(floorMat, 'roughnessMap', hiFloor.roughnessMap);
        },
        // 5. Technician uniform shirt embroidery & reflective piping atlas 1024 -> 2048
        () => {
          swapTexture(matUniformTorso, 'map', makeUniformShirtAtlas(2048));
        },
        // 6. Technician cloth normal map (shirt, sleeves, collar, cap, gloves) 256 -> 512
        () => {
          const prev = matUniformNavy.normalMap;
          const next = makeClothNormalMap(512);
          matUniformNavy.normalMap = next;
          matUniformTorso.normalMap = next;
          matCapVisor.normalMap = next;
          matCargoPocket.normalMap = next;
          matNitrileGlove.normalMap = next;
          if (sharedGlbMats.Wolf3D_Outfit_Bottom?.normalMap === prev) {
            sharedGlbMats.Wolf3D_Outfit_Bottom.normalMap = next;
          }
          if (prev && prev !== next) prev.dispose();
        },
        // 7. AC Inverter PCB silkscreen & traces 256x384 -> 512x768 + R32 Manifold pressure dials 512 -> 1024
        () => {
          swapTexture(acPcbMat, 'map', makeAcPcbTexture(512, 768));
          if (dialFaceMeshes.lo) swapTexture(dialFaceMeshes.lo, 'map', makeManifoldDialTexture('LO', '#0284c7', null, 1024));
          if (dialFaceMeshes.hi) swapTexture(dialFaceMeshes.hi, 'map', makeManifoldDialTexture('HI', '#dc2626', null, 1024));
        },
        // 8. AC cleaning tarp pleats & droplets 256 -> 512 + Cap embroidered badge 512 -> 1024
        () => {
          const hiTarp = makeTarpPleatMaps(512);
          swapTexture(tarpMat, 'map', hiTarp.map);
          swapTexture(tarpMat, 'normalMap', hiTarp.normalMap);
          swapTexture(matCapEmblem, 'map', makeCapBadgeTexture(1024));
        },
        // 9. Upgrade the wider desktop canvas and add shadows if the frame budget allows.
        () => {
          if (isCapableDevice && emaFrameDt < 0.020) {
            desktopDprLimit = 2;
            resizeRenderer(Math.max(1, wrap.clientWidth), Math.max(1, wrap.clientHeight));
            if (!prefersReduced && window.innerWidth >= 768) {
              keySun.castShadow = true;
              renderer.shadowMap.enabled = true;
              renderer.shadowMap.needsUpdate = true;
              shadowForceDirty = true;
              scene.traverse((o) => {
                if (o.material) {
                  const mats = Array.isArray(o.material) ? o.material : [o.material];
                  mats.forEach((m) => { if (m) m.needsUpdate = true; });
                }
              });
            }
          }
          applySceneState(clock.getElapsedTime(), 0.016, false);
          syncDomRenderStats();
        },
      ];

      let idx = 0;
      const runNext = () => {
        if (disposed || signal.aborted || idx >= tasks.length) return;
        const step = tasks[idx++];
        try {
          step();
        } catch {
          return;
        }
        if (idx < tasks.length) queueNext(45);
      };
      const queueNext = (delayMs) => {
        if (disposed || signal.aborted) return;
        if (typeof window.requestIdleCallback === 'function') {
          const handle = { idle: true, id: 0 };
          handle.id = window.requestIdleCallback(() => {
            pendingUpgradeTimers.delete(handle);
            runNext();
          }, { timeout: delayMs + 250 });
          pendingUpgradeTimers.add(handle);
        } else {
          const handle = { idle: false, id: 0 };
          handle.id = window.setTimeout(() => {
            pendingUpgradeTimers.delete(handle);
            runNext();
          }, delayMs);
          pendingUpgradeTimers.add(handle);
        }
      };
      queueNext(60);
    }

    // Finish parallel shader compilation for the technician materials before painting frame 1.
    if (typeof renderer.compileAsync === 'function') {
      await renderer.compileAsync(scene, camera);
      signal.throwIfAborted();
    }

    if (frozenTimeParam !== null) {
      const tVal = parseFloat(frozenTimeParam) || 0;
      applySceneState(tVal, 0.016, true);
      syncDomRenderStats();
    } else {
      // Paint frame 1 before resolving so the poster never swaps out to an unrendered canvas.
      applySceneState(0, 0.016, true);
      syncDomRenderStats();
      scheduleProgressiveUpgrades();
      startRenderLoop();
    }

    const api = {
      setMode: setServiceMode,
      focus: focusAppliance,
      renderAt: (t) => applySceneState(t, 0.016, true),
      inspectView: (p, t) => {
        inspectCamOverride = p && t ? { pos: new THREE.Vector3(...p), target: new THREE.Vector3(...t) } : null;
        applySceneState(frozenTimeParam !== null ? parseFloat(frozenTimeParam) || 0 : 1.2, 0.016, true);
      },
      getTelemetry: () => {
        stageRoot.updateMatrixWorld(true);
        const w = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((n) => +n.toFixed(3));
        const acRaw = acTech.getShoeStats(stepLadderGroup);
        const shoeStats = {
          leftMinY: acRaw.leftMinY,
          leftMaxY: acRaw.leftMaxY,
          leftLadZ: acRaw.leftRefZ,
          rightMinY: acRaw.rightMinY,
          rightMaxY: acRaw.rightMaxY,
          rightLadZ: acRaw.rightRefZ,
        };
        const st = activeMode === 'install' ? ladderLevels[1] : ladderLevels[2];
        return {
          mode: activeMode,
          techPos: technicianGroup.position.toArray().map((n) => +n.toFixed(3)),
          leftAnkle: w(boneByName.LeftFoot),
          rightAnkle: w(boneByName.RightFoot),
          shoeStats,
          activeStep: { y: st.y, zMin: +(st.z - st.d * 0.5).toFixed(3), zMax: +(st.z + st.d * 0.5).toFixed(3) },
          leftHand: w(boneByName.LeftHand),
          rightHand: w(boneByName.RightHand),
          nozzleTip: w(tNozzleTip),
          probeTip: w(tProbeTip),
          pcbCenter: w(pcbFace),
          wrenchJaw: w(tWrenchJawCenter),
          flareNutApprox: w(flareNut),
          wristStats: acTech.getWristStats(),
          washerTech: {
            pos: washerTech.root.position.toArray().map((n) => +n.toFixed(3)),
            shoeStats: washerTech.getShoeStats(stageRoot),
            wristStats: washerTech.getWristStats(),
            leftHand: w(washerTech.boneByName.LeftHand),
            rightHand: w(washerTech.boneByName.RightHand),
            probeTip: w(wProbeTip),
            sprayNozzleTip: w(wNozzleTip),
            extractedDrumCenter: w(extractedDrumGroup),
            washerTerminal: w(washerTestTerminal),
          },
          fridgeTech: {
            pos: fridgeTech.root.position.toArray().map((n) => +n.toFixed(3)),
            shoeStats: fridgeTech.getShoeStats(stageRoot),
            leftKnee: w(fridgeTech.boneByName.LeftLeg),
            rightKnee: w(fridgeTech.boneByName.RightLeg),
            wristStats: fridgeTech.getWristStats(),
            leftHand: w(fridgeTech.boneByName.LeftHand),
            rightHand: w(fridgeTech.boneByName.RightHand),
            tankValveWorld: w(valveWheelRing),
            manifoldWorld: w(manifoldBody),
          },
        };
      },
      getStats: () => {
        const w = Math.max(1, wrap.clientWidth);
        const h = Math.max(1, wrap.clientHeight);
        const projTmp = new THREE.Vector3();
        let minPx = Infinity, maxPx = -Infinity, minPy = Infinity, maxPy = -Infinity;
        for (let i = 0; i < overviewSubjectPoints.length; i++) {
          projTmp.copy(overviewSubjectPoints[i]);
          stageRoot.localToWorld(projTmp);
          projTmp.project(camera);
          const px = (projTmp.x * 0.5 + 0.5) * w;
          const py = (-projTmp.y * 0.5 + 0.5) * h;
          if (px < minPx) minPx = px;
          if (px > maxPx) maxPx = px;
          if (py < minPy) minPy = py;
          if (py > maxPy) maxPy = py;
        }
        return {
          memory: renderer.info.memory,
          render: renderer.info.render,
          mode: activeMode,
          focus: activeFocus,
          viewYaw: stageRoot.rotation.y,
          safeFrame: {
            left: +safeMetrics.left.toFixed(1),
            top: +safeMetrics.top.toFixed(1),
            right: +safeMetrics.right.toFixed(1),
            bottom: +safeMetrics.bottom.toFixed(1),
            width: +safeMetrics.width.toFixed(1),
            height: +safeMetrics.height.toFixed(1),
          },
          projectedSubject: {
            left: +minPx.toFixed(1),
            top: +minPy.toFixed(1),
            right: +maxPx.toFixed(1),
            bottom: +maxPy.toFixed(1),
            width: +(maxPx - minPx).toFixed(1),
            height: +(maxPy - minPy).toFixed(1),
          },
        };
      },
      dispose: disposeScene,
    };
      signal.throwIfAborted();
      signal.addEventListener('abort', disposeScene, { once: true });
      return api;
  } catch (error) {
    disposeScene();
    throw error;
  }
}
