/* Block Eviscerate Mobile — Procedural 2D Canvas MatCap & Surface Textures
 * Generates glossy candy-jelly MatCaps, wet marbled meat interiors, charred crust,
 * brushed steel, ceramic tile floor, and mutable wooden cutting board with score marks.
 * Zero external image files -> tiny APK storage & instant load.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MATCAP_SIZE: 256,
    BOARD_TEX_SIZE: 512,
    TILE_TEX_SIZE: 256
  };

  const jellyCache = new Map();
  const meatCache = new Map();
  let charMatCache = null;
  let metalMatCache = null;
  let brassMatCache = null;
  let woodMatCache = null;
  let floorTexCache = null;

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function rgbStr(c, alpha = 1) {
    return alpha < 1 ? `rgba(${c[0]},${c[1]},${c[2]},${alpha})` : `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  /* Glossy 2.5D Candy-Jelly MatCap Sphere Texture */
  function createJellyMatCapTexture(hex) {
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const base = hexToRgb(hex);
    const deep = mixRgb(base, [28, 12, 22], 0.48);
    const mid = base;
    const bright = mixRgb(base, [255, 250, 240], 0.44);
    const rim = mixRgb(base, [255, 246, 224], 0.65);

    ctx.fillStyle = rgbStr(deep);
    ctx.fillRect(0, 0, S, S);

    // Core spherical body gradient with warm subsurface jelly glow
    const gBody = ctx.createRadialGradient(S * 0.42, S * 0.36, S * 0.04, S * 0.5, S * 0.52, S * 0.5);
    gBody.addColorStop(0.0, rgbStr(bright));
    gBody.addColorStop(0.45, rgbStr(mid));
    gBody.addColorStop(0.84, rgbStr(deep));
    gBody.addColorStop(1.0, rgbStr(mixRgb(deep, [10, 6, 12], 0.4)));
    ctx.fillStyle = gBody;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.495, 0, Math.PI * 2);
    ctx.fill();

    // Translucent bottom subsurface bounce (gives real jelly candy luminosity!)
    const gBounce = ctx.createRadialGradient(S * 0.56, S * 0.78, S * 0.03, S * 0.55, S * 0.76, S * 0.34);
    gBounce.addColorStop(0.0, rgbStr(mixRgb(base, [255, 240, 200], 0.55), 0.52));
    gBounce.addColorStop(1.0, rgbStr(base, 0));
    ctx.fillStyle = gBounce;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Crisp Fresnel rim light
    ctx.save();
    ctx.strokeStyle = rgbStr(rim, 0.52);
    ctx.lineWidth = S * 0.055;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Primary wet candy specular highlight (upper-left)
    ctx.save();
    ctx.translate(S * 0.34, S * 0.28);
    ctx.rotate(-0.48);
    const gSpec = ctx.createRadialGradient(0, 0, 1, 0, 0, S * 0.21);
    gSpec.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    gSpec.addColorStop(0.45, 'rgba(255,255,255,0.42)');
    gSpec.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = gSpec;
    ctx.scale(1.35, 0.72);
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.19, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp secondary micro-glint
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(S * 0.68, S * 0.27, S * 0.045, S * 0.025, 0.4, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  /* Wet Glossy Dark-Comedy Marbled Meat Cross-Section Material */
  function createMeatMatCapTexture(tintHex) {
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const tint = hexToRgb(tintHex);
    const meatBase = mixRgb([188, 36, 46], tint, 0.22);
    const meatDeep = mixRgb([96, 12, 22], tint, 0.18);
    const fatCol = [255, 226, 214];

    const g = ctx.createRadialGradient(S * 0.44, S * 0.4, S * 0.05, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0, rgbStr(mixRgb(meatBase, [240, 88, 92], 0.35)));
    g.addColorStop(0.6, rgbStr(meatBase));
    g.addColorStop(1, rgbStr(meatDeep));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // Deterministic organic marbling & glossy nerve/fat streaks
    let seed = (tint[0] * 73 + tint[1] * 191 + tint[2] * 37) | 1;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    ctx.lineCap = 'round';
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = rgbStr(fatCol, 0.18 + rnd() * 0.34);
      ctx.lineWidth = 2 + rnd() * 5;
      const x0 = rnd() * S, y0 = rnd() * S;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + (rnd() - 0.5) * 90, y0 + (rnd() - 0.5) * 90, x0 + (rnd() - 0.5) * 120, y0 + (rnd() - 0.5) * 120);
      ctx.stroke();
    }
    // Deep crimson vein flecks
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rgbStr(meatDeep, 0.45);
      ctx.beginPath();
      ctx.ellipse(rnd() * S, rnd() * S, 4 + rnd() * 14, 2 + rnd() * 7, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wet glossy sheen highlight so sliced meat looks slimy & shiny
    const gWet = ctx.createRadialGradient(S * 0.36, S * 0.3, 2, S * 0.36, S * 0.3, S * 0.26);
    gWet.addColorStop(0, 'rgba(255,255,255,0.88)');
    gWet.addColorStop(0.35, 'rgba(255,220,220,0.35)');
    gWet.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gWet;
    ctx.beginPath();
    ctx.arc(S * 0.36, S * 0.3, S * 0.26, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  /* Seared / Charred Crispy Crust MatCap (for Griddle & Blowtorch) */
  function getCharMaterial() {
    if (charMatCache) return charMatCache;
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(S * 0.4, S * 0.36, 4, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0, '#c67336');
    g.addColorStop(0.55, '#6a2f18');
    g.addColorStop(0.88, '#2b140d');
    g.addColorStop(1, '#180b08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // Crispy sear blisters
    for (let i = 0; i < 42; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r = Math.sqrt(i / 42) * S * 0.42;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,190,110,0.35)' : 'rgba(24,10,6,0.45)';
      ctx.beginPath();
      ctx.arc(S * 0.5 + Math.cos(a) * r, S * 0.5 + Math.sin(a) * r, 3 + (i % 5) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    charMatCache = new THREE.MeshMatcapMaterial({ matcap: new THREE.CanvasTexture(cv) });
    return charMatCache;
  }

  /* Brushed Stainless Steel MatCap (Container, Knives, Hydraulic Press, Diner Shutter) */
  function getMetalMaterial(tint = '#dce6ef') {
    if (tint === '#dce6ef' && metalMatCache) return metalMatCache;
    if (tint === '#e3b24c' && brassMatCache) return brassMatCache;
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const base = hexToRgb(tint);
    const g = ctx.createRadialGradient(S * 0.36, S * 0.3, 4, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0.0, '#ffffff');
    g.addColorStop(0.28, rgbStr(mixRgb(base, [255, 255, 255], 0.35)));
    g.addColorStop(0.62, rgbStr(mixRgb(base, [45, 56, 68], 0.45)));
    g.addColorStop(0.88, rgbStr(mixRgb(base, [22, 28, 36], 0.72)));
    g.addColorStop(1.0, rgbStr(mixRgb(base, [220, 236, 255], 0.25)));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let y = 0; y < S; y += 4) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
    }
    const mat = new THREE.MeshMatcapMaterial({ matcap: new THREE.CanvasTexture(cv) });
    if (tint === '#dce6ef') metalMatCache = mat;
    if (tint === '#e3b24c') brassMatCache = mat;
    return mat;
  }

  /* Warm Crafted Wood MatCap (Wooden Tray Frame) */
  function getWoodMaterial() {
    if (woodMatCache) return woodMatCache;
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(S * 0.4, S * 0.35, 6, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0, '#f3d09e');
    g.addColorStop(0.55, '#c99358');
    g.addColorStop(1, '#7c4e26');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(105,58,22,0.18)';
    for (let i = 0; i < 34; i++) {
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      const y = (i / 34) * S;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.33, y + Math.sin(i) * 8, S * 0.66, y - Math.cos(i) * 8, S, y);
      ctx.stroke();
    }
    woodMatCache = new THREE.MeshMatcapMaterial({ matcap: new THREE.CanvasTexture(cv) });
    return woodMatCache;
  }

  /* Warm Ceramic Tile Floor Texture */
  function getFloorTexture() {
    if (floorTexCache) return floorTexCache;
    const S = CONFIG.TILE_TEX_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#f8efe1';
    ctx.fillRect(0, 0, S, S);
    // Subtle warm ceramic sheen per tile
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(1, '#efe1cc');
    ctx.fillStyle = g;
    ctx.fillRect(4, 4, S - 8, S - 8);
    // Grout line
    ctx.strokeStyle = '#dfd0b8';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, S - 4, S - 4);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 16);
    floorTexCache = tex;
    return tex;
  }

  /* Wooden Tray Grid Inset Texture */
  function createTrayInsetTexture(n) {
    const S = 512;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#dfb078');
    g.addColorStop(1, '#c99257');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    // Subtle wood grain
    ctx.strokeStyle = 'rgba(110,64,25,0.12)';
    for (let i = 0; i < 42; i++) {
      const y = (i / 42) * S;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y + Math.sin(i * 0.7) * 5); ctx.stroke();
    }
    // Carved grid grooves
    const step = S / n;
    for (let i = 1; i < n; i++) {
      const p = i * step;
      ctx.strokeStyle = 'rgba(92,50,18,0.42)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(S, p); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,232,196,0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p + 3, 0); ctx.lineTo(p + 3, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p + 3); ctx.lineTo(S, p + 3); ctx.stroke();
    }
    // Inner bevel shadow
    ctx.strokeStyle = 'rgba(84,46,16,0.38)';
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  /* Mutable Butcher-Block Kitchen Board with Real-Time Knife Score Marks & Meat Stains */
  function createKitchenBoardSurface() {
    const W = 768, H = 512;
    const cv = makeCanvas(W, H);
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);

    function paintBase() {
      const stripes = 8;
      const sh = H / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#e3bc89' : '#d5a76f';
        ctx.fillRect(0, i * sh, W, sh + 1);
        ctx.strokeStyle = 'rgba(105,60,24,0.14)';
        ctx.lineWidth = 2;
        for (let k = 0; k < 5; k++) {
          const y = i * sh + (k + 0.5) * (sh / 5);
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + Math.sin(i + k) * 3); ctx.stroke();
        }
      }
      // Subtle juice groove perimeter
      ctx.strokeStyle = 'rgba(98,54,22,0.38)';
      ctx.lineWidth = 10;
      ctx.strokeRect(22, 22, W - 44, H - 44);
      tex.needsUpdate = true;
    }

    function worldToUV(lx, lz, halfW, halfD) {
      return [((lx / halfW) * 0.5 + 0.5) * W, ((lz / halfD) * 0.5 + 0.5) * H];
    }

    function addScoreMark(x1, z1, x2, z2, halfW, halfD) {
      const [u1, v1] = worldToUV(x1, z1, halfW, halfD);
      const [u2, v2] = worldToUV(x2, z2, halfW, halfD);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(72,34,12,0.52)';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(u1, v1); ctx.lineTo(u2, v2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,204,0.32)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(u1 + 2, v1 + 2); ctx.lineTo(u2 + 2, v2 + 2); ctx.stroke();
      ctx.restore();
      tex.needsUpdate = true;
    }

    function addStain(lx, lz, colorHex, radius, halfW, halfD, isBurn = false) {
      const [u, v] = worldToUV(lx, lz, halfW, halfD);
      const r = Math.max(10, radius * (W / (halfW * 2)));
      ctx.save();
      const col = isBurn ? [42, 18, 10] : mixRgb(hexToRgb(colorHex), [168, 22, 34], 0.45);
      const g = ctx.createRadialGradient(u, v, r * 0.15, u, v, r);
      g.addColorStop(0, rgbStr(col, isBurn ? 0.52 : 0.42));
      g.addColorStop(0.7, rgbStr(col, isBurn ? 0.25 : 0.24));
      g.addColorStop(1, rgbStr(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(u, v, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      tex.needsUpdate = true;
    }

    paintBase();
    return { canvas: cv, texture: tex, reset: paintBase, addScoreMark, addStain };
  }

  function getJellyMaterial(colorIdx) {
    const pal = BEM.CONFIG.PALETTE;
    const key = colorIdx % pal.length;
    if (!jellyCache.has(key)) {
      const mat = new THREE.MeshMatcapMaterial({ matcap: createJellyMatCapTexture(pal[key]) });
      jellyCache.set(key, mat);
    }
    return jellyCache.get(key);
  }

  function getMeatMaterial(colorIdx) {
    const pal = BEM.CONFIG.PALETTE;
    const key = colorIdx % pal.length;
    if (!meatCache.has(key)) {
      const mat = new THREE.MeshMatcapMaterial({ matcap: createMeatMatCapTexture(pal[key]) });
      meatCache.set(key, mat);
    }
    return meatCache.get(key);
  }

  /* Contact Shadow Soft Disc Texture */
  let shadowTexCache = null;
  function getContactShadowTexture() {
    if (shadowTexCache) return shadowTexCache;
    const cv = makeCanvas(128, 128);
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(66,38,16,0.44)');
    g.addColorStop(0.6, 'rgba(66,38,16,0.22)');
    g.addColorStop(1, 'rgba(66,38,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    shadowTexCache = new THREE.CanvasTexture(cv);
    return shadowTexCache;
  }

  BEM.MatCap = {
    CONFIG,
    getJellyMaterial,
    getMeatMaterial,
    getCharMaterial,
    getMetalMaterial,
    getWoodMaterial,
    getFloorTexture,
    createTrayInsetTexture,
    createKitchenBoardSurface,
    getContactShadowTexture,
    hexToRgb
  };
})(typeof window !== 'undefined' ? window : globalThis);
