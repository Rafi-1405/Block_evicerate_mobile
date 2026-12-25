/* Block Eviscerate Mobile — Living Block Expressive Faces
 * Classic Block Puzzle Torture style: adorable glossy kawaii faces that shift
 * across 22 dark-comedy moods (eager, proud, panic, agony, rolled, bandaged,
 * seared, unscrewed empty sockets, etc.).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    W: 256,
    H: 192,
    EYE_X: 52,
    EYE_Y: 84,
    MAX_CACHE: 96
  };

  const MOODS = {
    eager:     { eyes: 'open',    brows: 'up',    mouth: 'grin',        blush: 1.0 },
    hope:      { eyes: 'big',     brows: 'up',    mouth: 'smile',       blush: 1.0, pupil: 1.18 },
    proud:     { eyes: 'happy',   brows: 'up',    mouth: 'smile',       blush: 1.0 },
    cheer:     { eyes: 'happy',   brows: 'up',    mouth: 'grin',        blush: 1.1, sparkle: 1 },
    anxious:   { eyes: 'open',    brows: 'worry', mouth: 'wavy',        blush: 0.4, pupil: 0.84, sweat: 1 },
    watch:     { eyes: 'open',    brows: 'worry', mouth: 'flat',        pale: 0.25, pupil: 0.78 },
    shock:     { eyes: 'wide',    brows: 'high',  mouth: 'o',           pupil: 0.56 },
    scared:    { eyes: 'wide',    brows: 'worry', mouth: 'wavyOpen',    pupil: 0.62, sweat: 1 },
    fall:      { eyes: 'squeeze', brows: 'worry', mouth: 'scream',      tears: 0.8 },
    dizzy:     { eyes: 'spiral',  brows: 'none',  mouth: 'wavyOpen',    blush: 0.3 },
    pain:      { eyes: 'squeeze', brows: 'worry', mouth: 'grit',        tears: 1.0, flush: 0.5 },
    strain:    { eyes: 'crush',   brows: 'agony', mouth: 'gritWide',    flush: 0.85, sweat: 1, tears: 0.7 },
    agony:     { eyes: 'crush',   brows: 'agony', mouth: 'howl',        flush: 1.0, tears: 1.2 },
    beg:       { eyes: 'big',     brows: 'worry', mouth: 'wavyOpen',    tears: 1.0, pupil: 1.25 },
    doomed:    { eyes: 'droop',   brows: 'worry', mouth: 'frown',       tears: 1.0, pale: 0.35 },
    rolled:    { eyes: 'rolled',  brows: 'worry', mouth: 'gape',        pale: 0.9, tears: 1.0, sweat: 1 },
    dead:      { eyes: 'x',       brows: 'none',  mouth: 'slack',       pale: 0.75 },
    seared:    { eyes: 'squeeze', brows: 'agony', mouth: 'howl',        flush: 1.0, sweat: 1 },
    bandaged:  { eyes: 'happy',   brows: 'up',    mouth: 'smile',       blush: 1.0, bandage: 1, sparkle: 1 },
    unscrewed: { eyes: 'sockets', brows: 'worry', mouth: 'o',           pale: 0.6, sweat: 1 },
    franken:   { eyes: 'wide',    brows: 'push',  mouth: 'stitchGrin',  blush: 0.4, stitch: 1 },
    critic:    { eyes: 'open',    brows: 'push',  mouth: 'flat',        blush: 0.5, pupil: 0.95 }
  };

  const OPEN_EYES = { open: 1, big: 1, wide: 1, droop: 1 };
  const texCache = new Map();

  function drawFaceCanvas(ctx, moodName, opts = {}) {
    const M = MOODS[moodName] || MOODS.eager;
    const W = CONFIG.W, H = CONFIG.H;
    const blink = !!opts.blink;
    const lx = Math.max(-1, Math.min(1, opts.lookX || 0)) * 9;
    const ly = Math.max(-1, Math.min(1, opts.lookY || 0)) * 7;
    const ink = '#281a12';

    if (!opts.noClear) ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Red agony flush
    if (M.flush) {
      const g = ctx.createRadialGradient(W * 0.5, H * 0.52, 8, W * 0.5, H * 0.52, W * 0.46);
      g.addColorStop(0, `rgba(235,36,42,${0.38 * M.flush})`);
      g.addColorStop(1, 'rgba(235,36,42,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Pale horror shock drain
    if (M.pale) {
      const g = ctx.createRadialGradient(W * 0.5, H * 0.48, 12, W * 0.5, H * 0.48, W * 0.46);
      g.addColorStop(0, `rgba(218,232,222,${0.55 * M.pale})`);
      g.addColorStop(1, 'rgba(218,232,222,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Rosy kawaii cheeks
    if (M.blush) {
      ctx.fillStyle = `rgba(255,88,108,${0.46 * M.blush})`;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(W * 0.5 + s * 86, 128, 22, 13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Eyes
    const eyeType = blink && OPEN_EYES[M.eyes] ? 'blink' : M.eyes;
    const pupScale = M.pupil || 1.0;
    for (const s of [-1, 1]) {
      const ex = W * 0.5 + s * CONFIG.EYE_X;
      const ey = CONFIG.EYE_Y;

      if (eyeType === 'sockets') {
        // Unscrewed bolt sockets!
        ctx.fillStyle = '#33251d';
        ctx.beginPath(); ctx.arc(ex, ey, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#705849'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(ex, ey, 14, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex - 9, ey); ctx.lineTo(ex + 9, ey); ctx.stroke();
      } else if (eyeType === 'blink') {
        ctx.strokeStyle = ink; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(ex - 24, ey + 2); ctx.quadraticCurveTo(ex, ey + 14, ex + 24, ey + 2); ctx.stroke();
      } else if (eyeType === 'happy') {
        ctx.strokeStyle = ink; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(ex - 24, ey + 10); ctx.quadraticCurveTo(ex, ey - 18, ex + 24, ey + 10); ctx.stroke();
      } else if (eyeType === 'squeeze' || eyeType === 'crush') {
        ctx.strokeStyle = ink; ctx.lineWidth = eyeType === 'crush' ? 9.5 : 8;
        ctx.beginPath();
        ctx.moveTo(ex - s * 22, ey - 14);
        ctx.lineTo(ex + s * 16, ey);
        ctx.lineTo(ex - s * 22, ey + 14);
        ctx.stroke();
      } else if (eyeType === 'x') {
        ctx.strokeStyle = ink; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(ex - 18, ey - 18); ctx.lineTo(ex + 18, ey + 18); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ex + 18, ey - 18); ctx.lineTo(ex - 18, ey + 18); ctx.stroke();
      } else if (eyeType === 'spiral') {
        ctx.strokeStyle = ink; ctx.lineWidth = 5;
        ctx.beginPath();
        for (let t = 0; t < 18; t++) {
          const a = t * 0.72, r = t * 1.45;
          const px = ex + Math.cos(a) * r, py = ey + Math.sin(a) * r;
          if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else {
        // White sclera + dark pupil + kawaii highlights
        const rx = eyeType === 'wide' ? 30 : eyeType === 'big' ? 29 : 25;
        const ry = eyeType === 'wide' ? 33 : eyeType === 'big' ? 32 : 28;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = ink; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        const py = eyeType === 'rolled' ? ey - 16 : ey + ly;
        const px = eyeType === 'rolled' ? ex : ex + lx;
        const pr = 14 * pupScale;
        ctx.fillStyle = ink;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();

        // Dual glossy highlights
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(px - pr * 0.36, py - pr * 0.36, Math.max(3, pr * 0.34), 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(px + pr * 0.32, py + pr * 0.28, Math.max(2, pr * 0.17), 0, Math.PI * 2); ctx.fill();

        if (eyeType === 'droop') {
          ctx.fillStyle = 'rgba(40,26,18,0.18)';
          ctx.beginPath();
          ctx.moveTo(ex - rx, ey - ry);
          ctx.lineTo(ex + rx, ey - ry);
          ctx.lineTo(ex + rx, ey - 4);
          ctx.lineTo(ex - rx, ey - 12);
          ctx.closePath(); ctx.fill();
        }
      }

      // Eyebrows
      if (M.brows && M.brows !== 'none') {
        ctx.strokeStyle = ink; ctx.lineWidth = 6.5;
        ctx.beginPath();
        if (M.brows === 'up') {
          ctx.moveTo(ex - 20, ey - 38); ctx.quadraticCurveTo(ex, ey - 48, ex + 20, ey - 38);
        } else if (M.brows === 'high') {
          ctx.moveTo(ex - 18, ey - 44); ctx.quadraticCurveTo(ex, ey - 58, ex + 18, ey - 44);
        } else if (M.brows === 'worry' || M.brows === 'agony') {
          const steep = M.brows === 'agony' ? 16 : 10;
          ctx.moveTo(ex - s * 22, ey - 42 - steep * 0.4);
          ctx.lineTo(ex + s * 22, ey - 32 + steep * 0.6);
        } else if (M.brows === 'push') {
          ctx.moveTo(ex - s * 22, ey - 30);
          ctx.lineTo(ex + s * 22, ey - 44);
        }
        ctx.stroke();
      }
    }

    // Tears
    if (M.tears) {
      ctx.fillStyle = 'rgba(155,226,255,0.88)';
      for (const s of [-1, 1]) {
        const tx = W * 0.5 + s * (CONFIG.EYE_X + 18);
        ctx.beginPath();
        ctx.ellipse(tx, CONFIG.EYE_Y + 28, 7, 13 * Math.min(1.3, M.tears), s * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sweat drop
    if (M.sweat) {
      ctx.fillStyle = '#bfefff';
      ctx.strokeStyle = '#4898c4'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + 100, 34);
      ctx.quadraticCurveTo(W * 0.5 + 114, 58, W * 0.5 + 100, 68);
      ctx.quadraticCurveTo(W * 0.5 + 86, 58, W * 0.5 + 100, 34);
      ctx.fill(); ctx.stroke();
    }

    // Mouth
    const mx = W * 0.5, my = 140;
    ctx.strokeStyle = ink; ctx.fillStyle = '#8b1e29'; ctx.lineWidth = 7;
    if (M.mouth === 'smile') {
      ctx.beginPath(); ctx.moveTo(mx - 24, my - 4); ctx.quadraticCurveTo(mx, my + 20, mx + 24, my - 4); ctx.stroke();
    } else if (M.mouth === 'grin') {
      ctx.beginPath();
      ctx.moveTo(mx - 28, my - 6);
      ctx.quadraticCurveTo(mx, my + 32, mx + 28, my - 6);
      ctx.closePath();
      ctx.fillStyle = '#b42c39'; ctx.fill(); ctx.stroke();
      // Cute pink tongue
      ctx.fillStyle = '#ff7b93';
      ctx.beginPath(); ctx.ellipse(mx, my + 8, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
    } else if (M.mouth === 'frown' || M.mouth === 'slack') {
      ctx.beginPath(); ctx.moveTo(mx - 22, my + 12); ctx.quadraticCurveTo(mx, my - 8, mx + 22, my + 12); ctx.stroke();
    } else if (M.mouth === 'flat') {
      ctx.beginPath(); ctx.moveTo(mx - 20, my + 4); ctx.lineTo(mx + 20, my + 4); ctx.stroke();
    } else if (M.mouth === 'wavy') {
      ctx.beginPath();
      ctx.moveTo(mx - 24, my + 4);
      ctx.quadraticCurveTo(mx - 12, my - 6, mx, my + 4);
      ctx.quadraticCurveTo(mx + 12, my + 14, mx + 24, my + 4);
      ctx.stroke();
    } else if (M.mouth === 'o') {
      ctx.beginPath(); ctx.ellipse(mx, my + 4, 15, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (M.mouth === 'wavyOpen' || M.mouth === 'scream' || M.mouth === 'howl' || M.mouth === 'gape') {
      const rw = M.mouth === 'howl' ? 36 : M.mouth === 'scream' ? 30 : 24;
      const rh = M.mouth === 'howl' ? 28 : M.mouth === 'gape' ? 24 : 20;
      ctx.beginPath(); ctx.ellipse(mx, my + 4, rw, rh, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#7e1724'; ctx.fill(); ctx.stroke();
      // Shaking teeth strip
      ctx.fillStyle = '#fff9f2';
      ctx.fillRect(mx - rw * 0.65, my - rh + 4, rw * 1.3, 8);
    } else if (M.mouth === 'grit' || M.mouth === 'gritWide') {
      const rw = M.mouth === 'gritWide' ? 34 : 26;
      ctx.fillStyle = '#fff9f2';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(mx - rw, my - 10, rw * 2, 22, 8) : ctx.rect(mx - rw, my - 10, rw * 2, 22);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = 3.5;
      for (let x = mx - rw + 12; x < mx + rw - 6; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, my - 10); ctx.lineTo(x, my + 12); ctx.stroke();
      }
    } else if (M.mouth === 'stitchGrin') {
      ctx.beginPath(); ctx.moveTo(mx - 32, my + 2); ctx.quadraticCurveTo(mx, my + 18, mx + 32, my + 2); ctx.stroke();
      ctx.lineWidth = 4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(mx + i * 13, my - 4); ctx.lineTo(mx + i * 13, my + 18); ctx.stroke();
      }
    }

    // Bandage patch (Mercy Loop)
    if (M.bandage || opts.bandaged) {
      ctx.save();
      ctx.translate(W * 0.5 + 68, 36);
      ctx.rotate(0.45);
      ctx.fillStyle = '#f8e6c8';
      ctx.strokeStyle = '#c49d68'; ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-34, -14, 68, 28, 12) : ctx.rect(-34, -14, 68, 28);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ebd1a8';
      ctx.fillRect(-12, -11, 24, 22);
      ctx.restore();
    }

    // Sparkles (Mercy / Cheer)
    if (M.sparkle) {
      ctx.fillStyle = '#fff394';
      for (const [sx, sy, sr] of [[34, 34, 14], [224, 42, 11]]) {
        ctx.beginPath();
        ctx.moveTo(sx, sy - sr); ctx.lineTo(sx + sr * 0.3, sy - sr * 0.3);
        ctx.lineTo(sx + sr, sy); ctx.lineTo(sx + sr * 0.3, sy + sr * 0.3);
        ctx.lineTo(sx, sy + sr); ctx.lineTo(sx - sr * 0.3, sy + sr * 0.3);
        ctx.lineTo(sx - sr, sy); ctx.lineTo(sx - sr * 0.3, sy - sr * 0.3);
        ctx.closePath(); ctx.fill();
      }
    }

    ctx.restore();
  }

  function getFaceTexture(moodName, blink = false, lookX = 0, lookY = 0, bandaged = false) {
    const qx = Math.round(lookX * 2);
    const qy = Math.round(lookY * 2);
    const key = `${moodName}|${blink ? 1 : 0}|${qx}|${qy}|${bandaged ? 1 : 0}`;
    if (texCache.has(key)) return texCache.get(key);
    if (texCache.size >= CONFIG.MAX_CACHE) {
      const oldest = texCache.keys().next().value;
      const oldTex = texCache.get(oldest);
      if (oldTex && oldTex.dispose) oldTex.dispose();
      texCache.delete(oldest);
    }
    const cv = document.createElement('canvas');
    cv.width = CONFIG.W;
    cv.height = CONFIG.H;
    drawFaceCanvas(cv.getContext('2d'), moodName, { blink, lookX: qx * 0.5, lookY: qy * 0.5, bandaged });
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    texCache.set(key, tex);
    return tex;
  }

  BEM.Faces = { CONFIG, MOODS, drawFaceCanvas, getFaceTexture };
})(typeof window !== 'undefined' ? window : globalThis);
