/* Block Eviscerate Mobile — Phase 2 Face-Bisection, FFD Soft-Body & Direct Trauma Controller
 * Modules 2D-Face & 2E:
 * 1. 1:1 Anatomical Face-Bisection Engine (Strict Anti-Mitosis Rule + Mouth Coverage)
 * 2. Cage-Based Lattice Deformation (Bernstein FFD) + Mobile-Safe PBD Shape-Matching Soft-Body
 * 3. Object-Space 3D Surface Stamping (UV-locked to FFD cage, persists across cuts & tray transfer)
 * 4. Direct Tool-Free Hand Abuse & 4-Tier Persistent Psychosomatic traumaLevel Controller
 *
 * Offline Android WebView safe (classic IIFE + CommonJS export, zero ES imports, zero red blood).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    // 1:1 Anatomical Face Landmarks (aligned with faces.js & polycut.js)
    EYE_U: 0.406,
    EYE_V: -0.125,
    EYE_RAD_U: 0.15,
    EYE_RAD_V: 0.19,
    EYE_PRESENT_MIN: 0.14,
    EYE_COMPLETE_MIN: 0.80,

    MOUTH_U_MIN: -0.28,
    MOUTH_U_MAX: 0.28,
    MOUTH_V_MIN: 0.34,
    MOUTH_V_MAX: 0.58,
    MOUTH_INTACT_MIN: 0.85,
    MOUTH_PRESENT_MIN: 0.08,
    FACE_MIN_COVERAGE: 0.06,

    // FFD Lattice & PBD Soft-Body
    FFD_COLS: 3,
    FFD_ROWS: 3,
    FFD_BOUNDS_PAD: 0.02,
    YIELD_THRESHOLD: 0.32,
    MAX_PLASTIC_RATIO: 0.34,
    BLUNT_STIFFNESS_MULT: 0.65,
    MIN_SOFT_STIFFNESS: 0.18,
    MAX_SOFT_STIFFNESS: 1.5,
    PBD_SLEEP_DISP: 0.0018,
    PBD_SLEEP_VEL: 0.008,
    PBD_SHAPE_MATCH_ALPHA: 0.09,

    // Surface Stamping caps
    MAX_STAMPS: 64,
    MAX_BRUISES: 24,
    MAX_SCORES: 16,
    MAX_WAFFLES: 16,
    MAX_FISSURES: 20,
    MAX_SCORCHES: 18,

    // Hand Abuse & Trauma Tiers
    SLAM_THRESHOLD: 6.2,
    SQUEEZE_HOLD_MIN: 0.18,
    SQUEEZE_BAKE_THRESHOLD: 0.72,
    SQUEEZE_PAIN_COOLDOWN: 0.55,
    SQUEEZE_SWEAT_COOLDOWN: 0.42,
    FLINCH_RADIUS: 2.25,
    NERVE_TWITCH_MIN_SEC: 2.2,
    NERVE_TWITCH_MAX_SEC: 4.8,
    DISSOCIATED_VOCAL_MIN_SEC: 4.5,
    DISSOCIATED_VOCAL_MAX_SEC: 7.2
  };

  /* ---------- Internal Helpers ---------- */
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function polyBounds(poly) {
    if (BEM.PolyCut && BEM.PolyCut.polygonBounds) return BEM.PolyCut.polygonBounds(poly);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const x = poly[i][0], y = poly[i][1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!isFinite(minX)) return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5, w: 1, h: 1 };
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }

  function polyCentroid(poly) {
    if (BEM.PolyCut && BEM.PolyCut.polygonCentroid) return BEM.PolyCut.polygonCentroid(poly);
    let sx = 0, sy = 0;
    for (let i = 0; i < poly.length; i++) { sx += poly[i][0]; sy += poly[i][1]; }
    const n = Math.max(1, poly.length);
    return [sx / n, sy / n];
  }

  function ptInPoly(x, z, poly) {
    if (BEM.PolyCut && BEM.PolyCut.pointInPolygon) return BEM.PolyCut.pointInPolygon(x, z, poly);
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const hit = ((yi > z) !== (yj > z)) && (x < (xj - xi) * (z - yi) / (yj - yi + 1e-12) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function getPieceBaseHex(piece, fallbackHex) {
    if (fallbackHex) return fallbackHex;
    const pal = (BEM.CONFIG && BEM.CONFIG.PALETTE) || ['#ff9632'];
    const idx = piece && piece.colorIdx !== undefined ? piece.colorIdx : 0;
    return pal[((idx % pal.length) + pal.length) % pal.length];
  }

  function getChroma(baseHex) {
    if (BEM.WorldStore && BEM.WorldStore.deriveChromaJuice) {
      return BEM.WorldStore.deriveChromaJuice(baseHex || '#ff9632');
    }
    return {
      base: baseHex || '#ff9632',
      juiceHex: '#c87020',
      brightHex: '#ffd194',
      fissureHex: '#fff0dc',
      bruiseHex: '#7d4414'
    };
  }

  function getBruiseColor(baseHex, alpha) {
    if (BEM.WorldStore && BEM.WorldStore.deriveBruiseColor) {
      return BEM.WorldStore.deriveBruiseColor(baseHex || '#ff9632', alpha);
    }
    return `rgba(118,64,28,${clamp(alpha, 0, 1).toFixed(3)})`;
  }

  function getTraumaThresholds() {
    const T = (BEM.CONFIG && BEM.CONFIG.TRAUMA) || {};
    return {
      rattledMin: T.rattledMin !== undefined ? T.rattledMin : 0.26,
      traumatizedMin: T.traumatizedMin !== undefined ? T.traumatizedMin : 0.56,
      dissociatedMin: T.dissociatedMin !== undefined ? T.dissociatedMin : 0.86,
      slamDelta: T.slamDelta !== undefined ? T.slamDelta : 0.22,
      abortedCutDelta: T.abortedCutDelta !== undefined ? T.abortedCutDelta : 0.16,
      tenderizerDelta: T.tenderizerDelta !== undefined ? T.tenderizerDelta : 0.20,
      squeezePerSec: T.squeezePerSec !== undefined ? T.squeezePerSec : 0.19
    };
  }

  function resolveTraumaTier(level) {
    if (BEM.WorldStore && BEM.WorldStore.traumaTier) return BEM.WorldStore.traumaTier(level);
    const T = getTraumaThresholds();
    const v = clamp(level || 0, 0, 1);
    if (v >= T.dissociatedMin) return 'dissociated';
    if (v >= T.traumatizedMin) return 'traumatized';
    if (v >= T.rattledMin) return 'rattled';
    return 'unscathed';
  }

  /* Segment vs 2D AABB intersection (Liang-Barsky) */
  function segmentIntersectsBox(x1, y1, x2, y2, minX, minY, maxX, maxY) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - minX, maxX - x1, y1 - minY, maxY - y1];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) {
        if (q[i] < 0) return false;
      } else {
        const r = q[i] / p[i];
        if (p[i] < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  /* =========================================================================
   * 1. 1:1 ANATOMICAL FACE-BISECTION ENGINE (STRICT ANTI-MITOSIS RULE)
   * ========================================================================= */

  function extractFaceTransform(faceRig) {
    const ox = typeof faceRig.originOffsetX === 'number'
      ? faceRig.originOffsetX
      : (faceRig.faceOrigin && typeof faceRig.faceOrigin.x === 'number' ? faceRig.faceOrigin.x : 0);
    const oz = typeof faceRig.originOffsetZ === 'number'
      ? faceRig.originOffsetZ
      : (faceRig.faceOrigin && typeof faceRig.faceOrigin.z === 'number' ? faceRig.faceOrigin.z : 0);
    const width = faceRig.width || (faceRig.faceBounds && faceRig.faceBounds.width) || 0.85;
    const height = faceRig.height || (faceRig.faceBounds && faceRig.faceBounds.height) || 0.64;
    const rot = faceRig.rot !== undefined ? faceRig.rot : ((faceRig.faceBounds && faceRig.faceBounds.rot) || 0);
    return { ox, oz, width, height, rot };
  }

  function evaluateExactAnatomy(poly, faceRig) {
    const empty = {
      hasAnyFace: false,
      coverage: 0,
      hasLeftEye: false,
      hasRightEye: false,
      leftEyeCoverage: 0,
      rightEyeCoverage: 0,
      isLeftEyeComplete: false,
      isRightEyeComplete: false,
      isLeftEyeBisected: false,
      isRightEyeBisected: false,
      completeEyeCount: 0,
      hasMouth: false,
      mouthCoverage: 0,
      isMouthBisected: false,
      bisected: false,
      faceOrigin: { x: 0, z: 0 },
      faceBounds: { width: 0.85, height: 0.64, rot: 0 }
    };
    if (!faceRig || !poly || poly.length < 3) return empty;

    const { ox, oz, width, height, rot } = extractFaceTransform(faceRig);
    const hw = Math.max(1e-4, width * 0.5);
    const hh = Math.max(1e-4, height * 0.5);
    const cs = Math.cos(rot), sn = Math.sin(rot);

    const uvToLocal = (u, v) => {
      const lx = u * hw, lz = v * hh;
      return [ox + lx * cs - lz * sn, oz + lx * sn + lz * cs];
    };
    const localToUv = (x, z) => {
      const dx = x - ox, dz = z - oz;
      const lx = dx * cs + dz * sn;
      const lz = -dx * sn + dz * cs;
      return [lx / hw, lz / hh];
    };

    // 1. Overall face bounds coverage (9x7 grid)
    let faceHits = 0, faceTotal = 0;
    for (let gy = -3; gy <= 3; gy++) {
      for (let gx = -4; gx <= 4; gx++) {
        faceTotal++;
        const pt = uvToLocal(gx / 4.2, gy / 3.3);
        if (ptInPoly(pt[0], pt[1], poly)) faceHits++;
      }
    }
    const coverage = faceHits / faceTotal;

    // 2. Fine oval sampling for left & right eyes (5x5 inside eye oval)
    const sampleOval = (cu, cv, ru, rv, cols, rows) => {
      let hits = 0, total = 0;
      for (let j = 0; j < rows; j++) {
        const ny = rows > 1 ? (j / (rows - 1)) * 2 - 1 : 0;
        for (let i = 0; i < cols; i++) {
          const nx = cols > 1 ? (i / (cols - 1)) * 2 - 1 : 0;
          if (nx * nx + ny * ny > 1.04) continue;
          total++;
          const pt = uvToLocal(cu + nx * ru, cv + ny * rv);
          if (ptInPoly(pt[0], pt[1], poly)) hits++;
        }
      }
      return total > 0 ? hits / total : 0;
    };

    const leftEyeCoverage = sampleOval(-CONFIG.EYE_U, CONFIG.EYE_V, CONFIG.EYE_RAD_U, CONFIG.EYE_RAD_V, 5, 5);
    const rightEyeCoverage = sampleOval(CONFIG.EYE_U, CONFIG.EYE_V, CONFIG.EYE_RAD_U, CONFIG.EYE_RAD_V, 5, 5);
    const hasLeftEye = leftEyeCoverage >= CONFIG.EYE_PRESENT_MIN;
    const hasRightEye = rightEyeCoverage >= CONFIG.EYE_PRESENT_MIN;
    const isLeftEyeComplete = leftEyeCoverage >= CONFIG.EYE_COMPLETE_MIN;
    const isRightEyeComplete = rightEyeCoverage >= CONFIG.EYE_COMPLETE_MIN;
    const isLeftEyeBisected = hasLeftEye && !isLeftEyeComplete;
    const isRightEyeBisected = hasRightEye && !isRightEyeComplete;
    const completeEyeCount = (isLeftEyeComplete ? 1 : 0) + (isRightEyeComplete ? 1 : 0);

    // 3. Fine oval sampling across mouth (u in [-0.28, +0.28], v in [0.34, 0.58])
    const mouthCu = (CONFIG.MOUTH_U_MIN + CONFIG.MOUTH_U_MAX) * 0.5;
    const mouthCv = (CONFIG.MOUTH_V_MIN + CONFIG.MOUTH_V_MAX) * 0.5;
    const mouthRu = (CONFIG.MOUTH_U_MAX - CONFIG.MOUTH_U_MIN) * 0.5;
    const mouthRv = (CONFIG.MOUTH_V_MAX - CONFIG.MOUTH_V_MIN) * 0.5;
    const mouthCoverage = sampleOval(mouthCu, mouthCv, mouthRu, mouthRv, 9, 5);

    let hasMouth = false;
    let isMouthBisected = false;
    if (mouthCoverage >= CONFIG.MOUTH_INTACT_MIN) {
      hasMouth = true;
      isMouthBisected = false;
    } else if (mouthCoverage >= CONFIG.MOUTH_PRESENT_MIN) {
      hasMouth = true;
      isMouthBisected = true;
    }

    // 4. Tangential lip slice detection: check if any cutEdge intersects mouth UV box
    if (hasMouth && !isMouthBisected && Array.isArray(faceRig.cutEdges) && faceRig.cutEdges.length) {
      const padU = 0.02, padV = 0.02;
      for (let e = 0; e < faceRig.cutEdges.length && !isMouthBisected; e++) {
        const ce = faceRig.cutEdges[e];
        const pts = (ce && ce.jagged && ce.jagged.length >= 2)
          ? ce.jagged
          : (ce && ce.a && ce.b ? [ce.a, ce.b] : null);
        if (!pts) continue;
        for (let k = 0; k < pts.length - 1; k++) {
          const uv0 = localToUv(pts[k][0], pts[k][1]);
          const uv1 = localToUv(pts[k + 1][0], pts[k + 1][1]);
          if (segmentIntersectsBox(
            uv0[0], uv0[1], uv1[0], uv1[1],
            CONFIG.MOUTH_U_MIN - padU, CONFIG.MOUTH_V_MIN - padV,
            CONFIG.MOUTH_U_MAX + padU, CONFIG.MOUTH_V_MAX + padV
          )) {
            isMouthBisected = true;
            break;
          }
        }
      }
    }

    // 5. Strict Anti-Mitosis Rule: completely blind/faceless meat segment if below threshold!
    if (coverage < CONFIG.FACE_MIN_COVERAGE && !hasLeftEye && !hasRightEye && !hasMouth) {
      return Object.assign({}, empty, {
        coverage,
        leftEyeCoverage,
        rightEyeCoverage,
        mouthCoverage,
        faceOrigin: { x: ox, z: oz },
        faceBounds: { width, height, rot }
      });
    }

    const hasAnyFace = !!(hasLeftEye || hasRightEye || hasMouth || coverage >= CONFIG.FACE_MIN_COVERAGE);
    const bisected = hasAnyFace && (
      isMouthBisected ||
      isLeftEyeBisected ||
      isRightEyeBisected ||
      coverage < 0.90 ||
      hasLeftEye !== hasRightEye ||
      (!hasMouth && (hasLeftEye || hasRightEye)) ||
      (hasMouth && (!hasLeftEye || !hasRightEye))
    );

    return {
      hasAnyFace,
      coverage,
      hasLeftEye,
      hasRightEye,
      leftEyeCoverage,
      rightEyeCoverage,
      isLeftEyeComplete,
      isRightEyeComplete,
      isLeftEyeBisected,
      isRightEyeBisected,
      completeEyeCount,
      hasMouth,
      mouthCoverage,
      isMouthBisected,
      bisected,
      faceOrigin: { x: ox, z: oz },
      faceBounds: { width, height, rot }
    };
  }

  function syncPieceFaceFields(piece, rig) {
    if (!piece || !rig) return piece;
    piece.faceRig = rig;
    piece.hasFace = !!rig.hasAnyFace;
    piece.faceOrigin = { x: rig.originOffsetX, z: rig.originOffsetZ };
    piece.faceBounds = { width: rig.width, height: rig.height, rot: rig.rot || 0 };
    piece.hasMouth = !!rig.hasMouth;
    piece.isMouthBisected = !!rig.isMouthBisected;
    if (BEM.Phase2Contract && BEM.Phase2Contract.syncEntitySchema) {
      BEM.Phase2Contract.syncEntitySchema(piece);
    }
    return piece;
  }

  function bisectFaceRigExact(parentRig, childPoly, centroidShift, cutSegments = [], missingDir = null, piece = null) {
    const cx = centroidShift ? centroidShift[0] : 0;
    const cz = centroidShift ? centroidShift[1] : 0;

    // A faceless parent MUST ALWAYS produce faceless children (zero spontaneous face generation!)
    if (!parentRig || parentRig.hasAnyFace === false) {
      const deadRig = {
        originOffsetX: parentRig ? (parentRig.originOffsetX - cx) : 0,
        originOffsetZ: parentRig ? (parentRig.originOffsetZ - cz) : 0,
        width: parentRig ? parentRig.width : 0.85,
        height: parentRig ? parentRig.height : 0.64,
        rot: parentRig ? (parentRig.rot || 0) : 0,
        faceOrigin: { x: parentRig ? (parentRig.originOffsetX - cx) : 0, z: parentRig ? (parentRig.originOffsetZ - cz) : 0 },
        faceBounds: { width: parentRig ? parentRig.width : 0.85, height: parentRig ? parentRig.height : 0.64, rot: parentRig ? (parentRig.rot || 0) : 0 },
        hasAnyFace: false,
        coverage: 0,
        hasLeftEye: false,
        hasRightEye: false,
        leftEyeCoverage: 0,
        rightEyeCoverage: 0,
        isLeftEyeComplete: false,
        isRightEyeComplete: false,
        isLeftEyeBisected: false,
        isRightEyeBisected: false,
        completeEyeCount: 0,
        hasMouth: false,
        mouthCoverage: 0,
        isMouthBisected: false,
        bisected: false,
        missingSideDir: null,
        unscrewedEyes: { left: false, right: false },
        cutEdges: []
      };
      if (piece) syncPieceFaceFields(piece, deadRig);
      return deadRig;
    }

    // Delegate UV-locked origin shift & cut-edge inheritance to PolyCut.inheritFaceRig
    const baseRig = (BEM.PolyCut && BEM.PolyCut.inheritFaceRig)
      ? BEM.PolyCut.inheritFaceRig(parentRig, childPoly, [cx, cz], cutSegments, missingDir)
      : {
          originOffsetX: parentRig.originOffsetX - cx,
          originOffsetZ: parentRig.originOffsetZ - cz,
          width: parentRig.width,
          height: parentRig.height,
          rot: parentRig.rot || 0,
          unscrewedEyes: parentRig.unscrewedEyes ? Object.assign({}, parentRig.unscrewedEyes) : { left: false, right: false },
          missingSideDir: missingDir ? [missingDir[0], missingDir[1]] : parentRig.missingSideDir,
          cutEdges: []
        };

    const anat = evaluateExactAnatomy(childPoly, baseRig);
    Object.assign(baseRig, anat);

    // Multi-generation persistence: once bisected, any surviving facial child stays marked bisected;
    // a surviving mouth fragment from an already-bisected mouth stays isMouthBisected = true.
    baseRig.bisected = !!(anat.bisected || (parentRig.bisected && anat.hasAnyFace));
    if (parentRig.isMouthBisected && anat.hasMouth) {
      baseRig.isMouthBisected = true;
    }
    if (!anat.hasAnyFace) {
      baseRig.hasMouth = false;
      baseRig.isMouthBisected = false;
      baseRig.hasLeftEye = false;
      baseRig.hasRightEye = false;
      baseRig.completeEyeCount = 0;
      baseRig.bisected = false;
    }

    // Strict Anti-Mitosis guard: child can never acquire an organ parent lacked
    if (parentRig.hasLeftEye === false) {
      baseRig.hasLeftEye = false;
      baseRig.isLeftEyeComplete = false;
      baseRig.isLeftEyeBisected = false;
      baseRig.leftEyeCoverage = 0;
    }
    if (parentRig.hasRightEye === false) {
      baseRig.hasRightEye = false;
      baseRig.isRightEyeComplete = false;
      baseRig.isRightEyeBisected = false;
      baseRig.rightEyeCoverage = 0;
    }
    if (parentRig.hasMouth === false) {
      baseRig.hasMouth = false;
      baseRig.isMouthBisected = false;
      baseRig.mouthCoverage = 0;
    }
    baseRig.completeEyeCount = (baseRig.isLeftEyeComplete ? 1 : 0) + (baseRig.isRightEyeComplete ? 1 : 0);
    baseRig.hasAnyFace = !!(baseRig.hasLeftEye || baseRig.hasRightEye || baseRig.hasMouth ||
      (baseRig.coverage >= CONFIG.FACE_MIN_COVERAGE && parentRig.hasAnyFace));

    baseRig.faceOrigin = { x: baseRig.originOffsetX, z: baseRig.originOffsetZ };
    baseRig.faceBounds = { width: baseRig.width, height: baseRig.height, rot: baseRig.rot || 0 };

    if (piece) syncPieceFaceFields(piece, baseRig);
    return baseRig;
  }

  function verifyAntiMitosisPair(parentRig, rigA, rigB) {
    const violations = [];
    const pHas = !!(parentRig && parentRig.hasAnyFace !== false);
    const aHas = !!(rigA && rigA.hasAnyFace);
    const bHas = !!(rigB && rigB.hasAnyFace);

    const completeOf = r => {
      if (!r || !r.hasAnyFace) return 0;
      if (typeof r.completeEyeCount === 'number') return r.completeEyeCount;
      return (r.hasLeftEye ? 1 : 0) + (r.hasRightEye ? 1 : 0);
    };
    const isEyeComplete = (r, side) => {
      if (!r || !r.hasAnyFace) return false;
      const key = side === 'left' ? 'isLeftEyeComplete' : 'isRightEyeComplete';
      const hasKey = side === 'left' ? 'hasLeftEye' : 'hasRightEye';
      return typeof r[key] === 'boolean' ? r[key] : !!r[hasKey];
    };

    const parentComplete = completeOf(parentRig);
    const childComplete = completeOf(rigA) + completeOf(rigB);
    const pCov = parentRig && typeof parentRig.coverage === 'number' ? parentRig.coverage : (pHas ? 1 : 0);
    const sumCov = (aHas ? (rigA.coverage || 0) : 0) + (bHas ? (rigB.coverage || 0) : 0);

    if (!pHas && (aHas || bHas)) {
      violations.push('faceless_parent_spawned_face');
    }
    if (childComplete > parentComplete) {
      violations.push(`complete_eyes_increased:${parentComplete}->${childComplete}`);
    }
    if (isEyeComplete(rigA, 'left') && isEyeComplete(rigB, 'left')) {
      violations.push('duplicate_complete_left_eye');
    }
    if (isEyeComplete(rigA, 'right') && isEyeComplete(rigB, 'right')) {
      violations.push('duplicate_complete_right_eye');
    }

    const isFullFace = r => !!(r && r.hasAnyFace && r.hasLeftEye && r.hasRightEye && r.hasMouth && (r.coverage || 0) >= 0.85);
    if (isFullFace(rigA) && isFullFace(rigB)) {
      violations.push('full_face_duplicated_on_both_halves');
    }
    if (sumCov > pCov + 0.24) {
      violations.push(`coverage_inflated:${sumCov.toFixed(2)}>${pCov.toFixed(2)}`);
    }
    if (parentRig && parentRig.hasMouth === false && ((rigA && rigA.hasMouth) || (rigB && rigB.hasMouth))) {
      violations.push('mouth_regenerated_from_mouthless_parent');
    }
    if (parentRig && rigA && Math.abs((rigA.width || 0) - (parentRig.width || 0)) > 1e-4) {
      violations.push('face_width_mutated_A');
    }
    if (parentRig && rigB && Math.abs((rigB.width || 0) - (parentRig.width || 0)) > 1e-4) {
      violations.push('face_width_mutated_B');
    }

    return {
      ok: violations.length === 0,
      violations,
      parentCompleteEyes: parentComplete,
      childCompleteEyes: childComplete,
      sumCoverage: sumCov
    };
  }

  /* Optional supplementary vector pass for faces.js:
   * - Independent severed-eye pupil darting/twitching
   * - Quivering half-mouth micro-jitter flush against the cut bevel
   * - Object-space scorch marks (deformed by FFD cage if present)
   */
  function paintBisectedQuiverOverlay(ctx, piece, toScreen, scaleU, scaleV, anim = {}) {
    if (!ctx || !piece || typeof toScreen !== 'function') return;
    const t = anim.time || 0;
    const baseHex = getPieceBaseHex(piece, anim.baseColor);
    const cj = getChroma(baseHex);
    const cage = piece.ffdCage || null;
    const minScale = Math.min(scaleU || 1, scaleV || 1);

    // 1. Object-space scorch marks (deformed through FFD cage when present)
    const scorches = (piece.traumaDecals && piece.traumaDecals.scorches) || [];
    if (scorches.length) {
      ctx.save();
      for (let i = 0; i < scorches.length; i++) {
        const sc = scorches[i];
        let lx = sc.x, lz = sc.z;
        if (cage && typeof sc.u === 'number' && typeof sc.v === 'number') {
          const p = resolveStampPosition(sc, cage);
          lx = p.x; lz = p.z;
        }
        const pt = toScreen(lx, lz);
        const rad = Math.max(6, (sc.r || 0.24) * minScale);
        const inten = clamp(sc.intensity || 0.85, 0.2, 1.0);
        const g = ctx.createRadialGradient(pt[0], pt[1], rad * 0.1, pt[0], pt[1], rad);
        g.addColorStop(0.0, `rgba(28,18,12,${(0.78 * inten).toFixed(3)})`);
        g.addColorStop(0.55, `rgba(68,42,24,${(0.42 * inten).toFixed(3)})`);
        g.addColorStop(1.0, 'rgba(68,42,24,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(pt[0], pt[1], rad, rad * 0.82, sc.angle || 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const rig = piece.faceRig;
    if (!rig || !rig.hasAnyFace || piece.hasFace === false) return;
    const trauma = piece.traumaLevel || 0;
    const isDissociated = trauma >= getTraumaThresholds().dissociatedMin;

    const { ox, oz, width, height, rot } = extractFaceTransform(rig);
    const hw = width * 0.5, hh = height * 0.5;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const uvToScreen = (u, v) => {
      const lx = ox + (u * hw) * cs - (v * hh) * sn;
      const lz = oz + (u * hw) * sn + (v * hh) * cs;
      const pt = cage ? evaluateFfdPoint(cage, lx, lz) : [lx, lz];
      return toScreen(pt[0], pt[1]);
    };

    // 2. Independent severed-eye erratic pupil darting/twitching when only one eye survives
    if (rig.bisected && (rig.hasLeftEye !== rig.hasRightEye) && !isDissociated) {
      const side = rig.hasLeftEye ? -1 : 1;
      const sideName = side < 0 ? 'left' : 'right';
      const unscrewed = rig.unscrewedEyes && rig.unscrewedEyes[sideName];
      if (!unscrewed) {
        const [ex, ey] = uvToScreen(side * CONFIG.EYE_U, CONFIG.EYE_V);
        const r = Math.max(4, Math.min(width * scaleU, height * scaleV) * 0.12);
        // Fast saccadic dart + micro-twitch highlight ring
        const dartStep = Math.floor(t * 7.5 + (piece.id || 1) * 1.3);
        const dartX = Math.sin(dartStep * 12.9898) * r * 0.42;
        const dartY = Math.cos(dartStep * 78.233) * r * 0.34;
        const twitch = Math.sin(t * 44) * 1.4;
        ctx.save();
        ctx.strokeStyle = getBruiseColor(baseHex, 0.55);
        ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.beginPath();
        ctx.arc(ex, ey + twitch * 0.5, r * 1.28, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#281a12';
        ctx.beginPath();
        ctx.arc(ex + dartX, ey + dartY + twitch * 0.35, Math.max(2, r * 0.36), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + dartX - r * 0.12, ey + dartY - r * 0.12, Math.max(1.1, r * 0.14), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Quivering half-mouth micro-jitter flush against the cut bevel
    if (rig.hasMouth && rig.isMouthBisected) {
      const quiverX = Math.sin(t * 42 + (piece.id || 0)) * 1.8;
      const quiverY = Math.cos(t * 35 - (piece.id || 0)) * 2.1;
      const [mx, my] = uvToScreen(0, 0.46);
      const beadR = Math.max(2.0, minScale * 0.024);
      ctx.save();
      ctx.strokeStyle = '#281a12';
      ctx.lineWidth = Math.max(1.8, minScale * 0.022);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx - beadR * 2.2 + quiverX, my + quiverY);
      ctx.quadraticCurveTo(mx + quiverX * 0.5, my + beadR * 1.3 - quiverY, mx + beadR * 2.2 + quiverX, my + quiverY * 0.7);
      ctx.stroke();

      // Glossy chroma-froth droplets quivering along the sliced lip edge (zero red blood!)
      ctx.fillStyle = cj.brightHex;
      for (let k = -1; k <= 1; k += 2) {
        const pulse = 0.7 + 0.3 * Math.sin(t * 9.5 + k * 2.1);
        ctx.beginPath();
        ctx.arc(mx + k * beadR * 1.4 + quiverX * 0.6, my + beadR * 0.8 + quiverY * 0.5, beadR * 0.72 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  /* =========================================================================
   * 2. CAGE-BASED LATTICE DEFORMATION (FFD) + MOBILE-SAFE PBD SOFT-BODY
   * ========================================================================= */

  // Precomputed binomial coefficients for Bernstein degrees 0..6
  const BINOM = [
    [1],
    [1, 1],
    [1, 2, 1],
    [1, 3, 3, 1],
    [1, 4, 6, 4, 1],
    [1, 5, 10, 10, 5, 1],
    [1, 6, 15, 20, 15, 6, 1]
  ];

  function bernsteinWeights(t, deg, out) {
    const c = BINOM[deg] || BINOM[3];
    const omt = 1 - t;
    for (let i = 0; i <= deg; i++) {
      out[i] = c[i] * Math.pow(t, i) * Math.pow(omt, deg - i);
    }
    return out;
  }

  // Reusable scratch buffers to keep evaluateFfdPoint zero-allocation
  const _wu = new Float64Array(8);
  const _wv = new Float64Array(8);

  function createFfdCage(poly, cols = CONFIG.FFD_COLS, rows = CONFIG.FFD_ROWS, stiffness = 1.0) {
    const c = clamp(Math.round(cols || CONFIG.FFD_COLS), 1, 6);
    const r = clamp(Math.round(rows || CONFIG.FFD_ROWS), 1, 6);
    const rawB = polyBounds(poly || [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]);
    const padX = Math.max(CONFIG.FFD_BOUNDS_PAD, rawB.w * 0.02);
    const padY = Math.max(CONFIG.FFD_BOUNDS_PAD, rawB.h * 0.02);
    const bounds = {
      minX: rawB.minX - padX,
      maxX: rawB.maxX + padX,
      minY: rawB.minY - padY,
      maxY: rawB.maxY + padY,
      w: Math.max(0.08, rawB.w + padX * 2),
      h: Math.max(0.08, rawB.h + padY * 2)
    };
    const nx = c + 1;
    const ny = r + 1;
    const restPts = [];
    const plasticPts = [];
    const curPts = [];
    const velPts = [];
    for (let j = 0; j < ny; j++) {
      const v = j / r;
      const z = bounds.minY + v * bounds.h;
      for (let i = 0; i < nx; i++) {
        const u = i / c;
        const x = bounds.minX + u * bounds.w;
        restPts.push([x, z]);
        plasticPts.push([0, 0]);
        curPts.push([x, z]);
        velPts.push([0, 0]);
      }
    }
    return {
      cols: c,
      rows: r,
      nx,
      ny,
      bounds,
      restPts,
      plasticPts,
      curPts,
      velPts,
      stiffness: clamp(stiffness, CONFIG.MIN_SOFT_STIFFNESS, CONFIG.MAX_SOFT_STIFFNESS),
      active: false,
      maxDisp: 0
    };
  }

  function evaluateFfdUV(cage, u, v, usePlasticOnly = false) {
    if (!cage || !cage.curPts) return [0, 0];
    const cu = clamp(u, 0, 1);
    const cv = clamp(v, 0, 1);
    const cols = cage.cols, rows = cage.rows, nx = cage.nx;
    bernsteinWeights(cu, cols, _wu);
    bernsteinWeights(cv, rows, _wv);
    let sx = 0, sz = 0;
    const src = usePlasticOnly ? cage.plasticPts : cage.curPts;
    for (let j = 0; j <= rows; j++) {
      const wj = _wv[j];
      const rowOff = j * nx;
      for (let i = 0; i <= cols; i++) {
        const w = _wu[i] * wj;
        const p = src[rowOff + i];
        sx += p[0] * w;
        sz += p[1] * w;
      }
    }
    return [sx, sz];
  }

  /* Smooth Bernstein lattice interpolation mapping any rest-space (x, z) through curPts */
  function evaluateFfdPoint(cage, x, z) {
    if (!cage || !cage.curPts || !cage.restPts) return [x, z];
    const b = cage.bounds;
    const u = clamp((x - b.minX) / b.w, 0, 1);
    const v = clamp((z - b.minY) / b.h, 0, 1);
    const cols = cage.cols, rows = cage.rows, nx = cage.nx;
    bernsteinWeights(u, cols, _wu);
    bernsteinWeights(v, rows, _wv);
    let dx = 0, dz = 0;
    const cur = cage.curPts;
    const rest = cage.restPts;
    for (let j = 0; j <= rows; j++) {
      const wj = _wv[j];
      const rowOff = j * nx;
      for (let i = 0; i <= cols; i++) {
        const w = _wu[i] * wj;
        const idx = rowOff + i;
        dx += (cur[idx][0] - rest[idx][0]) * w;
        dz += (cur[idx][1] - rest[idx][1]) * w;
      }
    }
    return [x + dx, z + dz];
  }

  function deformPolygonWithFfd(basePoly, cage, dentOffsets) {
    if (!Array.isArray(basePoly) || basePoly.length < 3) return [];
    const n = basePoly.length;
    const b = cage ? cage.bounds : polyBounds(basePoly);
    const cen = polyCentroid(basePoly);
    const maxDent = Math.max(0.06, Math.min(b.w, b.h) * CONFIG.MAX_PLASTIC_RATIO);
    const out = new Array(n);

    for (let i = 0; i < n; i++) {
      const bx = basePoly[i][0];
      const bz = basePoly[i][1];
      const ffdPt = cage ? evaluateFfdPoint(cage, bx, bz) : [bx, bz];
      let fx = ffdPt[0], fz = ffdPt[1];
      if (dentOffsets && dentOffsets[i]) {
        const ddx = dentOffsets[i][0], ddz = dentOffsets[i][1];
        const dm = Math.hypot(ddx, ddz);
        const cap = maxDent * 0.85;
        const s = dm > cap ? (cap / dm) : 1;
        fx += ddx * s;
        fz += ddz * s;
      }
      // Anti-inversion radial clamp: never allow a deformed vertex to cross past centroid!
      const rx = bx - cen[0], rz = bz - cen[1];
      const rLen = Math.hypot(rx, rz);
      if (rLen > 1e-4) {
        const vx = fx - cen[0], vz = fz - cen[1];
        const dot = (vx * rx + vz * rz) / rLen;
        const minRad = rLen * 0.24;
        if (dot < minRad) {
          const push = minRad - dot;
          fx += (rx / rLen) * push;
          fz += (rz / rLen) * push;
        }
      }
      out[i] = [fx, fz];
    }

    // Gentle 1-pass anti-spike guard on acute inward spikes
    const safe = new Array(n);
    for (let i = 0; i < n; i++) {
      const prev = out[(i + n - 1) % n];
      const cur = out[i];
      const next = out[(i + 1) % n];
      const e1x = prev[0] - cur[0], e1z = prev[1] - cur[1];
      const e2x = next[0] - cur[0], e2z = next[1] - cur[1];
      const l1 = Math.hypot(e1x, e1z), l2 = Math.hypot(e2x, e2z);
      if (l1 > 1e-5 && l2 > 1e-5) {
        const cosA = (e1x * e2x + e1z * e2z) / (l1 * l2);
        if (cosA > 0.92) {
          safe[i] = [cur[0] * 0.5 + (prev[0] + next[0]) * 0.25, cur[1] * 0.5 + (prev[1] + next[1]) * 0.25];
          continue;
        }
      }
      safe[i] = cur;
    }
    return safe;
  }

  function applyFfdImpulse(cage, localX, localZ, dirX, dirZ, force, opts = {}) {
    if (!cage || !cage.curPts) return { plasticBaked: false, maxPlastic: 0, stiffness: 1 };
    const b = cage.bounds;
    const minSpan = Math.min(b.w, b.h);
    const radius = opts.radius !== undefined ? opts.radius : Math.max(0.55, minSpan * 0.82);
    const yieldThreshold = opts.yieldThreshold !== undefined ? opts.yieldThreshold : CONFIG.YIELD_THRESHOLD;
    const maxPlastic = Math.max(0.06, minSpan * CONFIG.MAX_PLASTIC_RATIO);
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minY + b.maxY) * 0.5;

    const dLen = Math.hypot(dirX || 0, dirZ || 0);
    const ux = dLen > 1e-4 ? dirX / dLen : 0;
    const uz = dLen > 1e-4 ? dirZ / dLen : 0;
    const f = Math.max(0, force || 0);
    const plasticExcess = Math.max(0, f - yieldThreshold);

    let plasticBaked = false;
    let bestPlastic = 0;

    if (opts.isBlunt) {
      const mult = (BEM.Phase2Contract && BEM.Phase2Contract.TUNABLES.BLUNT_STIFFNESS_MULT) || CONFIG.BLUNT_STIFFNESS_MULT;
      const minS = (BEM.Phase2Contract && BEM.Phase2Contract.TUNABLES.MIN_SOFT_STIFFNESS) || CONFIG.MIN_SOFT_STIFFNESS;
      cage.stiffness = Math.max(minS, cage.stiffness * mult);
    }

    const velGain = 4.6 / Math.sqrt(Math.max(0.2, cage.stiffness));
    for (let i = 0; i < cage.curPts.length; i++) {
      const cp = cage.curPts[i];
      const dist = Math.hypot(cp[0] - localX, cp[1] - localZ);
      if (dist > radius) continue;
      const w = Math.pow(1 - dist / radius, 1.4);

      const toCx = cx - cp[0], toCz = cz - cp[1];
      const toLen = Math.hypot(toCx, toCz) || 1;
      const inX = toCx / toLen, inZ = toCz / toLen;
      const px = dLen > 1e-4 ? (ux * 0.55 + inX * 0.45) : inX;
      const pz = dLen > 1e-4 ? (uz * 0.55 + inZ * 0.45) : inZ;
      const pn = Math.hypot(px, pz) || 1;
      const nx = px / pn, nz = pz / pn;

      // Elastic PBD velocity impulse
      const vMag = Math.min(8.5, f * velGain * w);
      cage.velPts[i][0] += nx * vMag;
      cage.velPts[i][1] += nz * vMag;

      // Immediate small elastic displacement so impact is visible on frame 0
      const kick = Math.min(maxPlastic * 0.35, f * 0.08 * w);
      cp[0] += nx * kick;
      cp[1] += nz * kick;

      // Permanent plastic deformation baked into plasticPts above yieldThreshold
      if (plasticExcess > 0) {
        const addMag = plasticExcess * 0.28 * w;
        const pl = cage.plasticPts[i];
        let candX = pl[0] + nx * addMag;
        let candZ = pl[1] + nz * addMag;
        const mag = Math.hypot(candX, candZ);
        if (mag > maxPlastic) {
          const sc = maxPlastic / mag;
          candX *= sc;
          candZ *= sc;
        }
        pl[0] = candX;
        pl[1] = candZ;
        cp[0] = cage.restPts[i][0] + pl[0] + nx * kick * 0.5;
        cp[1] = cage.restPts[i][1] + pl[1] + nz * kick * 0.5;
        bestPlastic = Math.max(bestPlastic, Math.hypot(pl[0], pl[1]));
        if (addMag > 0.004) plasticBaked = true;
      }
    }

    // Optional sync to legacy PolyCut dentOffsets[] if caller passed piece.deform or dentOffsets
    if (plasticBaked && opts.deform && BEM.PolyCut && BEM.PolyCut.applyPlasticImpact) {
      BEM.PolyCut.applyPlasticImpact(opts.deform, localX, localZ, dirX || 0, dirZ || 0, f, radius, yieldThreshold);
    } else if (plasticBaked && Array.isArray(opts.dentOffsets) && Array.isArray(opts.basePoly)) {
      const len = Math.min(opts.dentOffsets.length, opts.basePoly.length);
      for (let i = 0; i < len; i++) {
        const bp = opts.basePoly[i];
        const u = clamp((bp[0] - b.minX) / b.w, 0, 1);
        const v = clamp((bp[1] - b.minY) / b.h, 0, 1);
        const plDisp = evaluateFfdUV(cage, u, v, true);
        opts.dentOffsets[i][0] = plDisp[0];
        opts.dentOffsets[i][1] = plDisp[1];
      }
    }

    cage.active = true;
    return { plasticBaked, maxPlastic: bestPlastic, stiffness: cage.stiffness };
  }

  /* Volume-preserving Hold-to-Squeeze: inward pinch at waist + outward bulge at flanks */
  function applyFfdSqueeze(cage, intensity, bakePlastic = false) {
    if (!cage || !cage.curPts) return;
    const amt = clamp(intensity || 0, 0, 1);
    const b = cage.bounds;
    const minSpan = Math.min(b.w, b.h);
    const maxPlastic = Math.max(0.06, minSpan * CONFIG.MAX_PLASTIC_RATIO);
    const pinchK = 0.24 * amt;
    // Exact area-preserving counterpart: (1 - pinchK) * (1 + bulgeK) = 1
    const bulgeK = pinchK / Math.max(0.45, 1 - pinchK);

    for (let j = 0; j < cage.ny; j++) {
      const v = j / cage.rows;
      const sv = v * 2 - 1; // -1..+1
      const waistMask = 1 - 0.55 * sv * sv; // strongest inward pinch at waist (sv = 0)
      for (let i = 0; i < cage.nx; i++) {
        const u = i / cage.cols;
        const su = u * 2 - 1;
        const idx = j * cage.nx + i;
        const rx = cage.restPts[idx][0];
        const rz = cage.restPts[idx][1];
        const pl = cage.plasticPts[idx];

        const dx = -su * (b.w * 0.5) * pinchK * waistMask;
        const dz = sv * (b.h * 0.5) * bulgeK * (0.65 + 0.35 * (1 - su * su));

        cage.curPts[idx][0] = rx + pl[0] + dx;
        cage.curPts[idx][1] = rz + pl[1] + dz;

        if (bakePlastic && amt >= CONFIG.SQUEEZE_BAKE_THRESHOLD) {
          let nx = pl[0] + dx * 0.16;
          let nz = pl[1] + dz * 0.16;
          const mag = Math.hypot(nx, nz);
          if (mag > maxPlastic) {
            const sc = maxPlastic / mag;
            nx *= sc; nz *= sc;
          }
          pl[0] = nx;
          pl[1] = nz;
        }
      }
    }
    cage.active = true;
  }

  /* Mobile-safe fast PBD Shape-Matching relaxation (zero per-frame allocations) */
  function stepPbdSoftBody(cage, dt, traumaLevel = 0) {
    if (!cage || !cage.curPts) return { active: false, maxDisp: 0 };
    if (!cage.active) return { active: false, maxDisp: 0 };

    const totalDt = clamp(dt || 0, 0, 0.05);
    if (totalDt <= 0) return { active: cage.active, maxDisp: cage.maxDisp || 0 };

    const T = getTraumaThresholds();
    const limpMult = (traumaLevel || 0) >= T.dissociatedMin ? 0.58 : 1.0;
    const effStiff = Math.max(0.12, cage.stiffness * limpMult);

    const kSpring = 38 + effStiff * 120;
    const damping = 5.2 + effStiff * 7.6;
    const substeps = totalDt > 0.02 ? 2 : 1;
    const h = totalDt / substeps;
    const dampFactor = Math.exp(-damping * h);

    const cur = cage.curPts;
    const rest = cage.restPts;
    const pl = cage.plasticPts;
    const vel = cage.velPts;
    const nx = cage.nx, ny = cage.ny, count = cur.length;
    const b = cage.bounds;
    const maxElastic = Math.max(0.1, Math.min(b.w, b.h) * 0.45);

    let maxDisp = 0;
    let maxVel = 0;

    for (let step = 0; step < substeps; step++) {
      maxDisp = 0;
      maxVel = 0;

      // 1. Shape-matching spring pull toward restPts + plasticPts
      for (let i = 0; i < count; i++) {
        const tx = rest[i][0] + pl[i][0];
        const tz = rest[i][1] + pl[i][1];
        const dx = cur[i][0] - tx;
        const dz = cur[i][1] - tz;

        vel[i][0] = (vel[i][0] - kSpring * dx * h) * dampFactor;
        vel[i][1] = (vel[i][1] - kSpring * dz * h) * dampFactor;

        let nxPos = cur[i][0] + vel[i][0] * h;
        let nzPos = cur[i][1] + vel[i][1] * h;

        // Bound elastic excursion to prevent lattice fold-over
        const ex = nxPos - tx, ez = nzPos - tz;
        const eMag = Math.hypot(ex, ez);
        if (eMag > maxElastic) {
          const sc = maxElastic / eMag;
          nxPos = tx + ex * sc;
          nzPos = tz + ez * sc;
          vel[i][0] *= 0.5;
          vel[i][1] *= 0.5;
        }
        cur[i][0] = nxPos;
        cur[i][1] = nzPos;
      }

      // 2. PBD neighbor-coherence relaxation (keeps lattice smooth with zero spikes)
      const alpha = CONFIG.PBD_SHAPE_MATCH_ALPHA * effStiff;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const idx = j * nx + i;
          const tx = rest[idx][0] + pl[idx][0];
          const tz = rest[idx][1] + pl[idx][1];
          let sumEx = 0, sumEz = 0, deg = 0;
          if (i > 0)      { const k = idx - 1;  sumEx += cur[k][0] - (rest[k][0] + pl[k][0]); sumEz += cur[k][1] - (rest[k][1] + pl[k][1]); deg++; }
          if (i < nx - 1) { const k = idx + 1;  sumEx += cur[k][0] - (rest[k][0] + pl[k][0]); sumEz += cur[k][1] - (rest[k][1] + pl[k][1]); deg++; }
          if (j > 0)      { const k = idx - nx; sumEx += cur[k][0] - (rest[k][0] + pl[k][0]); sumEz += cur[k][1] - (rest[k][1] + pl[k][1]); deg++; }
          if (j < ny - 1) { const k = idx + nx; sumEx += cur[k][0] - (rest[k][0] + pl[k][0]); sumEz += cur[k][1] - (rest[k][1] + pl[k][1]); deg++; }
          if (deg > 0) {
            const avgEx = sumEx / deg, avgEz = sumEz / deg;
            const curEx = cur[idx][0] - tx, curEz = cur[idx][1] - tz;
            cur[idx][0] = tx + curEx + (avgEx - curEx) * alpha;
            cur[idx][1] = tz + curEz + (avgEz - curEz) * alpha;
          }
          const disp = Math.hypot(cur[idx][0] - tx, cur[idx][1] - tz);
          const spd = Math.hypot(vel[idx][0], vel[idx][1]);
          if (disp > maxDisp) maxDisp = disp;
          if (spd > maxVel) maxVel = spd;
        }
      }
    }

    if (maxDisp < CONFIG.PBD_SLEEP_DISP && maxVel < CONFIG.PBD_SLEEP_VEL) {
      for (let i = 0; i < count; i++) {
        cur[i][0] = rest[i][0] + pl[i][0];
        cur[i][1] = rest[i][1] + pl[i][1];
        vel[i][0] = 0;
        vel[i][1] = 0;
      }
      cage.active = false;
      cage.maxDisp = 0;
      return { active: false, maxDisp: 0 };
    }

    cage.maxDisp = maxDisp;
    return { active: true, maxDisp };
  }

  /* Project parent plastic deformation smoothly onto a freshly cut child's new FFD cage */
  function inheritFfdCage(parentCage, childPoly, centroidShift) {
    const cols = parentCage ? parentCage.cols : CONFIG.FFD_COLS;
    const rows = parentCage ? parentCage.rows : CONFIG.FFD_ROWS;
    const stiff = parentCage ? parentCage.stiffness : 1.0;
    const childCage = createFfdCage(childPoly, cols, rows, stiff);
    if (!parentCage || !parentCage.plasticPts) return childCage;

    const cx = centroidShift ? centroidShift[0] : 0;
    const cz = centroidShift ? centroidShift[1] : 0;
    const pb = parentCage.bounds;
    const cb = childCage.bounds;
    const childMaxPl = Math.max(0.05, Math.min(cb.w, cb.h) * CONFIG.MAX_PLASTIC_RATIO);

    let hasMotion = false;
    for (let i = 0; i < childCage.restPts.length; i++) {
      const px = childCage.restPts[i][0] + cx;
      const pz = childCage.restPts[i][1] + cz;
      const u = clamp((px - pb.minX) / pb.w, 0, 1);
      const v = clamp((pz - pb.minY) / pb.h, 0, 1);

      const pl = evaluateFfdUV(parentCage, u, v, true);
      let dx = pl[0], dz = pl[1];
      const mag = Math.hypot(dx, dz);
      if (mag > childMaxPl) {
        const sc = childMaxPl / mag;
        dx *= sc; dz *= sc;
      }
      childCage.plasticPts[i][0] = dx;
      childCage.plasticPts[i][1] = dz;
      childCage.curPts[i][0] = childCage.restPts[i][0] + dx;
      childCage.curPts[i][1] = childCage.restPts[i][1] + dz;

      // Inherit gentle residual velocity if parent was actively wobbling
      if (parentCage.active && parentCage.velPts) {
        const gx = clamp(Math.round(u * parentCage.cols), 0, parentCage.cols);
        const gz = clamp(Math.round(v * parentCage.rows), 0, parentCage.rows);
        const pVel = parentCage.velPts[gz * parentCage.nx + gx];
        childCage.velPts[i][0] = pVel[0] * 0.45;
        childCage.velPts[i][1] = pVel[1] * 0.45;
        if (Math.abs(pVel[0]) + Math.abs(pVel[1]) > 0.02) hasMotion = true;
      }
    }
    childCage.active = hasMotion;
    return childCage;
  }

  /* =========================================================================
   * 3. OBJECT-SPACE 3D SURFACE STAMPING
   * ========================================================================= */

  let _nextStampId = 1;

  function ensureTraumaDecals(piece) {
    if (!piece.traumaDecals) {
      piece.traumaDecals = { bruises: [], scoreLines: [], fissures: [], waffleMarks: [], scorches: [] };
    } else {
      if (!piece.traumaDecals.bruises) piece.traumaDecals.bruises = [];
      if (!piece.traumaDecals.scoreLines) piece.traumaDecals.scoreLines = [];
      if (!piece.traumaDecals.fissures) piece.traumaDecals.fissures = [];
      if (!piece.traumaDecals.waffleMarks) piece.traumaDecals.waffleMarks = [];
      if (!piece.traumaDecals.scorches) piece.traumaDecals.scorches = [];
    }
    if (!piece.surfaceStamps) piece.surfaceStamps = [];
    return piece.traumaDecals;
  }

  function resolveStampPosition(stamp, cage) {
    if (!stamp) return { x: 0, z: 0 };
    if (cage && typeof stamp.u === 'number' && typeof stamp.v === 'number') {
      const p = evaluateFfdUV(cage, stamp.u, stamp.v, false);
      const res = { x: p[0], z: p[1] };
      if (typeof stamp.u1 === 'number' && typeof stamp.u2 === 'number') {
        const p1 = evaluateFfdUV(cage, stamp.u1, stamp.v1, false);
        const p2 = evaluateFfdUV(cage, stamp.u2, stamp.v2, false);
        res.x1 = p1[0]; res.z1 = p1[1];
        res.x2 = p2[0]; res.z2 = p2[1];
      }
      return res;
    }
    const res = { x: stamp.localX || stamp.x || 0, z: stamp.localZ || stamp.z || 0 };
    if (stamp.x1 !== undefined) {
      res.x1 = stamp.x1; res.z1 = stamp.z1;
      res.x2 = stamp.x2; res.z2 = stamp.z2;
    }
    return res;
  }

  function stampSurfaceTrauma(piece, kind, localX, localZ, opts = {}) {
    if (!piece) return null;
    const validKind = (kind === 'bruise' || kind === 'score' || kind === 'waffle' || kind === 'scorch' || kind === 'fissure')
      ? kind
      : 'bruise';

    const decals = ensureTraumaDecals(piece);
    const poly = piece.basePoly || piece.poly || piece.polygon || [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const b = piece.ffdCage ? piece.ffdCage.bounds : polyBounds(poly);
    const u = clamp(((localX || 0) - b.minX) / Math.max(1e-5, b.w), 0, 1);
    const v = clamp(((localZ || 0) - b.minY) / Math.max(1e-5, b.h), 0, 1);

    const baseHex = getPieceBaseHex(piece, opts.baseColor);
    const cj = getChroma(baseHex);
    const intensity = clamp(opts.intensity !== undefined ? opts.intensity : 0.85, 0.1, 1.0);
    const radius = opts.radius !== undefined ? opts.radius : (validKind === 'waffle' ? 0.36 : validKind === 'scorch' ? 0.26 : 0.28);
    const angle = opts.angle !== undefined ? opts.angle : ((_nextStampId * 1.618) % (Math.PI * 2));

    let stampColor = getBruiseColor(baseHex, 0.78 * intensity);
    if (validKind === 'fissure') stampColor = cj.fissureHex;
    else if (validKind === 'scorch') stampColor = '#2e1e14';
    else if (validKind === 'score') stampColor = cj.juiceHex;

    const stamp = {
      id: _nextStampId++,
      kind: validKind,
      u,
      v,
      localX: localX || 0,
      localZ: localZ || 0,
      r: radius,
      len: opts.len || 0.34,
      intensity,
      angle,
      color: stampColor,
      juiceColor: cj.juiceHex,
      brightColor: cj.brightHex,
      beadPhase: opts.beadPhase !== undefined ? opts.beadPhase : (_nextStampId * 0.91)
    };

    if (validKind === 'score') {
      const x1 = opts.x1 !== undefined ? opts.x1 : (localX - 0.18);
      const z1 = opts.z1 !== undefined ? opts.z1 : (localZ - 0.06);
      const x2 = opts.x2 !== undefined ? opts.x2 : (localX + 0.18);
      const z2 = opts.z2 !== undefined ? opts.z2 : (localZ + 0.06);
      stamp.x1 = x1; stamp.z1 = z1;
      stamp.x2 = x2; stamp.z2 = z2;
      stamp.u1 = clamp((x1 - b.minX) / Math.max(1e-5, b.w), 0, 1);
      stamp.v1 = clamp((z1 - b.minY) / Math.max(1e-5, b.h), 0, 1);
      stamp.u2 = clamp((x2 - b.minX) / Math.max(1e-5, b.w), 0, 1);
      stamp.v2 = clamp((z2 - b.minY) / Math.max(1e-5, b.h), 0, 1);
      stamp.localX = (x1 + x2) * 0.5;
      stamp.localZ = (z1 + z2) * 0.5;
      stamp.u = (stamp.u1 + stamp.u2) * 0.5;
      stamp.v = (stamp.v1 + stamp.v2) * 0.5;
    }

    piece.surfaceStamps.push(stamp);
    if (piece.surfaceStamps.length > CONFIG.MAX_STAMPS) piece.surfaceStamps.shift();

    // Mirror into piece.traumaDecals so existing faces.js TopCap renderer paints them immediately!
    const pos = resolveStampPosition(stamp, piece.ffdCage);
    if (validKind === 'bruise') {
      const entry = { x: pos.x, z: pos.z, u: stamp.u, v: stamp.v, r: radius, intensity, angle, color: stampColor, _stampId: stamp.id };
      decals.bruises.push(entry);
      if (decals.bruises.length > CONFIG.MAX_BRUISES) decals.bruises.shift();
      stamp._decalRef = entry;
    } else if (validKind === 'score') {
      const entry = {
        x1: pos.x1, z1: pos.z1, x2: pos.x2, z2: pos.z2,
        u1: stamp.u1, v1: stamp.v1, u2: stamp.u2, v2: stamp.v2,
        beadPhase: stamp.beadPhase, color: stampColor, _stampId: stamp.id
      };
      decals.scoreLines.push(entry);
      if (decals.scoreLines.length > CONFIG.MAX_SCORES) decals.scoreLines.shift();
      stamp._decalRef = entry;
    } else if (validKind === 'waffle') {
      const entry = { x: pos.x, z: pos.z, u: stamp.u, v: stamp.v, r: radius, intensity, color: stampColor, _stampId: stamp.id };
      decals.waffleMarks.push(entry);
      if (decals.waffleMarks.length > CONFIG.MAX_WAFFLES) decals.waffleMarks.shift();
      stamp._decalRef = entry;
    } else if (validKind === 'fissure') {
      const entry = { x: pos.x, z: pos.z, u: stamp.u, v: stamp.v, len: stamp.len, angle, intensity, color: stampColor, _stampId: stamp.id };
      decals.fissures.push(entry);
      if (decals.fissures.length > CONFIG.MAX_FISSURES) decals.fissures.shift();
      stamp._decalRef = entry;
    } else if (validKind === 'scorch') {
      const entry = { x: pos.x, z: pos.z, u: stamp.u, v: stamp.v, r: radius, intensity, angle, color: stampColor, _stampId: stamp.id };
      decals.scorches.push(entry);
      if (decals.scorches.length > CONFIG.MAX_SCORCHES) decals.scorches.shift();
      stamp._decalRef = entry;
    }

    piece.topCapDirty = true;
    return stamp;
  }

  /* Update mirrored traumaDecals positions whenever the FFD cage deforms */
  function syncDecalsFromCage(piece) {
    if (!piece || !piece.ffdCage || !Array.isArray(piece.surfaceStamps)) return;
    for (let i = 0; i < piece.surfaceStamps.length; i++) {
      const st = piece.surfaceStamps[i];
      const ref = st._decalRef;
      if (!ref) continue;
      const p = resolveStampPosition(st, piece.ffdCage);
      if (st.kind === 'score') {
        ref.x1 = p.x1; ref.z1 = p.z1;
        ref.x2 = p.x2; ref.z2 = p.z2;
      } else {
        ref.x = p.x; ref.z = p.z;
      }
    }
  }

  /* Inherit object-space stamps cleanly across a cut onto a child piece */
  function inheritSurfaceStamps(parentPiece, childPiece, centroidShift) {
    if (!parentPiece || !childPiece) return [];
    ensureTraumaDecals(childPiece);
    const stamps = parentPiece.surfaceStamps || [];
    if (!stamps.length) return childPiece.surfaceStamps;

    const cx = centroidShift ? centroidShift[0] : 0;
    const cz = centroidShift ? centroidShift[1] : 0;
    const childPoly = childPiece.basePoly || childPiece.poly || childPiece.polygon;
    const cb = childPiece.ffdCage ? childPiece.ffdCage.bounds : polyBounds(childPoly);
    const pad = 0.25;

    for (let i = 0; i < stamps.length; i++) {
      const st = stamps[i];
      const p = resolveStampPosition(st, parentPiece.ffdCage);
      const nx = p.x - cx, nz = p.z - cz;
      if (nx < cb.minX - pad || nx > cb.maxX + pad || nz < cb.minY - pad || nz > cb.maxY + pad) continue;
      const opts = {
        radius: st.r,
        len: st.len,
        intensity: st.intensity,
        angle: st.angle,
        beadPhase: st.beadPhase
      };
      if (st.kind === 'score' && p.x1 !== undefined) {
        opts.x1 = p.x1 - cx; opts.z1 = p.z1 - cz;
        opts.x2 = p.x2 - cx; opts.z2 = p.z2 - cz;
      }
      stampSurfaceTrauma(childPiece, st.kind, nx, nz, opts);
    }
    return childPiece.surfaceStamps;
  }

  /* =========================================================================
   * 4. DIRECT TOOL-FREE HAND ABUSE & 4-TIER PERSISTENT TRAUMA CONTROLLER
   * ========================================================================= */

  function createHandAbuseController(opts = {}) {
    const getBus = () => opts.audioBus || BEM.AudioBus || global.AudioBus || null;

    function emitBus(eventName, piece, overrides = {}) {
      const bus = getBus();
      if (!bus || typeof bus.emit !== 'function') return null;
      const payload = typeof bus.payloadFromPiece === 'function'
        ? bus.payloadFromPiece(piece, overrides)
        : Object.assign({
            blockId: piece ? piece.id : null,
            room: piece && piece.body ? 'kitchen' : 'puzzle',
            traumaLevel: piece ? (piece.traumaLevel || 0) : 0,
            hasMouth: piece ? (piece.hasMouth !== false) : true,
            isMouthBisected: !!(piece && piece.isMouthBisected)
          }, overrides);
      return bus.emit(eventName, payload);
    }

    function ensureCage(piece) {
      if (!piece.ffdCage) {
        const poly = piece.basePoly || piece.poly || piece.polygon || [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
        piece.ffdCage = createFfdCage(poly, CONFIG.FFD_COLS, CONFIG.FFD_ROWS, 1.0);
      }
      return piece.ffdCage;
    }

    function addPieceTrauma(piece, delta, world) {
      if (world && typeof world.addTrauma === 'function') {
        return world.addTrauma(piece, delta);
      }
      piece.traumaLevel = clamp((piece.traumaLevel || 0) + delta, 0, 1);
      piece.traumaTier = resolveTraumaTier(piece.traumaLevel);
      return piece.traumaLevel;
    }

    function syncDeformedGeometry(piece) {
      if (!piece || !piece.ffdCage) return;
      const base = (piece.deform && piece.deform.basePoly) || piece.basePoly || piece.poly || piece.polygon;
      if (base && base.length >= 3) {
        piece.deformedPoly = deformPolygonWithFfd(base, piece.ffdCage, piece.dentOffsets);
      }
      syncDecalsFromCage(piece);
      if (BEM.Phase2Contract && BEM.Phase2Contract.syncEntitySchema) {
        BEM.Phase2Contract.syncEntitySchema(piece);
      }
      if (typeof opts.onGeometryDirty === 'function') opts.onGeometryDirty(piece);
    }

    /* 4.1 Kinetic Slam: permanent edge dent + sub-surface bruise + trauma + BLOCK_SLAM + VOCAL_SLAM_GRUNT */
    function processKineticSlam(piece, speed, nx, nz, world) {
      if (!piece) return null;
      const cage = ensureCage(piece);
      const T = getTraumaThresholds();
      const slamThresh = (BEM.CONFIG && BEM.CONFIG.PHYSICS && BEM.CONFIG.PHYSICS.slamThreshold) || CONFIG.SLAM_THRESHOLD;
      const spd = Math.abs(speed || 0);
      // Supports both world velocity units (~6..24) and pre-normalized slam forces (~0.5..2.0)
      const force = spd >= 2.2 ? clamp(spd / slamThresh, 0.35, 2.2) : clamp(spd, 0.35, 2.2);
      const intensity = clamp(force * 0.78, 0.25, 1.6);

      const b = cage.bounds;
      const len = Math.hypot(nx || 0, nz || 0) || 1;
      const ux = (nx || 0) / len, uz = (nz || 1) / len;
      // Impact hits the leading edge facing -u, pushing inward along +u
      const hitX = (b.minX + b.maxX) * 0.5 - ux * b.w * 0.44;
      const hitZ = (b.minY + b.maxY) * 0.5 - uz * b.h * 0.44;

      const imp = applyFfdImpulse(cage, hitX, hitZ, ux, uz, force, {
        yieldThreshold: CONFIG.YIELD_THRESHOLD,
        deform: piece.deform,
        basePoly: piece.basePoly || piece.poly,
        dentOffsets: piece.dentOffsets
      });

      stampSurfaceTrauma(piece, 'bruise', hitX, hitZ, {
        radius: 0.24 + intensity * 0.14,
        intensity: clamp(0.55 + intensity * 0.35, 0.4, 1.0)
      });

      addPieceTrauma(piece, T.slamDelta * clamp(intensity, 0.5, 1.5), world);
      if (world && world.stats) world.stats.slams = (world.stats.slams || 0) + 1;

      syncDeformedGeometry(piece);
      emitBus('BLOCK_SLAM', piece, { intensity });
      emitBus('VOCAL_SLAM_GRUNT', piece, { intensity: clamp(intensity, 0.4, 1.4) });

      return {
        dented: imp.plasticBaked,
        maxPlastic: imp.maxPlastic,
        intensity,
        traumaLevel: piece.traumaLevel,
        traumaTier: piece.traumaTier
      };
    }

    /* 4.2 Hold-to-Squeeze Pinch: FFD waist pinch + eye bulge + BLOCK_SQUEEZE_LOOP + VOCAL_SNIP_PAIN + chroma sweat */
    function stepSqueezePinch(piece, dt, holdDur, world) {
      if (!piece) return null;
      const sdt = clamp(dt || 0.016, 0, 0.1);
      const cage = ensureCage(piece);
      const T = getTraumaThresholds();
      const held = Math.max(0, holdDur || 0);
      const intensity = clamp((held - CONFIG.SQUEEZE_HOLD_MIN * 0.5) / 0.75, 0.08, 1.0);
      const bakeNow = held >= 0.78 && intensity >= CONFIG.SQUEEZE_BAKE_THRESHOLD;

      applyFfdSqueeze(cage, intensity, bakeNow);
      piece.squeezePress = intensity;
      addPieceTrauma(piece, T.squeezePerSec * sdt * (0.55 + intensity * 0.65), world);
      syncDeformedGeometry(piece);

      // Emit continuous squeeze loop start / intensity modulation
      piece._squeezeLoopCd = (piece._squeezeLoopCd || 0) - sdt;
      if (!piece._squeezeLoopActive || piece._squeezeLoopCd <= 0) {
        piece._squeezeLoopActive = true;
        piece._squeezeLoopCd = 0.18;
        emitBus('BLOCK_SQUEEZE_LOOP', piece, { active: true, intensity, holdDur: held });
      }

      // Throttled pain vocalization
      piece._squeezePainCd = (piece._squeezePainCd || 0) - sdt;
      if (intensity >= 0.22 && piece._squeezePainCd <= 0) {
        piece._squeezePainCd = CONFIG.SQUEEZE_PAIN_COOLDOWN;
        emitBus('VOCAL_SNIP_PAIN', piece, { intensity: clamp(0.4 + intensity * 0.7, 0.3, 1.2) });
      }

      // Sweat chroma-juice droplets under pressure
      let sweatSpawned = false;
      piece._squeezeSweatCd = (piece._squeezeSweatCd || 0) - sdt;
      if (intensity >= 0.28 && piece._squeezeSweatCd <= 0) {
        piece._squeezeSweatCd = CONFIG.SQUEEZE_SWEAT_COOLDOWN;
        sweatSpawned = true;
        const baseHex = getPieceBaseHex(piece);
        const cj = getChroma(baseHex);
        if (world) {
          const isKitchen = piece.roomLocation === 'kitchen' || !!piece.body;
          const wx = piece.body ? piece.body.x : (piece.wx || 0);
          const wz = piece.body ? piece.body.z : (piece.wz || 0);
          if (isKitchen && typeof world.addKitchenPuddle === 'function') {
            world.addKitchenPuddle(wx, wz, baseHex, 0.16 + intensity * 0.08);
          } else if (!isKitchen && typeof world.addTrayStain === 'function') {
            world.addTrayStain(wx, wz, baseHex, 0.16, 0.72);
          }
        }
        if (typeof opts.onSpawnSweat === 'function') {
          opts.onSpawnSweat(piece, cj.juiceHex, intensity);
        }
      }

      return {
        intensity,
        squeezePress: piece.squeezePress,
        traumaLevel: piece.traumaLevel,
        traumaTier: piece.traumaTier,
        sweatSpawned
      };
    }

    function stopSqueezePinch(piece, holdDur = 0) {
      if (!piece) return { bakedPlastic: false };
      let bakedPlastic = false;
      const peak = Math.max(piece.squeezePress || 0, holdDur >= 0.75 ? 0.8 : 0);
      if (piece.ffdCage && peak >= CONFIG.SQUEEZE_BAKE_THRESHOLD) {
        applyFfdSqueeze(piece.ffdCage, peak, true);
        bakedPlastic = true;
      }
      piece.squeezePress = 0;
      piece._squeezeLoopActive = false;
      piece._squeezeLoopCd = 0;
      emitBus('BLOCK_SQUEEZE_LOOP', piece, { active: false, stop: true, intensity: 0 });
      syncDeformedGeometry(piece);
      return { bakedPlastic };
    }

    /* 4.3 Aborted Score Cut: permanent shallow score line + beading chroma-juice + VOCAL_SNIP_PAIN */
    function processAbortedScore(piece, seg, toolId, world) {
      if (!piece) return null;
      const cage = ensureCage(piece);
      const T = getTraumaThresholds();
      const s = seg || { x1: -0.2, z1: -0.05, x2: 0.2, z2: 0.05 };
      const mx = (s.x1 + s.x2) * 0.5;
      const mz = (s.z1 + s.z2) * 0.5;

      const stamp = stampSurfaceTrauma(piece, 'score', mx, mz, {
        x1: s.x1, z1: s.z1, x2: s.x2, z2: s.z2,
        intensity: 0.9,
        toolId
      });

      // Light elastic flinch impulse along score
      applyFfdImpulse(cage, mx, mz, -(s.z2 - s.z1), (s.x2 - s.x1), 0.28, {
        yieldThreshold: CONFIG.YIELD_THRESHOLD * 1.4
      });

      piece.wetnessTimer = Math.max(piece.wetnessTimer || 0, 5.0);
      addPieceTrauma(piece, T.abortedCutDelta, world);
      if (world && world.stats) world.stats.abortedScores = (world.stats.abortedScores || 0) + 1;
      syncDeformedGeometry(piece);
      emitBus('VOCAL_SNIP_PAIN', piece, { intensity: 0.75, toolId: toolId || 'knife' });

      return {
        stamp,
        traumaLevel: piece.traumaLevel,
        traumaTier: piece.traumaTier
      };
    }

    /* 4.4 Blunt Slap / Tenderizer Strike: waffle + bruise + FFD stiffness *= 0.65 + BLOCK_SLAM + VOCAL_SNIP_PAIN */
    function processBluntSlap(piece, lx, lz, world, slapOpts = {}) {
      if (!piece) return null;
      const cage = ensureCage(piece);
      const T = getTraumaThresholds();
      const power = slapOpts.power !== undefined ? slapOpts.power : 0.78;
      const x = lx || 0, z = lz || 0;

      const imp = applyFfdImpulse(cage, x, z, slapOpts.dirX || 0, slapOpts.dirZ || 0, power, {
        isBlunt: true,
        yieldThreshold: CONFIG.YIELD_THRESHOLD * 0.78,
        deform: piece.deform,
        basePoly: piece.basePoly || piece.poly,
        dentOffsets: piece.dentOffsets
      });

      stampSurfaceTrauma(piece, 'waffle', x, z, { radius: 0.34, intensity: 0.85 });
      stampSurfaceTrauma(piece, 'bruise', x, z, { radius: 0.36, intensity: 0.88 });

      addPieceTrauma(piece, T.tenderizerDelta, world);
      syncDeformedGeometry(piece);
      emitBus('BLOCK_SLAM', piece, { intensity: clamp(power * 1.15, 0.4, 1.5), isBlunt: true });
      emitBus('VOCAL_SNIP_PAIN', piece, { intensity: clamp(power, 0.4, 1.3), isBlunt: true });

      return {
        stiffness: imp.stiffness,
        maxPlastic: imp.maxPlastic,
        traumaLevel: piece.traumaLevel,
        traumaTier: piece.traumaTier
      };
    }

    /* 4.5 4-Tier Persistent Psychosomatic Trauma Stepper (Kitchen AND Puzzle Tray!) */
    function stepTraumaBehaviors(piece, dt, timeSec, pointerWorld, isKitchen, world) {
      if (!piece) return null;
      const sdt = clamp(dt || 0, 0, 0.1);
      const t = timeSec || 0;
      const trauma = clamp(piece.traumaLevel || 0, 0, 1);
      const tier = resolveTraumaTier(trauma);
      piece.traumaTier = tier;

      // Step FFD soft-body if present
      let ffdState = { active: false, maxDisp: 0 };
      if (piece.ffdCage) {
        ffdState = stepPbdSoftBody(piece.ffdCage, sdt, trauma);
        if (ffdState.active) syncDeformedGeometry(piece);
      }

      // Capillary pulse rate & vertex breath scale by trauma tier
      let capillaryPulseRate = 1.25;
      let vertexBreathAmp = 0.016;
      if (tier === 'rattled') {
        capillaryPulseRate = 2.45;
        vertexBreathAmp = 0.026;
      } else if (tier === 'traumatized') {
        capillaryPulseRate = 4.15;
        vertexBreathAmp = 0.034;
      } else if (tier === 'dissociated') {
        capillaryPulseRate = 0.65;
        vertexBreathAmp = 0.007;
      }
      const phase = (piece.id || 1) * 1.73;
      const breathScale = 1 + Math.sin(t * capillaryPulseRate * Math.PI * 2 + phase) * vertexBreathAmp;

      // Rattled / Traumatized cursor flinch impulse (dissociated blocks stop flinching!)
      let flinchImpulse = [0, 0];
      if ((tier === 'rattled' || tier === 'traumatized') && pointerWorld && pointerWorld.active) {
        const px = piece.body ? piece.body.x : (piece.wx || 0);
        const pz = piece.body ? piece.body.z : (piece.wz || 0);
        const dx = px - (pointerWorld.x || 0);
        const dz = pz - (pointerWorld.z || 0);
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-4 && dist < CONFIG.FLINCH_RADIUS) {
          const prox = 1 - dist / CONFIG.FLINCH_RADIUS;
          const mult = tier === 'traumatized' ? 1.35 : 0.9;
          const mag = prox * prox * mult;
          flinchImpulse = [(dx / dist) * mag, (dz / dist) * mag];
        }
      }

      // Micro-tremor jitter (traumatized)
      let tremorOffset = [0, 0];
      if (tier === 'traumatized') {
        const amp = 0.012 + (trauma - 0.56) * 0.028;
        tremorOffset = [
          Math.sin(t * 47.0 + phase) * amp,
          Math.cos(t * 53.0 - phase) * amp
        ];
      }

      // Periodic dying nerve twitches (traumatized & dissociated — works even on Puzzle Tray!)
      let nerveTwitch = { active: false, strength: 0, dx: 0, dz: 0, rotJitter: 0 };
      if (tier === 'traumatized' || tier === 'dissociated') {
        if (typeof piece._nerveCd !== 'number') {
          piece._nerveCd = CONFIG.NERVE_TWITCH_MIN_SEC * 0.5;
        }
        piece._nerveCd -= sdt;
        if (piece._nerveActiveTimer > 0) {
          piece._nerveActiveTimer = Math.max(0, piece._nerveActiveTimer - sdt);
          const env = piece._nerveActiveTimer / 0.14;
          const str = (tier === 'dissociated' ? 0.024 : 0.016) * env;
          nerveTwitch = {
            active: true,
            strength: env,
            dx: Math.sin(t * 95 + phase) * str,
            dz: Math.cos(t * 88 - phase) * str,
            rotJitter: Math.sin(t * 110 + phase) * 0.06 * env
          };
        } else if (piece._nerveCd <= 0) {
          const span = CONFIG.NERVE_TWITCH_MAX_SEC - CONFIG.NERVE_TWITCH_MIN_SEC;
          const hash = Math.abs(Math.sin((t + 1) * 12.9898 + phase * 78.233)) % 1;
          piece._nerveCd = CONFIG.NERVE_TWITCH_MIN_SEC + hash * span;
          piece._nerveActiveTimer = 0.14;
          nerveTwitch = {
            active: true,
            strength: 1.0,
            dx: (hash - 0.5) * 0.03,
            dz: (0.5 - hash) * 0.03,
            rotJitter: (hash - 0.5) * 0.09
          };
          if (piece.ffdCage) {
            applyFfdImpulse(piece.ffdCage, 0, 0, nerveTwitch.dx * 15, nerveTwitch.dz * 15, 0.18, {
              yieldThreshold: 10.0 // pure elastic dying twitch, never bakes new dents
            });
          }
        }
      }
      piece._nerveTwitch = nerveTwitch;

      // Periodic hollow VOCAL_DISSOCIATED emission when traumaLevel >= 0.86
      let emittedDissociated = false;
      if (tier === 'dissociated') {
        if (typeof piece._dissocVocalCd !== 'number') {
          // Emit promptly on entering dissociated tier
          piece._dissocVocalCd = 0;
        } else {
          piece._dissocVocalCd -= sdt;
        }
        if (piece._dissocVocalCd <= 0) {
          const span = CONFIG.DISSOCIATED_VOCAL_MAX_SEC - CONFIG.DISSOCIATED_VOCAL_MIN_SEC;
          const hash = Math.abs(Math.sin((t + 3.1) * 9.73 + phase * 41.1)) % 1;
          piece._dissocVocalCd = CONFIG.DISSOCIATED_VOCAL_MIN_SEC + hash * span;
          emitBus('VOCAL_DISSOCIATED', piece, {
            room: isKitchen ? 'kitchen' : 'puzzle',
            intensity: 0.65
          });
          emittedDissociated = true;
        }
      }

      return {
        tier,
        traumaLevel: trauma,
        capillaryPulseRate,
        vertexBreathScale: vertexBreathAmp,
        breathScale,
        flinchImpulse,
        tremorOffset,
        nerveTwitch,
        ffdState,
        emittedDissociated
      };
    }

    return {
      processKineticSlam,
      stepSqueezePinch,
      stopSqueezePinch,
      processAbortedScore,
      processBluntSlap,
      stepTraumaBehaviors
    };
  }

  const FaceTraumaP2 = {
    CONFIG,
    // 1. 1:1 Anatomical Face-Bisection Engine
    evaluateExactAnatomy,
    bisectFaceRigExact,
    verifyAntiMitosisPair,
    syncPieceFaceFields,
    paintBisectedQuiverOverlay,
    // 2. FFD Cage & PBD Soft-Body
    createFfdCage,
    evaluateFfdPoint,
    evaluateFfdUV,
    deformPolygonWithFfd,
    applyFfdImpulse,
    applyFfdSqueeze,
    stepPbdSoftBody,
    inheritFfdCage,
    // 3. Object-Space Surface Stamping
    stampSurfaceTrauma,
    resolveStampPosition,
    syncDecalsFromCage,
    inheritSurfaceStamps,
    // 4. Direct Hand Abuse & Trauma Controller
    createHandAbuseController
  };

  BEM.FaceTraumaP2 = FaceTraumaP2;
  if (typeof module !== 'undefined' && module.exports) module.exports = FaceTraumaP2;
})(typeof window !== 'undefined' ? window : globalThis);
