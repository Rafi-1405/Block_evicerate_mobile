/* Block Eviscerate Mobile — Phase 3 Discrete Scene Switching & Kitchen 60fps Architecture
 * Implements:
 * 1. Papa's Pizzeria-style discrete station root switching (`createSceneSwitcher`) with 240ms
 *    station curtain transition so only 1 room root + its lights/meshes render per frame while
 *    WorldStateStore headless off-screen continuity keeps running every tick.
 * 2. On-demand Kitchen block dispenser (`dispenseNextBlock`) popping strictly 1 block at a time
 *    from `world.containerItems` and enforcing `MAX_ACTIVE_KITCHEN_BLOCKS = 8`.
 * 3. Interactive 3D Trash Chute (`buildTrashChuteGroup3D` + `createTrashChuteController`) with
 *    animated hinged flap lid, gulp swallow animation, and permanent Three.js resource disposal.
 * 4. One-tap "Clean Board" squeegee sweeper (`buildSweeperBlade3D` + `createBoardSweeper`) that
 *    sweeps and permanently deletes diced cubes, grinder ribbons, loose eyes, and wet puddles.
 * 5. 2D Fallback Canvas renderer (`drawKitchenChuteAndSweeper2D`) for Obscura / non-WebGL mode.
 *
 * Offline Android WebView safe: classic IIFE + CommonJS export, Three.js r128 PBR only.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MAX_ACTIVE_KITCHEN_BLOCKS: 8,
    CHUTE_X_OFFSET: 3.95,
    CHUTE_Z_POS: 0.15,
    CHUTE_RADIUS: 1.05,
    TRANSITION_SEC: 0.24,
    WIPE_IN_SEC: 0.11,
    WIPE_OUT_SEC: 0.13,
    GULP_DUR_SEC: 0.22,
    SWEEP_DUR_SEC: 0.48,
    DEBRIS_CAPS: {
      maxDiceCubes: 64,
      maxRibbons: 36,
      maxParticles: 96
    },
    STATIONS: ['puzzle', 'kitchen', 'bowl'],
    LID_MAX_OPEN_RAD: Math.PI * 0.46,
    LID_RESPONSE_SPEED: 14.0,
    COLORS: {
      steel: '#dce6ef',
      castIron: '#555f69',
      voidDark: '#101318',
      hazardYellow: '#f5c524',
      hazardBlack: '#22252a',
      silicone: '#2a3038',
      woodHandle: '#b97c43',
      sweepGlow: 'rgba(255, 250, 240, 0.32)'
    }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function easeInOutQuad(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) * 0.5;
  }

  function getStationKitchenX(explicitX) {
    if (typeof explicitX === 'number') return explicitX;
    if (BEM.CONFIG && BEM.CONFIG.STATIONS && typeof BEM.CONFIG.STATIONS.kitchenX === 'number') {
      return BEM.CONFIG.STATIONS.kitchenX;
    }
    return 13.5;
  }

  function getBoardExtents(opts) {
    const phys = (BEM.CONFIG && BEM.CONFIG.PHYSICS) || {};
    return {
      halfW: (opts && typeof opts.boardHalfW === 'number') ? opts.boardHalfW : (phys.boardHalfW || 3.35),
      halfD: (opts && typeof opts.boardHalfD === 'number') ? opts.boardHalfD : (phys.boardHalfD || 2.35)
    };
  }

  function emitAudio(eventName, payload) {
    const bus = BEM.AudioBus || global.AudioBus;
    if (bus && typeof bus.emit === 'function') {
      try { bus.emit(eventName, payload || {}); } catch (e) {}
    }
  }

  function setAudioRoom(room, audioObj) {
    const target = audioObj || BEM.Audio;
    if (target && typeof target.setActiveRoom === 'function') {
      try { target.setActiveRoom(room); } catch (e) {}
    }
  }

  function disposeObject3DResources(obj) {
    if (!obj) return;
    const disposeMat = mat => {
      if (!mat) return;
      const texKeys = ['map', 'normalMap', 'roughnessMap', 'bumpMap', 'metalnessMap', 'emissiveMap', 'alphaMap'];
      for (let i = 0; i < texKeys.length; i++) {
        const tex = mat[texKeys[i]];
        if (tex && tex.isCanvasTexture && typeof tex.dispose === 'function') {
          try { tex.dispose(); } catch (e) {}
        }
      }
      if (typeof mat.dispose === 'function') {
        try { mat.dispose(); } catch (e) {}
      }
    };
    const visit = node => {
      if (!node) return;
      if (node.geometry && typeof node.geometry.dispose === 'function') {
        try { node.geometry.dispose(); } catch (e) {}
      }
      if (Array.isArray(node.material)) {
        for (let i = 0; i < node.material.length; i++) disposeMat(node.material[i]);
      } else if (node.material) {
        disposeMat(node.material);
      }
      if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i++) visit(node.children[i]);
      }
    };
    visit(obj);
    if (obj.parent && typeof obj.parent.remove === 'function') {
      obj.parent.remove(obj);
    }
  }

  /* ============================================================================
   * 1. Papa's Pizzeria Discrete Scene Switching (`createSceneSwitcher`)
   * ============================================================================ */
  function createSceneSwitcher(opts = {}) {
    const hasThree = typeof THREE !== 'undefined';
    const makeRoot = name => {
      if (hasThree) {
        const g = new THREE.Group();
        g.name = `station_root_${name}`;
        return g;
      }
      return { name: `station_root_${name}`, visible: true, children: [] };
    };

    const providedRoots = opts.roots || {};
    const roots = {
      puzzle: providedRoots.puzzle || makeRoot('puzzle'),
      kitchen: providedRoots.kitchen || makeRoot('kitchen'),
      bowl: providedRoots.bowl || makeRoot('bowl')
    };

    const lights = opts.lights || {};
    const kitchenSpotLight = opts.kitchenSpotLight || null;
    const world = opts.world || null;
    const audio = opts.audio || null;
    const onSwap = typeof opts.onSwap === 'function' ? opts.onSwap : null;
    const onTransitionFrame = typeof opts.onTransitionFrame === 'function' ? opts.onTransitionFrame : null;

    const totalSec = typeof opts.transitionSec === 'number' ? Math.max(0.02, opts.transitionSec) : CONFIG.TRANSITION_SEC;
    const wipeInSec = typeof opts.wipeInSec === 'number'
      ? clamp(opts.wipeInSec, 0.01, totalSec * 0.85)
      : (totalSec * (CONFIG.WIPE_IN_SEC / CONFIG.TRANSITION_SEC));
    const wipeOutSec = Math.max(0.01, totalSec - wipeInSec);

    let active = CONFIG.STATIONS.indexOf(opts.initialStation) >= 0 ? opts.initialStation : 'puzzle';
    let previous = active;
    let target = active;
    let inTransition = false;
    let phase = 'idle'; // 'idle' | 'wipe-in' | 'wipe-out'
    let elapsed = 0;
    let swapped = false;
    let curtain = 0;
    let direction = 1;

    function toggleLightEntry(entry, vis) {
      if (!entry) return;
      if (Array.isArray(entry)) {
        for (let i = 0; i < entry.length; i++) {
          if (entry[i]) entry[i].visible = vis;
        }
      } else {
        entry.visible = vis;
      }
    }

    function setPieceListVis(list, vis, checkExtra) {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || !p.vis || !p.vis.group) continue;
        const allow = vis && (!checkExtra || checkExtra(p));
        p.vis.group.visible = !!allow;
      }
    }

    function applyVisibility(stationName) {
      const next = CONFIG.STATIONS.indexOf(stationName) >= 0 ? stationName : active;
      active = next;

      const rootKeys = Object.keys(roots);
      for (let i = 0; i < rootKeys.length; i++) {
        const k = rootKeys[i];
        if (roots[k]) roots[k].visible = (k === active);
      }

      const lightKeys = Object.keys(lights);
      for (let i = 0; i < lightKeys.length; i++) {
        const k = lightKeys[i];
        toggleLightEntry(lights[k], k === active);
      }
      if (kitchenSpotLight) {
        kitchenSpotLight.visible = (active === 'kitchen');
      }

      if (world) {
        world.activeStation = active;
        setPieceListVis(world.puzzlePieces, active === 'puzzle', p => !p.inContainer && !p.gone);
        setPieceListVis(world.conveyorPieces, active === 'puzzle', p => !p.gone);
        setPieceListVis(world.kitchenPieces, active === 'kitchen', p => !p.gone && !p._trashing);
        setPieceListVis(world.bowlItems, active === 'bowl', p => !p.gone);
      }

      setAudioRoom(active, audio);
      return active;
    }

    function performMidpointSwap() {
      if (swapped) return;
      swapped = true;
      const prev = active;
      applyVisibility(target);
      if (onSwap) {
        try { onSwap(active, prev); } catch (e) {}
      }
    }

    function switchTo(nextStation, switchOpts = {}) {
      if (CONFIG.STATIONS.indexOf(nextStation) < 0) {
        return { ok: false, reason: 'invalid_station', active };
      }
      const instant = !!switchOpts.instant;
      if (nextStation === active && !inTransition && !switchOpts.force) {
        applyVisibility(active);
        return { ok: true, changed: false, active };
      }

      const fromIdx = CONFIG.STATIONS.indexOf(active);
      const toIdx = CONFIG.STATIONS.indexOf(nextStation);
      direction = toIdx >= fromIdx ? 1 : -1;
      previous = active;
      target = nextStation;

      if (instant) {
        inTransition = false;
        phase = 'idle';
        elapsed = 0;
        curtain = 0;
        swapped = true;
        applyVisibility(target);
        if (onSwap) {
          try { onSwap(active, previous); } catch (e) {}
        }
        emitAudio('UI_CLICK', { room: 'ui', intensity: 0.75 });
        return { ok: true, changed: true, active, instant: true };
      }

      inTransition = true;
      phase = 'wipe-in';
      elapsed = 0;
      swapped = false;
      curtain = 0;
      emitAudio('UI_CLICK', { room: 'ui', intensity: 0.8 });
      return { ok: true, changed: true, active, target, inTransition: true };
    }

    function update(dt) {
      if (!inTransition) return getState();
      const step = Math.max(0, typeof dt === 'number' ? dt : 0);
      elapsed += step;

      if (elapsed < wipeInSec) {
        phase = 'wipe-in';
        curtain = easeInOutQuad(elapsed / wipeInSec);
      } else {
        if (!swapped) performMidpointSwap();
        if (elapsed < totalSec) {
          phase = 'wipe-out';
          const outT = (elapsed - wipeInSec) / wipeOutSec;
          curtain = 1 - easeInOutQuad(outT);
        } else {
          inTransition = false;
          phase = 'idle';
          elapsed = totalSec;
          curtain = 0;
        }
      }

      const st = getState();
      if (onTransitionFrame) {
        try { onTransitionFrame(st); } catch (e) {}
      }
      return st;
    }

    function seek(sec) {
      return update(Math.max(0, typeof sec === 'number' ? sec : totalSec));
    }

    function getActiveRootName() {
      return active;
    }

    function getState() {
      return {
        active,
        previous,
        target,
        inTransition,
        phase,
        elapsed,
        duration: totalSec,
        progress: inTransition ? clamp(elapsed / totalSec, 0, 1) : (swapped ? 1 : 0),
        curtain,
        direction,
        roots
      };
    }

    // Enforce strictly 1 visible station root from frame 0
    applyVisibility(active);

    return {
      roots,
      switchTo,
      update,
      seek,
      applyVisibility,
      getState,
      getActiveRootName
    };
  }

  /* ============================================================================
   * 2. On-Demand Kitchen Block Spawner (`dispenseNextBlock`)
   * ============================================================================ */
  function countActiveKitchenBlocks(world) {
    if (!world || !Array.isArray(world.kitchenPieces)) return 0;
    let count = 0;
    for (let i = 0; i < world.kitchenPieces.length; i++) {
      const p = world.kitchenPieces[i];
      if (p && !p.gone && !p._trashing) count++;
    }
    return count;
  }

  function dispenseNextBlock(world, spawnFn, opts = {}) {
    if (!world) {
      return { ok: false, reason: 'missing_world', remaining: 0 };
    }
    const maxActive = typeof opts.maxActive === 'number'
      ? Math.max(1, opts.maxActive)
      : CONFIG.MAX_ACTIVE_KITCHEN_BLOCKS;

    const activeCount = countActiveKitchenBlocks(world);
    const queue = Array.isArray(world.containerItems) ? world.containerItems : [];

    if (activeCount >= maxActive) {
      emitAudio('UI_INVALID', { room: 'kitchen', intensity: 0.9 });
      return {
        ok: false,
        reason: 'board_full',
        activeCount,
        maxActive,
        remaining: queue.length,
        message: `Board full (${activeCount}/${maxActive})! Toss blocks into the Trash Chute.`
      };
    }

    if (queue.length === 0) {
      emitAudio('UI_INVALID', { room: 'kitchen', intensity: 0.7 });
      return {
        ok: false,
        reason: 'empty_hopper',
        activeCount,
        maxActive,
        remaining: 0,
        message: 'Holding hopper is empty.'
      };
    }

    // Pop STRICTLY ONE block from containerItems (FIFO by default)
    const item = opts.lifo ? queue.pop() : queue.shift();
    if (item && typeof item === 'object') {
      item.inContainer = false;
    }

    let piece = null;
    if (typeof spawnFn === 'function') {
      piece = spawnFn(item, {
        world,
        activeIndex: activeCount,
        remaining: queue.length
      });
    }

    if (!piece) {
      const kx = getStationKitchenX(opts.kitchenX);
      const slotCol = activeCount % 4;
      const slotRow = Math.floor(activeCount / 4);
      const px = kx - 1.2 + slotCol * 0.9;
      const pz = -0.65 + slotRow * 1.15;
      piece = Object.assign({}, item, {
        id: (item && item.id) || (world.nextPuzzleId ? world.nextPuzzleId++ : Date.now()),
        inContainer: false,
        gone: false,
        roomLocation: 'kitchen',
        body: (item && item.body) || { x: px, y: 0.55, z: pz, vx: 0, vy: 0, vz: 0, footprintScale: 1 }
      });
    } else {
      piece.inContainer = false;
      piece.roomLocation = 'kitchen';
    }

    if (Array.isArray(world.kitchenPieces) && opts.autoPush !== false) {
      if (world.kitchenPieces.indexOf(piece) === -1) {
        world.kitchenPieces.push(piece);
      }
    }

    if (BEM.Phase2Contract && typeof BEM.Phase2Contract.syncEntitySchema === 'function') {
      BEM.Phase2Contract.syncEntitySchema(piece, { roomLocation: 'kitchen' });
    }

    const payload = (BEM.AudioBus && typeof BEM.AudioBus.payloadFromPiece === 'function')
      ? BEM.AudioBus.payloadFromPiece(piece, { room: 'kitchen', intensity: 0.95 })
      : { room: 'kitchen', intensity: 0.95 };
    emitAudio('GRID_PLOP', payload);
    emitAudio('UI_CLICK', { room: 'ui', intensity: 0.65 });

    return {
      ok: true,
      piece,
      item,
      activeCount: countActiveKitchenBlocks(world),
      maxActive,
      remaining: queue.length
    };
  }

  /* ============================================================================
   * 3. Interactive 3D Trash Chute (`buildTrashChuteGroup3D` + Controller)
   * ============================================================================ */
  function isOverTrashChute(wx, wz, kitchenX, radiusOverride) {
    const kx = getStationKitchenX(kitchenX);
    const cx = kx + CONFIG.CHUTE_X_OFFSET;
    const cz = CONFIG.CHUTE_Z_POS;
    const r = typeof radiusOverride === 'number' ? radiusOverride : CONFIG.CHUTE_RADIUS;
    const dx = wx - cx;
    const dz = wz - cz;
    return (dx * dx + dz * dz) <= r * r;
  }

  function makeFallbackPbrMaterial(hex, metalness, roughness, clearcoat) {
    if (typeof document !== 'undefined' && BEM.PBR && typeof BEM.PBR.getMetalMaterial === 'function' && metalness >= 0.5) {
      try { return BEM.PBR.getMetalMaterial(hex, { metalness, roughness }); } catch (e) {}
    }
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      metalness,
      roughness,
      clearcoat: clearcoat !== undefined ? clearcoat : 0.15,
      clearcoatRoughness: 0.28
    });
  }

  function buildTrashChuteGroup3D(steelMat, castIronMat) {
    if (typeof THREE === 'undefined') return null;

    const group = new THREE.Group();
    group.name = 'TrashChute3D';

    const steel = steelMat || makeFallbackPbrMaterial(CONFIG.COLORS.steel, 0.84, 0.26, 0.35);
    const iron = castIronMat || makeFallbackPbrMaterial(CONFIG.COLORS.castIron, 0.76, 0.46, 0.12);
    const voidMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CONFIG.COLORS.voidDark),
      metalness: 0.05,
      roughness: 0.96,
      clearcoat: 0.0
    });
    const hazardYMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CONFIG.COLORS.hazardYellow),
      metalness: 0.12,
      roughness: 0.36,
      clearcoat: 0.28
    });
    const hazardBMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CONFIG.COLORS.hazardBlack),
      metalness: 0.2,
      roughness: 0.52,
      clearcoat: 0.12
    });
    const rubberMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CONFIG.COLORS.silicone),
      metalness: 0.05,
      roughness: 0.72
    });

    // Lower angled cast-iron chute body descending below counter line
    const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.92, 1.38), iron);
    bodyMesh.position.set(0.06, -0.34, 0);
    bodyMesh.rotation.z = -0.14;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Countertop mounting collar flange
    const flange = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.12, 1.56), iron);
    flange.position.set(0, 0.10, 0);
    flange.castShadow = true;
    flange.receiveShadow = true;
    group.add(flange);

    // Brushed steel raised throat walls framing the chute mouth
    const wallSpecs = [
      [0, 0.26, -0.64, 1.18, 0.26, 0.12], // back wall
      [0, 0.26,  0.64, 1.18, 0.26, 0.12], // front wall
      [-0.54, 0.26, 0, 0.12, 0.26, 1.18], // left feed lip
      [ 0.54, 0.26, 0, 0.12, 0.26, 1.18]  // right outer wall
    ];
    for (let i = 0; i < wallSpecs.length; i++) {
      const [wx, wy, wz, sx, sy, sz] = wallSpecs[i];
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), steel);
      wMesh.position.set(wx, wy, wz);
      wMesh.castShadow = true;
      wMesh.receiveShadow = true;
      group.add(wMesh);
    }

    // Dark void mouth interior
    const voidMouth = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 1.14), voidMat);
    voidMouth.position.set(0, 0.16, 0);
    group.add(voidMouth);

    // Yellow-black hazard warning trim stripes along left entry apron and front trim
    const stripeCount = 7;
    const stripeSpan = 1.24;
    const stripeW = stripeSpan / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const mat = i % 2 === 0 ? hazardYMat : hazardBMat;
      const zPos = -stripeSpan * 0.5 + stripeW * (i + 0.5);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, stripeW * 0.96), mat);
      bar.position.set(-0.62, 0.18, zPos);
      bar.rotation.y = 0.22;
      group.add(bar);
    }
    for (let i = 0; i < 6; i++) {
      const mat = i % 2 === 0 ? hazardYMat : hazardBMat;
      const xPos = -0.5 + (i + 0.5) * (1.0 / 6);
      const fBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.05), mat);
      fBar.position.set(xPos, 0.26, 0.72);
      group.add(fBar);
    }

    // Hinge rod along back/right rim
    const hingeRod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.26, 10), iron);
    hingeRod.rotation.x = Math.PI * 0.5;
    hingeRod.position.set(0.52, 0.38, 0);
    group.add(hingeRod);

    // Animated hinged swinging flap lid (pivots open around Z axis on right hinge!)
    const lidPivot = new THREE.Group();
    lidPivot.name = 'TrashChuteLidPivot';
    lidPivot.position.set(0.50, 0.38, 0);

    const lidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.06, 1.20), steel);
    lidPlate.position.set(-0.52, 0, 0);
    lidPlate.castShadow = true;
    lidPlate.receiveShadow = true;
    lidPivot.add(lidPlate);

    const lidBumper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 1.14), rubberMat);
    lidBumper.position.set(-1.02, -0.01, 0);
    lidPivot.add(lidBumper);

    const lidHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.38), hazardYMat);
    lidHandle.position.set(-0.84, 0.06, 0);
    lidPivot.add(lidHandle);

    group.add(lidPivot);

    group.userData = {
      lidPivot,
      bodyMesh,
      mouthOffset: { x: 0, y: 0.16, z: 0 }
    };

    return group;
  }

  function createTrashChuteController(opts = {}) {
    const kitchenX = getStationKitchenX(opts.kitchenX);
    const chuteX = kitchenX + CONFIG.CHUTE_X_OFFSET;
    const chuteZ = CONFIG.CHUTE_Z_POS;
    const radius = typeof opts.radius === 'number' ? opts.radius : CONFIG.CHUTE_RADIUS;
    const gulpDurSec = typeof opts.gulpDurSec === 'number' ? Math.max(0.04, opts.gulpDurSec) : CONFIG.GULP_DUR_SEC;
    let chuteGroup = opts.chuteGroup || null;
    const onDisposePiece = typeof opts.onDisposePiece === 'function' ? opts.onDisposePiece : null;

    let hoverProximity = 0;
    let lidOpen = 0;
    let gulpPulse = 0;
    let totalTrashed = 0;
    const swallowing = [];

    function finalizeSwallow(entry) {
      if (entry.done) return;
      entry.done = true;

      if (entry.engine && typeof entry.engine.destroyPieceVisual === 'function') {
        try { entry.engine.destroyPieceVisual(entry.vis); } catch (e) {}
      } else if (entry.vis && entry.vis.group) {
        disposeObject3DResources(entry.vis.group);
      }

      if (entry.piece) {
        entry.piece.vis = null;
        entry.piece.gone = true;
      }

      if (onDisposePiece) {
        try { onDisposePiece(entry.piece); } catch (e) {}
      }

      // Slam lid shut with gulp bounce
      gulpPulse = 1.0;
      lidOpen = Math.min(lidOpen, 0.15);
    }

    function isOverChute(wx, wz, kitchenXOverride) {
      return isOverTrashChute(wx, wz, kitchenXOverride !== undefined ? kitchenXOverride : kitchenX, radius);
    }

    function setHoverProximity(value, isNormalized) {
      if (typeof value !== 'number' || !isFinite(value)) {
        hoverProximity = 0;
        return hoverProximity;
      }
      if (isNormalized) {
        hoverProximity = clamp(value, 0, 1);
      } else {
        // World distance to chute center: opens within 2.2 * radius
        const maxDist = radius * 2.2;
        hoverProximity = clamp(1 - value / Math.max(0.1, maxDist), 0, 1);
      }
      return hoverProximity;
    }

    function triggerGulpPulse() {
      gulpPulse = 1.0;
    }

    function trashBlock(piece, world, engine, trashOpts = {}) {
      if (!piece || piece._trashed) {
        return { ok: false, reason: 'invalid_or_already_trashed' };
      }

      piece._trashing = true;
      piece._trashed = true;
      piece.gone = true;

      // Remove immediately from world.kitchenPieces so active board cap frees right away
      if (world && Array.isArray(world.kitchenPieces)) {
        const idx = world.kitchenPieces.indexOf(piece);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
      }

      if (world) {
        world.stats = world.stats || {};
        world.stats.trashedCount = (world.stats.trashedCount || 0) + 1;
      }
      totalTrashed++;

      const vis = piece.vis || null;
      const startPos = {
        x: piece.body ? piece.body.x : (vis && vis.group ? vis.group.position.x : chuteX),
        y: piece.body ? (piece.body.y || 0.45) : (vis && vis.group ? vis.group.position.y : 0.45),
        z: piece.body ? piece.body.z : (vis && vis.group ? vis.group.position.z : chuteZ)
      };
      const startScale = (vis && vis.group && vis.group.scale)
        ? { x: vis.group.scale.x || 1, y: vis.group.scale.y || 1, z: vis.group.scale.z || 1 }
        : { x: 1, y: 1, z: 1 };

      const entry = {
        piece,
        vis,
        engine: engine || null,
        elapsed: 0,
        duration: gulpDurSec,
        startPos,
        startScale,
        done: false
      };

      lidOpen = Math.max(lidOpen, 0.95);
      gulpPulse = 0.85;

      emitAudio('GRID_PLOP', { room: 'kitchen', intensity: 1.0, worldX: chuteX });

      if (trashOpts.instant || !vis) {
        finalizeSwallow(entry);
        return { ok: true, trashed: true, immediate: true, trashedCount: world && world.stats ? world.stats.trashedCount : totalTrashed };
      }

      swallowing.push(entry);
      return { ok: true, trashed: true, immediate: false, trashedCount: world && world.stats ? world.stats.trashedCount : totalTrashed };
    }

    function update(dt) {
      const sdt = Math.max(0, typeof dt === 'number' ? dt : 0);

      for (let i = swallowing.length - 1; i >= 0; i--) {
        const e = swallowing[i];
        e.elapsed += sdt;
        const p = clamp(e.elapsed / e.duration, 0, 1);
        const eased = p * p;

        if (e.vis && e.vis.group) {
          const g = e.vis.group;
          g.position.x = e.startPos.x + (chuteX - e.startPos.x) * eased;
          g.position.z = e.startPos.z + (chuteZ - e.startPos.z) * eased;
          g.position.y = e.startPos.y + (-0.36 - e.startPos.y) * eased + Math.sin(p * Math.PI) * 0.24;
          const s = Math.max(0.04, 1 - eased * 0.94);
          g.scale.set(e.startScale.x * s, e.startScale.y * s, e.startScale.z * s);
          if (g.rotation) g.rotation.z -= sdt * 7.5;
        }

        if (p >= 1) {
          finalizeSwallow(e);
          swallowing.splice(i, 1);
        }
      }

      const targetOpen = swallowing.length > 0 ? 1.0 : hoverProximity;
      const blend = Math.min(1, sdt * CONFIG.LID_RESPONSE_SPEED);
      lidOpen += (targetOpen - lidOpen) * blend;
      if (Math.abs(lidOpen - targetOpen) < 0.002) lidOpen = targetOpen;

      if (gulpPulse > 0) {
        gulpPulse = Math.max(0, gulpPulse - sdt * 4.2);
      }

      // Sync 3D chute lid pivot & subtle gulp bounce
      if (chuteGroup && chuteGroup.userData && chuteGroup.userData.lidPivot) {
        // Negative Z rotation lifts left edge of lid upward around right hinge
        chuteGroup.userData.lidPivot.rotation.z = -lidOpen * CONFIG.LID_MAX_OPEN_RAD;
        const squash = 1 + Math.sin(gulpPulse * Math.PI) * 0.06;
        chuteGroup.scale.set(squash, 1 / squash, squash);
      }

      return getState();
    }

    function setChuteGroup(group) {
      chuteGroup = group;
    }

    function getState() {
      return {
        x: chuteX,
        z: chuteZ,
        radius,
        lidOpen,
        lidAngleRad: lidOpen * CONFIG.LID_MAX_OPEN_RAD,
        hoverProximity,
        gulpPulse,
        swallowingCount: swallowing.length,
        totalTrashed
      };
    }

    return {
      isOverChute,
      setHoverProximity,
      triggerGulpPulse,
      setChuteGroup,
      trashBlock,
      update,
      getState
    };
  }

  /* ============================================================================
   * 4. One-Tap "Clean Board" Sweeper (`buildSweeperBlade3D` + `createBoardSweeper`)
   * ============================================================================ */
  function buildSweeperBlade3D(steelMat, woodMat, opts = {}) {
    if (typeof THREE === 'undefined') return null;

    const ext = getBoardExtents(opts);
    const bladeLen = ext.halfD * 2 + 0.36;

    const group = new THREE.Group();
    group.name = 'BoardSweeperBlade3D';

    const steel = steelMat || makeFallbackPbrMaterial(CONFIG.COLORS.steel, 0.86, 0.22, 0.4);
    let wood = woodMat || null;
    if (!wood && typeof document !== 'undefined' && BEM.PBR && typeof BEM.PBR.getWoodMaterial === 'function') {
      try { wood = BEM.PBR.getWoodMaterial(); } catch (e) {}
    }
    if (!wood) {
      wood = makeFallbackPbrMaterial(CONFIG.COLORS.woodHandle, 0.0, 0.54, 0.18);
    }
    const siliconeMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(CONFIG.COLORS.silicone),
      metalness: 0.05,
      roughness: 0.65,
      clearcoat: 0.22
    });

    // Main brushed stainless bench-scraper blade spanning board depth (Z)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, bladeLen), steel);
    blade.position.set(0, 0.25, 0);
    blade.castShadow = true;
    blade.receiveShadow = true;
    group.add(blade);

    // Lower flexible silicone squeegee wiper edge hugging the butcher block
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, bladeLen + 0.04), siliconeMat);
    wiper.position.set(0.015, 0.04, 0);
    group.add(wiper);

    // Reinforcing steel top spine clamp
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, bladeLen + 0.06), steel);
    spine.position.set(0, 0.48, 0);
    spine.castShadow = true;
    group.add(spine);

    // Rounded wooden bench-scraper grip handle along top
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, bladeLen * 0.86, 12), wood);
    handle.rotation.x = Math.PI * 0.5;
    handle.position.set(-0.02, 0.58, 0);
    handle.castShadow = true;
    group.add(handle);

    group.visible = false;
    return group;
  }

  function createBoardSweeper(opts = {}) {
    const kitchenX = getStationKitchenX(opts.kitchenX);
    const ext = getBoardExtents(opts);
    const sweepDurSec = typeof opts.sweepDurSec === 'number' ? Math.max(0.05, opts.sweepDurSec) : CONFIG.SWEEP_DUR_SEC;
    let sweeperGroup = opts.sweeperGroup || null;
    const chuteController = opts.chuteController || null;
    const defaultBoardSurface = opts.boardSurface || null;
    const onComplete = typeof opts.onComplete === 'function' ? opts.onComplete : null;

    const startX = kitchenX - ext.halfW - 0.24;
    const endX = kitchenX + ext.halfW + 0.60;

    let active = false;
    let elapsed = 0;
    let progress = 0;
    let bladeX = startX;
    let currentWorld = opts.world || null;
    let currentEngine = opts.engine || null;
    let currentSurface = defaultBoardSurface;
    let lastResult = {
      cubesCleared: 0,
      ribbonsCleared: 0,
      eyesCleared: 0,
      puddlesCleared: 0,
      totalCleared: 0
    };

    function flushDecalCanvas(world, engine, surface) {
      if (world) {
        world.kitchenPuddlesDirty = true;
      }
      const surf = surface || (engine && engine.refs && engine.refs.kitchenBoardSurface) || null;
      if (surf) {
        if (typeof surf.redrawPuddles === 'function') {
          try { surf.redrawPuddles([], ext.halfW, ext.halfD); } catch (e) {}
        } else if (surf.decalCanvas && typeof surf.decalCanvas.getContext === 'function') {
          const dctx = surf.decalCanvas.getContext('2d');
          if (dctx) dctx.clearRect(0, 0, surf.decalCanvas.width, surf.decalCanvas.height);
          if (surf.decalTexture) surf.decalTexture.needsUpdate = true;
        }
      }
      if (engine && typeof engine.syncKitchenPuddles === 'function') {
        try { engine.syncKitchenPuddles([]); } catch (e) {}
      }
    }

    function disposeVisualList(list, engine) {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!item) continue;
        if (item.vis) {
          if (engine && typeof engine.destroyPieceVisual === 'function') {
            try { engine.destroyPieceVisual(item.vis); } catch (e) {}
          } else if (item.vis.group) {
            disposeObject3DResources(item.vis.group);
          }
          item.vis = null;
        } else if (item.mesh) {
          disposeObject3DResources(item.mesh);
          item.mesh = null;
        }
      }
    }

    function pushDebrisAhead(world, edgeX) {
      if (!world) return;
      const pushList = list => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
          const d = list[i];
          if (!d || typeof d.x !== 'number') continue;
          if (d.x < edgeX) {
            d.x = edgeX;
            if (typeof d.lx === 'number') d.lx = edgeX - kitchenX;
            if (typeof d.vx === 'number') d.vx = Math.max(d.vx, 4.5);
          }
        }
      };
      pushList(world.kitchenDiceCubes);
      if (world.grinder) pushList(world.grinder.ribbons);
      pushList(world.kitchenLooseEyes);
      pushList(world.kitchenPuddles);
    }

    function finishSweep() {
      const w = currentWorld;
      const eng = currentEngine;

      const cubesCleared = (w && Array.isArray(w.kitchenDiceCubes)) ? w.kitchenDiceCubes.length : 0;
      const ribbonsCleared = (w && w.grinder && Array.isArray(w.grinder.ribbons)) ? w.grinder.ribbons.length : 0;
      const eyesCleared = (w && Array.isArray(w.kitchenLooseEyes)) ? w.kitchenLooseEyes.length : 0;
      const puddlesCleared = (w && Array.isArray(w.kitchenPuddles)) ? w.kitchenPuddles.length : 0;

      if (w) {
        disposeVisualList(w.kitchenDiceCubes, eng);
        disposeVisualList(w.kitchenLooseEyes, eng);
        if (Array.isArray(w.kitchenDiceCubes)) w.kitchenDiceCubes.length = 0;
        if (w.grinder && Array.isArray(w.grinder.ribbons)) w.grinder.ribbons.length = 0;
        if (Array.isArray(w.kitchenLooseEyes)) w.kitchenLooseEyes.length = 0;
        if (Array.isArray(w.kitchenPuddles)) w.kitchenPuddles.length = 0;
      }

      flushDecalCanvas(w, eng, currentSurface);

      const totalCleared = cubesCleared + ribbonsCleared + eyesCleared + puddlesCleared;
      lastResult = {
        cubesCleared,
        ribbonsCleared,
        eyesCleared,
        puddlesCleared,
        totalCleared
      };

      if (w) {
        w.stats = w.stats || {};
        w.stats.sweepsCount = (w.stats.sweepsCount || 0) + 1;
        w.stats.scrapsSwept = (w.stats.scrapsSwept || 0) + totalCleared;
      }

      active = false;
      progress = 1;
      bladeX = endX;
      if (sweeperGroup) sweeperGroup.visible = false;

      if (chuteController) {
        chuteController.setHoverProximity(0, true);
        if (typeof chuteController.triggerGulpPulse === 'function') {
          chuteController.triggerGulpPulse();
        }
      }

      emitAudio('GRID_PLOP', { room: 'kitchen', intensity: 0.9, worldX: kitchenX + CONFIG.CHUTE_X_OFFSET });

      if (onComplete) {
        try { onComplete(lastResult); } catch (e) {}
      }
      return lastResult;
    }

    function startSweep(worldArg, engineArg, sweepOpts = {}) {
      if (active && !sweepOpts.restart) {
        return { ok: false, reason: 'already_sweeping' };
      }
      currentWorld = worldArg || currentWorld;
      currentEngine = engineArg || currentEngine;
      if (sweepOpts.boardSurface) currentSurface = sweepOpts.boardSurface;

      active = true;
      elapsed = 0;
      progress = 0;
      bladeX = startX;

      if (sweeperGroup) {
        sweeperGroup.visible = true;
        sweeperGroup.position.set(bladeX, 0.16, 0);
        sweeperGroup.rotation.z = 0;
      }

      emitAudio('AXE_WHOOSH', { room: 'kitchen', intensity: 0.65, worldX: kitchenX });

      if (sweepOpts.instant) {
        const res = finishSweep();
        return Object.assign({ ok: true, immediate: true }, res);
      }

      return { ok: true, started: true, duration: sweepDurSec };
    }

    function update(dt) {
      if (!active) return null;
      const sdt = Math.max(0, typeof dt === 'number' ? dt : 0);
      elapsed += sdt;
      progress = clamp(elapsed / sweepDurSec, 0, 1);
      const eased = easeInOutQuad(progress);
      bladeX = startX + (endX - startX) * eased;

      if (sweeperGroup) {
        sweeperGroup.visible = true;
        sweeperGroup.position.set(bladeX, 0.16, 0);
        sweeperGroup.rotation.z = -0.14 * Math.sin(progress * Math.PI);
      }

      // Open Trash Chute lid smoothly as squeegee nears the right edge
      if (chuteController) {
        chuteController.setHoverProximity(clamp((progress - 0.35) / 0.55, 0, 1), true);
      }

      pushDebrisAhead(currentWorld, bladeX + 0.18);

      if (progress >= 1) {
        return finishSweep();
      }
      return null;
    }

    function isSweeping() {
      return active;
    }

    function setSweeperGroup(group) {
      sweeperGroup = group;
    }

    function getState() {
      return {
        active,
        progress,
        elapsed,
        duration: sweepDurSec,
        bladeX,
        startX,
        endX,
        lastResult
      };
    }

    return {
      startSweep,
      update,
      isSweeping,
      setSweeperGroup,
      getState
    };
  }

  /* ============================================================================
   * 5. 2D Fallback Renderer (`drawKitchenChuteAndSweeper2D`)
   * ============================================================================ */
  function drawKitchenChuteAndSweeper2D(ctx, kitchenX, proj, scale, chuteState, sweeperState) {
    if (!ctx || typeof proj !== 'function') return;
    const kx = getStationKitchenX(kitchenX);
    const pxScale = typeof scale === 'number' && scale > 0 ? scale : 42;
    const cs = chuteState || {};
    const cx = typeof cs.x === 'number' ? cs.x : (kx + CONFIG.CHUTE_X_OFFSET);
    const cz = typeof cs.z === 'number' ? cs.z : CONFIG.CHUTE_Z_POS;
    const lidOpen = clamp(typeof cs.lidOpen === 'number' ? cs.lidOpen : 0, 0, 1);
    const hover = clamp(typeof cs.hoverProximity === 'number' ? cs.hoverProximity : 0, 0, 1);
    const gulp = clamp(typeof cs.gulpPulse === 'number' ? cs.gulpPulse : 0, 0, 1);

    const drawQuad = (pts, fill, stroke, lineW) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineW || 1.8; ctx.stroke(); }
    };

    ctx.save();

    // 1. Trash Chute 2D isometric prism on front-right counter edge
    const hw = 0.58, hd = 0.68;
    const baseTop = [
      proj(cx - hw, 0.24, cz - hd),
      proj(cx + hw, 0.24, cz - hd),
      proj(cx + hw, 0.24, cz + hd),
      proj(cx - hw, 0.24, cz + hd)
    ];
    const baseBot = [
      proj(cx - hw, -0.25, cz - hd),
      proj(cx + hw, -0.25, cz - hd),
      proj(cx + hw, -0.25, cz + hd),
      proj(cx - hw, -0.25, cz + hd)
    ];

    // Front & side cast-iron chute housing
    drawQuad([baseTop[3], baseTop[2], baseBot[2], baseBot[3]], '#3f4750', '#24292e', 1.6);
    drawQuad([baseTop[0], baseTop[3], baseBot[3], baseBot[0]], '#4e5863', '#24292e', 1.6);
    drawQuad(baseTop, '#6e7a86', '#2b323a', 1.8);

    // Dark void mouth interior
    const iw = 0.44, id = 0.52;
    const voidQuad = [
      proj(cx - iw, 0.25, cz - id),
      proj(cx + iw, 0.25, cz - id),
      proj(cx + iw, 0.25, cz + id),
      proj(cx - iw, 0.25, cz + id)
    ];
    drawQuad(voidQuad, CONFIG.COLORS.voidDark, '#2b3138', 1.4);

    // Yellow-black hazard warning stripes along left feed apron
    const stripes = 6;
    for (let i = 0; i < stripes; i++) {
      const z0 = cz - hd + (i / stripes) * (hd * 2);
      const z1 = cz - hd + ((i + 1) / stripes) * (hd * 2);
      const sq = [
        proj(cx - hw - 0.14, 0.22, z0),
        proj(cx - hw, 0.24, z0),
        proj(cx - hw, 0.24, z1),
        proj(cx - hw - 0.14, 0.22, z1)
      ];
      drawQuad(sq, i % 2 === 0 ? CONFIG.COLORS.hazardYellow : CONFIG.COLORS.hazardBlack, null, 0);
    }

    // Animated hinged swinging flap lid (hinged along right edge cx + iw)
    const ang = lidOpen * CONFIG.LID_MAX_OPEN_RAD;
    const lidSpan = iw * 2;
    const tipX = (cx + iw) - Math.cos(ang) * lidSpan;
    const tipY = 0.28 + Math.sin(ang) * lidSpan;
    const lidQuad = [
      proj(tipX, tipY, cz - id),
      proj(cx + iw, 0.28, cz - id),
      proj(cx + iw, 0.28, cz + id),
      proj(tipX, tipY, cz + id)
    ];
    drawQuad(lidQuad, lidOpen > 0.3 ? '#d7e2ec' : '#bcc8d4', '#39434d', 1.8);

    // Interactive hover / gulp ring cue
    if (hover > 0.18 || gulp > 0.05) {
      const center = proj(cx, 0.26, cz);
      const pulseR = Math.max(12, pxScale * (0.68 + gulp * 0.18));
      ctx.strokeStyle = hover > 0.5
        ? `rgba(245, 197, 36, ${(0.55 + hover * 0.4).toFixed(2)})`
        : `rgba(220, 230, 239, ${(0.35 + gulp * 0.45).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(center[0], center[1], pulseR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Active Clean Board Squeegee Blade
    const sw = sweeperState || null;
    if (sw && sw.active) {
      const ext = getBoardExtents();
      const bx = typeof sw.bladeX === 'number' ? sw.bladeX : (kx - ext.halfW);
      const zMin = -ext.halfD - 0.15;
      const zMax = ext.halfD + 0.15;

      // Clean sheen trail behind squeegee
      const trailX = Math.max(kx - ext.halfW, bx - 0.85);
      const trailQuad = [
        proj(trailX, 0.17, zMin),
        proj(bx, 0.17, zMin),
        proj(bx, 0.17, zMax),
        proj(trailX, 0.17, zMax)
      ];
      drawQuad(trailQuad, CONFIG.COLORS.sweepGlow, null, 0);

      // Stainless steel vertical scraper blade
      const bladeQuad = [
        proj(bx, 0.18, zMin),
        proj(bx, 0.18, zMax),
        proj(bx - 0.06, 0.62, zMax),
        proj(bx - 0.06, 0.62, zMin)
      ];
      drawQuad(bladeQuad, '#dce6ef', '#4c5762', 2.0);

      // Wooden handle bar along top of blade
      const h0 = proj(bx - 0.08, 0.68, zMin * 0.86);
      const h1 = proj(bx - 0.08, 0.68, zMax * 0.86);
      ctx.strokeStyle = CONFIG.COLORS.woodHandle;
      ctx.lineWidth = Math.max(4, pxScale * 0.13);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(h0[0], h0[1]);
      ctx.lineTo(h1[0], h1[1]);
      ctx.stroke();
    }

    ctx.restore();
  }

  const SceneKitchenP3 = {
    CONFIG,
    createSceneSwitcher,
    dispenseNextBlock,
    isOverTrashChute,
    buildTrashChuteGroup3D,
    createTrashChuteController,
    buildSweeperBlade3D,
    createBoardSweeper,
    drawKitchenChuteAndSweeper2D
  };

  BEM.SceneKitchenP3 = SceneKitchenP3;
  if (typeof module !== 'undefined' && module.exports) module.exports = SceneKitchenP3;
})(typeof window !== 'undefined' ? window : globalThis);
