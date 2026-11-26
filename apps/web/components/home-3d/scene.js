// Adapted from the approved output/home-3d-preview scene. Pose, contact and cap geometry are shared unchanged.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HOME_3D_MODEL_URL } from './constants';


/** Mount one self-contained scene. The caller owns the AbortSignal and the surrounding React UI. */
export async function mountHomeScene(root, { signal, onEquipmentChange, modelBufferPromise }) {
  // Skip shadow render passes and contact-shadow textures for a lighter first frame.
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
  const loadedRoots = new Set();
  const getElement = (id) => root.querySelector('#' + id);
  const listen = (target, event, callback, options = {}) =>
    target.addEventListener(event, callback, { ...options, signal: listeners.signal });

  function disposeScene() {
    if (disposed) return;
    disposed = true;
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
    function roundedBox(w, h, d, segments = 2, radius = 0.01) {
      const maxDim = Math.max(w, h, d);
      const cappedSeg = maxDim >= 0.7 ? Math.min(segments, 3) : Math.min(segments, 2);
      const key = `${w}|${h}|${d}|${cappedSeg}|${radius}`;
      let geo = roundedBoxCache.get(key);
      if (!geo) {
        geo = new RoundedBoxGeometry(w, h, d, cappedSeg, radius);
        roundedBoxCache.set(key, geo);
      }
      return geo;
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
      tex.anisotropy = 4;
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
        tex.anisotropy = 4;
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
      tex.anisotropy = 4;
      if (repeatX !== 1 || repeatY !== 1) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
      }
      tex.needsUpdate = true;
      return tex;
    }

    function makeBrushedMetalMaps(baseRgb = [184, 194, 206], vertical = true) {
      const rng = createRng(410);
      const size = 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const roughH = vertical ? 2 : size;
      const { c: roughC, ctx: roughCtx } = makeCanvas(size, roughH, true);

      const grad = vertical
        ? mapCtx.createLinearGradient(0, 0, size, 0)
        : mapCtx.createLinearGradient(0, 0, 0, size);
      const [r, g, b] = baseRgb;
      grad.addColorStop(0, `rgb(${r - 12}, ${g - 11}, ${b - 10})`);
      grad.addColorStop(0.35, `rgb(${r + 8}, ${g + 8}, ${b + 9})`);
      grad.addColorStop(0.65, `rgb(${r - 5}, ${g - 5}, ${b - 4})`);
      grad.addColorStop(1, `rgb(${r + 4}, ${g + 5}, ${b + 6})`);
      mapCtx.fillStyle = grad;
      mapCtx.fillRect(0, 0, size, size);

      roughCtx.fillStyle = 'rgb(72,72,72)';
      roughCtx.fillRect(0, 0, size, roughH);

      for (let i = 0; i < 900; i++) {
        const pos = rng() * size;
        const delta = Math.round((rng() - 0.5) * 26);
        const alpha = 0.08 + rng() * 0.14;
        mapCtx.strokeStyle = `rgba(${r + delta}, ${g + delta}, ${b + delta}, ${alpha})`;
        mapCtx.lineWidth = 0.6 + rng() * 0.9;
        mapCtx.beginPath();
        if (vertical) {
          mapCtx.moveTo(pos, 0);
          mapCtx.lineTo(pos + (rng() - 0.5) * 1.0, size);
        } else {
          mapCtx.moveTo(0, pos);
          mapCtx.lineTo(size, pos + (rng() - 0.5) * 1.0);
        }
        mapCtx.stroke();

        const rVal = 50 + Math.round(rng() * 58);
        roughCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.28)`;
        roughCtx.lineWidth = 1;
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
        normalMap: heightCanvasToNormalTex(roughC, 0.9, 1, 1, vertical),
      };
    }

    function makePlasterWallMaps() {
      const rng = createRng(820);
      const size = 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);

      mapCtx.fillStyle = '#d7e0e7';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#808080';
      bumpCtx.fillRect(0, 0, size, size);

      for (let i = 0; i < 1800; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rad = 0.6 + rng() * 2.0;
        const shade = rng() > 0.5 ? 232 : 196;
        mapCtx.fillStyle = `rgba(${shade - 6}, ${shade}, ${shade + 7}, 0.11)`;
        mapCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

        const bVal = Math.round(108 + rng() * 40);
        bumpCtx.fillStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.2)`;
        bumpCtx.fillRect(x - rad * 0.8, y - rad * 0.8, rad * 1.6, rad * 1.6);
      }
      return {
        map: toTex(mapC, true, 3, 2),
        normalMap: heightCanvasToNormalTex(bumpC, 1.35, 3, 2),
      };
    }

    function makeFloorTileMaps() {
      const rng = createRng(933);
      const size = 512;
      const half = size / 2;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);
      const { c: roughC, ctx: roughCtx } = makeCanvas(size, size);

      mapCtx.fillStyle = '#cbc5bc';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#d8d8d8';
      bumpCtx.fillRect(0, 0, size, size);
      roughCtx.fillStyle = '#525252';
      roughCtx.fillRect(0, 0, size, size);

      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const tx = col * half;
          const ty = row * half;
          const tint = Math.round((rng() - 0.5) * 10);
          mapCtx.fillStyle = `rgb(${214 + tint}, ${209 + tint}, ${202 + tint})`;
          mapCtx.fillRect(tx + 3, ty + 3, half - 6, half - 6);
          // Natural subtle porcelain mineral veins + micro variation
          for (let s = 0; s < 350; s++) {
            const sx = tx + 4 + rng() * (half - 8);
            const sy = ty + 4 + rng() * (half - 8);
            const colv = 182 + Math.round(rng() * 40);
            mapCtx.fillStyle = `rgba(${colv}, ${colv - 4}, ${colv - 8}, 0.16)`;
            mapCtx.fillRect(sx, sy, 1.5 + rng() * 2.5, 1.5 + rng() * 2.5);
            const rS = 68 + Math.round(rng() * 34);
            roughCtx.fillStyle = `rgba(${rS}, ${rS}, ${rS}, 0.25)`;
            roughCtx.fillRect(sx, sy, 4 + rng() * 10, 2 + rng() * 7);
          }
        }
      }
      // Crisp chamfered recessed grout joints
      mapCtx.strokeStyle = '#928b80';
      mapCtx.lineWidth = 3.5;
      bumpCtx.strokeStyle = '#282828';
      bumpCtx.lineWidth = 4.5;
      roughCtx.strokeStyle = '#dcdcdc';
      roughCtx.lineWidth = 4.5;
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
        map: toTex(mapC, true, 4, 3),
        normalMap: heightCanvasToNormalTex(bumpC, 1.85, 4, 3),
        roughnessMap: toTex(roughC, false, 4, 3),
      };
    }

    function makeBacksplashTileMaps() {
      const size = 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);
      mapCtx.fillStyle = '#dce5ee';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#e6e6e6';
      bumpCtx.fillRect(0, 0, size, size);

      const cols = 4;
      const rows = 8;
      const w = size / cols;
      const h = size / rows;
      mapCtx.strokeStyle = '#9aa9b8';
      mapCtx.lineWidth = 1.5;
      bumpCtx.strokeStyle = '#383838';
      bumpCtx.lineWidth = 2.5;
      for (let r = 0; r < rows; r++) {
        const y = r * h;
        const off = (r % 2) * (w * 0.5);
        mapCtx.beginPath();
        mapCtx.moveTo(0, y);
        mapCtx.lineTo(size, y);
        mapCtx.stroke();
        bumpCtx.beginPath();
        bumpCtx.moveTo(0, y);
        bumpCtx.lineTo(size, y);
        bumpCtx.stroke();
        for (let c = -1; c <= cols; c++) {
          const x = c * w + off;
          mapCtx.beginPath();
          mapCtx.moveTo(x, y);
          mapCtx.lineTo(x, y + h);
          mapCtx.stroke();
          bumpCtx.beginPath();
          bumpCtx.moveTo(x, y);
          bumpCtx.lineTo(x, y + h);
          bumpCtx.stroke();
        }
      }
      return {
        map: toTex(mapC, true, 2, 2),
        normalMap: heightCanvasToNormalTex(bumpC, 1.75, 2, 2),
      };
    }

    function makeEvaporatorCoilMaps() {
      const { c: mapC, ctx: mapCtx } = makeCanvas(256, 128);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(256, 2, true);

      mapCtx.fillStyle = '#2d3f54';
      mapCtx.fillRect(0, 0, 256, 128);
      bumpCtx.fillStyle = '#181818';
      bumpCtx.fillRect(0, 0, 256, 2);

      // Dense hydrophilic blue-silver aluminum cooling micro-fins
      for (let x = 1; x < 256; x += 2) {
        const shade = 158 + Math.round(Math.sin(x * 0.6) * 26);
        mapCtx.fillStyle = `rgb(${shade - 10}, ${shade + 8}, ${shade + 26})`;
        mapCtx.fillRect(x, 0, 1.2, 128);
        bumpCtx.fillStyle = '#f0f0f0';
        bumpCtx.fillRect(x, 0, 1.2, 2);
      }
      for (let row = 0; row < 6; row++) {
        const y = 13 + row * 20;
        const g = mapCtx.createLinearGradient(0, y - 3, 0, y + 3);
        g.addColorStop(0, 'rgba(30, 41, 59, 0.42)');
        g.addColorStop(0.5, 'rgba(203, 213, 225, 0.28)');
        g.addColorStop(1, 'rgba(15, 23, 42, 0.46)');
        mapCtx.fillStyle = g;
        mapCtx.fillRect(0, y - 3, 256, 6);
      }
      return {
        map: toTex(mapC, true),
        normalMap: heightCanvasToNormalTex(bumpC, 2.3, 1, 1, true),
      };
    }

    function makeAcPcbTexture() {
      const { c, ctx } = makeCanvas(256, 384);
      ctx.fillStyle = '#0e5a3b';
      ctx.fillRect(0, 0, 256, 384);
      // Copper PCB traces
      ctx.strokeStyle = '#3fb87e';
      ctx.lineWidth = 2;
      for (let i = 16; i < 240; i += 14) {
        ctx.beginPath();
        ctx.moveTo(i, 20);
        ctx.lineTo(i, 170);
        ctx.lineTo(i + 10, 200);
        ctx.lineTo(i + 10, 360);
        ctx.stroke();
      }
      // Microcontroller IC & Inverter Relays
      ctx.fillStyle = '#181e26';
      ctx.fillRect(42, 42, 82, 82);
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(150, 38, 66, 92);
      // Terminal strip
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(24, 290, 208, 62);
      ctx.fillStyle = '#b45309';
      for (let x = 42; x <= 212; x += 34) {
        ctx.beginPath();
        ctx.arc(x, 321, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      // Colored wire connectors
      const colors = ['#ef4444', '#3b82f6', '#facc15', '#ffffff'];
      colors.forEach((col, idx) => {
        ctx.fillStyle = col;
        ctx.fillRect(36 + idx * 46, 175, 24, 48);
      });
      return toTex(c, true);
    }

    function makeHoneycombDrumMaps() {
      const size = 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, size, true);

      mapCtx.fillStyle = '#9aa6b4';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#b8b8b8';
      bumpCtx.fillRect(0, 0, size, size);

      const stepX = 16;
      const stepY = 14;
      for (let row = 0; row < 20; row++) {
        for (let col = 0; col < 18; col++) {
          const cx = col * stepX + (row % 2) * (stepX / 2);
          const cy = row * stepY;
          const rg = mapCtx.createRadialGradient(cx, cy, 0.5, cx, cy, 5.5);
          rg.addColorStop(0, '#c8d2dd');
          rg.addColorStop(0.65, '#95a3b2');
          rg.addColorStop(1, '#5d6978');
          mapCtx.fillStyle = rg;
          mapCtx.beginPath();
          mapCtx.arc(cx, cy, 5.5, 0, Math.PI * 2);
          mapCtx.fill();

          // Dark recessed drainage perforation in center of each dimple
          mapCtx.fillStyle = '#202936';
          mapCtx.beginPath();
          mapCtx.arc(cx, cy, 1.15, 0, Math.PI * 2);
          mapCtx.fill();

          bumpCtx.fillStyle = '#252525';
          bumpCtx.beginPath();
          bumpCtx.arc(cx, cy, 2, 0, Math.PI * 2);
          bumpCtx.fill();
        }
      }
      return {
        map: toTex(mapC, true, 3, 1.5),
        normalMap: heightCanvasToNormalTex(bumpC, 2.2, 3, 1.5),
      };
    }

    function makeWasherDisplayTexture() {
      const { c, ctx } = makeCanvas(512, 128);
      ctx.fillStyle = '#090f18';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 54px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('0:42', 30, 56);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 22px sans-serif';
      ctx.fillText('1200 RPM • 40°C', 28, 102);

      // Tiny realistic status LEDs & cycle indicator bars
      const badges = ['WASH', 'RINSE', 'SPIN'];
      badges.forEach((b, i) => {
        ctx.fillStyle = i === 0 ? '#38bdf8' : '#334155';
        ctx.fillRect(280 + i * 74, 34, 62, 22);
        ctx.fillStyle = i === 0 ? '#041224' : '#94a3b8';
        ctx.font = '700 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b, 311 + i * 74, 46);
      });
      ctx.fillStyle = '#34d399';
      ctx.beginPath();
      ctx.arc(470, 96, 6, 0, Math.PI * 2);
      ctx.fill();
      return toTex(c, true);
    }

    function makeAcScreenTexture() {
      const { c, ctx } = makeCanvas(256, 96);
      ctx.fillStyle = '#080e16';
      ctx.fillRect(0, 0, 256, 96);
      ctx.fillStyle = '#f0f9ff';
      ctx.font = '800 52px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('24°C', 112, 50);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(216, 48, 8, 0, Math.PI * 2);
      ctx.fill();
      return toTex(c, true);
    }

    function makeFridgeScreenTexture() {
      const { c, ctx } = makeCanvas(256, 128);
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('4°C  |  -18°C', 128, 48);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 20px sans-serif';
      ctx.fillText('INVERTER COOL', 128, 94);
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

    function makeTarpPleatMaps() {
      const rng = createRng(520);
      const size = 256;
      const { c: mapC, ctx: mapCtx } = makeCanvas(size, size);
      const { c: bumpC, ctx: bumpCtx } = makeCanvas(size, 2, true);

      mapCtx.fillStyle = '#144982';
      mapCtx.fillRect(0, 0, size, size);
      bumpCtx.fillStyle = '#808080';
      bumpCtx.fillRect(0, 0, size, 2);

      for (let x = 0; x < size; x++) {
        const sx = x * 2;
        const fold = Math.sin(sx * 0.095) * 0.5 + Math.sin(sx * 0.038 + 1.1) * 0.5;
        const l = Math.round(fold * 22);
        mapCtx.fillStyle = `rgb(${20 + l}, ${73 + l}, ${130 + l})`;
        mapCtx.fillRect(x, 0, 1, size);
        const bv = Math.round(128 + fold * 70);
        bumpCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
        bumpCtx.fillRect(x, 0, 1, 2);
      }
      // Subtle stitched seam trim near top & wet sheen spots
      mapCtx.fillStyle = '#0f3968';
      mapCtx.fillRect(0, 0, size, 9);
      for (let i = 0; i < 120; i++) {
        mapCtx.fillStyle = 'rgba(210, 238, 255, 0.12)';
        mapCtx.beginPath();
        mapCtx.arc(rng() * size, rng() * size, 1 + rng() * 2.5, 0, Math.PI * 2);
        mapCtx.fill();
      }
      return {
        map: toTex(mapC, true),
        normalMap: heightCanvasToNormalTex(bumpC, 2.1, 1, 1, true),
      };
    }

    function makeManifoldDialTexture(label, accentHex, needleRad) {
      const { c, ctx } = makeCanvas(512, 512);
      const cx = 256;
      const cy = 256;

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(cx, cy, 250, 0, Math.PI * 2);
      ctx.fill();

      // Colored pressure scale arcs
      ctx.lineWidth = 22;
      ctx.strokeStyle = accentHex;
      ctx.beginPath();
      ctx.arc(cx, cy, 198, Math.PI * 0.78, Math.PI * 1.95);
      ctx.stroke();

      ctx.lineWidth = 10;
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 174, Math.PI * 1.72, Math.PI * 2.2);
      ctx.stroke();

      // Fine tick marks around dial
      for (let i = 0; i <= 40; i++) {
        const a = Math.PI * 0.78 + (i / 40) * Math.PI * 1.44;
        const rIn = i % 5 === 0 ? 156 : 168;
        const rOut = 186;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = i % 5 === 0 ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
        ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
        ctx.stroke();
      }

      ctx.fillStyle = '#0f172a';
      ctx.font = '800 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, 196);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 28px sans-serif';
      ctx.fillText('PSI / BAR', cx, 355);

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
      return toTex(c, true);
    }

    function makeR32LabelTexture() {
      const { c, ctx } = makeCanvas(512, 256);
      ctx.fillStyle = '#66b9b4';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(36, 36, 440, 184);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(36, 36, 440, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHÍNH HÃNG • MINH NHẬT', 256, 66);
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 72px sans-serif';
      ctx.fillText('R32', 256, 148);
      ctx.fillStyle = '#334155';
      ctx.font = '700 20px sans-serif';
      ctx.fillText('DUNG MÔI LẠNH INVERTER', 256, 196);
      return toTex(c, true);
    }

    function makeContactShadowTexture(roundness = 0.35) {
      const { c, ctx } = makeCanvas(256, 256);
      ctx.clearRect(0, 0, 256, 256);
      const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 124);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.56)');
      grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = grad;
      if (roundness > 0.45) {
        ctx.beginPath();
        ctx.arc(128, 128, 124, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(0, 0, 256, 256);
      }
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

    function makeUniformShirtAtlas() {
      const rng = createRng(407);
      const { c, ctx } = makeCanvas(1024, 1024);
      // Midnight Navy Cotton-Poly Work Shirt (#0f2854) matching website hero photos
      ctx.fillStyle = '#0f2854';
      ctx.fillRect(0, 0, 1024, 1024);

      // Authentic diagonal twill weave & fine cotton texture across 1024px UV atlas (tiled pattern)
      const { c: weaveC, ctx: weaveCtx } = makeCanvas(64, 64);
      for (let y = 0; y < 64; y += 3) {
        weaveCtx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(3,10,28,0.05)';
        weaveCtx.fillRect(0, y, 64, 1);
      }
      for (let i = 0; i < 180; i++) {
        weaveCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(2,8,24,0.05)';
        weaveCtx.fillRect(rng() * 64, rng() * 64, 2, 2);
      }
      const weavePattern = ctx.createPattern(weaveC, 'repeat');
      if (weavePattern) {
        ctx.fillStyle = weavePattern;
        ctx.fillRect(0, 0, 1024, 1024);
      }

      // Subtle vertical seam & shoulder yoke shading (u=0..0.5 front, u=0.5..1.0 back)
      for (const sx of [0, 512, 1020]) {
        const g = ctx.createLinearGradient(sx - 20, 0, sx + 20, 0);
        g.addColorStop(0, 'rgba(3,10,24,0)');
        g.addColorStop(0.5, 'rgba(3,10,24,0.34)');
        g.addColorStop(1, 'rgba(3,10,24,0)');
        ctx.fillStyle = g;
        ctx.fillRect(sx - 20, 0, 40, 1024);
      }

      // Upper Back Shoulder Yoke Horizontal Double-Stitching Seam (v ~ 0.80 -> y ~ 203)
      ctx.fillStyle = 'rgba(2,10,26,0.22)';
      ctx.fillRect(512, 202, 512, 10);
      ctx.strokeStyle = 'rgba(148,163,184,0.26)';
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(512, 200);
      ctx.lineTo(1024, 200);
      ctx.moveTo(512, 210);
      ctx.lineTo(1024, 210);
      ctx.stroke();
      ctx.setLineDash([]);

      // Front Center Button Placket (u = 0.25 -> canvas x = 256)
      ctx.fillStyle = '#0c2044';
      ctx.fillRect(236, 0, 40, 1024);
      ctx.fillStyle = 'rgba(2,8,22,0.35)';
      ctx.fillRect(234, 0, 4, 1024);
      ctx.fillRect(274, 0, 4, 1024);
      ctx.strokeStyle = 'rgba(148,163,184,0.28)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(240, 0, 32, 1024);
      ctx.setLineDash([]);

      // Realistic 4-hole Matte Charcoal-Navy Work Buttons
      for (let by = 166; by <= 915; by += 148) {
        ctx.fillStyle = 'rgba(2,8,22,0.45)';
        ctx.beginPath();
        ctx.arc(256, by + 3, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1b263b';
        ctx.beginPath();
        ctx.arc(256, by, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226,232,240,0.24)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Chest Pocket Under-Shade & Stitching Guides (paired with 3D physical pocket flaps!)
      // Right chest x ~ 105..205 | Left chest x ~ 307..407
      for (const px of [106, 308]) {
        ctx.fillStyle = 'rgba(3,10,24,0.25)';
        ctx.fillRect(px - 4, 402, 108, 122);
        ctx.fillStyle = '#133166';
        ctx.fillRect(px, 398, 100, 116);
        ctx.strokeStyle = 'rgba(148,163,184,0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 2, 400, 96, 112);
      }

      // LEFT CHEST EMBLEM (u ~ 0.35 -> canvas x = 358, just above Left Chest Pocket y=398!)
      drawMnMark(ctx, 326, 260, 0.78);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '700 16px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ĐIỆN LẠNH', 358, 318);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px "Be Vietnam Pro", sans-serif';
      ctx.fillText('MINH NHẬT', 358, 340);

      // ENLARGED UPPER-BACK EMBLEM (u = 0.75 -> canvas x = 768, crisp below yoke line!)
      drawMnMark(ctx, 686, 240, 2.0);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 34px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ĐIỆN LẠNH', 768, 388);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 42px "Be Vietnam Pro", sans-serif';
      ctx.fillText('MINH NHẬT', 768, 440);

      // Lower shirt hem double topstitching line
      ctx.strokeStyle = 'rgba(148,163,184,0.24)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, 992);
      ctx.lineTo(1024, 992);
      ctx.stroke();
      ctx.setLineDash([]);

      return toTex(c, true);
    }

    function makeClothNormalMap() {
      const rng = createRng(912);
      const size = 256;
      const { c, ctx } = makeCanvas(size, size, true);
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      for (let i = -size; i < size * 2; i += 2) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + size, size);
        ctx.stroke();
      }
      // Subtle organic cloth drape compression folds near chest/waist/armholes
      for (let i = 0; i < 24; i++) {
        const cy = 90 + rng() * 140;
        const cx = rng() * size;
        const rx = 22 + rng() * 45;
        const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx);
        g.addColorStop(0, rng() > 0.5 ? 'rgba(242,242,242,0.28)' : 'rgba(20,20,20,0.28)');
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
      return heightCanvasToNormalTex(c, 1.45, 1, 1);
    }

    function makeCapBadgeTexture() {
      const { c, ctx } = makeCanvas(512, 512);
      drawMnMark(ctx, 184, 186, 1.75);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px "Be Vietnam Pro", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MINH NHẬT', 256, 326);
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute(
      'aria-label',
      'Không gian 3D chân thực dịch vụ sửa chữa, lắp đặt, vệ sinh máy lạnh, máy giặt và tủ lạnh tại Điện Lạnh Minh Nhật'
    );
    wrap.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    pmremGenerator = new THREE.PMREMGenerator(renderer);

    // Custom Architectural Studio Softbox HDRI for authentic crisp reflections on Inox, Chrome, Glass & Eyes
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
      // Enclosure dome giving natural slate horizon contrast so brushed metal/chrome reads crisply
      const domeGeo = new THREE.SphereGeometry(16, 24, 16);
      const domeMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
      domeMat.color.setRGB(0.28, 0.34, 0.42);
      envScene.add(new THREE.Mesh(domeGeo, domeMat));
      tmpGeos.push(domeGeo);
      tmpMats.push(domeMat);

      // Large Overhead Warm-White Studio Softboxes + Cool Sky Balcony Portal + Warm Floor Bounce
      addLightCard(10, 4.5, [1.5, 9, 2.5], [Math.PI / 2, 0, 0], 3.4, 3.35, 3.3);
      addLightCard(6.5, 3.2, [-4.5, 7.2, 4.5], [Math.PI * 0.38, 0.25, 0], 2.9, 3.3, 3.8);
      addLightCard(5.0, 5.5, [-9, 2.8, -1.5], [0, Math.PI / 2, 0], 2.4, 3.0, 3.6);
      addLightCard(5.5, 4.0, [7.5, 3.2, 5.5], [0, -Math.PI * 0.65, 0], 2.2, 2.15, 2.0);
      addLightCard(14, 14, [0, -5, 0], [-Math.PI / 2, 0, 0], 0.58, 0.55, 0.52);

      const rt = pmremGenerator.fromScene(envScene, 0.03);
      tmpGeos.forEach((g) => g.dispose());
      tmpMats.forEach((m) => m.dispose());
      return rt;
    }

    roomEnv = buildStudioEnvironment();
    pmremGenerator.dispose();
    pmremGenerator = null;
    scene.environment = roomEnv.texture;
    scene.environmentIntensity = 0.66;

    // 34mm natural architectural lens prevents boxy CGI distortion
    const camera = new THREE.PerspectiveCamera(34, wrap.clientWidth / Math.max(1, wrap.clientHeight), 0.1, 80);

    // Calibrated architectural daylight + soft studio contrast
    const hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0xa89b8c, 0.44);
    scene.add(hemiLight);

    keySun = new THREE.DirectionalLight(0xfff7ec, 1.38);
    keySun.position.set(4.8, 8.6, 6.8);
    keySun.castShadow = shadowsEnabled;
    keySun.shadow.mapSize.set(2048, 2048);
    keySun.shadow.camera.near = 1.5;
    keySun.shadow.camera.far = 26;
    keySun.shadow.camera.left = -5.4;
    keySun.shadow.camera.right = 5.4;
    keySun.shadow.camera.top = 5.4;
    keySun.shadow.camera.bottom = -4.5;
    keySun.shadow.bias = -0.0003;
    keySun.shadow.normalBias = 0.022;
    scene.add(keySun);

    const skyFill = new THREE.DirectionalLight(0xd9edff, 0.42);
    skyFill.position.set(-5.8, 5.2, 4.2);
    scene.add(skyFill);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.48);
    rimLight.position.set(-3.2, 4.8, -5.8);
    scene.add(rimLight);

    // ================= REALISTIC PBR MATERIALS =================
    const stainlessMaps = makeBrushedMetalMaps([180, 190, 200], true);
    const drumMaps = makeHoneycombDrumMaps();
    const plasterMaps = makePlasterWallMaps();
    const floorMaps = makeFloorTileMaps();
    const tileMaps = makeBacksplashTileMaps();
    const coilMaps = makeEvaporatorCoilMaps();
    const tarpMaps = makeTarpPleatMaps();
    const contactSquareTex = shadowsEnabled ? makeContactShadowTexture(0.2) : null;
    const contactRoundTex = shadowsEnabled ? makeContactShadowTexture(0.8) : null;

    const matWhiteEnamel = new THREE.MeshPhysicalMaterial({
      color: 0xf4f6f9,
      roughness: 0.2,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.14,
    });
    const matOutdoorCoat = new THREE.MeshStandardMaterial({
      color: 0xebeff4,
      roughness: 0.46,
      metalness: 0.08,
    });
    const matBrushedSteel = new THREE.MeshPhysicalMaterial({
      map: stainlessMaps.map,
      roughnessMap: stainlessMaps.roughnessMap,
      normalMap: stainlessMaps.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.28,
      metalness: 0.88,
      clearcoat: 0.28,
      clearcoatRoughness: 0.22,
    });
    const matChrome = new THREE.MeshStandardMaterial({
      color: 0xeaf0f6,
      roughness: 0.14,
      metalness: 0.96,
    });
    const matDarkAluminum = new THREE.MeshStandardMaterial({
      color: 0x262f3b,
      roughness: 0.36,
      metalness: 0.65,
    });
    const matCharcoalRubber = new THREE.MeshStandardMaterial({
      color: 0x1b2028,
      roughness: 0.78,
      metalness: 0.05,
    });
    const matPianoBlack = new THREE.MeshPhysicalMaterial({
      color: 0x0c1118,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4a446,
      roughness: 0.28,
      metalness: 0.9,
    });
    const matCopper = new THREE.MeshStandardMaterial({
      color: 0xc97343,
      roughness: 0.28,
      metalness: 0.88,
    });
    const matBrandBlue = new THREE.MeshStandardMaterial({
      color: 0x0b6fb8,
      roughness: 0.32,
      metalness: 0.1,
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
      color: 0xe6f4fe,
      roughness: 0.05,
      metalness: 0.05,
      transparent: true,
      opacity: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false,
    });

    function addContactShadow(parent, w, d, x, y, z, round = false, opacity = 0.36) {
      if (!shadowsEnabled) return null;
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({
          map: round ? contactRoundTex : contactSquareTex,
          transparent: true,
          opacity,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    }

    const stageRoot = new THREE.Group();
    scene.add(stageRoot);

    // ================= 1. REAL ARCHITECTURAL ROOM & BALCONY PARTITION =================
    function buildArchitecture() {
      const arch = new THREE.Group();
      stageRoot.add(arch);

      const floorMat = new THREE.MeshStandardMaterial({
        map: floorMaps.map,
        normalMap: floorMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: floorMaps.roughnessMap,
        roughness: 0.42,
        metalness: 0.08,
      });
      const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.16, 8.2), floorMat);
      floorMesh.position.set(-1.5, -0.08, 0.8);
      floorMesh.receiveShadow = true;
      arch.add(floorMesh);

      // Subtle architectural contact Ambient Occlusion gradient along wall-baseboard & wall-tile edge
      const floorWallAo = new THREE.Mesh(
        new THREE.PlaneGeometry(11.4, 0.36),
        new THREE.MeshBasicMaterial({ map: contactSquareTex, transparent: true, opacity: 0.24, depthWrite: false })
      );
      floorWallAo.rotation.x = -Math.PI / 2;
      floorWallAo.position.set(1.8, 0.003, -1.46);
      arch.add(floorWallAo);

      const wallMat = new THREE.MeshStandardMaterial({
        map: plasterMaps.map,
        normalMap: plasterMaps.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.84,
        metalness: 0.02,
      });
      // Main Interior Wall starts right of Xingfa Balcony cutout (x = -1.16 .. +7.44) so balcony sky & plants shine!
      const mainWall = new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.4, 0.22), wallMat);
      mainWall.position.set(3.14, 2.2, -1.68);
      mainWall.receiveShadow = true;
      arch.add(mainWall);

      // Matte glossy porcelain backsplash tile zone behind washing machine & balcony pier
      const tileWall = new THREE.Mesh(
        new THREE.BoxGeometry(2.15, 1.56, 0.025),
        new THREE.MeshStandardMaterial({
          map: tileMaps.map,
          normalMap: tileMaps.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughness: 0.26,
          metalness: 0.05,
        })
      );
      tileWall.position.set(-1.55, 0.84, -1.555);
      tileWall.receiveShadow = true;
      arch.add(tileWall);

      // Realistic Wall Washer Water Shutoff Valve + Outlet Socket behind Laundry Zone
      const tapPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.015, 16), matChrome);
      tapPlate.rotation.x = Math.PI / 2;
      tapPlate.position.set(-1.58, 1.06, -1.535);
      arch.add(tapPlate);
      const tapSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 10), matChrome);
      tapSpout.rotation.x = Math.PI / 2;
      tapSpout.position.set(-1.58, 1.06, -1.49);
      arch.add(tapSpout);
      const tapHandle = new THREE.Mesh(roundedBox(0.05, 0.015, 0.018, 2, 0.003), matBrandBlue);
      tapHandle.position.set(-1.58, 1.09, -1.49);
      arch.add(tapHandle);
      const wallOutlet = new THREE.Mesh(roundedBox(0.11, 0.08, 0.016, 2, 0.004), matWhiteEnamel);
      wallOutlet.position.set(-1.32, 1.08, -1.535);
      arch.add(wallOutlet);

      // Warm Architectural Skirting Baseboard along wall-floor junction
      const baseboard = new THREE.Mesh(
        new THREE.BoxGeometry(8.6, 0.12, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xadb5bd, roughness: 0.55, metalness: 0.08 })
      );
      baseboard.position.set(3.14, 0.06, -1.56);
      baseboard.receiveShadow = true;
      arch.add(baseboard);
      const leftBaseboard = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.12, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xadb5bd, roughness: 0.55, metalness: 0.08 })
      );
      leftBaseboard.position.set(-2.4, 0.06, -1.56);
      arch.add(leftBaseboard);

      // Sunlit Exterior Balcony Alcove on upper-left (visible directly through Xingfa opening!)
      const balconyWall = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 4.4, 0.18),
        new THREE.MeshStandardMaterial({ color: 0xcfd9e3, roughness: 0.8 })
      );
      balconyWall.position.set(-2.4, 2.2, -2.55);
      balconyWall.receiveShadow = true;
      arch.add(balconyWall);

      // Bright Daylight Exterior Sky Backdrop visible cleanly past Xingfa Glass Frame
      const balconySky = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 3.6),
        new THREE.MeshBasicMaterial({ color: 0xcfe8fa })
      );
      balconySky.position.set(-2.5, 2.55, -2.42);
      arch.add(balconySky);

      // Sleek Matte Anodized Xingfa Aluminum Sliding Glass Partition Mullions
      const xingfaMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.55 });
      const frameLeft = new THREE.Mesh(new THREE.BoxGeometry(0.052, 3.8, 0.12), xingfaMat);
      frameLeft.position.set(-1.18, 1.9, -1.65);
      frameLeft.castShadow = true;
      arch.add(frameLeft);

      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.056, 0.12), xingfaMat);
      frameTop.position.set(-2.4, 3.72, -1.65);
      arch.add(frameTop);

      const frameMid = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.048, 0.1), xingfaMat);
      frameMid.position.set(-2.4, 1.56, -1.65);
      arch.add(frameMid);

      const frameRight = new THREE.Mesh(new THREE.BoxGeometry(0.052, 2.2, 0.1), xingfaMat);
      frameRight.position.set(-2.85, 2.64, -1.65);
      arch.add(frameRight);

      const balconyGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.1), matClearGlass);
      balconyGlass.position.set(-2.38, 2.64, -1.65);
      arch.add(balconyGlass);

      // Architectural Balcony Planter & Lush Green Leaves visible cleanly behind left balcony bay (clear of tech wrench zone)
      const potMat = new THREE.MeshStandardMaterial({ color: 0xc2bcb2, roughness: 0.78 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.3, 18), potMat);
      pot.position.set(-2.38, 1.75, -2.14);
      arch.add(pot);
      const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e6f3d, roughness: 0.48, side: THREE.DoubleSide });
      for (let lf = 0; lf < 8; lf++) {
        const ang = (lf / 8) * Math.PI * 2;
        const leaf = new THREE.Mesh(roundedBox(0.1, 0.48, 0.012, 2, 0.005), leafMat);
        leaf.position.set(-2.38 + Math.cos(ang) * 0.11, 2.07 + (lf % 2) * 0.09, -2.14 + Math.sin(ang) * 0.08);
        leaf.rotation.z = Math.cos(ang) * 0.52;
        leaf.rotation.x = Math.sin(ang) * 0.42;
        leaf.rotation.y = ang;
        arch.add(leaf);
      }

      // Balcony parapet wall under Xingfa sill + stone coping cap supporting outdoor unit stanchion legs
      const ledgeWall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.56, 0.2), wallMat);
      ledgeWall.position.set(-2.45, 0.78, -1.68);
      ledgeWall.receiveShadow = true;
      arch.add(ledgeWall);
      const parapetCap = new THREE.Mesh(roundedBox(2.64, 0.06, 0.28, 2, 0.008), new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.65 }));
      parapetCap.position.set(-2.45, 1.57, -1.66);
      parapetCap.receiveShadow = true;
      arch.add(parapetCap);

      // Wall AC Grommet Sleeve where copper lines pass through to balcony condenser
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 20), matWhiteEnamel);
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.set(-1.02, 2.48, -1.55);
      arch.add(sleeve);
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
    spiritLevel.position.set(0, 0.39, -0.06);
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
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.24,
      metalness: 0.86,
    });
    const evapCoil = new THREE.Mesh(roundedBox(1.44, 0.31, 0.1, 2, 0.01), coilMat);
    evapCoil.position.set(-0.2, 0.03, 0.12);
    evapCoil.rotation.x = -0.22;
    acBodyGroup.add(evapCoil);

    // Both Left & Right Copper U-Return Coil Bends + Protective End Header Brackets
    for (let u = 0; u < 3; u++) {
      const uBendL = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 16, Math.PI), matCopper);
      uBendL.rotation.z = Math.PI / 2;
      uBendL.rotation.y = Math.PI / 2;
      uBendL.position.set(-0.93, -0.05 + u * 0.082, 0.14);
      acBodyGroup.add(uBendL);
      const uBendR = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0075, 8, 16, Math.PI), matCopper);
      uBendR.rotation.z = -Math.PI / 2;
      uBendR.rotation.y = Math.PI / 2;
      uBendR.position.set(0.53, -0.05 + u * 0.082, 0.14);
      acBodyGroup.add(uBendR);
    }

    // Exposed Inverter PCB Circuit Board on right service compartment + Heatsink Bar
    const pcbTex = makeAcPcbTexture();
    const pcbBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.3, 0.022),
      new THREE.MeshStandardMaterial({ map: pcbTex, roughness: 0.38, metalness: 0.28 })
    );
    pcbBox.position.set(0.76, 0.03, 0.12);
    acBodyGroup.add(pcbBox);
    const pcbHeatsink = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.032), matBrushedSteel);
    pcbHeatsink.position.set(0.69, -0.02, 0.142);
    acBodyGroup.add(pcbHeatsink);

    // Electrolytic capacitors on PCB (probed cleanly by technician's handheld multimeter probe in Repair!)
    for (const cx of [0.68, 0.75, 0.83]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.045, 12), matDarkAluminum);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(cx, 0.09, 0.145);
      acBodyGroup.add(cap);
    }
    const acTestPad = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10), matBrass);
    acTestPad.rotation.x = Math.PI / 2;
    acTestPad.position.set(0.75, -0.045, 0.134);
    acBodyGroup.add(acTestPad);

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

    const acLedScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.21, 0.078),
      new THREE.MeshBasicMaterial({ map: makeAcScreenTexture() })
    );
    acLedScreen.position.set(0.76, -0.25, 0.035);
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

    // Dual Air Outlet Louver Blades
    const acVane = new THREE.Mesh(roundedBox(1.94, 0.052, 0.02, 2, 0.006), matWhiteEnamel);
    acVane.position.set(0, -0.225, 0.225);
    acBodyGroup.add(acVane);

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

    // Clear Frosted Flexible PVC Drain Hose running cleanly from bottom of tarp pocket into Floor Bucket (clear of A-frame ladder)
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.32, 2.15, -1.36),
      new THREE.Vector3(0.42, 1.65, -1.26),
      new THREE.Vector3(0.58, 1.05, -1.06),
      new THREE.Vector3(0.72, 0.56, -0.9),
      new THREE.Vector3(0.76, 0.24, -0.84),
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

    // Real Heavy-Duty Cleaning Water Bucket on the floor cleanly right of A-frame ladder
    const bucketGroup = new THREE.Group();
    bucketGroup.position.set(0.76, 0, -0.84);
    cleaningRig.add(bucketGroup);
    addContactShadow(bucketGroup, 0.54, 0.54, 0, 0.004, 0, true, 0.36);

    const bucketPoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.155, 0),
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
    bail.rotation.x = 0.9;
    bucketGroup.add(bail);

    // Shared Portable High-Pressure Washer Pump Builder (reused cleanly for AC & Washing Machine cleaning!)
    function buildPortablePumpGroup() {
      const pump = new THREE.Group();
      addContactShadow(pump, 0.46, 0.36, 0, 0.004, 0, false, 0.36);
      for (const wx of [-0.14, 0.14]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.036, 18), matCharcoalRubber);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.06, -0.06);
        pump.add(wheel);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 14), matChrome);
        hub.rotation.z = Math.PI / 2;
        hub.position.set(wx, 0.06, -0.06);
        pump.add(hub);
      }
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
      return { pump, outlet };
    }

    // Authentic Portable High-Pressure AC Washer Machine placed in open foreground right of A-frame ladder
    const { pump: washerPumpGroup, outlet: acPumpOutlet } = buildPortablePumpGroup();
    washerPumpGroup.position.set(0.42, 0, -0.46);
    washerPumpGroup.rotation.y = -0.52;
    cleaningRig.add(washerPumpGroup);

    // Outdoor Condenser Unit (Dàn nóng trên ban công trái — high realism steel shell + wire grille + curved blades)
    const condenserGroup = new THREE.Group();
    condenserGroup.position.set(-2.12, 2.38, -1.35);
    acGroup.add(condenserGroup);

    const condenserShell = new THREE.Mesh(roundedBox(1.18, 0.92, 0.52, 4, 0.024), matOutdoorCoat);
    condenserShell.castShadow = true;
    condenserShell.receiveShadow = true;
    condenserGroup.add(condenserShell);

    // Stamped sheet-metal top lid cap
    const condenserLid = new THREE.Mesh(roundedBox(1.2, 0.045, 0.54, 3, 0.012), matBrushedSteel);
    condenserLid.position.y = 0.46;
    condenserGroup.add(condenserLid);

    // Heavy Galvanized Steel L-Frame Stanchions with Bolted Baseplates Anchored Directly onto Solid Parapet Cap (y = 1.60)
    const matCondenserBlade = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.36, metalness: 0.48 });
    for (const bx of [-0.42, 0.42]) {
      const hArm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.045, 0.58), matBrushedSteel);
      hArm.position.set(bx, -0.49, -0.04);
      hArm.castShadow = true;
      condenserGroup.add(hArm);
      const vArm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.295, 0.052), matBrushedSteel);
      vArm.position.set(bx, -0.635, -0.31);
      vArm.castShadow = true;
      condenserGroup.add(vArm);
      const diagBrace = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.032, 0.24), matBrushedSteel);
      diagBrace.position.set(bx, -0.57, -0.19);
      diagBrace.rotation.x = -0.68;
      condenserGroup.add(diagBrace);
      const footPlate = new THREE.Mesh(roundedBox(0.13, 0.018, 0.13, 2, 0.004), matDarkAluminum);
      footPlate.position.set(bx, -0.771, -0.31);
      condenserGroup.add(footPlate);
      for (const [hx, hz] of [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6), matChrome);
        bolt.position.set(bx + hx, -0.758, -0.31 + hz);
        condenserGroup.add(bolt);
      }
      const rubPad = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 0.08), matCharcoalRubber);
      rubPad.position.set(bx, -0.46, 0.14);
      condenserGroup.add(rubPad);
    }
    const stanchionTie = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.035, 0.04), matBrushedSteel);
    stanchionTie.position.set(0, -0.64, -0.31);
    condenserGroup.add(stanchionTie);

    // Recessed Dark Fan Well & 3-Blade Swept Impeller
    const fanWell = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 36), matCharcoalRubber);
    fanWell.rotation.x = Math.PI / 2;
    fanWell.position.set(-0.14, -0.02, 0.245);
    condenserGroup.add(fanWell);

    const condenserFan = new THREE.Group();
    condenserFan.position.set(-0.14, -0.02, 0.248);
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.quadraticCurveTo(0.14, 0.09, 0.28, 0.04);
    bladeShape.quadraticCurveTo(0.29, -0.06, 0.16, -0.09);
    bladeShape.quadraticCurveTo(0.06, -0.04, 0, 0);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003 });
    for (let b = 0; b < 3; b++) {
      const bm = new THREE.Mesh(bladeGeo, matCondenserBlade);
      bm.rotation.z = (b * Math.PI * 2) / 3;
      bm.rotation.x = 0.28;
      condenserFan.add(bm);
    }
    const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.036, 20), matDarkAluminum);
    fanHub.rotation.x = Math.PI / 2;
    condenserFan.add(fanHub);
    condenserGroup.add(condenserFan);

    // Photorealistic Concentric Wire + Radial Spoke Condenser Guard Grille
    const fanShroudRing = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 12, 42), matDarkAluminum);
    fanShroudRing.position.set(-0.14, -0.02, 0.268);
    condenserGroup.add(fanShroudRing);

    for (let r = 0.08; r <= 0.31; r += 0.044) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0055, 8, 36), matCharcoalRubber);
      ring.position.set(-0.14, -0.02, 0.278);
      condenserGroup.add(ring);
    }
    for (let s = 0; s < 8; s++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.64, 6), matCharcoalRubber);
      sp.rotation.z = (s * Math.PI) / 4;
      sp.position.set(-0.14, -0.02, 0.278);
      condenserGroup.add(sp);
    }
    const centerEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 20), matBrandBlue);
    centerEmblem.rotation.x = Math.PI / 2;
    centerEmblem.position.set(-0.14, -0.02, 0.282);
    condenserGroup.add(centerEmblem);

    // Exposed Brass Hex Service Valves, Flare Fittings, Side Service Cover + Insulated Refrigerant Lines
    const valveCover = new THREE.Mesh(roundedBox(0.06, 0.24, 0.18, 2, 0.01), matBrushedSteel);
    valveCover.position.set(0.605, -0.3, -0.06);
    condenserGroup.add(valveCover);
    for (const vy of [-0.24, -0.35]) {
      const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.085, 6), matBrass);
      valve.rotation.z = Math.PI / 2;
      valve.position.set(0.64, vy, -0.06);
      condenserGroup.add(valve);
      const flareNut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.035, 6), matBrass);
      flareNut.rotation.z = Math.PI / 2;
      flareNut.position.set(0.695, vy, -0.06);
      condenserGroup.add(flareNut);
    }
    // Right louver grille ribs on outdoor condenser
    for (let gl = 0; gl < 6; gl++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.012), matDarkAluminum);
      slot.position.set(0.38, -0.18 + gl * 0.08, 0.262);
      slot.rotation.x = 0.25;
      condenserGroup.add(slot);
    }

    const insulatedRun = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.5, 2.08, -1.41),
      new THREE.Vector3(-1.26, 2.08, -1.45),
      new THREE.Vector3(-1.12, 2.38, -1.5),
      new THREE.Vector3(-1.02, 2.48, -1.52),
      new THREE.Vector3(-0.76, 2.54, -1.48),
    ]);
    const whiteTapeWrapMat = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.58 });
    const lineSetTube = new THREE.Mesh(new THREE.TubeGeometry(insulatedRun, 28, 0.038, 12, false), whiteTapeWrapMat);
    lineSetTube.castShadow = true;
    acGroup.add(lineSetTube);

    // Subtle bare copper flare ends entering service valves
    const copperStub = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.52, 2.12, -1.41),
      new THREE.Vector3(-1.34, 2.12, -1.43),
    ]);
    acGroup.add(new THREE.Mesh(new THREE.TubeGeometry(copperStub, 12, 0.015, 8, false), matCopper));

    // ================= 3. STATION B: REAL FRONT-LOAD WASHING MACHINE + TECH TOOL KIT =================
    const washerGroup = new THREE.Group();
    washerGroup.position.set(-1.62, 0, 0.42);
    washerGroup.rotation.y = 0.26;
    washerGroup.userData.appliance = 'washer';
    stageRoot.add(washerGroup);
    addContactShadow(washerGroup, 1.32, 1.18, 0, 0.004, 0, false, 0.42);

    // Four black anti-vibration rubber leveling feet
    for (const fx of [-0.41, 0.41]) {
      for (const fz of [-0.36, 0.36]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.035, 16), matCharcoalRubber);
        foot.position.set(fx, 0.018, fz);
        washerGroup.add(foot);
      }
    }

    // Enameled Pearl-White Cabinet Body (split rear casing + pierced front fascia so inner drum cavity is genuinely open)
    const washerRearCabinet = new THREE.Mesh(roundedBox(0.96, 1.32, 0.62, 5, 0.024), matWhiteEnamel);
    washerRearCabinet.position.set(0, 0.69, -0.13);
    washerRearCabinet.castShadow = true;
    washerRearCabinet.receiveShadow = true;
    washerGroup.add(washerRearCabinet);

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

    // Molded Top Countertop Work Lid with gentle overhang seam
    const washerTopLid = new THREE.Mesh(roundedBox(0.97, 0.045, 0.9, 3, 0.01), matWhiteEnamel);
    washerTopLid.position.set(0, 1.355, 0.005);
    washerTopLid.castShadow = true;
    washerGroup.add(washerTopLid);

    // Top-Right Hinged Inverter Diagnostic Hatch + Exposed Green Control PCB & Brass Terminal Screws
    const washerServiceHatch = new THREE.Group();
    washerServiceHatch.position.set(0.31, 1.379, -0.02);
    washerGroup.add(washerServiceHatch);

    const hatchTray = new THREE.Mesh(roundedBox(0.24, 0.014, 0.28, 2, 0.003), matDarkAluminum);
    hatchTray.position.y = 0.005;
    washerServiceHatch.add(hatchTray);

    const hatchPcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.012, 0.21),
      new THREE.MeshStandardMaterial({ color: 0x0b4a2b, roughness: 0.45, metalness: 0.1 })
    );
    hatchPcb.position.y = 0.014;
    washerServiceHatch.add(hatchPcb);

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

    // Central Knurled Metallic Rotary Selector Dial
    const dialCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.018, 28), matChrome);
    dialCollar.rotation.x = Math.PI / 2;
    dialCollar.position.set(-0.02, 1.24, 0.45);
    washerGroup.add(dialCollar);

    const dialFace = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.028, 28), matPianoBlack);
    dialFace.rotation.x = Math.PI / 2;
    dialFace.position.set(-0.02, 1.24, 0.456);
    washerGroup.add(dialFace);

    const dialMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.005, 0.022, 0.006),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    dialMarker.position.set(-0.02, 1.266, 0.471);
    washerGroup.add(dialMarker);

    const tickGeo = new THREE.BoxGeometry(0.004, 0.01, 0.004);
    for (let t = 0; t < 10; t++) {
      const ang = -Math.PI * 0.72 + (t / 9) * Math.PI * 1.44;
      const tick = new THREE.Mesh(tickGeo, t === 5 ? dialMarker.material : matChrome);
      tick.position.set(-0.02 + Math.sin(ang) * 0.068, 1.24 + Math.cos(ang) * 0.068, 0.453);
      tick.rotation.z = -ang;
      washerGroup.add(tick);
    }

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
    const drumLight = new THREE.PointLight(0xe0f2fe, 1.65, 1.35, 1.8);
    drumLight.position.set(0, 0.72, 0.36);
    washerGroup.add(drumLight);

    const drumWallMat = new THREE.MeshStandardMaterial({
      map: drumMaps.map,
      normalMap: drumMaps.normalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.2,
      metalness: 0.9,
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

    for (let f = 0; f < 3; f++) {
      const ang = (f * Math.PI * 2) / 3;
      const paddle = new THREE.Mesh(roundedBox(0.036, 0.12, 0.16, 2, 0.008), matBrushedSteel);
      paddle.position.set(Math.cos(ang) * 0.22, Math.sin(ang) * 0.22, -0.01);
      paddle.rotation.z = ang + Math.PI / 2;
      washerDrumSpin.add(paddle);
    }

    // Subtle Realistic Suds/Soap Foam at lower half of drum
    const sudRng = createRng(303);
    const bubbleCount = 26;
    const bubbleGeo = new THREE.SphereGeometry(0.022, 10, 10);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fcff,
      roughness: 0.12,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.86,
    });
    const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
    const bubbleData = [];
    for (let i = 0; i < bubbleCount; i++) {
      const a = Math.PI + (sudRng() - 0.5) * Math.PI * 0.85;
      const r = 0.06 + sudRng() * 0.18;
      const s = 0.55 + sudRng() * 0.95;
      bubbleData.push({ a, r, s, z: 0.02 + sudRng() * 0.06, phase: sudRng() * Math.PI * 2 });
    }
    washerDrumSpin.add(bubbleMesh);

    // Exposed Outer Tub Drive Spindle + Bearing Boss + Heating Element when Inner Drum is Removed in Washer-Clean Mode
    const washerEmptyTubGroup = new THREE.Group();
    washerEmptyTubGroup.position.set(0, 0.65, 0.22);
    washerEmptyTubGroup.visible = false;
    washerGroup.add(washerEmptyTubGroup);
    const outerTubBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.032, 24), matBrushedSteel);
    outerTubBoss.rotation.x = Math.PI / 2;
    outerTubBoss.position.z = 0.015;
    washerEmptyTubGroup.add(outerTubBoss);
    const outerTubSpindle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.13, 16), matChrome);
    outerTubSpindle.rotation.x = Math.PI / 2;
    outerTubSpindle.position.z = 0.075;
    washerEmptyTubGroup.add(outerTubSpindle);
    const outerTubHeater = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.011, 8, 28, Math.PI * 0.72), matBrass);
    outerTubHeater.position.set(0, -0.06, 0.035);
    outerTubHeater.rotation.z = Math.PI * 1.14;
    washerEmptyTubGroup.add(outerTubHeater);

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

    const doorCatch = new THREE.Mesh(roundedBox(0.036, 0.11, 0.03, 2, 0.008), matDarkAluminum);
    doorCatch.position.set(0.355, 0.65, 0.448);
    washerDoorCabinetGroup.add(doorCatch);

    const matWasherGlass = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.03,
      metalness: 0.02,
      ior: 1.35,
      transparent: true,
      opacity: 0.08,
      clearcoat: 0.55,
      clearcoatRoughness: 0.04,
      envMapIntensity: 0.45,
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

    for (let f = 0; f < 3; f++) {
      const ang = (f * Math.PI * 2) / 3;
      const paddle = new THREE.Mesh(roundedBox(0.042, 0.075, 0.24, 2, 0.009), matBrushedSteel);
      paddle.position.set(Math.cos(ang) * 0.225, Math.sin(ang) * 0.225, 0.0);
      paddle.rotation.z = ang + Math.PI / 2;
      extractedDrumGroup.add(paddle);
      // 3-Arm Cast Aluminum Rear Spider Bracket & Stainless Drive Shaft
      const arm = new THREE.Mesh(roundedBox(0.045, 0.26, 0.024, 2, 0.006), matDarkAluminum);
      arm.position.set(Math.cos(ang) * 0.135, Math.sin(ang) * 0.135, -0.16);
      arm.rotation.z = ang - Math.PI / 2;
      extractedDrumGroup.add(arm);
    }
    const spiderBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.04, 18), matBrushedSteel);
    spiderBoss.rotation.x = Math.PI / 2;
    spiderBoss.position.z = -0.17;
    extractedDrumGroup.add(spiderBoss);
    const spiderShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 16), matChrome);
    spiderShaft.rotation.x = Math.PI / 2;
    spiderShaft.position.z = -0.24;
    extractedDrumGroup.add(spiderShaft);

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

    // Authentic Grounded Technician Tool Case + Digital Clamp Meter tucked neatly in clear center floor
    const techKitGroup = new THREE.Group();
    techKitGroup.position.set(0.69, 0, 0.44);
    techKitGroup.rotation.y = -0.22;
    washerGroup.add(techKitGroup);
    addContactShadow(techKitGroup, 0.56, 0.42, 0, 0.004, 0, false, 0.35);

    const toolTray = new THREE.Mesh(roundedBox(0.46, 0.14, 0.32, 3, 0.015), matCharcoalRubber);
    toolTray.position.y = 0.07;
    toolTray.castShadow = true;
    techKitGroup.add(toolTray);

    const toolTrayLid = new THREE.Mesh(roundedBox(0.46, 0.24, 0.03, 3, 0.01), matBrandBlue);
    toolTrayLid.position.set(0, 0.23, -0.155);
    toolTrayLid.rotation.x = -0.22;
    toolTrayLid.castShadow = true;
    techKitGroup.add(toolTrayLid);

    // Yellow/Black Digital Clamp Meter (Ampe kìm) resting neatly inside/on tray
    const clampMeterBody = new THREE.Mesh(
      roundedBox(0.075, 0.03, 0.19, 2, 0.006),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 })
    );
    clampMeterBody.position.set(-0.08, 0.155, 0.03);
    clampMeterBody.rotation.y = 0.15;
    techKitGroup.add(clampMeterBody);
    const clampJaw = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 16, Math.PI * 1.65), matCharcoalRubber);
    clampJaw.rotation.x = Math.PI / 2;
    clampJaw.position.set(-0.095, 0.16, -0.08);
    techKitGroup.add(clampJaw);

    // Chrome Wrench + Insulated Electrician Screwdriver lying realistically inside kit
    const chromeWrench = new THREE.Mesh(roundedBox(0.025, 0.012, 0.24, 2, 0.004), matChrome);
    chromeWrench.position.set(0.05, 0.15, 0.01);
    chromeWrench.rotation.y = -0.28;
    techKitGroup.add(chromeWrench);

    const screwdriverGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.018, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.4 })
    );
    screwdriverGrip.rotation.x = Math.PI / 2;
    screwdriverGrip.position.set(0.14, 0.152, 0.05);
    screwdriverGrip.rotation.z = 0.15;
    techKitGroup.add(screwdriverGrip);
    const screwdriverShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 8), matChrome);
    screwdriverShaft.rotation.x = Math.PI / 2;
    screwdriverShaft.position.set(0.156, 0.152, -0.05);
    screwdriverShaft.rotation.z = 0.15;
    techKitGroup.add(screwdriverShaft);

    // ================= 4. STATION C: BRUSHED INOX FRIDGE + R32 GAS CYLINDER + MANIFOLD GAUGE & COMPRESSOR =================
    const fridgeGroup = new THREE.Group();
    fridgeGroup.position.set(1.82, 0, 0.22);
    fridgeGroup.rotation.y = -0.32;
    fridgeGroup.userData.appliance = 'fridge';
    stageRoot.add(fridgeGroup);
    addContactShadow(fridgeGroup, 1.48, 1.35, 0, 0.004, -0.04, false, 0.42);

    // Leveling Feet under Refrigerator
    for (const fx of [-0.46, 0.46]) {
      for (const fz of [-0.38, 0.34]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.035, 14), matCharcoalRubber);
        foot.position.set(fx, 0.018, fz);
        fridgeGroup.add(foot);
      }
    }

    // Solid Lower Freezer Cabinet + True Deep Hollow U-Shaped Upper Refrigerator Cavity!
    const fridgeLowerBlock = new THREE.Mesh(roundedBox(1.06, 1.02, 0.96, 4, 0.03), matBrushedSteel);
    fridgeLowerBlock.position.set(0, 0.54, -0.06);
    fridgeLowerBlock.castShadow = true;
    fridgeLowerBlock.receiveShadow = true;
    fridgeGroup.add(fridgeLowerBlock);

    // Back, Top & Left/Right Side Shell Walls forming real recessed refrigerator depth
    const cabBackShell = new THREE.Mesh(roundedBox(1.06, 1.36, 0.14, 3, 0.025), matBrushedSteel);
    cabBackShell.position.set(0, 1.69, -0.47);
    cabBackShell.castShadow = true;
    cabBackShell.receiveShadow = true;
    fridgeGroup.add(cabBackShell);

    for (const sx of [-0.495, 0.495]) {
      const sidePanel = new THREE.Mesh(roundedBox(0.07, 1.36, 0.96, 3, 0.02), matBrushedSteel);
      sidePanel.position.set(sx, 1.69, -0.06);
      sidePanel.castShadow = true;
      sidePanel.receiveShadow = true;
      fridgeGroup.add(sidePanel);
    }

    const cabTopCap = new THREE.Mesh(roundedBox(1.06, 0.08, 0.96, 3, 0.02), matBrushedSteel);
    cabTopCap.position.set(0, 2.33, -0.06);
    cabTopCap.castShadow = true;
    fridgeGroup.add(cabTopCap);

    // Crisp White Matte ABS Inner Liner Cavity Walls + Brushed Steel Multi-Air-Flow Tower + Cold LED Lighting
    const absWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.42 });
    const innerBackWall = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.24, 0.04), absWhiteMat);
    innerBackWall.position.set(0, 1.69, -0.37);
    innerBackWall.receiveShadow = true;
    fridgeGroup.add(innerBackWall);

    const airFlowTower = new THREE.Mesh(roundedBox(0.18, 1.06, 0.024, 2, 0.006), matBrushedSteel);
    airFlowTower.position.set(0, 1.72, -0.34);
    fridgeGroup.add(airFlowTower);

    for (let lv = 0; lv < 7; lv++) {
      const vent = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.012, 0.006),
        matDarkAluminum
      );
      vent.position.set(0, 1.38 + lv * 0.11, -0.326);
      fridgeGroup.add(vent);
    }

    // Brushed Steel Top & Center Door Hinges
    for (const [hx, hy, hz] of [[0.49, 2.385, 0.435], [0.495, 1.03, 0.455]]) {
      const hingeCap = new THREE.Mesh(roundedBox(0.085, 0.036, 0.095, 2, 0.008), matBrushedSteel);
      hingeCap.position.set(hx, hy, hz);
      hingeCap.castShadow = true;
      fridgeGroup.add(hingeCap);
    }

    for (const ix of [-0.455, 0.455]) {
      const innerSideWall = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.24, 0.78), absWhiteMat);
      innerSideWall.position.set(ix, 1.69, 0.01);
      innerSideWall.receiveShadow = true;
      fridgeGroup.add(innerSideWall);
    }
    const innerBottomWall = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.03, 0.78), absWhiteMat);
    innerBottomWall.position.set(0, 1.07, 0.01);
    fridgeGroup.add(innerBottomWall);

    const innerTopWall = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.03, 0.78), absWhiteMat);
    innerTopWall.position.set(0, 2.29, 0.01);
    fridgeGroup.add(innerTopWall);

    // Top Fridge Interior LED Diffuser Light Bar + Crisp Chilled Shelf Light
    const fridgeLedBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.024, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xf0f9ff })
    );
    fridgeLedBar.position.set(0, 2.265, 0.16);
    fridgeGroup.add(fridgeLedBar);

    const fridgeInteriorLight = new THREE.PointLight(0xe0f2fe, 2.15, 2.6, 1.8);
    fridgeInteriorLight.position.set(0, 2.15, 0.36);
    fridgeGroup.add(fridgeInteriorLight);

    // Deep Tempered Glass Shelves spanning cavity + Brushed Chrome Front Edges
    for (const sy of [1.46, 1.76, 2.04]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.018, 0.56), matClearGlass);
      shelf.position.set(0, sy, 0.05);
      fridgeGroup.add(shelf);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.018, 0.018), matChrome);
      trim.position.set(0, sy, 0.335);
      fridgeGroup.add(trim);
    }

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

    // Authentic organic produce visible clearly inside deep crisper drawer
    // 1) Layered leafy green lettuce / napa cabbage head
    const lettuceGroup = new THREE.Group();
    lettuceGroup.position.set(-0.22, 1.21, 0.16);
    fridgeGroup.add(lettuceGroup);
    const lettuceMatOuter = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45, side: THREE.DoubleSide });
    const lettuceMatInner = new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.4, side: THREE.DoubleSide });
    const lettuceCore = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), lettuceMatInner);
    lettuceGroup.add(lettuceCore);
    for (let lp = 0; lp < 8; lp++) {
      const ang = (lp / 8) * Math.PI * 2;
      const petal = new THREE.Mesh(
        new THREE.SphereGeometry(0.056, 12, 10, 0, Math.PI, 0.25, Math.PI * 0.65),
        lp % 2 === 0 ? lettuceMatOuter : lettuceMatInner
      );
      petal.rotation.set(0.32, ang, 0);
      petal.position.set(Math.cos(ang) * 0.012, 0.008, Math.sin(ang) * 0.012);
      lettuceGroup.add(petal);
    }

    // 2) Two stemmed orchard apples
    const applePts = [
      new THREE.Vector2(0, 0.006),
      new THREE.Vector2(0.036, 0),
      new THREE.Vector2(0.048, 0.025),
      new THREE.Vector2(0.046, 0.062),
      new THREE.Vector2(0.026, 0.078),
      new THREE.Vector2(0, 0.068),
    ];
    const appleGeo = new THREE.LatheGeometry(applePts, 16);
    const appleMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.24, clearcoat: 0.55 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 });
    for (const [ax, az] of [[-0.04, 0.2], [0.05, 0.14]]) {
      const apple = new THREE.Mesh(appleGeo, appleMat);
      apple.position.set(ax, 1.16, az);
      fridgeGroup.add(apple);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.022, 6), stemMat);
      stem.position.set(ax, 1.24, az);
      stem.rotation.z = 0.2;
      fridgeGroup.add(stem);
    }

    // 3) Bunch of curved ripe bananas
    const bananaMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
    for (let b = 0; b < 3; b++) {
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.14 + b * 0.022, 1.24, 0.14),
        new THREE.Vector3(0.2 + b * 0.018, 1.19, 0.19),
        new THREE.Vector3(0.27 + b * 0.012, 1.21, 0.24),
      ]);
      const banana = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 12, 0.016, 8, false), bananaMat);
      banana.rotation.x = 0.08 * b;
      fridgeGroup.add(banana);
    }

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

    // Open 6-Egg Tray beside bottles on middle glass shelf
    const eggTray = new THREE.Mesh(
      roundedBox(0.16, 0.026, 0.11, 2, 0.006),
      new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, roughness: 0.25, transparent: true, opacity: 0.65 })
    );
    eggTray.position.set(0.24, 1.48, 0.18);
    fridgeGroup.add(eggTray);
    const eggMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.38 });
    const eggGeo = new THREE.SphereGeometry(0.021, 12, 10);
    for (let er = 0; er < 2; er++) {
      for (let ec = 0; ec < 3; ec++) {
        const egg = new THREE.Mesh(eggGeo, eggMat);
        egg.scale.set(0.86, 1.18, 0.86);
        egg.position.set(0.195 + ec * 0.044, 1.502, 0.155 + er * 0.048);
        fridgeGroup.add(egg);
      }
    }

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

    for (const [cx, cz, cCol, cTitle] of [[-0.22, 0.2, '#e11d48', 'COLA'], [-0.12, 0.19, '#0284c7', 'SODA']]) {
      const can = new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.034, 0.115, 18),
        new THREE.MeshStandardMaterial({ map: makeFoodLabelTex(cTitle, '330ML', cCol, '#ffffff'), metalness: 0.55, roughness: 0.26 })
      );
      can.position.set(cx, 1.828, cz);
      fridgeGroup.add(can);
      const canTop = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.008, 18), matChrome);
      canTop.position.set(cx, 1.888, cz);
      fridgeGroup.add(canTop);
    }

    const jarGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.115, 18),
      new THREE.MeshPhysicalMaterial({ color: 0xfde047, roughness: 0.15, transparent: true, opacity: 0.85, clearcoat: 0.85 })
    );
    jarGlass.position.set(0.04, 1.828, 0.16);
    fridgeGroup.add(jarGlass);
    const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 18), matBrass);
    jarLid.position.set(0.04, 1.894, 0.16);
    fridgeGroup.add(jarLid);

    // Lower Freezer Door (Brushed Steel + Recessed Pocket Handle)
    const freezerDoor = new THREE.Mesh(roundedBox(1.03, 0.92, 0.075, 4, 0.025), matBrushedSteel);
    freezerDoor.position.set(0, 0.54, 0.465);
    freezerDoor.castShadow = true;
    fridgeGroup.add(freezerDoor);

    const freezerPocket = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.038, 0.022), matDarkAluminum);
    freezerPocket.position.set(0, 0.985, 0.488);
    fridgeGroup.add(freezerPocket);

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

    // Inner Door Bottle Balconies with Chrome Retaining Rails + Mini Condiment Bottles!
    for (const dy of [-0.36, 0.06]) {
      const doorTray = new THREE.Mesh(roundedBox(0.76, 0.09, 0.11, 2, 0.008), matClearGlass);
      doorTray.position.set(-0.515, dy, -0.1);
      fridgeDoorPivot.add(doorTray);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.012, 0.008), matChrome);
      rail.position.set(-0.515, dy + 0.045, -0.152);
      fridgeDoorPivot.add(rail);
    }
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
      new THREE.MeshPhysicalMaterial({ color: 0x52b6af, roughness: 0.26, metalness: 0.35, clearcoat: 0.45 })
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
    const valveWheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.008, 10, 22), matDarkAluminum);
    valveWheelRing.rotation.x = Math.PI / 2;
    valveWheelRing.position.y = 0.635;
    tankGroup.add(valveWheelRing);
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.008, 0.01), matDarkAluminum);
      spoke.rotation.y = (s * Math.PI) / 3;
      spoke.position.y = 0.635;
      tankGroup.add(spoke);
    }
    const valveCapNut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 6), matBrass);
    valveCapNut.position.y = 0.638;
    tankGroup.add(valveCapNut);

    // Real Hermetic Inverter Compressor (Block tủ lạnh) resting cleanly on 4 rubber vibration pads + bakelite terminal box
    const compressorGroup = new THREE.Group();
    compressorGroup.position.set(-0.14, 0.014, 0.08);
    serviceBay.add(compressorGroup);

    for (const [fx, fz] of [[-0.085, -0.07], [0.085, -0.07], [-0.085, 0.07], [0.085, 0.07]]) {
      const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.018, 12), matCharcoalRubber);
      footPad.position.set(fx, 0.009, fz);
      compressorGroup.add(footPad);
    }

    const compPts = [
      new THREE.Vector2(0, 0.014),
      new THREE.Vector2(0.125, 0.014),
      new THREE.Vector2(0.135, 0.06),
      new THREE.Vector2(0.13, 0.225),
      new THREE.Vector2(0.095, 0.275),
      new THREE.Vector2(0, 0.29),
    ];
    const compBody = new THREE.Mesh(
      new THREE.LatheGeometry(compPts, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x161b22, roughness: 0.24, metalness: 0.55, clearcoat: 0.5 })
    );
    compBody.castShadow = true;
    compressorGroup.add(compBody);

    const terminalBox = new THREE.Mesh(roundedBox(0.065, 0.095, 0.045, 2, 0.008), matDarkAluminum);
    terminalBox.position.set(-0.125, 0.14, -0.01);
    compressorGroup.add(terminalBox);

    // Copper process/suction/discharge stubs + brass service fitting welded onto compressor
    for (const [px, py, pz, rx] of [[0.11, 0.19, 0.03, 0.4], [-0.09, 0.18, 0.07, -0.35]]) {
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10), matCopper);
      stub.position.set(px, py, pz);
      stub.rotation.z = rx;
      compressorGroup.add(stub);
    }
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
    const manifoldNeedles = {};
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

      const dialFaceMesh = new THREE.Mesh(new THREE.CircleGeometry(0.068, 24), new THREE.MeshBasicMaterial({ map: d.tex }));
      dialFaceMesh.position.set(d.x, 0.11, 0.023);
      manifoldGroup.add(dialFaceMesh);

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
    for (const h of hoseSpecs) {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(h.pts), 40, 0.011, 8, false),
        new THREE.MeshStandardMaterial({ color: h.col, roughness: 0.45 })
      );
      tube.castShadow = true;
      serviceBay.add(tube);
    }

    // ================= 4A. AUTHENTIC 4-STEP ALUMINUM A-FRAME STEP LADDER (THANG CHỮ A NHÔM) =================
    const stepLadderGroup = new THREE.Group();
    stepLadderGroup.userData.appliance = 'ac';
    stageRoot.add(stepLadderGroup);
    addContactShadow(stepLadderGroup, 0.92, 1.18, 0, 0.004, 0, false, 0.44);

    const matLadderRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, metalness: 0.1 });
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
      // Front climbing stiles & rear bracing stiles sloping to apex (+Z = toward appliance wall)
      const fBot = new THREE.Vector3(sideX * railX0, ladderFrontY0, ladderFrontZ0);
      const fTop = new THREE.Vector3(sideX * railX1, ladderFrontY1, ladderFrontZ1);
      addLadderRail(fBot, fTop);
      const rBot = new THREE.Vector3(sideX * railX0, ladderRearY0, ladderRearZ0);
      const rTop = new THREE.Vector3(sideX * railX1, ladderRearY1, ladderRearZ1);
      addLadderRail(rBot, rTop);

      // Serrated black EPDM non-slip rubber floor shoes flush at floor y = 0.000
      for (const fz of [ladderFrontZ0, ladderRearZ0]) {
        const shoe = new THREE.Mesh(roundedBox(0.048, 0.036, 0.072, 2, 0.008), matCharcoalRubber);
        shoe.position.set(sideX * railX0, 0.018, fz);
        shoe.castShadow = true;
        stepLadderGroup.add(shoe);
      }

      // Red galvanized steel hinge gusset plates at apex & exact rail-to-rail spreader lock arm
      const gusset = new THREE.Mesh(roundedBox(0.018, 0.095, 0.088, 2, 0.004), matLadderRed);
      gusset.position.set(sideX * (railX1 + 0.014), 1.09, 0.19);
      stepLadderGroup.add(gusset);
      const spY = 0.48;
      const pF = new THREE.Vector3(sideX * (frontRailX(spY) - 0.016), spY, frontRailZ(spY));
      const pR = new THREE.Vector3(sideX * (rearRailX(spY) - 0.016), spY, rearRailZ(spY));
      const spLen = pF.distanceTo(pR);
      const spreader = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.022, spLen), matBrushedSteel);
      spreader.position.copy(pF).add(pR).multiplyScalar(0.5);
      spreader.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pR.clone().sub(pF).normalize());
      stepLadderGroup.add(spreader);
    }

    // Extruded Ribbed Anti-Slip Aluminum Steps welded flush between stiles + Red-Trim Top Platform Cap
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
        const rib = new THREE.Mesh(new THREE.BoxGeometry(treadW - 0.024, 0.004, 0.011), matCharcoalRubber);
        rib.position.set(0, st.y + 0.001, treadZ + rz);
        stepLadderGroup.add(rib);
      }
      const rx = rearRailX(st.y);
      const rz = rearRailZ(st.y);
      const rBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2 * rx, 10), matBrushedSteel);
      rBrace.rotation.z = Math.PI / 2;
      rBrace.position.set(0, st.y, rz);
      stepLadderGroup.add(rBrace);
    }

    const topCapPlatform = new THREE.Mesh(roundedBox(0.44, 0.036, 0.16, 2, 0.008), matLadderRed);
    topCapPlatform.position.set(0, 1.125, 0.19);
    topCapPlatform.castShadow = true;
    stepLadderGroup.add(topCapPlatform);
    const topTrayInlay = new THREE.Mesh(roundedBox(0.35, 0.012, 0.105, 2, 0.004), matCharcoalRubber);
    topTrayInlay.position.set(0, 1.145, 0.19);
    stepLadderGroup.add(topTrayInlay);

    // ================= 4B. REALISTIC RIGGED 3D SERVICE TECHNICIANS (3-TECH CREW: AC + WASHER + FRIDGE) =================
    const clothNormalTex = makeClothNormalMap();
    const uniformShirtTex = makeUniformShirtAtlas();
    const capBadgeTex = makeCapBadgeTexture();

    const matUniformNavy = new THREE.MeshPhysicalMaterial({
      color: 0x0f2854,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.38,
      sheenColor: new THREE.Color(0x60a5fa),
      sheenRoughness: 0.82,
    });
    const matUniformTorso = new THREE.MeshPhysicalMaterial({
      map: uniformShirtTex,
      normalMap: clothNormalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.82,
      metalness: 0.02,
      sheen: 0.36,
      sheenColor: new THREE.Color(0x60a5fa),
      sheenRoughness: 0.82,
    });
    const matTechSkin = new THREE.MeshPhysicalMaterial({
      color: 0xd9a684,
      roughness: 0.56,
      metalness: 0.01,
      sheen: 0.24,
      sheenColor: new THREE.Color(0xffd7c2),
      sheenRoughness: 0.72,
    });
    const matCargoPocket = new THREE.MeshStandardMaterial({ color: 0x202731, roughness: 0.88 });
    const matInnerTee = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });
    const matCapEmblem = new THREE.MeshPhysicalMaterial({ map: capBadgeTex, alphaTest: 0.35, roughness: 0.84, sheen: 0.3 });
    const matCapVisor = new THREE.MeshPhysicalMaterial({
      color: 0x0f2854, normalMap: clothNormalTex, normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.9, sheen: 0.28, sheenColor: new THREE.Color(0x49617f), sheenRoughness: 0.84,
    });
    const matCapThread = new THREE.MeshStandardMaterial({ color: 0x243b5b, roughness: 0.95 });
    const matCapBand = new THREE.MeshStandardMaterial({ color: 0x142a4d, roughness: 0.96, side: THREE.DoubleSide });
    const matHolsterYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
    const matHolsterRed = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.42 });
    const matClampYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.34 });
    const matProbeRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 });

    const matNitrileGlove = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.02 });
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
          vec3 whiteKnit = vec3(0.92, 0.94, 0.96);
          vec3 ribBand = vec3(0.14, 0.48, 0.78);
          float stipple = 0.92 + 0.08 * sin(vGloveBindPos.x * 780.0) * sin(vGloveBindPos.y * 780.0);
          vec3 navyDip = vec3(0.05, 0.14, 0.32) * stipple;
          float ribStripe = 0.96 + 0.04 * sin(vGloveBindPos.x * 460.0 + vGloveBindPos.z * 180.0);
          vec3 symNorm = vec3(sign(vGloveBindPos.x) * vGloveBindNorm.x, vGloveBindNorm.y, vGloveBindNorm.z);
          float palmDot = dot(symNorm, vec3(-0.74, -0.58, 0.22));
          float palmMask = clamp(smoothstep(-0.14, 0.14, palmDot) + smoothstep(0.115, 0.142, wristDist), 0.0, 1.0);
          vec3 gCol = mix(whiteKnit * ribStripe, navyDip, palmMask);
          if (wristDist < -0.0025) gCol = ribBand;
          diffuseColor.rgb = gCol;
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
    const hasPrunedHandBody = Boolean(baseGltf.asset?.extras?.prunedHandBody);
    const baseTechRoot = baseGltf.scene;
    baseTechRoot.updateMatrixWorld(true);

    let templateSkeleton = null;
    const discardedMats = new Set();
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
        const m = obj.material;
        if (!hasBakedRecolor) {
          const oldMap = m.map;
          m.map = recolorTexturePreserveShading(oldMap, [46, 56, 70], 'pants') || oldMap;
          if (oldMap && m.map !== oldMap) oldMap.dispose();
        }
        if (m.normalMap && m.normalMap !== clothNormalTex) m.normalMap.dispose();
        m.normalMap = clothNormalTex;
        m.normalScale = new THREE.Vector2(0.28, 0.28);
        m.roughness = 0.86;
        m.metalness = 0.03;
        for (const k in m) if (m[k]?.isTexture) sharedGlbTextures.add(m[k]);
        m.needsUpdate = true;
        sharedGlbMats[obj.name] = m;
      } else if (obj.name === 'Wolf3D_Outfit_Footwear') {
        const m = obj.material;
        if (!hasBakedRecolor) {
          const oldMap = m.map;
          m.map = recolorTexturePreserveShading(oldMap, [34, 41, 52], 'shoes') || oldMap;
          if (oldMap && m.map !== oldMap) oldMap.dispose();
        }
        m.roughness = 0.6;
        m.metalness = 0.05;
        for (const k in m) if (m[k]?.isTexture) sharedGlbTextures.add(m[k]);
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFootBindPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFootBindPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vFootBindPos;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                float outsoleMask = smoothstep(0.036, 0.024, vFootBindPos.y);
                float weltStripe = smoothstep(0.025, 0.032, vFootBindPos.y) * smoothstep(0.048, 0.039, vFootBindPos.y);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.11, 0.14), outsoleMask);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.76, 0.82), weltStripe * 0.78);
              `);
        };
        m.needsUpdate = true;
        sharedGlbMats[obj.name] = m;
      } else if (obj.name === 'EyeLeft' || obj.name === 'EyeRight') {
        if (sharedGlbMats.Wolf3D_Eye) {
          if (obj.material && obj.material !== sharedGlbMats.Wolf3D_Eye) discardedMats.add(obj.material);
          obj.material = sharedGlbMats.Wolf3D_Eye;
          return;
        }
        const em = obj.material;
        em.roughness = 0.06;
        em.metalness = 0.02;
        if ('clearcoat' in em) {
          em.clearcoat = 1.0;
          em.clearcoatRoughness = 0.03;
        }
        em.envMapIntensity = 1.5;
        for (const k in em) if (em[k]?.isTexture) sharedGlbTextures.add(em[k]);
        em.needsUpdate = true;
        sharedGlbMats.Wolf3D_Eye = em;
      } else if (obj.name === 'Wolf3D_Head') {
        const m = obj.material;
        if (!hasBakedRecolor) {
          const oldMap = m.map;
          m.map = recolorTexturePreserveShading(oldMap, [222, 174, 142], 'skin') || oldMap;
          if (oldMap && m.map !== oldMap) oldMap.dispose();
        }
        for (const k in m) if (m[k]?.isTexture) sharedGlbTextures.add(m[k]);
        m.roughness = 0.5;
        m.metalness = 0.01;
        m.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vHeadBindPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeadBindPos = position;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vHeadBindPos;')
            .replace('#include <color_fragment>', `#include <color_fragment>
                float pore = fract(sin(dot(vHeadBindPos.xy * 620.0, vec2(12.9898, 78.233))) * 43758.5453);
                diffuseColor.rgb *= (0.97 + 0.03 * pore);
                diffuseColor.rgb += vec3(0.025, 0.008, 0.002) * smoothstep(1.52, 1.68, vHeadBindPos.y);
                float backHair = smoothstep(1.630, 1.662, vHeadBindPos.y) * smoothstep(0.032, -0.015, vHeadBindPos.z);
                float templeHair = smoothstep(1.662, 1.695, vHeadBindPos.y) * smoothstep(0.056, 0.072, abs(vHeadBindPos.x)) * smoothstep(0.088, 0.035, vHeadBindPos.z);
                float crownHair = smoothstep(1.740, 1.775, vHeadBindPos.y);
                float hairAlpha = clamp(max(max(backHair, templeHair), crownHair), 0.0, 1.0);
                float hairGrain = 0.85 + 0.15 * fract(sin(dot(vHeadBindPos.xy * 420.0, vec2(12.9898, 78.233))) * 43758.5453);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.065, 0.072, 0.095) * hairGrain, hairAlpha * 0.94);
              `);
        };
        m.needsUpdate = true;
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
      const segU = 56;
      const segV = 40;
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

      // White inner crewneck cotton tee edge visible ONLY inside open front V-throat
      const innerTeeGeo = new THREE.CylinderGeometry(0.064, 0.068, 0.044, 24, 1, false);
      innerTeeGeo.translate(0, 1.545, -0.008);
      const teeSkinMesh = new THREE.SkinnedMesh(innerTeeGeo.toNonIndexed(), matInnerTee);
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

        // 3D Beveled Chest Pocket Flap tucked flush onto anatomical pectoral contour
        const flap = new RoundedBoxGeometry(0.078, 0.028, 0.012, 2, 0.003);
        flap.rotateY(side * 0.26);
        flap.rotateX(-0.08);
        flap.translate(side * 0.088, 1.35, 0.116);
        appendStaticRiggedGeo(flap, 'Spine2', 'Spine1', 0.2);
      }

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

      // Contoured 3D Side Cargo Pockets tucked flush onto outer thighs & Hip Utility Tool Holster
      for (const side of [-1, 1]) {
        const legBone = boneByName[side > 0 ? 'LeftUpLeg' : 'RightUpLeg'];
        const thighHolder = new THREE.Group();
        thighHolder.applyMatrix4(legBone.matrixWorld.clone().invert());
        legBone.add(thighHolder);
        const legPos = getBoneBindPos(side > 0 ? 'LeftUpLeg' : 'RightUpLeg');
        const cargoPocket = new THREE.Mesh(
          roundedBox(0.018, 0.145, 0.1, 2, 0.005),
          matCargoPocket
        );
        cargoPocket.position.set(legPos.x + side * 0.069, 0.72, 0.006);
        cargoPocket.rotation.z = side * 0.055;
        cargoPocket.castShadow = true;
        thighHolder.add(cargoPocket);
      }

      const hipsBone = boneByName.Hips;
      const hipHolster = new THREE.Group();
      hipHolster.applyMatrix4(hipsBone.matrixWorld.clone().invert());
      hipsBone.add(hipHolster);
      const pouchBody = new THREE.Mesh(roundedBox(0.048, 0.115, 0.085, 2, 0.008), matCharcoalRubber);
      pouchBody.position.set(-0.184, 0.96, 0.02);
      pouchBody.castShadow = true;
      hipHolster.add(pouchBody);
      for (const [pz, mat] of [[-0.014, matHolsterYellow], [0.018, matHolsterRed]]) {
        const toolTip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.075, 10), mat);
        toolTip.position.set(-0.186, 1.03, 0.02 + pz);
        hipHolster.add(toolTip);
      }
    }

    buildSkinnedUniformShirt();

    // Sculpted Tapered Dark Hair + Realistic 6-Panel Baseball Cap + Curved Visor attached cleanly to Head Bone
    (function buildHeadwearAndHair() {
      const headBone = boneByName.Head;
      const holder = new THREE.Group();
      holder.applyMatrix4(headBone.matrixWorld.clone().invert());
      headBone.add(holder);

      // Soft tapered temple hairline is shaded seamlessly directly on Wolf3D_Head UV skin texture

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
        rigRoot: techHumanRoot,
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
      group.position.set(0.004, 0.072, 0.024);
      group.rotation.set(0.0, 0.0, -1.15);
      rightHandBone.add(group);
      const grip = new THREE.Mesh(roundedBox(0.036, 0.125, 0.068, 3, 0.01), matCharcoalRubber);
      grip.castShadow = true;
      group.add(grip);
      const hoseCoupling = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.022, 10), matDarkAluminum);
      hoseCoupling.position.set(0, -0.068, -0.015);
      grip.add(hoseCoupling);
      const hosePort = new THREE.Object3D();
      hosePort.position.set(0, -0.079, -0.015);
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
      repair: { x: 0.68, y: 0.74, z: -0.82, yaw: 2.52, stepZ: -0.095 },
      install: { x: -0.86, y: 0.52, z: -1.32, yaw: -1.68, stepZ: -0.250 },
    };
    MODE_STAGE_PLACEMENT.overview = MODE_STAGE_PLACEMENT.clean;

    const washerRepairPlacement = { x: -0.70, y: 0, z: 0.12, yaw: -1.24 };
    const washerCleanPlacement = { x: -0.49, y: 0, z: 0.74, yaw: -0.94 };
    const acWashTarget = new THREE.Vector3(-0.12, 2.79, -1.11);
    const washerWashTarget = new THREE.Vector3(-1.1973, 0.2694, 1.2942);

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
    const techClothMesh = new THREE.Group();
    acTech.leftHandBone.add(techClothMesh);

    const POSE_CACHE = {
      clean: acTech.bakePose({
        hipDrop: -0.032,
        spinePitch: 0.06,
        spineYaw: -0.04,
        headPitch: -0.22,
        headYaw: -0.05,
        lFoot: new THREE.Vector3(0.105, ankleToSoleY, 0.0),
        rFoot: new THREE.Vector3(-0.105, ankleToSoleY, 0.0),
        rHand: new THREE.Vector3(-0.14, 1.51, 0.14),
        rPole: new THREE.Vector3(-0.24, 1.30, 0.364),
        aimTool: { base: tBrassCoupler, tip: tNozzleTip, lookAt: posePoint(acGroup, acWashTarget, MODE_STAGE_PLACEMENT.clean), backDir: new THREE.Vector3(-0.84, 0.40, -0.81) },
        rCurl: 0.96,
        lHand: new THREE.Vector3(0.24, 1.62, 0.28),
        lPole: new THREE.Vector3(0.34, 1.30, 0.06),
        lWristAim: new THREE.Vector3(-0.34, 0.56, 0.76),
        lBackDir: new THREE.Vector3(0.62, 0.48, -0.62),
        lCurl: 0.84,
      }),
      install: acTech.bakePose({
        hipDrop: -0.032,
        spinePitch: 0.08,
        spineYaw: -0.04,
        headPitch: 0.02,
        headYaw: 0.04,
        lFoot: new THREE.Vector3(0.105, ankleToSoleY, 0.0),
        rFoot: new THREE.Vector3(-0.105, ankleToSoleY, 0.0),
        rHand: new THREE.Vector3(-0.07, 1.365, 0.415),
        rPole: new THREE.Vector3(-0.22, 1.22, 0.06),
        aimTool: { base: tWrenchBase, tip: tWrenchJawCenter, contact: posePoint(condenserGroup, new THREE.Vector3(0.695, -0.35, -0.06), MODE_STAGE_PLACEMENT.install), dir: new THREE.Vector3(0.14, 0.72, 0.68), backDir: new THREE.Vector3(-0.86, 0.35, -0.36) },
        rCurl: 0.96,
        lHand: new THREE.Vector3(0.05, 1.59, 0.405),
        lPole: new THREE.Vector3(0.24, 1.26, 0.08),
        lWristAim: new THREE.Vector3(-0.28, 0.24, 0.93),
        lBackDir: new THREE.Vector3(0.65, 0.52, -0.55),
        lCurl: 0.92,
      }),
      repair: acTech.bakePose({
        hipDrop: -0.032,
        spinePitch: 0.04,
        spineYaw: 0.04,
        headPitch: 0.15,
        headYaw: 0.53,
        lFoot: new THREE.Vector3(0.105, ankleToSoleY, 0.0),
        rFoot: new THREE.Vector3(-0.105, ankleToSoleY, 0.0),
        rHand: new THREE.Vector3(-0.11, 1.89, 0.31),
        rPole: new THREE.Vector3(-0.24, 1.54, -0.06),
        aimTool: { base: tProbeRear, tip: tProbeTip, contact: posePoint(acTestPad, new THREE.Vector3(0, 0.006, 0), MODE_STAGE_PLACEMENT.repair), dir: new THREE.Vector3(0.00, 0.30, 0.95), backDir: new THREE.Vector3(-0.84, 0.24, -0.48) },
        rCurl: 0.95,
        lHand: new THREE.Vector3(0.28, 1.44, 0.33),
        lPole: new THREE.Vector3(0.48, 1.25, 0.04),
        readMeter: { base: tClampCenter, tip: tClampScreenTip, upFrom: tClampBottom, upTo: tClampJawTip },
        lCurl: 0.82,
        lFingerFlexion: CLAMP_METER_FLEXION,
      }),
    };
    POSE_CACHE.overview = POSE_CACHE.clean;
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
    const WASHER_TECH_POSE = washerTech.bakePose({
      hipDrop: -0.003,
      spinePitch: 0.22,
      spineYaw: 0.04,
      neckPitch: -0.02,
      headPitch: 0.29,
      headYaw: 0.58,
      lFoot: new THREE.Vector3(0.12, washerTech.ankleToSoleY, 0.035),
      rFoot: new THREE.Vector3(-0.12, washerTech.ankleToSoleY, -0.035),
      lLegPole: new THREE.Vector3(0.24, 0.46, 0.56),
      rLegPole: new THREE.Vector3(-0.24, 0.46, 0.54),
      lFootYaw: 0.08,
      rFootYaw: -0.08,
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
    const WASHER_TECH_CLEAN_POSE = washerTech.bakePose({
      hipDrop: -0.51,
      spinePitch: 0.32,
      spineYaw: 0.04,
      neckPitch: 0.08,
      headPitch: 0.14,
      headYaw: 0.02,
      lFoot: new THREE.Vector3(0.22, washerTech.ankleToSoleY, 0.16),
      rFoot: new THREE.Vector3(-0.13, 0.295, -0.35),
      lLegPole: new THREE.Vector3(0.29, 0.86, 0.48),
      rLegPole: new THREE.Vector3(-0.14, 0.04, 0.58),
      lFootYaw: 0.18,
      rFootYaw: -0.06,
      rFootPitch: 0.88,
      rToePitch: -0.32,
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
    washerTech.mountRig();
    washerTech.applyBakedPose(WASHER_TECH_POSE, 1);

    // ---- Instantiate Technician 3: Refrigerator & R32 Gas Service Specialist (one-knee-down beside Service Bay) ----
    const fridgeTech = createTechnicianRig(fridgeTechRoot, 'fridge', [3.22, 0.0, 0.91], -1.30);
    const FRIDGE_TECH_POSE = fridgeTech.bakePose({
      hipDrop: -0.51,
      spinePitch: 0.28,
      spineYaw: 0.04,
      neckPitch: 0.06,
      headPitch: 0.14,
      headYaw: 0.04,
      lFoot: new THREE.Vector3(0.24, fridgeTech.ankleToSoleY, 0.25),
      rFoot: new THREE.Vector3(-0.13, 0.295, -0.35),
      lLegPole: new THREE.Vector3(0.29, 0.86, 0.54),
      rLegPole: new THREE.Vector3(-0.14, 0.04, 0.58),
      lFootYaw: 0.26,
      rFootYaw: -0.06,
      rFootPitch: 0.88,
      rToePitch: -0.32,
      rHand: new THREE.Vector3(0.03664, 0.739, 0.441),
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
    fridgeTech.mountRig();
    fridgeTech.applyBakedPose(FRIDGE_TECH_POSE, 1);

    function addKneePad(parent) {
      const pad = new THREE.Mesh(roundedBox(0.22, 0.022, 0.18, 3, 0.008), matCharcoalRubber);
      pad.castShadow = true;
      pad.receiveShadow = true;
      parent.add(pad);
      return pad;
    }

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
      const isClean = modeKey === 'clean';
      const isInstall = modeKey === 'install';
      const isRepair = modeKey === 'repair';
      const isWasherClean = modeKey === 'washer-clean';
      const poseKey = isRepair ? 'repair' : (isInstall ? 'install' : 'clean');
      const targetPose = POSE_CACHE[poseKey];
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

      acTech.applyBakedPose(targetPose, 1);

      const washerPlace = isWasherClean ? washerCleanPlacement : washerRepairPlacement;
      washerTech.root.position.set(washerPlace.x, washerPlace.y, washerPlace.z);
      washerTech.root.rotation.y = washerPlace.yaw;
      washerTech.applyBakedPose(isWasherClean ? WASHER_TECH_CLEAN_POSE : WASHER_TECH_POSE, 1);
      if (isWasherClean) {
        washerTech.boneByName.Head.rotateY(Math.sin(motion * 1.25) * 0.025);
        seatKneePad(washerKneePad, washerTech);
      }

      fridgeTech.applyBakedPose(FRIDGE_TECH_POSE, 1);

      const showSprayTools = (isClean || modeKey === 'overview' || activeFocus === 'ac') && !isInstall && !isRepair && !isWasherClean && modeKey !== 'washer-repair' && modeKey !== 'fridge-repair';
      techGunGroup.visible = showSprayTools;
      techClothMesh.visible = false;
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

    const gunFeedHose = createDynamicTube(6, 0.011, 28, 8, matCharcoalRubber);
    cleaningRig.add(gunFeedHose);

    const probeLeadTube = createDynamicTube(6, 0.0045, 24, 6, matProbeRed);
    stageRoot.add(probeLeadTube);

    const washerLeadTube = createDynamicTube(7, 0.0038, 32, 6, matCharcoalRubber);
    stageRoot.add(washerLeadTube);
    const washerProbeLead = createDynamicTube(6, 0.0038, 32, 6, matProbeRed);
    stageRoot.add(washerProbeLead);

    const washerGunHose = createDynamicTube(6, 0.010, 28, 8, matCharcoalRubber);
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

    const sprayConeCanvas = document.createElement('canvas');
    sprayConeCanvas.width = 256;
    sprayConeCanvas.height = 128;
    const scCtx = sprayConeCanvas.getContext('2d');
    const scGrad = scCtx.createLinearGradient(0, 128, 0, 0);
    scGrad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    scGrad.addColorStop(0.30, 'rgba(224,242,254,0.94)');
    scGrad.addColorStop(0.74, 'rgba(56,189,248,0.78)');
    scGrad.addColorStop(0.95, 'rgba(14,165,233,0.34)');
    scGrad.addColorStop(1.0, 'rgba(14,165,233,0.0)');
    scCtx.fillStyle = scGrad;
    scCtx.fillRect(0, 0, 256, 128);
    for (let s = 0; s < 32; s++) {
      const sx = (s / 32) * 256 + 1;
      const sg = scCtx.createLinearGradient(sx, 128, sx, 0);
      sg.addColorStop(0.0, 'rgba(255,255,255,0.98)');
      sg.addColorStop(0.72, 'rgba(224,242,254,0.76)');
      sg.addColorStop(0.96, 'rgba(56,189,248,0.24)');
      sg.addColorStop(1.0, 'rgba(56,189,248,0.0)');
      scCtx.fillStyle = sg;
      scCtx.fillRect(sx, 0, 4, 128);
    }
    const sprayConeTex = new THREE.CanvasTexture(sprayConeCanvas);
    sprayConeTex.colorSpace = THREE.SRGBColorSpace;

    const sprayCoreGeo = new THREE.CylinderGeometry(0.16, 0.004, 1, 20, 1, true);
    sprayCoreGeo.translate(0, 0.5, 0);
    const sprayFanGeo = new THREE.CylinderGeometry(0.32, 0.007, 1, 24, 1, true);
    sprayFanGeo.translate(0, 0.5, 0);
    const sprayOuterMistGeo = new THREE.CylinderGeometry(0.40, 0.009, 1, 24, 1, true);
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
      sprayRig.group.position.copy(origin);
      sprayRig.group.scale.set(1, jetLen, 1);
      sprayRig.group.quaternion.setFromRotationMatrix(tmpSprayMat4.makeBasis(tmpSpraySide, tmpSprayJet, tmpSprayThin));
    }

    const acSpraySeeds = Array.from({ length: 640 }, (_, i) => {
      const isRunoff = i >= 430;
      return {
        isRunoff,
        spreadX: isRunoff ? ((particleRng() - 0.5) * 0.56) : ((particleRng() - 0.48) * 0.72),
        spreadY: (particleRng() - 0.5) * 0.12,
        spreadZ: (particleRng() - 0.5) * 0.035,
        splashDrop: isRunoff ? (0.24 + particleRng() * 0.22) : (0.04 + particleRng() * 0.08),
        runoffStartY: 2.61 + particleRng() * 0.10,
        phase: particleRng(),
        speed: isRunoff ? (1.05 + particleRng() * 0.85) : (1.9 + particleRng() * 1.6),
      };
    });
    const acSpray = createFlatFanWaterSpray({ parent: acGroup, count: 640, pointSize: 0.032, fanScale: 1.0, seeds: acSpraySeeds });

    const washerSpraySeeds = Array.from({ length: 580 }, (_, i) => {
      const isRunoff = i >= 380;
      return {
        isRunoff,
        spreadX: (particleRng() - 0.5) * 0.44,
        spreadY: (particleRng() - 0.5) * 0.24,
        spreadZ: (particleRng() - 0.5) * 0.24,
        splashDrop: isRunoff ? (0.20 + particleRng() * 0.24) : (0.04 + particleRng() * 0.08),
        runoffStartY: 0.26 + particleRng() * 0.16,
        phase: particleRng(),
        speed: isRunoff ? (0.95 + particleRng() * 0.75) : (1.85 + particleRng() * 1.4),
      };
    });
    const washerSpray = createFlatFanWaterSpray({ parent: washerDisassembledRig, count: 580, pointSize: 0.046, fanScale: 0.78, seeds: washerSpraySeeds });
    washerSpray.points.visible = false;
    washerSpray.group.visible = false;

    // ================= 6. CAMERA PRESETS & INTERACTION STATE =================
    const CAMERA_PRESETS = {
      overview: {
        posDesktop: new THREE.Vector3(-1.14, 1.98, 10.45),
        targetDesktop: new THREE.Vector3(-1.98, 1.04, -0.20),
        posMobile: new THREE.Vector3(0.42, 2.04, 10.60),
        targetMobile: new THREE.Vector3(0.32, 1.22, -0.05),
        posPhone: new THREE.Vector3(0.72, 1.72, 6.30),
        targetPhone: new THREE.Vector3(0.70, 1.35, -0.05),
      },
      ac: {
        posDesktop: new THREE.Vector3(-1.02, 2.52, 5.45),
        targetDesktop: new THREE.Vector3(-1.62, 2.26, -1.2),
        posMobile: new THREE.Vector3(-0.35, 2.45, 5.35),
        targetMobile: new THREE.Vector3(-0.32, 2.28, -1.2),
      },
      washer: {
        posDesktop: new THREE.Vector3(-1.16, 1.44, 5.20),
        targetDesktop: new THREE.Vector3(-2.10, 0.78, 0.28),
        posMobile: new THREE.Vector3(-0.82, 1.42, 4.95),
        targetMobile: new THREE.Vector3(-1.22, 0.78, 0.28),
      },
      fridge: {
        posDesktop: new THREE.Vector3(0.96, 1.55, 6.25),
        targetDesktop: new THREE.Vector3(0.66, 1.04, 0.35),
        posMobile: new THREE.Vector3(1.62, 1.55, 6.10),
        targetMobile: new THREE.Vector3(2.24, 1.04, 0.35),
      },
      repair: {
        posDesktop: new THREE.Vector3(-0.98, 1.72, 9.45),
        targetDesktop: new THREE.Vector3(-1.76, 0.96, 0.08),
        posMobile: new THREE.Vector3(0.38, 1.70, 9.35),
        targetMobile: new THREE.Vector3(0.28, 1.04, 0.10),
        posPhone: new THREE.Vector3(0.72, 1.70, 6.25),
        targetPhone: new THREE.Vector3(0.70, 1.35, -0.05),
      },
      install: {
        posDesktop: new THREE.Vector3(-1.08, 2.48, 6.25),
        targetDesktop: new THREE.Vector3(-1.62, 2.28, -1.24),
        posMobile: new THREE.Vector3(-0.55, 2.48, 6.2),
        targetMobile: new THREE.Vector3(-0.8, 2.24, -1.2),
      },
      clean: {
        posDesktop: new THREE.Vector3(-1.02, 1.98, 7.75),
        targetDesktop: new THREE.Vector3(-1.85, 1.38, -0.78),
        posMobile: new THREE.Vector3(0.05, 1.95, 6.45),
        targetMobile: new THREE.Vector3(0.22, 1.48, -0.9),
      },
      'washer-repair': {
        posDesktop: new THREE.Vector3(-0.98, 1.54, 4.92),
        targetDesktop: new THREE.Vector3(-1.92, 0.78, 0.25),
        posMobile: new THREE.Vector3(-0.74, 1.48, 4.95),
        targetMobile: new THREE.Vector3(-1.16, 0.78, 0.26),
      },
      'washer-clean': {
        posDesktop: new THREE.Vector3(-0.92, 1.54, 5.45),
        targetDesktop: new THREE.Vector3(-1.88, 0.68, 0.68),
        posMobile: new THREE.Vector3(-0.62, 1.56, 5.35),
        targetMobile: new THREE.Vector3(-1.12, 0.68, 0.68),
      },
      'fridge-repair': {
        posDesktop: new THREE.Vector3(1.16, 1.44, 5.75),
        targetDesktop: new THREE.Vector3(0.76, 1.02, 0.42),
        posMobile: new THREE.Vector3(1.94, 1.48, 5.80),
        targetMobile: new THREE.Vector3(2.36, 1.00, 0.44),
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

    function getPresetForViewport(key) {
      const p = CAMERA_PRESETS[key] || CAMERA_PRESETS.overview;
      const isNarrow = window.innerWidth <= 1024;
      const basePos = isNarrow ? p.posMobile : p.posDesktop;
      const baseTarget = isNarrow ? p.targetMobile : p.targetDesktop;
      const aspect = wrap.clientWidth / Math.max(1, wrap.clientHeight);
      if (isNarrow) {
        if (window.innerWidth <= 680 && p.posPhone && p.targetPhone) {
          // Tightly frame all three service setups on mobile without excess wall/floor margins.
          const fitDistance = Math.max(1.0, 1.80 / Math.max(0.9, aspect));
          const offset = p.posPhone.clone().sub(p.targetPhone).multiplyScalar(fitDistance);
          return { pos: p.targetPhone.clone().add(offset), target: p.targetPhone };
        }
        const tabletShiftX = window.innerWidth > 720 && key === 'overview' ? 0.36 : 0;
        const shiftedTarget = tabletShiftX ? baseTarget.clone().add(new THREE.Vector3(tabletShiftX, 0, 0)) : baseTarget;
        const shiftedPos = tabletShiftX ? basePos.clone().add(new THREE.Vector3(tabletShiftX * 0.85, 0, 0)) : basePos;
        if (aspect < 1.45) {
          const pullBack = Math.min(1.42, 1.42 / Math.max(0.85, aspect));
          const offset = shiftedPos.clone().sub(shiftedTarget).multiplyScalar(pullBack);
          return { pos: shiftedTarget.clone().add(offset), target: shiftedTarget };
        }
        return { pos: shiftedPos, target: shiftedTarget };
      }
      if (dockLeftX > 0) {
        const stageWidth = wrap.clientWidth;
        const stageHeight = Math.max(1, wrap.clientHeight);
        const scale = stageHeight / 572;
        const dockFromCenter = dockLeftX - stageWidth * 0.5;
        const deficitPx = Math.max(0, 562 * scale - dockFromCenter);
        if (deficitPx > 0) {
          const isWideShot = key === 'overview' || key === 'repair';
          const isFridgeShot = key === 'fridge' || key === 'fridge-repair';
          if (isWideShot || isFridgeShot) {
            const dx = isWideShot
              ? Math.min(1.35, deficitPx / (96 * scale))
              : Math.min(0.65, deficitPx / (160 * scale));
            const pull = isWideShot && deficitPx > 120 * scale
              ? 1 + Math.min(0.22, (deficitPx - 120 * scale) / (700 * scale))
              : 1;
            const shiftedTarget = baseTarget.clone().add(new THREE.Vector3(dx, 0, 0));
            const offset = basePos.clone().sub(baseTarget).multiplyScalar(pull);
            return { pos: shiftedTarget.clone().add(offset), target: shiftedTarget };
          }
        }
      }
      return { pos: basePos, target: baseTarget };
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

    function setServiceMode(modeKey) {
      activeMode = modeKey;
      activeFocus = modeKey;
      targetYaw = 0;
      if (MODE_EQUIPMENT_MAP[modeKey]) updateEquipmentTray(MODE_EQUIPMENT_MAP[modeKey]);
      syncControlHighlights(activeFocus, activeMode);
    }

    function focusAppliance(focusKey) {
      activeFocus = focusKey;
      if (focusKey === 'overview' || (activeMode === 'washer-clean' && focusKey !== 'washer')) {
        activeMode = 'overview';
      }
      targetYaw = 0;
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
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      pointerNormX = pointerNdc.x;
      pointerNormY = pointerNdc.y;
      pointerActive = true;
      raycastDirty = true;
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
      // Mobile labels live below the canvas so they never cover an appliance,
      // including while the camera rotates or focuses on a service.
      if (window.innerWidth <= 680) {
        for (const { el } of anchors) {
          el.style.left = '';
          el.style.top = '';
          el.style.opacity = '1';
          el.style.visibility = '';
          el.style.pointerEvents = 'auto';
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
        a.el.style.left = `${clampedX.toFixed(1)}px`;
        a.el.style.top = `${clampedY.toFixed(1)}px`;
      }
      // Guarantee zero collision between AC & Fridge pins when both are visible
      const acPin = anchors[0].el;
      const fridgePin = anchors[2].el;
      if (acPin.style.opacity !== '0' && fridgePin.style.opacity !== '0') {
        const acLeft = parseFloat(acPin.style.left || '0');
        const fridgeLeft = parseFloat(fridgePin.style.left || '0');
        const acTop = parseFloat(acPin.style.top || '0');
        const fridgeTop = parseFloat(fridgePin.style.top || '0');
        const xGap = isDesktopWide ? 185 : 120;
        const maxPinX = getPinMaxX(fridgePin, getPinMinX(fridgePin));
        if (Math.abs(fridgeTop - acTop) < 38 && Math.abs(fridgeLeft - acLeft) < xGap) {
          fridgePin.style.top = `${Math.min(h - 70, acTop + (isDesktopWide ? 42 : 40)).toFixed(1)}px`;
          fridgePin.style.left = `${Math.min(maxPinX, acLeft + (isDesktopWide ? 168 : 92)).toFixed(1)}px`;
        }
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

      const preset = getPresetForViewport(activeFocus);
      const pxShift = prefersReduced ? 0 : pointerNormX * 0.12;
      const pyShift = prefersReduced ? 0 : pointerNormY * 0.06;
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
        stageRoot.rotation.y = currentYaw + (prefersReduced ? 0 : Math.sin(motion * 0.32) * 0.02);
      }

      const isCleanMode = activeMode === 'clean';
      const isInstallMode = activeMode === 'install';
      const isRepairMode = activeMode === 'repair';
      const isWasherCleanMode = activeMode === 'washer-clean';
      const isWasherRepairMode = activeMode === 'washer-repair';
      const isFridgeRepairMode = activeMode === 'fridge-repair';

      // AC indoor louvers & hinged upward front maintenance panel (-1.08 rad exposes metallic fins & green PCB!)
      acVane.rotation.x = 0.28 + Math.sin(motion * 1.4) * 0.18;
      condenserFan.rotation.z = -motion * 9.5;
      const openLidTarget = isCleanMode || isRepairMode ? 1.08 : (activeMode === 'overview' ? 0.85 : 0.0);
      acFrontPivot.rotation.x = -openLidTarget;

      cleaningRig.visible = (isCleanMode || activeMode === 'overview' || activeFocus === 'ac') && !isInstallMode && !isRepairMode && !isWasherCleanMode && !isWasherRepairMode && !isFridgeRepairMode;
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
      const needleJitter = isFridgeRepairMode ? 0.12 : 0.03;
      manifoldNeedles.lo.pivot.rotation.z = manifoldNeedles.lo.base + Math.sin(motion * 2.4) * needleJitter;
      manifoldNeedles.hi.pivot.rotation.z = manifoldNeedles.hi.base + Math.cos(motion * 2.1) * needleJitter;
      sightGlassMat.emissiveIntensity = isFridgeRepairMode ? 0.95 + Math.sin(motion * 7.5) * 0.45 : 0.25;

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
          new THREE.Vector3(0.24, 0.032, -0.25),
          new THREE.Vector3(0.06, 0.032, -0.30),
          new THREE.Vector3(0.14, Math.max(0.95, gBot.y * 0.52), -0.80),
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
        updateDynamicTube(washerLeadTube, [
          cablePoint(washerLeadTube, wClampBottom),
          cablePoint(washerLeadTube, wClampBottom, -0.085),
          new THREE.Vector3(-0.90, 1.13, 0.65),
          new THREE.Vector3(-1.00, 1.20, 0.65),
          new THREE.Vector3(-1.08, 1.43, 0.58),
          cablePoint(washerLeadTube, washerTestTerminal, 0.07),
          cablePoint(washerLeadTube, washerTestTerminal, 0.009),
        ]);
      }
      if (washerProbeLead.visible) {
        const start = cablePoint(washerProbeLead, wProbeSocket);
        const end = cablePoint(washerProbeLead, wProbeRear);
        updateDynamicTube(washerProbeLead, [
          start,
          cablePoint(washerProbeLead, wProbeSocket, -0.05),
          new THREE.Vector3(-0.87, 1.15, 0.57),
          new THREE.Vector3(-1.02, 1.35, 0.54),
          cablePoint(washerProbeLead, wProbeRear, -0.052),
          end,
        ]);
      }
      if (washerGunHose.visible) {
        const wGunBot = cablePoint(washerGunHose, wGunPort);
        updateDynamicTube(washerGunHose, [
          washerDisassembledRig.worldToLocal(washerPumpOutlet.getWorldPosition(new THREE.Vector3())),
          new THREE.Vector3(-1.46, 0.028, 1.54),
          new THREE.Vector3(-0.80, 0.028, 1.36),
          new THREE.Vector3(-0.62, Math.max(0.36, wGunBot.y * 0.62), 0.96),
          cablePoint(washerGunHose, wGunPort, -0.075),
          wGunBot,
        ]);
      }

      // Real atomized water jet spray particles shooting cleanly from AC Technician's Brass Nozzle -> Evaporator!
      const sprayActive = (isCleanMode || activeMode === 'overview') && cleaningRig.visible;
      acSpray.points.visible = sprayActive;
      acSpray.group.visible = sprayActive;
      const sprayPulse = 0.92 + 0.08 * Math.sin(motion * 18);
      if (sprayActive) {
        const nozzleOrigin = acGroup.worldToLocal(tNozzleTip.getWorldPosition(new THREE.Vector3()));
        const coilTarget = acWashTarget;
        orientFlatFanSpray(acSpray, nozzleOrigin, coilTarget, sprayPulse, isCleanMode ? 1.0 : 0.90);
        const sPosAttr = acSpray.geo.getAttribute('position');
        for (let i = 0; i < acSpray.count; i++) {
          const sd = acSpray.seeds[i];
          const prog = (sd.phase + motion * sd.speed) % 1.0;
          if (sd.isRunoff) {
            const dropT = prog * prog;
            sPosAttr.setXYZ(
              i,
              coilTarget.x + sd.spreadX,
              sd.runoffStartY - dropT * sd.splashDrop,
              -1.055 + sd.spreadZ * 0.4 - dropT * 0.045
            );
          } else {
            const flight = Math.min(1, prog / 0.72);
            const splash = Math.max(0, (prog - 0.72) / 0.28);
            sPosAttr.setXYZ(
              i,
              THREE.MathUtils.lerp(nozzleOrigin.x, coilTarget.x + sd.spreadX, flight) + sd.spreadX * splash * 0.35,
              THREE.MathUtils.lerp(nozzleOrigin.y, coilTarget.y + sd.spreadY, flight) - splash * sd.splashDrop,
              THREE.MathUtils.lerp(nozzleOrigin.z, coilTarget.z + sd.spreadZ * 0.5, flight) + splash * 0.055
            );
          }
        }
        sPosAttr.needsUpdate = true;
      }

      // Disassembled Washing Machine Stainless Drum High-Pressure Wash Jet & Mist!
      washerSpray.points.visible = isWasherCleanMode;
      washerSpray.group.visible = isWasherCleanMode;
      if (isWasherCleanMode) {
        const wNozOrigin = washerDisassembledRig.worldToLocal(wNozzleTip.getWorldPosition(new THREE.Vector3()));
        const wDrumTarget = washerWashTarget;
        orientFlatFanSpray(washerSpray, wNozOrigin, wDrumTarget, sprayPulse, 1.0);
        const wPosAttr = washerSpray.geo.getAttribute('position');
        for (let i = 0; i < washerSpray.count; i++) {
          const sd = washerSpray.seeds[i];
          const prog = (sd.phase + motion * sd.speed) % 1.0;
          if (sd.isRunoff) {
            const dropT = prog * prog;
            wPosAttr.setXYZ(
              i,
              wDrumTarget.x + sd.spreadX * 0.90,
              sd.runoffStartY - dropT * sd.splashDrop,
              wDrumTarget.z + 0.06 + sd.spreadZ * 0.55 + dropT * 0.10
            );
          } else {
            const flight = Math.min(1, prog / 0.72);
            const splash = Math.max(0, (prog - 0.72) / 0.28);
            wPosAttr.setXYZ(
              i,
              THREE.MathUtils.lerp(wNozOrigin.x, wDrumTarget.x + sd.spreadX, flight) + sd.spreadX * splash * 0.30,
              THREE.MathUtils.lerp(wNozOrigin.y, wDrumTarget.y + sd.spreadY, flight) + splash * 0.08 - splash * splash * 0.10,
              THREE.MathUtils.lerp(wNozOrigin.z, wDrumTarget.z + sd.spreadZ * 0.6, flight) + splash * 0.08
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

      renderer.render(scene, camera);
      updateProjectedPins();
    }

    function handleResize() {
      const w = wrap.clientWidth;
      const h = Math.max(1, wrap.clientHeight);
      updateDockLayout();
      updatePinMetrics();
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (frozenTimeParam !== null) {
        applySceneState(parseFloat(frozenTimeParam) || 0, 0.016, true);
      }
    }
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(wrap);
    if (stageDock) resizeObserver.observe(stageDock);
    for (const { el } of anchors) resizeObserver.observe(el);

    const clock = new THREE.Clock();
    let isHeroVisible = true;
    if (typeof IntersectionObserver === 'function') {
      visObs = new IntersectionObserver(([entry]) => {
        isHeroVisible = Boolean(entry?.isIntersecting);
      }, { threshold: 0.05 });
      visObs.observe(wrap);
    }

    // Finish parallel shader compilation for the technician materials before painting frame 1.
    if (typeof renderer.compileAsync === 'function') {
      await renderer.compileAsync(scene, camera);
      signal.throwIfAborted();
    }

    if (frozenTimeParam !== null) {
      const tVal = parseFloat(frozenTimeParam) || 0;
      applySceneState(tVal, 0.016, true);
    } else {
      // Paint frame 1 before resolving so the poster never swaps out to an unrendered canvas.
      applySceneState(0, 0.016, true);
      renderer.setAnimationLoop(() => {
        if (document.hidden || !isHeroVisible) { clock.getDelta(); return; }
        const dt = clock.getDelta();
        applySceneState(clock.getElapsedTime(), dt, false);
      });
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
          pcbCenter: w(pcbBox),
          wrenchJaw: w(tWrenchJawCenter),
          flareNutApprox: [-1.425, 2.12, -1.41],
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
      getStats: () => ({
        memory: renderer.info.memory,
        render: renderer.info.render,
        mode: activeMode,
        focus: activeFocus,
        viewYaw: stageRoot.rotation.y,
      }),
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
