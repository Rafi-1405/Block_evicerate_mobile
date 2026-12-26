/* Block Eviscerate Mobile — Phase 2 Tools, Auto-Scaling Grid & Juice Controller
 * Modules 2B-Tools, 2C, 2F-UI:
 * 1. Adaptive Cut-Seam Tessellation (polygon + deform state dent/elastic preservation)
 * 2. Asymmetric Tool State Machines (Scissors 3-Beat Progressive Shear & Axe/Cleaver 4-Stage Ballistic Impact)
 * 3. Deterministic Auto-Scaling KitchenGridLayout (Anti-Fling Protocol + Critically-Damped Docking)
 * 4. Secondary Motion, Contact Shadow Tightening, Micro-Parallax, Hover Telegrapher & JuiceController
 *
 * Offline Android WebView safe (classic IIFE + CommonJS export, zero CDN/network fetches).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  function getTunables() {
    return (BEM.Phase2Contract && BEM.Phase2Contract.TUNABLES) || {};
  }

  function getAudioBus(explicitBus) {
    return explicitBus || BEM.AudioBus || global.AudioBus || null;
  }

  function getMeatMode() {
    if (BEM.Phase2Contract && typeof BEM.Phase2Contract.getMeatRenderMode === 'function') {
      return BEM.Phase2Contract.getMeatRenderMode();
    }
    return global.MEAT_RENDER_MODE === 'raw-anatomical' ? 'raw-anatomical' : 'chroma-meat';
  }

  const T0 = getTunables();

  const CONFIG = {
    // 1. Adaptive Cut-Seam Tessellation
    BAND_RADIUS: 0.42,
    MIN_SEG_LEN: 0.11,
    MAX_VERTS: 96,

    // 2. Asymmetric Tool State Machines
    SCISSOR_BEATS: T0.SCISSOR_BEATS || 3,
    SCISSOR_BEAT_MS: T0.SCISSOR_BEAT_MS || 200,
    SCISSOR_TENSION_PAUSE_MS: T0.SCISSOR_TENSION_PAUSE_MS || 30,
    SCISSOR_PULL_PEAKS: [0.35, 0.65, 1.0],
    AXE_LIFT_MS: T0.AXE_LIFT_MS || 150,
    AXE_SLAM_MS: T0.AXE_SLAM_MS || 70,
    AXE_HITSTOP_MS: T0.AXE_HITSTOP_MS || 65,
    AXE_SQUASH_Y: T0.AXE_SQUASH_Y !== undefined ? T0.AXE_SQUASH_Y : -0.22,
    AXE_SQUASH_XZ: T0.AXE_SQUASH_XZ !== undefined ? T0.AXE_SQUASH_XZ : 0.14,
    AXE_VISCERA_MULT: T0.AXE_VISCERA_MULT || 2.5,
    AXE_WOBBLE_MS: T0.AXE_WOBBLE_MS || 240,
    AXE_TRAUMA_IMPACT: 0.85,
    AXE_LIFT_START_Y: 0.55,
    AXE_LIFT_PEAK_Y: 3.15,
    AXE_WOBBLE_FREQ: 52,
    AXE_WOBBLE_DECAY: 10,
    AXE_WOBBLE_RAD_AMP: 0.24,

    // 3. Deterministic Auto-Scaling KitchenGridLayout
    GRID_MIN_X_OFFSET: T0.GRID_MIN_X_OFFSET !== undefined ? T0.GRID_MIN_X_OFFSET : -1.85,
    GRID_MAX_X_OFFSET: T0.GRID_MAX_X_OFFSET !== undefined ? T0.GRID_MAX_X_OFFSET : 2.95,
    GRID_MIN_Z: T0.GRID_MIN_Z !== undefined ? T0.GRID_MIN_Z : -1.92,
    GRID_MAX_Z: T0.GRID_MAX_Z !== undefined ? T0.GRID_MAX_Z : 1.92,
    GRID_SCALE_TRANSITION_MS: T0.GRID_SCALE_TRANSITION_MS || 220,
    GRID_RECOIL_CAP_SEC: T0.GRID_RECOIL_CAP_SEC || 0.18,
    GRID_RECOIL_MAX_WORLD: T0.GRID_RECOIL_MAX_WORLD || 0.44,
    GRID_MIN_PIECE_SCALE: T0.GRID_MIN_PIECE_SCALE || 0.36,
    GRID_MAX_PIECE_SCALE: T0.GRID_MAX_PIECE_SCALE || 1.0,
    GRID_SPRING_OMEGA: 13.5,
    GRID_SPRING_ZETA: 1.0,
    GRID_BASE_PIECE_SPAN: 2.05,
    GRID_CELL_PADDING: 0.08,
    GRID_SLAM_IGNORE_SPEED: 5.5,
    GRID_SETTLE_DIST: 0.035,
    GRID_SETTLE_SPEED: 0.14,
    DEFAULT_KITCHEN_X: 13.5,

    // 4. Secondary Motion, Contact Shadows, Micro-Parallax, Hover & Juice
    TILT_VEL_GAIN: 0.048,
    TILT_SINEW_GAIN: 0.16,
    TILT_MAX_RAD: 0.32,
    TILT_LAG_RATE: 14.0,
    SHADOW_GROUND_SCALE: 0.96,
    SHADOW_LIFT_SCALE_ADD: 0.34,
    SHADOW_GROUND_OPACITY: 0.56,
    SHADOW_MIN_OPACITY: 0.04,
    SHADOW_FADE_RATE: 0.58,
    PARALLAX_MAX_DEG: T0.PARALLAX_MAX_DEG || 2.2,
    PARALLAX_PITCH_RATIO: 0.82,
    HOVER_DREAD_COOLDOWN_MS: 1800,
    HOVER_TREMBLE_AMP: 0.028,
    HOVER_BAND_WIDTH: 0.16,
    HOVER_BAND_CHROMA_HEX: '#ff8c2e',
    HOVER_BAND_RAW_HEX: '#d9483b',
    TRAUMA_SHAKE_MAX: T0.TRAUMA_SHAKE_MAX || 0.52,
    TRAUMA_DECAY_PER_SEC: T0.TRAUMA_DECAY_PER_SEC || 2.6,
    TRAUMA_ROLL_MAX_RAD: 0.045,
    INVALID_VIBRATE_PATTERN: [18, 28, 18]
  };

  /* ---------- Pure Math Helpers ---------- */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function signedArea2D(poly) {
    let a = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a * 0.5;
  }

  function pointToSegDistSq(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq <= 1e-12) {
      const ex = px - ax, ez = pz - az;
      return ex * ex + ez * ez;
    }
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
    const cx = ax + dx * t, cz = az + dz * t;
    const ex = px - cx, ez = pz - cz;
    return ex * ex + ez * ez;
  }

  function segsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
    const rX = bx - ax, rZ = bz - az;
    const sX = dx - cx, sZ = dz - cz;
    const denom = rX * sZ - rZ * sX;
    const qpx = cx - ax, qpz = cz - az;
    if (Math.abs(denom) <= 1e-10) {
      // Collinear overlap check
      if (Math.abs(qpx * rZ - qpz * rX) > 1e-7) return false;
      const rLenSq = rX * rX + rZ * rZ;
      if (rLenSq <= 1e-12) return false;
      const t0 = (qpx * rX + qpz * rZ) / rLenSq;
      const t1 = ((dx - ax) * rX + (dz - az) * rZ) / rLenSq;
      return Math.max(Math.min(t0, t1), 0) <= Math.min(Math.max(t0, t1), 1);
    }
    const t = (qpx * sZ - qpz * sX) / denom;
    const u = (qpx * rZ - qpz * rX) / denom;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  }

  function segToSegDist(ax, az, bx, bz, cx, cz, dx, dz) {
    if (segsIntersect(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
    const d1 = pointToSegDistSq(ax, az, cx, cz, dx, dz);
    const d2 = pointToSegDistSq(bx, bz, cx, cz, dx, dz);
    const d3 = pointToSegDistSq(cx, cz, ax, az, bx, bz);
    const d4 = pointToSegDistSq(dx, dz, ax, az, bx, bz);
    return Math.sqrt(Math.min(d1, d2, d3, d4));
  }

  function emitAudio(audioBus, eventName, piece, overrides) {
    if (!audioBus || typeof audioBus.emit !== 'function') return null;
    let payload = overrides || {};
    if (piece && typeof audioBus.payloadFromPiece === 'function') {
      payload = audioBus.payloadFromPiece(piece, overrides || {});
    }
    return audioBus.emit(eventName, payload);
  }

  function setPieceBladeUniforms(piece, bx, bz, ux, uz, pullStrength) {
    if (!piece) return;
    const u = piece.shaderUniforms || piece.uniforms || null;
    if (!u) return;
    if (u.uBladePos && u.uBladePos.value) {
      if (typeof u.uBladePos.value.set === 'function') u.uBladePos.value.set(bx, bz);
      else { u.uBladePos.value.x = bx; u.uBladePos.value.y = bz; }
    }
    if (u.uBladeDir && u.uBladeDir.value) {
      if (typeof u.uBladeDir.value.set === 'function') u.uBladeDir.value.set(ux, uz);
      else { u.uBladeDir.value.x = ux; u.uBladeDir.value.y = uz; }
    }
    if (u.uPullStrength && u.uPullStrength.value !== undefined) {
      u.uPullStrength.value = pullStrength;
    }
  }

  /* =========================================================================
   * 1. ADAPTIVE CUT-SEAM TESSELLATION
   * ========================================================================= */

  /* Core adaptive splitter returning ordered vertex descriptors { edgeIdx, t }
   * so both raw polygons and deform states (dentOffsets, elasticOffsets) split identically.
   */
  function buildAdaptiveSplits(spatialPoly, x1, z1, x2, z2, opts) {
    const o = opts || {};
    const bandRadius = o.bandRadius !== undefined ? o.bandRadius : CONFIG.BAND_RADIUS;
    const minSegLen = Math.max(0.01, o.minSegLen !== undefined ? o.minSegLen : CONFIG.MIN_SEG_LEN);
    const maxVerts = Math.max(3, o.maxVerts !== undefined ? o.maxVerts : CONFIG.MAX_VERTS);
    const n = spatialPoly.length;
    if (n < 3) return [];

    // Initialize one segment descriptor per original polygon edge
    let segs = new Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      segs[i] = {
        edgeIdx: i,
        nextIdx: j,
        t0: 0,
        t1: 1,
        p0: spatialPoly[i],
        p1: spatialPoly[j]
      };
    }

    let budget = Math.max(0, maxVerts - n);
    let guard = 0;
    while (budget > 0 && guard++ < 16) {
      const candidates = [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const len = Math.hypot(s.p1[0] - s.p0[0], s.p1[1] - s.p0[1]);
        if (len <= minSegLen) continue;
        const dist = segToSegDist(s.p0[0], s.p0[1], s.p1[0], s.p1[1], x1, z1, x2, z2);
        if (dist <= bandRadius) {
          candidates.push({ idx: i, dist, len });
        }
      }
      if (!candidates.length) break;

      // Prioritize sub-segments closest to the blade (then longest) when near maxVerts cap
      candidates.sort((a, b) => (a.dist - b.dist) || (b.len - a.len));
      const splitSet = new Set();
      const take = Math.min(budget, candidates.length);
      for (let k = 0; k < take; k++) splitSet.add(candidates[k].idx);

      const nextSegs = [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!splitSet.has(i)) {
          nextSegs.push(s);
          continue;
        }
        const tm = (s.t0 + s.t1) * 0.5;
        const pm = [(s.p0[0] + s.p1[0]) * 0.5, (s.p0[1] + s.p1[1]) * 0.5];
        nextSegs.push({ edgeIdx: s.edgeIdx, nextIdx: s.nextIdx, t0: s.t0, t1: tm, p0: s.p0, p1: pm });
        nextSegs.push({ edgeIdx: s.edgeIdx, nextIdx: s.nextIdx, t0: tm, t1: s.t1, p0: pm, p1: s.p1 });
        budget--;
      }
      segs = nextSegs;
    }
    return segs;
  }

  function tessellateAlongBladePath(poly, x1, z1, x2, z2, opts) {
    if (!Array.isArray(poly) || poly.length < 3) return Array.isArray(poly) ? poly.slice() : [];
    const ccw = signedArea2D(poly) < 0 ? poly.slice().reverse() : poly.slice();
    const segs = buildAdaptiveSplits(ccw, x1, z1, x2, z2, opts);
    const out = new Array(segs.length);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const a = ccw[s.edgeIdx], b = ccw[s.nextIdx];
      out[i] = [a[0] + (b[0] - a[0]) * s.t0, a[1] + (b[1] - a[1]) * s.t0];
    }
    return out;
  }

  function tessellateDeformState(deform, x1, z1, x2, z2, opts) {
    if (!deform || !Array.isArray(deform.basePoly) || deform.basePoly.length < 3) return deform;
    const o = opts || {};
    const needFlip = signedArea2D(deform.basePoly) < 0;
    const base = needFlip ? deform.basePoly.slice().reverse() : deform.basePoly.slice();
    const dents = Array.isArray(deform.dentOffsets)
      ? (needFlip ? deform.dentOffsets.slice().reverse() : deform.dentOffsets.slice())
      : base.map(() => [0, 0]);
    const elas = Array.isArray(deform.elasticOffsets)
      ? (needFlip ? deform.elasticOffsets.slice().reverse() : deform.elasticOffsets.slice())
      : base.map(() => [0, 0]);

    // Measure blade proximity against actual deformed contour so existing dents are respected
    const spatial = new Array(base.length);
    for (let i = 0; i < base.length; i++) {
      const d = dents[i] || [0, 0];
      spatial[i] = [base[i][0] + d[0], base[i][1] + d[1]];
    }

    const segs = buildAdaptiveSplits(spatial, x1, z1, x2, z2, o);
    const newBase = new Array(segs.length);
    const newDents = new Array(segs.length);
    const newElas = new Array(segs.length);

    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const t = s.t0;
      const aB = base[s.edgeIdx], bB = base[s.nextIdx];
      const aD = dents[s.edgeIdx] || [0, 0], bD = dents[s.nextIdx] || [0, 0];
      const aE = elas[s.edgeIdx] || [0, 0], bE = elas[s.nextIdx] || [0, 0];
      newBase[i] = [aB[0] + (bB[0] - aB[0]) * t, aB[1] + (bB[1] - aB[1]) * t];
      newDents[i] = [aD[0] + (bD[0] - aD[0]) * t, aD[1] + (bD[1] - aD[1]) * t];
      newElas[i] = [aE[0] + (bE[0] - aE[0]) * t, aE[1] + (bE[1] - aE[1]) * t];
    }

    if (o.clone) {
      return { basePoly: newBase, dentOffsets: newDents, elasticOffsets: newElas };
    }
    deform.basePoly = newBase;
    deform.dentOffsets = newDents;
    deform.elasticOffsets = newElas;
    return deform;
  }

  /* =========================================================================
   * 2. ASYMMETRIC TOOL STATE MACHINES (SCISSORS 3-BEAT & AXE 4-STAGE)
   * ========================================================================= */

  function createToolStateMachine(deps) {
    const d = deps || {};
    const audioBus = getAudioBus(d.audioBus);
    const T = getTunables();

    const scissorBeats = d.scissorBeats || T.SCISSOR_BEATS || CONFIG.SCISSOR_BEATS;
    const scissorBeatSec = (d.scissorBeatMs || T.SCISSOR_BEAT_MS || CONFIG.SCISSOR_BEAT_MS) / 1000;
    const scissorPauseSec = (d.scissorPauseMs || T.SCISSOR_TENSION_PAUSE_MS || CONFIG.SCISSOR_TENSION_PAUSE_MS) / 1000;
    const scissorPeaks = d.scissorPullPeaks || CONFIG.SCISSOR_PULL_PEAKS;

    const axeLiftSec = (d.axeLiftMs || T.AXE_LIFT_MS || CONFIG.AXE_LIFT_MS) / 1000;
    const axeSlamSec = (d.axeSlamMs || T.AXE_SLAM_MS || CONFIG.AXE_SLAM_MS) / 1000;
    const axeHitstopMs = d.axeHitstopMs || T.AXE_HITSTOP_MS || CONFIG.AXE_HITSTOP_MS;
    const axeHitstopSec = axeHitstopMs / 1000;
    const axeWobbleSec = (d.axeWobbleMs || T.AXE_WOBBLE_MS || CONFIG.AXE_WOBBLE_MS) / 1000;
    const axeSquashY = 1 + (T.AXE_SQUASH_Y !== undefined ? T.AXE_SQUASH_Y : CONFIG.AXE_SQUASH_Y);
    const axeSquashXZ = 1 + (T.AXE_SQUASH_XZ !== undefined ? T.AXE_SQUASH_XZ : CONFIG.AXE_SQUASH_XZ);
    const axeVisceraMult = T.AXE_VISCERA_MULT || CONFIG.AXE_VISCERA_MULT;

    let state = {
      active: false,
      tool: null,
      stage: 'idle',
      beat: 0,
      progress: 0,
      bladePose: null,
      piece: null,
      x1: 0, z1: 0, x2: 0, z2: 0,
      ux: 1, uz: 0, angle: 0,
      elapsed: 0,
      stageElapsed: 0,
      tensionEmitted: false,
      snipFired: false,
      cutExecuted: false
    };

    function clearIdle() {
      state.active = false;
      state.tool = null;
      state.stage = 'idle';
      state.beat = 0;
      state.progress = 0;
      state.bladePose = null;
      state.piece = null;
      state.elapsed = 0;
      state.stageElapsed = 0;
      state.tensionEmitted = false;
      state.snipFired = false;
      state.cutExecuted = false;
    }

    function initGeometry(piece, x1, z1, x2, z2) {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz) || 1;
      state.piece = piece;
      state.x1 = x1; state.z1 = z1; state.x2 = x2; state.z2 = z2;
      state.ux = dx / len; state.uz = dz / len;
      state.angle = Math.atan2(state.uz, state.ux);
      state.elapsed = 0;
      state.stageElapsed = 0;
      state.tensionEmitted = false;
      state.snipFired = false;
      state.cutExecuted = false;
    }

    function publishPose(pose) {
      state.bladePose = pose;
      if (typeof d.onBladePose === 'function') d.onBladePose(pose);
    }

    function startScissorsCut(piece, x1, z1, x2, z2) {
      if (state.active) abortActiveTool();
      initGeometry(piece, x1, z1, x2, z2);
      state.active = true;
      state.tool = 'scissors';
      state.stage = 'tension';
      state.beat = 1;
      state.progress = 0;

      // Immediately emit Beat 1 tension & initial skin-tent frame
      const peak1 = scissorPeaks[0] || 0.35;
      state.tensionEmitted = true;
      emitAudio(audioBus, 'SCISSOR_TENSION', piece, { intensity: peak1, beat: 1, tool: 'scissors' });
      setPieceBladeUniforms(piece, x1, z1, state.ux, state.uz, peak1 * 0.25);
      if (typeof d.onSkinTent === 'function') d.onSkinTent(piece, x1, z1, state.ux, state.uz, peak1 * 0.25);
      publishPose({
        tool: 'scissors', stage: 'tension', beat: 1, progress: 0,
        x: x1, z: z1, dx: state.ux, dz: state.uz, angle: state.angle,
        jawOpen: 1.0, pullStrength: peak1 * 0.25
      });
      return getActiveState();
    }

    function startAxeCleave(piece, x1, z1, x2, z2) {
      if (state.active) abortActiveTool();
      initGeometry(piece, x1, z1, x2, z2);
      state.active = true;
      state.tool = 'cleaver';
      state.stage = 'lift';
      state.beat = 0;
      state.progress = 0;

      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      emitAudio(audioBus, 'VOCAL_DREAD', piece, { intensity: 0.92, tool: 'cleaver' });
      publishPose({
        tool: 'cleaver', stage: 'lift', liftY: CONFIG.AXE_LIFT_START_Y, shadowDarkness: 0.15,
        x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
        progress: 0, wobble: 0, wobbleAngle: 0
      });
      return getActiveState();
    }

    function abortActiveTool() {
      if (!state.active) return false;
      const piece = state.piece;
      const tool = state.tool;

      if (tool === 'scissors' && !state.cutExecuted) {
        const beatSpan = scissorBeatSec + scissorPauseSec;
        const totalDur = beatSpan * scissorBeats;
        const frac = clamp(state.elapsed / Math.max(1e-6, totalDur), 0.12, 0.92);
        const curX = state.x1 + (state.x2 - state.x1) * frac;
        const curZ = state.z1 + (state.z2 - state.z1) * frac;

        setPieceBladeUniforms(piece, curX, curZ, state.ux, state.uz, 0);
        if (typeof d.onClearTent === 'function') d.onClearTent(piece);
        if (typeof d.onAbortedScore === 'function') {
          d.onAbortedScore({
            piece,
            toolId: 'scissors',
            x1: state.x1, z1: state.z1,
            x2: curX, z2: curZ,
            dx: state.ux, dz: state.uz,
            beat: state.beat,
            progress: frac
          });
        }
        publishPose(null);
        clearIdle();
        return true;
      }

      if (typeof d.onClearTent === 'function') d.onClearTent(piece);
      publishPose(null);
      clearIdle();
      return true;
    }

    function stepScissors(dt) {
      let rem = dt;
      const beatTotal = scissorBeatSec + scissorPauseSec;
      const totalDur = beatTotal * scissorBeats;

      while (rem > 1e-9 && state.active && state.tool === 'scissors') {
        const b = state.beat;
        const peak = scissorPeaks[Math.min(b - 1, scissorPeaks.length - 1)] || 1.0;
        const prevPeak = b > 1 ? (scissorPeaks[b - 2] || 0.35) * 0.55 : peak * 0.25;

        if (!state.tensionEmitted) {
          state.tensionEmitted = true;
          emitAudio(audioBus, 'SCISSOR_TENSION', state.piece, { intensity: peak, beat: b, tool: 'scissors' });
        }

        // Next milestone: either end of tension ramp (snip peak) or end of tension pause
        const nextBoundary = !state.snipFired ? scissorBeatSec : beatTotal;
        const toBoundary = Math.max(0, nextBoundary - state.stageElapsed);
        const step = Math.min(rem, toBoundary);
        state.stageElapsed += step;
        state.elapsed += step;
        rem -= step;

        const uRamp = clamp(state.stageElapsed / scissorBeatSec, 0, 1);
        const lineT = clamp(((b - 1) + uRamp) / scissorBeats, 0, 1);
        const bx = state.x1 + (state.x2 - state.x1) * lineT;
        const bz = state.z1 + (state.z2 - state.z1) * lineT;
        const easeU = 1 - (1 - uRamp) * (1 - uRamp);
        const pull = prevPeak + (peak - prevPeak) * easeU;
        state.progress = clamp(state.elapsed / totalDur, 0, 1);

        if (!state.snipFired && state.stageElapsed >= scissorBeatSec - 1e-9) {
          state.snipFired = true;
          state.stage = 'snip_pause';
          setPieceBladeUniforms(state.piece, bx, bz, state.ux, state.uz, peak);
          if (typeof d.onSkinTent === 'function') d.onSkinTent(state.piece, bx, bz, state.ux, state.uz, peak);
          emitAudio(audioBus, 'SCISSOR_SNIP', state.piece, { intensity: peak, beat: b, tool: 'scissors' });
          emitAudio(audioBus, 'SKIN_RIP', state.piece, { intensity: 0.45 + 0.2 * b, beat: b, tool: 'scissors' });
          emitAudio(audioBus, 'VOCAL_SNIP_PAIN', state.piece, { intensity: peak, beat: b, tool: 'scissors' });
          if (typeof d.onJuiceTrauma === 'function') d.onJuiceTrauma(0.16 * peak);
          publishPose({
            tool: 'scissors', stage: 'snip_pause', beat: b, progress: 1,
            x: bx, z: bz, dx: state.ux, dz: state.uz, angle: state.angle,
            jawOpen: 0.05, pullStrength: peak
          });
        } else if (!state.snipFired) {
          state.stage = 'tension';
          setPieceBladeUniforms(state.piece, bx, bz, state.ux, state.uz, pull);
          if (typeof d.onSkinTent === 'function') d.onSkinTent(state.piece, bx, bz, state.ux, state.uz, pull);
          publishPose({
            tool: 'scissors', stage: 'tension', beat: b, progress: uRamp,
            x: bx, z: bz, dx: state.ux, dz: state.uz, angle: state.angle,
            jawOpen: 1 - uRamp * 0.85, pullStrength: pull
          });
        }

        if (state.snipFired && state.stageElapsed >= beatTotal - 1e-9) {
          if (b < scissorBeats) {
            state.beat = b + 1;
            state.stage = 'tension';
            state.stageElapsed = 0;
            state.tensionEmitted = false;
            state.snipFired = false;
          } else {
            // Beat #3 complete -> execute actual geometry severance!
            const piece = state.piece;
            state.cutExecuted = true;
            setPieceBladeUniforms(piece, state.x2, state.z2, state.ux, state.uz, 0);
            if (typeof d.onClearTent === 'function') d.onClearTent(piece);
            if (typeof d.onExecuteCut === 'function') {
              d.onExecuteCut({
                piece,
                toolId: 'scissors',
                x1: state.x1, z1: state.z1,
                x2: state.x2, z2: state.z2,
                dx: state.ux, dz: state.uz,
                recoilMult: 0.65,
                visceraMult: 1.0,
                beats: scissorBeats
              });
            }
            emitAudio(audioBus, 'SINEW_SNAP', piece, { intensity: 1.0, tool: 'scissors' });
            emitAudio(audioBus, 'VOCAL_SEVERED_GASP', piece, { intensity: 1.0, interrupt: true, tool: 'scissors' });
            publishPose(null);
            clearIdle();
          }
        }
      }
    }

    function stepAxe(dt) {
      let rem = dt;
      const totalDur = axeLiftSec + axeSlamSec + axeHitstopSec + axeWobbleSec;
      const mx = (state.x1 + state.x2) * 0.5;
      const mz = (state.z1 + state.z2) * 0.5;

      while (rem > 1e-9 && state.active && state.tool === 'cleaver') {
        let stageDur = axeLiftSec;
        if (state.stage === 'slam') stageDur = axeSlamSec;
        else if (state.stage === 'hitstop') stageDur = axeHitstopSec;
        else if (state.stage === 'cleave_wobble') stageDur = axeWobbleSec;

        const toEnd = Math.max(0, stageDur - state.stageElapsed);
        const step = Math.min(rem, toEnd);
        state.stageElapsed += step;
        state.elapsed += step;
        rem -= step;

        const u = clamp(state.stageElapsed / Math.max(1e-6, stageDur), 0, 1);
        state.progress = clamp(state.elapsed / Math.max(1e-6, totalDur), 0, 1);

        if (state.stage === 'lift') {
          const easeOut = 1 - Math.pow(1 - u, 3);
          const liftY = CONFIG.AXE_LIFT_START_Y + (CONFIG.AXE_LIFT_PEAK_Y - CONFIG.AXE_LIFT_START_Y) * easeOut;
          const shadowDarkness = 0.15 + 0.73 * easeOut;
          publishPose({
            tool: 'cleaver', stage: 'lift', liftY, shadowDarkness,
            x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
            progress: u, wobble: 0, wobbleAngle: 0
          });
          if (state.stageElapsed >= axeLiftSec - 1e-9) {
            state.stage = 'slam';
            state.stageElapsed = 0;
            emitAudio(audioBus, 'AXE_WHOOSH', state.piece, { intensity: 1.0, tool: 'cleaver' });
          }
        } else if (state.stage === 'slam') {
          // Ballistic ease-in-quart (t^4)
          const drop = u * u * u * u;
          const liftY = CONFIG.AXE_LIFT_PEAK_Y * (1 - drop);
          const shadowDarkness = 0.88 + 0.12 * drop;
          publishPose({
            tool: 'cleaver', stage: 'slam', liftY, shadowDarkness,
            x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
            progress: u, wobble: 0, wobbleAngle: 0
          });
          if (state.stageElapsed >= axeSlamSec - 1e-9) {
            state.stage = 'hitstop';
            state.stageElapsed = 0;
            if (typeof d.onHitstop === 'function') d.onHitstop(axeHitstopMs);
            if (typeof d.onSquash === 'function') d.onSquash(state.piece, axeSquashY, axeSquashXZ);
            if (typeof d.onJuiceTrauma === 'function') d.onJuiceTrauma(CONFIG.AXE_TRAUMA_IMPACT);
            emitAudio(audioBus, 'AXE_CLEAVE_IMPACT', state.piece, { intensity: 1.25, tool: 'cleaver' });
            emitAudio(audioBus, 'VOCAL_CLEAVE_SCREAM', state.piece, { intensity: 1.2, interrupt: true, tool: 'cleaver' });
            publishPose({
              tool: 'cleaver', stage: 'hitstop', liftY: 0, shadowDarkness: 1.0,
              x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
              progress: 0, wobble: 0, wobbleAngle: 0
            });
          }
        } else if (state.stage === 'hitstop') {
          publishPose({
            tool: 'cleaver', stage: 'hitstop', liftY: 0, shadowDarkness: 1.0,
            x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
            progress: u, wobble: 0, wobbleAngle: 0
          });
          if (state.stageElapsed >= axeHitstopSec - 1e-9) {
            state.stage = 'cleave_wobble';
            state.stageElapsed = 0;
            state.cutExecuted = true;
            if (typeof d.onExecuteCut === 'function') {
              d.onExecuteCut({
                piece: state.piece,
                toolId: 'cleaver',
                x1: state.x1, z1: state.z1,
                x2: state.x2, z2: state.z2,
                dx: state.ux, dz: state.uz,
                recoilMult: 1.0,
                visceraMult: axeVisceraMult
              });
            }
            if (typeof d.onVisceraBurst === 'function') {
              d.onVisceraBurst({
                piece: state.piece,
                toolId: 'cleaver',
                x1: state.x1, z1: state.z1,
                x2: state.x2, z2: state.z2,
                mx, mz,
                nx: -state.uz, nz: state.ux,
                mult: axeVisceraMult,
                perpendicular: true
              });
            }
            emitAudio(audioBus, 'SINEW_SNAP', state.piece, { intensity: 1.1, tool: 'cleaver' });
            emitAudio(audioBus, 'VOCAL_SEVERED_GASP', state.piece, { intensity: 1.0, interrupt: true, tool: 'cleaver' });
          }
        } else if (state.stage === 'cleave_wobble') {
          const wt = state.stageElapsed;
          const wobble = Math.sin(wt * CONFIG.AXE_WOBBLE_FREQ) * Math.exp(-wt * CONFIG.AXE_WOBBLE_DECAY);
          publishPose({
            tool: 'cleaver', stage: 'cleave_wobble', liftY: 0, shadowDarkness: 1 - u,
            x: mx, z: mz, dx: state.ux, dz: state.uz, angle: state.angle,
            progress: u, wobble, wobbleAngle: wobble * CONFIG.AXE_WOBBLE_RAD_AMP
          });
          if (state.stageElapsed >= axeWobbleSec - 1e-9) {
            publishPose(null);
            clearIdle();
          }
        }
      }
    }

    function update(dt) {
      if (!state.active || !(dt > 0)) return getActiveState();
      if (state.tool === 'scissors') stepScissors(dt);
      else if (state.tool === 'cleaver') stepAxe(dt);
      return getActiveState();
    }

    function getActiveState() {
      return {
        active: state.active,
        tool: state.tool,
        stage: state.stage,
        beat: state.beat,
        progress: state.progress,
        bladePose: state.bladePose ? Object.assign({}, state.bladePose) : null
      };
    }

    return {
      startScissorsCut,
      startAxeCleave,
      abortActiveTool,
      update,
      getActiveState
    };
  }

  /* =========================================================================
   * 3. DETERMINISTIC AUTO-SCALING KITCHEN GRID LAYOUT (ANTI-FLING PROTOCOL)
   * ========================================================================= */

  function createKitchenGridLayout(opts) {
    const o = opts || {};
    const T = getTunables();
    const audioBus = getAudioBus(o.audioBus);

    const minXOffset = o.minXOffset !== undefined ? o.minXOffset : (T.GRID_MIN_X_OFFSET !== undefined ? T.GRID_MIN_X_OFFSET : CONFIG.GRID_MIN_X_OFFSET);
    const maxXOffset = o.maxXOffset !== undefined ? o.maxXOffset : (T.GRID_MAX_X_OFFSET !== undefined ? T.GRID_MAX_X_OFFSET : CONFIG.GRID_MAX_X_OFFSET);
    const minZ = o.minZ !== undefined ? o.minZ : (T.GRID_MIN_Z !== undefined ? T.GRID_MIN_Z : CONFIG.GRID_MIN_Z);
    const maxZ = o.maxZ !== undefined ? o.maxZ : (T.GRID_MAX_Z !== undefined ? T.GRID_MAX_Z : CONFIG.GRID_MAX_Z);
    const scaleTransitionMs = o.scaleTransitionMs || T.GRID_SCALE_TRANSITION_MS || CONFIG.GRID_SCALE_TRANSITION_MS;
    const recoilCapSec = o.recoilCapSec || T.GRID_RECOIL_CAP_SEC || CONFIG.GRID_RECOIL_CAP_SEC;
    const recoilMaxWorld = o.recoilMaxWorld || T.GRID_RECOIL_MAX_WORLD || CONFIG.GRID_RECOIL_MAX_WORLD;
    const minPieceScale = o.minPieceScale || T.GRID_MIN_PIECE_SCALE || CONFIG.GRID_MIN_PIECE_SCALE;
    const maxPieceScale = o.maxPieceScale || T.GRID_MAX_PIECE_SCALE || CONFIG.GRID_MAX_PIECE_SCALE;
    const omega = o.springOmega || CONFIG.GRID_SPRING_OMEGA;
    const zeta = o.springZeta || CONFIG.GRID_SPRING_ZETA;
    const basePieceSpan = o.basePieceSpan || CONFIG.GRID_BASE_PIECE_SPAN;
    const cellPadding = o.cellPadding !== undefined ? o.cellPadding : CONFIG.GRID_CELL_PADDING;
    const slamIgnoreSpeed = o.slamIgnoreSpeed || CONFIG.GRID_SLAM_IGNORE_SPEED;

    function resolveKitchenX(kitchenX) {
      if (typeof kitchenX === 'number') return kitchenX;
      return (BEM.CONFIG && BEM.CONFIG.STATIONS && BEM.CONFIG.STATIONS.kitchenX) || CONFIG.DEFAULT_KITCHEN_X;
    }

    function computeSlots(count, kitchenX) {
      const kx = resolveKitchenX(kitchenX);
      const rMinX = kx + minXOffset;
      const rMaxX = kx + maxXOffset;
      const rW = Math.max(0.5, rMaxX - rMinX);
      const rD = Math.max(0.5, maxZ - minZ);
      const bounds = { minX: rMinX, maxX: rMaxX, minZ, maxZ, width: rW, depth: rD };

      const n = Math.max(0, Math.floor(count || 0));
      if (n === 0) {
        return { cols: 0, rows: 0, cellW: rW, cellD: rD, targetScale: maxPieceScale, slots: [], bounds };
      }

      // Select (cols, rows) maximizing minimum cell dimension while matching board aspect
      let bestCols = 1, bestRows = n, bestScore = -Infinity;
      for (let c = 1; c <= n; c++) {
        const r = Math.ceil(n / c);
        const cw = rW / c;
        const cd = rD / r;
        const minDim = Math.min(cw, cd);
        const wastePenalty = (c * r - n) * 0.008;
        const aspectPenalty = Math.abs(cw / cd - 1.0) * 0.015;
        const score = minDim - wastePenalty - aspectPenalty;
        if (score > bestScore) {
          bestScore = score;
          bestCols = c;
          bestRows = r;
        }
      }

      const cellW = rW / bestCols;
      const cellD = rD / bestRows;
      const usableSpan = Math.max(0.1, Math.min(cellW, cellD) - cellPadding);
      const targetScale = clamp(usableSpan / basePieceSpan, minPieceScale, maxPieceScale);

      const slots = new Array(n);
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / bestCols);
        const col = i % bestCols;
        // Center incomplete final row symmetrically while preserving exact cellW spacing
        const itemsInRow = (row === bestRows - 1) ? (n - row * bestCols) : bestCols;
        const rowOffsetX = (bestCols - itemsInRow) * cellW * 0.5;
        const slotX = rMinX + rowOffsetX + (col + 0.5) * cellW;
        const slotZ = minZ + (row + 0.5) * cellD;
        slots[i] = { index: i, col, row, slotX, slotZ, cellW, cellD, targetScale };
      }

      return { cols: bestCols, rows: bestRows, cellW, cellD, targetScale, slots, bounds };
    }

    function triggerPostCutRecoil(piece, nx, nz, speed) {
      if (!piece) return;
      const b = piece.body || piece;
      const len = Math.hypot(nx || 0, nz || 0);
      const ux = len > 1e-5 ? nx / len : 1;
      const uz = len > 1e-5 ? nz / len : 0;
      const cappedSpeed = Math.min(speed !== undefined ? speed : 2.8, (recoilMaxWorld / recoilCapSec) * 1.35);

      piece._recoilTimer = recoilCapSec;
      piece._recoilOriginX = b.x || 0;
      piece._recoilOriginZ = b.z || 0;
      piece._recoilMaxDist = recoilMaxWorld;
      piece._gridSettled = false;

      b.vx = ux * cappedSpeed;
      b.vz = uz * cappedSpeed;
    }

    function isKitchenBoardPiece(p) {
      if (!p || p.gone || p.inBowl || p.inContainer || p.onConveyor) return false;
      if (p.roomLocation === 'bowl' || p.roomLocation === 'puzzle' || p.roomLocation === 'container') return false;
      return !!(p.body || (typeof p.x === 'number' && typeof p.z === 'number'));
    }

    function assignSlotsNearest(eligible, slots) {
      const n = eligible.length;
      const assignment = new Array(n);
      const used = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const b = eligible[i].body || eligible[i];
        let bestJ = -1, bestDistSq = Infinity;
        for (let j = 0; j < n; j++) {
          if (used[j]) continue;
          const dx = (b.x || 0) - slots[j].slotX;
          const dz = (b.z || 0) - slots[j].slotZ;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) { bestDistSq = d2; bestJ = j; }
        }
        used[bestJ] = 1;
        assignment[i] = slots[bestJ];
      }
      return assignment;
    }

    function stepCriticallyDampedAxis(pos, vel, target, dt) {
      const dx = pos - target;
      if (Math.abs(zeta - 1.0) < 1e-3) {
        // Exact closed-form critically-damped harmonic step (unconditionally stable)
        const e = Math.exp(-omega * dt);
        const k = vel + omega * dx;
        return {
          pos: target + (dx + k * dt) * e,
          vel: (vel - omega * k * dt) * e
        };
      }
      const acc = -omega * omega * dx - 2 * zeta * omega * vel;
      const nv = vel + acc * dt;
      return { pos: pos + nv * dt, vel: nv };
    }

    function update(pieces, dt, kitchenX, updateOpts) {
      const uo = updateOpts || {};
      const c = clamp(dt || 0, 0, 0.05);
      const list = Array.isArray(pieces) ? pieces : [];
      const eligible = [];
      for (let i = 0; i < list.length; i++) {
        if (isKitchenBoardPiece(list[i])) eligible.push(list[i]);
      }

      const layout = computeSlots(eligible.length, kitchenX);
      if (!eligible.length || c <= 0) return layout;

      const assigned = assignSlotsNearest(eligible, layout.slots);
      const tauScale = Math.max(0.02, (scaleTransitionMs / 1000) / 3.0);
      const scaleAlpha = 1 - Math.exp(-c / tauScale);
      const bounds = layout.bounds;

      for (let i = 0; i < eligible.length; i++) {
        const p = eligible[i];
        const b = p.body || p;
        const slot = assigned[i];
        p._gridSlot = slot;

        // Smooth scale transition always adapts (unless actively dragged) so consumed pieces expand cleanly
        // Also clamp per-piece scale against the piece's actual rotated polygon span so tall/wide pieces never overlap neighboring cells!
        if (!b.dragging) {
          let desiredScale = slot.targetScale;
          const poly = p.deformedPoly || p.poly;
          if (Array.isArray(poly) && poly.length >= 3) {
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (let k = 0; k < poly.length; k++) {
              const px = poly[k][0], pz = poly[k][1];
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (pz < minZ) minZ = pz;
              if (pz > maxZ) maxZ = pz;
            }
            const rot = b.rotY || 0;
            const cR = Math.abs(Math.cos(rot)), sR = Math.abs(Math.sin(rot));
            const rawW = Math.max(0.2, maxX - minX);
            const rawD = Math.max(0.2, maxZ - minZ);
            const spanW = rawW * cR + rawD * sR;
            const spanD = rawW * sR + rawD * cR;
            const fitW = Math.max(0.1, slot.cellW - cellPadding) / spanW;
            const fitD = Math.max(0.1, slot.cellD - cellPadding) / spanD;
            desiredScale = clamp(Math.min(slot.targetScale, fitW, fitD), minPieceScale * 0.55, maxPieceScale);
          }
          const curScale = typeof b.footprintScale === 'number' ? b.footprintScale : 1.0;
          const nextScale = curScale + (desiredScale - curScale) * scaleAlpha;
          b.footprintScale = Math.abs(nextScale - desiredScale) < 0.002 ? desiredScale : nextScale;
        }

        // Skip positional docking while player is dragging or executing a deliberate flick slam
        if (b.dragging) {
          p._gridSettled = false;
          continue;
        }
        const planarSpeed = Math.hypot(b.vx || 0, b.vz || 0);
        if (b.armedForSlam || (!(p._recoilTimer > 0) && planarSpeed >= slamIgnoreSpeed)) {
          p._gridSettled = false;
          continue;
        }

        // Controlled post-cut recoil phase: let 3D Verlet sinews stretch/snap within ~0.44 world cap
        if (p._recoilTimer > 0) {
          p._recoilTimer = Math.max(0, p._recoilTimer - c);
          if (uo.integrateRecoil) {
            b.x = (b.x || 0) + (b.vx || 0) * c;
            b.z = (b.z || 0) + (b.vz || 0) * c;
          }
          const ox = p._recoilOriginX !== undefined ? p._recoilOriginX : b.x;
          const oz = p._recoilOriginZ !== undefined ? p._recoilOriginZ : b.z;
          const maxD = p._recoilMaxDist || recoilMaxWorld;
          const rdx = b.x - ox, rdz = b.z - oz;
          const rDist = Math.hypot(rdx, rdz);
          if (rDist > maxD) {
            const inv = maxD / rDist;
            b.x = ox + rdx * inv;
            b.z = oz + rdz * inv;
            const nx = rdx / rDist, nz = rdz / rDist;
            const outV = (b.vx || 0) * nx + (b.vz || 0) * nz;
            if (outV > 0) {
              b.vx = (b.vx || 0) - outV * nx * 1.15;
              b.vz = (b.vz || 0) - outV * nz * 1.15;
            }
          }
          b.x = clamp(b.x, bounds.minX, bounds.maxX);
          b.z = clamp(b.z, bounds.minZ, bounds.maxZ);
          continue;
        }

        // Critically-damped spring docking toward assigned non-overlapping slot
        const sx = stepCriticallyDampedAxis(b.x || 0, b.vx || 0, slot.slotX, c);
        const sz = stepCriticallyDampedAxis(b.z || 0, b.vz || 0, slot.slotZ, c);
        b.x = clamp(sx.pos, bounds.minX, bounds.maxX);
        b.vx = sx.vel;
        b.z = clamp(sz.pos, bounds.minZ, bounds.maxZ);
        b.vz = sz.vel;

        const errDist = Math.hypot(b.x - slot.slotX, b.z - slot.slotZ);
        const errSpd = Math.hypot(b.vx, b.vz);
        if (!p._gridSettled && errDist <= CONFIG.GRID_SETTLE_DIST && errSpd <= CONFIG.GRID_SETTLE_SPEED) {
          p._gridSettled = true;
          emitAudio(audioBus, 'GRID_PLOP', p, { room: 'kitchen', intensity: 0.48 });
        } else if (errDist > 0.18) {
          p._gridSettled = false;
        }
      }

      return layout;
    }

    return {
      computeSlots,
      triggerPostCutRecoil,
      update
    };
  }

  /* =========================================================================
   * 4. SECONDARY MOTION, CONTACT SHADOW, MICRO-PARALLAX, TELEGRAPHER & JUICE
   * ========================================================================= */

  function computeContactShadow(y, baseScale, opts) {
    const o = opts || {};
    const bs = baseScale !== undefined ? baseScale : 1.0;
    const h = Math.max(0, y || 0);
    const groundScale = o.groundScale !== undefined ? o.groundScale : CONFIG.SHADOW_GROUND_SCALE;
    const liftAdd = o.liftAdd !== undefined ? o.liftAdd : CONFIG.SHADOW_LIFT_SCALE_ADD;
    const groundOpacity = o.groundOpacity !== undefined ? o.groundOpacity : CONFIG.SHADOW_GROUND_OPACITY;
    const minOpacity = o.minOpacity !== undefined ? o.minOpacity : CONFIG.SHADOW_MIN_OPACITY;
    const fadeRate = o.fadeRate !== undefined ? o.fadeRate : CONFIG.SHADOW_FADE_RATE;

    const liftFactor = 1 - Math.exp(-h * 0.9);
    const scale = bs * (groundScale + liftAdd * liftFactor);
    const opacity = Math.max(minOpacity, groundOpacity * Math.exp(-h * fadeRate));
    return { scale, opacity, blur: 0.15 + liftFactor * 0.65 };
  }

  function stepSecondaryMotion(piece, dt, opts) {
    if (!piece) return { tiltX: 0, tiltZ: 0, contactShadow: computeContactShadow(0, 1) };
    const o = opts || {};
    const b = piece.body || piece;
    const c = clamp(dt || 0, 0, 0.05);
    const velGain = o.velGain !== undefined ? o.velGain : CONFIG.TILT_VEL_GAIN;
    const sinewGain = o.sinewGain !== undefined ? o.sinewGain : CONFIG.TILT_SINEW_GAIN;
    const maxTilt = o.maxTilt !== undefined ? o.maxTilt : CONFIG.TILT_MAX_RAD;
    const lagRate = o.lagRate !== undefined ? o.lagRate : CONFIG.TILT_LAG_RATE;

    const pullX = o.pullX !== undefined ? o.pullX : (piece._sinewPullX || 0);
    const pullZ = o.pullZ !== undefined ? o.pullZ : (piece._sinewPullZ || 0);

    const targetZ = clamp(-(b.vx || 0) * velGain - pullX * sinewGain, -maxTilt, maxTilt);
    const targetX = clamp((b.vz || 0) * velGain + pullZ * sinewGain, -maxTilt, maxTilt);

    const alpha = 1 - Math.exp(-c * lagRate);
    const curX = typeof piece._lagTiltX === 'number' ? piece._lagTiltX : (b.tiltX || 0);
    const curZ = typeof piece._lagTiltZ === 'number' ? piece._lagTiltZ : (b.tiltZ || 0);

    piece._lagTiltX = curX + (targetX - curX) * alpha;
    piece._lagTiltZ = curZ + (targetZ - curZ) * alpha;
    b.tiltX = piece._lagTiltX;
    b.tiltZ = piece._lagTiltZ;

    const contactShadow = computeContactShadow(b.y || 0, b.footprintScale !== undefined ? b.footprintScale : 1.0);
    piece._contactShadow = contactShadow;
    return { tiltX: b.tiltX, tiltZ: b.tiltZ, contactShadow };
  }

  function computeMicroParallax(normPtrX, normPtrY, baseYaw, basePitch, maxDeg) {
    const yaw0 = baseYaw !== undefined ? baseYaw : 0;
    const pitch0 = basePitch !== undefined ? basePitch : 1.04;
    const deg = maxDeg !== undefined ? maxDeg : CONFIG.PARALLAX_MAX_DEG;
    const maxRad = (deg * Math.PI) / 180;
    const nx = clamp(normPtrX || 0, -1, 1);
    const ny = clamp(normPtrY || 0, -1, 1);
    const yawOffset = nx * maxRad;
    const pitchOffset = ny * maxRad * CONFIG.PARALLAX_PITCH_RATIO;
    return {
      yaw: yaw0 + yawOffset,
      pitch: pitch0 + pitchOffset,
      yawOffset,
      pitchOffset,
      maxRad
    };
  }

  function createHoverTelegrapher(opts) {
    const o = opts || {};
    const audioBus = getAudioBus(o.audioBus);
    const dreadCooldownMs = o.dreadCooldownMs !== undefined ? o.dreadCooldownMs : CONFIG.HOVER_DREAD_COOLDOWN_MS;
    const lastDreadByBlock = new Map();
    let lastState = { kind: 'none', active: false, blockId: null, hopperGlow: 0, hopperRumble: 0, dreadTriggered: false };

    function maybeTriggerDread(piece, nowMs, intensity, source) {
      if (!piece) return false;
      const key = piece.id !== undefined ? piece.id : '__anon__';
      const prev = lastDreadByBlock.get(key);
      if (prev !== undefined && (nowMs - prev) < dreadCooldownMs) return false;
      lastDreadByBlock.set(key, nowMs);
      emitAudio(audioBus, 'VOCAL_DREAD', piece, { room: 'kitchen', intensity, source });
      return true;
    }

    function updateHover(info) {
      const p = info || {};
      const nowMs = typeof p.nowMs === 'number' ? p.nowMs : Date.now();
      const phase = (nowMs * 0.008) % (Math.PI * 2);

      // Priority 1: dragging a block near the Mincer hopper
      if (p.draggingPiece && typeof p.distToHopper === 'number') {
        const hopRad = p.hopperRadius || 1.02;
        const maxRange = hopRad * 2.1;
        if (p.distToHopper <= maxRange) {
          const prox = clamp(1 - Math.max(0, p.distToHopper - hopRad * 0.45) / (hopRad * 1.65), 0, 1);
          const dreadTriggered = prox > 0.18
            ? maybeTriggerDread(p.draggingPiece, nowMs, 0.55 + 0.45 * prox, 'hopper')
            : false;
          lastState = {
            kind: 'hopper_dread',
            active: true,
            blockId: p.draggingPiece.id !== undefined ? p.draggingPiece.id : null,
            hopperGlow: prox,
            hopperRumble: prox,
            dreadTriggered
          };
          return lastState;
        }
      }

      // Priority 2: Scissors hovering over a Kitchen block -> trembling dashed cut-seam
      if (p.piece && p.toolId === 'scissors') {
        const dreadTriggered = maybeTriggerDread(p.piece, nowMs, 0.72, 'scissors_hover');
        lastState = {
          kind: 'scissors_seam',
          active: true,
          blockId: p.piece.id !== undefined ? p.piece.id : null,
          x: p.localX || 0,
          z: p.localZ || 0,
          angle: p.pointerAngle || 0,
          dashed: true,
          trembleAmp: CONFIG.HOVER_TREMBLE_AMP,
          pulsePhase: phase,
          hopperGlow: 0,
          hopperRumble: 0,
          dreadTriggered
        };
        return lastState;
      }

      // Priority 3: Axe / Cleaver hovering over a Kitchen block -> pulsing cleavage band
      if (p.piece && (p.toolId === 'cleaver' || p.toolId === 'axe')) {
        const dreadTriggered = maybeTriggerDread(p.piece, nowMs, 0.88, 'cleaver_hover');
        const mode = getMeatMode();
        lastState = {
          kind: 'cleaver_band',
          active: true,
          blockId: p.piece.id !== undefined ? p.piece.id : null,
          x: p.localX || 0,
          z: p.localZ || 0,
          angle: p.pointerAngle || 0,
          bandWidth: CONFIG.HOVER_BAND_WIDTH,
          pulseAlpha: 0.42 + 0.36 * (0.5 + 0.5 * Math.sin(phase * 1.8)),
          colorHex: mode === 'raw-anatomical' ? CONFIG.HOVER_BAND_RAW_HEX : CONFIG.HOVER_BAND_CHROMA_HEX,
          hopperGlow: 0,
          hopperRumble: 0,
          dreadTriggered
        };
        return lastState;
      }

      lastState = { kind: 'none', active: false, blockId: null, hopperGlow: 0, hopperRumble: 0, dreadTriggered: false };
      return lastState;
    }

    return {
      updateHover,
      getState: () => Object.assign({}, lastState),
      clearCooldowns: () => lastDreadByBlock.clear()
    };
  }

  function createJuiceController(opts) {
    const o = opts || {};
    const T = getTunables();
    const audioBus = getAudioBus(o.audioBus);
    const maxShake = o.maxShake !== undefined ? o.maxShake : (T.TRAUMA_SHAKE_MAX || CONFIG.TRAUMA_SHAKE_MAX);
    const decayPerSec = o.decayPerSec !== undefined ? o.decayPerSec : (T.TRAUMA_DECAY_PER_SEC || CONFIG.TRAUMA_DECAY_PER_SEC);
    const maxRollRad = o.maxRollRad !== undefined ? o.maxRollRad : CONFIG.TRAUMA_ROLL_MAX_RAD;

    let trauma = 0;
    let hitstopSec = 0;
    let simTime = 0;

    function addTrauma(delta) {
      trauma = clamp(trauma + Math.max(0, delta || 0), 0, 1);
      return trauma;
    }

    function setTrauma(val) {
      trauma = clamp(val || 0, 0, 1);
      return trauma;
    }

    function triggerHitstop(ms) {
      const sec = Math.max(0, ms || 0) / 1000;
      if (sec > hitstopSec) hitstopSec = sec;
      return hitstopSec;
    }

    function step(dt) {
      const rawDt = Math.max(0, dt || 0);
      simTime += rawDt;

      const hitstopActive = hitstopSec > 0;
      if (hitstopSec > 0) hitstopSec = Math.max(0, hitstopSec - rawDt);
      const simDt = hitstopActive ? 0 : rawDt;

      // Quadratic trauma shake continues vibrating even during hitstop freeze
      const quad = trauma * trauma;
      const shake = quad * maxShake;
      const offsetX = Math.sin(simTime * 73.1) * Math.cos(simTime * 29.7) * shake;
      const offsetY = Math.cos(simTime * 67.3) * Math.sin(simTime * 31.3) * shake;
      const rollRad = Math.sin(simTime * 53.9) * quad * maxRollRad;

      trauma = Math.max(0, trauma - decayPerSec * rawDt);

      return {
        simDt,
        hitstopActive,
        hitstopRemainingMs: hitstopSec * 1000,
        trauma,
        shake,
        offsetX,
        offsetY,
        rollRad
      };
    }

    function vibrate(pattern) {
      try {
        if (global.BEMAndroidUpdater && typeof global.BEMAndroidUpdater.vibrate === 'function') {
          global.BEMAndroidUpdater.vibrate(Array.isArray(pattern) ? pattern.join(',') : String(pattern || 18));
          return true;
        }
      } catch (e) {}
      try {
        if (global.navigator && typeof global.navigator.vibrate === 'function') {
          return !!global.navigator.vibrate(pattern || 18);
        }
      } catch (e) {}
      return false;
    }

    function popHudElement(el, popOpts) {
      if (!el) return false;
      const po = popOpts || {};
      const peakScale = po.scale || 1.16;
      const durMs = po.durationMs || 220;
      if (typeof el.animate === 'function') {
        try {
          el.animate(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(' + peakScale + ')', offset: 0.35 },
              { transform: 'scale(0.95)', offset: 0.7 },
              { transform: 'scale(1)' }
            ],
            { duration: durMs, easing: 'cubic-bezier(0.22, 1.4, 0.36, 1)' }
          );
          return true;
        } catch (e) {}
      }
      if (el.style) {
        el.style.transition = 'transform ' + durMs + 'ms cubic-bezier(0.22, 1.4, 0.36, 1)';
        el.style.transform = 'scale(' + peakScale + ')';
        if (typeof global.setTimeout === 'function') {
          global.setTimeout(() => { if (el.style) el.style.transform = 'scale(1)'; }, Math.round(durMs * 0.45));
        }
        return true;
      }
      return false;
    }

    function triggerInvalidAction(el, msg) {
      let jiggled = false;
      if (el) {
        if (typeof el.animate === 'function') {
          try {
            el.animate(
              [
                { transform: 'translateX(0px)' },
                { transform: 'translateX(-7px)', offset: 0.2 },
                { transform: 'translateX(7px)', offset: 0.45 },
                { transform: 'translateX(-5px)', offset: 0.7 },
                { transform: 'translateX(3px)', offset: 0.88 },
                { transform: 'translateX(0px)' }
              ],
              { duration: 240, easing: 'ease-out' }
            );
            jiggled = true;
          } catch (e) {}
        } else if (el.style) {
          el.style.transform = 'translateX(-6px)';
          jiggled = true;
          if (typeof global.setTimeout === 'function') {
            global.setTimeout(() => { if (el.style) el.style.transform = 'translateX(0px)'; }, 120);
          }
        }
      }
      const record = emitAudio(audioBus, 'UI_INVALID', null, {
        room: 'ui',
        intensity: 0.9,
        reason: msg || 'invalid'
      });
      const vibrated = vibrate(CONFIG.INVALID_VIBRATE_PATTERN);
      return { emitted: !!record, jiggled, vibrated, msg: msg || 'invalid' };
    }

    function getState() {
      return {
        trauma,
        shake: trauma * trauma * maxShake,
        hitstopSec,
        hitstopActive: hitstopSec > 0
      };
    }

    return {
      addTrauma,
      setTrauma,
      triggerHitstop,
      step,
      vibrate,
      popHudElement,
      triggerInvalidAction,
      getState
    };
  }

  const ToolsGridJuiceP2 = {
    CONFIG,
    tessellateAlongBladePath,
    tessellateDeformState,
    createToolStateMachine,
    createKitchenGridLayout,
    stepSecondaryMotion,
    computeContactShadow,
    computeMicroParallax,
    createHoverTelegrapher,
    createJuiceController
  };

  BEM.ToolsGridJuiceP2 = ToolsGridJuiceP2;
  if (typeof module !== 'undefined' && module.exports) module.exports = ToolsGridJuiceP2;
})(typeof window !== 'undefined' ? window : globalThis);
