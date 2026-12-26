/* Block Eviscerate Mobile — All 10 Branch Loops, Meat Grinder & Sub-Lethal Trauma Mechanics
 * Integrates:
 * - Module 6: Authoritative WorldStateStore continuity, Auto-Grinding Meat Grinder,
 *   tool blade grime, drying puddles, and room-routed spatial audio.
 * - Module 7: 1:1 UV-locked Anatomical Face-Bisection (Anti-Mitosis Rule) & faceless offcuts.
 * - Module 8: Plastic vertex dents, sub-surface chroma bruising, aborted-cut score marks,
 *   kinetic wall/board slams, hold-to-squeeze, tenderizer waffle hits, and 4-tier trauma.
 * Zero Red Blood / Chroma-Juice Only strictly enforced everywhere!
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MAX_KITCHEN_PIECES: 26,
    MAX_BOWL_ITEMS: 48,
    CONVEYOR_SPAWN_SEC: 2.8,
    CONVEYOR_SPEED: 1.55
  };

  function createLoopsManager(engine, cutscenes, world, callbacks = {}) {
    const C = BEM.CONFIG;
    let nextKitchenId = 1;
    let conveyorTimer = 0;

    // Phase 2: Authoritative WorldStateStore permanence enhancer + Tool State Machines + Anti-Fling Kitchen Grid + Face/FFD Hand Abuse!
    if (BEM.PermanenceP2 && BEM.PermanenceP2.enhanceWorldStore) {
      BEM.PermanenceP2.enhanceWorldStore(world);
    }
    const kitchenGrid = (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.createKitchenGridLayout)
      ? BEM.ToolsGridJuiceP2.createKitchenGridLayout({ kitchenX: C.STATIONS.kitchenX, audioBus: BEM.AudioBus })
      : null;
    const hoverTelegrapher = (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.createHoverTelegrapher)
      ? BEM.ToolsGridJuiceP2.createHoverTelegrapher({ audioBus: BEM.AudioBus })
      : null;
    const handAbuse = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.createHandAbuseController)
      ? BEM.FaceTraumaP2.createHandAbuseController({ audioBus: BEM.AudioBus })
      : null;

    // Phase 3: Interactive 3D Trash Chute & Animated Clean Board Sweeper (saves mobile FPS!)
    const trashChute = (BEM.SceneKitchenP3 && BEM.SceneKitchenP3.createTrashChuteController)
      ? BEM.SceneKitchenP3.createTrashChuteController({
          kitchenX: C.STATIONS.kitchenX,
          chuteGroup: engine.refs ? engine.refs.trashChuteGroup : null,
          audioBus: BEM.AudioBus
        })
      : null;
    const boardSweeper = (BEM.SceneKitchenP3 && BEM.SceneKitchenP3.createBoardSweeper)
      ? BEM.SceneKitchenP3.createBoardSweeper({
          kitchenX: C.STATIONS.kitchenX,
          sweeperGroup: engine.refs ? engine.refs.sweeperGroup : null,
          audioBus: BEM.AudioBus
        })
      : null;

    function notify(msg, tone = 'info') {
      if (callbacks.onToast) callbacks.onToast(msg, tone);
    }
    function refreshUI() {
      if (callbacks.onStateChange) callbacks.onStateChange();
    }
    function chromaOf(colorIdx) {
      const hex = C.PALETTE[(colorIdx || 0) % C.PALETTE.length];
      return BEM.WorldStore.deriveChromaJuice(hex);
    }

    /* Logical Physical Preconditions (Zero Progression Locks!) */
    function checkPreconditions() {
      const cont = world.containerItems.length;
      const kp = world.kitchenPieces.length;
      const cubes = world.kitchenDiceCubes.length;
      const eyes = world.kitchenLooseEyes.length;
      const ribbons = world.grinder.ribbons.length;
      const smashed = world.kitchenPieces.filter(p => p.body.heightScale < 0.78 || (p.traumaLevel || 0) >= 0.35).length;
      const hurt = world.kitchenPieces.filter(p =>
        p.isCut || p.unscrewed || p.cookLevel > 0.15 || p.body.heightScale < 0.85 ||
        (p.traumaLevel || 0) >= 0.20 ||
        (p.traumaDecals && (p.traumaDecals.bruises.length > 0 || p.traumaDecals.scoreLines.length > 0))
      ).length;

      return {
        kitchen:   { ready: cont > 0 || kp > 0 || cubes > 0 || ribbons > 0, reason: 'Toss at least 1 block or offcut into the Container first!' },
        mold:      { ready: cubes >= 2 || ribbons >= 2 || smashed >= 1,     reason: 'Mince, grind, or smash blocks into pulp first!' },
        diner:     { ready: kp > 0 || cubes > 0 || ribbons > 0,             reason: 'Prepare at least 1 sliced, minced, or ground block in Kitchen first!' },
        hardware:  { ready: kp > 0,                                         reason: 'Slide a block into the Kitchen first to unscrew, drill, or staple it!' },
        distill:   { ready: kp > 0 || cubes > 0 || ribbons > 0,             reason: 'Have scraps or blocks on the Kitchen board to blend into sauce!' },
        griddle:   { ready: kp > 0,                                         reason: 'Bring a block onto the Kitchen board to sear or blowtorch!' },
        hydraulic: { ready: kp + (cubes >= 4 ? 1 : 0) >= 2,                 reason: 'Place 2+ blocks or scraps in the Kitchen before crushing!' },
        mercy:     { ready: hurt > 0,                                       reason: 'Slice, bruise, dent, or score a block first before patching it up!' },
        conveyor:  { ready: true,                                           reason: 'Always ready!' },
        bowl:      { ready: cont + kp + cubes + eyes > 0,                   reason: 'Collect tossed blocks, minced cubes, or unscrewed eyes first!' }
      };
    }

    /* Spawn a 3D Kitchen Physics Piece with Deformable Mesh, UV-Locked FaceRig & Trauma Decals */
    function spawnKitchenPiece(opts) {
      if (world.kitchenPieces.length >= CONFIG.MAX_KITCHEN_PIECES) {
        const oldest = world.kitchenPieces.shift();
        engine.destroyPieceVisual(oldest.vis);
      }
      const kx = C.STATIONS.kitchenX;
      const rawPoly = opts.poly || BEM.PolyCut.polyominoToPolygon(opts.cells || [[0, 0], [1, 0], [0, 1]], 0.78);
      const deform = opts.deform || BEM.PolyCut.createDeformState(rawPoly, C.DEFORM.segsPerUnit);
      const ffdCage = opts.ffdCage || (BEM.FaceTraumaP2 ? BEM.FaceTraumaP2.createFfdCage(deform.basePoly, 3, 3, opts.springStiffness !== undefined ? opts.springStiffness : 1.0) : null);
      const deformedPoly = (ffdCage && BEM.FaceTraumaP2)
        ? BEM.FaceTraumaP2.deformPolygonWithFfd(deform.basePoly, ffdCage, deform.dentOffsets)
        : BEM.PolyCut.computeDeformedPolygon(deform.basePoly, deform.dentOffsets, deform.elasticOffsets);
      const faceRig = opts.faceRig !== undefined
        ? opts.faceRig
        : BEM.PolyCut.createFaceRig(deformedPoly);
      if (faceRig && BEM.FaceTraumaP2 && BEM.FaceTraumaP2.evaluateExactAnatomy) {
        Object.assign(faceRig, BEM.FaceTraumaP2.evaluateExactAnatomy(deformedPoly, faceRig));
      }
      const hasFace = opts.hasFace !== undefined
        ? opts.hasFace
        : !!(faceRig && faceRig.hasAnyFace);

      const b = BEM.PolyCut.polygonBounds(deformedPoly);
      const radius = Math.max(0.32, Math.hypot(b.w, b.h) * 0.42);
      const body = BEM.Physics3D.createBody({
        x: opts.x !== undefined ? opts.x : kx + (Math.random() - 0.5) * 3.0,
        y: opts.y !== undefined ? opts.y : 1.1,
        z: opts.z !== undefined ? opts.z : (Math.random() - 0.5) * 2.0,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        vz: opts.vz || 0,
        rotY: opts.rotY || (Math.random() - 0.5) * 0.45,
        radius,
        heightScale: opts.heightScale || 1.0,
        footprintScale: opts.footprintScale || 1.0,
        springStiffness: opts.springStiffness !== undefined ? opts.springStiffness : 1.0,
        hasSpringLegs: !!opts.hasSpringLegs
      });
      const piece = {
        id: nextKitchenId++,
        poly: rawPoly,
        polygon: deformedPoly,
        deform,
        ffdCage,
        dentOffsets: deform.dentOffsets,
        deformedPoly,
        faceRig,
        traumaDecals: opts.traumaDecals || BEM.PolyCut.createTraumaDecals(),
        surfaceStamps: opts.surfaceStamps ? opts.surfaceStamps.slice() : [],
        traumaLevel: opts.traumaLevel || 0,
        traumaTier: BEM.WorldStore.traumaTier(opts.traumaLevel || 0),
        wetnessTimer: opts.wetnessTimer || 0,
        roomLocation: 'kitchen',
        squeezePress: 0,
        cells: opts.cells || null,
        colorIdx: opts.colorIdx !== undefined ? opts.colorIdx : 0,
        extrudeH: opts.extrudeH || C.SLAB.depth,
        isCut: !!opts.isCut,
        cookLevel: opts.cookLevel || 0,
        mood: opts.mood || (opts.isCut ? 'beg' : 'scared'),
        hasFace,
        bandaged: !!opts.bandaged,
        unscrewed: !!opts.unscrewed,
        stapled: !!opts.stapled,
        hasSpringLegs: !!opts.hasSpringLegs,
        drillHoles: opts.drillHoles ? opts.drillHoles.slice() : [],
        body,
        wx: body.x,
        wy: body.y,
        wz: body.z,
        _tremorX: 0,
        _tremorZ: 0,
        _squashY: 1,
        _squashXZ: 1,
        vis: null
      };
      if (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.syncPieceFaceFields) BEM.FaceTraumaP2.syncPieceFaceFields(piece);
      if (BEM.Phase2Contract && BEM.Phase2Contract.syncEntitySchema) BEM.Phase2Contract.syncEntitySchema(piece, { roomLocation: 'kitchen' });
      piece.vis = engine.buildPieceVisual(piece);
      world.kitchenPieces.push(piece);
      return piece;
    }

    function rebuildKitchenPieceMesh(p) {
      p.deformedPoly = (p.ffdCage && BEM.FaceTraumaP2)
        ? BEM.FaceTraumaP2.deformPolygonWithFfd(p.deform.basePoly, p.ffdCage, p.deform.dentOffsets)
        : BEM.PolyCut.computeDeformedPolygon(p.deform.basePoly, p.deform.dentOffsets, p.deform.elasticOffsets);
      p.polygon = p.deformedPoly;
      if (p.ffdCage && BEM.FaceTraumaP2 && BEM.FaceTraumaP2.syncDecalsFromCage) BEM.FaceTraumaP2.syncDecalsFromCage(p);
      engine.rebuildPieceVisual(p);
    }

    function overGrinderHopper(wx, wz) {
      const gx = C.STATIONS.kitchenX + C.GRINDER.xOffset;
      const gz = C.GRINDER.zPos;
      return Math.hypot(wx - gx, wz - gz) <= C.GRINDER.hopperRadius;
    }

    /* Module 6.2: Feed any Kitchen block into the continuous Auto-Grinding Meat Grinder */
    function feedMeatGrinder(piece) {
      const target = piece || world.kitchenPieces[0];
      if (!target) {
        BEM.Audio.SFX.bumpLocked();
        notify('Bring a block onto the Kitchen board before feeding the Grinder!', 'warn');
        return null;
      }
      const idx = world.kitchenPieces.indexOf(target);
      if (idx >= 0) world.kitchenPieces.splice(idx, 1);
      engine.destroyPieceVisual(target.vis);

      const job = world.enqueueGrinderJob({
        colorIdx: target.colorIdx,
        blockId: target.id,
        blockMass: target.blockMass || 1.0,
        hasMouth: target.hasMouth !== false,
        isMouthBisected: !!target.isMouthBisected,
        voiceArchetype: target.voiceArchetype || 'cute',
        traumaLevel: Math.min(1, (target.traumaLevel || 0) + 0.35)
      });
      const cj = chromaOf(target.colorIdx);
      const gx = C.STATIONS.kitchenX + C.GRINDER.xOffset;
      const gz = C.GRINDER.zPos;
      if (engine.emitViscera) engine.emitViscera(gx, 1.15, gz, target.colorIdx, 16, { speedMult: 1.0, up: 4.5, room: 'kitchen' });
      else engine.emitParticles(gx, 1.15, gz, cj.juiceHex, 16, { speed: 3.4, up: 4.5 });
      if (BEM.AudioBus) {
        BEM.AudioBus.emit('MINCER_CHURN_LOOP', BEM.AudioBus.payloadFromPiece(target, { room: 'kitchen', active: true, rpm: 64, worldX: gx }));
        BEM.AudioBus.emit('VOCAL_CLEAVE_SCREAM', BEM.AudioBus.payloadFromPiece(target, { room: 'kitchen', interrupt: true, worldX: gx }));
      }
      world.setToolGrime('mincer', target.colorIdx, cj.base);
      notify('Grinder running! Switch to Puzzle Tray to hear it muffled through the wall!', 'ok');
      refreshUI();
      return job;
    }

    /* Helper: spawn 1 Kitchen block from a queued Container item */
    function spawnFromContainerSpec(it) {
      const kx = C.STATIONS.kitchenX;
      const poly = it.poly || BEM.PolyCut.polyominoToPolygon(it.cells || [[0, 0], [1, 0]], 0.78);
      const p = spawnKitchenPiece({
        poly,
        deform: it.deform || null,
        ffdCage: it.ffdCage || null,
        faceRig: it.faceRig !== undefined ? it.faceRig : undefined,
        traumaDecals: it.traumaDecals || null,
        surfaceStamps: it.surfaceStamps || null,
        traumaLevel: it.traumaLevel || 0,
        wetnessTimer: it.wetnessTimer || (it.isCut ? C.DEFORM.wetnessInitialSec : 0),
        cells: it.cells,
        colorIdx: it.colorIdx,
        isCut: it.isCut,
        bandaged: !!it.bandaged,
        mood: it.mood || (it.isCut ? 'beg' : 'scared'),
        x: kx - 0.6 + (Math.random() - 0.5) * 1.4,
        y: 1.05,
        z: (Math.random() - 0.5) * 1.2,
        vx: 0.4 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.5
      });
      p.body.angY = (Math.random() - 0.5) * 2.5;
      return p;
    }

    /* Phase 3 (Req #7): On-Demand Single-Block Kitchen Dispenser (NEVER dumps all blocks at once!) */
    function dispenseNextBlock() {
      if (BEM.SceneKitchenP3 && BEM.SceneKitchenP3.dispenseNextBlock) {
        const res = BEM.SceneKitchenP3.dispenseNextBlock(world, spawnFromContainerSpec, {
          maxActive: BEM.SceneKitchenP3.CONFIG.MAX_ACTIVE_KITCHEN_BLOCKS
        });
        if (!res.ok) {
          BEM.Audio.SFX.bumpLocked();
          notify(res.reason === 'board_full'
            ? 'Board is full (8 max for 60fps)! Drop a block into the Trash Chute first!'
            : 'No blocks left in Container! Toss more from the Puzzle Tray.', 'warn');
          return res;
        }
        engine.syncContainerVisual(world.containerItems);
        BEM.Audio.SFX.containerDrop('kitchen');
        notify(`Dropped 1 block (${res.remaining} left in Container).`, 'ok');
        refreshUI();
        return res;
      }
      if (!world.containerItems.length) return { ok: false, reason: 'empty', remaining: 0 };
      const piece = spawnFromContainerSpec(world.containerItems.shift());
      engine.syncContainerVisual(world.containerItems);
      refreshUI();
      return { ok: true, piece, remaining: world.containerItems.length };
    }

    /* Legacy helper kept only for manual batch tests if called explicitly */
    function dumpContainerToKitchen() {
      if (!world.containerItems.length) return;
      while (world.containerItems.length && world.kitchenPieces.length < 8) {
        spawnFromContainerSpec(world.containerItems.shift());
      }
      engine.syncContainerVisual(world.containerItems);
      BEM.Audio.SFX.containerDrop('kitchen');
      refreshUI();
    }

    function overTrashChute(wx, wz) {
      return trashChute ? trashChute.isOverChute(wx, wz) : false;
    }

    function trashKitchenPiece(piece) {
      const target = piece || world.kitchenPieces[0];
      if (!target || !trashChute) return false;
      const ok = trashChute.trashBlock(target, world, engine);
      if (ok) {
        notify('Block deleted down the Trash Chute! (+FPS)', 'ok');
        refreshUI();
      }
      return ok;
    }

    function cleanKitchenBoard() {
      if (!boardSweeper) return null;
      const hasMess =
        world.kitchenDiceCubes.length > 0 ||
        (world.grinder && world.grinder.ribbons.length > 0) ||
        world.kitchenLooseEyes.length > 0 ||
        world.kitchenPuddles.length > 0;
      if (!hasMess) {
        notify('Board is already spotless!', 'info');
        return { totalCleared: 0 };
      }
      const res = boardSweeper.startSweep(world, engine, {
        onComplete(summary) {
          notify(`Swept ${summary.totalCleared} minced scraps & stains into Trash Chute!`, 'ok');
          refreshUI();
        }
      });
      refreshUI();
      return res;
    }

    /* Phase 3 (Req #5): Papa's Pizzeria Instant Discrete Scene Switching (NO slow pan, NO auto-dump!) */
    function slideToKitchen(opts = {}) {
      const pre = checkPreconditions().kitchen;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        engine.camState.shake = 0.22;
        notify(pre.reason, 'warn');
        return false;
      }
      world.activeStation = 'kitchen';
      if (engine.switchScene) {
        engine.switchScene('kitchen', { instant: !C.CUTSCENES.enabled || !!opts.instant });
      } else {
        engine.setStationFraming('kitchen');
        BEM.Audio.setActiveRoom('kitchen');
      }
      if (world.containerItems.length > 0 && world.kitchenPieces.length === 0) {
        notify(`Kitchen open! Tap "Drop 1 (${world.containerItems.length})" to spew a block on demand!`, 'ok');
      }
      refreshUI();
      return true;
    }

    function slideToPuzzle(opts = {}) {
      world.activeStation = 'puzzle';
      if (engine.switchScene) {
        engine.switchScene('puzzle', { instant: !C.CUTSCENES.enabled || !!opts.instant });
      } else {
        engine.setStationFraming('puzzle');
        BEM.Audio.setActiveRoom('puzzle');
      }
      refreshUI();
      return true;
    }

    /* Phase 1.2: Real-Time Blade Skin-Tenting & Stress-Whitening During Swipe Drag! */
    function updateBladeTentingAt(wx, wz, startX, startZ) {
      const mx = (wx + startX) * 0.5, mz = (wz + startZ) * 0.5;
      const hit = pickKitchenPieceAt(mx, mz) || pickKitchenPieceAt(wx, wz);
      if (!hit) {
        engine.clearPieceSkinTenting();
        return null;
      }
      const rot = hit.body.rotY;
      const sc = hit.body.footprintScale || 1;
      const cs = Math.cos(-rot), sn = Math.sin(-rot);
      const dx = (wx - hit.body.x) / sc, dz = (wz - hit.body.z) / sc;
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const sdx = wx - startX, sdz = wz - startZ;
      const dragLen = Math.hypot(sdx, sdz);
      const ldx = sdx * cs - sdz * sn, ldz = sdx * sn + sdz * cs;
      const strength = Math.min(1.0, 0.32 + dragLen * 0.65);
      hit.mood = hit.traumaLevel >= 0.86 ? 'rolled' : 'strain';
      engine.setPieceSkinTenting(hit, lx, lz, ldx || 1, ldz || 0, strength);
      return hit;
    }

    /* Phase 2: Asymmetric Scissors (3-Beat Progressive Shear) & Axe (4-Stage Ballistic Cleave) State Machine */
    const toolMachine = (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.createToolStateMachine)
      ? BEM.ToolsGridJuiceP2.createToolStateMachine({
          audioBus: BEM.AudioBus,
          onSkinTent(piece, lx, lz, dx, dz, strength) {
            if (!piece || world.kitchenPieces.indexOf(piece) < 0) return;
            piece.mood = piece.traumaLevel >= 0.86 ? 'rolled' : 'strain';
            engine.setPieceSkinTenting(piece, lx, lz, dx, dz, strength);
          },
          onClearTent() {
            engine.clearPieceSkinTenting();
          },
          onExecuteCut(req) {
            executeKitchenCut(req.x1, req.z1, req.x2, req.z2, req.toolId || 'scissors', {
              visceraMult: req.visceraMult || 1.0,
              fromStateMachine: true,
              targetPiece: req.piece || null
            });
          },
          onAbortedScore(req) {
            const p = req && req.piece;
            if (!p || world.kitchenPieces.indexOf(p) < 0) return;
            const rot = p.body.rotY, sc = p.body.footprintScale || 1;
            const cs = Math.cos(-rot), sn = Math.sin(-rot);
            const toL = (wx, wz) => {
              const dx = (wx - p.body.x) / sc, dz = (wz - p.body.z) / sc;
              return [dx * cs - dz * sn, dx * sn + dz * cs];
            };
            const a = toL(req.x1, req.z1), b = toL(req.x2, req.z2);
            const seg = BEM.PolyCut.clipSegmentToPolygonScore(p.deformedPoly || p.poly, a[0], a[1], b[0], b[1]) ||
              { x1: -0.18, z1: -0.05, x2: 0.18, z2: 0.05 };
            if (handAbuse) handAbuse.processAbortedScore(p, seg, req.toolId || 'scissors', world);
            else p.traumaDecals.scoreLines.push({ ...seg, depth: 0.55, beadPhase: world.time });
            const cj = chromaOf(p.colorIdx);
            world.setToolGrime(req.toolId || 'scissors', p.colorIdx, cj.base);
            world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.22);
            p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'pain';
            if (p.vis) p.vis.capDirty = true;
            if (engine.emitViscera) engine.emitViscera(p.body.x, 0.48, p.body.z, p.colorIdx, 6, { speedMult: 0.7, room: 'kitchen' });
            notify('Aborted cut left a shallow weeping score line!', 'info');
            refreshUI();
          },
          onVisceraBurst(req) {
            if (!req || !engine.emitViscera) return;
            const p = req.piece;
            const x = req.x !== undefined ? req.x : (p && p.body ? p.body.x : C.STATIONS.kitchenX);
            const z = req.z !== undefined ? req.z : (p && p.body ? p.body.z : 0);
            const count = Math.round(16 * (req.visceraMult || 1.0));
            engine.emitViscera(x, 0.48, z, p ? p.colorIdx : 0, count, {
              dirX: req.nx || 0,
              dirZ: req.nz || 0,
              speedMult: Math.min(2.6, 1.0 + ((req.visceraMult || 1) - 1) * 0.75),
              room: 'kitchen'
            });
          },
          onSquash(piece, sy, sxz) {
            if (!piece) return;
            piece._squashY = sy || 0.78;
            piece._squashXZ = sxz || 1.14;
            if (piece.ffdCage && BEM.FaceTraumaP2) {
              BEM.FaceTraumaP2.applyFfdImpulse(piece.ffdCage, 0, 0, 0, 0, 0.72, { yieldThreshold: 9.0 });
            }
          },
          onJuiceTrauma(amount) {
            if (callbacks.onJuiceTrauma) callbacks.onJuiceTrauma(amount);
            else engine.camState.shake = Math.max(engine.camState.shake, (amount || 0.3) * 0.45);
          },
          onHitstop(ms) {
            if (callbacks.onHitstop) callbacks.onHitstop(ms);
          },
          onBladePose(pose) {
            if (engine.setBladePose) engine.setBladePose(pose);
          }
        })
      : null;

    function abortActiveTool() {
      return toolMachine ? toolMachine.abortActiveTool() : false;
    }

    /* Phase 2 Core Slicing Execution: Adaptive Seam Tessellation + Exact Face-Bisection + Anti-Fling Recoil Cap! */
    function executeKitchenCut(x1, z1, x2, z2, toolId, cutOpts = {}) {
      engine.clearPieceSkinTenting();
      const isCleaver = toolId === 'cleaver';
      const isScissors = toolId === 'scissors';
      const visceraMult = cutOpts.visceraMult || (isCleaver ? 2.5 : 1.0);
      const grime = world.toolGrime[toolId];
      engine.addBladeSweep(x1, z1, x2, z2, grime ? grime.colorHex : (isCleaver ? '#ffd166' : '#ffffff'));

      const lx = x2 - x1, lz = z2 - z1;
      const len = Math.hypot(lx, lz);
      if (len < 0.08) return 0;
      const nx = -lz / len, nz = lx / len;

      let hits = 0;
      let scores = 0;
      const snapshot = cutOpts.targetPiece && world.kitchenPieces.indexOf(cutOpts.targetPiece) >= 0
        ? [cutOpts.targetPiece]
        : world.kitchenPieces.slice();

      for (const p of snapshot) {
        const rot = p.body.rotY;
        const sc = p.body.footprintScale || 1;
        const cs = Math.cos(-rot), sn = Math.sin(-rot);
        const toLocal = (wx, wz) => {
          const dx = (wx - p.body.x) / sc, dz = (wz - p.body.z) / sc;
          return [dx * cs - dz * sn, dx * sn + dz * cs];
        };
        const a = toLocal(x1, z1), b = toLocal(x2, z2);

        // Adaptive Cut-Seam Tessellation strictly along active blade path!
        if (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.tessellateDeformState && p.deform) {
          p.deform = BEM.ToolsGridJuiceP2.tessellateDeformState(p.deform, a[0], a[1], b[0], b[1]);
          p.dentOffsets = p.deform.dentOffsets;
          p.deformedPoly = (p.ffdCage && BEM.FaceTraumaP2)
            ? BEM.FaceTraumaP2.deformPolygonWithFfd(p.deform.basePoly, p.ffdCage, p.deform.dentOffsets)
            : BEM.PolyCut.computeDeformedPolygon(p.deform.basePoly, p.deform.dentOffsets, p.deform.elasticOffsets);
        }

        const curPoly = p.deformedPoly || p.poly;
        const cj = chromaOf(p.colorIdx);

        // Check if swipe is too short / aborted inside polygon -> permanent non-severing score groove!
        const aIn = BEM.PolyCut.pointInPolygon(a[0], a[1], curPoly);
        const bIn = BEM.PolyCut.pointInPolygon(b[0], b[1], curPoly);
        const aborted = !cutOpts.fromStateMachine && ((len < 0.52) || (aIn && bIn) || (aIn !== bIn && len < 0.88));

        if (aborted) {
          const seg = BEM.PolyCut.clipSegmentToPolygonScore(curPoly, a[0], a[1], b[0], b[1]);
          if (seg) {
            scores++;
            if (handAbuse) handAbuse.processAbortedScore(p, seg, toolId, world);
            else p.traumaDecals.scoreLines.push({ ...seg, depth: 0.55, beadPhase: world.time });
            world.setToolGrime(toolId, p.colorIdx, cj.base);
            world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.24);
            p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'pain';
            p.body.squishVel -= 3.2;
            if (p.vis) p.vis.capDirty = true;
            if (engine.emitViscera) engine.emitViscera(p.body.x, 0.5, p.body.z, p.colorIdx, 6, { speedMult: 0.75, room: 'kitchen' });
          }
          continue;
        }

        // Full severance cut through polygon!
        const res = BEM.PolyCut.splitPolygonByLine(curPoly, a[0], a[1], b[0], b[1]);
        if (!res.left.length || !res.right.length) {
          const graze = BEM.PolyCut.clipSegmentToPolygonScore(curPoly, a[0], a[1], b[0], b[1]);
          if (graze) {
            scores++;
            if (handAbuse) handAbuse.processAbortedScore(p, graze, toolId, world);
            else p.traumaDecals.scoreLines.push({ ...graze, depth: 0.45, beadPhase: world.time });
            world.setToolGrime(toolId, p.colorIdx, cj.base);
            p.mood = 'pain';
            if (p.vis) p.vis.capDirty = true;
          }
          continue;
        }

        hits++;
        const idx = world.kitchenPieces.indexOf(p);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
        engine.destroyPieceVisual(p.vis);

        world.setToolGrime(toolId, p.colorIdx, cj.base);
        if (engine.set3DToolGrime) engine.set3DToolGrime(toolId, cj.base, 0.92);
        world.addKitchenPuddle(p.body.x, p.body.z, cj.base, isCleaver ? 0.68 : 0.46);

        // Single-draw-call GPU Instanced Viscera burst (2.5x perpendicular spray on Axe cleave!)
        if (engine.emitViscera) {
          const burstN = Math.round((isCleaver ? 18 : 14) * visceraMult);
          engine.emitViscera(p.body.x, 0.46, p.body.z, p.colorIdx, burstN, {
            dirX: nx,
            dirZ: nz,
            speedMult: isCleaver ? 1.85 : 1.1,
            room: 'kitchen'
          });
        } else {
          engine.emitParticles(p.body.x, 0.45, p.body.z, cj.juiceHex, isCleaver ? 22 : 14, { speed: isCleaver ? 5.6 : 4.2, up: 5.2 });
        }

        const csF = Math.cos(rot), snF = Math.sin(rot);
        const nextTrauma = Math.min(1, (p.traumaLevel || 0) + C.TRAUMA.cutDelta);

        const built = [];
        const buildGroup = (polys, sideDir) => {
          for (const sub of polys) {
            const rec = BEM.PolyCut.recenterPolygon(sub);
            const childRig = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.bisectFaceRigExact)
              ? BEM.FaceTraumaP2.bisectFaceRigExact(p.faceRig, rec.poly, rec.centroid, res.cuts, null)
              : BEM.PolyCut.inheritFaceRig(p.faceRig, rec.poly, rec.centroid, res.cuts, null);
            const childCage = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.inheritFfdCage && p.ffdCage)
              ? BEM.FaceTraumaP2.inheritFfdCage(p.ffdCage, rec.poly, rec.centroid)
              : null;
            const childDecals = BEM.PolyCut.inheritTraumaDecals(p.traumaDecals, rec.poly, rec.centroid);
            const childStamps = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.inheritSurfaceStamps)
              ? BEM.FaceTraumaP2.inheritSurfaceStamps(p.surfaceStamps, p.ffdCage, childCage, rec.poly, rec.centroid)
              : [];
            built.push({ sub, rec, childRig, childCage, childDecals, childStamps, sideDir });
          }
        };
        buildGroup(res.left, 1);
        buildGroup(res.right, -1);

        const facelessOnes = built.filter(c => !c.childRig || !c.childRig.hasAnyFace);
        if (facelessOnes.length) {
          const offC = facelessOnes[0].rec.centroid;
          for (const bItem of built) {
            if (bItem.childRig && bItem.childRig.hasAnyFace) {
              const dx = offC[0] - bItem.rec.centroid[0];
              const dz = offC[1] - bItem.rec.centroid[1];
              const dl = Math.hypot(dx, dz) || 1;
              bItem.childRig.missingSideDir = [dx / dl, dz / dl];
            }
          }
        }

        const spawnedLeft = [];
        const spawnedRight = [];
        for (const item of built) {
          const wx = p.body.x + (item.rec.centroid[0] * csF - item.rec.centroid[1] * snF) * sc;
          const wz = p.body.z + (item.rec.centroid[0] * snF + item.rec.centroid[1] * csF) * sc;
          const child = spawnKitchenPiece({
            poly: item.rec.poly,
            ffdCage: item.childCage,
            faceRig: item.childRig,
            hasFace: !!(item.childRig && item.childRig.hasAnyFace),
            traumaDecals: item.childDecals,
            surfaceStamps: item.childStamps,
            traumaLevel: nextTrauma,
            wetnessTimer: C.DEFORM.wetnessInitialSec,
            colorIdx: p.colorIdx,
            extrudeH: p.extrudeH,
            isCut: true,
            cookLevel: p.cookLevel,
            mood: nextTrauma >= 0.86 ? 'rolled' : (item.sideDir > 0 ? 'agony' : 'shock'),
            unscrewed: p.unscrewed,
            heightScale: p.body.heightScale,
            footprintScale: p.body.footprintScale,
            springStiffness: p.body.springStiffness,
            hasSpringLegs: p.hasSpringLegs,
            x: wx,
            y: Math.max(0.06, p.body.y),
            z: wz,
            rotY: rot
          });
          if (item.sideDir > 0) spawnedLeft.push(child);
          else spawnedRight.push(child);

          // Phase 2 Anti-Fling Protocol: Cap post-cut recoil to 180ms / ~20-28px before critically-damped grid docking!
          if (kitchenGrid) {
            kitchenGrid.triggerPostCutRecoil(child, nx * item.sideDir, nz * item.sideDir, isCleaver ? 2.6 : 2.1);
            child.body.vy = Math.max(child.body.vy, 1.2);
          } else {
            BEM.Physics3D.applySliceImpulse(child.body, nx * item.sideDir, nz * item.sideDir, 2.2);
          }
        }

        // Spawn 6-10 Tapered 3D Elastic Verlet Sinew Strands bridging separating meat walls!
        for (const seg of res.cuts) {
          const sa = seg.a || seg[0], sb = seg.b || seg[1];
          const w1x = p.body.x + (sa[0] * csF - sa[1] * snF) * sc;
          const w1z = p.body.z + (sa[0] * snF + sa[1] * csF) * sc;
          const w2x = p.body.x + (sb[0] * csF - sb[1] * snF) * sc;
          const w2z = p.body.z + (sb[0] * snF + sb[1] * csF) * sc;
          engine.spawnSinewStrands({
            x1: w1x, z1: w1z, x2: w2x, z2: w2z,
            nx, nz,
            pieceA: spawnedRight[0] || null,
            pieceB: spawnedLeft[0] || null,
            colorIdx: p.colorIdx,
            baseY: Math.max(0.06, p.body.y),
            height: (p.extrudeH || C.SLAB.depth) * p.body.heightScale
          });
        }

        // Direct AudioBus severance events if not already fired by state machine
        if (!cutOpts.fromStateMachine && BEM.AudioBus) {
          const pl = BEM.AudioBus.payloadFromPiece(p, { room: 'kitchen', interrupt: true });
          if (isCleaver) {
            BEM.AudioBus.emit('AXE_CLEAVE_IMPACT', pl);
            BEM.AudioBus.emit('VOCAL_CLEAVE_SCREAM', pl);
          } else {
            BEM.AudioBus.emit('SCISSOR_SNIP', pl);
            BEM.AudioBus.emit('SKIN_RIP', pl);
          }
          BEM.AudioBus.emit('SINEW_SNAP', pl);
          BEM.AudioBus.emit('VOCAL_SEVERED_GASP', pl);
        }
      }

      if (hits > 0) {
        if (callbacks.onJuiceTrauma) callbacks.onJuiceTrauma(isCleaver ? 0.82 : 0.34);
        else engine.camState.shake = Math.max(engine.camState.shake, isCleaver ? 0.42 : 0.2);
        world.stats.kitchenActions += hits;
        refreshUI();
      } else if (scores > 0) {
        notify('Aborted cut left a shallow weeping score line!', 'info');
        refreshUI();
      }
      return hits;
    }

    /* Kitchen Tool Dispatch: Routes Scissors -> 3-Beat Machine, Cleaver -> 4-Stage Axe Machine, Knife -> Direct Cut */
    function sliceKitchenAlongLine(x1, z1, x2, z2, toolId, opts = {}) {
      engine.clearPieceSkinTenting();
      if (toolId === 'cleaver' && world.bluntFlatMode) {
        const hit = pickKitchenPieceAt((x1 + x2) * 0.5, (z1 + z2) * 0.5);
        if (hit) return applyTenderizerHit(hit, (x1 + x2) * 0.5, (z1 + z2) * 0.5, 'cleaver') ? 1 : 0;
        return 0;
      }

      const len = Math.hypot(x2 - x1, z2 - z1);
      if (!opts.immediate && toolMachine && len >= 0.48) {
        const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
        const target = pickKitchenPieceAt(mx, mz) || pickKitchenPieceAt(x1, z1) || pickKitchenPieceAt(x2, z2);
        if (target) {
          if (toolId === 'scissors') {
            toolMachine.startScissorsCut(target, x1, z1, x2, z2);
            return 1;
          }
          if (toolId === 'cleaver') {
            toolMachine.startAxeCleave(target, x1, z1, x2, z2);
            return 1;
          }
        }
      }
      return executeKitchenCut(x1, z1, x2, z2, toolId, opts);
    }

    /* Module 8.3: Tenderizer Mallet / Blunt Flat-Slap — Deep waffle dents & bruises WITHOUT severing! */
    function applyTenderizerHit(p, wx, wz, toolId = 'tenderizer') {
      if (!p) return false;
      const rot = p.body.rotY;
      const sc = p.body.footprintScale || 1;
      const cs = Math.cos(-rot), sn = Math.sin(-rot);
      const dx = (wx - p.body.x) / sc, dz = (wz - p.body.z) / sc;
      const lx = dx * cs - dz * sn;
      const lz = dx * sn + dz * cs;
      const cj = chromaOf(p.colorIdx);

      // Bake permanent waffle dents into FFD cage + dentOffsets[] & object-space trauma stamps!
      BEM.PolyCut.applyWaffleImpact(p.deform, lx, lz, 0.78);
      if (handAbuse) {
        handAbuse.processBluntSlap(p, lx, lz, world, { power: 0.78 });
      } else {
        p.traumaDecals.bruises.push({ x: lx, z: lz, r: 0.42, intensity: 0.92, angle: Math.random() * Math.PI });
        p.traumaDecals.waffleMarks.push({ x: lx, z: lz, r: 0.36 });
        world.addTrauma(p, C.TRAUMA.tenderizerDelta);
      }
      BEM.Physics3D.applyBluntSoften(p.body, C.DEFORM.tenderizerStiffnessMult, C.DEFORM.minSpringStiffness);
      p.wetnessTimer = Math.max(p.wetnessTimer || 0, 8.0);
      world.setToolGrime(toolId, p.colorIdx, cj.base);
      world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.36);
      p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'dizzy';

      rebuildKitchenPieceMesh(p);
      if (engine.emitViscera) engine.emitViscera(p.body.x, 0.42, p.body.z, p.colorIdx, 14, { speedMult: 1.0, room: 'kitchen' });
      else engine.emitParticles(p.body.x, 0.42, p.body.z, cj.juiceHex, 14, { speed: 4.5, up: 4.0 });
      if (callbacks.onJuiceTrauma) callbacks.onJuiceTrauma(0.55);
      else engine.camState.shake = 0.36;
      world.stats.kitchenActions++;
      refreshUI();
      return true;
    }

    /* Module 8.3 & Phase 2: Kinetic Wall / Board Slam Handler (FFD Plastic Dent + AudioBus BLOCK_SLAM + VOCAL_SLAM_GRUNT!) */
    function handleKineticSlam(ev) {
      const p = ev.piece;
      if (!p || !p.deform) return;
      const cj = chromaOf(p.colorIdx);
      const rot = p.body.rotY;
      const cs = Math.cos(-rot), sn = Math.sin(-rot);
      const b = BEM.PolyCut.polygonBounds(p.deform.basePoly);
      const edgeR = Math.min(b.w, b.h) * 0.46;
      const impactDirX = ev.nx !== 0 || ev.nz !== 0 ? -ev.nx : (Math.random() - 0.5);
      const impactDirZ = ev.nx !== 0 || ev.nz !== 0 ? -ev.nz : (Math.random() - 0.5);
      const lx = (impactDirX * cs - impactDirZ * sn) * edgeR;
      const lz = (impactDirX * sn + impactDirZ * cs) * edgeR;
      const force = Math.min(1.4, 0.55 + (ev.speed - C.PHYSICS.slamThreshold) * 0.08);

      BEM.PolyCut.applyPlasticImpact(p.deform, lx, lz, -lx, -lz, force, 0.72, C.DEFORM.yieldThreshold);
      if (handAbuse) {
        handAbuse.processKineticSlam(p, ev.speed, impactDirX, impactDirZ, world);
      } else {
        p.traumaDecals.bruises.push({ x: lx * 0.75, z: lz * 0.75, r: 0.38, intensity: 0.9, angle: Math.random() * Math.PI });
        world.addTrauma(p, C.TRAUMA.slamDelta);
        world.stats.slams++;
      }
      p.wetnessTimer = Math.max(p.wetnessTimer || 0, 7.0);
      world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.38);
      p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'pain';

      rebuildKitchenPieceMesh(p);
      if (engine.emitViscera) engine.emitViscera(p.body.x, 0.38, p.body.z, p.colorIdx, 16, { speedMult: 1.2, room: 'kitchen' });
      else engine.emitParticles(p.body.x, 0.35, p.body.z, cj.juiceHex, 14, { speed: 4.8, up: 3.8 });
      if (callbacks.onJuiceTrauma) callbacks.onJuiceTrauma(0.62);
      else engine.camState.shake = Math.max(engine.camState.shake, 0.34);
      notify('SMACK! Permanent dent & sub-surface bruise!', 'info');
      refreshUI();
    }

    /* Module 8.3 & Phase 2: Hold-to-Squeeze / Crush Pinch (FFD Volume-Preserving Bulge + BLOCK_SQUEEZE_LOOP!) */
    function stepHoldSqueeze(p, dt, holdDur) {
      if (!p || !p.deform) return;
      const cj = chromaOf(p.colorIdx);
      const intensity = Math.min(1, Math.max(0, (holdDur - C.DEFORM.squeezeHoldSec) / 1.15));
      p.squeezePress = intensity;
      const bakePlastic = holdDur > 1.15;
      BEM.PolyCut.applySqueezeDeform(p.deform, intensity, bakePlastic);
      if (handAbuse) {
        handAbuse.stepSqueezePinch(p, dt, holdDur, world);
      } else {
        p.deformedPoly = BEM.PolyCut.computeDeformedPolygon(p.deform.basePoly, p.deform.dentOffsets, p.deform.elasticOffsets);
        world.addTrauma(p, C.TRAUMA.squeezePerSec * dt);
      }
      if (Math.random() < dt * 4.5) {
        if (engine.emitViscera) engine.emitViscera(p.body.x, 0.52, p.body.z, p.colorIdx, 2, { speedMult: 0.45, up: 2.0, room: 'kitchen' });
        world.addKitchenPuddle(p.body.x + (Math.random() - 0.5) * 0.4, p.body.z + (Math.random() - 0.5) * 0.4, cj.base, 0.17);
      }
      p.wetnessTimer = Math.max(p.wetnessTimer || 0, 6.0);
      p.body.squishSpring = -0.22 * intensity;
      p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'strain';
      if (p.vis) p.vis.capDirty = true;
    }

    function releaseHoldSqueeze(p) {
      if (!p) return;
      const wasHeavy = (p.squeezePress || 0) > 0.72;
      p.squeezePress = 0;
      if (handAbuse) handAbuse.stopSqueezePinch(p);
      BEM.Audio.SFX.stopSqueezeWhimper();
      if (wasHeavy) rebuildKitchenPieceMesh(p);
    }

    /* Send ANY Kitchen fragment (bisected face, dented, bruised, trembling!) 1:1 back onto the Puzzle Tray! */
    function sendKitchenPieceToTray(piece) {
      const target = piece || world.kitchenPieces[0];
      if (!target) {
        BEM.Audio.SFX.bumpLocked();
        notify('No piece on the Kitchen board to send back!', 'warn');
        return false;
      }
      const idx = world.kitchenPieces.indexOf(target);
      if (idx >= 0) world.kitchenPieces.splice(idx, 1);
      engine.destroyPieceVisual(target.vis);

      // Infer clean grid footprint (1x1 or 2x1) while keeping exact deformed/bisected geometry & UV faceRig!
      const b = BEM.PolyCut.polygonBounds(target.deformedPoly || target.poly);
      const cells = b.w > b.h * 1.45 ? [[0, 0], [1, 0]] : b.h > b.w * 1.45 ? [[0, 0], [0, 1]] : [[0, 0]];

      if (world.transferPieceRoom) {
        world.transferPieceRoom(target, 'puzzle', 0, 0);
      }
      world.activeStation = 'puzzle';
      engine.setStationFraming('puzzle');
      cutscenes.playContainerRailRide(false, () => {
        if (callbacks.onInjectPuzzlePiece) {
          callbacks.onInjectPuzzlePiece({
            cells,
            poly: target.poly,
            deform: target.deform,
            ffdCage: target.ffdCage,
            faceRig: target.faceRig,
            hasFace: target.hasFace,
            traumaDecals: target.traumaDecals,
            surfaceStamps: target.surfaceStamps,
            traumaLevel: target.traumaLevel,
            wetnessTimer: Math.max(target.wetnessTimer || 0, target.isCut ? 8.0 : 0),
            colorIdx: target.colorIdx,
            isCut: target.isCut,
            bandaged: target.bandaged,
            mood: target.mood
          });
        }
      }, () => {
        notify('Fragment returned 1:1 to Puzzle Tray — trauma, dents & face preserved!', 'ok');
        refreshUI();
      });
      return true;
    }

    /* Stapler Tool (Loop 4): Swipe across 2 pieces to bolt them into a hybrid! */
    function stapleAcrossLine(x1, z1, x2, z2) {
      const hitList = [];
      for (const p of world.kitchenPieces) {
        const d = pointToSegDist(p.body.x, p.body.z, x1, z1, x2, z2);
        if (d < p.body.radius + 0.55) hitList.push(p);
      }
      if (hitList.length < 2) {
        notify('Swipe the Stapler across TWO pieces to bolt them together!', 'info');
        return false;
      }
      const a = hitList[0], b = hitList[1];
      const midX = (a.body.x + b.body.x) * 0.5, midZ = (a.body.z + b.body.z) * 0.5;
      const pts = [];
      for (const p of [a, b]) {
        const cs = Math.cos(p.body.rotY), sn = Math.sin(p.body.rotY), sc = p.body.footprintScale;
        for (const [px, pz] of (p.deformedPoly || p.poly)) {
          pts.push([
            (p.body.x - midX) + (px * cs - pz * sn) * sc,
            (p.body.z - midZ) + (px * sn + pz * cs) * sc
          ]);
        }
      }
      const hull = BEM.PolyCut.convexHull(pts);
      const rec = BEM.PolyCut.recenterPolygon(hull);
      for (const rem of [a, b]) {
        const idx = world.kitchenPieces.indexOf(rem);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
        engine.destroyPieceVisual(rem.vis);
      }
      const hybrid = spawnKitchenPiece({
        poly: rec.poly,
        colorIdx: a.colorIdx,
        isCut: true,
        stapled: true,
        traumaLevel: Math.min(1, Math.max(a.traumaLevel || 0, b.traumaLevel || 0) + 0.18),
        wetnessTimer: 8.0,
        mood: 'franken',
        x: midX + rec.centroid[0],
        y: 0.35,
        z: midZ + rec.centroid[1],
        vy: 3.2
      });
      BEM.Audio.SFX.stapleClunk('kitchen');
      engine.emitParticles(hybrid.body.x, 0.5, hybrid.body.z, '#ffe169', 16, { speed: 4, up: 5 });
      engine.camState.shake = 0.25;
      notify('Bolted two pieces into a Franken-Hybrid!', 'ok');
      refreshUI();
      return true;
    }

    function pointToSegDist(px, pz, x1, z1, x2, z2) {
      const dx = x2 - x1, dz = z2 - z1;
      const l2 = dx * dx + dz * dz;
      const t = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2));
      return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
    }

    function pickKitchenPieceAt(wx, wz) {
      let best = null, bd = Infinity;
      for (const p of world.kitchenPieces) {
        const d = Math.hypot(p.body.x - wx, p.body.z - wz);
        if (d <= p.body.radius + 0.55 && d < bd) { bd = d; best = p; }
      }
      return best;
    }

    /* Apply point/tap/circle/hold Kitchen Tools */
    function applyPointTool(toolId, wx, wz) {
      const p = pickKitchenPieceAt(wx, wz);
      if (!p) return false;
      const cj = chromaOf(p.colorIdx);

      if (toolId === 'tenderizer') {
        return applyTenderizerHit(p, wx, wz, 'tenderizer');
      }

      if (toolId === 'mincer' || toolId === 'grater') {
        const step = toolId === 'grater' ? 0.26 : 0.34;
        const chunks = BEM.PolyCut.dicePolygon(p.deformedPoly || p.poly, step, toolId === 'grater' ? 24 : 18);
        const cs = Math.cos(p.body.rotY), sn = Math.sin(p.body.rotY), sc = p.body.footprintScale;
        const idx = world.kitchenPieces.indexOf(p);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
        engine.destroyPieceVisual(p.vis);

        for (const ch of chunks) {
          if (world.kitchenDiceCubes.length >= C.PHYSICS.maxDiceCubes) world.kitchenDiceCubes.shift();
          const cx = p.body.x + (ch.cx * cs - ch.cy * sn) * sc;
          const cz = p.body.z + (ch.cx * sn + ch.cy * cs) * sc;
          world.kitchenDiceCubes.push({
            x: cx, y: 0.35 + Math.random() * 0.4, z: cz,
            vx: (Math.random() - 0.5) * 5.2,
            vy: 2.5 + Math.random() * 3.8,
            vz: (Math.random() - 0.5) * 5.2,
            rotX: Math.random() * 6, rotY: Math.random() * 6, rotZ: Math.random() * 6,
            angY: (Math.random() - 0.5) * 9,
            size: toolId === 'grater' ? 0.65 : 0.95,
            colorIdx: p.colorIdx
          });
        }
        world.setToolGrime(toolId, p.colorIdx, cj.base);
        world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.68);
        BEM.Audio.SFX.minceChop('kitchen');
        engine.emitParticles(p.body.x, 0.5, p.body.z, cj.juiceHex, 20, { speed: 5, up: 5.5 });
        engine.camState.shake = 0.28;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'hammer') {
        if (p.cookLevel >= 0.72) return applyPointTool('mincer', wx, wz);
        BEM.Physics3D.applyHammerSmash(p.body);
        // Also bake permanent dent & sub-surface bruise!
        BEM.PolyCut.applyPlasticImpact(p.deform, 0, 0, 0, 0, 0.85, 0.8, C.DEFORM.yieldThreshold);
        p.traumaDecals.bruises.push({ x: (Math.random() - 0.5) * 0.25, z: (Math.random() - 0.5) * 0.25, r: 0.46, intensity: 0.95 });
        p.wetnessTimer = Math.max(p.wetnessTimer || 0, 8.0);
        world.addTrauma(p, C.TRAUMA.slamDelta);
        world.setToolGrime('hammer', p.colorIdx, cj.base);
        world.addKitchenPuddle(p.body.x, p.body.z, cj.base, 0.6);
        p.mood = p.traumaLevel >= 0.86 ? 'rolled' : 'dizzy';
        rebuildKitchenPieceMesh(p);
        BEM.Audio.SFX.hammerSmash('kitchen');
        engine.emitParticles(p.body.x, 0.35, p.body.z, cj.base, 16, { speed: 5.8, up: 4.5 });
        engine.emitParticles(p.body.x, 0.45, p.body.z, cj.juiceHex, 12, { speed: 4.6, up: 4.2 });
        engine.camState.shake = 0.46;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'screwdriver') {
        if (!p.unscrewed && p.hasFace) {
          p.unscrewed = true;
          if (p.faceRig) p.faceRig.unscrewedEyes = { left: true, right: true };
          p.mood = 'unscrewed';
          world.addTrauma(p, 0.26);
          for (const side of [-1, 1]) {
            if (world.kitchenLooseEyes.length >= 32) world.kitchenLooseEyes.shift();
            world.kitchenLooseEyes.push({
              x: p.body.x + side * 0.22,
              y: 0.65,
              z: p.body.z,
              vx: side * (2.2 + Math.random() * 1.5),
              vy: 4.8 + Math.random() * 1.6,
              vz: (Math.random() - 0.5) * 3.0,
              rotX: 0, rotY: 0, rotZ: 0,
              angY: (Math.random() - 0.5) * 8,
              size: 0.22
            });
          }
          p.body.angY += 7.5;
          if (p.vis) p.vis.capDirty = true;
          BEM.Audio.SFX.screwdriver('kitchen');
          engine.emitParticles(p.body.x, 0.6, p.body.z, '#ffe169', 14, { speed: 4.2, up: 5.0 });
          notify('Unscrewed its living eyes right off!', 'ok');
          world.stats.kitchenActions++;
          refreshUI();
          return true;
        }
        p.body.angY += 9.5;
        BEM.Audio.SFX.screwdriver('kitchen');
        return true;
      }

      if (toolId === 'drill') {
        if (p.drillHoles.length < 6) {
          p.drillHoles.push([(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5]);
          p.isCut = true;
          p.wetnessTimer = Math.max(p.wetnessTimer || 0, 9.0);
          world.addTrauma(p, 0.22);
          world.setToolGrime('drill', p.colorIdx, cj.base);
          p.mood = 'agony';
          rebuildKitchenPieceMesh(p);
        }
        p.body.angY += 12;
        BEM.Audio.SFX.drillWhir('kitchen');
        engine.emitParticles(p.body.x, 0.55, p.body.z, cj.juiceHex, 14, { speed: 5.2, up: 6.0 });
        engine.emitParticles(p.body.x, 0.6, p.body.z, '#d9e4ec', 8, { speed: 2.0, up: 3.2, floatUp: true });
        engine.camState.shake = 0.22;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'wrench') {
        p.deform.basePoly = BEM.PolyCut.scalePolygon(p.deform.basePoly, 1.13, 0.89);
        p.poly = p.deform.basePoly;
        p.traumaDecals.fissures.push({ x: (Math.random() - 0.5) * 0.35, z: (Math.random() - 0.5) * 0.35, angle: 0.2, len: 0.42, intensity: 0.9 });
        world.addTrauma(p, 0.16);
        p.mood = 'strain';
        p.body.angY -= 8.5;
        rebuildKitchenPieceMesh(p);
        BEM.Audio.SFX.stapleClunk('kitchen');
        engine.emitParticles(p.body.x, 0.5, p.body.z, '#ffd56b', 10, { speed: 3.5, up: 4.5 });
        world.stats.kitchenActions++;
        return true;
      }

      if (toolId === 'spring') {
        p.hasSpringLegs = true;
        p.body.hasSpringLegs = true;
        p.body.vy = 6.2;
        p.mood = 'shock';
        rebuildKitchenPieceMesh(p);
        BEM.Audio.SFX.springBoing('kitchen');
        notify('Spring legs attached! Catch it if you can!', 'ok');
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'torch') {
        p.cookLevel = Math.min(1, p.cookLevel + 0.36);
        p.mood = 'seared';
        p.body.footprintScale = Math.max(0.76, p.body.footprintScale * 0.94);
        if (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.stampSurfaceTrauma) {
          BEM.FaceTraumaP2.stampSurfaceTrauma(p, 'scorch', (wx - p.body.x) * 0.5, (wz - p.body.z) * 0.5, { radius: 0.34, intensity: 0.9 });
        }
        world.addTrauma(p, 0.24);
        engine.state.griddleHeat = Math.min(1, engine.state.griddleHeat + 0.25);
        world.addKitchenPuddle(p.body.x, p.body.z, '#382014', 0.46, true);
        engine.emitParticles(p.body.x, 0.55, p.body.z, '#ff8822', 14, { speed: 2.4, up: 4.0, floatUp: true });
        engine.emitParticles(p.body.x, 0.75, p.body.z, '#cccccc', 10, { speed: 1.8, up: 3.5, floatUp: true });
        BEM.Audio.SFX.torchSizzle('kitchen');
        if (p.cookLevel >= 0.72) {
          rebuildKitchenPieceMesh(p);
          notify('Seared crispy! Tap with Hammer to shatter!', 'ok');
        }
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'bandage') {
        const isHurt = p.isCut || p.unscrewed || p.cookLevel > 0.15 || p.body.heightScale < 0.85 ||
          (p.traumaLevel || 0) >= 0.20 || p.traumaDecals.bruises.length > 0 || p.traumaDecals.scoreLines.length > 0;
        if (!isHurt) {
          notify('This block is unscathed — slice, slam, or bruise one first!', 'info');
          return false;
        }
        cutscenes.playMercyRevival(p.body.x, p.body.z, () => {
          p.bandaged = true;
          p.unscrewed = false;
          if (p.faceRig) p.faceRig.unscrewedEyes = { left: false, right: false };
          p.cookLevel = 0;
          p.isCut = false;
          p.traumaLevel = Math.max(0, (p.traumaLevel || 0) * 0.2);
          p.traumaTier = BEM.WorldStore.traumaTier(p.traumaLevel);
          p.mood = 'bandaged';
          p.body.heightScale = 1.0;
          p.body.footprintScale = 1.0;
          p.body.springStiffness = 1.0;
          rebuildKitchenPieceMesh(p);
        }, () => {
          notify('Patched up! Tap "← To Tray" to return it as a calm helper!', 'ok');
          refreshUI();
        });
        return true;
      }

      return false;
    }

    /* Loop 2: Mold Press */
    function castMoldBlock(moldId) {
      const pre = checkPreconditions().mold;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const mold = C.MOLDS.find(m => m.id === moldId) || C.MOLDS[0];
      cutscenes.playMoldCast(mold.name, () => {
        let colorIdx = 0;
        if (world.kitchenDiceCubes.length >= 2) {
          const take = Math.min(6, world.kitchenDiceCubes.length);
          colorIdx = world.kitchenDiceCubes[world.kitchenDiceCubes.length - 1].colorIdx || 0;
          world.kitchenDiceCubes.splice(world.kitchenDiceCubes.length - take, take);
        } else if (world.grinder.ribbons.length >= 2) {
          const take = Math.min(4, world.grinder.ribbons.length);
          colorIdx = world.grinder.ribbons[world.grinder.ribbons.length - 1].colorIdx || 0;
          world.grinder.ribbons.splice(world.grinder.ribbons.length - take, take);
        } else {
          const si = world.kitchenPieces.findIndex(p => p.body.heightScale < 0.78 || (p.traumaLevel || 0) >= 0.35);
          if (si >= 0) {
            colorIdx = world.kitchenPieces[si].colorIdx;
            engine.destroyPieceVisual(world.kitchenPieces[si].vis);
            world.kitchenPieces.splice(si, 1);
          }
        }
        world.activeStation = 'puzzle';
        engine.setStationFraming('puzzle');
        if (callbacks.onInjectPuzzlePiece) {
          callbacks.onInjectPuzzlePiece({ cells: mold.cells, colorIdx, isFranken: true, wetnessTimer: 9.0, mood: 'franken' });
        }
      }, () => {
        notify(`Cast ${mold.name} Franken-Block onto your Puzzle Board!`, 'ok');
        refreshUI();
      });
      return true;
    }

    function sendHealedToTray() {
      const target = world.kitchenPieces.find(p => p.bandaged);
      if (!target) {
        BEM.Audio.SFX.bumpLocked();
        notify('Patch up a hurt block with the Bandage tool first!', 'warn');
        return false;
      }
      return sendKitchenPieceToTray(target);
    }

    /* Loop 3: Crazy Diner Window */
    function ringDinerBell() {
      const pre = checkPreconditions().diner;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const kp = world.kitchenPieces;
      const cubes = world.kitchenDiceCubes.length + world.grinder.ribbons.length;
      const seared = kp.some(p => p.cookLevel >= 0.5);
      const bruised = kp.some(p => p.traumaDecals && p.traumaDecals.bruises.length > 0);
      const unscrewed = kp.some(p => p.unscrewed);
      const stapled = kp.some(p => p.stapled);
      const adjectives = [];
      if (seared) adjectives.push('Char-Seared');
      if (bruised) adjectives.push('Tenderized');
      if (unscrewed) adjectives.push('Eyeless');
      if (stapled) adjectives.push('Stapled');
      if (cubes >= 4) adjectives.push('Ground');
      if (!adjectives.length) adjectives.push('Fresh-Sliced');
      const dishName = `${adjectives.slice(0, 2).join(' ')} Jelly Tartare`;
      const verdicts = [
        { mood: 'cheer',   text: '"10/10! It is STILL trembling on the plate!"' },
        { mood: 'shock',   text: '"WAIT—did you bisect its face cleanly?! Brilliant!"' },
        { mood: 'sparkle', text: '"Exquisite tenderized texture! Here is a mystery block!"' },
        { mood: 'agony',   text: '"SO MUCH CHROMA-JUICE! Five stars!"' }
      ];
      const pick = verdicts[(kp.length + cubes + world.stats.dinerServed) % verdicts.length];

      cutscenes.playDinerCritic(dishName, pick.text, pick.mood, () => {
        if (kp.length) {
          const eaten = kp.pop();
          engine.destroyPieceVisual(eaten.vis);
        } else if (world.kitchenDiceCubes.length) {
          world.kitchenDiceCubes.splice(0, Math.min(6, world.kitchenDiceCubes.length));
        }
        world.stats.dinerServed++;
        spawnKitchenPiece({
          cells: [[0, 0], [1, 0], [1, 1], [2, 1]],
          colorIdx: (world.stats.dinerServed * 5 + 3) % C.PALETTE.length,
          mood: 'eager',
          x: C.STATIONS.kitchenX + 1.4,
          y: 1.8,
          z: -1.4,
          vy: 2.2
        });
      }, () => {
        notify(`Served ${dishName}! Critic dropped a bonus block!`, 'ok');
        refreshUI();
      });
      return true;
    }

    /* Loop 5: Juice Distillery */
    function blendSauce(sauceId) {
      const pre = checkPreconditions().distill;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const sauce = C.SAUCES[sauceId] || C.SAUCES.bounce;
      if (world.kitchenDiceCubes.length >= 2) {
        world.kitchenDiceCubes.splice(0, Math.min(4, world.kitchenDiceCubes.length));
      } else if (world.grinder.ribbons.length >= 2) {
        world.grinder.ribbons.splice(0, Math.min(3, world.grinder.ribbons.length));
      } else if (world.kitchenPieces.length) {
        const rem = world.kitchenPieces.pop();
        engine.destroyPieceVisual(rem.vis);
      }
      world.activeSauce = sauce.id;
      engine.state.blenderColor = sauce.color;
      engine.state.blenderFill = 0.9;
      BEM.Audio.SFX.blenderSpin('kitchen');
      engine.emitParticles(C.STATIONS.kitchenX - 0.8, 1.35, -3.05, sauce.color, 24, { speed: 4.4, up: 5.8 });
      notify(`Blended ${sauce.name}! ${sauce.desc}`, 'ok');
      refreshUI();
      return true;
    }

    /* Loop 7: Hydraulic Compactor */
    function pullHydraulicLever() {
      const pre = checkPreconditions().hydraulic;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const firstHex = world.kitchenPieces[0]
        ? C.PALETTE[world.kitchenPieces[0].colorIdx % C.PALETTE.length]
        : '#39c46a';
      cutscenes.playHydraulicCrush(firstHex, () => {
        const colors = [];
        while (colors.length < 4 && world.kitchenPieces.length) {
          const p = world.kitchenPieces.pop();
          colors.push(p.colorIdx);
          engine.destroyPieceVisual(p.vis);
        }
        while (colors.length < 4 && world.kitchenDiceCubes.length) {
          const d = world.kitchenDiceCubes.pop();
          colors.push(d.colorIdx || 0);
        }
        while (colors.length < 4) colors.push(colors[0] || 0);
        engine.addTrophyMosaic(colors);
        world.stats.mosaics++;
      }, () => {
        notify(`Crushed into Trophy Mosaic #${world.stats.mosaics} on the Workshop Wall!`, 'ok');
        refreshUI();
      });
      return true;
    }

    /* Loop 9: Conveyor Belt Brass Switch */
    function toggleConveyor() {
      engine.state.conveyorOn = !engine.state.conveyorOn;
      BEM.Audio.SFX.stapleClunk('puzzle');
      notify(engine.state.conveyorOn ? 'Conveyor ON! Grab or slice passing blocks!' : 'Conveyor OFF.', 'info');
      refreshUI();
    }

    /* Loop 10: Fidget Physics Bowl */
    function openFidgetBowl() {
      const pre = checkPreconditions().bowl;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const bx = C.STATIONS.bowlX;
      while (world.containerItems.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const it = world.containerItems.shift();
        world.bowlItems.push({
          x: bx + (Math.random() - 0.5) * 1.8, y: 2.2 + Math.random(), z: (Math.random() - 0.5) * 1.8,
          vx: (Math.random() - 0.5) * 3, vy: 0, vz: (Math.random() - 0.5) * 3,
          size: 0.36, colorIdx: it.colorIdx, kind: 'block'
        });
      }
      while (world.kitchenDiceCubes.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const d = world.kitchenDiceCubes.pop();
        world.bowlItems.push({
          x: bx + (Math.random() - 0.5) * 1.8, y: 2.4 + Math.random(), z: (Math.random() - 0.5) * 1.8,
          vx: (Math.random() - 0.5) * 3, vy: 0, vz: (Math.random() - 0.5) * 3,
          size: 0.28, colorIdx: d.colorIdx, kind: 'cube'
        });
      }
      while (world.kitchenLooseEyes.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const e = world.kitchenLooseEyes.pop();
        world.bowlItems.push({
          x: bx + (Math.random() - 0.5) * 1.6, y: 2.5 + Math.random(), z: (Math.random() - 0.5) * 1.6,
          vx: (Math.random() - 0.5) * 4, vy: 0, vz: (Math.random() - 0.5) * 4,
          size: 0.22, colorIdx: 0, kind: 'eye'
        });
      }
      if (!world.bowlItems.length && world.kitchenPieces.length) {
        const p = world.kitchenPieces.pop();
        engine.destroyPieceVisual(p.vis);
        world.bowlItems.push({
          x: bx, y: 2.2, z: 0, vx: 1.2, vy: 0, vz: -1.1, size: 0.4, colorIdx: p.colorIdx, kind: 'block'
        });
      }
      engine.syncContainerVisual(world.containerItems);
      world.activeStation = 'bowl';
      if (engine.switchScene) {
        engine.switchScene('bowl', { instant: !C.CUTSCENES.enabled });
      } else {
        engine.setStationFraming('bowl');
        BEM.Audio.setActiveRoom('kitchen');
        engine.camState.wantX = bx;
        engine.camState.wantZ = 0.2;
        engine.camState.wantZoom = 1.05;
      }
      BEM.Audio.SFX.containerDrop('kitchen');
      notify('Tipped into Fidget Bowl! Tap Shake or tilt your phone!', 'ok');
      refreshUI();
      return true;
    }

    function shakeFidgetBowl() {
      for (const it of world.bowlItems) {
        it.vx += (Math.random() - 0.5) * 9.5;
        it.vy += 4.5 + Math.random() * 4.5;
        it.vz += (Math.random() - 0.5) * 9.5;
      }
      engine.camState.shake = 0.35;
      BEM.Audio.SFX.springBoing('kitchen');
    }

    /* Per-frame CONTINUOUS Cross-Scene Simulation (runs EVERY frame even when Kitchen is off-screen!) */
    function update(dt, timeScale = 1.0, rawDtOverride) {
      const sdt = dt * timeScale;
      const realDt = rawDtOverride !== undefined ? rawDtOverride : dt;
      const kx = C.STATIONS.kitchenX;
      const ptrW = world.pointerWorld;

      // 0a. Step Asymmetric Tool State Machines + Phase 3 Trash Chute & Clean Board Sweeper!
      if (toolMachine) toolMachine.update(realDt);
      if (trashChute) {
        const draggingK = world.kitchenPieces.find(kp => kp.body && kp.body.dragging) || null;
        if (draggingK && world.activeStation === 'kitchen') {
          const cx = kx + BEM.SceneKitchenP3.CONFIG.CHUTE_X_OFFSET;
          const cz = BEM.SceneKitchenP3.CONFIG.CHUTE_Z_POS;
          const dist = Math.hypot(draggingK.body.x - cx, draggingK.body.z - cz);
          trashChute.setHoverProximity(Math.max(0, 1 - dist / 2.2));
        } else {
          trashChute.setHoverProximity(0);
        }
        trashChute.update(realDt, world, engine);
        engine.state.chuteState = trashChute.getState();
      }
      if (boardSweeper) {
        boardSweeper.update(realDt, world, engine);
        engine.state.sweeperState = boardSweeper.getState();
      }

      // 0b. Step Authoritative Phase 2 Headless Continuity (emits room-tagged AudioBus events off-screen!)
      const continuityHooks = {
        onGrinderRibbon(job, rib) {
          if (engine.emitViscera) engine.emitViscera(rib.x, 0.32, rib.z, job.colorIdx || 0, 5, { speedMult: 0.65, up: 2.5, room: 'kitchen' });
          else engine.emitParticles(rib.x, 0.32, rib.z, rib.colorHex, 5, { speed: 2.0, up: 2.5, size: 0.65 });
        },
        onGrinderComplete() {
          refreshUI();
        },
        onWetDrip(p, room, colHex) {
          if (engine.emitViscera) engine.emitViscera(p.wx, 0.24, p.wz, p.colorIdx || 0, 2, { speedMult: 0.35, up: 0.9, room });
          else engine.emitParticles(p.wx, 0.24, p.wz, colHex, 2, { speed: 0.8, up: 0.8, size: 0.45 });
        },
        onTraumaSweat(p, room, colHex) {
          engine.emitParticles(p.wx, 0.46, p.wz, colHex, 2, { speed: 1.1, up: 1.4, size: 0.42 });
        }
      };
      if (world.stepHeadlessContinuity) {
        world.stepHeadlessContinuity(sdt, continuityHooks);
      } else {
        world.stepOffscreen(sdt, continuityHooks);
      }

      // 1. Kitchen 3D rigid bodies + Kinetic Slam detection + Deterministic Auto-Scaling KitchenGridLayout!
      const slams = BEM.Physics3D.stepKitchenBodies(
        world.kitchenPieces,
        sdt,
        kx,
        C.PHYSICS.boardHalfW,
        C.PHYSICS.boardHalfD,
        world.activeSauce
      );
      for (const ev of slams) handleKineticSlam(ev);
      if (kitchenGrid) {
        kitchenGrid.update(world.kitchenPieces, sdt, kx);
      }

      // 1b. Diegetic Tool Hover Telegraphing (Scissors trembling seam, Axe cleavage band, Mincer hopper rumble!)
      if (hoverTelegrapher && engine.setHoverTelegraph) {
        if (world.activeStation === 'kitchen' && ptrW.active) {
          const dragging = world.kitchenPieces.find(kp => kp.body && kp.body.dragging) || null;
          const gx = kx + C.GRINDER.xOffset, gz = C.GRINDER.zPos;
          const distHopper = dragging ? Math.hypot(dragging.body.x - gx, dragging.body.z - gz) : Infinity;
          const hovered = !dragging ? pickKitchenPieceAt(ptrW.x, ptrW.z) : null;
          const ht = hoverTelegrapher.updateHover({
            piece: hovered,
            draggingPiece: dragging,
            toolId: world.activeTool,
            distToHopper: distHopper,
            hopperRadius: C.GRINDER.hopperRadius,
            localX: hovered ? ptrW.x - hovered.body.x : 0,
            localZ: hovered ? ptrW.z - hovered.body.z : 0,
            pointerAngle: 0,
            nowMs: world.time * 1000
          });
          engine.setHoverTelegraph(ht);
        } else {
          engine.setHoverTelegraph(null);
        }
      }

      for (const p of world.kitchenPieces) {
        p.wx = p.body.x; p.wy = p.body.y; p.wz = p.body.z;
        const tLvl = p.traumaLevel || 0;
        const isRattled = tLvl >= C.TRAUMA.rattledMin && tLvl < C.TRAUMA.dissociatedMin;
        const isTraumatized = tLvl >= C.TRAUMA.traumatizedMin && tLvl < C.TRAUMA.dissociatedMin;
        const isDissociated = tLvl >= C.TRAUMA.dissociatedMin;

        // Relax elastic vertex deformation smoothly when not being squeezed
        if (!p.squeezePress && p.deform) {
          if (BEM.PolyCut.relaxElasticOffsets(p.deform, sdt, p.body.springStiffness || 1.0)) {
            p.deformedPoly = (p.ffdCage && BEM.FaceTraumaP2)
              ? BEM.FaceTraumaP2.deformPolygonWithFfd(p.deform.basePoly, p.ffdCage, p.deform.dentOffsets)
              : BEM.PolyCut.computeDeformedPolygon(p.deform.basePoly, p.deform.dentOffsets, p.deform.elasticOffsets);
          }
        }

        // Phase 2 FFD Soft-Body + 4-Tier Trauma Behaviors (flinch, micro-tremor, dying nerve twitch, dissociated vocal)
        let tb = null;
        if (handAbuse) {
          tb = handAbuse.stepTraumaBehaviors(p, sdt, world.time, world.activeStation === 'kitchen' ? ptrW : null, true, world);
          if (tb && tb.flinchImpulse && !p.body.dragging) {
            p.body.vx += tb.flinchImpulse[0] * sdt * 2.4;
            p.body.vz += tb.flinchImpulse[1] * sdt * 2.4;
          }
        }

        // Phase 2 Damped Rotational Secondary Motion & Elevation-Aware Contact Shadow Tightening
        let sec = null;
        if (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.stepSecondaryMotion) {
          sec = BEM.ToolsGridJuiceP2.stepSecondaryMotion(p, sdt);
        }
        // Phase 3: Living Arms & Legs Animation on Kitchen Blocks (shiver, flail when dragged, clutch when cut!)
        if (BEM.LimbsAnimP3 && BEM.LimbsAnimP3.stepPieceAnimation) {
          const tmState = toolMachine ? toolMachine.getActiveState() : null;
          const isCutVictim = !!(tmState && tmState.active && tmState.pieceId === p.id);
          BEM.LimbsAnimP3.stepPieceAnimation(p, sdt, world.time, {
            isSlotted: false,
            isDragging: !!p.body.dragging,
            cutStageRole: isCutVictim ? 'target_cutting' : (tmState && tmState.active ? 'witness' : null),
            cutProgress: isCutVictim ? (tmState.progress || 0.5) : 0
          });
        }

        // Decay Axe hitstop squash smoothly back to 1.0
        p._squashY = (p._squashY || 1) + (1 - (p._squashY || 1)) * Math.min(1, sdt * 12);
        p._squashXZ = (p._squashXZ || 1) + (1 - (p._squashXZ || 1)) * Math.min(1, sdt * 12);

        // Auto-sear if dragged close to Hot Griddle
        if (p.body.x < kx - 1.9 && p.body.z < -1.8 && p.cookLevel < 1) {
          p.cookLevel = Math.min(1, p.cookLevel + sdt * 0.45);
          world.addTrauma(p, sdt * 0.14);
          engine.state.griddleHeat = 0.95;
          if (Math.random() < 0.25) engine.emitParticles(p.body.x, 0.5, p.body.z, '#ff9944', 2, { speed: 1.5, up: 3.2, floatUp: true });
          if (p.cookLevel >= 0.72 && p.mood !== 'seared') {
            p.mood = 'seared';
            rebuildKitchenPieceMesh(p);
          }
        }

        // Persistent Traumatized micro-tremor + dying nerve twitch offset!
        const tremAmp = isTraumatized ? 0.032 : (p.squeezePress > 0 ? 0.025 * p.squeezePress : 0);
        const tw = (tb && tb.nerveTwitch && tb.nerveTwitch.active) ? tb.nerveTwitch : null;
        p._tremorX = (tremAmp ? Math.sin(world.time * 43 + p.id * 3.1) * tremAmp : 0) + (tw ? tw.dx : 0);
        p._tremorZ = (tremAmp ? Math.cos(world.time * 51 + p.id * 1.7) * tremAmp : 0) + (tw ? tw.dz : 0);

        let lookX = Math.sin(world.time * 0.9 + p.id) * 0.3;
        let lookY = 0;
        if (world.activeStation === 'kitchen' && ptrW.active && !isDissociated) {
          const gdx = ptrW.x - p.body.x, gdz = ptrW.z - p.body.z;
          const gd = Math.hypot(gdx, gdz) || 1;
          lookX = Math.max(-1, Math.min(1, gdx / Math.max(1.2, gd)));
          lookY = Math.max(-1, Math.min(1, gdz / Math.max(1.2, gd)));
        }

        const breathFreq = isDissociated ? 1.2 : isRattled ? 6.2 : 3.2;
        const breathAmp = isDissociated ? 0.01 : isRattled ? 0.042 : 0.024;
        const breath = 1 + Math.sin(world.time * breathFreq + p.id * 1.3) * breathAmp;
        const sq = Math.max(0.45, (1 + p.body.squishSpring) * breath);

        if (p.vis && p.vis.group) {
          p.vis.group.position.set(p.body.x + p._tremorX, p.body.y, p.body.z + p._tremorZ);
          p.vis.group.rotation.set(p.body.tiltX, p.body.rotY + (tw ? tw.rotJitter : 0), p.body.tiltZ);
          p.vis.group.scale.set(
            p.body.footprintScale * (1 / Math.sqrt(Math.max(0.4, sq))) * (p._squashXZ || 1),
            p.body.heightScale * Math.max(0.35, sq) * (p._squashY || 1),
            p.body.footprintScale * (1 / Math.sqrt(Math.max(0.4, sq))) * (p._squashXZ || 1)
          );
          if (p.vis.shadow) {
            p.vis.shadow.position.set(p.body.x, 0.015, p.body.z);
            const cs = sec ? sec.contactShadow : { scale: p.body.footprintScale, opacity: 0.28 };
            p.vis.shadow.scale.setScalar(cs.scale);
            if (p.vis.shadow.material) p.vis.shadow.material.opacity = cs.opacity;
          }
        }
        const blink = Math.sin(world.time * 2.1 + p.id * 1.9) > 0.96;
        engine.updatePieceTopCap(p, { time: world.time, blink, lookX, lookY });
      }

      // 2. Tumbling 3D diced cubes & loose eyeballs on Kitchen board (ALWAYS separate from Bowl!)
      const stepMicro = list => {
        for (const it of list) {
          it.vy += BEM.Physics3D.CONFIG.GRAVITY * sdt;
          it.x += it.vx * sdt; it.y += it.vy * sdt; it.z += it.vz * sdt;
          if (it.y < 0.04) {
            it.y = 0.04;
            if (it.vy < -1) it.vy = -it.vy * 0.45; else it.vy = 0;
            it.vx *= 0.88; it.vz *= 0.88;
          }
          it.rotX += it.vz * sdt * 2.2; it.rotZ -= it.vx * sdt * 2.2; it.rotY += (it.angY || 0) * sdt;
          const lx = it.x - kx;
          if (lx < -C.PHYSICS.boardHalfW) { it.x = kx - C.PHYSICS.boardHalfW; it.vx = Math.abs(it.vx) * 0.6; }
          if (lx > C.PHYSICS.boardHalfW)  { it.x = kx + C.PHYSICS.boardHalfW; it.vx = -Math.abs(it.vx) * 0.6; }
          if (it.z < -C.PHYSICS.boardHalfD) { it.z = -C.PHYSICS.boardHalfD; it.vz = Math.abs(it.vz) * 0.6; }
          if (it.z > C.PHYSICS.boardHalfD)  { it.z = C.PHYSICS.boardHalfD; it.vz = -Math.abs(it.vz) * 0.6; }
        }
      };
      stepMicro(world.kitchenDiceCubes);
      stepMicro(world.kitchenLooseEyes);

      // Keep legacy engine.state.diceCubes / looseEyes references synced for tests/HUD
      engine.state.diceCubes = world.kitchenDiceCubes;
      engine.state.looseEyes = world.kitchenLooseEyes;

      // 3. Fidget Bowl physics (Loop 10)
      if (world.bowlItems.length) {
        BEM.Physics3D.stepBowlItems(world.bowlItems, sdt, C.STATIONS.bowlX, C.PHYSICS.bowlRadius, world.tiltGX, world.tiltGZ);
      }

      // 4. Conveyor Belt spawner (Loop 9)
      if (engine.state.conveyorOn && world.activeStation === 'puzzle') {
        conveyorTimer -= sdt;
        if (conveyorTimer <= 0 && callbacks.onSpawnConveyorBlock) {
          conveyorTimer = CONFIG.CONVEYOR_SPAWN_SEC;
          callbacks.onSpawnConveyorBlock();
        }
      }

      engine.state.griddleHeat = Math.max(0.3, engine.state.griddleHeat - sdt * 0.08);
    }

    return {
      CONFIG,
      checkPreconditions,
      spawnKitchenPiece,
      overGrinderHopper,
      feedMeatGrinder,
      dispenseNextBlock,
      overTrashChute,
      trashKitchenPiece,
      cleanKitchenBoard,
      trashChute,
      boardSweeper,
      dumpContainerToKitchen,
      slideToKitchen,
      slideToPuzzle,
      updateBladeTentingAt,
      sliceKitchenAlongLine,
      executeKitchenCut,
      abortActiveTool,
      toolMachine,
      kitchenGrid,
      hoverTelegrapher,
      handAbuse,
      applyTenderizerHit,
      handleKineticSlam,
      stepHoldSqueeze,
      releaseHoldSqueeze,
      sendKitchenPieceToTray,
      stapleAcrossLine,
      pickKitchenPieceAt,
      applyPointTool,
      castMoldBlock,
      sendHealedToTray,
      ringDinerBell,
      blendSauce,
      pullHydraulicLever,
      toggleConveyor,
      openFidgetBowl,
      shakeFidgetBowl,
      update
    };
  }

  BEM.Loops = { CONFIG, createLoopsManager };
})(typeof window !== 'undefined' ? window : globalThis);
