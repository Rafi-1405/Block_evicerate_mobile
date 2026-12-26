/* Block Eviscerate Mobile — Phase 3 Pick-First Close-Up Cut Stage & Procedural Articulated 3D Tools
 * Implements:
 * 1. Articulated offline procedural Three.js (r128) PBR 3D tool models (MeshPhysicalMaterial only, zero external assets):
 *    - 3D Scissors: beveled coral-orange (#ef5b3a) looped finger rings with real elliptical holes,
 *      dual pivoting brushed-steel blades around a brass/steel center rivet, and chroma-juice blade grime.
 *    - 3D Chef Knife: curved beveled chef blade, honed edge strip, stainless bolster, contoured walnut handle + 3 brass rivets + grime.
 *    - 3D Butcher Cleaver: heavy rectangular beveled blade with circular top hang-hole, brass collar, riveted wood grip + grime.
 * 2. Pick-First Close-Up Cut Stage FSM (`idle -> pick -> aim -> cutting -> post_cut -> idle`):
 *    - Forces block pick before swiping, zooms camera close-up, triggers victim dread & bystander witness crying,
 *      drives real-time 3D tool animations (3-snip scissors / draw-slice knife / ballistic cleaver), ramps skin-tenting,
 *      emits AudioBus events, and fires onCommitCut once at peak shear.
 * 3. Crisp 2D Canvas fallback renderer (`drawToolPose2D`) for Obscura 2D mode.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    CLOSEUP_ZOOM: 1.66,
    CLOSEUP_PITCH: 1.12,
    CUT_ANIM_SCISSORS_SEC: 0.72,
    CUT_ANIM_KNIFE_SEC: 0.54,
    CUT_ANIM_CLEAVER_SEC: 0.56,
    SCISSOR_MAX_OPEN_RAD: 0.52,
    SCISSOR_MIN_OPEN_RAD: 0.04,
    SCISSOR_CHOMPS: 3,
    COMMIT_PROGRESS: 0.78,
    POST_CUT_HOLD_SEC: 0.24,
    WITNESS_RADIUS: 5.2,
    MIN_SWIPE_LEN: 0.14,
    DEFAULT_TOOL_SCALE: 1.0,
    COLORS: {
      scissorHandle: '#ef5b3a',
      scissorHandleRim: '#ff8a6b',
      steelBlade: '#dce5ee',
      steelEdge: '#f4f8fc',
      steelDark: '#697480',
      brassRivet: '#d6a447',
      walnutHandle: '#4b2d1b',
      cleaverHandle: '#6d4224',
      fallbackChroma: '#ff9632'
    },
    PROMPTS: {
      idle: '',
      pick: 'Tap a block to pick it for cutting',
      aim: 'Draw a line where you want to cut',
      cutting: 'Slicing...',
      post_cut: ''
    }
  };

  const SUPPORTED_TOOLS = ['scissors', 'knife', 'cleaver'];

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    const inv = 1 - clamp(t, 0, 1);
    return 1 - inv * inv * inv;
  }

  function easeInOutQuad(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) * 0.5;
  }

  function getMeatMode() {
    if (BEM.Phase2Contract && typeof BEM.Phase2Contract.getMeatRenderMode === 'function') {
      return BEM.Phase2Contract.getMeatRenderMode();
    }
    return (BEM.CONFIG && BEM.CONFIG.PBR_RENDER && BEM.CONFIG.PBR_RENDER.meatMode) || 'chroma-meat';
  }

  /* Derive chroma-juice grime hex strictly from victim block palette (never hardcoded red blood) */
  function resolveSafeGrimeHex(pieceOrHex) {
    let hex = null;
    if (typeof pieceOrHex === 'string' && /^#[0-9a-f]{6}$/i.test(pieceOrHex)) {
      hex = pieceOrHex;
    } else if (pieceOrHex && typeof pieceOrHex === 'object') {
      if (typeof pieceOrHex.bladeGrimeColor === 'string' && /^#[0-9a-f]{6}$/i.test(pieceOrHex.bladeGrimeColor)) {
        hex = pieceOrHex.bladeGrimeColor;
      } else {
        const pal = (BEM.CONFIG && BEM.CONFIG.PALETTE) || [CONFIG.COLORS.fallbackChroma];
        const idx = Math.abs(pieceOrHex.colorIdx || 0) % pal.length;
        hex = pal[idx];
      }
    }
    if (!hex) hex = CONFIG.COLORS.fallbackChroma;

    // In chroma-meat mode, guard against accidental deep crimson shades by shifting toward vivid coral-orange
    if (getMeatMode() !== 'raw-anatomical') {
      const n = parseInt(hex.slice(1), 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      if (r > 110 && g < 55 && b < 68 && r > g * 2.6) {
        return CONFIG.COLORS.fallbackChroma;
      }
    }
    return hex;
  }

  function getPieceWorldXZ(piece) {
    if (!piece) return { x: 0, y: 0.2, z: 0 };
    if (piece.body && typeof piece.body.x === 'number') {
      return {
        x: piece.body.x,
        y: typeof piece.body.y === 'number' ? piece.body.y : 0.25,
        z: typeof piece.body.z === 'number' ? piece.body.z : 0
      };
    }
    return {
      x: typeof piece.wx === 'number' ? piece.wx : (typeof piece.x === 'number' ? piece.x : 0),
      y: typeof piece.wy === 'number' ? piece.wy : 0.22,
      z: typeof piece.wz === 'number' ? piece.wz : (typeof piece.z === 'number' ? piece.z : 0)
    };
  }

  /* ---------- PBR Material Helpers (MeshPhysicalMaterial only) ---------- */
  function makeSteelMaterial(tint, roughness, metalness) {
    if (BEM.PBR && typeof BEM.PBR.getMetalMaterial === 'function') {
      return BEM.PBR.getMetalMaterial(tint, { roughness, metalness });
    }
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tint),
      metalness: metalness !== undefined ? metalness : 0.86,
      roughness: roughness !== undefined ? roughness : 0.24,
      clearcoat: 0.35,
      clearcoatRoughness: 0.18
    });
  }

  function makeGripMaterial(hex, roughness, clearcoat) {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      metalness: 0.0,
      roughness: roughness !== undefined ? roughness : 0.38,
      clearcoat: clearcoat !== undefined ? clearcoat : 0.26,
      clearcoatRoughness: 0.28
    });
  }

  function makeGrimeMaterial(initialHex) {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialHex || CONFIG.COLORS.fallbackChroma),
      metalness: 0.04,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });
  }

  function setShadows(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  /* ---------- 1. Procedural Articulated 3D Scissors (`build3DScissors`) ---------- */
  function buildScissorHalf(sign, mats, grimeList) {
    // Real scissor kinematics: blade spine on (+sign * Y_shape), handle loop crosses to (-sign * Y_shape)
    // After rotateX(-PI/2): +X -> +X (blade tip), +Y_shape -> -Z, +Z_extrude -> +Y (thickness)
    const half = new THREE.Group();
    half.name = sign > 0 ? 'upperHalf' : 'lowerHalf';
    const yLayer = sign > 0 ? 0.024 : -0.024;

    // 1a. Tapered brushed-steel shear blade
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.20, -sign * 0.045);
    bladeShape.lineTo(0.08, 0.0);
    bladeShape.lineTo(1.36, sign * 0.008);
    bladeShape.quadraticCurveTo(1.18, sign * 0.115, 0.64, sign * 0.145);
    bladeShape.lineTo(0.04, sign * 0.125);
    bladeShape.lineTo(-0.22, -sign * 0.01);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.007,
      bevelSegments: 2,
      curveSegments: 10
    });
    bladeGeo.translate(0, 0, -0.016);
    bladeGeo.rotateX(-Math.PI / 2);
    const bladeMesh = setShadows(new THREE.Mesh(bladeGeo, mats.steel));
    bladeMesh.name = 'scissor_blade';
    bladeMesh.position.y = yLayer;
    half.add(bladeMesh);

    // 1b. Honed bright cutting edge bevel strip
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(0.06, 0.0);
    edgeShape.lineTo(1.34, sign * 0.008);
    edgeShape.lineTo(1.24, sign * 0.042);
    edgeShape.lineTo(0.06, sign * 0.034);
    edgeShape.closePath();
    const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, {
      depth: 0.036,
      bevelEnabled: false,
      curveSegments: 6
    });
    edgeGeo.translate(0, 0, -0.018);
    edgeGeo.rotateX(-Math.PI / 2);
    const edgeMesh = new THREE.Mesh(edgeGeo, mats.edge);
    edgeMesh.name = 'scissor_edge';
    edgeMesh.position.y = yLayer;
    half.add(edgeMesh);

    // 1c. Dynamic chroma-juice blade grime overlay
    const grimeShape = new THREE.Shape();
    grimeShape.moveTo(0.18, 0.0);
    grimeShape.lineTo(1.30, sign * 0.01);
    grimeShape.quadraticCurveTo(0.95, sign * 0.088, 0.36, sign * 0.082);
    grimeShape.closePath();
    const grimeGeo = new THREE.ExtrudeGeometry(grimeShape, {
      depth: 0.044,
      bevelEnabled: false,
      curveSegments: 8
    });
    grimeGeo.translate(0, 0, -0.022);
    grimeGeo.rotateX(-Math.PI / 2);
    const grimeMesh = new THREE.Mesh(grimeGeo, mats.grime);
    grimeMesh.name = 'scissor_grime';
    grimeMesh.position.y = yLayer;
    grimeMesh.visible = false;
    half.add(grimeMesh);
    grimeList.push(grimeMesh);

    // 1d. Steel neck tang linking pivot to coral-orange handle shank
    const tangShape = new THREE.Shape();
    tangShape.moveTo(-0.08, sign * 0.045);
    tangShape.lineTo(-0.46, -sign * 0.145);
    tangShape.lineTo(-0.52, -sign * 0.065);
    tangShape.lineTo(-0.16, sign * 0.095);
    tangShape.closePath();
    const tangGeo = new THREE.ExtrudeGeometry(tangShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 6
    });
    tangGeo.translate(0, 0, -0.018);
    tangGeo.rotateX(-Math.PI / 2);
    const tangMesh = setShadows(new THREE.Mesh(tangGeo, mats.steelDark));
    tangMesh.name = 'scissor_tang';
    tangMesh.position.y = yLayer;
    half.add(tangMesh);

    // 1e. Bright coral-orange (#ef5b3a) beveled 3D looped finger ring with real elliptical Path hole!
    const isMultiFinger = sign < 0;
    const loopCx = isMultiFinger ? -0.98 : -0.92;
    const loopCy = -sign * (isMultiFinger ? 0.28 : 0.25);
    const rxOuter = isMultiFinger ? 0.45 : 0.39;
    const ryOuter = isMultiFinger ? 0.26 : 0.23;
    const rxHole = rxOuter * 0.64;
    const ryHole = ryOuter * 0.56;

    const ringShape = new THREE.Shape();
    ringShape.absellipse(loopCx, loopCy, rxOuter, ryOuter, 0, Math.PI * 2, false, 0);
    const ringHole = new THREE.Path();
    ringHole.absellipse(loopCx, loopCy, rxHole, ryHole, 0, Math.PI * 2, true, 0);
    ringShape.holes.push(ringHole);

    const ringGeo = new THREE.ExtrudeGeometry(ringShape, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.020,
      bevelSegments: 3,
      curveSegments: 20
    });
    ringGeo.translate(0, 0, -0.036);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = setShadows(new THREE.Mesh(ringGeo, mats.handle));
    ringMesh.name = 'scissor_handle_loop';
    ringMesh.position.y = yLayer * 0.7;
    half.add(ringMesh);

    // Tapered coral-orange collar bridging tang into the finger loop
    const shankShape = new THREE.Shape();
    shankShape.moveTo(-0.34, -sign * 0.065);
    shankShape.lineTo(-0.62, -sign * 0.215);
    shankShape.lineTo(-0.67, -sign * 0.095);
    shankShape.lineTo(-0.39, -sign * 0.005);
    shankShape.closePath();
    const shankGeo = new THREE.ExtrudeGeometry(shankShape, {
      depth: 0.068,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 2,
      curveSegments: 8
    });
    shankGeo.translate(0, 0, -0.034);
    shankGeo.rotateX(-Math.PI / 2);
    const shankMesh = setShadows(new THREE.Mesh(shankGeo, mats.handle));
    shankMesh.name = 'scissor_handle_shank';
    shankMesh.position.y = yLayer * 0.7;
    half.add(shankMesh);

    return half;
  }

  function build3DScissors(opts) {
    if (typeof THREE === 'undefined') return null;
    const o = opts || {};
    const root = new THREE.Group();
    root.name = 'tool_scissors';

    const mats = {
      steel: makeSteelMaterial(CONFIG.COLORS.steelBlade, 0.24, 0.86),
      edge: makeSteelMaterial(CONFIG.COLORS.steelEdge, 0.14, 0.92),
      steelDark: makeSteelMaterial(CONFIG.COLORS.steelDark, 0.36, 0.78),
      brass: makeSteelMaterial(CONFIG.COLORS.brassRivet, 0.26, 0.88),
      handle: makeGripMaterial(o.handleColor || CONFIG.COLORS.scissorHandle, 0.34, 0.30),
      grime: makeGrimeMaterial(CONFIG.COLORS.fallbackChroma)
    };

    const grimeMeshes = [];
    const upperHalf = buildScissorHalf(+1, mats, grimeMeshes);
    const lowerHalf = buildScissorHalf(-1, mats, grimeMeshes);
    root.add(upperHalf, lowerHalf);

    // Center brushed brass/steel pivot rivet + washer
    const washerGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.096, 16);
    const washerMesh = setShadows(new THREE.Mesh(washerGeo, mats.steelDark));
    washerMesh.name = 'scissor_pivot_washer';
    root.add(washerMesh);

    const rivetGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.122, 16);
    const rivetMesh = setShadows(new THREE.Mesh(rivetGeo, mats.brass));
    rivetMesh.name = 'scissor_pivot_rivet';
    root.add(rivetMesh);

    root.userData = {
      toolId: 'scissors',
      upperHalf,
      lowerHalf,
      grimeMeshes,
      grimeColor: CONFIG.COLORS.fallbackChroma,
      grimeLevel: 0,
      openRad: 0.24
    };
    setScissorsOpen(root, 0.24);
    return root;
  }

  function setScissorsOpen(group, angleRad) {
    if (!group || !group.userData) return;
    const clamped = clamp(Number(angleRad) || 0, 0.01, 0.85);
    const half = clamped * 0.5;
    if (group.userData.upperHalf) group.userData.upperHalf.rotation.y = half;
    if (group.userData.lowerHalf) group.userData.lowerHalf.rotation.y = -half;
    group.userData.openRad = clamped;
  }

  /* ---------- 2. Procedural 3D Chef Knife (`build3DChefKnife`) ---------- */
  function build3DChefKnife(opts) {
    if (typeof THREE === 'undefined') return null;
    const o = opts || {};
    const root = new THREE.Group();
    root.name = 'tool_knife';

    const steelMat = makeSteelMaterial(CONFIG.COLORS.steelBlade, 0.22, 0.88);
    const edgeMat = makeSteelMaterial(CONFIG.COLORS.steelEdge, 0.12, 0.94);
    const bolsterMat = makeSteelMaterial('#b8c4cf', 0.28, 0.86);
    const handleMat = makeGripMaterial(o.handleColor || CONFIG.COLORS.walnutHandle, 0.48, 0.18);
    const brassMat = makeSteelMaterial(CONFIG.COLORS.brassRivet, 0.26, 0.88);
    const grimeMat = makeGrimeMaterial(CONFIG.COLORS.fallbackChroma);

    // 2a. Authentic curved chef's blade (XZ/XY: +X tip, -Y cutting belly, +Y spine)
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0.02, 0.15);
    bladeShape.lineTo(1.22, 0.14);
    bladeShape.quadraticCurveTo(1.56, 0.12, 1.72, 0.03);
    bladeShape.quadraticCurveTo(1.38, -0.18, 0.72, -0.26);
    bladeShape.quadraticCurveTo(0.28, -0.29, 0.06, -0.27);
    bladeShape.lineTo(0.02, -0.02);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.010,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 14
    });
    bladeGeo.translate(0, 0, -0.017);
    const bladeMesh = setShadows(new THREE.Mesh(bladeGeo, steelMat));
    bladeMesh.name = 'knife_blade';
    root.add(bladeMesh);

    // 2b. Bright honed cutting edge bevel strip along belly
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(0.08, -0.27);
    edgeShape.quadraticCurveTo(0.72, -0.26, 1.70, 0.03);
    edgeShape.quadraticCurveTo(1.34, -0.12, 0.70, -0.19);
    edgeShape.lineTo(0.08, -0.21);
    edgeShape.closePath();
    const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, {
      depth: 0.038,
      bevelEnabled: false,
      curveSegments: 12
    });
    edgeGeo.translate(0, 0, -0.019);
    const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.name = 'knife_edge';
    root.add(edgeMesh);

    // 2c. Dynamic chroma-juice blade grime overlay
    const grimeShape = new THREE.Shape();
    grimeShape.moveTo(0.16, -0.26);
    grimeShape.quadraticCurveTo(0.78, -0.24, 1.62, 0.01);
    grimeShape.quadraticCurveTo(1.16, -0.05, 0.62, -0.08);
    grimeShape.quadraticCurveTo(0.32, -0.10, 0.14, -0.16);
    grimeShape.closePath();
    const grimeGeo = new THREE.ExtrudeGeometry(grimeShape, {
      depth: 0.048,
      bevelEnabled: false,
      curveSegments: 10
    });
    grimeGeo.translate(0, 0, -0.024);
    const grimeMesh = new THREE.Mesh(grimeGeo, grimeMat);
    grimeMesh.name = 'knife_grime';
    grimeMesh.visible = false;
    root.add(grimeMesh);

    // 2d. Stainless steel bolster
    const bolsterShape = new THREE.Shape();
    bolsterShape.moveTo(-0.10, 0.16);
    bolsterShape.lineTo(0.09, 0.16);
    bolsterShape.lineTo(0.09, -0.12);
    bolsterShape.quadraticCurveTo(0.03, -0.18, -0.09, -0.10);
    bolsterShape.closePath();
    const bolsterGeo = new THREE.ExtrudeGeometry(bolsterShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.014,
      bevelSegments: 2,
      curveSegments: 8
    });
    bolsterGeo.translate(0, 0, -0.055);
    const bolsterMesh = setShadows(new THREE.Mesh(bolsterGeo, bolsterMat));
    bolsterMesh.name = 'knife_bolster';
    root.add(bolsterMesh);

    // 2e. Contoured dark walnut handle
    const handleShape = new THREE.Shape();
    handleShape.moveTo(-0.08, 0.145);
    handleShape.quadraticCurveTo(-0.56, 0.175, -1.06, 0.125);
    handleShape.quadraticCurveTo(-1.17, 0.03, -1.12, -0.11);
    handleShape.quadraticCurveTo(-0.88, -0.16, -0.58, -0.085);
    handleShape.quadraticCurveTo(-0.30, -0.06, -0.08, -0.09);
    handleShape.closePath();
    const handleGeo = new THREE.ExtrudeGeometry(handleShape, {
      depth: 0.132,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.024,
      bevelSegments: 3,
      curveSegments: 12
    });
    handleGeo.translate(0, 0, -0.066);
    const handleMesh = setShadows(new THREE.Mesh(handleGeo, handleMat));
    handleMesh.name = 'knife_handle';
    root.add(handleMesh);

    // 2f. 3 brass rivets piercing the contoured walnut grip
    const rivetGeo = new THREE.CylinderGeometry(0.034, 0.034, 0.194, 12);
    rivetGeo.rotateX(Math.PI / 2);
    const rivetXs = [-0.28, -0.60, -0.92];
    for (let i = 0; i < rivetXs.length; i++) {
      const rv = new THREE.Mesh(rivetGeo, brassMat);
      rv.name = 'knife_rivet_' + i;
      rv.position.set(rivetXs[i], 0.025, 0);
      root.add(rv);
    }

    root.userData = {
      toolId: 'knife',
      grimeMeshes: [grimeMesh],
      grimeColor: CONFIG.COLORS.fallbackChroma,
      grimeLevel: 0
    };
    return root;
  }

  /* ---------- 3. Procedural 3D Butcher Cleaver (`build3DCleaver`) ---------- */
  function build3DCleaver(opts) {
    if (typeof THREE === 'undefined') return null;
    const o = opts || {};
    const root = new THREE.Group();
    root.name = 'tool_cleaver';

    const steelMat = makeSteelMaterial('#d2dce6', 0.28, 0.84);
    const edgeMat = makeSteelMaterial(CONFIG.COLORS.steelEdge, 0.14, 0.92);
    const brassMat = makeSteelMaterial(CONFIG.COLORS.brassRivet, 0.26, 0.88);
    const handleMat = makeGripMaterial(o.handleColor || CONFIG.COLORS.cleaverHandle, 0.50, 0.16);
    const grimeMat = makeGrimeMaterial(CONFIG.COLORS.fallbackChroma);

    // 3a. Heavy rectangular beveled butcher cleaver blade with classic circular top hang-hole!
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0.02, 0.34);
    bladeShape.lineTo(1.42, 0.36);
    bladeShape.quadraticCurveTo(1.52, 0.34, 1.52, 0.22);
    bladeShape.lineTo(1.50, -0.34);
    bladeShape.quadraticCurveTo(1.48, -0.44, 1.32, -0.45);
    bladeShape.quadraticCurveTo(0.76, -0.48, 0.14, -0.43);
    bladeShape.quadraticCurveTo(0.02, -0.42, 0.02, -0.28);
    bladeShape.closePath();

    const hangHole = new THREE.Path();
    hangHole.absarc(1.24, 0.16, 0.095, 0, Math.PI * 2, true);
    bladeShape.holes.push(hangHole);

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.010,
      bevelSegments: 2,
      curveSegments: 14
    });
    bladeGeo.translate(0, 0, -0.022);
    const bladeMesh = setShadows(new THREE.Mesh(bladeGeo, steelMat));
    bladeMesh.name = 'cleaver_blade';
    root.add(bladeMesh);

    // 3b. Gleaming lower chopping edge highlight
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(0.08, -0.43);
    edgeShape.quadraticCurveTo(0.76, -0.48, 1.44, -0.42);
    edgeShape.lineTo(1.46, -0.33);
    edgeShape.quadraticCurveTo(0.76, -0.38, 0.08, -0.34);
    edgeShape.closePath();
    const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, {
      depth: 0.050,
      bevelEnabled: false,
      curveSegments: 10
    });
    edgeGeo.translate(0, 0, -0.025);
    const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.name = 'cleaver_edge';
    root.add(edgeMesh);

    // 3c. Dynamic chroma-juice blade grime overlay
    const grimeShape = new THREE.Shape();
    grimeShape.moveTo(0.10, -0.43);
    grimeShape.quadraticCurveTo(0.78, -0.47, 1.45, -0.40);
    grimeShape.lineTo(1.46, -0.14);
    grimeShape.quadraticCurveTo(0.84, -0.22, 0.14, -0.18);
    grimeShape.closePath();
    const grimeGeo = new THREE.ExtrudeGeometry(grimeShape, {
      depth: 0.060,
      bevelEnabled: false,
      curveSegments: 10
    });
    grimeGeo.translate(0, 0, -0.030);
    const grimeMesh = new THREE.Mesh(grimeGeo, grimeMat);
    grimeMesh.name = 'cleaver_grime';
    grimeMesh.visible = false;
    root.add(grimeMesh);

    // 3d. Brass collar / ferrule
    const collarGeo = new THREE.CylinderGeometry(0.125, 0.132, 0.14, 14);
    collarGeo.rotateZ(Math.PI / 2);
    const collarMesh = setShadows(new THREE.Mesh(collarGeo, brassMat));
    collarMesh.name = 'cleaver_collar';
    collarMesh.position.set(-0.04, 0.18, 0);
    root.add(collarMesh);

    // 3e. Riveted wooden butcher grip
    const handleShape = new THREE.Shape();
    handleShape.moveTo(-0.08, 0.30);
    handleShape.lineTo(-1.02, 0.32);
    handleShape.quadraticCurveTo(-1.16, 0.29, -1.16, 0.18);
    handleShape.quadraticCurveTo(-1.16, 0.06, -1.00, 0.04);
    handleShape.lineTo(-0.08, 0.06);
    handleShape.closePath();
    const handleGeo = new THREE.ExtrudeGeometry(handleShape, {
      depth: 0.156,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.026,
      bevelSegments: 3,
      curveSegments: 10
    });
    handleGeo.translate(0, 0, -0.078);
    const handleMesh = setShadows(new THREE.Mesh(handleGeo, handleMat));
    handleMesh.name = 'cleaver_handle';
    root.add(handleMesh);

    // 3f. 3 brass grip rivets
    const rivetGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.228, 12);
    rivetGeo.rotateX(Math.PI / 2);
    const rivetXs = [-0.28, -0.60, -0.92];
    for (let i = 0; i < rivetXs.length; i++) {
      const rv = new THREE.Mesh(rivetGeo, brassMat);
      rv.name = 'cleaver_rivet_' + i;
      rv.position.set(rivetXs[i], 0.18, 0);
      root.add(rv);
    }

    root.userData = {
      toolId: 'cleaver',
      grimeMeshes: [grimeMesh],
      grimeColor: CONFIG.COLORS.fallbackChroma,
      grimeLevel: 0
    };
    return root;
  }

  /* Update chroma-juice grime color & opacity on any 3D tool group */
  function setToolGrimeColor(group, hex, level) {
    if (!group || !group.userData || !Array.isArray(group.userData.grimeMeshes)) return;
    const safeHex = resolveSafeGrimeHex(hex);
    const lv = clamp(Number(level) || 0, 0, 1);
    group.userData.grimeColor = safeHex;
    group.userData.grimeLevel = lv;
    for (let i = 0; i < group.userData.grimeMeshes.length; i++) {
      const mesh = group.userData.grimeMeshes[i];
      if (!mesh || !mesh.material) continue;
      if (mesh.material.color && typeof mesh.material.color.set === 'function') {
        mesh.material.color.set(safeHex);
      }
      mesh.material.opacity = lv * 0.88;
      mesh.visible = lv > 0.015;
    }
  }

  /* ---------- 4. 3D Tool Rig (`create3DToolRig`) ---------- */
  function create3DToolRig(scene) {
    const meshes = {
      scissors: build3DScissors(),
      knife: build3DChefKnife(),
      cleaver: build3DCleaver()
    };

    for (let i = 0; i < SUPPORTED_TOOLS.length; i++) {
      const id = SUPPORTED_TOOLS[i];
      const grp = meshes[id];
      if (!grp) continue;
      grp.visible = false;
      grp.rotation.order = 'YXZ';
      if (scene && typeof scene.add === 'function') {
        scene.add(grp);
      }
    }

    function hideAll() {
      for (let i = 0; i < SUPPORTED_TOOLS.length; i++) {
        const grp = meshes[SUPPORTED_TOOLS[i]];
        if (grp) grp.visible = false;
      }
    }

    function setToolGrime(toolId, colorHex, level) {
      if (toolId === 'all') {
        for (let i = 0; i < SUPPORTED_TOOLS.length; i++) {
          setToolGrimeColor(meshes[SUPPORTED_TOOLS[i]], colorHex, level);
        }
        return;
      }
      const grp = meshes[toolId];
      if (grp) setToolGrimeColor(grp, colorHex, level);
    }

    function poseTool(pose) {
      hideAll();
      if (!pose || !pose.visible) return;
      const grp = meshes[pose.tool];
      if (!grp) return;

      grp.visible = true;
      const py = (typeof pose.y === 'number' ? pose.y : 0.25) + (typeof pose.liftY === 'number' ? pose.liftY : 0);
      grp.position.set(pose.x || 0, py, pose.z || 0);
      grp.rotation.order = 'YXZ';
      // Local +X maps to (cos(angle), 0, sin(angle)) via rotation.y = -angle
      grp.rotation.y = -(pose.angle || 0);
      grp.rotation.x = pose.rollRad || 0;
      grp.rotation.z = pose.pitchRad || 0;
      const sc = typeof pose.scale === 'number' ? pose.scale : CONFIG.DEFAULT_TOOL_SCALE;
      grp.scale.set(sc, sc, sc);

      if (pose.tool === 'scissors') {
        setScissorsOpen(grp, pose.openRad !== undefined ? pose.openRad : 0.24);
      }
    }

    function getMeshes() {
      return meshes;
    }

    function dispose() {
      for (let i = 0; i < SUPPORTED_TOOLS.length; i++) {
        const grp = meshes[SUPPORTED_TOOLS[i]];
        if (!grp) continue;
        if (scene && typeof scene.remove === 'function') scene.remove(grp);
        grp.traverse(obj => {
          if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach(m => m && m.dispose && m.dispose());
            } else if (typeof obj.material.dispose === 'function') {
              obj.material.dispose();
            }
          }
        });
      }
    }

    return {
      setToolGrime,
      poseTool,
      hideAll,
      getMeshes,
      dispose
    };
  }

  /* ---------- 5. Pick-First Close-Up Cut Stage Controller (`createCutStageController`) ---------- */
  function createCutStageController(deps) {
    const d = deps || {};
    let mode = 'idle';
    let toolId = 'scissors';
    let victim = null;
    let savedVictimPos = null;
    let savedMoods = new Map();
    let witnesses = [];
    let cameraTarget = null;
    let cutChord = null;
    let cutElapsed = 0;
    let cutDuration = CONFIG.CUT_ANIM_SCISSORS_SEC;
    let postCutElapsed = 0;
    let committed = false;
    let lastBeatIdx = -1;
    let impactFired = false;
    let grimeHex = CONFIG.COLORS.fallbackChroma;

    // Reusable toolPose object (zero per-frame allocation)
    const toolPose = {
      visible: false,
      tool: 'scissors',
      x: 0,
      y: 0.4,
      z: 0,
      angle: 0,
      openRad: 0.24,
      pitchRad: 0,
      rollRad: 0,
      liftY: 0,
      scale: CONFIG.DEFAULT_TOOL_SCALE
    };

    function getAudioBus() {
      return d.audioBus || BEM.AudioBus || global.AudioBus || null;
    }

    function emitAudio(eventName, piece, overrides) {
      const bus = getAudioBus();
      if (!bus || typeof bus.emit !== 'function') return;
      const payload = (typeof bus.payloadFromPiece === 'function')
        ? bus.payloadFromPiece(piece, overrides || {})
        : Object.assign({ blockId: piece ? piece.id : null }, overrides || {});
      bus.emit(eventName, payload);
    }

    function notifyState() {
      if (typeof d.onStateChange === 'function') {
        d.onStateChange(getState());
      }
    }

    function clearRoles(allPieces, restoreCalmMood) {
      if (victim) {
        victim._cutStageRole = null;
        victim._cutStageFocus = null;
        if (restoreCalmMood && savedMoods.has(victim)) {
          victim.mood = mode === 'aim' ? 'rattled' : savedMoods.get(victim);
        }
      }
      const list = Array.isArray(allPieces) && allPieces.length ? allPieces : witnesses;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || p === victim) continue;
        p._cutStageRole = null;
        p._lookAtTarget = null;
        if (restoreCalmMood && savedMoods.has(p)) {
          p.mood = savedMoods.get(p);
        }
      }
      witnesses = [];
      savedMoods.clear();
    }

    function assignWitnesses(allPieces, focusX, focusZ, witnessMood) {
      witnesses = [];
      if (!Array.isArray(allPieces)) return;
      for (let i = 0; i < allPieces.length; i++) {
        const p = allPieces[i];
        if (!p || p === victim || p.inContainer || p.destroyed) continue;
        const pos = getPieceWorldXZ(p);
        const dist = Math.hypot(pos.x - focusX, pos.z - focusZ);
        if (dist <= CONFIG.WITNESS_RADIUS) {
          if (!savedMoods.has(p)) savedMoods.set(p, p.mood || 'idle');
          p._cutStageRole = 'witness';
          p.mood = witnessMood || 'cry_witness';
          p._lookAtTarget = { x: focusX, z: focusZ };
          witnesses.push(p);
        }
      }
    }

    function enterPickMode(nextToolId) {
      if (mode === 'cutting' || mode === 'post_cut') return false;
      const cleanTool = SUPPORTED_TOOLS.indexOf(nextToolId) >= 0 ? nextToolId : 'scissors';
      if (mode === 'aim') {
        clearRoles(null, true);
      }
      toolId = cleanTool;
      mode = 'pick';
      victim = null;
      savedVictimPos = null;
      cameraTarget = null;
      cutChord = null;
      cutElapsed = 0;
      postCutElapsed = 0;
      committed = false;
      toolPose.visible = false;
      toolPose.tool = toolId;
      if (d.toolRig && typeof d.toolRig.hideAll === 'function') d.toolRig.hideAll();
      emitAudio('UI_CLICK', null, { room: 'ui', intensity: 0.7 });
      notifyState();
      return true;
    }

    function pickVictim(piece, allPieces) {
      if (mode !== 'pick') return false;
      if (!piece || piece.inContainer || piece.destroyed) return false;

      victim = piece;
      const orig = getPieceWorldXZ(piece);
      savedVictimPos = { x: orig.x, y: orig.y, z: orig.z };
      savedMoods.clear();
      savedMoods.set(victim, victim.mood || 'idle');

      // Slide cleanly onto stage focus if caller provides stageCenter, otherwise zoom directly onto victim
      let focusX = orig.x;
      let focusZ = orig.z;
      if (d.stageCenter && typeof d.stageCenter.x === 'number' && typeof d.stageCenter.z === 'number') {
        focusX = d.stageCenter.x;
        focusZ = d.stageCenter.z;
        if (victim.body) {
          victim.body.x = focusX;
          victim.body.z = focusZ;
        } else {
          victim.wx = focusX;
          victim.wz = focusZ;
        }
      }

      victim._cutStageRole = 'target_aim';
      victim._cutStageFocus = { x: focusX, z: focusZ };
      victim.mood = 'scared';

      assignWitnesses(allPieces, focusX, focusZ, 'cry_witness');

      cameraTarget = {
        wantX: focusX,
        wantZ: focusZ,
        wantZoom: CONFIG.CLOSEUP_ZOOM,
        wantPitch: CONFIG.CLOSEUP_PITCH,
        active: true
      };

      mode = 'aim';
      toolPose.visible = false;
      toolPose.tool = toolId;
      grimeHex = resolveSafeGrimeHex(victim);
      if (d.toolRig && typeof d.toolRig.hideAll === 'function') d.toolRig.hideAll();

      emitAudio('VOCAL_DREAD', victim, { intensity: 1.0 });
      if (typeof d.onPickVictim === 'function') d.onPickVictim(victim, getState());
      notifyState();
      return true;
    }

    function beginSwipeCut(x1, z1, x2, z2, allPieces) {
      if (mode !== 'aim' || !victim) {
        emitAudio('UI_INVALID', null, { room: 'ui', intensity: 0.6 });
        return false;
      }
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (!isFinite(len) || len < CONFIG.MIN_SWIPE_LEN) return false;

      const angle = Math.atan2(dz, dx);
      cutChord = {
        x1, z1, x2, z2,
        dirX: dx / len,
        dirZ: dz / len,
        midX: (x1 + x2) * 0.5,
        midZ: (z1 + z2) * 0.5,
        len,
        angle
      };

      mode = 'cutting';
      cutElapsed = 0;
      committed = false;
      lastBeatIdx = -1;
      impactFired = false;
      grimeHex = resolveSafeGrimeHex(victim);

      if (toolId === 'knife') cutDuration = CONFIG.CUT_ANIM_KNIFE_SEC;
      else if (toolId === 'cleaver') cutDuration = CONFIG.CUT_ANIM_CLEAVER_SEC;
      else cutDuration = CONFIG.CUT_ANIM_SCISSORS_SEC;

      victim._cutStageRole = 'target_cutting';
      victim.mood = 'agony';
      if (Array.isArray(allPieces) && allPieces.length) {
        const vp = getPieceWorldXZ(victim);
        assignWitnesses(allPieces, vp.x, vp.z, 'cry_witness');
      } else {
        for (let i = 0; i < witnesses.length; i++) {
          witnesses[i].mood = 'cry_witness';
        }
      }

      if (d.toolRig && typeof d.toolRig.setToolGrime === 'function') {
        d.toolRig.setToolGrime(toolId, grimeHex, 0.0);
      }

      if (toolId === 'cleaver') {
        emitAudio('AXE_WHOOSH', victim, { intensity: 1.0 });
        emitAudio('VOCAL_CLEAVE_SCREAM', victim, { intensity: 1.0 });
      } else {
        emitAudio('SCISSOR_TENSION', victim, { intensity: 0.85 });
      }

      computeToolPoseAt(0);
      if (d.toolRig && typeof d.toolRig.poseTool === 'function') {
        d.toolRig.poseTool(toolPose);
      }
      notifyState();
      return true;
    }

    function computeToolPoseAt(u) {
      const vp = getPieceWorldXZ(victim);
      const baseY = vp.y + 0.34;
      const c = cutChord;
      toolPose.visible = true;
      toolPose.tool = toolId;
      toolPose.angle = c.angle;
      toolPose.scale = CONFIG.DEFAULT_TOOL_SCALE;

      if (toolId === 'scissors') {
        const beats = CONFIG.SCISSOR_CHOMPS;
        const scaled = u * beats;
        const beatIdx = Math.min(beats - 1, Math.floor(scaled));
        const local = clamp(scaled - beatIdx, 0, 1);

        // Glide scissor pivot from slightly before chord start through chord end
        const travel = lerp(-0.55, c.len - 0.15, easeInOutQuad(u));
        toolPose.x = c.x1 + c.dirX * travel;
        toolPose.z = c.z1 + c.dirZ * travel;
        toolPose.y = baseY;

        // Open wide on 0..0.44, snap rapidly shut on 0.44..0.78, settle 0.78..1.0
        let openT;
        if (local < 0.44) {
          openT = easeOutCubic(local / 0.44);
        } else if (local < 0.78) {
          openT = 1 - easeOutCubic((local - 0.44) / 0.34);
        } else {
          openT = 0.05;
        }
        toolPose.openRad = lerp(CONFIG.SCISSOR_MIN_OPEN_RAD, CONFIG.SCISSOR_MAX_OPEN_RAD, openT);
        toolPose.pitchRad = -0.18 - (1 - openT) * 0.08;
        toolPose.rollRad = 0.0;
        toolPose.liftY = 0.06 + openT * 0.10;

        // Fire per-beat scissor snip, skin rip & vocal pain right as jaws close!
        if (local >= 0.48 && lastBeatIdx < beatIdx) {
          lastBeatIdx = beatIdx;
          emitAudio('SCISSOR_SNIP', victim, { intensity: 0.85 + beatIdx * 0.15 });
          emitAudio('SKIN_RIP', victim, { intensity: 0.75 + beatIdx * 0.12 });
          emitAudio('VOCAL_SNIP_PAIN', victim, { intensity: 0.85 + beatIdx * 0.12 });
        }

        const tentStrength = committed ? 0 : clamp((0.35 + (1 - openT) * 0.65) * (1 - u * 0.15), 0, 1);
        return {
          bladeX: toolPose.x + c.dirX * 0.55,
          bladeZ: toolPose.z + c.dirZ * 0.55,
          tentStrength,
          grimeLevel: clamp(u * 1.15, 0, 1)
        };
      }

      if (toolId === 'knife') {
        const dropT = clamp(u / 0.16, 0, 1);
        const sweepT = clamp((u - 0.10) / 0.76, 0, 1);
        const exitT = clamp((u - 0.84) / 0.16, 0, 1);
        const travel = lerp(-0.35, c.len + 0.12, easeInOutQuad(sweepT));
        toolPose.x = c.x1 + c.dirX * travel;
        toolPose.z = c.z1 + c.dirZ * travel;
        toolPose.y = baseY + 0.08;
        toolPose.liftY = (1 - easeOutCubic(dropT)) * 0.75 + easeInOutQuad(exitT) * 0.62;
        toolPose.pitchRad = -0.26 + Math.sin(sweepT * Math.PI) * 0.16;
        toolPose.rollRad = 0.24; // slight tilt so gleaming steel belly reads crisply in orthographic view
        toolPose.openRad = 0;

        if (!impactFired && u >= 0.22) {
          impactFired = true;
          emitAudio('SKIN_RIP', victim, { intensity: 1.0 });
          emitAudio('VOCAL_SNIP_PAIN', victim, { intensity: 1.0 });
        }
        const tentStrength = committed ? 0 : Math.sin(clamp(sweepT, 0, 1) * Math.PI) * 0.92;
        return {
          bladeX: toolPose.x + c.dirX * 0.42,
          bladeZ: toolPose.z + c.dirZ * 0.42,
          tentStrength,
          grimeLevel: clamp((u - 0.12) * 1.25, 0, 1)
        };
      }

      // Cleaver: heavy wind-up lift -> ballistic chop slam -> hitstop -> withdraw
      toolPose.x = c.midX - c.dirX * 0.62;
      toolPose.z = c.midZ - c.dirZ * 0.62;
      toolPose.y = baseY + 0.18;
      toolPose.rollRad = 0.22;
      toolPose.openRad = 0;

      let tentStrength = 0;
      let grimeLevel = 0;
      if (u < 0.34) {
        const w = easeOutCubic(u / 0.34);
        toolPose.liftY = lerp(0.55, 2.05, w);
        toolPose.pitchRad = lerp(0.10, 0.68, w);
      } else if (u < 0.54) {
        const s = (u - 0.34) / 0.20;
        const slam = s * s;
        toolPose.liftY = lerp(2.05, 0.02, slam);
        toolPose.pitchRad = lerp(0.68, -0.14, slam);
        tentStrength = slam * 1.0;
      } else if (u < 0.84) {
        toolPose.liftY = 0.02;
        toolPose.pitchRad = -0.14;
        grimeLevel = 1.0;
        tentStrength = committed ? 0 : 0.95;
        if (!impactFired) {
          impactFired = true;
          emitAudio('AXE_CLEAVE_IMPACT', victim, { intensity: 1.25 });
          emitAudio('SKIN_RIP', victim, { intensity: 1.15 });
        }
      } else {
        const r = easeOutCubic((u - 0.84) / 0.16);
        toolPose.liftY = lerp(0.02, 0.88, r);
        toolPose.pitchRad = lerp(-0.14, 0.22, r);
        grimeLevel = 1.0;
      }

      return {
        bladeX: c.midX,
        bladeZ: c.midZ,
        tentStrength,
        grimeLevel
      };
    }

    function update(dt, allPieces) {
      const step = clamp(Number(dt) || 0, 0, 0.1);
      if (mode === 'idle' || mode === 'pick') return getState();

      if (mode === 'aim') {
        if (victim && cameraTarget) {
          const vp = getPieceWorldXZ(victim);
          cameraTarget.wantX = vp.x;
          cameraTarget.wantZ = vp.z;
          victim.mood = 'scared';
        }
        return getState();
      }

      if (mode === 'cutting') {
        cutElapsed += step;
        const u = clamp(cutElapsed / Math.max(0.05, cutDuration), 0, 1);
        const frame = computeToolPoseAt(u);

        if (d.toolRig) {
          if (typeof d.toolRig.setToolGrime === 'function') {
            d.toolRig.setToolGrime(toolId, grimeHex, frame.grimeLevel);
          }
          if (typeof d.toolRig.poseTool === 'function') {
            d.toolRig.poseTool(toolPose);
          }
        }

        if (typeof d.onSkinTent === 'function' && victim && cutChord) {
          d.onSkinTent({
            victim,
            bladeX: frame.bladeX,
            bladeZ: frame.bladeZ,
            dirX: cutChord.dirX,
            dirZ: cutChord.dirZ,
            strength: frame.tentStrength,
            progress: u
          });
        }

        if (!committed && u >= CONFIG.COMMIT_PROGRESS) {
          committed = true;
          if (typeof d.onSkinTent === 'function' && victim && cutChord) {
            d.onSkinTent({
              victim,
              bladeX: frame.bladeX,
              bladeZ: frame.bladeZ,
              dirX: cutChord.dirX,
              dirZ: cutChord.dirZ,
              strength: 0,
              progress: u
            });
          }
          if (typeof d.onCommitCut === 'function') {
            d.onCommitCut({
              victim,
              toolId,
              x1: cutChord.x1,
              z1: cutChord.z1,
              x2: cutChord.x2,
              z2: cutChord.z2,
              angle: cutChord.angle,
              grimeHex
            });
          }
        }

        if (u >= 1) {
          mode = 'post_cut';
          postCutElapsed = 0;
          toolPose.visible = false;
          if (d.toolRig && typeof d.toolRig.hideAll === 'function') d.toolRig.hideAll();
          notifyState();
        }
        return getState();
      }

      if (mode === 'post_cut') {
        postCutElapsed += step;
        if (postCutElapsed >= CONFIG.POST_CUT_HOLD_SEC) {
          clearRoles(allPieces, false);
          mode = 'idle';
          victim = null;
          savedVictimPos = null;
          cutChord = null;
          cameraTarget = null;
          toolPose.visible = false;
          if (d.toolRig && typeof d.toolRig.hideAll === 'function') d.toolRig.hideAll();
          if (typeof d.onExitStage === 'function') d.onExitStage();
          notifyState();
        }
        return getState();
      }

      return getState();
    }

    function cancel(allPieces) {
      if (mode === 'idle') return false;
      if (victim && savedVictimPos && d.stageCenter) {
        if (victim.body) {
          victim.body.x = savedVictimPos.x;
          victim.body.z = savedVictimPos.z;
        } else {
          victim.wx = savedVictimPos.x;
          victim.wz = savedVictimPos.z;
        }
      }
      if (typeof d.onSkinTent === 'function' && victim) {
        d.onSkinTent({ victim, bladeX: 0, bladeZ: 0, dirX: 1, dirZ: 0, strength: 0, progress: 0 });
      }
      clearRoles(allPieces, true);
      mode = 'idle';
      victim = null;
      savedVictimPos = null;
      cutChord = null;
      cameraTarget = null;
      cutElapsed = 0;
      postCutElapsed = 0;
      committed = false;
      toolPose.visible = false;
      if (d.toolRig && typeof d.toolRig.hideAll === 'function') d.toolRig.hideAll();
      if (typeof d.onCancel === 'function') d.onCancel();
      notifyState();
      return true;
    }

    function getState() {
      const cutProgress = mode === 'cutting'
        ? clamp(cutElapsed / Math.max(0.05, cutDuration), 0, 1)
        : (mode === 'post_cut' ? 1 : 0);
      return {
        mode,
        toolId,
        victimId: victim ? (victim.id !== undefined ? victim.id : null) : null,
        cutProgress,
        cameraTarget: cameraTarget ? Object.assign({}, cameraTarget) : null,
        toolPose: Object.assign({}, toolPose),
        promptText: CONFIG.PROMPTS[mode] || '',
        canCancel: mode === 'pick' || mode === 'aim'
      };
    }

    return {
      enterPickMode,
      pickVictim,
      beginSwipeCut,
      update,
      cancel,
      getState
    };
  }

  /* ---------- 6. Crisp 2D Canvas Fallback Tool Renderer (`drawToolPose2D`) ---------- */
  function projectPoint(proj, wx, wy, wz) {
    if (typeof proj !== 'function') return { x: wx, y: wz };
    const p = proj(wx, wy, wz);
    if (Array.isArray(p)) return { x: p[0], y: p[1] };
    return { x: (p && p.x) || 0, y: (p && p.y) || 0 };
  }

  function drawToolPose2D(ctx, toolPose, proj, scale, grimeHex) {
    if (!ctx || !toolPose || !toolPose.visible) return;
    const wy = (toolPose.y || 0.25) + (toolPose.liftY || 0);
    const origin = projectPoint(proj, toolPose.x || 0, wy, toolPose.z || 0);
    const pxScale = (typeof scale === 'number' && scale > 0 ? scale : 56) * (toolPose.scale || 1);
    const safeGrime = grimeHex ? resolveSafeGrimeHex(grimeHex) : null;
    const baseAngle = toolPose.angle || 0;

    // Explicit JS 2D transform (100% compatible with both WebView Canvas2D and headless Obscura!)
    const makeTx = (ang, ox, oy) => {
      const ca = Math.cos(ang), sa = Math.sin(ang);
      return (lx, ly) => [
        ox + (lx * ca - ly * sa) * pxScale,
        oy + (lx * sa + ly * ca) * pxScale
      ];
    };
    const tracePoly = (T, pts, fill, stroke, lineW) => {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = T(pts[i][0], pts[i][1]);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW || 1.5; ctx.stroke(); }
    };
    const traceOvalRing = (T, cx, cy, rx, ry, strokeStyle, lineW, segs) => {
      const n = segs || 22;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const p = T(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineW;
      ctx.stroke();
    };

    ctx.save();
    const T0 = makeTx(baseAngle, origin.x, origin.y);
    const TShad = makeTx(baseAngle, origin.x + 4, origin.y + 8);

    // Subtle ground drop shadow
    ctx.save();
    ctx.globalAlpha = 0.22;
    tracePoly(TShad, [
      [-1.15, -0.22], [1.28, -0.14], [1.34, 0.0], [1.28, 0.14], [-1.15, 0.22], [-1.32, 0.0]
    ], '#2a1a10', null, 0);
    ctx.restore();

    if (toolPose.tool === 'scissors') {
      const halfOpen = clamp(toolPose.openRad !== undefined ? toolPose.openRad : 0.24, 0.02, 0.85) * 0.5;
      const drawHalf = sign => {
        const TH = makeTx(baseAngle + sign * halfOpen, origin.x, origin.y);

        // Brushed-steel tapered shear blade
        tracePoly(TH, [
          [-0.18, sign * 0.04],
          [0.06, 0.0],
          [1.36, -sign * 0.01],
          [1.12, -sign * 0.12],
          [0.62, -sign * 0.15],
          [0.06, -sign * 0.13]
        ], CONFIG.COLORS.steelBlade, CONFIG.COLORS.steelDark, Math.max(1.4, pxScale * 0.028));

        // Bright honed cutting edge highlight
        const e0 = TH(0.06, 0), e1 = TH(1.33, -sign * 0.01);
        ctx.beginPath();
        ctx.moveTo(e0[0], e0[1]);
        ctx.lineTo(e1[0], e1[1]);
        ctx.strokeStyle = CONFIG.COLORS.steelEdge;
        ctx.lineWidth = Math.max(1.6, pxScale * 0.034);
        ctx.stroke();

        // Dynamic chroma-juice blade grime overlay
        if (safeGrime) {
          ctx.save();
          ctx.globalAlpha = 0.72;
          tracePoly(TH, [
            [0.22, 0.0],
            [1.24, -sign * 0.01],
            [0.86, -sign * 0.075],
            [0.30, -sign * 0.068]
          ], safeGrime, null, 0);
          ctx.restore();
        }

        // Steel neck tang connecting pivot to coral-orange handle shank
        const t0 = TH(-0.08, -sign * 0.03), t1 = TH(-0.48, sign * 0.14);
        ctx.beginPath();
        ctx.moveTo(t0[0], t0[1]);
        ctx.lineTo(t1[0], t1[1]);
        ctx.strokeStyle = CONFIG.COLORS.steelDark;
        ctx.lineWidth = Math.max(3, pxScale * 0.085);
        ctx.lineCap = 'round';
        ctx.stroke();

        // Coral-orange (#ef5b3a) handle shank + hollow oval finger loop!
        const cx = sign < 0 ? -0.96 : -0.90;
        const cy = sign * (sign < 0 ? 0.28 : 0.24);
        const rx = sign < 0 ? 0.36 : 0.31;
        const ry = sign < 0 ? 0.19 : 0.17;

        const s0 = TH(-0.32, sign * 0.06), s1 = TH(cx + rx * 0.82, cy * 0.85);
        ctx.beginPath();
        ctx.moveTo(s0[0], s0[1]);
        ctx.lineTo(s1[0], s1[1]);
        ctx.lineWidth = Math.max(4, pxScale * 0.13);
        ctx.lineCap = 'round';
        ctx.strokeStyle = CONFIG.COLORS.scissorHandle;
        ctx.stroke();

        // Dark outline under-ring + bright coral-orange hollow oval finger loop + rim highlight
        traceOvalRing(TH, cx, cy, rx, ry, '#a8341c', Math.max(5.5, pxScale * 0.155), 24);
        traceOvalRing(TH, cx, cy, rx, ry, CONFIG.COLORS.scissorHandle, Math.max(4.0, pxScale * 0.12), 24);
        traceOvalRing(TH, cx, cy, rx * 0.96, ry * 0.96, CONFIG.COLORS.scissorHandleRim, Math.max(1.2, pxScale * 0.03), 24);
      };

      drawHalf(-1);
      drawHalf(+1);

      // Center brass pivot rivet
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, Math.max(4, pxScale * 0.085), 0, Math.PI * 2);
      ctx.fillStyle = CONFIG.COLORS.steelDark;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, Math.max(2.6, pxScale * 0.052), 0, Math.PI * 2);
      ctx.fillStyle = CONFIG.COLORS.brassRivet;
      ctx.fill();
    } else if (toolPose.tool === 'knife') {
      // Curved chef's blade
      tracePoly(T0, [
        [0.02, -0.14], [1.20, -0.13], [1.56, -0.09], [1.70, -0.02],
        [1.36, 0.17], [0.70, 0.25], [0.24, 0.28], [0.04, 0.26]
      ], CONFIG.COLORS.steelBlade, CONFIG.COLORS.steelDark, Math.max(1.3, pxScale * 0.026));

      if (safeGrime) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        tracePoly(T0, [
          [0.16, 0.24], [0.76, 0.23], [1.56, 0.01], [1.06, 0.08], [0.18, 0.13]
        ], safeGrime, null, 0);
        ctx.restore();
      }

      // Stainless bolster
      tracePoly(T0, [[-0.08, -0.15], [0.08, -0.15], [0.08, 0.11], [-0.08, 0.11]], '#b8c4cf', CONFIG.COLORS.steelDark, 1.2);

      // Dark walnut handle
      tracePoly(T0, [
        [-0.08, -0.13], [-0.56, -0.15], [-1.06, -0.11], [-1.14, 0.0],
        [-1.08, 0.11], [-0.58, 0.08], [-0.08, 0.09]
      ], CONFIG.COLORS.walnutHandle, '#2b190e', 1.4);

      // 3 brass rivets
      ctx.fillStyle = CONFIG.COLORS.brassRivet;
      const rxs = [-0.28, -0.60, -0.90];
      for (let i = 0; i < rxs.length; i++) {
        const rp = T0(rxs[i], -0.02);
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], Math.max(2, pxScale * 0.038), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (toolPose.tool === 'cleaver') {
      // Heavy rectangular butcher blade
      tracePoly(T0, [
        [0.02, -0.34], [1.44, -0.35], [1.46, 0.38], [0.76, 0.44], [0.04, 0.40]
      ], '#d2dce6', CONFIG.COLORS.steelDark, Math.max(1.4, pxScale * 0.028));

      // Punched circular hang-hole
      const hp = T0(1.21, -0.16);
      ctx.beginPath();
      ctx.arc(hp[0], hp[1], Math.max(3, 0.09 * pxScale), 0, Math.PI * 2);
      ctx.fillStyle = '#4a3d31';
      ctx.fill();
      ctx.strokeStyle = CONFIG.COLORS.steelDark;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (safeGrime) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        tracePoly(T0, [
          [0.08, 0.39], [0.76, 0.43], [1.44, 0.36], [1.44, 0.16], [0.10, 0.20]
        ], safeGrime, null, 0);
        ctx.restore();
      }

      // Brass collar + wooden handle + 3 rivets
      tracePoly(T0, [[-0.10, -0.30], [0.04, -0.30], [0.04, -0.06], [-0.10, -0.06]], CONFIG.COLORS.brassRivet, '#7c5a1a', 1.2);
      tracePoly(T0, [[-1.12, -0.29], [-0.10, -0.29], [-0.10, -0.07], [-1.12, -0.07]], CONFIG.COLORS.cleaverHandle, '#3a2211', 1.4);
      ctx.fillStyle = CONFIG.COLORS.brassRivet;
      const rxs = [-0.28, -0.60, -0.92];
      for (let i = 0; i < rxs.length; i++) {
        const rp = T0(rxs[i], -0.18);
        ctx.beginPath();
        ctx.arc(rp[0], rp[1], Math.max(2, pxScale * 0.038), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  const CutStage3DModelsP3 = {
    CONFIG,
    build3DScissors,
    setScissorsOpen,
    build3DChefKnife,
    build3DCleaver,
    setToolGrimeColor,
    create3DToolRig,
    createCutStageController,
    drawToolPose2D
  };

  BEM.CutStage3DModelsP3 = CutStage3DModelsP3;
  if (typeof module !== 'undefined' && module.exports) module.exports = CutStage3DModelsP3;
})(typeof window !== 'undefined' ? window : globalThis);
