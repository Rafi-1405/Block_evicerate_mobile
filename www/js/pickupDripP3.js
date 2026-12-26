/* Block Eviscerate Mobile — Phase 3 Pickup Drip & Persistent Floor Splatter System
 * Renders viscous chroma-juice droplets forming under lifted blocks (from actual
 * exposed cut seams or nervous intact undersides), falling under gravity, and
 * splatting onto the Wooden Puzzle Tray, Kitchen Butcher Board, or tiled Puzzle Floor.
 *
 * Strictly <= 2 GPU draw calls:
 *   1. Single pooled THREE.InstancedMesh (teardrop drips + hanging meniscus beads)
 *   2. Single pooled CanvasTexture floor splatter decal plane around the Puzzle Tray
 * Full PBR MeshPhysicalMaterial only. Chroma-Juice Only default (HSL derived).
 * Classic IIFE + CommonJS export (offline Android WebView safe).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    CUT_DRIP_INTERVAL_SEC: 0.14,
    CUT_DRIP_MIN_SEC: 0.11,
    CUT_DRIP_MAX_SEC: 0.20,
    INTACT_DRIP_INTERVAL_SEC: 0.44,
    INTACT_DRIP_MIN_SEC: 0.38,
    INTACT_DRIP_MAX_SEC: 0.55,
    GRAVITY: -20,
    MAX_DRIPS: 48,
    MAX_FLOOR_STAINS: 56,
    FLOOR_DECAL_SPAN: 10.5,
    LIFT_HEIGHT_THRESHOLD: 0.12,
    TRAUMA_HEAVY_THRESHOLD: 0.25,
    DROP_BASE_RADIUS: 0.056,
    CUT_SCALE_MIN: 0.96,
    CUT_SCALE_MAX: 1.40,
    INTACT_SCALE_MIN: 0.60,
    INTACT_SCALE_MAX: 0.88,
    INHERITED_VEL_FACTOR: 0.32,
    MAX_INHERITED_SPEED: 3.4,
    INITIAL_DROP_VY: -0.45,
    AUDIO_SPLAT_COOLDOWN_SEC: 0.085,
    AUDIO_INTENSITY_MIN: 0.28,
    AUDIO_INTENSITY_MAX: 0.48,
    FLOOR_DECAL_Y: 0.018,
    FLOOR_CANVAS_SIZE: 512,
    FLOOR_DRY_RATE: 0.16,
    FLOOR_DRY_REPAINT_SEC: 0.35,
    BEAD_STALE_SEC: 0.14
  };

  /* ---------- Deterministic PRNG ---------- */
  function createRng(seed) {
    let s = (seed >>> 0) || 1337;
    return function next() {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  /* ---------- Chroma-Juice Color Derivation (Zero Red Blood Default) ---------- */
  function resolveJuiceColors(pieceOrHex) {
    const C = BEM.CONFIG || { PALETTE: ['#ff9632'] };
    const pal = C.PALETTE || ['#ff9632'];
    let baseHex;
    if (typeof pieceOrHex === 'string') {
      baseHex = pieceOrHex;
    } else if (pieceOrHex && typeof pieceOrHex === 'object') {
      baseHex = pieceOrHex.colorHex || pieceOrHex.baseHex || pal[(pieceOrHex.colorIdx || 0) % pal.length];
    } else {
      baseHex = pal[0];
    }

    const mode = BEM.Phase2Contract && typeof BEM.Phase2Contract.getMeatRenderMode === 'function'
      ? BEM.Phase2Contract.getMeatRenderMode()
      : 'chroma-meat';

    if (mode === 'raw-anatomical' && BEM.WorldStore && typeof BEM.WorldStore.hslToRgb === 'function') {
      const deepRgb = BEM.WorldStore.hslToRgb(350, 0.74, 0.35);
      const brightRgb = BEM.WorldStore.hslToRgb(355, 0.78, 0.52);
      return {
        baseHex,
        juiceHex: BEM.WorldStore.rgbToHex(deepRgb),
        brightHex: BEM.WorldStore.rgbToHex(brightRgb)
      };
    }

    if (BEM.WorldStore && typeof BEM.WorldStore.deriveChromaJuice === 'function') {
      const cj = BEM.WorldStore.deriveChromaJuice(baseHex);
      return {
        baseHex: cj.base,
        juiceHex: cj.juiceHex,
        brightHex: cj.brightHex
      };
    }
    return { baseHex, juiceHex: baseHex, brightHex: baseHex };
  }

  /* ---------- Procedural Teardrop Geometry (Low-Poly Mobile Safe) ---------- */
  function createTeardropGeometry(radius) {
    const geo = new THREE.IcosahedronGeometry(radius, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const ny = y / Math.max(0.0001, radius); // -1 (bottom) .. +1 (top)
      if (ny > 0) {
        // Taper upper hemisphere into a smooth viscous neck
        const taper = 1.0 - 0.58 * ny * ny;
        x *= taper;
        z *= taper;
        y *= 1.52;
      } else {
        // Plump bulbous lower droplet belly
        const bulge = 1.0 + 0.14 * (1.0 - Math.abs(ny));
        x *= bulge;
        z *= bulge;
        y *= 0.92;
      }
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /* ---------- Piece Pose & Emission Point Helpers ---------- */
  function resolveRoom(piece, room, world) {
    if (room === 'puzzle' || room === 'kitchen' || room === 'bowl') return room;
    if (piece && (piece.roomLocation === 'kitchen' || piece.roomLocation === 'bowl' || piece.roomLocation === 'puzzle')) {
      return piece.roomLocation;
    }
    if (piece && piece.body) return 'kitchen';
    if (world && world.activeStation) return world.activeStation;
    return 'puzzle';
  }

  function extractPiecePose(piece) {
    const b = piece && piece.body;
    const x = b && typeof b.x === 'number' ? b.x : (typeof piece.wx === 'number' ? piece.wx : 0);
    const y = b && typeof b.y === 'number' ? b.y : (typeof piece.wy === 'number' ? piece.wy : 0);
    const z = b && typeof b.z === 'number' ? b.z : (typeof piece.wz === 'number' ? piece.wz : 0);
    const rot = b && typeof b.rotY === 'number' ? b.rotY : (typeof piece.rot === 'number' ? piece.rot : 0);
    const scale = b && typeof b.footprintScale === 'number'
      ? b.footprintScale
      : (typeof piece.scale === 'number' ? piece.scale : 1.0);
    const vx = b && typeof b.vx === 'number' ? b.vx : 0;
    const vz = b && typeof b.vz === 'number' ? b.vz : 0;
    return { x, y, z, rot, scale, vx, vz, hasBodyVel: !!(b && typeof b.vx === 'number') };
  }

  function localToWorldXZ(lx, lz, pose) {
    const cr = Math.cos(pose.rot);
    const sr = Math.sin(pose.rot);
    return [
      pose.x + (lx * cr - lz * sr) * pose.scale,
      pose.z + (lx * sr + lz * cr) * pose.scale
    ];
  }

  function pickLocalDripAnchor(piece, isHeavy, rng) {
    const cutEdges = (piece && piece.faceRig && Array.isArray(piece.faceRig.cutEdges) && piece.faceRig.cutEdges.length)
      ? piece.faceRig.cutEdges
      : (piece && Array.isArray(piece.cutEdges) && piece.cutEdges.length ? piece.cutEdges : null);

    // 1. Cut/wounded pieces emit directly along their exposed cut seam polyline!
    if (isHeavy && cutEdges && cutEdges.length > 0) {
      const edge = cutEdges[Math.floor(rng() * cutEdges.length)];
      if (edge && Array.isArray(edge.jagged) && edge.jagged.length >= 2) {
        const segIdx = Math.floor(rng() * (edge.jagged.length - 1));
        const p0 = edge.jagged[segIdx];
        const p1 = edge.jagged[segIdx + 1];
        const t = 0.15 + rng() * 0.70;
        return [
          p0[0] + (p1[0] - p0[0]) * t,
          p0[1] + (p1[1] - p0[1]) * t
        ];
      }
      if (edge && Array.isArray(edge.a) && Array.isArray(edge.b)) {
        const t = 0.15 + rng() * 0.70;
        return [
          edge.a[0] + (edge.b[0] - edge.a[0]) * t,
          edge.a[1] + (edge.b[1] - edge.a[1]) * t
        ];
      }
    }

    // 2. Intact or seam-less pieces emit from their underside polygon perimeter!
    const poly = (piece && (piece.deformedPoly || piece.polygon || piece.poly)) || null;
    if (Array.isArray(poly) && poly.length >= 3) {
      const idx = Math.floor(rng() * poly.length);
      const a = poly[idx];
      const b = poly[(idx + 1) % poly.length];
      const t = rng();
      const inset = isHeavy ? 0.88 : 0.76;
      return [
        (a[0] + (b[0] - a[0]) * t) * inset,
        (a[1] + (b[1] - a[1]) * t) * inset
      ];
    }

    // 3. Fallback underside ring around piece center
    const ang = rng() * Math.PI * 2;
    const rad = isHeavy ? (0.18 + rng() * 0.22) : (0.10 + rng() * 0.18);
    return [Math.cos(ang) * rad, Math.sin(ang) * rad];
  }

  /* ---------- Surface Height & Landing Classification ---------- */
  function getSurfaceInfo(wx, wz, room) {
    const C = BEM.CONFIG || {
      BOARD: { insetWorld: 4.3, surfY: 0.14 },
      STATIONS: { kitchenX: 13.5 },
      PHYSICS: { boardHalfW: 3.35, boardHalfD: 2.35 }
    };
    const insetHalf = (C.BOARD && C.BOARD.insetWorld ? C.BOARD.insetWorld : 4.3) * 0.5;
    const traySurfY = C.BOARD && typeof C.BOARD.surfY === 'number' ? C.BOARD.surfY : 0.14;
    const kx = C.STATIONS && typeof C.STATIONS.kitchenX === 'number' ? C.STATIONS.kitchenX : 13.5;
    const bhw = C.PHYSICS && typeof C.PHYSICS.boardHalfW === 'number' ? C.PHYSICS.boardHalfW : 3.35;
    const bhd = C.PHYSICS && typeof C.PHYSICS.boardHalfD === 'number' ? C.PHYSICS.boardHalfD : 2.35;

    if (room === 'kitchen') {
      const onBoard = Math.abs(wx - kx) <= bhw + 0.35 && Math.abs(wz) <= bhd + 0.35;
      return {
        surfaceY: onBoard ? 0.16 : 0.08,
        surfaceKind: onBoard ? 'kitchen-board' : 'kitchen-counter'
      };
    }

    if (room === 'bowl') {
      return {
        surfaceY: 0.10,
        surfaceKind: 'bowl'
      };
    }

    // Puzzle station: inside Wooden Puzzle Tray vs tiled floor outside
    const insideTray = Math.abs(wx) <= insetHalf && Math.abs(wz) <= insetHalf;
    return {
      surfaceY: insideTray ? traySurfY : 0.02,
      surfaceKind: insideTray ? 'puzzle-tray' : 'puzzle-floor'
    };
  }

  /* ---------- Multi-Lobe Cartoon Splatter Shape Generator ---------- */
  function buildSplatterShape(seed) {
    const rng = createRng(seed);
    const lobeCount = 7 + Math.floor(rng() * 3); // 7..9 organic lobes
    const lobes = [];
    for (let i = 0; i < lobeCount; i++) {
      const ang = (i / lobeCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
      const rad = 0.72 + rng() * 0.52;
      lobes.push({ ang, rad });
    }
    const satCount = 3 + Math.floor(rng() * 3); // 3..5 satellite droplets
    const satellites = [];
    for (let i = 0; i < satCount; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = 1.25 + rng() * 0.92;
      const rScale = 0.14 + rng() * 0.19;
      satellites.push({ ang, dist, rScale });
    }
    return { lobes, satellites };
  }

  function traceMultiLobePath(ctx, cx, cy, rx, ry, lobes) {
    const n = lobes.length;
    if (n < 3) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      return;
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      const lb = lobes[i];
      pts.push([
        cx + Math.cos(lb.ang) * rx * lb.rad,
        cy + Math.sin(lb.ang) * ry * lb.rad
      ]);
    }
    ctx.beginPath();
    const last = pts[n - 1];
    const first = pts[0];
    ctx.moveTo((last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5);
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const mx = (curr[0] + next[0]) * 0.5;
      const my = (curr[1] + next[1]) * 0.5;
      ctx.quadraticCurveTo(curr[0], curr[1], mx, my);
    }
    ctx.closePath();
  }

  /* ---------- Controller Factory ---------- */
  function createPickupDripController(scene, opts = {}) {
    const cfg = Object.assign({}, CONFIG, opts.config || {});
    const maxDrips = Math.max(8, cfg.MAX_DRIPS | 0);
    const maxFloorStains = Math.max(8, cfg.MAX_FLOOR_STAINS | 0);
    const span = Math.max(4.0, cfg.FLOOR_DECAL_SPAN);
    const hasThree = typeof THREE !== 'undefined';
    const rng = createRng(opts.seed || 202603);

    let simTime = 0;
    let totalDripped = 0;
    let totalSplatted = 0;
    let activeDrips = 0;
    let nextStainId = 1;
    let lastSplatAudioTime = -10;
    let dryRepaintAccum = 0;

    // SoA droplet pool (zero per-frame heap allocations)
    const active = new Uint8Array(maxDrips);
    const isHeavyArr = new Uint8Array(maxDrips);
    const posX = new Float32Array(maxDrips);
    const posY = new Float32Array(maxDrips);
    const posZ = new Float32Array(maxDrips);
    const velX = new Float32Array(maxDrips);
    const velY = new Float32Array(maxDrips);
    const velZ = new Float32Array(maxDrips);
    const dropScale = new Float32Array(maxDrips);
    const roomArr = new Array(maxDrips);
    const baseHexArr = new Array(maxDrips);
    const juiceHexArr = new Array(maxDrips);
    const brightHexArr = new Array(maxDrips);
    const metaArr = new Array(maxDrips);
    let ringCursor = 0;

    // Active held-piece drip states & hanging meniscus beads
    const heldStates = new Map();

    // Persistent floor splatters ring buffer
    const floorStains = [];
    let floorDecalDirty = false;

    // GPU Resources (strictly <= 2 draw calls when scene != null)
    let dripGeo = null;
    let dripMat = null;
    let dripInst = null;
    let floorCanvas = null;
    let floorCtx = null;
    let floorTex = null;
    let floorGeo = null;
    let floorMat = null;
    let floorMesh = null;
    let drawCalls = 0;

    // Pre-allocated Three.js math scratchpad
    const _mat4 = hasThree ? new THREE.Matrix4() : null;
    const _pos = hasThree ? new THREE.Vector3() : null;
    const _quat = hasThree ? new THREE.Quaternion() : null;
    const _scl = hasThree ? new THREE.Vector3() : null;
    const _zeroScl = hasThree ? new THREE.Vector3(0, 0, 0) : null;
    const _dir = hasThree ? new THREE.Vector3() : null;
    const _downAxis = hasThree ? new THREE.Vector3(0, -1, 0) : null;
    const _color = hasThree ? new THREE.Color() : null;
    let matrixDirty = false;
    let colorDirty = false;

    if (hasThree && scene) {
      // Draw Call #1: Pooled InstancedMesh for teardrop drips + hanging beads
      dripGeo = createTeardropGeometry(cfg.DROP_BASE_RADIUS);
      dripMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.08,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05
      });
      dripInst = new THREE.InstancedMesh(dripGeo, dripMat, maxDrips);
      dripInst.name = 'BEM_PickupDripInstP3';
      dripInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      dripInst.frustumCulled = false;

      _pos.set(0, -100, 0);
      _quat.identity();
      _mat4.compose(_pos, _quat, _zeroScl);
      _color.setRGB(1, 1, 1);
      for (let i = 0; i < maxDrips; i++) {
        dripInst.setMatrixAt(i, _mat4);
        dripInst.setColorAt(i, _color);
      }
      dripInst.instanceMatrix.needsUpdate = true;
      if (dripInst.instanceColor) dripInst.instanceColor.needsUpdate = true;
      scene.add(dripInst);
      drawCalls++;

      // Draw Call #2: Pooled CanvasTexture Floor Splatter Decal Plane around Puzzle Tray
      if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        floorCanvas = document.createElement('canvas');
        floorCanvas.width = cfg.FLOOR_CANVAS_SIZE;
        floorCanvas.height = cfg.FLOOR_CANVAS_SIZE;
        floorCtx = floorCanvas.getContext('2d');
        floorTex = new THREE.CanvasTexture(floorCanvas);
        floorTex.needsUpdate = true;
      }
      floorGeo = new THREE.PlaneGeometry(span, span);
      floorMat = new THREE.MeshPhysicalMaterial({
        map: floorTex || null,
        transparent: true,
        opacity: floorTex ? 1.0 : 0.0,
        depthWrite: false,
        roughness: 0.26,
        metalness: 0.0,
        clearcoat: 0.62,
        clearcoatRoughness: 0.14,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.name = 'BEM_FloorSplatterDecalP3';
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.set(0, cfg.FLOOR_DECAL_Y, 0);
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);
      drawCalls++;
    }

    function repaintFloorDecal() {
      if (!floorCtx || !floorCanvas) {
        floorDecalDirty = false;
        return;
      }
      const W = floorCanvas.width;
      const H = floorCanvas.height;
      floorCtx.clearRect(0, 0, W, H);
      const halfSpan = span * 0.5;
      const pxPerUnit = W / span;

      for (let i = 0; i < floorStains.length; i++) {
        const st = floorStains[i];
        const cx = ((st.x + halfSpan) / span) * W;
        const cy = ((st.z + halfSpan) / span) * H;
        const rPx = Math.max(4, st.radius * pxPerUnit);
        if (cx + rPx * 3 < 0 || cx - rPx * 3 > W || cy + rPx * 3 < 0 || cy - rPx * 3 > H) continue;

        const wet = st.wetness;
        floorCtx.save();
        // Main cartoon splatter blotch
        floorCtx.globalAlpha = 0.42 + wet * 0.44;
        floorCtx.fillStyle = st.colorHex;
        traceMultiLobePath(floorCtx, cx, cy, rPx, rPx, st.shape.lobes);
        floorCtx.fill();

        // Subtle dried rim stroke
        floorCtx.globalAlpha = 0.22 + (1 - wet) * 0.25;
        floorCtx.strokeStyle = st.colorHex;
        floorCtx.lineWidth = Math.max(1.2, rPx * 0.11);
        floorCtx.stroke();

        // Glossy specular highlight crescent while wet
        if (wet > 0.22) {
          floorCtx.globalAlpha = wet * 0.46;
          floorCtx.fillStyle = '#ffffff';
          floorCtx.beginPath();
          floorCtx.ellipse(cx - rPx * 0.24, cy - rPx * 0.22, rPx * 0.28, rPx * 0.14, -0.5, 0, Math.PI * 2);
          floorCtx.fill();
        }

        // Orbiting satellite micro-drops
        floorCtx.fillStyle = st.colorHex;
        floorCtx.globalAlpha = 0.38 + wet * 0.44;
        const sats = st.shape.satellites;
        for (let s = 0; s < sats.length; s++) {
          const sat = sats[s];
          const sx = cx + Math.cos(sat.ang) * rPx * sat.dist;
          const sy = cy + Math.sin(sat.ang) * rPx * sat.dist;
          const sr = Math.max(1.8, rPx * sat.rScale);
          floorCtx.beginPath();
          floorCtx.arc(sx, sy, sr, 0, Math.PI * 2);
          floorCtx.fill();
        }
        floorCtx.restore();
      }

      if (floorTex) floorTex.needsUpdate = true;
      floorDecalDirty = false;
    }

    function addFloorStain(wx, wz, colorHex, radius, brightHexOpt) {
      if (floorStains.length >= maxFloorStains) {
        floorStains.shift();
      }
      const cols = resolveJuiceColors(colorHex);
      const id = nextStainId++;
      const stain = {
        id,
        x: wx,
        z: wz,
        radius: Math.max(0.10, typeof radius === 'number' ? radius : 0.24),
        colorHex: cols.juiceHex,
        brightHex: brightHexOpt || cols.brightHex,
        wetness: 1.0,
        seed: (id * 7919) % 100000,
        shape: buildSplatterShape(id * 4999 + 17),
        createdAt: simTime
      };
      floorStains.push(stain);
      floorDecalDirty = true;
      repaintFloorDecal();
      return stain;
    }

    function clearFloorStains() {
      floorStains.length = 0;
      floorDecalDirty = true;
      repaintFloorDecal();
    }

    function pickNextInterval(isHeavy) {
      if (isHeavy) {
        const lo = cfg.CUT_DRIP_MIN_SEC;
        const hi = cfg.CUT_DRIP_MAX_SEC;
        // Centered gently around CUT_DRIP_INTERVAL_SEC
        const u = (rng() + rng()) * 0.5;
        return clamp(lo + u * (hi - lo), lo, hi);
      }
      const lo = cfg.INTACT_DRIP_MIN_SEC;
      const hi = cfg.INTACT_DRIP_MAX_SEC;
      const u = (rng() + rng()) * 0.5;
      return clamp(lo + u * (hi - lo), lo, hi);
    }

    function allocateDripSlot() {
      for (let k = 0; k < maxDrips; k++) {
        const idx = (ringCursor + k) % maxDrips;
        if (!active[idx]) {
          ringCursor = (idx + 1) % maxDrips;
          return idx;
        }
      }
      const idx = ringCursor;
      ringCursor = (ringCursor + 1) % maxDrips;
      return idx;
    }

    function spawnDroplet(x, y, z, vx, vy, vz, room, cols, isHeavy, pieceMeta) {
      const idx = allocateDripSlot();
      const wasActive = active[idx] === 1;
      active[idx] = 1;
      if (!wasActive) activeDrips++;
      isHeavyArr[idx] = isHeavy ? 1 : 0;
      posX[idx] = x;
      posY[idx] = y;
      posZ[idx] = z;
      velX[idx] = clamp(vx, -cfg.MAX_INHERITED_SPEED, cfg.MAX_INHERITED_SPEED);
      velY[idx] = vy;
      velZ[idx] = clamp(vz, -cfg.MAX_INHERITED_SPEED, cfg.MAX_INHERITED_SPEED);
      dropScale[idx] = isHeavy
        ? (cfg.CUT_SCALE_MIN + rng() * (cfg.CUT_SCALE_MAX - cfg.CUT_SCALE_MIN))
        : (cfg.INTACT_SCALE_MIN + rng() * (cfg.INTACT_SCALE_MAX - cfg.INTACT_SCALE_MIN));
      roomArr[idx] = room;
      baseHexArr[idx] = cols.baseHex;
      juiceHexArr[idx] = cols.juiceHex;
      brightHexArr[idx] = cols.brightHex;
      metaArr[idx] = pieceMeta;
      totalDripped++;

      if (dripInst) {
        _color.set(cols.juiceHex);
        dripInst.setColorAt(idx, _color);
        colorDirty = true;
      }
      matrixDirty = true;
      return idx;
    }

    function buildPieceMeta(piece, room, wx) {
      if (BEM.AudioBus && typeof BEM.AudioBus.payloadFromPiece === 'function') {
        return BEM.AudioBus.payloadFromPiece(piece, { room, worldX: wx });
      }
      return {
        blockId: piece && piece.id !== undefined ? piece.id : null,
        room,
        blockMass: piece && typeof piece.blockMass === 'number' ? piece.blockMass : 1.0,
        traumaLevel: piece && typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0.0,
        hasMouth: piece && piece.hasMouth !== undefined ? !!piece.hasMouth : true,
        isMouthBisected: !!(piece && piece.isMouthBisected),
        voiceArchetype: (piece && piece.voiceArchetype) || 'cute',
        worldX: wx
      };
    }

    function updateHeldPiece(piece, dt, room, world, hooks) {
      if (!piece) return 0;
      const sdt = Math.min(0.1, Math.max(0, dt || 0));
      const resolvedRoom = resolveRoom(piece, room, world);
      const pose = extractPiecePose(piece);
      const surf = getSurfaceInfo(pose.x, pose.z, resolvedRoom);
      const key = piece.id !== undefined && piece.id !== null ? piece.id : piece;

      // Only drip when lifted cleanly above the surface
      if (pose.y <= surf.surfaceY + cfg.LIFT_HEIGHT_THRESHOLD) {
        heldStates.delete(key);
        return 0;
      }

      const isHeavy = !!(
        piece.isCut ||
        (piece.wetnessTimer || 0) > 0 ||
        (piece.traumaLevel || 0) >= cfg.TRAUMA_HEAVY_THRESHOLD
      );
      const cols = resolveJuiceColors(piece);

      let st = heldStates.get(key);
      if (!st) {
        const firstInterval = pickNextInterval(isHeavy);
        st = {
          pieceId: piece.id !== undefined ? piece.id : null,
          room: resolvedRoom,
          interval: firstInterval,
          timer: firstInterval * 0.42, // prompt first droplet upon lift
          anchorLocal: pickLocalDripAnchor(piece, isHeavy, rng),
          prevX: pose.x,
          prevZ: pose.z,
          lastSeen: simTime,
          isHeavy,
          bead: {
            pieceId: piece.id !== undefined ? piece.id : null,
            room: resolvedRoom,
            x: pose.x,
            y: pose.y,
            z: pose.z,
            radius: cfg.DROP_BASE_RADIUS,
            growth: 0.25,
            colorHex: cols.juiceHex,
            brightHex: cols.brightHex,
            isHeavy
          }
        };
        heldStates.set(key, st);
      }

      // Compute inherited drag velocity from piece movement or rigid body
      let dragVx = pose.vx;
      let dragVz = pose.vz;
      if (!pose.hasBodyVel && sdt > 0.0001) {
        dragVx = (pose.x - st.prevX) / sdt;
        dragVz = (pose.z - st.prevZ) / sdt;
      }
      st.prevX = pose.x;
      st.prevZ = pose.z;
      st.room = resolvedRoom;
      st.isHeavy = isHeavy;
      st.lastSeen = simTime;

      const [anchorWX, anchorWZ] = localToWorldXZ(st.anchorLocal[0], st.anchorLocal[1], pose);
      const beadY = Math.max(surf.surfaceY + 0.05, pose.y - 0.02);

      st.timer -= sdt;
      let spawned = 0;

      while (st.timer <= 0) {
        const [emitX, emitZ] = localToWorldXZ(st.anchorLocal[0], st.anchorLocal[1], pose);
        const emitY = Math.max(surf.surfaceY + 0.06, pose.y - 0.03);
        const meta = buildPieceMeta(piece, resolvedRoom, emitX);
        spawnDroplet(
          emitX,
          emitY,
          emitZ,
          dragVx * cfg.INHERITED_VEL_FACTOR + (rng() - 0.5) * 0.22,
          cfg.INITIAL_DROP_VY,
          dragVz * cfg.INHERITED_VEL_FACTOR + (rng() - 0.5) * 0.22,
          resolvedRoom,
          cols,
          isHeavy,
          meta
        );
        spawned++;

        if (hooks && typeof hooks.onDrip === 'function') {
          hooks.onDrip(emitX, emitY, emitZ, cols.juiceHex, resolvedRoom, isHeavy);
        }

        // Advance to next cut-seam / underside emission anchor
        st.anchorLocal = pickLocalDripAnchor(piece, isHeavy, rng);
        st.interval = pickNextInterval(isHeavy);
        st.timer += st.interval;
        if (spawned >= 3) {
          st.timer = st.interval;
          break;
        }
      }

      // Update live hanging meniscus bead (swells smoothly toward detachment)
      const [nextWX, nextWZ] = localToWorldXZ(st.anchorLocal[0], st.anchorLocal[1], pose);
      const growth = clamp(1.0 - (st.timer / Math.max(0.05, st.interval)), 0.16, 1.0);
      const scaleMult = isHeavy ? 1.08 : 0.72;
      st.bead.room = resolvedRoom;
      st.bead.x = spawned > 0 ? nextWX : anchorWX;
      st.bead.y = beadY - growth * 0.045;
      st.bead.z = spawned > 0 ? nextWZ : anchorWZ;
      st.bead.growth = growth;
      st.bead.radius = cfg.DROP_BASE_RADIUS * scaleMult * (0.45 + growth * 0.75);
      st.bead.colorHex = cols.juiceHex;
      st.bead.brightHex = cols.brightHex;
      st.bead.isHeavy = isHeavy;
      matrixDirty = true;

      return spawned;
    }

    function emitThrottledSplatAudio(meta, room, wx, isHeavy, impactSpeed) {
      if (!BEM.AudioBus || typeof BEM.AudioBus.emit !== 'function') return;
      if (simTime - lastSplatAudioTime < cfg.AUDIO_SPLAT_COOLDOWN_SEC) return;
      lastSplatAudioTime = simTime;

      const speedFrac = clamp((Math.abs(impactSpeed) - 2.0) / 8.0, 0, 1);
      const baseInt = isHeavy ? 0.36 : 0.28;
      const intensity = clamp(
        baseInt + speedFrac * (cfg.AUDIO_INTENSITY_MAX - baseInt),
        cfg.AUDIO_INTENSITY_MIN,
        cfg.AUDIO_INTENSITY_MAX
      );

      const payload = Object.assign({}, meta || {}, {
        room,
        worldX: wx,
        intensity
      });
      BEM.AudioBus.emit('VISCERA_SPLAT', payload);
    }

    function syncInstancedMesh() {
      if (!dripInst) return;

      // 1. Place all active falling teardrops stretched along velocity vector
      for (let i = 0; i < maxDrips; i++) {
        if (!active[i]) continue;
        const speed = Math.hypot(velX[i], velY[i], velZ[i]);
        const stretchY = clamp(1.12 + speed * 0.11, 1.12, 2.85);
        const squeezeXZ = 1.0 / Math.sqrt(stretchY);
        const s = dropScale[i];

        _pos.set(posX[i], posY[i], posZ[i]);
        if (speed > 0.05) {
          _dir.set(velX[i] / speed, velY[i] / speed, velZ[i] / speed);
          _quat.setFromUnitVectors(_downAxis, _dir);
        } else {
          _quat.identity();
        }
        _scl.set(s * squeezeXZ, s * stretchY, s * squeezeXZ);
        _mat4.compose(_pos, _quat, _scl);
        dripInst.setMatrixAt(i, _mat4);
      }

      // 2. Render active hanging meniscus beads in inactive slots (still 1 draw call!)
      const beadList = [];
      heldStates.forEach(st => beadList.push(st.bead));
      let beadCursor = 0;

      for (let i = 0; i < maxDrips; i++) {
        if (active[i]) continue;
        if (beadCursor < beadList.length) {
          const b = beadList[beadCursor++];
          const s = (b.radius / cfg.DROP_BASE_RADIUS);
          const elongate = 0.85 + b.growth * 0.72;
          _pos.set(b.x, b.y, b.z);
          _quat.identity();
          _scl.set(s * 0.92, s * elongate, s * 0.92);
          _mat4.compose(_pos, _quat, _scl);
          dripInst.setMatrixAt(i, _mat4);
          _color.set(b.colorHex);
          dripInst.setColorAt(i, _color);
          colorDirty = true;
        } else {
          _pos.set(0, -100, 0);
          _quat.identity();
          _mat4.compose(_pos, _quat, _zeroScl);
          dripInst.setMatrixAt(i, _mat4);
        }
      }

      dripInst.instanceMatrix.needsUpdate = true;
      if (colorDirty && dripInst.instanceColor) {
        dripInst.instanceColor.needsUpdate = true;
        colorDirty = false;
      }
      matrixDirty = false;
    }

    function step(dt, world, hooks) {
      const sdt = Math.min(0.08, Math.max(0, dt || 0));
      simTime += sdt;

      // Prune hanging beads for pieces that were released
      if (heldStates.size > 0) {
        heldStates.forEach((st, key) => {
          if (simTime - st.lastSeen > cfg.BEAD_STALE_SEC) {
            heldStates.delete(key);
            matrixDirty = true;
          }
        });
      }

      const onSplatHook = (hooks && typeof hooks.onSplat === 'function')
        ? hooks.onSplat
        : (typeof opts.onSplat === 'function' ? opts.onSplat : null);

      // Step falling droplets under gravity (even after piece release!)
      for (let i = 0; i < maxDrips; i++) {
        if (!active[i]) continue;
        velY[i] += cfg.GRAVITY * sdt;
        posX[i] += velX[i] * sdt;
        posY[i] += velY[i] * sdt;
        posZ[i] += velZ[i] * sdt;
        matrixDirty = true;

        const rm = roomArr[i];
        const surf = getSurfaceInfo(posX[i], posZ[i], rm);
        if (posY[i] <= surf.surfaceY) {
          const sx = posX[i];
          const sz = posZ[i];
          const isHeavy = isHeavyArr[i] === 1;
          const baseHex = baseHexArr[i];
          const juiceHex = juiceHexArr[i];
          const brightHex = brightHexArr[i];
          const impactVy = velY[i];
          const meta = metaArr[i];
          const splatRadius = (isHeavy ? 0.24 : 0.14) * dropScale[i];

          active[i] = 0;
          activeDrips = Math.max(0, activeDrips - 1);
          totalSplatted++;

          // Route splatter stain by landing surface
          if (surf.surfaceKind === 'puzzle-tray') {
            if (world && typeof world.addTrayStain === 'function') {
              world.addTrayStain(sx, sz, baseHex, splatRadius, isHeavy ? 0.88 : 0.62);
            }
          } else if (surf.surfaceKind === 'kitchen-board' || surf.surfaceKind === 'kitchen-counter') {
            if (world && typeof world.addKitchenPuddle === 'function') {
              world.addKitchenPuddle(sx, sz, baseHex, splatRadius, false);
            }
          } else if (surf.surfaceKind === 'puzzle-floor') {
            addFloorStain(sx, sz, baseHex, splatRadius, brightHex);
          }

          if (onSplatHook) {
            onSplatHook(sx, sz, juiceHex, splatRadius, surf.surfaceKind, rm);
          }

          emitThrottledSplatAudio(meta, rm, sx, isHeavy, impactVy);
        }
      }

      // Slowly dry persistent floor splatters from glossy wet -> matte dried stains
      if (floorStains.length > 0 && sdt > 0) {
        let anyWet = false;
        const dryDelta = sdt * cfg.FLOOR_DRY_RATE;
        for (let i = 0; i < floorStains.length; i++) {
          const st = floorStains[i];
          if (st.wetness > 0.18) {
            st.wetness = Math.max(0.18, st.wetness - dryDelta);
            anyWet = true;
          }
        }
        if (anyWet) {
          dryRepaintAccum += sdt;
          if (dryRepaintAccum >= cfg.FLOOR_DRY_REPAINT_SEC) {
            dryRepaintAccum = 0;
            floorDecalDirty = true;
          }
        }
      }

      if (floorDecalDirty) {
        repaintFloorDecal();
      }
      if (matrixDirty || activeDrips > 0 || heldStates.size > 0) {
        syncInstancedMesh();
      }

      return activeDrips;
    }

    function getHangingBeads() {
      const out = [];
      heldStates.forEach(st => {
        out.push({
          pieceId: st.bead.pieceId,
          room: st.bead.room,
          x: st.bead.x,
          y: st.bead.y,
          z: st.bead.z,
          radius: st.bead.radius,
          growth: st.bead.growth,
          colorHex: st.bead.colorHex,
          brightHex: st.bead.brightHex,
          isHeavy: st.bead.isHeavy
        });
      });
      return out;
    }

    function getFloorStains() {
      return floorStains;
    }

    /* ---------- Obscura 2D Fallback Renderer ---------- */
    function draw2D(ctx, proj, scale, activeStation) {
      if (!ctx || typeof proj !== 'function') return;
      const sc = scale || 40;
      const station = activeStation || 'puzzle';

      ctx.save();

      // 1. Persistent Floor Splatters on tiled floor around Puzzle Tray
      if (station === 'puzzle' && floorStains.length > 0) {
        for (let i = 0; i < floorStains.length; i++) {
          const st = floorStains[i];
          const p = proj(st.x, cfg.FLOOR_DECAL_Y, st.z);
          if (!p) continue;
          const rx = Math.max(4.5, st.radius * sc * 0.86);
          const ry = rx * 0.78;

          ctx.save();
          ctx.globalAlpha = 0.40 + st.wetness * 0.44;
          ctx.fillStyle = st.colorHex;
          traceMultiLobePath(ctx, p[0], p[1], rx, ry, st.shape.lobes);
          ctx.fill();

          if (st.wetness > 0.22) {
            ctx.globalAlpha = st.wetness * 0.48;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.ellipse(p[0] - rx * 0.24, p[1] - ry * 0.20, rx * 0.26, ry * 0.14, -0.4, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = st.colorHex;
          ctx.globalAlpha = 0.36 + st.wetness * 0.44;
          const sats = st.shape.satellites;
          for (let s = 0; s < sats.length; s++) {
            const sat = sats[s];
            const sx = p[0] + Math.cos(sat.ang) * rx * sat.dist;
            const sy = p[1] + Math.sin(sat.ang) * ry * sat.dist;
            const sr = Math.max(1.5, rx * sat.rScale);
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }

      // 2. Hanging Meniscus Beads under lifted blocks
      heldStates.forEach(st => {
        const b = st.bead;
        if (activeStation && b.room !== activeStation) return;
        const p = proj(b.x, b.y, b.z);
        if (!p) return;
        const r = Math.max(2.4, b.radius * sc * 1.15);
        const h = r * (1.0 + b.growth * 0.85);
        ctx.save();
        ctx.fillStyle = b.colorHex;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1] - h * 0.95);
        ctx.quadraticCurveTo(p[0] + r * 0.95, p[1], p[0], p[1] + h * 0.72);
        ctx.quadraticCurveTo(p[0] - r * 0.95, p[1], p[0], p[1] - h * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.beginPath();
        ctx.ellipse(p[0] - r * 0.22, p[1] + h * 0.05, r * 0.24, r * 0.34, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 3. Falling Stretched Teardrop Droplets
      if (activeDrips > 0) {
        for (let i = 0; i < maxDrips; i++) {
          if (!active[i]) continue;
          if (activeStation && roomArr[i] !== activeStation) continue;
          const p = proj(posX[i], posY[i], posZ[i]);
          if (!p) continue;
          const pNext = proj(posX[i] + velX[i] * 0.025, posY[i] + velY[i] * 0.025, posZ[i] + velZ[i] * 0.025);
          const ang = pNext ? Math.atan2(pNext[1] - p[1], pNext[0] - p[0]) - Math.PI * 0.5 : 0;
          const speed = Math.hypot(velX[i], velY[i], velZ[i]);
          const r = Math.max(3.2, dropScale[i] * cfg.DROP_BASE_RADIUS * sc * 1.45);
          const stretch = clamp(1.15 + speed * 0.12, 1.15, 2.65);
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const dp = (lx, ly) => [p[0] + lx * ca - ly * sa, p[1] + lx * sa + ly * ca];

          ctx.save();
          ctx.fillStyle = juiceHexArr[i];
          const topPt = dp(0, -r * stretch * 1.15);
          const rightCtrl = dp(r * 0.95, 0);
          const botPt = dp(0, r * 0.90);
          const leftCtrl = dp(-r * 0.95, 0);
          ctx.beginPath();
          ctx.moveTo(topPt[0], topPt[1]);
          ctx.quadraticCurveTo(rightCtrl[0], rightCtrl[1], botPt[0], botPt[1]);
          ctx.quadraticCurveTo(leftCtrl[0], leftCtrl[1], topPt[0], topPt[1]);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = 'rgba(40, 20, 10, 0.25)';
          ctx.lineWidth = 1.0;
          ctx.stroke();
          const hl = dp(-r * 0.22, r * 0.14);
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          ctx.beginPath();
          ctx.arc(hl[0], hl[1], Math.max(1.2, r * 0.26), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();
    }

    function getStats() {
      return {
        activeDrips,
        totalDripped,
        totalSplatted,
        floorStainCount: floorStains.length,
        drawCalls
      };
    }

    function dispose() {
      if (dripInst) {
        if (dripInst.parent) dripInst.parent.remove(dripInst);
        dripInst = null;
      }
      if (dripGeo) { dripGeo.dispose(); dripGeo = null; }
      if (dripMat) { dripMat.dispose(); dripMat = null; }
      if (floorMesh) {
        if (floorMesh.parent) floorMesh.parent.remove(floorMesh);
        floorMesh = null;
      }
      if (floorGeo) { floorGeo.dispose(); floorGeo = null; }
      if (floorMat) { floorMat.dispose(); floorMat = null; }
      if (floorTex) { floorTex.dispose(); floorTex = null; }
      floorCanvas = null;
      floorCtx = null;
      drawCalls = 0;
      active.fill(0);
      activeDrips = 0;
      heldStates.clear();
      floorStains.length = 0;
    }

    return {
      updateHeldPiece,
      step,
      addFloorStain,
      clearFloorStains,
      getHangingBeads,
      getFloorStains,
      draw2D,
      getStats,
      dispose
    };
  }

  const PickupDripP3 = {
    CONFIG,
    resolveJuiceColors,
    getSurfaceInfo,
    createPickupDripController
  };

  BEM.PickupDripP3 = PickupDripP3;
  if (typeof module !== 'undefined' && module.exports) module.exports = PickupDripP3;
})(typeof window !== 'undefined' ? window : globalThis);
