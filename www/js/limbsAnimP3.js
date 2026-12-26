/* Block Eviscerate Mobile — Phase 3 Living Block Limbs & Herd Entrance Choreography
 * Classic IIFE + CommonJS module (offline Android WebView safe, Three.js r128 PBR).
 * Implements:
 * - Contour-anchored stubby 3D arms (ball hands) and legs (stubby shoes) with cut-edge pruning
 * - Shared low-poly THREE.Group limb rig (MeshPhysicalMaterial PBR, zero per-frame geo rebuilds)
 * - Staggered Run-In Arrival Herd -> Post-Run Tired Gasping (3.0-4.5s) -> Playful Idle Bounce
 * - Trauma & Cutting choreography (target_aim, target_cutting inward arm clutch + leg spasm,
 *   witness cheek-cover recoil, slotted tray flush tuck, severed dying nerve twitches)
 * - 1:1 2D fallback limb renderer for Obscura/non-WebGL mode
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    RUN_SPEED: 4.8,
    RUN_STAGGER_SEC: 0.12,
    TIRED_GASP_SEC: 3.6,
    TIRED_GASP_MIN_SEC: 3.0,
    TIRED_GASP_MAX_SEC: 4.5,
    IDLE_HOP_MIN_SEC: 1.8,
    IDLE_HOP_MAX_SEC: 4.2,
    TWITCH_FREQ: 58.0,
    LIMB_RADIUS: 0.068,
    ARM_LENGTH: 0.24,
    LEG_LENGTH: 0.22,
    HAND_RADIUS: 0.095,
    FOOT_RADIUS: 0.104,
    RUN_HOP_HEIGHT: 0.24,
    IDLE_HOP_HEIGHT: 0.18,
    DUST_INTERVAL_SEC: 0.14,
    SPAWN_OFFSET_X_MIN: 5.5,
    SPAWN_OFFSET_X_MAX: 8.0,
    CUT_EDGE_PRUNE_DIST: 0.18,
    MIN_FRAGMENT_SPAN: 0.32,
    MIN_FRAGMENT_AREA: 0.10,
    TUCK_LERP_SPEED: 13.0,
    GROUND_Y: 0.14
  };

  /* ---------- Color Helpers (Strictly Block HSL Derived — Zero Red-Blood Hardcoding) ---------- */
  function hexToRgb(hex) {
    const clean = (hex || '#ff9632').replace('#', '');
    const n = parseInt(clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean, 16);
    if (!isFinite(n)) return [255, 150, 50];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) * 0.5;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = Math.max(0, Math.min(1, s));
    const lig = Math.max(0, Math.min(1, l));
    const c = (1 - Math.abs(2 * lig - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = lig - c * 0.5;
    let r = 0, g = 0, b = 0;
    if (hue < 60) { r = c; g = x; }
    else if (hue < 120) { r = x; g = c; }
    else if (hue < 180) { g = c; b = x; }
    else if (hue < 240) { g = x; b = c; }
    else if (hue < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255)
    ];
  }

  function rgbCss(rgb, alpha) {
    return alpha !== undefined && alpha < 1
      ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
      : `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
  }

  function deriveLimbPalette(baseHex) {
    const [r, g, b] = hexToRgb(baseHex);
    const [h, s, l] = rgbToHsl(r, g, b);
    const skin = hslToRgb(h, Math.min(1, s * 1.02), Math.max(0.18, Math.min(0.86, l * 0.96)));
    const hand = hslToRgb(h - 3, Math.min(1, s * 0.95), Math.min(0.92, l * 1.06));
    const shoe = hslToRgb(h + 6, Math.min(1, s * 1.08), Math.max(0.14, l * 0.68));
    const outline = hslToRgb(h + 4, Math.min(1, s * 1.05), Math.max(0.10, l * 0.42));
    return { skin, hand, shoe, outline };
  }

  /* ---------- Deterministic Seeded Hash Helpers ---------- */
  function hash01(seed) {
    const x = Math.sin((seed + 1) * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  /* ---------- Polygon & Cut-Edge Geometry Helpers ---------- */
  function getPolyBounds(poly) {
    if (BEM.PolyCut && BEM.PolyCut.polygonBounds) return BEM.PolyCut.polygonBounds(poly);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  }

  function getPolyArea(poly) {
    if (BEM.PolyCut && BEM.PolyCut.signedArea) return Math.abs(BEM.PolyCut.signedArea(poly));
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a * 0.5);
  }

  function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-8) {
      const ex = px - ax, ez = pz - az;
      return ex * ex + ez * ez;
    }
    let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + dx * t - px;
    const cz = az + dz * t - pz;
    return cx * cx + cz * cz;
  }

  function distToCutEdges(px, pz, cutEdges) {
    if (!cutEdges || !cutEdges.length) return Infinity;
    let bestSq = Infinity;
    for (let i = 0; i < cutEdges.length; i++) {
      const ce = cutEdges[i];
      if (!ce) continue;
      if (Array.isArray(ce.jagged) && ce.jagged.length >= 2) {
        for (let k = 0; k < ce.jagged.length - 1; k++) {
          const a = ce.jagged[k], b = ce.jagged[k + 1];
          const dSq = pointToSegmentDistSq(px, pz, a[0], a[1], b[0], b[1]);
          if (dSq < bestSq) bestSq = dSq;
        }
      } else if (ce.a && ce.b) {
        const dSq = pointToSegmentDistSq(px, pz, ce.a[0], ce.a[1], ce.b[0], ce.b[1]);
        if (dSq < bestSq) bestSq = dSq;
      }
    }
    return Math.sqrt(bestSq);
  }

  function isPointOnCutEdge(x, z, dirX, dirZ, cutEdges) {
    if (!cutEdges || !cutEdges.length) return false;
    const thresh = CONFIG.CUT_EDGE_PRUNE_DIST;
    if (distToCutEdges(x, z, cutEdges) < thresh) return true;
    // Check slightly outward along the limb stalk so limbs never bridge over exposed meat
    if (distToCutEdges(x + dirX * 0.06, z + dirZ * 0.06, cutEdges) < thresh * 0.85) return true;
    return false;
  }

  /* Intersect horizontal scanline z = targetZ with polygon perimeter */
  function intersectHorizontal(poly, targetZ) {
    const hits = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const z0 = a[1], z1 = b[1];
      if ((z0 <= targetZ && z1 > targetZ) || (z1 <= targetZ && z0 > targetZ)) {
        const t = (targetZ - z0) / (z1 - z0);
        const ix = a[0] + (b[0] - a[0]) * t;
        // Outward normal for CCW polygon: right-hand perpendicular of edge (dx, dz) -> (dz, -dx)
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.hypot(dx, dz) || 1;
        hits.push({ x: ix, z: targetZ, nx: dz / l, nz: -dx / l });
      }
    }
    return hits;
  }

  /* Intersect vertical scanline x = targetX with polygon perimeter */
  function intersectVertical(poly, targetX) {
    const hits = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const x0 = a[0], x1 = b[0];
      if ((x0 <= targetX && x1 > targetX) || (x1 <= targetX && x0 > targetX)) {
        const t = (targetX - x0) / (x1 - x0);
        const iz = a[1] + (b[1] - a[1]) * t;
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.hypot(dx, dz) || 1;
        hits.push({ x: targetX, z: iz, nx: dz / l, nz: -dx / l });
      }
    }
    return hits;
  }

  function normalizeDir(dx, dz, fbX, fbZ) {
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return [fbX, fbZ];
    return [dx / l, dz / l];
  }

  /* ---------- 1. Contour-Accurate Limb Anchor Solver ---------- */
  function computeLimbAnchors(piece) {
    const empty = { leftArm: null, rightArm: null, leftLeg: null, rightLeg: null };
    if (!piece) return empty;
    const rawPoly = (piece.deformedPoly && piece.deformedPoly.length >= 3)
      ? piece.deformedPoly
      : piece.poly;
    if (!rawPoly || rawPoly.length < 3) return empty;

    const poly = (BEM.PolyCut && BEM.PolyCut.ensureCCW) ? BEM.PolyCut.ensureCCW(rawPoly) : rawPoly;
    const b = getPolyBounds(poly);
    const area = getPolyArea(poly);
    if (area < CONFIG.MIN_FRAGMENT_AREA || (b.w < CONFIG.MIN_FRAGMENT_SPAN && b.h < CONFIG.MIN_FRAGMENT_SPAN)) {
      return empty;
    }

    const cutEdges = (piece.faceRig && Array.isArray(piece.faceRig.cutEdges)) ? piece.faceRig.cutEdges : [];
    const rig = piece.faceRig;

    // Shoulder Z: favor face torso band if face is present, clamped safely within vertical span
    let shoulderZ = b.minY + b.h * 0.50;
    if (rig && rig.hasAnyFace && typeof rig.originOffsetZ === 'number') {
      const target = rig.originOffsetZ + (rig.height || 0.6) * 0.14;
      shoulderZ = Math.max(b.minY + b.h * 0.24, Math.min(b.maxY - b.h * 0.24, target));
    }

    // Intersect horizontal scanline (try slight offsets if scanline grazes a vertex)
    let hHits = intersectHorizontal(poly, shoulderZ);
    if (hHits.length < 2) hHits = intersectHorizontal(poly, shoulderZ + 0.017);
    if (hHits.length < 2) hHits = intersectHorizontal(poly, b.minY + b.h * 0.503);

    let leftArm = null;
    let rightArm = null;

    if (hHits.length >= 2 && b.w >= 0.26) {
      hHits.sort((u, v) => u.x - v.x);
      const lh = hHits[0];
      const rh = hHits[hHits.length - 1];
      if (rh.x - lh.x >= 0.24) {
        const [ldx, ldz] = normalizeDir(lh.nx * 0.35 - 0.85, lh.nz * 0.35, -1, 0);
        if (!isPointOnCutEdge(lh.x, lh.z, ldx, ldz, cutEdges)) {
          leftArm = { x: lh.x, z: lh.z, dirX: ldx, dirZ: ldz, side: 'leftArm' };
        }
        const [rdx, rdz] = normalizeDir(rh.nx * 0.35 + 0.85, rh.nz * 0.35, 1, 0);
        if (!isPointOnCutEdge(rh.x, rh.z, rdx, rdz, cutEdges)) {
          rightArm = { x: rh.x, z: rh.z, dirX: rdx, dirZ: rdz, side: 'rightArm' };
        }
      }
    }

    // Bottom contour span for legs (handles L, T, Z, 1x4, 2x2 cleanly without floating legs!)
    const botBandZ = b.maxY - Math.min(0.28, b.h * 0.22);
    let botMinX = Infinity, botMaxX = -Infinity;
    // Sample polygon vertices and bottom scanline near maxY
    const botHits = intersectHorizontal(poly, b.maxY - Math.min(0.06, b.h * 0.08));
    for (let i = 0; i < botHits.length; i++) {
      if (botHits[i].x < botMinX) botMinX = botHits[i].x;
      if (botHits[i].x > botMaxX) botMaxX = botHits[i].x;
    }
    for (let i = 0; i < poly.length; i++) {
      if (poly[i][1] >= botBandZ) {
        if (poly[i][0] < botMinX) botMinX = poly[i][0];
        if (poly[i][0] > botMaxX) botMaxX = poly[i][0];
      }
    }
    if (!isFinite(botMinX) || botMaxX - botMinX < 0.14) {
      botMinX = b.minX;
      botMaxX = b.maxX;
    }

    const botSpan = botMaxX - botMinX;
    const botMidX = (botMinX + botMaxX) * 0.5;
    const legSpread = Math.min(botSpan * 0.27, 0.38);

    function solveLegAt(targetX, splayX, sideName) {
      let vHits = intersectVertical(poly, targetX);
      if (!vHits.length) vHits = intersectVertical(poly, targetX + (splayX > 0 ? -0.025 : 0.025));
      if (!vHits.length) return null;
      // Pick the bottommost (+Z) perimeter hit
      let best = vHits[0];
      for (let i = 1; i < vHits.length; i++) {
        if (vHits[i].z > best.z) best = vHits[i];
      }
      const [dx, dz] = normalizeDir(best.nx * 0.2 + splayX, best.nz * 0.25 + 0.96, splayX, 1);
      if (isPointOnCutEdge(best.x, best.z, dx, dz, cutEdges)) return null;
      return { x: best.x, z: best.z, dirX: dx, dirZ: dz, side: sideName };
    }

    let leftLeg = null;
    let rightLeg = null;
    if (botSpan >= 0.30 && b.h >= 0.26) {
      leftLeg = solveLegAt(botMidX - legSpread, -0.10, 'leftLeg');
      rightLeg = solveLegAt(botMidX + legSpread, 0.10, 'rightLeg');
    } else if (botSpan >= 0.18 && b.h >= 0.26) {
      leftLeg = solveLegAt(botMidX, 0.0, 'leftLeg');
    }

    const anchors = { leftArm, rightArm, leftLeg, rightLeg };
    piece._limbAnchors = anchors;
    piece._limbPolyLen = rawPoly.length;
    piece._limbCutCount = cutEdges.length;
    return anchors;
  }

  /* ---------- 2. Shared Low-Poly 3D Geometries & Block-Tinted PBR Materials ---------- */
  let sharedGeos = null;
  const skinMatCache = new Map();
  const handMatCache = new Map();
  const shoeMatCache = new Map();

  function getSharedGeometries() {
    if (sharedGeos || typeof THREE === 'undefined') return sharedGeos;
    // Orient stalks along +X from origin (x = 0 -> x = length) so pivot.rotation.y aims along any contour dir
    const armStalk = new THREE.CylinderGeometry(
      CONFIG.LIMB_RADIUS * 0.84,
      CONFIG.LIMB_RADIUS * 1.02,
      CONFIG.ARM_LENGTH,
      8,
      1
    );
    armStalk.rotateZ(-Math.PI * 0.5);
    armStalk.translate(CONFIG.ARM_LENGTH * 0.5, 0, 0);

    const legStalk = new THREE.CylinderGeometry(
      CONFIG.LIMB_RADIUS * 0.92,
      CONFIG.LIMB_RADIUS * 1.06,
      CONFIG.LEG_LENGTH,
      8,
      1
    );
    legStalk.rotateZ(-Math.PI * 0.5);
    legStalk.translate(CONFIG.LEG_LENGTH * 0.5, 0, 0);

    const handBall = new THREE.SphereGeometry(CONFIG.HAND_RADIUS, 10, 8);
    const footBall = new THREE.SphereGeometry(CONFIG.FOOT_RADIUS, 10, 8);
    footBall.scale(1.18, 0.82, 1.06);

    sharedGeos = { armStalk, legStalk, handBall, footBall };
    return sharedGeos;
  }

  function getLimbMaterials(baseHex) {
    const key = baseHex || '#ff9632';
    if (skinMatCache.has(key)) {
      return {
        skinMat: skinMatCache.get(key),
        handMat: handMatCache.get(key),
        shoeMat: shoeMatCache.get(key)
      };
    }
    const pal = deriveLimbPalette(key);
    const maps = (BEM.PBR && BEM.PBR.getSkinMicroMaps) ? BEM.PBR.getSkinMicroMaps() : null;
    const toColor = rgb => new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);

    const skinOpts = {
      color: toColor(pal.skin),
      roughness: 0.42,
      metalness: 0.0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.22
    };
    if (maps && maps.normalMap) {
      skinOpts.normalMap = maps.normalMap;
      skinOpts.normalScale = new THREE.Vector2(0.26, 0.26);
    }
    const skinMat = new THREE.MeshPhysicalMaterial(skinOpts);
    skinMat.userData.sharedMat = true;

    const handMat = new THREE.MeshPhysicalMaterial({
      color: toColor(pal.hand),
      roughness: 0.38,
      metalness: 0.0,
      clearcoat: 0.28,
      clearcoatRoughness: 0.20
    });
    handMat.userData.sharedMat = true;

    const shoeMat = new THREE.MeshPhysicalMaterial({
      color: toColor(pal.shoe),
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 0.34,
      clearcoatRoughness: 0.18
    });
    shoeMat.userData.sharedMat = true;

    skinMatCache.set(key, skinMat);
    handMatCache.set(key, handMat);
    shoeMatCache.set(key, shoeMat);
    return { skinMat, handMat, shoeMat };
  }

  function buildSingleLimbPivot(anchor, isArm, socketY, geos, mats) {
    if (!anchor) return null;
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    const baseYaw = Math.atan2(-anchor.dirZ, anchor.dirX);
    const restPitchZ = isArm ? -0.14 : -0.22;
    pivot.position.set(anchor.x, socketY, anchor.z);
    pivot.rotation.set(0, baseYaw, restPitchZ);

    const stalkMesh = new THREE.Mesh(isArm ? geos.armStalk : geos.legStalk, mats.skinMat);
    stalkMesh.castShadow = true;
    stalkMesh.receiveShadow = true;
    stalkMesh.userData.sharedGeo = true;
    stalkMesh.userData.sharedMat = true;
    pivot.add(stalkMesh);

    const tipMesh = new THREE.Mesh(isArm ? geos.handBall : geos.footBall, isArm ? mats.handMat : mats.shoeMat);
    tipMesh.position.set(isArm ? CONFIG.ARM_LENGTH : CONFIG.LEG_LENGTH, isArm ? 0 : -0.015, 0);
    tipMesh.castShadow = true;
    tipMesh.receiveShadow = true;
    tipMesh.userData.sharedGeo = true;
    tipMesh.userData.sharedMat = true;
    pivot.add(tipMesh);

    pivot.userData = {
      anchor,
      isArm,
      side: anchor.side,
      restX: anchor.x,
      restY: socketY,
      restZ: anchor.z,
      restYaw: baseYaw,
      restPitchZ
    };
    return pivot;
  }

  function buildLimbsGroup3D(piece, baseHex) {
    if (typeof THREE === 'undefined') return null;
    const anchors = computeLimbAnchors(piece);
    const geos = getSharedGeometries();
    const hex = baseHex || (BEM.CONFIG && BEM.CONFIG.PALETTE
      ? BEM.CONFIG.PALETTE[((piece && piece.colorIdx) || 0) % BEM.CONFIG.PALETTE.length]
      : '#ff9632');
    const mats = getLimbMaterials(hex);

    const slab = (BEM.CONFIG && BEM.CONFIG.SLAB) || { depth: 0.38, bevelThickness: 0.082 };
    const totalH = ((piece && piece.extrudeH) || slab.depth) + Math.min(slab.bevelThickness, ((piece && piece.extrudeH) || slab.depth) * 0.28) * 2;
    const armY = totalH * 0.44;
    const legY = totalH * 0.24;

    const group = new THREE.Group();
    group.name = 'limbsGroup';

    const leftArm = buildSingleLimbPivot(anchors.leftArm, true, armY, geos, mats);
    const rightArm = buildSingleLimbPivot(anchors.rightArm, true, armY, geos, mats);
    const leftLeg = buildSingleLimbPivot(anchors.leftLeg, false, legY, geos, mats);
    const rightLeg = buildSingleLimbPivot(anchors.rightLeg, false, legY, geos, mats);

    if (leftArm) group.add(leftArm);
    if (rightArm) group.add(rightArm);
    if (leftLeg) group.add(leftLeg);
    if (rightLeg) group.add(rightLeg);

    group.userData.limbs = { leftArm, rightArm, leftLeg, rightLeg };
    group.userData.anchors = anchors;
    group.userData.baseHex = hex;
    return group;
  }

  /* ---------- 3. Default Pose & Zero-Alloc 3D Pivot Driver ---------- */
  function createDefaultLimbPose() {
    return {
      armLRotZ: 0,
      armRRotZ: 0,
      armLClutch: 0,
      armRClutch: 0,
      legLSwing: 0,
      legRSwing: 0,
      tuck: 0,
      hopY: 0,
      leanX: 0,
      breathScale: 1.0,
      gaspActive: false,
      recommendedMood: 'happy'
    };
  }

  function applyLimbPose3D(limbsGroup, pose) {
    if (!limbsGroup || !limbsGroup.userData || !limbsGroup.userData.limbs || !pose) return;
    const tuck = Math.max(0, Math.min(1, pose.tuck || 0));
    if (tuck > 0.96) {
      limbsGroup.visible = false;
      return;
    }
    limbsGroup.visible = true;

    const invTuck = 1.0 - tuck;
    const lenScale = 0.14 + 0.86 * invTuck;
    const thickScale = 0.45 + 0.55 * invTuck;
    const pullIn = 1.0 - tuck * 0.24;
    const limbs = limbsGroup.userData.limbs;

    if (limbs.leftArm) {
      const u = limbs.leftArm.userData;
      // Positive yaw swings left arm (+Z) inward across belly/cut seam
      const clutchYaw = (pose.armLClutch || 0) * 1.18 * invTuck;
      const strideYaw = (pose.armLRotZ || 0) * 0.48 * invTuck;
      limbs.leftArm.position.set(u.restX * pullIn, u.restY, u.restZ * pullIn);
      limbs.leftArm.rotation.y = u.restYaw + clutchYaw + strideYaw;
      limbs.leftArm.rotation.z = u.restPitchZ + (pose.armLRotZ || 0) * 0.62 * invTuck - tuck * 0.55;
      limbs.leftArm.scale.set(lenScale, thickScale, thickScale);
    }

    if (limbs.rightArm) {
      const u = limbs.rightArm.userData;
      // Negative yaw swings right arm (+Z) inward across belly/cut seam
      const clutchYaw = -(pose.armRClutch || 0) * 1.18 * invTuck;
      const strideYaw = (pose.armRRotZ || 0) * 0.48 * invTuck;
      limbs.rightArm.position.set(u.restX * pullIn, u.restY, u.restZ * pullIn);
      limbs.rightArm.rotation.y = u.restYaw + clutchYaw + strideYaw;
      limbs.rightArm.rotation.z = u.restPitchZ - (pose.armRRotZ || 0) * 0.62 * invTuck - tuck * 0.55;
      limbs.rightArm.scale.set(lenScale, thickScale, thickScale);
    }

    if (limbs.leftLeg) {
      const u = limbs.leftLeg.userData;
      const swing = (pose.legLSwing || 0) * invTuck;
      limbs.leftLeg.position.set(u.restX * pullIn, u.restY, u.restZ * pullIn);
      limbs.leftLeg.rotation.y = u.restYaw + swing * 0.34;
      limbs.leftLeg.rotation.z = u.restPitchZ + swing * 0.56 - tuck * 0.45;
      limbs.leftLeg.scale.set(lenScale, thickScale, thickScale);
    }

    if (limbs.rightLeg) {
      const u = limbs.rightLeg.userData;
      const swing = (pose.legRSwing || 0) * invTuck;
      limbs.rightLeg.position.set(u.restX * pullIn, u.restY, u.restZ * pullIn);
      limbs.rightLeg.rotation.y = u.restYaw - swing * 0.34;
      limbs.rightLeg.rotation.z = u.restPitchZ + swing * 0.56 - tuck * 0.45;
      limbs.rightLeg.scale.set(lenScale, thickScale, thickScale);
    }
  }

  /* ---------- 4. Herd Entrance Initializer ---------- */
  function initPieceEntrance(piece, index, totalCount, opts) {
    if (!piece) return null;
    const o = opts || {};
    const idx = Math.max(0, index || 0);
    const total = Math.max(1, totalCount || 1);
    const seed = ((piece.id || 0) * 37 + idx * 19 + total * 7 + (o.seed || 3)) >>> 0;
    const r1 = hash01(seed);
    const r2 = hash01(seed + 11);
    const r3 = hash01(seed + 23);

    const targetX = o.targetX !== undefined ? o.targetX : (typeof piece.wx === 'number' ? piece.wx : 0);
    const targetZ = o.targetZ !== undefined ? o.targetZ : (typeof piece.wz === 'number' ? piece.wz : 0);
    const groundY = o.groundY !== undefined ? o.groundY : CONFIG.GROUND_Y;

    const offsetX = o.startOffsetX !== undefined
      ? o.startOffsetX
      : CONFIG.SPAWN_OFFSET_X_MIN + r1 * (CONFIG.SPAWN_OFFSET_X_MAX - CONFIG.SPAWN_OFFSET_X_MIN);
    const laneOffsetZ = -0.65 - (idx % 3) * 0.45 + (r2 - 0.5) * 0.50;
    const startX = targetX + offsetX;
    const startZ = targetZ + laneOffsetZ;

    const stagger = o.staggerSec !== undefined ? o.staggerSec : CONFIG.RUN_STAGGER_SEC;
    const delay = o.skipRun ? 0 : idx * stagger;
    const tiredDur = CONFIG.TIRED_GASP_MIN_SEC + r3 * (CONFIG.TIRED_GASP_MAX_SEC - CONFIG.TIRED_GASP_MIN_SEC);
    const idleHopCd = CONFIG.IDLE_HOP_MIN_SEC + r2 * (CONFIG.IDLE_HOP_MAX_SEC - CONFIG.IDLE_HOP_MIN_SEC);

    if (!o.skipRun) {
      piece.wx = startX;
      piece.wz = startZ;
      piece.wy = groundY;
    } else {
      piece.wx = targetX;
      piece.wz = targetZ;
      piece.wy = groundY;
    }

    const animState = {
      phase: o.skipRun ? 'idle' : 'running',
      delay,
      runProgress: o.skipRun ? 1 : 0,
      startX,
      startZ,
      targetX,
      targetZ,
      groundY,
      tiredTimer: o.skipRun ? 0 : tiredDur,
      tiredDuration: tiredDur,
      tiredGaspFired: false,
      idleHopCd,
      hopPhase: 0,
      hopActive: false,
      waveCd: 2.2 + r1 * 3.0,
      waveTimer: 0,
      waveSide: idx % 2 === 0 ? 1 : -1,
      stridePhase: idx * 1.41,
      dustCd: 0.04,
      hopCounter: 0,
      seed,
      limbPose: createDefaultLimbPose()
    };

    piece.animState = animState;
    return animState;
  }

  /* ---------- 5. Per-Frame Limb & Entrance Choreography Step ---------- */
  function stepPieceAnimation(piece, dt, timeSec, opts) {
    if (!piece) return null;
    const safeDt = Math.max(0, Math.min(0.1, dt || 0));
    const t = typeof timeSec === 'number' ? timeSec : 0;
    const o = opts || {};

    if (!piece.animState) {
      initPieceEntrance(piece, piece.id || 0, 1, {
        skipRun: true,
        targetX: piece.wx || 0,
        targetZ: piece.wz || 0,
        groundY: typeof piece.wy === 'number' ? piece.wy : CONFIG.GROUND_Y
      });
    }

    const st = piece.animState;
    const pose = st.limbPose || (st.limbPose = createDefaultLimbPose());
    const isSlotted = o.isSlotted !== undefined ? !!o.isSlotted : (piece.gridPos != null);
    const isDragging = !!o.isDragging;
    const cutStageRole = o.cutStageRole !== undefined ? o.cutStageRole : (piece._cutStageRole || null);
    const cutProgress = Math.max(0, Math.min(1, typeof o.cutProgress === 'number' ? o.cutProgress : 0));
    const onDustPuff = typeof o.onDustPuff === 'function' ? o.onDustPuff : null;
    const onTiredGasp = typeof o.onTiredGasp === 'function' ? o.onTiredGasp : null;

    // Smoothly tuck limbs flush against hull when slotted in Puzzle Tray
    const tuckTarget = isSlotted ? 1.0 : 0.0;
    const tuckAlpha = 1.0 - Math.exp(-safeDt * CONFIG.TUCK_LERP_SPEED);
    pose.tuck += (tuckTarget - pose.tuck) * tuckAlpha;
    if (Math.abs(tuckTarget - pose.tuck) < 0.004) pose.tuck = tuckTarget;

    if (isSlotted && st.phase === 'running') {
      st.phase = 'idle';
      st.runProgress = 1;
      st.tiredTimer = 0;
    }

    // Reset per-frame dynamic outputs
    let armLRotZ = 0;
    let armRRotZ = 0;
    let armLClutch = 0;
    let armRClutch = 0;
    let legLSwing = 0;
    let legRSwing = 0;
    let hopY = 0;
    let leanX = 0;
    let breathScale = 1.0;
    let gaspActive = false;
    let recommendedMood = piece.isCut ? 'shock' : 'happy';

    // Phase 1: Run-In Arrival Herd
    if (st.phase === 'running' && !isSlotted && !isDragging) {
      if (st.delay > 0) {
        st.delay = Math.max(0, st.delay - safeDt);
        piece.wx = st.startX;
        piece.wz = st.startZ;
        piece.wy = st.groundY;
        const prep = Math.sin(t * 7.5 + st.seed);
        breathScale = 1.0 + prep * 0.04;
        armLRotZ = -0.18 + prep * 0.12;
        armRRotZ = 0.18 - prep * 0.12;
        recommendedMood = 'excited';
      } else {
        const dx = st.targetX - st.startX;
        const dz = st.targetZ - st.startZ;
        const dist = Math.max(0.45, Math.hypot(dx, dz));
        st.runProgress = Math.min(1, st.runProgress + (safeDt * CONFIG.RUN_SPEED) / dist);
        const p = st.runProgress;
        const eased = 1.0 - Math.pow(1.0 - p, 1.8);
        const arcZ = Math.sin(p * Math.PI) * 0.18;

        piece.wx = st.startX + dx * eased;
        piece.wz = st.startZ + dz * eased + arcZ;

        st.stridePhase += safeDt * 18.5;
        const s = Math.sin(st.stridePhase);
        hopY = Math.abs(s) * CONFIG.RUN_HOP_HEIGHT * (1.0 - p * 0.32);
        piece.wy = st.groundY + hopY;

        const dirSign = dx >= 0 ? 1 : -1;
        leanX = dirSign * 0.22 * (1.0 - p * 0.35);
        breathScale = 1.0 + (hopY / Math.max(0.01, CONFIG.RUN_HOP_HEIGHT)) * 0.06 - 0.03;

        // Pumping arms + alternating rapid leg stride
        legLSwing = s * 0.88;
        legRSwing = -s * 0.88;
        armLRotZ = -s * 0.72;
        armRRotZ = s * 0.72;
        recommendedMood = 'excited';

        // Emit soft dust puffs along running footfalls
        st.dustCd -= safeDt;
        if (st.dustCd <= 0 && onDustPuff) {
          onDustPuff(piece.wx - dirSign * 0.16, st.groundY + 0.02, piece.wz + 0.24);
          st.dustCd = CONFIG.DUST_INTERVAL_SEC;
        }

        if (st.runProgress >= 1) {
          piece.wx = st.targetX;
          piece.wz = st.targetZ;
          piece.wy = st.groundY;
          st.phase = 'tired';
          st.tiredTimer = st.tiredDuration || CONFIG.TIRED_GASP_SEC;
          if (onDustPuff) onDustPuff(piece.wx, st.groundY + 0.03, piece.wz + 0.22);
          if (!st.tiredGaspFired) {
            st.tiredGaspFired = true;
            if (onTiredGasp) onTiredGasp(piece);
          }
        }
      }
    } else if (st.phase === 'tired' && !isSlotted) {
      // Phase 2: Post-Run Tired Gasping (3.0-4.5s panting bounce!)
      st.tiredTimer = Math.max(0, st.tiredTimer - safeDt);
      if (!st.tiredGaspFired) {
        st.tiredGaspFired = true;
        if (onTiredGasp) onTiredGasp(piece);
      }
      const fatigue = st.tiredDuration > 0 ? (st.tiredTimer / st.tiredDuration) : 0.5;
      const pant = Math.sin(t * (9.5 + fatigue * 4.5) + st.seed);
      breathScale = 1.0 + pant * (0.055 + fatigue * 0.045);
      hopY = Math.max(0, pant) * (0.025 + fatigue * 0.035);
      if (!isDragging) piece.wy = st.groundY + hopY;

      armLRotZ = -0.32 + pant * 0.18;
      armRRotZ = 0.32 - pant * 0.18;
      legLSwing = pant * 0.14;
      legRSwing = -pant * 0.14;
      gaspActive = true;
      recommendedMood = 'gasp';

      if (st.tiredTimer <= 0) {
        st.phase = 'idle';
      }
    } else {
      // Phase 3: Playful Idle (gentle breathing bob, periodic mini-hops, occasional arm waves)
      const trauma = piece.traumaLevel || 0;
      const breath = Math.sin(t * 3.1 + st.seed * 0.7);
      breathScale = 1.0 + breath * 0.032;
      armLRotZ = -0.10 + breath * 0.08;
      armRRotZ = 0.10 - breath * 0.08;
      legLSwing = breath * 0.05;
      legRSwing = -breath * 0.05;

      if (isDragging) {
        // Kicking legs & flailing arms while lifted!
        const kick = Math.sin(t * 17.0 + st.seed);
        legLSwing = kick * 0.75;
        legRSwing = -kick * 0.75;
        armLRotZ = 0.55 + kick * 0.38;
        armRRotZ = -0.55 - kick * 0.38;
        recommendedMood = 'panic';
      } else if (!isSlotted && !cutStageRole && trauma < 0.56) {
        // Periodic playful mini-hops
        if (!st.hopActive) {
          st.idleHopCd -= safeDt;
          if (st.idleHopCd <= 0) {
            st.hopActive = true;
            st.hopPhase = 0;
          }
        }
        if (st.hopActive) {
          st.hopPhase += safeDt * 3.6;
          if (st.hopPhase >= 1) {
            st.hopActive = false;
            st.hopPhase = 0;
            st.hopCounter++;
            const rNext = hash01(st.seed + st.hopCounter * 13);
            st.idleHopCd = CONFIG.IDLE_HOP_MIN_SEC + rNext * (CONFIG.IDLE_HOP_MAX_SEC - CONFIG.IDLE_HOP_MIN_SEC);
            if (onDustPuff) onDustPuff(piece.wx, st.groundY + 0.02, piece.wz + 0.20);
          } else {
            const arc = Math.sin(st.hopPhase * Math.PI);
            hopY = arc * CONFIG.IDLE_HOP_HEIGHT * (piece.isCut ? 0.55 : 1.0);
            armLRotZ += arc * 0.62;
            armRRotZ -= arc * 0.62;
            legLSwing = arc * 0.36;
            legRSwing = -arc * 0.36;
            breathScale = 1.0 + (arc - 0.35) * 0.08;
          }
        } else {
          // Occasional friendly arm wave between hops
          st.waveCd -= safeDt;
          if (st.waveCd <= 0 && st.waveTimer <= 0) {
            st.waveTimer = 0.85;
            st.waveSide = -st.waveSide;
            st.waveCd = 3.2 + hash01(st.seed + Math.floor(t * 2)) * 3.6;
          }
          if (st.waveTimer > 0) {
            st.waveTimer = Math.max(0, st.waveTimer - safeDt);
            const w = Math.sin(t * 15.0) * 0.38;
            if (st.waveSide > 0) armRRotZ = -0.68 + w;
            else armLRotZ = 0.68 + w;
          }
        }
        piece.wy = st.groundY + hopY;
      }
    }

    // Cutting & Witness Choreography Overrides
    if (cutStageRole === 'target_aim') {
      const shiver = Math.sin(t * 36.0 + st.seed);
      armLRotZ = -0.34 + shiver * 0.24;
      armRRotZ = 0.34 - shiver * 0.24;
      armLClutch = 0.24 + Math.abs(shiver) * 0.12;
      armRClutch = 0.24 + Math.abs(shiver) * 0.12;
      legLSwing = Math.sin(t * 24.0 + st.seed) * 0.44;
      legRSwing = -Math.sin(t * 24.0 + st.seed + 0.7) * 0.44;
      leanX = shiver * 0.05;
      recommendedMood = 'dread';
    } else if (cutStageRole === 'target_cutting') {
      // Frantic inward arm clutch toward the cut seam + rapid leg spasm sin(t * 58)!
      const spasm = Math.sin(t * CONFIG.TWITCH_FREQ + st.seed);
      const spasmAlt = Math.sin(t * CONFIG.TWITCH_FREQ + st.seed + 2.1);
      armLClutch = Math.min(1.15, 0.84 + cutProgress * 0.22 + spasm * 0.08);
      armRClutch = Math.min(1.15, 0.84 + cutProgress * 0.22 - spasm * 0.08);
      armLRotZ = 0.30 + spasm * 0.26;
      armRRotZ = -0.30 - spasm * 0.26;
      legLSwing = spasm * 0.82;
      legRSwing = spasmAlt * 0.82;
      leanX = spasm * 0.10;
      breathScale = 1.0 - cutProgress * 0.08 + spasm * 0.04;
      gaspActive = true;
      recommendedMood = 'scream';
    } else if (cutStageRole === 'witness') {
      // Nearby bystander recoil + hands covering cheeks + nervous shiver
      const shiver = Math.sin(t * 30.0 + st.seed);
      armLClutch = 0.50 + Math.abs(shiver) * 0.08;
      armRClutch = 0.50 + Math.abs(shiver) * 0.08;
      armLRotZ = 0.42 + shiver * 0.10;
      armRRotZ = -0.42 - shiver * 0.10;
      legLSwing = shiver * 0.14;
      legRSwing = -shiver * 0.14;
      leanX = 0.09 + shiver * 0.03;
      recommendedMood = 'fear';
    } else if (piece.isCut && !isSlotted && st.phase !== 'running') {
      // Severed trauma limbs keep periodic dying nerve twitches
      const burstWave = Math.max(0, Math.sin(t * 2.15 + st.seed * 0.9));
      const burst = burstWave * burstWave * burstWave * burstWave * burstWave * burstWave;
      if (burst > 0.05) {
        const nerve = Math.sin(t * CONFIG.TWITCH_FREQ + st.seed) * burst;
        armLRotZ += nerve * 0.42;
        armRRotZ -= nerve * 0.42;
        legLSwing += nerve * 0.65;
        legRSwing -= nerve * 0.58;
      }
      recommendedMood = (piece.traumaLevel || 0) >= 0.86 ? 'dissociated' : 'shock';
    }

    pose.armLRotZ = armLRotZ;
    pose.armRRotZ = armRRotZ;
    pose.armLClutch = armLClutch;
    pose.armRClutch = armRClutch;
    pose.legLSwing = legLSwing;
    pose.legRSwing = legRSwing;
    pose.hopY = hopY;
    pose.leanX = leanX;
    pose.breathScale = breathScale;
    pose.gaspActive = gaspActive;
    pose.recommendedMood = recommendedMood;

    if (piece.vis && piece.vis.limbsGroup) {
      applyLimbPose3D(piece.vis.limbsGroup, pose);
    }

    return pose;
  }

  /* ---------- 6. 2D Fallback Renderer (Obscura / Canvas2D Parity) ---------- */
  function drawPieceLimbs2D(ctx, piece, toW, proj, scale, baseHex) {
    if (!ctx || !piece || typeof toW !== 'function' || typeof proj !== 'function') return;

    const pose = (piece.animState && piece.animState.limbPose) || createDefaultLimbPose();
    const tuck = Math.max(0, Math.min(1, pose.tuck || 0));
    if (tuck > 0.96) return;

    const poly = (piece.deformedPoly && piece.deformedPoly.length >= 3) ? piece.deformedPoly : piece.poly;
    if (!poly || poly.length < 3) return;
    const cutCount = (piece.faceRig && Array.isArray(piece.faceRig.cutEdges)) ? piece.faceRig.cutEdges.length : 0;
    const anchors = (piece._limbAnchors && piece._limbPolyLen === poly.length && piece._limbCutCount === cutCount)
      ? piece._limbAnchors
      : computeLimbAnchors(piece);

    const hex = baseHex || (BEM.CONFIG && BEM.CONFIG.PALETTE
      ? BEM.CONFIG.PALETTE[(piece.colorIdx || 0) % BEM.CONFIG.PALETTE.length]
      : '#ff9632');
    const isCharred = (piece.cookLevel || 0) >= 0.72;
    const pal = deriveLimbPalette(isCharred ? '#5a2614' : hex);
    const skinCss = rgbCss(pal.skin);
    const handCss = rgbCss(pal.hand);
    const shoeCss = rgbCss(pal.shoe);
    const outlineCss = rgbCss(pal.outline);

    const slab = (BEM.CONFIG && BEM.CONFIG.SLAB) || { depth: 0.38, bevelThickness: 0.082 };
    const totalH = (piece.extrudeH || slab.depth) + slab.bevelThickness * 1.4;
    const wyBase = piece.wy !== undefined ? piece.wy : CONFIG.GROUND_Y;
    const fScale = piece.body ? (piece.body.footprintScale || 1) : (piece.scale || 1);
    const pxUnit = Math.max(12, (scale || 40) * fScale);
    const invTuck = 1.0 - tuck;
    const pullIn = 1.0 - tuck * 0.24;
    const lenScale = 0.14 + 0.86 * invTuck;

    function drawOneLimb(anchor, isArm, yawDelta, pitchDelta) {
      if (!anchor) return;
      const baseYaw = Math.atan2(-anchor.dirZ, anchor.dirX);
      const yaw = baseYaw + yawDelta * invTuck;
      const pitch = (isArm ? -0.14 : -0.22) + pitchDelta * invTuck;
      const len = (isArm ? CONFIG.ARM_LENGTH : CONFIG.LEG_LENGTH) * lenScale;

      const sxLocal = anchor.x * pullIn;
      const szLocal = anchor.z * pullIn;
      const syLocal = isArm ? totalH * 0.44 : totalH * 0.24;

      const hLen = Math.cos(pitch) * len;
      const txLocal = sxLocal + Math.cos(yaw) * hLen;
      const tzLocal = szLocal - Math.sin(yaw) * hLen;
      const tyLocal = Math.max(0.02, syLocal + Math.sin(pitch) * len);

      const sW = toW([sxLocal, szLocal]);
      const tW = toW([txLocal, tzLocal]);
      const sP = proj(sW[0], wyBase + syLocal, sW[1]);
      const tP = proj(tW[0], wyBase + tyLocal, tW[1]);

      const stalkW = Math.max(3, CONFIG.LIMB_RADIUS * 2.05 * pxUnit * (0.55 + 0.45 * invTuck));
      const tipR = Math.max(2.5, (isArm ? CONFIG.HAND_RADIUS : CONFIG.FOOT_RADIUS) * pxUnit * (0.45 + 0.55 * invTuck));

      // Ground contact shadow under limb
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(42,22,10,0.22)';
      ctx.lineWidth = stalkW * 0.95;
      ctx.beginPath();
      ctx.moveTo(sP[0] - 3, sP[1] + 5);
      ctx.lineTo(tP[0] - 3, tP[1] + 5);
      ctx.stroke();

      // Limb outline + living skin stalk
      ctx.strokeStyle = outlineCss;
      ctx.lineWidth = stalkW + 2.2;
      ctx.beginPath();
      ctx.moveTo(sP[0], sP[1]);
      ctx.lineTo(tP[0], tP[1]);
      ctx.stroke();

      ctx.strokeStyle = skinCss;
      ctx.lineWidth = stalkW;
      ctx.beginPath();
      ctx.moveTo(sP[0], sP[1]);
      ctx.lineTo(tP[0], tP[1]);
      ctx.stroke();

      // Round hand ball or stubby shoe bulb
      ctx.fillStyle = isArm ? handCss : shoeCss;
      ctx.strokeStyle = outlineCss;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (isArm) {
        ctx.arc(tP[0], tP[1], tipR, 0, Math.PI * 2);
      } else {
        ctx.ellipse(tP[0], tP[1], tipR * 1.12, tipR * 0.88, 0, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Tiny glossy specular bead on hand/shoe
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.arc(tP[0] - tipR * 0.28, tP[1] - tipR * 0.28, Math.max(1.2, tipR * 0.28), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw legs first, then arms
    drawOneLimb(anchors.leftLeg, false, (pose.legLSwing || 0) * 0.34, (pose.legLSwing || 0) * 0.56);
    drawOneLimb(anchors.rightLeg, false, -(pose.legRSwing || 0) * 0.34, (pose.legRSwing || 0) * 0.56);
    drawOneLimb(
      anchors.leftArm,
      true,
      (pose.armLClutch || 0) * 1.18 + (pose.armLRotZ || 0) * 0.48,
      (pose.armLRotZ || 0) * 0.62
    );
    drawOneLimb(
      anchors.rightArm,
      true,
      -(pose.armRClutch || 0) * 1.18 + (pose.armRRotZ || 0) * 0.48,
      -(pose.armRRotZ || 0) * 0.62
    );
  }

  const LimbsAnimP3 = {
    CONFIG,
    computeLimbAnchors,
    buildLimbsGroup3D,
    applyLimbPose3D,
    initPieceEntrance,
    stepPieceAnimation,
    drawPieceLimbs2D,
    createDefaultLimbPose
  };

  BEM.LimbsAnimP3 = LimbsAnimP3;
  if (typeof module !== 'undefined' && module.exports) module.exports = LimbsAnimP3;
})(typeof window !== 'undefined' ? window : globalThis);
