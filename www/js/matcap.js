/* Block Eviscerate Mobile — Procedural 2D Canvas MatCap & Mutable Surfaces
 * Strictly enforces Zero Red Blood / Chroma-Juice Only:
 * - Glossy candy-jelly exteriors + deep translucent Chroma-Jelly marbled cross-sections
 * - Mutable Kitchen butcher-block with live drying puddles (wet sheen -> matte dried stain)
 * - Mutable Wooden Puzzle Tray surface with cross-scene damp chroma-juice smears!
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
  const chromaInteriorCache = new Map();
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
    const n = parseInt((hex || '#ff9632').replace('#', ''), 16);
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
    const deep = mixRgb(base, [28, 16, 26], 0.45);
    const mid = base;
    const bright = mixRgb(base, [255, 250, 240], 0.44);
    const rim = mixRgb(base, [255, 246, 224], 0.65);

    ctx.fillStyle = rgbStr(deep);
    ctx.fillRect(0, 0, S, S);

    const gBody = ctx.createRadialGradient(S * 0.42, S * 0.36, S * 0.04, S * 0.5, S * 0.52, S * 0.5);
    gBody.addColorStop(0.0, rgbStr(bright));
    gBody.addColorStop(0.45, rgbStr(mid));
    gBody.addColorStop(0.84, rgbStr(deep));
    gBody.addColorStop(1.0, rgbStr(mixRgb(deep, [12, 8, 16], 0.35)));
    ctx.fillStyle = gBody;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.495, 0, Math.PI * 2);
    ctx.fill();

    const gBounce = ctx.createRadialGradient(S * 0.56, S * 0.78, S * 0.03, S * 0.55, S * 0.76, S * 0.34);
    gBounce.addColorStop(0.0, rgbStr(mixRgb(base, [255, 244, 214], 0.55), 0.52));
    gBounce.addColorStop(1.0, rgbStr(base, 0));
    ctx.fillStyle = gBounce;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.49, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = rgbStr(rim, 0.52);
    ctx.lineWidth = S * 0.055;
    ctx.beginPath();
    ctx.arc(S * 0.5, S * 0.5, S * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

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

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(S * 0.68, S * 0.27, S * 0.045, S * 0.025, 0.4, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  /* Glossy Marbled Chroma-Jelly Cross-Section Interior (ZERO Red Blood!) */
  function createChromaInteriorTexture(tintHex) {
    const S = CONFIG.MATCAP_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const tint = hexToRgb(tintHex);
    const jellyCore = mixRgb(tint, [24, 18, 30], 0.28);
    const jellyDeep = mixRgb(tint, [16, 12, 24], 0.56);
    const jellyHighlight = mixRgb(tint, [255, 255, 255], 0.62);

    const g = ctx.createRadialGradient(S * 0.44, S * 0.4, S * 0.05, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0, rgbStr(mixRgb(jellyCore, [255, 255, 255], 0.22)));
    g.addColorStop(0.6, rgbStr(jellyCore));
    g.addColorStop(1, rgbStr(jellyDeep));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // Deterministic glossy chroma-jelly cellular marbling & translucent filaments
    let seed = (tint[0] * 73 + tint[1] * 191 + tint[2] * 37) | 1;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    ctx.lineCap = 'round';
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = rgbStr(jellyHighlight, 0.22 + rnd() * 0.34);
      ctx.lineWidth = 2 + rnd() * 5;
      const x0 = rnd() * S, y0 = rnd() * S;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + (rnd() - 0.5) * 90, y0 + (rnd() - 0.5) * 90, x0 + (rnd() - 0.5) * 120, y0 + (rnd() - 0.5) * 120);
      ctx.stroke();
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = rgbStr(jellyDeep, 0.45);
      ctx.beginPath();
      ctx.ellipse(rnd() * S, rnd() * S, 4 + rnd() * 14, 2 + rnd() * 7, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wet glossy sheen highlight
    const gWet = ctx.createRadialGradient(S * 0.36, S * 0.3, 2, S * 0.36, S * 0.3, S * 0.28);
    gWet.addColorStop(0, 'rgba(255,255,255,0.92)');
    gWet.addColorStop(0.35, rgbStr(jellyHighlight, 0.42));
    gWet.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gWet;
    ctx.beginPath();
    ctx.arc(S * 0.36, S * 0.3, S * 0.28, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  /* Seared / Charred Crispy Crust MatCap */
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

  function getFloorTexture() {
    if (floorTexCache) return floorTexCache;
    const S = CONFIG.TILE_TEX_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#f8efe1';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(1, '#efe1cc');
    ctx.fillStyle = g;
    ctx.fillRect(4, 4, S - 8, S - 8);
    ctx.strokeStyle = '#dfd0b8';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, S - 4, S - 4);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 16);
    floorTexCache = tex;
    return tex;
  }

  /* Module 6.4: Mutable Wooden Puzzle Tray Surface with Damp Chroma-Juice Contamination Smears! */
  function createTrayInsetSurface(n) {
    const S = 512;
    const baseCv = makeCanvas(S, S);
    const bctx = baseCv.getContext('2d');
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const tex = typeof THREE !== 'undefined' ? new THREE.CanvasTexture(cv) : null;

    function paintBase(gridN) {
      const g = bctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#dfb078');
      g.addColorStop(1, '#c99257');
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, S, S);
      bctx.strokeStyle = 'rgba(110,64,25,0.12)';
      bctx.lineWidth = 1.5;
      for (let i = 0; i < 42; i++) {
        const y = (i / 42) * S;
        bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(S, y + Math.sin(i * 0.7) * 5); bctx.stroke();
      }
      const step = S / gridN;
      for (let i = 1; i < gridN; i++) {
        const p = i * step;
        bctx.strokeStyle = 'rgba(92,50,18,0.42)';
        bctx.lineWidth = 4;
        bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, S); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(S, p); bctx.stroke();
        bctx.strokeStyle = 'rgba(255,232,196,0.34)';
        bctx.lineWidth = 2;
        bctx.beginPath(); bctx.moveTo(p + 3, 0); bctx.lineTo(p + 3, S); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, p + 3); bctx.lineTo(S, p + 3); bctx.stroke();
      }
      bctx.strokeStyle = 'rgba(84,46,16,0.38)';
      bctx.lineWidth = 14;
      bctx.strokeRect(0, 0, S, S);
    }

    function redrawStains(trayStains, insetWorld) {
      ctx.drawImage(baseCv, 0, 0);
      if (trayStains && trayStains.length) {
        const half = insetWorld * 0.5;
        for (const st of trayStains) {
          const u = ((st.x + half) / insetWorld) * S;
          const v = ((st.z + half) / insetWorld) * S;
          const r = Math.max(10, (st.radius / insetWorld) * S);
          const col = hexToRgb(st.colorHex || '#ff9632');
          const wet = st.wetness || 0;
          const g = ctx.createRadialGradient(u, v, r * 0.1, u, v, r);
          g.addColorStop(0, rgbStr(col, 0.22 + wet * 0.26));
          g.addColorStop(0.68, rgbStr(col, 0.14 + wet * 0.14));
          g.addColorStop(1, rgbStr(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(u, v, r, 0, Math.PI * 2); ctx.fill();
          // Glossy wet highlight micro-droplets while still damp
          if (wet > 0.22) {
            ctx.fillStyle = `rgba(255,255,255,${(wet * 0.45).toFixed(2)})`;
            ctx.beginPath(); ctx.ellipse(u - r * 0.24, v - r * 0.22, r * 0.18, r * 0.09, -0.4, 0, Math.PI * 2); ctx.fill();
            // Micro-droplet satellite speckles
            const a = (st.seed || 1) * 1.7;
            ctx.fillStyle = rgbStr(col, 0.36 * wet);
            ctx.beginPath(); ctx.arc(u + Math.cos(a) * r * 0.85, v + Math.sin(a) * r * 0.85, 3.2, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      if (tex) tex.needsUpdate = true;
    }

    paintBase(n);
    redrawStains([], 4.3);
    return { canvas: cv, texture: tex, redrawStains };
  }

  function createTrayInsetTexture(n) {
    return createTrayInsetSurface(n).texture;
  }

  /* Module 6.1: Mutable Butcher-Block Kitchen Board with Score Grooves & Live Drying Puddles */
  function createKitchenBoardSurface() {
    const W = 768, H = 512;
    const baseCv = makeCanvas(W, H);
    const bctx = baseCv.getContext('2d');
    const cv = makeCanvas(W, H);
    const ctx = cv.getContext('2d');
    const tex = typeof THREE !== 'undefined' ? new THREE.CanvasTexture(cv) : null;

    function paintBase() {
      const stripes = 8;
      const sh = H / stripes;
      for (let i = 0; i < stripes; i++) {
        bctx.fillStyle = i % 2 === 0 ? '#e3bc89' : '#d5a76f';
        bctx.fillRect(0, i * sh, W, sh + 1);
        bctx.strokeStyle = 'rgba(105,60,24,0.14)';
        bctx.lineWidth = 2;
        for (let k = 0; k < 5; k++) {
          const y = i * sh + (k + 0.5) * (sh / 5);
          bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(W, y + Math.sin(i + k) * 3); bctx.stroke();
        }
      }
      bctx.strokeStyle = 'rgba(98,54,22,0.38)';
      bctx.lineWidth = 10;
      bctx.strokeRect(22, 22, W - 44, H - 44);
      ctx.drawImage(baseCv, 0, 0);
      if (tex) tex.needsUpdate = true;
    }

    function worldToUV(lx, lz, halfW, halfD) {
      return [((lx / halfW) * 0.5 + 0.5) * W, ((lz / halfD) * 0.5 + 0.5) * H];
    }

    function addScoreMark(x1, z1, x2, z2, halfW, halfD) {
      const [u1, v1] = worldToUV(x1, z1, halfW, halfD);
      const [u2, v2] = worldToUV(x2, z2, halfW, halfD);
      bctx.save();
      bctx.lineCap = 'round';
      bctx.strokeStyle = 'rgba(72,34,12,0.52)';
      bctx.lineWidth = 3.2;
      bctx.beginPath(); bctx.moveTo(u1, v1); bctx.lineTo(u2, v2); bctx.stroke();
      bctx.strokeStyle = 'rgba(255,235,204,0.32)';
      bctx.lineWidth = 1.2;
      bctx.beginPath(); bctx.moveTo(u1 + 2, v1 + 2); bctx.lineTo(u2 + 2, v2 + 2); bctx.stroke();
      bctx.restore();
      ctx.drawImage(baseCv, 0, 0);
      if (tex) tex.needsUpdate = true;
    }

    /* Redraw persistent drying chroma puddles (glossy wet -> matte dried ring over time!) */
    function redrawPuddles(puddles, halfW, halfD) {
      ctx.drawImage(baseCv, 0, 0);
      if (puddles && puddles.length) {
        for (const pd of puddles) {
          const [u, v] = worldToUV(pd.lx, pd.z, halfW, halfD);
          const wet = pd.wetness || 0;
          const r = Math.max(8, pd.radius * (0.86 + wet * 0.18) * (W / (halfW * 2)));
          const col = hexToRgb(pd.colorHex || '#ff9632');
          const g = ctx.createRadialGradient(u, v, r * 0.12, u, v, r);
          if (pd.isBurn) {
            g.addColorStop(0, rgbStr(col, 0.52));
            g.addColorStop(0.7, rgbStr(col, 0.25));
            g.addColorStop(1, rgbStr(col, 0));
          } else if (wet > 0.08) {
            // Fresh wet glossy chroma puddle!
            g.addColorStop(0, rgbStr(col, 0.32 + wet * 0.36));
            g.addColorStop(0.72, rgbStr(col, 0.20 + wet * 0.22));
            g.addColorStop(1, rgbStr(col, 0));
          } else {
            // Dried matte stain ring (darker faint perimeter, lighter evaporated center!)
            g.addColorStop(0, rgbStr(col, 0.14));
            g.addColorStop(0.78, rgbStr(col, 0.26));
            g.addColorStop(1, rgbStr(col, 0));
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(u, v, r, 0, Math.PI * 2);
          ctx.fill();

          // Glossy wet specular highlight vanishes smoothly as puddle dries!
          if (!pd.isBurn && wet > 0.15) {
            ctx.fillStyle = `rgba(255,255,255,${(wet * 0.62).toFixed(2)})`;
            ctx.beginPath();
            ctx.ellipse(u - r * 0.26, v - r * 0.24, r * 0.26, r * 0.12, -0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      if (tex) tex.needsUpdate = true;
    }

    function addStain(lx, lz, colorHex, radius, halfW, halfD, isBurn = false) {
      const [u, v] = worldToUV(lx, lz, halfW, halfD);
      const r = Math.max(10, radius * (W / (halfW * 2)));
      const col = isBurn ? [48, 24, 14] : hexToRgb(colorHex || '#ff9632');
      const g = bctx.createRadialGradient(u, v, r * 0.15, u, v, r);
      g.addColorStop(0, rgbStr(col, isBurn ? 0.48 : 0.26));
      g.addColorStop(0.7, rgbStr(col, isBurn ? 0.22 : 0.15));
      g.addColorStop(1, rgbStr(col, 0));
      bctx.fillStyle = g;
      bctx.beginPath();
      bctx.arc(u, v, r, 0, Math.PI * 2);
      bctx.fill();
      ctx.drawImage(baseCv, 0, 0);
      if (tex) tex.needsUpdate = true;
    }

    paintBase();
    return { canvas: cv, texture: tex, reset: paintBase, addScoreMark, addStain, redrawPuddles };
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

  function getChromaInteriorMaterial(colorIdx) {
    const pal = BEM.CONFIG.PALETTE;
    const key = colorIdx % pal.length;
    if (!chromaInteriorCache.has(key)) {
      const mat = new THREE.MeshMatcapMaterial({ matcap: createChromaInteriorTexture(pal[key]) });
      chromaInteriorCache.set(key, mat);
    }
    return chromaInteriorCache.get(key);
  }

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
    getChromaInteriorMaterial,
    getMeatMaterial: getChromaInteriorMaterial, // alias for backward API safety (Zero Red Blood!)
    getCharMaterial,
    getMetalMaterial,
    getWoodMaterial,
    getFloorTexture,
    createTrayInsetTexture,
    createTrayInsetSurface,
    createKitchenBoardSurface,
    getContactShadowTexture,
    hexToRgb
  };
})(typeof window !== 'undefined' ? window : globalThis);
