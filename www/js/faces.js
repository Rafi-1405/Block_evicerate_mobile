/* Block Eviscerate Mobile — Living Block Faces, UV-Clipped Bisection & Trauma Decals
 * Implements Module 7 (1:1 Anatomical Face-Bisection) & Module 8 (Bruising, Score Lines,
 * Micro-Fissures & 4-Tier Persistent Psychosomatic Trauma).
 * Strictly enforces Zero Red Blood / Chroma-Juice Only across every bruise, flush, tear, and bead!
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    W: 256,
    H: 192,
    TOP_CAP_SIZE: 256,
    EYE_X: 52,
    EYE_Y: 84,
    MAX_CACHE: 96,
    TEAR_FILL: '#6fd3ff',
    TEAR_STROKE: '#2998db',
    TEAR_STREAM_FILL: 'rgba(111,211,255,0.78)',
    TEAR_HIGHLIGHT: 'rgba(255,255,255,0.92)',
    SWEAT_FILL: '#7ee0ff',
    SWEAT_STROKE: '#238cd1',
    FATIGUE_VEIN_MAIN: '#e06c58',
    FATIGUE_VEIN_SOFT: '#d95b48',
    TONGUE_FILL: '#ff8da8'
  };

  const MOODS = {
    eager:       { eyes: 'open',    brows: 'up',    mouth: 'grin',         blush: 1.0 },
    running:     { eyes: 'big',     brows: 'up',    mouth: 'grin',         blush: 1.15, pupil: 1.16, sparkle: 1 },
    gasp:        { eyes: 'tired',   brows: 'worry', mouth: 'gasp',         blush: 0.45, pupil: 0.92, sweat: 1 },
    cry_witness: { eyes: 'big',     brows: 'worry', mouth: 'trembleFrown', pale: 0.22,  pupil: 0.72, tears: 1.35, tearStream: 1, watery: 1 },
    bloodshot:   { eyes: 'wide',    brows: 'worry', mouth: 'tongueGasp',   pale: 0.28,  pupil: 0.52, tears: 1.25, tearStream: 1, sweat: 1, bloodshot: 1 },
    hope:        { eyes: 'big',     brows: 'up',    mouth: 'smile',        blush: 1.0,  pupil: 1.18 },
    proud:       { eyes: 'happy',   brows: 'up',    mouth: 'smile',        blush: 1.0 },
    cheer:       { eyes: 'happy',   brows: 'up',    mouth: 'grin',         blush: 1.1,  sparkle: 1 },
    anxious:     { eyes: 'open',    brows: 'worry', mouth: 'wavy',         blush: 0.35, pupil: 0.80, sweat: 1 },
    watch:       { eyes: 'open',    brows: 'worry', mouth: 'flat',         pale: 0.25,  pupil: 0.72 },
    shock:       { eyes: 'wide',    brows: 'high',  mouth: 'o',            pupil: 0.54 },
    scared:      { eyes: 'wide',    brows: 'worry', mouth: 'wavyOpen',     pupil: 0.60, sweat: 1 },
    fall:        { eyes: 'squeeze', brows: 'worry', mouth: 'scream',       tears: 0.8 },
    dizzy:       { eyes: 'spiral',  brows: 'none',  mouth: 'wavyOpen',     blush: 0.25 },
    pain:        { eyes: 'squeeze', brows: 'worry', mouth: 'grit',         tears: 1.0,  flush: 0.5 },
    strain:      { eyes: 'crush',   brows: 'agony', mouth: 'gritWide',     flush: 0.8,  sweat: 1,    tears: 0.7 },
    agony:       { eyes: 'crush',   brows: 'agony', mouth: 'howl',         flush: 0.95, tears: 1.2,  tearStream: 1 },
    beg:         { eyes: 'big',     brows: 'worry', mouth: 'wavyOpen',     tears: 1.0,  pupil: 1.22, watery: 1 },
    doomed:      { eyes: 'droop',   brows: 'worry', mouth: 'frown',        tears: 1.0,  pale: 0.35 },
    rolled:      { eyes: 'rolled',  brows: 'worry', mouth: 'gape',         pale: 0.85,  tears: 1.0,  sweat: 1 },
    dead:        { eyes: 'x',       brows: 'none',  mouth: 'slack',        pale: 0.75 },
    seared:      { eyes: 'squeeze', brows: 'agony', mouth: 'howl',         flush: 0.85, sweat: 1 },
    bandaged:    { eyes: 'happy',   brows: 'up',    mouth: 'smile',        blush: 1.0,  bandage: 1,  sparkle: 1 },
    unscrewed:   { eyes: 'sockets', brows: 'worry', mouth: 'o',            pale: 0.6,   sweat: 1 },
    franken:     { eyes: 'wide',    brows: 'push',  mouth: 'stitchGrin',   blush: 0.35, stitch: 1 },
    critic:      { eyes: 'open',    brows: 'push',  mouth: 'flat',         blush: 0.45, pupil: 0.95 }
  };

  const OPEN_EYES = { open: 1, big: 1, wide: 1, droop: 1, tired: 1 };
  const texCache = new Map();

  function getChroma(baseHex) {
    if (BEM.WorldStore && BEM.WorldStore.deriveChromaJuice) {
      return BEM.WorldStore.deriveChromaJuice(baseHex || '#ff9632');
    }
    return { base: baseHex || '#ff9632', juiceHex: '#d4741c', brightHex: '#ffcf88', fissureHex: '#fff0dd', bruiseHex: '#8a4814' };
  }

  function getBruiseRgba(baseHex, alpha) {
    if (BEM.WorldStore && BEM.WorldStore.deriveBruiseColor) {
      return BEM.WorldStore.deriveBruiseColor(baseHex || '#ff9632', alpha);
    }
    return `rgba(110,60,30,${alpha})`;
  }

  /* Core Face Renderer (used both directly for Critic/UI and inside UV-clipped TopCap!) */
  function drawFaceCanvas(ctx, moodName, opts = {}) {
    const M = MOODS[moodName] || MOODS.eager;
    const W = CONFIG.W, H = CONFIG.H;
    const blink = !!opts.blink;
    const trauma = Math.max(0, Math.min(1, opts.traumaLevel || 0));
    const squeeze = Math.max(0, Math.min(1, opts.squeezePress || 0));
    const t = opts.time || 0;
    const cj = getChroma(opts.baseColor || '#ff9632');
    const ink = '#281a12';
    const unscrewed = opts.unscrewedEyes || { left: false, right: false };

    // 4-Tier Psychosomatic Trauma Overrides!
    const isDissociated = trauma >= 0.86;
    const isTraumatized = trauma >= 0.56 && !isDissociated;
    const isRattled = trauma >= 0.26 && !isTraumatized && !isDissociated;

    // Gaze look vector (dissociated stares off with delayed thousand-yard blank gaze!)
    const lx = isDissociated
      ? Math.sin(t * 0.4) * 2.5
      : Math.max(-1, Math.min(1, opts.lookX || 0)) * 10;
    const ly = isDissociated
      ? -2.5
      : Math.max(-1, Math.min(1, opts.lookY || 0)) * 8;

    if (!opts.noClear) ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Chroma pressure-flush (strictly block's own deeper chroma — ZERO red blood!)
    if (M.flush || squeeze > 0.25) {
      const fAmt = Math.min(1, (M.flush || 0) * 0.45 + squeeze * 0.5);
      const g = ctx.createRadialGradient(W * 0.5, H * 0.52, 8, W * 0.5, H * 0.52, W * 0.46);
      g.addColorStop(0, getBruiseRgba(opts.baseColor, 0.38 * fAmt));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Pale horror drain (or glazed dissociation veil)
    const paleAmt = Math.max(M.pale || 0, isDissociated ? 0.55 : isTraumatized ? 0.25 : 0);
    if (paleAmt > 0.01) {
      const g = ctx.createRadialGradient(W * 0.5, H * 0.48, 12, W * 0.5, H * 0.48, W * 0.48);
      g.addColorStop(0, `rgba(232,238,242,${0.48 * paleAmt})`);
      g.addColorStop(1, 'rgba(232,238,242,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Soft cheeks (faded out on high trauma)
    if (M.blush && !isTraumatized && !isDissociated) {
      ctx.fillStyle = `rgba(255,148,162,${0.38 * M.blush * (1 - trauma * 0.8)})`;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(W * 0.5 + s * 86, 128, 20, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Eyes (supports independent left/right twitch, pinpoint rattled pupils, glazed dissociation, & bulge on squeeze!)
    let baseEyeType = blink && OPEN_EYES[M.eyes] && !isDissociated && squeeze < 0.2 ? 'blink' : M.eyes;
    if (squeeze > 0.35 && baseEyeType !== 'sockets') baseEyeType = 'wide';
    else if (isDissociated && baseEyeType !== 'sockets') baseEyeType = 'droop';
    else if (isTraumatized && baseEyeType === 'open') baseEyeType = 'wide';

    let pupScale = M.pupil || 1.0;
    if (isRattled) pupScale = Math.min(pupScale, 0.52);        // pinpoint dilated rattled pupils!
    else if (isTraumatized) pupScale = Math.min(pupScale, 0.46);
    else if (isDissociated) pupScale = 0.72;
    if (squeeze > 0.3) pupScale *= (1 - squeeze * 0.35);

    for (const s of [-1, 1]) {
      const sideName = s < 0 ? 'left' : 'right';
      const ex = W * 0.5 + s * CONFIG.EYE_X;
      // Traumatized asymmetric eyelid/eye twitch!
      const twitchY = isTraumatized && s > 0 ? Math.sin(t * 29) * 3.2 : 0;
      const ey = CONFIG.EYE_Y + twitchY;
      const eyeType = (M.eyes === 'sockets' || unscrewed[sideName]) ? 'sockets' : baseEyeType;

      if (eyeType === 'sockets') {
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
        for (let k = 0; k < 18; k++) {
          const a = k * 0.72, r = k * 1.45;
          const px = ex + Math.cos(a) * r, py = ey + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else {
        // Sclera (bulges wider when squeezed; desaturated glazed tone when dissociated!)
        const bulge = 1 + squeeze * 0.24;
        const rx = (eyeType === 'wide' ? 30 : eyeType === 'big' ? 29 : 25) * bulge;
        const ry = (eyeType === 'wide' ? 33 : eyeType === 'big' ? 32 : eyeType === 'tired' ? 26 : 28) * bulge;
        ctx.fillStyle = isDissociated ? '#dde3e6' : '#ffffff';
        ctx.strokeStyle = ink; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.fill();

        // Delicate coral-orange fatigue capillaries inside sclera (strictly zero banned red hexes!)
        if (M.bloodshot) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, rx - 1.5, ry - 1.5, 0, 0, Math.PI * 2);
          ctx.clip();
          const veins = [
            [-0.95, -0.35, -0.52, -0.18, -0.36, -0.06],
            [-0.90,  0.32, -0.50,  0.22, -0.32,  0.12],
            [ 0.94, -0.28,  0.54, -0.14,  0.34, -0.04],
            [ 0.88,  0.38,  0.48,  0.24,  0.30,  0.16]
          ];
          for (let vi = 0; vi < veins.length; vi++) {
            const v = veins[vi];
            ctx.strokeStyle = vi % 2 === 0 ? CONFIG.FATIGUE_VEIN_MAIN : CONFIG.FATIGUE_VEIN_SOFT;
            ctx.lineWidth = vi % 2 === 0 ? 2.1 : 1.5;
            ctx.beginPath();
            ctx.moveTo(ex + v[0] * rx, ey + v[1] * ry);
            ctx.lineTo(ex + v[2] * rx, ey + v[3] * ry);
            ctx.lineTo(ex + v[4] * rx, ey + v[5] * ry);
            ctx.stroke();
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(ex + v[2] * rx, ey + v[3] * ry);
            ctx.lineTo(ex + (v[2] * 0.72) * rx, ey + (v[3] + (vi < 2 ? -0.18 : 0.18)) * ry);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Watery glistening lower-eye meniscus for crying / pleading eyes
        if (M.watery && !isDissociated) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, rx - 1.5, ry - 1.5, 0, 0, Math.PI * 2);
          ctx.clip();
          const poolY = ey + ry * 0.44 + Math.sin(t * 5.2 + s) * 1.4;
          ctx.fillStyle = CONFIG.TEAR_STREAM_FILL;
          ctx.beginPath();
          ctx.ellipse(ex, poolY + ry * 0.46, rx * 1.05, ry * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
          ctx.beginPath();
          ctx.ellipse(ex - s * rx * 0.25, ey + ry * 0.68, rx * 0.24, ry * 0.09, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        ctx.strokeStyle = ink; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();

        // Pupil (darts jitterily on traumatized / bloodshot / bisected fragments!)
        const jitterX = (isTraumatized || M.bloodshot) ? Math.sin(t * 37 + s) * (M.bloodshot ? 1.8 : 2.2) : 0;
        const jitterY = (isTraumatized || M.bloodshot) ? Math.cos(t * 43 - s) * (M.bloodshot ? 1.4 : 1.8) : 0;
        const py = eyeType === 'rolled' ? ey - 16 : ey + ly + jitterY;
        const px = eyeType === 'rolled' ? ex : ex + lx + jitterX;
        const pr = Math.max(5.5, 14 * pupScale);
        ctx.fillStyle = isDissociated ? '#586268' : ink;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();

        // Glazed flat highlight on dissociated vs bright kawaii highlights when unscathed
        if (isDissociated) {
          ctx.fillStyle = 'rgba(255,255,255,0.42)';
          ctx.beginPath(); ctx.arc(px - pr * 0.25, py - pr * 0.25, Math.max(2, pr * 0.24), 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(px - pr * 0.36, py - pr * 0.36, Math.max(2.6, pr * (M.sparkle ? 0.42 : 0.34)), 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(px + pr * 0.32, py + pr * 0.28, Math.max(1.8, pr * (M.sparkle ? 0.22 : 0.17)), 0, Math.PI * 2); ctx.fill();
          if (M.watery) {
            ctx.beginPath(); ctx.arc(px - pr * 0.12, py + pr * 0.46, Math.max(1.6, pr * 0.15), 0, Math.PI * 2); ctx.fill();
          }
        }

        // Half-closed heavy tired eyelid for post-run panting ('gasp')
        if (eyeType === 'tired' && !isDissociated) {
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
          ctx.clip();
          const lidY = ey - ry * 0.08 + Math.sin(t * 4.5) * 1.4;
          ctx.fillStyle = getBruiseRgba(opts.baseColor, 0.34);
          ctx.beginPath();
          ctx.moveTo(ex - rx - 4, ey - ry - 4);
          ctx.lineTo(ex + rx + 4, ey - ry - 4);
          ctx.lineTo(ex + rx + 4, lidY + s * 4);
          ctx.quadraticCurveTo(ex, lidY - 4, ex - rx - 4, lidY - s * 4);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = ink;
          ctx.lineWidth = 5.5;
          ctx.beginPath();
          ctx.moveTo(ex - rx - 2, lidY - s * 4);
          ctx.quadraticCurveTo(ex, lidY - 4, ex + rx + 2, lidY + s * 4);
          ctx.stroke();
          ctx.restore();
        } else if (eyeType === 'droop' || (isTraumatized && s > 0 && Math.sin(t * 17) > 0.2)) {
          // Droopy / twitching eyelid on dissociated or traumatized right eye
          const drop = isDissociated ? 0.52 : 0.32;
          ctx.fillStyle = isDissociated ? 'rgba(92,102,110,0.34)' : 'rgba(40,26,18,0.22)';
          ctx.beginPath();
          ctx.moveTo(ex - rx, ey - ry);
          ctx.lineTo(ex + rx, ey - ry);
          ctx.lineTo(ex + rx, ey - ry + ry * 2 * drop);
          ctx.lineTo(ex - rx, ey - ry + ry * 2 * (drop - 0.08));
          ctx.closePath(); ctx.fill();
        }
      }

      // Eyebrows
      const browType = isDissociated ? 'flat' : (isTraumatized || isRattled) && M.brows === 'up' ? 'worry' : M.brows;
      if (browType && browType !== 'none') {
        ctx.strokeStyle = ink; ctx.lineWidth = 6.5;
        ctx.beginPath();
        if (browType === 'up') {
          ctx.moveTo(ex - 20, ey - 38); ctx.quadraticCurveTo(ex, ey - 48, ex + 20, ey - 38);
        } else if (browType === 'high') {
          ctx.moveTo(ex - 18, ey - 44); ctx.quadraticCurveTo(ex, ey - 58, ex + 18, ey - 44);
        } else if (browType === 'flat') {
          ctx.moveTo(ex - 20, ey - 36); ctx.lineTo(ex + 20, ey - 36);
        } else if (browType === 'worry' || browType === 'agony') {
          const steep = browType === 'agony' ? 16 : 10;
          ctx.moveTo(ex - s * 22, ey - 42 - steep * 0.4);
          ctx.lineTo(ex + s * 22, ey - 32 + steep * 0.6);
        } else if (browType === 'push') {
          ctx.moveTo(ex - s * 22, ey - 30);
          ctx.lineTo(ex + s * 22, ey - 44);
        }
        ctx.stroke();
      }
    }

    // Vivid Glossy Sky-Blue Tear Tracks & Teardrops + Crisp Brow Sweat Drop
    if (M.tearStream) {
      for (const s of [-1, 1]) {
        const tx = W * 0.5 + s * (CONFIG.EYE_X + 6);
        const topY = CONFIG.EYE_Y + 22;
        const botY = Math.min(H - 12, CONFIG.EYE_Y + 84);
        const wave = Math.sin(t * 5.8 + s * 1.4) * 2.5;
        ctx.fillStyle = CONFIG.TEAR_STREAM_FILL;
        ctx.strokeStyle = CONFIG.TEAR_STROKE;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(tx - 8, topY);
        ctx.bezierCurveTo(tx - 11 + wave, topY + 22, tx - 9 - wave, topY + 44, tx - 6, botY);
        ctx.quadraticCurveTo(tx, botY + 8, tx + 6, botY);
        ctx.bezierCurveTo(tx + 9 - wave, topY + 44, tx + 11 + wave, topY + 22, tx + 8, topY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glossy vertical sheen streak inside each tear track
        ctx.strokeStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tx - 2.5, topY + 8);
        ctx.lineTo(tx - 2.0 + wave * 0.35, botY - 12);
        ctx.stroke();

        // Animated falling teardrop bead riding down the track
        const dropFrac = ((t * 0.85 + (s < 0 ? 0 : 0.48)) % 1);
        const by = topY + 14 + dropFrac * (botY - topY - 14);
        ctx.fillStyle = CONFIG.TEAR_FILL;
        ctx.strokeStyle = CONFIG.TEAR_STROKE;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(tx, by - 9);
        ctx.quadraticCurveTo(tx + 7, by + 1, tx, by + 8);
        ctx.quadraticCurveTo(tx - 7, by + 1, tx, by - 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.beginPath();
        ctx.arc(tx - 2, by + 1, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (M.tears || isTraumatized || squeeze > 0.3) {
      const tearAmt = Math.max(M.tears || 0, isTraumatized ? 0.85 : 0, squeeze);
      for (const s of [-1, 1]) {
        const tx = W * 0.5 + s * (CONFIG.EYE_X + 18);
        const dropOff = (Math.sin(t * 4.5 + s) * 0.5 + 0.5) * 7;
        const ty = CONFIG.EYE_Y + 24 + dropOff;
        const hDrop = 13 * Math.min(1.3, tearAmt);
        ctx.fillStyle = CONFIG.TEAR_FILL;
        ctx.strokeStyle = CONFIG.TEAR_STROKE;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(tx, ty - hDrop * 0.7);
        ctx.quadraticCurveTo(tx + 8.5, ty + hDrop * 0.3, tx, ty + hDrop);
        ctx.quadraticCurveTo(tx - 8.5, ty + hDrop * 0.3, tx, ty - hDrop * 0.7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.beginPath();
        ctx.ellipse(tx - 2.4, ty + hDrop * 0.18, 2.2, 3.6, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (M.sweat || isRattled || isTraumatized || squeeze > 0.25) {
      const sx = W * 0.5 + 98;
      const sy = 26 + ((t * 16) % 12);
      ctx.fillStyle = CONFIG.SWEAT_FILL;
      ctx.strokeStyle = CONFIG.SWEAT_STROKE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + 13, sy + 21, sx, sy + 31);
      ctx.quadraticCurveTo(sx - 13, sy + 21, sx, sy);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
      ctx.beginPath();
      ctx.ellipse(sx - 3.5, sy + 18, 2.6, 5.2, -0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth (quivering frown on traumatized/cry_witness, puffing gasp, side-tongue gasp, slack on dissociated!)
    let mouthType = M.mouth;
    if (squeeze > 0.35) mouthType = 'scream';
    else if (isDissociated) mouthType = 'slack';
    else if (isTraumatized && (mouthType === 'smile' || mouthType === 'grin')) mouthType = 'wavy';
    else if (isRattled && mouthType === 'grin') mouthType = 'flat';

    const mx = W * 0.5;
    const quiverY = isTraumatized || opts.bisected || mouthType === 'trembleFrown' ? Math.sin(t * 34) * 2.3 : 0;
    const my = 140 + quiverY;
    ctx.strokeStyle = ink;
    ctx.fillStyle = cj.bruiseHex; // chroma-dark interior (NO blood red!)
    ctx.lineWidth = 7;

    if (mouthType === 'smile') {
      ctx.beginPath(); ctx.moveTo(mx - 24, my - 4); ctx.quadraticCurveTo(mx, my + 20, mx + 24, my - 4); ctx.stroke();
    } else if (mouthType === 'grin') {
      ctx.beginPath();
      ctx.moveTo(mx - 28, my - 6);
      ctx.quadraticCurveTo(mx, my + 32, mx + 28, my - 6);
      ctx.closePath();
      ctx.fillStyle = '#4f2836'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff9bb2';
      ctx.beginPath(); ctx.ellipse(mx, my + 8, 14, 7, 0, 0, Math.PI * 2); ctx.fill();
    } else if (mouthType === 'frown' || mouthType === 'slack') {
      ctx.beginPath(); ctx.moveTo(mx - 22, my + 12); ctx.quadraticCurveTo(mx, my - 8, mx + 22, my + 12); ctx.stroke();
    } else if (mouthType === 'trembleFrown') {
      const sh = Math.sin(t * 38) * 2.2;
      ctx.beginPath();
      ctx.moveTo(mx - 26, my + 14 + sh * 0.4);
      ctx.quadraticCurveTo(mx - 10, my - 6 - sh, mx, my - 4 + sh * 0.5);
      ctx.quadraticCurveTo(mx + 10, my - 6 + sh, mx + 26, my + 14 - sh * 0.4);
      ctx.stroke();
    } else if (mouthType === 'gasp') {
      const pant = Math.sin(t * 9.0) * 0.5 + 0.5;
      const rw = 13 + pant * 4.5;
      const rh = 10 + pant * 6.5;
      ctx.fillStyle = '#472534';
      ctx.beginPath();
      ctx.ellipse(mx, my + 3, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CONFIG.TONGUE_FILL;
      ctx.beginPath();
      ctx.ellipse(mx, my + 3 + rh * 0.42, rw * 0.52, Math.max(2.5, rh * 0.26), 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (mouthType === 'tongueGasp') {
      const pant = Math.sin(t * 7.5) * 0.5 + 0.5;
      const rw = 20 + pant * 3.5;
      const rh = 14 + pant * 4.5;
      ctx.fillStyle = '#472534';
      ctx.beginPath();
      ctx.ellipse(mx, my + 3, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tiny upper teeth rim
      ctx.fillStyle = '#fff9f2';
      ctx.fillRect(mx - rw * 0.55, my + 3 - rh + 2, rw * 1.1, 5.5);
      // Cute pink side tongue sticking out on the right side
      ctx.save();
      ctx.translate(mx + rw * 0.36, my + rh * 0.72);
      ctx.rotate(0.24 + pant * 0.08);
      ctx.fillStyle = CONFIG.TONGUE_FILL;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.ellipse(0, 5, 10.5, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(0, 9);
      ctx.stroke();
      ctx.restore();
    } else if (mouthType === 'flat') {
      ctx.beginPath(); ctx.moveTo(mx - 20, my + 4); ctx.lineTo(mx + 20, my + 4); ctx.stroke();
    } else if (mouthType === 'wavy') {
      ctx.beginPath();
      ctx.moveTo(mx - 26, my + 6);
      ctx.quadraticCurveTo(mx - 13, my - 6 + quiverY, mx, my + 6);
      ctx.quadraticCurveTo(mx + 13, my + 16 - quiverY, mx + 26, my + 6);
      ctx.stroke();
    } else if (mouthType === 'o') {
      ctx.fillStyle = '#472534';
      ctx.beginPath(); ctx.ellipse(mx, my + 4, 15, 19, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (mouthType === 'wavyOpen' || mouthType === 'scream' || mouthType === 'howl' || mouthType === 'gape') {
      const rw = mouthType === 'howl' ? 36 : mouthType === 'scream' ? 30 : 24;
      const rh = mouthType === 'howl' ? 28 : mouthType === 'gape' ? 24 : 20;
      ctx.beginPath(); ctx.ellipse(mx, my + 4, rw, rh, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#462133'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff9f2';
      ctx.fillRect(mx - rw * 0.65, my - rh + 4, rw * 1.3, 8);
    } else if (mouthType === 'grit' || mouthType === 'gritWide') {
      const rw = mouthType === 'gritWide' ? 34 : 26;
      ctx.fillStyle = '#fff9f2';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(mx - rw, my - 10, rw * 2, 22, 8) : ctx.rect(mx - rw, my - 10, rw * 2, 22);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = 3.5;
      for (let x = mx - rw + 12; x < mx + rw - 6; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, my - 10); ctx.lineTo(x, my + 12); ctx.stroke();
      }
    } else if (mouthType === 'stitchGrin') {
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
    if (M.sparkle && !isTraumatized && !isDissociated) {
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

  /* Module 7 & 8: Draw 1:1 Polygon-Clipped Top Surface (Bruises, Scores, Fissures, UV-Locked Face, Cut Lip)
   * Pure vector Canvas2D pipeline — zero offscreen drawImage blits so it renders identically and
   * crisply both onto Three.js WebGL CanvasTexture AND directly inside 2D fallback polygon clips!
   */
  function paintTopCapVector(ctx, piece, toScreen, scaleU, scaleV, bounds, anim = {}) {
    const poly = piece.deformedPoly || piece.poly;
    if (!poly || poly.length < 3) return;
    const pal = BEM.CONFIG ? BEM.CONFIG.PALETTE : ['#ff9632'];
    const baseHex = pal[(piece.colorIdx || 0) % pal.length];
    const cj = getChroma(baseHex);
    const t = anim.time || 0;
    const decals = piece.traumaDecals;

    // 1. Sub-Surface Chromatic Bruises (soft organic blotches in baseColor -28% lightness, +12% hue)
    if (decals && decals.bruises && decals.bruises.length) {
      for (const br of decals.bruises) {
        const [cx, cy] = toScreen(br.x, br.z);
        const rx = Math.max(8, br.r * scaleU);
        const ry = Math.max(8, br.r * scaleV);
        const rad = Math.max(rx, ry);
        const g = ctx.createRadialGradient(cx, cy, rad * 0.12, cx, cy, rad);
        g.addColorStop(0.0, getBruiseRgba(baseHex, 0.78 * (br.intensity || 1)));
        g.addColorStop(0.55, getBruiseRgba(baseHex, 0.44 * (br.intensity || 1)));
        g.addColorStop(1.0, getBruiseRgba(baseHex, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, br.angle || 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Tenderizer Waffle Imprint Grid
    if (decals && decals.waffleMarks && decals.waffleMarks.length) {
      ctx.strokeStyle = getBruiseRgba(baseHex, 0.64);
      ctx.lineWidth = Math.max(1.8, Math.min(scaleU, scaleV) * 0.022);
      for (const wf of decals.waffleMarks) {
        const [cx, cy] = toScreen(wf.x, wf.z);
        const rr = Math.max(10, (wf.r || 0.35) * Math.min(scaleU, scaleV));
        const step = Math.max(6, rr * 0.44);
        for (let d = -rr; d <= rr; d += step) {
          ctx.beginPath(); ctx.moveTo(cx - rr, cy + d); ctx.lineTo(cx + rr, cy + d); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(cx + d, cy - rr); ctx.lineTo(cx + d, cy + rr); ctx.stroke();
        }
      }
    }

    // 3. Stretch-Tear Micro-Fissures (pale stress-whitenings along stretched membrane)
    if (decals && decals.fissures && decals.fissures.length) {
      ctx.save();
      ctx.strokeStyle = cj.fissureHex;
      ctx.lineCap = 'round';
      for (const fi of decals.fissures) {
        const [cx, cy] = toScreen(fi.x, fi.z);
        const len = (fi.len || 0.32) * Math.min(scaleU, scaleV);
        const ca = Math.cos(fi.angle || 0), sa = Math.sin(fi.angle || 0);
        ctx.globalAlpha = 0.62 * (fi.intensity || 1);
        ctx.lineWidth = Math.max(1.6, Math.min(scaleU, scaleV) * 0.02);
        ctx.beginPath();
        ctx.moveTo(cx - ca * len * 0.5, cy - sa * len * 0.5);
        ctx.quadraticCurveTo(cx - sa * 4, cy + ca * 4, cx + ca * len * 0.5, cy + sa * len * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Aborted-Cut Non-Severing Score Lines + Slow-Beading Chroma-Juice Droplets
    if (decals && decals.scoreLines && decals.scoreLines.length) {
      for (const sc of decals.scoreLines) {
        const [u1, v1] = toScreen(sc.x1, sc.z1);
        const [u2, v2] = toScreen(sc.x2, sc.z2);
        ctx.strokeStyle = getBruiseRgba(baseHex, 0.88);
        ctx.lineWidth = Math.max(2.6, Math.min(scaleU, scaleV) * 0.035);
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(u1, v1); ctx.lineTo(u2, v2); ctx.stroke();
        ctx.strokeStyle = cj.brightHex;
        ctx.lineWidth = Math.max(1.1, Math.min(scaleU, scaleV) * 0.014);
        ctx.beginPath(); ctx.moveTo(u1 + 1.2, v1 + 1.2); ctx.lineTo(u2 + 1.2, v2 + 1.2); ctx.stroke();
        for (let k = 1; k <= 3; k++) {
          const f = k / 4;
          const bx = u1 + (u2 - u1) * f;
          const by = v1 + (v2 - v1) * f;
          const pulse = 0.65 + 0.35 * Math.sin(t * 2.4 + (sc.beadPhase || 0) + k * 1.7);
          const br = Math.max(2.0, Math.min(scaleU, scaleV) * 0.024) * pulse;
          ctx.fillStyle = cj.juiceHex;
          ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath(); ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.36, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // 5. MODULE 7: UV-LOCKED ANATOMICAL FACE (clipped strictly to polygon — ZERO duplication!)
    const rig = piece.faceRig;
    if (piece.hasFace !== false && rig && rig.hasAnyFace) {
      let lookX = anim.lookX || 0;
      let lookY = anim.lookY || 0;
      if (rig.missingSideDir && (piece.traumaLevel || 0) < 0.86) {
        lookX = lookX * 0.45 + rig.missingSideDir[0] * 0.75;
        lookY = lookY * 0.45 + rig.missingSideDir[1] * 0.75;
      }
      if (anim.direct2D) {
        // Direct screen-coordinate face projection (works identically even if host Canvas2D ignores ctx.scale/clip!)
        drawFaceDirect2D(ctx, piece, rig, toScreen, scaleU, scaleV, {
          blink: !!anim.blink,
          lookX,
          lookY,
          baseColor: baseHex,
          time: t
        });
      } else {
        const [fx, fz] = toScreen(rig.originOffsetX, rig.originOffsetZ);
        const fw = rig.width * scaleU;
        const fh = rig.height * scaleV;
        ctx.save();
        ctx.translate(fx, fz);
        if (anim.extraRot) ctx.rotate(anim.extraRot);
        if (rig.rot) ctx.rotate(rig.rot);
        ctx.scale(fw / CONFIG.W, fh / CONFIG.H);
        ctx.translate(-CONFIG.W * 0.5, -CONFIG.H * 0.5);
        drawFaceCanvas(ctx, piece.mood || 'eager', {
          noClear: true,
          blink: !!anim.blink,
          lookX,
          lookY,
          bandaged: !!piece.bandaged,
          baseColor: baseHex,
          traumaLevel: piece.traumaLevel || 0,
          squeezePress: piece.squeezePress || 0,
          unscrewedEyes: rig.unscrewedEyes,
          bisected: !!rig.bisected,
          time: t
        });
        ctx.restore();
      }
    }

    // 6. Exposed Glossy Chroma-Jelly Cross-Section Lip Flush Along Bisected Cut Edges!
    if (rig && rig.cutEdges && rig.cutEdges.length) {
      for (const ce of rig.cutEdges) {
        const pts = ce.jagged && ce.jagged.length >= 2 ? ce.jagged : [ce.a, ce.b];
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = cj.juiceHex;
        ctx.lineWidth = Math.max(4.5, Math.min(scaleU, scaleV) * 0.068);
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const [sx, sy] = toScreen(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.strokeStyle = cj.brightHex;
        ctx.lineWidth = Math.max(1.8, Math.min(scaleU, scaleV) * 0.024);
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const [sx, sy] = toScreen(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // 7. Phase 2 Supplementary Bisected-Face Quiver, Independent Eye Twitch & Object-Space Scorch Marks!
    if (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.paintBisectedQuiverOverlay) {
      BEM.FaceTraumaP2.paintBisectedQuiverOverlay(ctx, piece, toScreen, scaleU, scaleV, anim);
    }
  }

  function renderTopCapCanvas(canvas, piece, anim = {}) {
    if (!canvas || !piece) return;
    const ctx = canvas.getContext('2d');
    const S = canvas.width;
    const poly = piece.deformedPoly || piece.poly;
    if (!poly || poly.length < 3) return;
    const b = BEM.PolyCut.polygonBounds(poly);
    const spanX = Math.max(0.15, b.w);
    const spanZ = Math.max(0.15, b.h);
    const pad = 0.04;
    const minX = b.minX - spanX * pad;
    const minZ = b.minY - spanZ * pad;
    const fullW = spanX * (1 + pad * 2);
    const fullH = spanZ * (1 + pad * 2);
    const scaleU = S / fullW;
    const scaleV = S / fullH;
    const toScreen = (x, z) => [((x - minX) / fullW) * S, ((z - minZ) / fullH) * S];

    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) {
      const [px, py] = toScreen(poly[i][0], poly[i][1]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.clip();

    paintTopCapVector(ctx, piece, toScreen, scaleU, scaleV, b, anim);

    // Outer Specular Sheen Layer ABOVE bruises (keeps bruises visibly sub-surface!)
    const gSpec = ctx.createLinearGradient(0, 0, S * 0.85, S * 0.85);
    gSpec.addColorStop(0.0, 'rgba(255,255,255,0.26)');
    gSpec.addColorStop(0.32, 'rgba(255,255,255,0.06)');
    gSpec.addColorStop(0.65, 'rgba(255,255,255,0.0)');
    gSpec.addColorStop(1.0, 'rgba(255,255,255,0.12)');
    ctx.fillStyle = gSpec;
    ctx.fillRect(0, 0, S, S);

    ctx.restore();
  }

  /* Direct Screen-Coordinate Face Projection for 2D Fallback (strict per-landmark polygon visibility!) */
  function drawFaceDirect2D(ctx, piece, rig, toScreen, scaleU, scaleV, opts = {}) {
    const poly = piece.deformedPoly || piece.poly;
    const M = MOODS[piece.mood || 'eager'] || MOODS.eager;
    const trauma = piece.traumaLevel || 0;
    const isDissociated = trauma >= 0.86;
    const isTraumatized = trauma >= 0.56 && !isDissociated;
    const isRattled = trauma >= 0.26 && !isTraumatized && !isDissociated;
    const squeeze = piece.squeezePress || 0;
    const t = opts.time || 0;
    const cj = getChroma(opts.baseColor || '#ff9632');
    const ink = '#281a12';

    const hw = rig.width * 0.5;
    const hh = rig.height * 0.5;
    const cs = Math.cos(rig.rot || 0), sn = Math.sin(rig.rot || 0);
    const uvToLocal = (u, v) => {
      const lx = u * hw, lz = v * hh;
      return [rig.originOffsetX + lx * cs - lz * sn, rig.originOffsetZ + lx * sn + lz * cs];
    };
    const uvToScreen = (u, v) => {
      const [lx, lz] = uvToLocal(u, v);
      return toScreen(lx, lz);
    };
    const unitPx = Math.max(5.5, Math.min(rig.width * scaleU, rig.height * scaleV) * 0.28);
    const inside = (u, v) => {
      const [lx, lz] = uvToLocal(u, v);
      return BEM.PolyCut.pointInPolygon(lx, lz, poly);
    };

    const drawQuadPolyline = (x0, y0, cx, cy, x1, y1, segs = 8) => {
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const s = i / segs, os = 1 - s;
        const px = os * os * x0 + 2 * os * s * cx + s * s * x1;
        const py = os * os * y0 + 2 * os * s * cy + s * s * y1;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    // Soft rosy cheeks on calm/happy moods (strictly inside polygon!)
    if (M.blush && !isTraumatized && !isDissociated) {
      ctx.fillStyle = `rgba(255,148,162,${(0.42 * M.blush).toFixed(2)})`;
      for (const s of [-1, 1]) {
        if (inside(s * 0.62, 0.22)) {
          const [bx, by] = uvToScreen(s * 0.62, 0.22);
          ctx.beginPath(); ctx.arc(bx, by, unitPx * 0.36, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    const lx = isDissociated ? 0 : (opts.lookX || 0) * unitPx * 0.22;
    const ly = isDissociated ? -unitPx * 0.08 : (opts.lookY || 0) * unitPx * 0.16;
    const pupScale = isRattled ? 0.52 : isTraumatized ? 0.46 : isDissociated ? 0.72 : (M.pupil || 1.0);
    const unscrewed = rig.unscrewedEyes || { left: false, right: false };

    // Draw Left & Right Eyes ONLY if that side falls inside this piece's polygon!
    for (const s of [-1, 1]) {
      const sideName = s < 0 ? 'left' : 'right';
      const hasThisEye = s < 0 ? rig.hasLeftEye : rig.hasRightEye;
      if (!hasThisEye) continue;
      const eu = s * 0.406, ev = -0.125;
      if (!inside(eu, ev) && !inside(eu * 0.75, ev)) continue;
      const [ex, ey] = uvToScreen(eu, ev);
      const r = unitPx * (0.58 + squeeze * 0.14);

      if (M.eyes === 'sockets' || unscrewed[sideName]) {
        ctx.fillStyle = '#33251d';
        ctx.beginPath(); ctx.arc(ex, ey, r * 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#705849'; ctx.lineWidth = Math.max(1.5, r * 0.2);
        ctx.beginPath(); ctx.moveTo(ex - r * 0.45, ey); ctx.lineTo(ex + r * 0.45, ey); ctx.stroke();
      } else if (M.eyes === 'squeeze' || M.eyes === 'crush') {
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2.2, r * 0.34);
        ctx.beginPath();
        ctx.moveTo(ex - s * r * 0.85, ey - r * 0.55);
        ctx.lineTo(ex + s * r * 0.65, ey);
        ctx.lineTo(ex - s * r * 0.85, ey + r * 0.55);
        ctx.stroke();
      } else if (M.eyes === 'x') {
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2.2, r * 0.32);
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.65, ey - r * 0.65); ctx.lineTo(ex + r * 0.65, ey + r * 0.65);
        ctx.moveTo(ex + r * 0.65, ey - r * 0.65); ctx.lineTo(ex - r * 0.65, ey + r * 0.65);
        ctx.stroke();
      } else if (M.eyes === 'happy' || (opts.blink && OPEN_EYES[M.eyes] && !isDissociated)) {
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(2.2, r * 0.34);
        drawQuadPolyline(ex - r * 0.85, ey + r * 0.15, ex, ey + (M.eyes === 'happy' ? -r * 0.85 : r * 0.6), ex + r * 0.85, ey + r * 0.15);
      } else {
        ctx.fillStyle = isDissociated ? '#dde3e6' : '#ffffff';
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, r * 0.18);
        ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill();

        // Delicate coral-orange fatigue capillaries inside sclera for 'bloodshot'
        if (M.bloodshot) {
          ctx.lineWidth = Math.max(1.0, r * 0.09);
          for (const sideDir of [-1, 1]) {
            ctx.strokeStyle = sideDir < 0 ? CONFIG.FATIGUE_VEIN_MAIN : CONFIG.FATIGUE_VEIN_SOFT;
            ctx.beginPath();
            ctx.moveTo(ex + sideDir * r * 0.92, ey - r * 0.28);
            ctx.lineTo(ex + sideDir * r * 0.52, ey - r * 0.12);
            ctx.lineTo(ex + sideDir * r * 0.36, ey - r * 0.04);
            ctx.moveTo(ex + sideDir * r * 0.88, ey + r * 0.32);
            ctx.lineTo(ex + sideDir * r * 0.48, ey + r * 0.18);
            ctx.stroke();
          }
        }

        // Watery lower-eye sheen for 'cry_witness' / 'beg'
        if (M.watery && !isDissociated) {
          ctx.fillStyle = CONFIG.TEAR_STREAM_FILL;
          ctx.beginPath();
          ctx.ellipse(ex, ey + r * 0.58, r * 0.72, r * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, r * 0.18);
        ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.stroke();

        const jx = (isTraumatized || M.bloodshot) ? Math.sin(t * 37 + s) * r * 0.08 : 0;
        const jy = (isTraumatized || M.bloodshot) ? Math.cos(t * 43 - s) * r * 0.06 : 0;
        const pr = Math.max(2.2, r * 0.56 * pupScale);
        ctx.fillStyle = isDissociated ? '#586268' : ink;
        ctx.beginPath(); ctx.arc(ex + lx + jx, ey + ly + jy, pr, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isDissociated ? 'rgba(255,255,255,0.45)' : '#ffffff';
        ctx.beginPath(); ctx.arc(ex + lx + jx - pr * 0.3, ey + ly + jy - pr * 0.3, Math.max(1.2, pr * (M.sparkle ? 0.42 : 0.34)), 0, Math.PI * 2); ctx.fill();
        if (M.sparkle && !isDissociated) {
          ctx.beginPath(); ctx.arc(ex + lx + pr * 0.3, ey + ly + pr * 0.25, Math.max(0.9, pr * 0.20), 0, Math.PI * 2); ctx.fill();
        }

        // Heavy tired half-closed upper eyelid for 'gasp'
        if (M.eyes === 'tired' && !isDissociated) {
          const lidY = ey - r * 0.08 + Math.sin(t * 4.5) * r * 0.06;
          ctx.fillStyle = getBruiseRgba(opts.baseColor, 0.34);
          ctx.beginPath();
          ctx.arc(ex, ey, r * 0.96, Math.PI, Math.PI * 2);
          ctx.lineTo(ex + r * 0.96, lidY + s * r * 0.12);
          ctx.lineTo(ex - r * 0.96, lidY - s * r * 0.12);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = ink;
          ctx.lineWidth = Math.max(1.8, r * 0.22);
          ctx.beginPath();
          ctx.moveTo(ex - r * 0.98, lidY - s * r * 0.12);
          ctx.lineTo(ex + r * 0.98, lidY + s * r * 0.12);
          ctx.stroke();
        }
      }

      // Expressive Eyebrows (only when above-eye region lies inside polygon)
      const browType = isDissociated ? 'flat' : (isTraumatized || isRattled) && M.brows === 'up' ? 'worry' : M.brows;
      if (browType && browType !== 'none' && inside(eu, ev - 0.34)) {
        const by = ey - r * 1.38;
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(1.8, r * 0.24);
        ctx.lineCap = 'round';
        if (browType === 'up' || browType === 'high') {
          const lift = browType === 'high' ? r * 0.55 : r * 0.32;
          drawQuadPolyline(ex - r * 0.78, by, ex, by - lift, ex + r * 0.78, by);
        } else if (browType === 'worry' || browType === 'agony') {
          const tilt = browType === 'agony' ? r * 0.45 : r * 0.28;
          ctx.beginPath();
          ctx.moveTo(ex - s * r * 0.82, by - tilt);
          ctx.lineTo(ex + s * r * 0.82, by + tilt);
          ctx.stroke();
        } else if (browType === 'push') {
          ctx.beginPath();
          ctx.moveTo(ex - s * r * 0.82, by + r * 0.22);
          ctx.lineTo(ex + s * r * 0.82, by - r * 0.24);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(ex - r * 0.75, by);
          ctx.lineTo(ex + r * 0.75, by);
          ctx.stroke();
        }
      }

      // Vivid Sky-Blue Streaming Tear Tracks or Glossy Teardrops
      if (M.tearStream) {
        const tx = ex + s * r * 0.18;
        const topY = ey + r * 0.78;
        const botY = ey + r * 2.55;
        const tw = Math.max(2.2, r * 0.36);
        const wave = Math.sin(t * 5.8 + s * 1.4) * r * 0.12;
        ctx.fillStyle = CONFIG.TEAR_STREAM_FILL;
        ctx.strokeStyle = CONFIG.TEAR_STROKE;
        ctx.lineWidth = Math.max(1.1, r * 0.11);
        ctx.beginPath();
        ctx.moveTo(tx - tw, topY);
        ctx.lineTo(tx - tw * 0.82 + wave, botY);
        ctx.lineTo(tx + tw * 0.82 + wave, botY);
        ctx.lineTo(tx + tw, topY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const dropFrac = ((t * 0.85 + (s < 0 ? 0 : 0.48)) % 1);
        const beadY = topY + r * 0.35 + dropFrac * (botY - topY - r * 0.35);
        ctx.fillStyle = CONFIG.TEAR_FILL;
        ctx.beginPath();
        ctx.arc(tx + wave * 0.5, beadY, Math.max(1.8, r * 0.28), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.beginPath();
        ctx.arc(tx + wave * 0.5 - r * 0.08, beadY - r * 0.08, Math.max(0.8, r * 0.10), 0, Math.PI * 2);
        ctx.fill();
      } else if (M.tears || isTraumatized || squeeze > 0.3) {
        const dropOff = (Math.sin(t * 4.5 + s) * 0.5 + 0.5) * r * 0.32;
        const tx = ex + s * r * 0.75;
        const ty = ey + r * 1.15 + dropOff;
        const tr = Math.max(2.1, r * 0.34);
        ctx.fillStyle = CONFIG.TEAR_FILL;
        ctx.strokeStyle = CONFIG.TEAR_STROKE;
        ctx.lineWidth = Math.max(1.0, r * 0.10);
        ctx.beginPath();
        ctx.moveTo(tx, ty - tr * 1.35);
        ctx.quadraticCurveTo(tx + tr, ty + tr * 0.35, tx, ty + tr);
        ctx.quadraticCurveTo(tx - tr, ty + tr * 0.35, tx, ty - tr * 1.35);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.beginPath();
        ctx.arc(tx - tr * 0.25, ty + tr * 0.05, Math.max(0.8, tr * 0.28), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp Animated Sky-Blue Brow Sweat Drop (only when upper brow corner lies inside polygon)
    if (M.sweat || isRattled || isTraumatized || squeeze > 0.25) {
      const su = inside(0.76, -0.52) ? 0.76 : (inside(-0.76, -0.52) ? -0.76 : null);
      if (su !== null) {
        const [sx, syBase] = uvToScreen(su, -0.52);
        const sy = syBase + ((t * 14) % Math.max(3, unitPx * 0.28));
        const sr = Math.max(2.4, unitPx * 0.26);
        ctx.fillStyle = CONFIG.SWEAT_FILL;
        ctx.strokeStyle = CONFIG.SWEAT_STROKE;
        ctx.lineWidth = Math.max(1.1, sr * 0.26);
        ctx.beginPath();
        ctx.moveTo(sx, sy - sr * 1.35);
        ctx.quadraticCurveTo(sx + sr, sy + sr * 0.4, sx, sy + sr);
        ctx.quadraticCurveTo(sx - sr, sy + sr * 0.4, sx, sy - sr * 1.35);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = CONFIG.TEAR_HIGHLIGHT;
        ctx.beginPath();
        ctx.arc(sx - sr * 0.26, sy + sr * 0.08, Math.max(0.9, sr * 0.26), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bright Sparkles for 'running' / 'cheer' / 'bandaged'
    if (M.sparkle && !isTraumatized && !isDissociated) {
      ctx.fillStyle = '#fff394';
      for (const [su, sv, sf] of [[-0.74, -0.56, 0.34], [0.76, -0.48, 0.26]]) {
        if (!inside(su, sv)) continue;
        const [sx, sy] = uvToScreen(su, sv);
        const sr = Math.max(2.5, unitPx * sf);
        ctx.beginPath();
        ctx.moveTo(sx, sy - sr); ctx.lineTo(sx + sr * 0.3, sy - sr * 0.3);
        ctx.lineTo(sx + sr, sy); ctx.lineTo(sx + sr * 0.3, sy + sr * 0.3);
        ctx.lineTo(sx, sy + sr); ctx.lineTo(sx - sr * 0.3, sy + sr * 0.3);
        ctx.lineTo(sx - sr, sy); ctx.lineTo(sx - sr * 0.3, sy - sr * 0.3);
        ctx.closePath(); ctx.fill();
      }
    }

    // Draw Mouth ONLY for the portion inside this piece's polygon (supports true half-mouth bisection!)
    if (rig.hasMouth) {
      const hasL = inside(-0.22, 0.44), hasC = inside(0, 0.44), hasR = inside(0.22, 0.44);
      if (hasL || hasC || hasR) {
        const u0 = hasL ? -0.22 : (hasC ? 0 : 0.08);
        const u1 = hasR ? 0.22 : (hasC ? 0 : -0.08);
        const [m0x, m0y] = uvToScreen(u0, 0.44);
        const [m1x, m1y] = uvToScreen(u1, 0.44);
        const [mcx, mcy] = uvToScreen((u0 + u1) * 0.5, 0.50);
        const r = unitPx * 0.55;
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(2.0, r * 0.32);
        ctx.lineCap = 'round';
        if (M.mouth === 'scream' || M.mouth === 'howl' || M.mouth === 'wavyOpen' || M.mouth === 'o' || squeeze > 0.35) {
          ctx.fillStyle = '#462133';
          const rw = Math.max(3, Math.abs(m1x - m0x) * 0.55 + r * 0.35);
          ctx.beginPath(); ctx.ellipse(mcx, mcy, rw, r * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        } else if (M.mouth === 'gasp') {
          const pant = Math.sin(t * 9.0) * 0.5 + 0.5;
          const rw = Math.max(2.6, (Math.abs(m1x - m0x) * 0.34 + r * 0.22) * (0.88 + pant * 0.26));
          const rh = Math.max(2.4, r * (0.42 + pant * 0.24));
          ctx.fillStyle = '#472534';
          ctx.beginPath(); ctx.ellipse(mcx, mcy, rw, rh, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = CONFIG.TONGUE_FILL;
          ctx.beginPath(); ctx.ellipse(mcx, mcy + rh * 0.4, rw * 0.5, Math.max(1.2, rh * 0.26), 0, 0, Math.PI * 2); ctx.fill();
        } else if (M.mouth === 'tongueGasp') {
          const pant = Math.sin(t * 7.5) * 0.5 + 0.5;
          const rw = Math.max(3.2, Math.abs(m1x - m0x) * 0.52 + r * 0.28) * (0.92 + pant * 0.16);
          const rh = Math.max(2.8, r * (0.52 + pant * 0.18));
          ctx.fillStyle = '#472534';
          ctx.beginPath(); ctx.ellipse(mcx, mcy, rw, rh, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          // Cute pink side tongue sticking out on the right side
          ctx.fillStyle = CONFIG.TONGUE_FILL;
          ctx.strokeStyle = ink;
          ctx.lineWidth = Math.max(1.3, r * 0.18);
          ctx.beginPath();
          ctx.ellipse(mcx + rw * 0.36, mcy + rh * 0.85, Math.max(2.0, r * 0.32), Math.max(2.4, r * 0.42), 0.22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (M.mouth === 'trembleFrown') {
          const qy = Math.sin(t * 36) * Math.max(1.2, r * 0.14);
          drawQuadPolyline(m0x, m0y + r * 0.22 + qy, mcx, mcy - r * 0.48 - qy, m1x, m1y + r * 0.22 + qy);
        } else if (isDissociated || M.mouth === 'frown' || M.mouth === 'flat' || isTraumatized) {
          const qy = isTraumatized ? Math.sin(t * 36) * 1.5 : 0;
          drawQuadPolyline(m0x, m0y + qy, mcx, mcy - r * 0.4 - qy, m1x, m1y + qy);
        } else if (M.mouth === 'grin') {
          ctx.fillStyle = '#4f2836';
          ctx.beginPath();
          ctx.moveTo(m0x, m0y - r * 0.1);
          ctx.quadraticCurveTo(mcx, mcy + r * 0.95, m1x, m1y - r * 0.1);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ff9bb2';
          ctx.beginPath();
          ctx.ellipse(mcx, mcy + r * 0.22, Math.max(2, Math.abs(m1x - m0x) * 0.26), Math.max(1.4, r * 0.22), 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          drawQuadPolyline(m0x, m0y, mcx, mcy + r * 0.68, m1x, m1y);
        }
      }
    }
  }

  /* Direct 2D Fallback Overlay Renderer (Zero offscreen drawImage — razor-sharp inside clip!) */
  function drawPieceTopOverlay2D(ctx, piece, topPts, toScreen, scaleU, scaleV, anim = {}) {
    if (!ctx || !piece || !topPts || topPts.length < 3) return;
    ctx.save();
    ctx.beginPath();
    topPts.forEach((s, idx) => idx === 0 ? ctx.moveTo(s[0], s[1]) : ctx.lineTo(s[0], s[1]));
    ctx.closePath();
    ctx.clip();
    paintTopCapVector(ctx, piece, toScreen, scaleU, scaleV, null, { ...anim, direct2D: true });
    ctx.restore();
  }

  function getFaceTexture(moodName, blink = false, lookX = 0, lookY = 0, bandaged = false, baseColor = '#8462f5') {
    const qx = Math.round(lookX * 2);
    const qy = Math.round(lookY * 2);
    const key = `${moodName}|${blink ? 1 : 0}|${qx}|${qy}|${bandaged ? 1 : 0}|${baseColor}`;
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
    drawFaceCanvas(cv.getContext('2d'), moodName, { blink, lookX: qx * 0.5, lookY: qy * 0.5, bandaged, baseColor });
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    texCache.set(key, tex);
    return tex;
  }

  BEM.Faces = {
    CONFIG,
    MOODS,
    drawFaceCanvas,
    getFaceTexture,
    renderTopCapCanvas,
    drawPieceTopOverlay2D,
    paintTopCapVector
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = BEM.Faces;
})(typeof window !== 'undefined' ? window : globalThis);
