/* Block Eviscerate Mobile — 2D Polygon Math, Deformable Meshes & UV-Locked Face Bisection
 * Pure math module (no Three.js dependency).
 * Implements:
 * - Concave-capable 2D line slicing with authentic jagged tear edge metadata
 * - Subdivided deformable boundary meshes (4-6 vertices/unit) with permanent dentOffsets[]
 * - Module 7 Anti-Mitosis UV-locked FaceRig inheritance (single source of facial coordinates)
 * - Trauma decal coordinate inheritance across cuts & partial/aborted-cut detection
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    EPS: 1e-6,
    MIN_POLY_AREA: 0.032,
    MIN_DICE_STEP: 0.24,
    MAX_DICE_CHUNKS: 28,
    SEGS_PER_UNIT: 5,
    YIELD_THRESHOLD: 0.32,
    MAX_DENT_RATIO: 0.34,
    JAGGED_AMP: 0.038
  };

  function signedArea(poly) {
    let a = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a * 0.5;
  }

  function ensureCCW(poly) {
    return signedArea(poly) < 0 ? poly.slice().reverse() : poly.slice();
  }

  function cleanPoly(poly, preserveSubdivisions = false) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-4) {
        out.push([p[0], p[1]]);
      }
    }
    while (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-4) {
      out.pop();
    }
    if (preserveSubdivisions) return out;
    const simp = [];
    const n = out.length;
    for (let i = 0; i < n; i++) {
      const a = out[(i + n - 1) % n], b = out[i], c = out[(i + 1) % n];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) > 1e-5) simp.push(b);
    }
    return simp.length >= 3 ? simp : out;
  }

  function polygonCentroid(poly) {
    let cx = 0, cy = 0, a = 0;
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const f = p[0] * q[1] - q[0] * p[1];
      a += f;
      cx += (p[0] + q[0]) * f;
      cy += (p[1] + q[1]) * f;
    }
    if (Math.abs(a) < 1e-7) {
      let sx = 0, sy = 0;
      for (const p of poly) { sx += p[0]; sy += p[1]; }
      return [sx / Math.max(1, n), sy / Math.max(1, n)];
    }
    return [cx / (3 * a), cy / (3 * a)];
  }

  function polygonBounds(poly) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!isFinite(minX)) return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5, w: 1, h: 1 };
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }

  function pointInPolygon(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      const hit = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi);
      if (hit) inside = !inside;
    }
    return inside;
  }

  function recenterPolygon(poly) {
    const c = polygonCentroid(poly);
    return {
      centroid: c,
      poly: poly.map(([x, y]) => [x - c[0], y - c[1]])
    };
  }

  function scalePolygon(poly, sx, sy) {
    return poly.map(([x, y]) => [x * sx, y * sy]);
  }

  function rotatePolygon(poly, angle) {
    const cs = Math.cos(angle), sn = Math.sin(angle);
    return poly.map(([x, y]) => [x * cs - y * sn, x * sn + y * cs]);
  }

  /* Module 8.1: Subdivide boundary edges so every unit edge has 4-6 deformable vertices */
  function subdividePolygon(rawPoly, segsPerUnit = CONFIG.SEGS_PER_UNIT, maxVerts = 72) {
    const poly = ensureCCW(cleanPoly(rawPoly, false));
    const n = poly.length;
    if (n < 3) return poly;
    let totalLen = 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      totalLen += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const effectiveRate = Math.min(segsPerUnit, Math.max(2, (maxVerts - n) / Math.max(0.5, totalLen)));
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const segs = Math.max(1, Math.min(8, Math.round(len * effectiveRate)));
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }

  /* Create zero-initialized vertex deformation arrays matching subdivided basePoly */
  function createDeformState(rawPoly, segsPerUnit = CONFIG.SEGS_PER_UNIT) {
    const basePoly = subdividePolygon(rawPoly, segsPerUnit);
    const dentOffsets = basePoly.map(() => [0, 0]);
    const elasticOffsets = basePoly.map(() => [0, 0]);
    return { basePoly, dentOffsets, elasticOffsets };
  }

  function computeDeformedPolygon(basePoly, dentOffsets, elasticOffsets) {
    if (!basePoly || !basePoly.length) return [];
    const out = new Array(basePoly.length);
    for (let i = 0; i < basePoly.length; i++) {
      const p = basePoly[i];
      const d = dentOffsets && dentOffsets[i] ? dentOffsets[i] : [0, 0];
      const e = elasticOffsets && elasticOffsets[i] ? elasticOffsets[i] : [0, 0];
      out[i] = [p[0] + d[0] + e[0], p[1] + d[1] + e[1]];
    }
    return out;
  }

  /* Module 8.1: Apply elastic-plastic impact displacement to boundary vertices.
   * Below yieldThreshold -> elastic bounce only.
   * Above yieldThreshold -> permanently bakes concave dent into dentOffsets[]!
   */
  function applyPlasticImpact(deform, localX, localZ, dirX, dirZ, force, radius = 0.65, yieldThreshold = CONFIG.YIELD_THRESHOLD) {
    if (!deform || !deform.basePoly || !deform.dentOffsets) return { plasticBaked: false, maxDent: 0 };
    const base = deform.basePoly;
    const dents = deform.dentOffsets;
    const elas = deform.elasticOffsets || (deform.elasticOffsets = base.map(() => [0, 0]));
    const bounds = polygonBounds(base);
    const maxAllowed = Math.max(0.08, Math.min(bounds.w, bounds.h) * CONFIG.MAX_DENT_RATIO);
    const cen = polygonCentroid(base);
    const dLen = Math.hypot(dirX, dirZ);
    const ux = dLen > 1e-4 ? dirX / dLen : 0;
    const uz = dLen > 1e-4 ? dirZ / dLen : 0;

    const plasticExcess = Math.max(0, force - yieldThreshold);
    let maxDent = 0;
    let plasticBaked = false;

    for (let i = 0; i < base.length; i++) {
      const vx = base[i][0] + dents[i][0];
      const vz = base[i][1] + dents[i][1];
      const dist = Math.hypot(vx - localX, vz - localZ);
      if (dist > radius) continue;
      const w = Math.pow(1 - dist / radius, 1.5);
      // Push direction: blend impact direction with inward vector toward centroid so dents cave inward cleanly
      const toCx = cen[0] - vx, toCz = cen[1] - vz;
      const toCLen = Math.hypot(toCx, toCz) || 1;
      const inX = toCx / toCLen, inZ = toCz / toCLen;
      const px = dLen > 1e-4 ? (ux * 0.52 + inX * 0.48) : inX;
      const pz = dLen > 1e-4 ? (uz * 0.52 + inZ * 0.48) : inZ;
      const pNorm = Math.hypot(px, pz) || 1;
      const nx = px / pNorm, nz = pz / pNorm;

      // Always inject immediate elastic ripple
      const eMag = Math.min(maxAllowed * 0.55, force * 0.16 * w);
      elas[i][0] += nx * eMag;
      elas[i][1] += nz * eMag;

      // Bake permanent plastic dent if impact exceeded yield threshold
      if (plasticExcess > 0) {
        const addMag = plasticExcess * 0.24 * w;
        const candX = dents[i][0] + nx * addMag;
        const candZ = dents[i][1] + nz * addMag;
        const curMag = Math.hypot(candX, candZ);
        if (curMag <= maxAllowed) {
          dents[i][0] = candX;
          dents[i][1] = candZ;
        } else {
          const clamp = maxAllowed / curMag;
          dents[i][0] = candX * clamp;
          dents[i][1] = candZ * clamp;
        }
        maxDent = Math.max(maxDent, Math.hypot(dents[i][0], dents[i][1]));
        if (addMag > 0.008) plasticBaked = true;
      }
    }
    return { plasticBaked, maxDent };
  }

  /* Tenderizer Mallet multi-point waffle plastic dent */
  function applyWaffleImpact(deform, localX, localZ, power = 0.72) {
    let any = false;
    let best = 0;
    const offsets = [[0, 0], [-0.26, -0.22], [0.26, -0.22], [-0.26, 0.22], [0.26, 0.22]];
    for (const [ox, oz] of offsets) {
      const r = applyPlasticImpact(deform, localX + ox, localZ + oz, 0, 0, power, 0.52, CONFIG.YIELD_THRESHOLD * 0.75);
      if (r.plasticBaked) any = true;
      best = Math.max(best, r.maxDent);
    }
    return { plasticBaked: any, maxDent: best };
  }

  /* Volume-preserving Hold-to-Squeeze radial pinch into elasticOffsets (and plastic if held long!) */
  function applySqueezeDeform(deform, intensity, bakePlastic = false) {
    if (!deform || !deform.basePoly) return;
    const base = deform.basePoly;
    const dents = deform.dentOffsets;
    const elas = deform.elasticOffsets;
    const b = polygonBounds(base);
    const maxR = Math.max(0.2, Math.hypot(b.w, b.h) * 0.5);
    for (let i = 0; i < base.length; i++) {
      const x = base[i][0], z = base[i][1];
      const ang = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      // Pinch along Z / waist, bulge out along X / corners for visceral squishy crush!
      const pinch = Math.cos(ang * 2);
      const disp = (pinch * 0.14 - 0.04) * intensity * (r / maxR);
      const ex = (x / (r || 1)) * disp;
      const ez = (z / (r || 1)) * disp;
      elas[i][0] = ex;
      elas[i][1] = ez;
      if (bakePlastic && intensity > 0.75) {
        dents[i][0] = Math.max(-0.22, Math.min(0.22, dents[i][0] + ex * 0.06));
        dents[i][1] = Math.max(-0.22, Math.min(0.22, dents[i][1] + ez * 0.06));
      }
    }
  }

  function relaxElasticOffsets(deform, dt, stiffness = 1.0) {
    if (!deform || !deform.elasticOffsets) return false;
    const damp = Math.exp(-dt * (5.5 + stiffness * 6.5));
    let moving = false;
    for (let i = 0; i < deform.elasticOffsets.length; i++) {
      const e = deform.elasticOffsets[i];
      e[0] *= damp;
      e[1] *= damp;
      if (Math.abs(e[0]) + Math.abs(e[1]) > 0.002) moving = true;
      else { e[0] = 0; e[1] = 0; }
    }
    return moving;
  }

  /* ---------- Module 7: 1:1 Anatomical Face-Bisection & UV-Locked Topology ---------- */

  /* Initialize EXACTLY ONE facial rig anchored in the pre-cut block's local UV space */
  function createFaceRig(poly, opts = {}) {
    const b = polygonBounds(poly);
    const cen = polygonCentroid(poly);
    // Keep face anchor guaranteed inside polygon (even for concave L / U shapes!)
    let ax = opts.originOffsetX !== undefined ? opts.originOffsetX : cen[0];
    let az = opts.originOffsetZ !== undefined ? opts.originOffsetZ : cen[1];
    if (!pointInPolygon(ax, az, poly)) {
      // Pick closest grid sample inside polygon
      let bestDist = Infinity;
      for (let gy = 0; gy <= 6; gy++) {
        for (let gx = 0; gx <= 6; gx++) {
          const sx = b.minX + (gx + 0.5) / 7 * b.w;
          const sz = b.minY + (gy + 0.5) / 7 * b.h;
          if (pointInPolygon(sx, sz, poly)) {
            const d = Math.hypot(sx - cen[0], sz - cen[1]);
            if (d < bestDist) { bestDist = d; ax = sx; az = sz; }
          }
        }
      }
    }
    const minSpan = Math.min(b.w, b.h);
    const width = opts.width || Math.max(0.56, Math.min(1.26, minSpan * 0.88));
    const height = opts.height || width * 0.75;
    const rig = {
      originOffsetX: ax,
      originOffsetZ: az,
      width,
      height,
      rot: opts.rot || 0,
      bisected: false,
      hasAnyFace: true,
      coverage: 1.0,
      hasLeftEye: true,
      hasRightEye: true,
      hasMouth: true,
      missingSideDir: null, // [dx, dz] toward severed offcut so intact face looks in shock!
      unscrewedEyes: { left: false, right: false },
      cutEdges: []          // [{ a:[x,z], b:[x,z], jagged:[[x,z],...] }]
    };
    const cov = computeFaceCoverage(poly, rig);
    Object.assign(rig, cov);
    return rig;
  }

  /* Evaluate which anatomical parts of the UV-locked face fall inside THIS polygon */
  function computeFaceCoverage(poly, faceRig) {
    if (!faceRig || !poly || poly.length < 3) {
      return { hasAnyFace: false, coverage: 0, hasLeftEye: false, hasRightEye: false, hasMouth: false, bisected: false };
    }
    const ox = faceRig.originOffsetX;
    const oz = faceRig.originOffsetZ;
    const hw = faceRig.width * 0.5;
    const hh = faceRig.height * 0.5;
    const cs = Math.cos(faceRig.rot || 0), sn = Math.sin(faceRig.rot || 0);
    const uvToLocal = (u, v) => {
      const lx = u * hw, lz = v * hh;
      return [ox + lx * cs - lz * sn, oz + lx * sn + lz * cs];
    };

    // Sample 9x7 grid inside faceBounds to determine exact coverage fraction
    let hits = 0, total = 0;
    for (let gy = -3; gy <= 3; gy++) {
      for (let gx = -4; gx <= 4; gx++) {
        total++;
        const [px, pz] = uvToLocal(gx / 4.2, gy / 3.3);
        if (pointInPolygon(px, pz, poly)) hits++;
      }
    }
    const coverage = hits / total;

    // Anatomical landmark checks matching faces.js layout (EYE_X = 52/128 = 0.406, EYE_Y = -0.125, MOUTH_Y = +0.46)
    const testLandmark = (u, v, radU, radV) => {
      const samples = [[0, 0], [-radU, 0], [radU, 0], [0, -radV], [0, radV]];
      for (const [du, dv] of samples) {
        const [px, pz] = uvToLocal(u + du, v + dv);
        if (pointInPolygon(px, pz, poly)) return true;
      }
      return false;
    };

    const hasLeftEye = testLandmark(-0.406, -0.125, 0.14, 0.18);
    const hasRightEye = testLandmark(0.406, -0.125, 0.14, 0.18);
    const hasMouth = testLandmark(0.0, 0.46, 0.22, 0.16);
    const hasAnyFace = hasLeftEye || hasRightEye || hasMouth || coverage >= 0.08;
    const bisected = hasAnyFace && (
      coverage < 0.90 ||
      hasLeftEye !== hasRightEye ||
      (!hasMouth && (hasLeftEye || hasRightEye)) ||
      (hasMouth && (!hasLeftEye || !hasRightEye))
    );

    return { hasAnyFace, coverage, hasLeftEye, hasRightEye, hasMouth, bisected };
  }

  /* Deterministic 3-octave FBM organic jagged contour points along a cut chord (steps >= 6) */
  function createJaggedSegment(a, b, seed = 1, amp = 0.048, minSteps = 6) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.08) return [a, b];
    const nx = -dz / len, nz = dx / len;
    const steps = Math.max(minSteps, Math.min(14, Math.round(len * 7)));
    const safeAmp = Math.min(amp, len * 0.082);
    const pts = [[a[0], a[1]]];
    const phase = (seed % 97) * 0.413 + (a[0] + b[0]) * 1.9 + (a[1] + b[1]) * 2.7;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const env = Math.sin(Math.PI * t); // tapers cleanly to 0 at outer skin boundary!
      // 3-octave organic fleshy tear noise (low swell + mid ragged tooth + fine tissue shred)
      const o1 = Math.sin(t * 7.3 + phase) * 0.52;
      const o2 = Math.sin(t * 17.9 - phase * 1.7) * 0.31;
      const hRaw = Math.sin((seed * 19.3 + i * 11.17) * 43758.5453);
      const o3 = ((hRaw - Math.floor(hRaw)) - 0.5) * 0.44;
      const disp = (o1 + o2 + o3) * safeAmp * env;
      pts.push([a[0] + dx * t + nx * disp, a[1] + dz * t + nz * disp]);
    }
    pts.push([b[0], b[1]]);
    return pts;
  }

  /* Module 7.1–7.3: Inherit parent's UV-locked FaceRig onto a cut child (NEVER clone!) */
  function inheritFaceRig(parentRig, childPoly, centroidShift, cutSegments = [], missingDir = null) {
    if (!parentRig) return null;
    const cx = centroidShift[0], cz = centroidShift[1];
    const cutEdges = [];
    const cb = polygonBounds(childPoly);
    const inChildBox = pt =>
      pt[0] >= cb.minX - 0.08 && pt[0] <= cb.maxX + 0.08 &&
      pt[1] >= cb.minY - 0.08 && pt[1] <= cb.maxY + 0.08;

    const clipJaggedToChild = jag => {
      const kept = jag.filter(inChildBox);
      return kept.length >= 2 ? kept : null;
    };

    if (Array.isArray(parentRig.cutEdges)) {
      for (const ce of parentRig.cutEdges) {
        const rawJ = ce.jagged ? ce.jagged.map(pt => [pt[0] - cx, pt[1] - cz]) : [[ce.a[0] - cx, ce.a[1] - cz], [ce.b[0] - cx, ce.b[1] - cz]];
        const trimmed = clipJaggedToChild(rawJ);
        if (trimmed) {
          cutEdges.push({ a: trimmed[0], b: trimmed[trimmed.length - 1], jagged: trimmed });
        }
      }
    }
    cutSegments.forEach((seg, idx) => {
      const rawA = seg.a || seg[0];
      const rawB = seg.b || seg[1];
      const na = [rawA[0] - cx, rawA[1] - cz];
      const nb = [rawB[0] - cx, rawB[1] - cz];
      const jag = seg.jagged
        ? seg.jagged.map(pt => [pt[0] - cx, pt[1] - cz])
        : createJaggedSegment(na, nb, idx + 1 + Math.round(Math.abs(rawA[0] * 71 + rawB[1] * 43)));
      const trimmed = clipJaggedToChild(jag);
      if (trimmed) {
        cutEdges.push({ a: trimmed[0], b: trimmed[trimmed.length - 1], jagged: trimmed });
      }
    });

    const childRig = {
      originOffsetX: parentRig.originOffsetX - cx,
      originOffsetZ: parentRig.originOffsetZ - cz,
      width: parentRig.width,
      height: parentRig.height,
      rot: parentRig.rot || 0,
      unscrewedEyes: parentRig.unscrewedEyes ? { ...parentRig.unscrewedEyes } : { left: false, right: false },
      missingSideDir: missingDir ? [missingDir[0], missingDir[1]] : parentRig.missingSideDir,
      cutEdges: cutEdges.slice(-10)
    };
    const cov = computeFaceCoverage(childPoly, childRig);
    Object.assign(childRig, cov);
    childRig.bisected = !!(cov.bisected || (parentRig.bisected && cov.hasAnyFace));
    return childRig;
  }

  /* Inherit local trauma decals (bruises, score lines, micro-fissures) across a cut */
  function createTraumaDecals() {
    return { bruises: [], scoreLines: [], fissures: [], waffleMarks: [] };
  }

  function inheritTraumaDecals(parentDecals, childPoly, centroidShift) {
    const out = createTraumaDecals();
    if (!parentDecals) return out;
    const cx = centroidShift[0], cz = centroidShift[1];
    const b = polygonBounds(childPoly);
    const nearPoly = (x, z, pad = 0.45) =>
      x >= b.minX - pad && x <= b.maxX + pad && z >= b.minY - pad && z <= b.maxY + pad;

    for (const br of (parentDecals.bruises || [])) {
      const nx = br.x - cx, nz = br.z - cz;
      if (nearPoly(nx, nz, br.r + 0.15)) out.bruises.push({ ...br, x: nx, z: nz });
    }
    for (const sc of (parentDecals.scoreLines || [])) {
      const nx1 = sc.x1 - cx, nz1 = sc.z1 - cz, nx2 = sc.x2 - cx, nz2 = sc.z2 - cz;
      if (nearPoly((nx1 + nx2) * 0.5, (nz1 + nz2) * 0.5, 0.4)) {
        out.scoreLines.push({ ...sc, x1: nx1, z1: nz1, x2: nx2, z2: nz2 });
      }
    }
    for (const fi of (parentDecals.fissures || [])) {
      const nx = fi.x - cx, nz = fi.z - cz;
      if (nearPoly(nx, nz, 0.35)) out.fissures.push({ ...fi, x: nx, z: nz });
    }
    for (const wf of (parentDecals.waffleMarks || [])) {
      const nx = wf.x - cx, nz = wf.z - cz;
      if (nearPoly(nx, nz, wf.r + 0.2)) out.waffleMarks.push({ ...wf, x: nx, z: nz });
    }
    return out;
  }

  /* Detect whether a short/aborted blade swipe nicks a polygon WITHOUT splitting it */
  function clipSegmentToPolygonScore(poly, x1, z1, x2, z2) {
    const samples = 12;
    let firstIn = null, lastIn = null;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      if (pointInPolygon(px, pz, poly)) {
        if (!firstIn) firstIn = [px, pz];
        lastIn = [px, pz];
      }
    }
    if (!firstIn || !lastIn) return null;
    if (Math.hypot(lastIn[0] - firstIn[0], lastIn[1] - firstIn[1]) < 0.04) {
      // Short pinch point -> create small shallow incision groove
      const dx = x2 - x1, dz = z2 - z1;
      const l = Math.hypot(dx, dz) || 1;
      return {
        x1: firstIn[0] - (dx / l) * 0.14,
        z1: firstIn[1] - (dz / l) * 0.14,
        x2: firstIn[0] + (dx / l) * 0.14,
        z2: firstIn[1] + (dz / l) * 0.14
      };
    }
    return { x1: firstIn[0], z1: firstIn[1], x2: lastIn[0], z2: lastIn[1] };
  }

  /* Trace outer CCW contour of a connected polyomino cell list [[x,y],...] */
  function polyominoToPolygon(cells, cellSize = 1.0, inset = 0.045) {
    const keys = new Set(cells.map(c => c[0] + ',' + c[1]));
    const edges = new Map();
    const addEdge = (x1, y1, x2, y2) => {
      const k = x1 + ',' + y1;
      if (!edges.has(k)) edges.set(k, []);
      edges.get(k).push([x2, y2]);
    };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of cells) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (!keys.has(x + ',' + (y - 1))) addEdge(x, y, x + 1, y);
      if (!keys.has((x + 1) + ',' + y)) addEdge(x + 1, y, x + 1, y + 1);
      if (!keys.has(x + ',' + (y + 1))) addEdge(x + 1, y + 1, x, y + 1);
      if (!keys.has((x - 1) + ',' + y)) addEdge(x, y + 1, x, y);
    }
    const loops = [];
    while (edges.size) {
      const start = edges.keys().next().value;
      let cur = start;
      const pts = [];
      let guard = 0;
      do {
        const xy = cur.split(',').map(Number);
        pts.push(xy);
        const list = edges.get(cur);
        if (!list || !list.length) break;
        const nxt = list.pop();
        if (!list.length) edges.delete(cur);
        cur = nxt[0] + ',' + nxt[1];
      } while (cur !== start && ++guard < 4096);
      const simp = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[(i + pts.length - 1) % pts.length];
        const b = pts[i];
        const c = pts[(i + 1) % pts.length];
        if (a[0] !== c[0] && a[1] !== c[1]) simp.push(b);
      }
      loops.push(simp);
    }
    loops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
    const outer = loops[0] || [[0, 0], [1, 0], [1, 1], [0, 1]];
    const w = maxX - minX + 1, h = maxY - minY + 1;
    const cx = minX + w * 0.5, cy = minY + h * 0.5;
    const pts = outer.map(([x, y], i) => {
      const prev = outer[(i + outer.length - 1) % outer.length];
      const next = outer[(i + 1) % outer.length];
      const dx = (-Math.sign(y - prev[1]) - Math.sign(next[1] - y)) * inset;
      const dy = (Math.sign(x - prev[0]) + Math.sign(next[0] - x)) * inset;
      return [(x - cx + dx) * cellSize, (y - cy + dy) * cellSize];
    });
    return ensureCCW(cleanPoly(pts));
  }

  /* Sutherland-Hodgman single half-plane clip */
  function clipHalfPlaneConvex(poly, ax, ay, dx, dy, sideSign) {
    const out = [];
    const n = poly.length;
    if (n < 3) return out;
    const evalSide = p => ((p[0] - ax) * dy - (p[1] - ay) * dx) * sideSign;
    for (let i = 0; i < n; i++) {
      const curr = poly[i], next = poly[(i + 1) % n];
      const dc = evalSide(curr), dn = evalSide(next);
      const inC = dc >= -CONFIG.EPS, inN = dn >= -CONFIG.EPS;
      if (inC) out.push(curr);
      if (inC !== inN) {
        const t = dc / (dc - dn);
        out.push([curr[0] + (next[0] - curr[0]) * t, curr[1] + (next[1] - curr[1]) * t]);
      }
    }
    return cleanPoly(out);
  }

  /* Exact concave-capable 2D polygon splitter by infinite line through (ax,ay)->(bx,by)
   * Injects complementary multi-octave organic jagged vertices (steps >= 6) along every interior cut chord!
   */
  function splitPolygonByLine(rawPoly, ax, ay, bx, by, opts = {}) {
    const poly = ensureCCW(cleanPoly(rawPoly));
    const n = poly.length;
    if (n < 3) return { left: [], right: [], cuts: [], jaggedCuts: [] };
    const lx = bx - ax, ly = by - ay;
    const len = Math.hypot(lx, ly);
    if (len < 1e-6) return { left: [poly], right: [], cuts: [], jaggedCuts: [] };
    const P = (BEM.CONFIG && BEM.CONFIG.PBR_RENDER) || {};
    const useJagged = opts.jagged !== false;
    const jagAmp = opts.jaggedAmp !== undefined ? opts.jaggedAmp : (P.cutJaggedAmp !== undefined ? P.cutJaggedAmp : 0.052);
    const jagSteps = opts.jaggedSteps || P.cutJaggedSteps || 7;
    const ux = lx / len, uy = ly / len;
    const nx = -uy, ny = ux;
    const dist = p => (p[0] - ax) * nx + (p[1] - ay) * ny;
    const proj = p => (p[0] - ax) * ux + (p[1] - ay) * uy;

    const d = poly.map(p => {
      const v = dist(p);
      return Math.abs(v) < 1e-5 ? (v >= 0 ? 1e-5 : -1e-5) : v;
    });

    let hasPos = false, hasNeg = false;
    for (let i = 0; i < n; i++) {
      if (d[i] > 0) hasPos = true;
      else hasNeg = true;
    }
    if (!hasPos) return { left: [], right: [poly], cuts: [] };
    if (!hasNeg) return { left: [poly], right: [], cuts: [] };

    const nodes = [];
    const hits = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const p0 = poly[i], p1 = poly[j];
      const d0 = d[i], d1 = d[j];
      nodes.push({ pt: p0, side: d0 > 0 ? 1 : -1, isHit: false });
      if ((d0 > 0 && d1 < 0) || (d0 < 0 && d1 > 0)) {
        const t = d0 / (d0 - d1);
        const ix = p0[0] + (p1[0] - p0[0]) * t;
        const iy = p0[1] + (p1[1] - p0[1]) * t;
        const hitNode = {
          pt: [ix, iy],
          side: 0,
          isHit: true,
          proj: proj([ix, iy]),
          dir: d0 < 0 ? 1 : -1,
          idx: nodes.length
        };
        nodes.push(hitNode);
        hits.push(hitNode);
      }
    }

    if (hits.length < 2 || hits.length % 2 !== 0) {
      const l = clipHalfPlaneConvex(poly, ax, ay, lx, ly, -1);
      const r = clipHalfPlaneConvex(poly, ax, ay, lx, ly, 1);
      return {
        left: l.length >= 3 && Math.abs(signedArea(l)) > CONFIG.MIN_POLY_AREA ? [ensureCCW(l)] : [],
        right: r.length >= 3 && Math.abs(signedArea(r)) > CONFIG.MIN_POLY_AREA ? [ensureCCW(r)] : [],
        cuts: []
      };
    }

    hits.sort((a, b) => a.proj - b.proj);
    const pairOf = new Map();
    const bridgeOf = new Map();
    const cutSegments = [];
    const jaggedCuts = [];
    for (let k = 0; k < hits.length; k += 2) {
      const a = hits[k], b = hits[k + 1];
      pairOf.set(a.idx, b.idx);
      pairOf.set(b.idx, a.idx);
      const seed = Math.round(Math.abs((a.pt[0] * 73 + a.pt[1] * 37 + b.pt[0] * 53 + b.pt[1] * 97) * 10)) + k + 1;
      const jag = useJagged ? createJaggedSegment(a.pt, b.pt, seed, jagAmp, jagSteps) : [a.pt, b.pt];
      const midFwd = jag.slice(1, -1);
      const midRev = midFwd.slice().reverse();
      bridgeOf.set(a.idx + ':' + b.idx, midFwd);
      bridgeOf.set(b.idx + ':' + a.idx, midRev);
      const segObj = [a.pt, b.pt];
      segObj.a = a.pt;
      segObj.b = b.pt;
      segObj.jagged = jag;
      cutSegments.push(segObj);
      jaggedCuts.push({ a: a.pt, b: b.pt, jagged: jag });
    }

    function extractSide(targetSide) {
      const visited = new Set();
      const polys = [];
      const total = nodes.length;
      for (let start = 0; start < total; start++) {
        const nd = nodes[start];
        if (!nd.isHit || visited.has(start)) continue;
        const nxt = nodes[(start + 1) % total];
        if (nxt.side !== targetSide) continue;
        const loop = [];
        let cur = start;
        let guard = 0;
        while (!visited.has(cur) && guard++ < total * 2) {
          visited.add(cur);
          loop.push(nodes[cur].pt);
          let step = (cur + 1) % total;
          while (!nodes[step].isHit && guard++ < total * 2) {
            loop.push(nodes[step].pt);
            step = (step + 1) % total;
          }
          loop.push(nodes[step].pt);
          visited.add(step);
          const mate = pairOf.get(step);
          if (mate === undefined) break;
          const midPts = bridgeOf.get(step + ':' + mate);
          if (midPts && midPts.length) {
            for (let m = 0; m < midPts.length; m++) loop.push(midPts[m]);
          }
          cur = mate;
          if (cur === start) break;
        }
        const cleaned = cleanPoly(loop, useJagged);
        if (cleaned.length >= 3 && Math.abs(signedArea(cleaned)) >= CONFIG.MIN_POLY_AREA) {
          polys.push(ensureCCW(cleaned));
        }
      }
      return polys;
    }

    return {
      left: extractSide(1),
      right: extractSide(-1),
      cuts: cutSegments,
      jaggedCuts
    };
  }

  /* Dice any 2D polygon into small tumbling square chunks for Mincer / Grater */
  function dicePolygon(poly, step = 0.34, maxChunks = CONFIG.MAX_DICE_CHUNKS) {
    const b = polygonBounds(poly);
    const s = Math.max(CONFIG.MIN_DICE_STEP, step);
    const chunks = [];
    for (let y = b.minY + s * 0.5; y < b.maxY; y += s) {
      for (let x = b.minX + s * 0.5; x < b.maxX; x += s) {
        if (pointInPolygon(x, y, poly)) {
          const hs = s * 0.44;
          chunks.push({
            cx: x,
            cy: y,
            size: s * 0.88,
            poly: [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]]
          });
        }
      }
    }
    if (chunks.length > maxChunks) {
      const stride = chunks.length / maxChunks;
      const trimmed = [];
      for (let i = 0; i < maxChunks; i++) trimmed.push(chunks[Math.floor(i * stride)]);
      return trimmed;
    }
    if (!chunks.length) {
      const c = polygonCentroid(poly);
      const hs = s * 0.44;
      chunks.push({ cx: c[0], cy: c[1], size: s * 0.88, poly: [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]] });
    }
    return chunks;
  }

  /* Merge two adjacent 2D polygons into one bolted hybrid hull (for Stapler tool) */
  function convexHull(pts) {
    if (pts.length <= 3) return ensureCCW(pts);
    const sorted = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lower = [];
    for (const p of sorted) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const p = sorted[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    upper.pop();
    lower.pop();
    return ensureCCW(cleanPoly(lower.concat(upper)));
  }

  const PolyCut = {
    CONFIG,
    signedArea,
    ensureCCW,
    cleanPoly,
    polygonCentroid,
    polygonBounds,
    pointInPolygon,
    recenterPolygon,
    scalePolygon,
    rotatePolygon,
    subdividePolygon,
    createDeformState,
    computeDeformedPolygon,
    applyPlasticImpact,
    applyWaffleImpact,
    applySqueezeDeform,
    relaxElasticOffsets,
    createFaceRig,
    computeFaceCoverage,
    createJaggedSegment,
    inheritFaceRig,
    createTraumaDecals,
    inheritTraumaDecals,
    clipSegmentToPolygonScore,
    polyominoToPolygon,
    clipHalfPlaneConvex,
    splitPolygonByLine,
    dicePolygon,
    convexHull
  };

  BEM.PolyCut = PolyCut;
  if (typeof module !== 'undefined' && module.exports) module.exports = PolyCut;
})(typeof window !== 'undefined' ? window : globalThis);
