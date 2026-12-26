/* Block Eviscerate Mobile — Main Controller, Touch Routing & Verification Hooks (v1.1.0)
 * Integrates:
 * - Authoritative WorldStateStore (Module 6: zero-reset cross-scene continuity & audio wall occlusion)
 * - 1:1 UV-locked Anatomical Face-Bisection on BOTH Puzzle Board and Kitchen (Module 7)
 * - Direct Hand Slam, Hold-to-Squeeze, Aborted-Cut Scores, Tenderizer & 4-Tier Trauma (Module 8)
 * - Strict Puzzle Board wooden-frame rail exclusion, live snap preview & mobile safe-area layout!
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    RACK_Z_BASE: 2.95,      // cleanly below wooden frame south rail (z = 2.45)!
    RACK_SCALE: 0.46,
    PUZZLE_CAM_Z: 1.45,
    SWIPE_MIN_WORLD: 0.24,
    CIRCLE_STEP_RAD: 1.05
  };

  function boot() {
    const C = BEM.CONFIG;
    const canvas = document.getElementById('stage-canvas');
    const engine = BEM.Engine3D.createEngine(canvas);

    // Module 6: Single Authoritative Decoupled WorldStateStore!
    const world = BEM.WorldStore.createWorldStateStore(C);
    const trayOuterHalf = C.BOARD.insetWorld * 0.5 + C.BOARD.railWidth;

    const $ = id => document.getElementById(id);
    const ui = {
      boardBadge: $('board-badge'),
      grinderPill: $('grinder-pill'),
      sizeBar: $('size-bar'),
      orbitBtn: $('btn-orbit'),
      resetCamBtn: $('btn-reset-cam'),
      menuBtn: $('btn-menu'),
      toolDock: $('tool-dock'),
      stationActions: $('station-actions'),
      toast: $('toast-banner'),
      cutStageBar: $('cut-stage-bar'),
      cutStageText: $('cut-stage-text'),
      btnCancelCut: $('btn-cancel-cut'),
      cinemaOverlay: $('cinema-overlay'),
      cinemaTitle: $('cinema-title'),
      cinemaCaption: $('cinema-caption'),
      cinemaSkip: $('btn-skip-cinema'),
      modal: $('workshop-modal'),
      modalClose: $('btn-close-modal'),
      loopList: $('loop-status-list'),
      btnUpdate: $('btn-check-update'),
      updateMsg: $('update-status-msg'),
      updateBarWrap: $('update-bar-wrap'),
      updateBarFill: $('update-bar-fill'),
      toggleSound: $('chk-sound'),
      toggleHaptics: $('chk-haptics'),
      toggleCinema: $('chk-cinema'),
      moldSheet: $('mold-sheet'),
      sauceSheet: $('sauce-sheet')
    };

    let toastTimer = null;
    function showToast(text, tone = 'info') {
      if (!ui.toast) return;
      ui.toast.textContent = text;
      ui.toast.className = `toast-banner show tone-${tone}`;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2600);
    }

    const cutscenes = BEM.Cutscenes.createCutsceneDirector(engine, {
      onStart(scene) {
        document.body.classList.add('in-cinema');
        if (!ui.cinemaOverlay) return;
        ui.cinemaTitle.textContent = scene.title;
        ui.cinemaCaption.textContent = scene.caption;
        ui.cinemaOverlay.classList.add('active');
      },
      onEnd() {
        document.body.classList.remove('in-cinema');
        if (ui.cinemaOverlay) ui.cinemaOverlay.classList.remove('active');
      }
    });

    const juice = (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.createJuiceController)
      ? BEM.ToolsGridJuiceP2.createJuiceController({ audioBus: BEM.AudioBus })
      : null;

    const loops = BEM.Loops.createLoopsManager(engine, cutscenes, world, {
      onToast: showToast,
      onStateChange: syncHUD,
      onJuiceTrauma(amt) {
        if (juice) juice.addTrauma(amt);
        else engine.camState.shake = Math.max(engine.camState.shake, (amt || 0.3) * 0.45);
      },
      onHitstop(ms) {
        if (juice) juice.triggerHitstop(ms);
      },
      onInjectPuzzlePiece(opts) {
        injectHelperPuzzlePiece(opts);
      },
      onSpawnConveyorBlock() {
        spawnConveyorPiece();
      }
    });

    // Phase 3 (Req #3 & #6): Pick-First Close-Up Cutting Stage + Articulated 3D Scissors/Knife Controller!
    function syncCutStageBar(st) {
      if (!ui.cutStageBar) return;
      const show = st && (st.mode === 'pick' || st.mode === 'aim' || st.mode === 'cutting');
      ui.cutStageBar.hidden = !show;
      if (ui.cutStageText && st && st.promptText) ui.cutStageText.textContent = st.promptText;
      if (ui.btnCancelCut) ui.btnCancelCut.hidden = st && st.mode === 'cutting';
    }

    const cutStage = (BEM.CutStage3DModelsP3 && BEM.CutStage3DModelsP3.createCutStageController)
      ? BEM.CutStage3DModelsP3.createCutStageController({
          audioBus: BEM.AudioBus,
          toolRig: {
            poseTool(pose) {
              if (engine.pose3DTool) {
                engine.pose3DTool(pose && pose.visible !== false ? { ...pose, fromCutStage: true } : null);
              }
            },
            setToolGrime(toolId, colorHex, level) {
              if (engine.set3DToolGrime) engine.set3DToolGrime(toolId, colorHex, level);
            },
            hideAll() {
              if (engine.pose3DTool) engine.pose3DTool(null);
            }
          },
          onStateChange(st) {
            syncCutStageBar(st);
            const cam = st ? st.cameraTarget : null;
            if (!cam) {
              if (world.activeStation === 'puzzle') {
                engine.camState.wantX = C.STATIONS.puzzleX;
                engine.camState.wantZ = CONFIG.PUZZLE_CAM_Z;
                engine.camState.wantZoom = 1.0;
                engine.camState.wantPitch = C.CAMERA.defaultPitch;
              }
            } else {
              if (cam.wantX !== undefined) engine.camState.wantX = cam.wantX;
              if (cam.wantZ !== undefined) engine.camState.wantZ = cam.wantZ;
              if (cam.wantZoom !== undefined) engine.camState.wantZoom = cam.wantZoom;
              if (cam.wantPitch !== undefined) engine.camState.wantPitch = cam.wantPitch;
            }
            if (engine.pose3DTool) {
              const pose = st && st.toolPose;
              engine.pose3DTool(pose && pose.visible ? { ...pose, fromCutStage: true } : null);
            }
          },
          onSkinTent(info) {
            if (info && info.victim && info.strength > 0.005) {
              const v = info.victim;
              const sc = Math.max(0.25, v.scale || 1);
              const lx = (info.bladeX - (v.wx || 0)) / sc;
              const lz = (info.bladeZ - (v.wz || 0)) / sc;
              engine.setPieceSkinTenting(v, lx, lz, info.dirX || 1, info.dirZ || 0, info.strength);
            } else {
              engine.clearPieceSkinTenting();
            }
          },
          onCommitCut(req) {
            commitPuzzlePieceSplit(req.victim, req.x1, req.z1, req.x2, req.z2, req.toolId || world.activeTool);
          },
          onExitStage() {
            engine.clearPieceSkinTenting();
            if (engine.pose3DTool) engine.pose3DTool(null);
            world.activeTool = 'hand';
            syncCutStageBar({ mode: 'idle' });
            syncHUD();
          }
        })
      : null;

    if (ui.btnCancelCut && cutStage) {
      ui.btnCancelCut.addEventListener('click', () => {
        cutStage.cancel(world.puzzlePieces);
        world.activeTool = 'hand';
        syncHUD();
      });
    }

    /* ---------- Puzzle Board Helpers ---------- */
    function gridToWorld(gx, gy, w, h) {
      const cs = engine.state.trayCellSize;
      const half = C.BOARD.insetWorld * 0.5;
      return {
        x: -half + (gx + w * 0.5) * cs,
        z: -half + (gy + h * 0.5) * cs
      };
    }

    function worldToGridFloat(wx, wz, w, h) {
      const cs = engine.state.trayCellSize;
      const half = C.BOARD.insetWorld * 0.5;
      return {
        gx: (wx + half) / cs - w * 0.5,
        gy: (wz + half) / cs - h * 0.5
      };
    }

    function occupiedCells(exceptPiece) {
      const occ = new Set();
      for (const p of world.puzzlePieces) {
        if (p === exceptPiece || !p.gridPos || p.inContainer || p.gone) continue;
        for (const [cx, cy] of p.cells) occ.add((p.gridPos.x + cx) + ',' + (p.gridPos.y + cy));
      }
      return occ;
    }

    function pieceFits(p, gx, gy) {
      const n = world.trayN;
      const occ = occupiedCells(p);
      return p.cells.every(([cx, cy]) => {
        const x = gx + cx, y = gy + cy;
        return x >= 0 && y >= 0 && x < n && y < n && !occ.has(x + ',' + y);
      });
    }

    function findBestSnap(p, wx, wz) {
      const { gx, gy } = worldToGridFloat(wx, wz, p.w, p.h);
      const rx = Math.round(gx), ry = Math.round(gy);
      let best = null, bd = 0.85;
      for (let y = ry - 1; y <= ry + 1; y++) {
        for (let x = rx - 1; x <= rx + 1; x++) {
          const d = Math.hypot(x - gx, y - gy);
          if (d < bd && pieceFits(p, x, y)) {
            bd = d;
            best = { x, y };
          }
        }
      }
      return best;
    }

    function isTrayFull() {
      return occupiedCells(null).size >= world.trayN * world.trayN;
    }

    /* Clean 2-row staging layout strictly below the wooden tray rail & above bottom UI dock */
    function layoutRackPieces() {
      const loose = world.puzzlePieces.filter(p => !p.gridPos && !p.inContainer && !p.gone && !p.onConveyor);
      const count = loose.length;
      if (!count) return;
      const cs = engine.state.trayCellSize;
      const sc = CONFIG.RACK_SCALE;
      const gap = 0.44;
      const rows = count <= 4 ? [loose] : [loose.slice(0, Math.ceil(count / 2)), loose.slice(Math.ceil(count / 2))];
      let zCur = CONFIG.RACK_Z_BASE;
      for (const row of rows) {
        const widths = row.map(p => Math.max(1, p.w) * cs * sc);
        const maxH = Math.max(...row.map(p => Math.max(1, p.h) * cs * sc));
        const totalW = widths.reduce((a, b) => a + b, 0) + gap * (row.length - 1);
        let xCur = -totalW * 0.5;
        row.forEach((p, idx) => {
          const x = xCur + widths[idx] * 0.5;
          const z = zCur + maxH * 0.5;
          xCur += widths[idx] + gap;
          p.homeX = x; p.homeZ = z; p.scale = sc;
          if (!p.userMoved) { p.wx = x; p.wz = z; }
        });
        zCur += maxH + 0.42;
      }
    }

    function createPuzzlePieceObj(spec, spawnFromChute = false) {
      const cs = engine.state.trayCellSize;
      const nc = BEM.Puzzle.normCells(spec.cells);
      const rawPoly = spec.poly || BEM.PolyCut.polyominoToPolygon(nc.cells, cs, 0.045);
      const deform = spec.deform || BEM.PolyCut.createDeformState(rawPoly, C.DEFORM.segsPerUnit);
      const ffdCage = spec.ffdCage || (BEM.FaceTraumaP2 ? BEM.FaceTraumaP2.createFfdCage(deform.basePoly, 3, 3, 1.0) : null);
      const deformedPoly = (ffdCage && BEM.FaceTraumaP2)
        ? BEM.FaceTraumaP2.deformPolygonWithFfd(deform.basePoly, ffdCage, deform.dentOffsets)
        : BEM.PolyCut.computeDeformedPolygon(deform.basePoly, deform.dentOffsets, deform.elasticOffsets);
      const faceRig = spec.faceRig !== undefined
        ? spec.faceRig
        : BEM.PolyCut.createFaceRig(deformedPoly);
      if (faceRig && BEM.FaceTraumaP2 && BEM.FaceTraumaP2.evaluateExactAnatomy) {
        Object.assign(faceRig, BEM.FaceTraumaP2.evaluateExactAnatomy(deformedPoly, faceRig));
      }
      const hasFace = spec.hasFace !== undefined
        ? spec.hasFace
        : !!(faceRig && faceRig.hasAnyFace);

      const p = {
        id: world.nextPuzzleId++,
        originId: spec.originId || world.nextPuzzleId,
        cells: nc.cells,
        w: nc.w,
        h: nc.h,
        poly: rawPoly,
        polygon: deformedPoly,
        deform,
        ffdCage,
        dentOffsets: deform.dentOffsets,
        deformedPoly,
        faceRig,
        traumaDecals: spec.traumaDecals || BEM.PolyCut.createTraumaDecals(),
        surfaceStamps: spec.surfaceStamps ? spec.surfaceStamps.slice() : [],
        traumaLevel: spec.traumaLevel || 0,
        traumaTier: BEM.WorldStore.traumaTier(spec.traumaLevel || 0),
        wetnessTimer: spec.wetnessTimer || 0,
        roomLocation: 'puzzle',
        squeezePress: 0,
        colorIdx: spec.colorIdx !== undefined ? spec.colorIdx : (world.nextPuzzleId % C.PALETTE.length),
        sol: spec.sol || null,
        mod: spec.mod || null,
        extrudeH: C.SLAB.depth,
        isCut: !!spec.isCut,
        bandaged: !!spec.bandaged,
        isFranken: !!spec.isFranken,
        mood: spec.mood || 'eager',
        hasFace,
        gridPos: null,
        inContainer: false,
        gone: false,
        onConveyor: !!spec.onConveyor,
        userMoved: false,
        homeX: spec.wx || 0,
        homeZ: spec.wz || CONFIG.RACK_Z_BASE + 0.6,
        wx: spec.wx || 0,
        wy: spawnFromChute ? 2.4 + Math.random() * 1.0 : C.BOARD.surfY,
        wz: spec.wz || CONFIG.RACK_Z_BASE + 0.6,
        scale: CONFIG.RACK_SCALE,
        _tremorX: 0,
        _tremorZ: 0,
        vis: null
      };
      if (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.syncPieceFaceFields) BEM.FaceTraumaP2.syncPieceFaceFields(p);
      if (BEM.Phase2Contract && BEM.Phase2Contract.syncEntitySchema) BEM.Phase2Contract.syncEntitySchema(p, { roomLocation: 'puzzle' });
      p.vis = engine.buildPieceVisual(p);
      return p;
    }

    function injectHelperPuzzlePiece(opts) {
      const p = createPuzzlePieceObj({
        cells: opts.cells,
        poly: opts.poly,
        deform: opts.deform,
        ffdCage: opts.ffdCage,
        faceRig: opts.faceRig,
        hasFace: opts.hasFace,
        traumaDecals: opts.traumaDecals,
        surfaceStamps: opts.surfaceStamps,
        traumaLevel: opts.traumaLevel || 0,
        wetnessTimer: opts.wetnessTimer || 0,
        colorIdx: opts.colorIdx,
        isCut: opts.isCut,
        isFranken: opts.isFranken,
        bandaged: opts.bandaged,
        mood: opts.mood || 'bandaged',
        wx: 1.4,
        wz: CONFIG.RACK_Z_BASE + 0.6
      }, true);
      p.userMoved = true;
      BEM.Physics3D.enforcePuzzlePieceSafeBounds(p, trayOuterHalf, engine.state.trayCellSize, engine.state.containerX);
      world.puzzlePieces.push(p);
      syncHUD();
    }

    function spawnConveyorPiece() {
      if (world.conveyorPieces.length >= 4) return;
      const shapes = [
        [[0, 0], [1, 0], [1, 1]],
        [[0, 0], [1, 0], [2, 0]],
        [[0, 0], [1, 0], [0, 1], [1, 1]],
        [[0, 0], [1, 0]]
      ];
      const cells = shapes[(Math.random() * shapes.length) | 0];
      const p = createPuzzlePieceObj({
        cells,
        colorIdx: (Math.random() * C.PALETTE.length) | 0,
        onConveyor: true,
        wx: -3.9,
        wz: -3.55
      });
      p.wy = 0.24;
      p.scale = 0.62;
      world.puzzlePieces.push(p);
      world.conveyorPieces.push(p);
    }

    function startBoard(boardNum, sizeMode, withCutscene = true) {
      for (const p of world.puzzlePieces) engine.destroyPieceVisual(p.vis);
      world.puzzlePieces.length = 0;
      world.conveyorPieces.length = 0;
      world.boardNum = boardNum;
      world.boardSizeMode = sizeMode;
      world.trayCleared = false;
      world.firstCutCinemaDone = false;
      engine.state.hintGuide = null;
      engine.state.dragPreview = null;

      const gen = BEM.Puzzle.generateEndlessLevel({ boardNum, size: sizeMode });
      world.trayN = gen.n;
      engine.rebuildTrayMesh(gen.n, world.trayStains);

      for (const sp of gen.pieces) {
        world.puzzlePieces.push(createPuzzlePieceObj(sp, false));
      }
      layoutRackPieces();

      // Phase 3 (Req #1): Each new block physically sprints in as an eager herd with dust puffs!
      if (BEM.LimbsAnimP3 && BEM.LimbsAnimP3.initPieceEntrance) {
        const total = world.puzzlePieces.length;
        for (let i = 0; i < total; i++) {
          BEM.LimbsAnimP3.initPieceEntrance(world.puzzlePieces[i], i, total, {
            withRunIn: withCutscene
          });
        }
      }

      if (cutStage) cutStage.cancel(world.puzzlePieces);
      world.activeStation = 'puzzle';
      if (engine.switchScene) {
        engine.switchScene('puzzle', { instant: true });
      } else {
        engine.setStationFraming('puzzle');
        BEM.Audio.setActiveRoom('puzzle');
      }
      engine.state.containerTargetX = C.STATIONS.containerRailMinX;
      engine.camState.wantX = C.STATIONS.puzzleX;
      engine.camState.wantZ = CONFIG.PUZZLE_CAM_Z;
      engine.camState.wantZoom = 1.0;
      engine.camState.targetX = engine.camState.wantX;
      engine.camState.targetZ = engine.camState.wantZ;
      syncHUD();
      saveProgress();
    }

    /* Toss any loose block or cut offcut into Container (preserves 1:1 FaceRig, Dents & Trauma!) */
    function tossPieceIntoContainer(p) {
      if (!p || p.inContainer || p.gone) return;
      p.gridPos = null;
      p.onConveyor = false;
      p.inContainer = true;
      engine.destroyPieceVisual(p.vis);
      p.vis = null;
      const ci = world.conveyorPieces.indexOf(p);
      if (ci >= 0) world.conveyorPieces.splice(ci, 1);

      const scaleToKitchen = 0.78 / Math.max(0.4, engine.state.trayCellSize);
      const scaledPoly = BEM.PolyCut.scalePolygon(p.poly, scaleToKitchen, scaleToKitchen);
      const scaledDeform = {
        basePoly: BEM.PolyCut.scalePolygon(p.deform.basePoly, scaleToKitchen, scaleToKitchen),
        dentOffsets: p.deform.dentOffsets.map(([dx, dz]) => [dx * scaleToKitchen, dz * scaleToKitchen]),
        elasticOffsets: p.deform.basePoly.map(() => [0, 0])
      };
      const scaledRig = p.faceRig ? {
        ...p.faceRig,
        originOffsetX: p.faceRig.originOffsetX * scaleToKitchen,
        originOffsetZ: p.faceRig.originOffsetZ * scaleToKitchen,
        width: p.faceRig.width * scaleToKitchen,
        height: p.faceRig.height * scaleToKitchen,
        cutEdges: (p.faceRig.cutEdges || []).map(ce => ({
          a: [ce.a[0] * scaleToKitchen, ce.a[1] * scaleToKitchen],
          b: [ce.b[0] * scaleToKitchen, ce.b[1] * scaleToKitchen],
          jagged: (ce.jagged || []).map(pt => [pt[0] * scaleToKitchen, pt[1] * scaleToKitchen])
        }))
      } : null;

      world.containerItems.push({
        cells: p.cells,
        poly: scaledPoly,
        deform: scaledDeform,
        ffdCage: BEM.FaceTraumaP2 ? BEM.FaceTraumaP2.createFfdCage(scaledDeform.basePoly, 3, 3, p.ffdCage ? p.ffdCage.stiffness : 1.0) : null,
        faceRig: scaledRig,
        traumaDecals: p.traumaDecals,
        surfaceStamps: p.surfaceStamps ? p.surfaceStamps.slice() : [],
        traumaLevel: p.traumaLevel || 0,
        wetnessTimer: p.wetnessTimer || 0,
        roomLocation: 'container',
        colorIdx: p.colorIdx,
        isCut: p.isCut,
        bandaged: p.bandaged,
        mood: p.mood
      });
      engine.syncContainerVisual(world.containerItems);
      engine.state.containerLidOpen = 1;
      setTimeout(() => { if (!world.trayCleared) engine.state.containerLidOpen = 0; }, 750);
      BEM.Audio.SFX.containerDrop('puzzle');
      const cj = BEM.WorldStore.deriveChromaJuice(C.PALETTE[p.colorIdx % C.PALETTE.length]);
      engine.emitParticles(engine.state.containerX, 1.1, 0, cj.juiceHex, 10, { speed: 2.5, up: 4.0 });

      for (const other of world.puzzlePieces) {
        if (other !== p && !other.inContainer && other.originId === p.originId) {
          other.mood = 'watch';
          world.addTrauma(other, 0.14);
        }
      }

      const leftovers = world.puzzlePieces.filter(q => !q.gridPos && !q.inContainer && !q.gone && !q.onConveyor);
      if (world.trayCleared && leftovers.length === 0) {
        world.stats.boardsCleared++;
        engine.addTowerTile(world.boardNum);
        showToast(`Board #${world.boardNum} cleared! Slide Container right to Kitchen!`, 'ok');
        setTimeout(() => startBoard(world.boardNum + 1, world.boardSizeMode, true), 900);
      } else {
        showToast(`Tossed into Container (${world.containerItems.length} ready for Kitchen!)`, 'ok');
      }
      syncHUD();
      saveProgress();
    }

    function checkBoardComplete() {
      if (world.trayCleared || !isTrayFull()) return;
      world.trayCleared = true;
      engine.state.hintGuide = null;
      for (const p of world.puzzlePieces) {
        if (p.gridPos) p.mood = (p.traumaLevel || 0) >= 0.56 ? 'anxious' : 'cheer';
        else if (!p.inContainer) p.mood = 'doomed';
      }
      const leftovers = world.puzzlePieces.filter(q => !q.gridPos && !q.inContainer && !q.gone && !q.onConveyor);
      cutscenes.playTrayClear(world.boardNum, () => {
        if (leftovers.length === 0) {
          world.stats.boardsCleared++;
          engine.addTowerTile(world.boardNum);
          startBoard(world.boardNum + 1, world.boardSizeMode, true);
        } else {
          showToast(`Tray full! Drag ${leftovers.length} leftover block(s) into the Container!`, 'ok');
        }
        syncHUD();
      });
    }

    /* Phase 3 Direct Commit: executes the exact 1:1 UV-locked face/polygon split after 3D tool animation peaks! */
    function commitPuzzlePieceSplit(target, x1, z1, x2, z2, toolId = 'scissors') {
      if (!target || world.puzzlePieces.indexOf(target) < 0) return false;
      const cj = BEM.WorldStore.deriveChromaJuice(C.PALETTE[target.colorIdx % C.PALETTE.length]);
      const cellS = engine.state.trayCellSize;
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);

      if (len < CONFIG.SWIPE_MIN_WORLD || (target.w <= 1 && target.h <= 1)) {
        const sc = target.scale || 1;
        const lx1 = (x1 - target.wx) / sc, lz1 = (z1 - target.wz) / sc;
        const lx2 = (x2 - target.wx) / sc, lz2 = (z2 - target.wz) / sc;
        const seg = BEM.PolyCut.clipSegmentToPolygonScore(target.deformedPoly || target.poly, lx1, lz1, lx2, lz2) ||
          { x1: -0.18, z1: -0.05, x2: 0.18, z2: 0.05 };
        if (loops.handAbuse) {
          loops.handAbuse.processAbortedScore(target, seg, toolId, world);
        } else {
          target.traumaDecals.scoreLines.push({ ...seg, depth: 0.55, beadPhase: world.time });
          target.wetnessTimer = Math.max(target.wetnessTimer || 0, 7.5);
          world.addTrauma(target, C.TRAUMA.abortedCutDelta);
          world.stats.abortedScores++;
        }
        world.setToolGrime(toolId, target.colorIdx, cj.base);
        if (engine.set3DToolGrime) engine.set3DToolGrime(toolId, cj.base, 0.9);
        target.mood = 'pain';
        if (target.vis) target.vis.capDirty = true;
        if (engine.emitViscera) engine.emitViscera(target.wx, 0.45, target.wz, target.colorIdx, 6, { speedMult: 0.65, room: 'puzzle' });
        showToast('Shallow pinch left a weeping score groove!', 'info');
        syncHUD();
        return true;
      }

      const cs = cellS * target.scale;
      const preferVertical = Math.abs(dz) >= Math.abs(dx);
      let axis = preferVertical ? 'v' : 'h';
      if (axis === 'v' && target.w <= 1) axis = 'h';
      if (axis === 'h' && target.h <= 1) axis = 'v';
      const localCoord = axis === 'v'
        ? ((mx - target.wx) / cs + target.w * 0.5)
        : ((mz - target.wz) / cs + target.h * 0.5);
      const maxK = (axis === 'v' ? target.w : target.h) - 1;
      const k = Math.max(1, Math.min(maxK, Math.round(localCoord)));

      const parts = BEM.Puzzle.partsFor(target.cells, axis, k);
      if (parts.length < 2) return false;

      const seamX = (k - target.w * 0.5) * cellS;
      const seamZ = (k - target.h * 0.5) * cellS;
      const pb = BEM.PolyCut.polygonBounds(target.poly);
      const rawA = axis === 'v' ? [seamX, pb.minY] : [pb.minX, seamZ];
      const rawB = axis === 'v' ? [seamX, pb.maxY] : [pb.maxX, seamZ];
      const jagPts = BEM.PolyCut.createJaggedSegment(rawA, rawB, target.id * 17 + k, 0.032, 6);
      const segEntry = [rawA, rawB];
      segEntry.a = rawA; segEntry.b = rawB; segEntry.jagged = jagPts;
      const cutSeg = [segEntry];

      const polySplit = axis === 'v'
        ? BEM.PolyCut.splitPolygonByLine(target.deformedPoly || target.poly, seamX, pb.minY - 1, seamX, pb.maxY + 1, { jaggedAmp: 0.032, jaggedSteps: 6 })
        : BEM.PolyCut.splitPolygonByLine(target.deformedPoly || target.poly, pb.minX - 1, seamZ, pb.maxX + 1, seamZ, { jaggedAmp: 0.032, jaggedSteps: 6 });
      const exactCutSegs = (polySplit.cuts && polySplit.cuts.length) ? polySplit.cuts : cutSeg;

      engine.clearPieceSkinTenting();
      const idx = world.puzzlePieces.indexOf(target);
      if (idx < 0) return false;
      world.puzzlePieces.splice(idx, 1);
      engine.destroyPieceVisual(target.vis);
      const ci = world.conveyorPieces.indexOf(target);
      if (ci >= 0) world.conveyorPieces.splice(ci, 1);

      world.setToolGrime(toolId, target.colorIdx, cj.base);
      if (engine.set3DToolGrime) engine.set3DToolGrime(toolId, cj.base, 0.94);
      if (target.gridPos) {
        world.addTrayStain(target.wx, target.wz, cj.base, 0.42, 0.96);
      } else if (engine.refs && engine.refs.pickupDrip) {
        engine.refs.pickupDrip.addFloorStain(target.wx, target.wz, cj.base, 0.48);
      }

      // Witness bystanders cry in horror at seeing their friend cut!
      for (const nb of world.puzzlePieces) {
        if (!nb.inContainer && !nb.gridPos) {
          nb.mood = 'cry_witness';
          world.addTrauma(nb, 0.14);
        }
      }

      const dirX = axis === 'v' ? 1 : 0;
      const dirZ = axis === 'h' ? 1 : 0;
      const nextTrauma = Math.min(1, (target.traumaLevel || 0) + C.TRAUMA.cutDelta);

      const scT = target.scale || 1;
      engine.spawnSinewStrands({
        x1: target.wx + rawA[0] * scT,
        z1: target.wz + rawA[1] * scT,
        x2: target.wx + rawB[0] * scT,
        z2: target.wz + rawB[1] * scT,
        nx: dirX,
        nz: dirZ,
        colorIdx: target.colorIdx,
        baseY: C.BOARD.surfY,
        height: C.SLAB.depth * scT
      });

      const built = parts.map((pt, pi) => {
        const shiftX = ((pt.x0 || 0) + pt.w * 0.5 - target.w * 0.5) * cellS;
        const shiftZ = ((pt.y0 || 0) + pt.h * 0.5 - target.h * 0.5) * cellS;
        const nc = BEM.Puzzle.normCells(pt.cells);
        let childPoly = BEM.PolyCut.polyominoToPolygon(nc.cells, cellS, 0.045);
        const candList = (axis === 'v' ? (pt.side === 0 ? polySplit.left : polySplit.right) : (pt.side === 1 ? polySplit.left : polySplit.right)) || [];
        if (candList.length === 1) {
          childPoly = BEM.PolyCut.recenterPolygon(candList[0]).poly;
        }
        const childRig = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.bisectFaceRigExact)
          ? BEM.FaceTraumaP2.bisectFaceRigExact(target.faceRig, childPoly, [shiftX, shiftZ], exactCutSegs, null)
          : BEM.PolyCut.inheritFaceRig(target.faceRig, childPoly, [shiftX, shiftZ], exactCutSegs, null);
        const childCage = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.inheritFfdCage && target.ffdCage)
          ? BEM.FaceTraumaP2.inheritFfdCage(target.ffdCage, childPoly, [shiftX, shiftZ])
          : null;
        const childDecals = BEM.PolyCut.inheritTraumaDecals(target.traumaDecals, childPoly, [shiftX, shiftZ]);
        const childStamps = (BEM.FaceTraumaP2 && BEM.FaceTraumaP2.inheritSurfaceStamps)
          ? BEM.FaceTraumaP2.inheritSurfaceStamps(target.surfaceStamps, target.ffdCage, childCage, childPoly, [shiftX, shiftZ])
          : [];
        return { pt, pi, shiftX, shiftZ, childPoly, childRig, childCage, childDecals, childStamps };
      });

      const faceless = built.find(b => !b.childRig || !b.childRig.hasAnyFace);
      if (faceless) {
        for (const b of built) {
          if (b.childRig && b.childRig.hasAnyFace) {
            const sdx = faceless.shiftX - b.shiftX, sdz = faceless.shiftZ - b.shiftZ;
            const sdl = Math.hypot(sdx, sdz) || 1;
            b.childRig.missingSideDir = [sdx / sdl, sdz / sdl];
          }
        }
      }

      for (const item of built) {
        const offset = item.pt.side === 0 ? -0.44 : 0.44;
        const child = createPuzzlePieceObj({
          originId: target.originId,
          cells: item.pt.cells,
          poly: item.childPoly,
          ffdCage: item.childCage,
          faceRig: item.childRig,
          hasFace: !!(item.childRig && item.childRig.hasAnyFace),
          traumaDecals: item.childDecals,
          surfaceStamps: item.childStamps,
          traumaLevel: nextTrauma,
          wetnessTimer: C.DEFORM.wetnessInitialSec,
          colorIdx: target.colorIdx,
          isCut: true,
          mood: nextTrauma >= 0.86 ? 'rolled' : (item.pi === 0 ? 'bloodshot' : 'agony'),
          wx: target.wx + dirX * offset,
          wz: target.wz + dirZ * offset
        });
        child.userMoved = true;
        child.wy = 0.22;
        BEM.Physics3D.enforcePuzzlePieceSafeBounds(child, trayOuterHalf, cellS, engine.state.containerX);
        world.puzzlePieces.push(child);
      }
      if (engine.emitViscera) {
        engine.emitViscera(target.wx, 0.42, target.wz, target.colorIdx, 18, { dirX, dirZ, speedMult: 1.05, room: 'puzzle' });
      }
      if (BEM.AudioBus) {
        const pl = BEM.AudioBus.payloadFromPiece(target, { room: 'puzzle', interrupt: true });
        BEM.AudioBus.emit('SCISSOR_SNIP', pl);
        BEM.AudioBus.emit('SKIN_RIP', pl);
        BEM.AudioBus.emit('SINEW_SNAP', pl);
        BEM.AudioBus.emit('VOCAL_SEVERED_GASP', pl);
      }
      if (juice) juice.addTrauma(0.36);
      world.stats.cutsMade++;
      engine.state.hintGuide = null;
      syncHUD();
      saveProgress();
      return true;
    }

    /* Legacy swipe entry point (used by deterministic tests / fallback) */
    function tryCutPuzzlePieceBySwipe(x1, z1, x2, z2) {
      const grime = world.toolGrime[world.activeTool];
      engine.addBladeSweep(x1, z1, x2, z2, grime ? grime.colorHex : '#ffffff');
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      let target = null, bestD = Infinity;
      for (const p of world.puzzlePieces) {
        if (p.inContainer || p.gone) continue;
        const d = Math.hypot(p.wx - mx, p.wz - mz);
        const reach = Math.max(p.w, p.h) * engine.state.trayCellSize * p.scale * 0.90 + 0.45;
        if (d < reach && d < bestD) { bestD = d; target = p; }
      }
      if (!target) return false;
      return commitPuzzlePieceSplit(target, x1, z1, x2, z2, world.activeTool);
    }

    /* ---------- Touch & Pointer Routing ---------- */
    const ptr = {
      active: new Map(),
      pinchDist: 0,
      dragPiece: null,
      dragKitchen: null,
      draggingContainer: false,
      swipeStart: null,
      lastXZ: null,
      downScreen: null,
      downTime: 0,
      holdingSqueeze: false,
      movedPx: 0,
      velHist: [],
      circleAccum: 0,
      lastAngle: 0
    };

    function pickPuzzlePiece(wx, wz) {
      let best = null, bd = Infinity;
      for (let i = world.puzzlePieces.length - 1; i >= 0; i--) {
        const p = world.puzzlePieces[i];
        if (p.inContainer || p.gone) continue;
        const reach = Math.max(p.w, p.h) * engine.state.trayCellSize * p.scale * 0.62 + 0.35;
        const d = Math.hypot(p.wx - wx, p.wz - wz);
        if (d < reach && d < bd) { bd = d; best = p; }
      }
      return best;
    }

    function overContainer(wx, wz) {
      return Math.abs(wx - engine.state.containerX) < 1.15 && Math.abs(wz) < 1.35;
    }

    canvas.addEventListener('pointerdown', e => {
      BEM.Audio.SFX.unlock();
      if (cutscenes.isPlaying()) return;
      canvas.setPointerCapture(e.pointerId);
      ptr.active.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (ptr.active.size === 2) {
        const pts = [...ptr.active.values()];
        ptr.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (ptr.holdingSqueeze && ptr.dragKitchen) loops.releaseHoldSqueeze(ptr.dragKitchen);
        ptr.dragPiece = null;
        ptr.dragKitchen = null;
        ptr.holdingSqueeze = false;
        ptr.swipeStart = null;
        engine.state.dragPreview = null;
        return;
      }

      // Right-click on Cleaver/Hammer toggles blunt Flat-Slap!
      if (e.button === 2 && world.activeStation === 'kitchen' && world.activeTool === 'cleaver') {
        world.bluntFlatMode = !world.bluntFlatMode;
        syncHUD();
        showToast(world.bluntFlatMode ? 'Cleaver Flat-Slap ON (blunt dents & bruises!)' : 'Cleaver Edge ON (sharp chops!)', 'info');
        return;
      }

      if (world.orbitMode || e.button === 2) return;

      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);
      ptr.lastXZ = xz;
      ptr.downScreen = { x: e.clientX, y: e.clientY };
      ptr.downTime = world.time;
      ptr.movedPx = 0;
      ptr.holdingSqueeze = false;
      ptr.velHist.length = 0;
      ptr.circleAccum = 0;
      world.pointerWorld = { x: xz.x, z: xz.z, active: true, speed: 0 };

      if (world.activeStation === 'bowl') {
        loops.shakeFidgetBowl();
        return;
      }

      if (world.activeStation === 'puzzle') {
        if (world.activeTool === 'hand' && overContainer(xz.x, xz.z)) {
          ptr.draggingContainer = true;
          ptr.swipeStart = xz;
          return;
        }
        // Phase 3 (Req #3): Pick-First Close-Up Cutting Stage!
        if (world.activeTool === 'scissors' || world.activeTool === 'knife') {
          if (cutStage) {
            const cSt = cutStage.getState();
            if (cSt.mode === 'cutting' || cSt.mode === 'post_cut') return;
            if (cSt.mode === 'idle') cutStage.enterPickMode(world.activeTool);
            if (cutStage.getState().mode === 'pick') {
              const hit = pickPuzzlePiece(xz.x, xz.z);
              if (hit) {
                if (hit.w <= 1 && hit.h <= 1) {
                  showToast('That 1x1 block is too small to split — pick a larger block!', 'warn');
                } else {
                  cutStage.pickVictim(hit, world.puzzlePieces);
                  showToast('Close-up locked! Swipe across the block to cut!', 'info');
                }
              } else {
                showToast('Tap a block first to put it on the cutting stage!', 'info');
              }
              return;
            }
            if (cutStage.getState().mode === 'aim') {
              ptr.swipeStart = xz;
              return;
            }
          }
          ptr.swipeStart = xz;
          return;
        }
        const hit = pickPuzzlePiece(xz.x, xz.z);
        if (hit) {
          ptr.dragPiece = hit;
          hit.gridPos = null;
          hit.onConveyor = false;
          hit.userMoved = true;
          hit.scale = 1.0;
          hit.wy = 0.85; // clearly elevated ABOVE wooden frame rails!
          hit.mood = (hit.traumaLevel || 0) >= 0.56 ? 'scared' : 'hope';
          BEM.Audio.SFX.pickup('puzzle', hit.traumaLevel || 0);
        }
        return;
      }

      if (world.activeStation === 'kitchen') {
        const t = world.activeTool;
        if (t === 'hand') {
          const hit = loops.pickKitchenPieceAt(xz.x, xz.z);
          if (hit) {
            ptr.dragKitchen = hit;
            hit.body.dragging = true;
            hit.body.armedForSlam = false;
            hit.body.y = 0.55;
            hit.mood = (hit.traumaLevel || 0) >= 0.86 ? 'rolled' : 'shock';
            BEM.Audio.SFX.pickup('kitchen', hit.traumaLevel || 0);
          }
        } else if (t === 'scissors' || t === 'knife' || t === 'cleaver' || t === 'stapler') {
          ptr.swipeStart = xz;
        } else {
          loops.applyPointTool(t, xz.x, xz.z);
          ptr.swipeStart = xz;
        }
      }
    });

    canvas.addEventListener('pointermove', e => {
      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);
      const prevW = world.pointerWorld;
      const spd = prevW.active ? Math.hypot(xz.x - prevW.x, xz.z - prevW.z) * 40 : 0;
      world.pointerWorld = { x: xz.x, z: xz.z, active: true, speed: spd };

      // Phase 2: 1.5-2.5 degree Orthographic Micro-Parallax Camera Tilt driven by pointer/drag!
      if (!world.orbitMode && BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.computeMicroParallax && engine.setParallax) {
        const rect = canvas.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        const mp = BEM.ToolsGridJuiceP2.computeMicroParallax(nx, ny, 0, 0);
        engine.setParallax(mp.yawOffset, mp.pitchOffset);
      }

      if (!ptr.active.has(e.pointerId)) return;
      const prev = ptr.active.get(e.pointerId);
      const dxPx = e.clientX - prev.x;
      const dyPx = e.clientY - prev.y;
      ptr.movedPx += Math.hypot(dxPx, dyPx);
      ptr.active.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (ptr.active.size === 2) {
        const pts = [...ptr.active.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (ptr.pinchDist > 10) {
          const factor = dist / ptr.pinchDist;
          engine.camState.wantZoom = Math.max(C.CAMERA.minZoom, Math.min(C.CAMERA.maxZoom, engine.camState.wantZoom * factor));
        }
        ptr.pinchDist = dist;
        return;
      }

      if (world.orbitMode || e.buttons === 2) {
        engine.camState.wantYaw -= dxPx * 0.009;
        engine.camState.wantPitch = Math.max(C.CAMERA.minPitch, Math.min(C.CAMERA.maxPitch, engine.camState.wantPitch + dyPx * 0.007));
        return;
      }

      if (ptr.draggingContainer && ptr.swipeStart) {
        if (xz.x - ptr.swipeStart.x > 1.0) {
          ptr.draggingContainer = false;
          ptr.swipeStart = null;
          loops.slideToKitchen();
        }
        return;
      }

      if (ptr.dragPiece) {
        const p = ptr.dragPiece;
        p.wx = xz.x;
        p.wz = xz.z;
        p.wy = 0.85;
        engine.state.containerLidOpen = overContainer(xz.x, xz.z) ? 1 : (world.trayCleared ? 1 : 0);

        // Live snap ghost preview on the wooden board!
        const snap = findBestSnap(p, p.wx, p.wz);
        if (snap) {
          engine.state.dragPreview = { cells: p.cells, pos: snap, valid: true };
        } else if (Math.abs(p.wx) < trayOuterHalf + 0.5 && Math.abs(p.wz) < trayOuterHalf + 0.5) {
          const { gx, gy } = worldToGridFloat(p.wx, p.wz, p.w, p.h);
          engine.state.dragPreview = { cells: p.cells, pos: { x: Math.round(gx), y: Math.round(gy) }, valid: false };
        } else {
          engine.state.dragPreview = null;
        }
        return;
      }

      if (ptr.dragKitchen) {
        // Cancel hold-to-squeeze if user begins dragging meaningfully (> 18px)
        if (ptr.holdingSqueeze && ptr.movedPx > 18) {
          loops.releaseHoldSqueeze(ptr.dragKitchen);
          ptr.holdingSqueeze = false;
        }
        if (!ptr.holdingSqueeze) {
          const vx = (xz.x - (ptr.lastXZ ? ptr.lastXZ.x : xz.x)) * 22;
          const vz = (xz.z - (ptr.lastXZ ? ptr.lastXZ.z : xz.z)) * 22;
          ptr.dragKitchen.body.x = xz.x;
          ptr.dragKitchen.body.z = xz.z;
          ptr.dragKitchen.body.y = 0.65;
          ptr.dragKitchen.body.vx = vx;
          ptr.dragKitchen.body.vz = vz;
          ptr.velHist.push({ vx, vz });
          if (ptr.velHist.length > 4) ptr.velHist.shift();
        }
        ptr.lastXZ = xz;
        return;
      }

      // Phase 1.2: Live Vertex-Shader Skin-Tenting & Stress-Whitening while Scissors/Blades press across a block!
      if (world.activeStation === 'puzzle' && ptr.swipeStart && (world.activeTool === 'scissors' || world.activeTool === 'knife')) {
        const mx = (xz.x + ptr.swipeStart.x) * 0.5, mz = (xz.z + ptr.swipeStart.z) * 0.5;
        const hit = pickPuzzlePiece(mx, mz) || pickPuzzlePiece(xz.x, xz.z);
        if (hit) {
          const sc = hit.scale || 1;
          const dDrag = Math.hypot(xz.x - ptr.swipeStart.x, xz.z - ptr.swipeStart.z);
          engine.setPieceSkinTenting(
            hit,
            (xz.x - hit.wx) / sc,
            (xz.z - hit.wz) / sc,
            xz.x - ptr.swipeStart.x,
            xz.z - ptr.swipeStart.z,
            Math.min(1.0, 0.30 + dDrag * 0.70)
          );
          hit.mood = 'strain';
        } else {
          engine.clearPieceSkinTenting();
        }
      }

      if (world.activeStation === 'kitchen' && ptr.swipeStart) {
        const t = world.activeTool;
        if (t === 'scissors' || t === 'knife' || (t === 'cleaver' && !world.bluntFlatMode)) {
          loops.updateBladeTentingAt(xz.x, xz.z, ptr.swipeStart.x, ptr.swipeStart.z);
        } else if (t === 'grater' || t === 'torch' || t === 'drill') {
          if (Math.hypot(xz.x - ptr.lastXZ.x, xz.z - ptr.lastXZ.z) > 0.35) {
            loops.applyPointTool(t, xz.x, xz.z);
            ptr.lastXZ = xz;
          }
        } else if (t === 'screwdriver' || t === 'wrench') {
          const ang = Math.atan2(xz.z - ptr.swipeStart.z, xz.x - ptr.swipeStart.x);
          const diff = Math.abs(ang - ptr.lastAngle);
          if (diff < 1.5) ptr.circleAccum += diff;
          ptr.lastAngle = ang;
          if (ptr.circleAccum > CONFIG.CIRCLE_STEP_RAD) {
            ptr.circleAccum = 0;
            loops.applyPointTool(t, xz.x, xz.z);
          }
        }
      }
    });

    function endPointer(e) {
      if (!ptr.active.has(e.pointerId)) return;
      ptr.active.delete(e.pointerId);
      engine.clearPieceSkinTenting();
      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);

      if (ptr.draggingContainer) {
        ptr.draggingContainer = false;
        ptr.swipeStart = null;
        return;
      }

      if (ptr.dragPiece) {
        const p = ptr.dragPiece;
        ptr.dragPiece = null;
        engine.state.dragPreview = null;
        if (overContainer(p.wx, p.wz)) {
          tossPieceIntoContainer(p);
          return;
        }
        const snap = findBestSnap(p, p.wx, p.wz);
        if (snap) {
          p.gridPos = snap;
          const pos = gridToWorld(snap.x, snap.y, p.w, p.h);
          p.wx = pos.x; p.wz = pos.z; p.wy = C.BOARD.surfY;
          p.scale = 1.0;
          p.mood = p.bandaged ? 'bandaged' : ((p.traumaLevel || 0) >= 0.56 ? 'anxious' : 'proud');
          engine.state.hintGuide = null;

          // MODULE 6.4: Cross-Scene Leak & Stain Transfer (freshly cut/weeping pieces leave damp smears on Puzzle Tray!)
          if ((p.wetnessTimer || 0) > 0) {
            const colHex = C.PALETTE[(p.colorIdx || 0) % C.PALETTE.length];
            const wetFrac = Math.min(1, p.wetnessTimer / C.DEFORM.wetnessInitialSec);
            for (const [cx, cy] of p.cells) {
              const slotPos = gridToWorld(snap.x + cx, snap.y + cy, 1, 1);
              world.addTrayStain(slotPos.x, slotPos.z, colHex, 0.34, wetFrac);
            }
          }

          BEM.Audio.SFX.pianoPlace('puzzle');
          checkBoardComplete();
        } else {
          // STRICT WOODEN-RAIL EXCLUSION: never rest impaled through the wooden frame border!
          p.wy = C.BOARD.surfY;
          p.scale = CONFIG.RACK_SCALE;
          p.mood = p.isCut ? 'beg' : 'eager';
          BEM.Physics3D.enforcePuzzlePieceSafeBounds(p, trayOuterHalf, engine.state.trayCellSize, engine.state.containerX);
        }
        syncHUD();
        return;
      }

      if (ptr.dragKitchen) {
        const kp = ptr.dragKitchen;
        ptr.dragKitchen = null;
        kp.body.dragging = false;

        if (ptr.holdingSqueeze) {
          ptr.holdingSqueeze = false;
          loops.releaseHoldSqueeze(kp);
          syncHUD();
          return;
        }

        // Phase 3 (Req #7): Dropped into Interactive 3D Trash Chute -> permanent delete + GPU dispose!
        if (loops.overTrashChute && loops.overTrashChute(kp.body.x, kp.body.z)) {
          loops.trashKitchenPiece(kp);
          return;
        }

        // Dropped into Auto-Grinding Meat Grinder hopper!
        if (loops.overGrinderHopper(kp.body.x, kp.body.z)) {
          loops.feedMeatGrinder(kp);
          return;
        }

        // Module 8.3: Track release velocity for Kinetic Wall / Board Slam!
        let avgVx = kp.body.vx, avgVz = kp.body.vz;
        if (ptr.velHist.length) {
          avgVx = ptr.velHist.reduce((s, v) => s + v.vx, 0) / ptr.velHist.length;
          avgVz = ptr.velHist.reduce((s, v) => s + v.vz, 0) / ptr.velHist.length;
        }
        kp.body.vx = Math.max(-18, Math.min(18, avgVx));
        kp.body.vz = Math.max(-18, Math.min(18, avgVz));
        const speed = Math.hypot(kp.body.vx, kp.body.vz);
        if (speed >= C.PHYSICS.slamThreshold) {
          kp.body.armedForSlam = true;
          kp.body.vy = -5.5; // slam straight onto the butcher block!
        } else {
          kp.mood = (kp.traumaLevel || 0) >= 0.86 ? 'rolled' : 'scared';
        }
        return;
      }

      if (ptr.swipeStart) {
        const s = ptr.swipeStart;
        ptr.swipeStart = null;
        if (world.activeStation === 'puzzle' && (world.activeTool === 'scissors' || world.activeTool === 'knife')) {
          if (cutStage && cutStage.getState().mode === 'aim') {
            const started = cutStage.beginSwipeCut(s.x, s.z, xz.x, xz.z, world.puzzlePieces);
            if (!started) showToast('Swipe right across the zoomed-in block!', 'info');
          } else if (!cutStage) {
            tryCutPuzzlePieceBySwipe(s.x, s.z, xz.x, xz.z);
          }
        } else if (world.activeStation === 'kitchen') {
          if (world.activeTool === 'scissors' || world.activeTool === 'knife' || world.activeTool === 'cleaver') {
            loops.sliceKitchenAlongLine(s.x, s.z, xz.x, xz.z, world.activeTool);
          } else if (world.activeTool === 'stapler') {
            loops.stapleAcrossLine(s.x, s.z, xz.x, xz.z);
          }
        }
      }
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const f = e.deltaY > 0 ? 0.92 : 1.08;
      engine.camState.wantZoom = Math.max(C.CAMERA.minZoom, Math.min(C.CAMERA.maxZoom, engine.camState.wantZoom * f));
    }, { passive: false });

    if (global.addEventListener) {
      global.addEventListener('deviceorientation', ev => {
        if (world.activeStation !== 'bowl') return;
        world.tiltGX = Math.max(-1, Math.min(1, (ev.gamma || 0) / 35));
        world.tiltGZ = Math.max(-1, Math.min(1, ((ev.beta || 45) - 45) / 35));
      });
      global.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          if (cutscenes.isPlaying()) cutscenes.skip();
          if (cutStage && cutStage.getState().mode !== 'idle') {
            cutStage.cancel(world.puzzlePieces);
            world.activeTool = 'hand';
            syncHUD();
          }
        }
      });
      global.addEventListener('resize', () => engine.resize());
    }

    /* ---------- HUD Sync & Controls ---------- */
    function renderToolsDock() {
      if (!ui.toolDock) return;
      const station = world.activeStation;
      if (station === 'bowl') {
        ui.toolDock.style.display = 'none';
        return;
      }
      ui.toolDock.style.display = 'flex';
      const list = C.TOOLS.filter(t => station === 'kitchen' ? true : (t.scope === 'both'));
      if (!list.some(t => t.id === world.activeTool)) world.activeTool = 'hand';
      ui.toolDock.innerHTML = '';
      for (const tool of list) {
        const grime = world.toolGrime[tool.id];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tool-pill ${world.activeTool === tool.id ? 'active' : ''}`;
        const grimeHtml = grime
          ? `<span class="t-grime" style="background:${grime.juiceHex};box-shadow:0 0 0 2px ${grime.colorHex}55" title="Coated in chroma-juice"></span>`
          : '';
        btn.innerHTML = `${grimeHtml}<span class="t-ico">${tool.icon}</span><span class="t-name">${tool.name}</span><span class="t-gest">${tool.gesture}</span>`;
        btn.title = tool.desc;
        btn.addEventListener('click', () => {
          BEM.Audio.SFX.unlock();
          if (BEM.AudioBus) BEM.AudioBus.emit('UI_CLICK', { room: 'ui', intensity: 0.7 });
          if (juice) juice.popHudElement(btn);
          world.activeTool = tool.id;
          // Phase 3 (Req #3): Selecting Scissors/Knife on Puzzle enters Pick-First Mode!
          if (world.activeStation === 'puzzle' && cutStage) {
            if (tool.id === 'scissors' || tool.id === 'knife') {
              cutStage.enterPickMode(tool.id);
            } else {
              cutStage.cancel(world.puzzlePieces);
            }
          }
          if (world.orbitMode) {
            world.orbitMode = false;
            syncHUD();
          } else {
            renderToolsDock();
            renderStationActions();
          }
          showToast(`${tool.icon} ${tool.name}: ${tool.desc}`, 'info');
        });
        ui.toolDock.appendChild(btn);
      }
    }

    function renderStationActions() {
      if (!ui.stationActions) return;
      const pre = loops.checkPreconditions();
      ui.stationActions.innerHTML = '';

      const addBtn = (label, cls, onClick, disabledLook = false) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `act-btn ${cls} ${disabledLook ? 'needs-input' : ''}`;
        b.textContent = label;
        b.addEventListener('click', () => {
          BEM.Audio.SFX.unlock();
          if (disabledLook && juice) {
            juice.triggerInvalidAction(b, label);
          } else {
            if (BEM.AudioBus) BEM.AudioBus.emit('UI_CLICK', { room: 'ui', intensity: 0.75 });
            if (juice) juice.popHudElement(b);
          }
          onClick();
        });
        ui.stationActions.appendChild(b);
      };

      if (world.activeStation === 'puzzle') {
        addBtn(engine.state.conveyorOn ? '⚙️ Belt: ON' : '⚙️ Belt: OFF', 'act-belt', () => loops.toggleConveyor());
        addBtn('💡 Hint', 'act-hint', () => {
          const h = BEM.Puzzle.findLiveHint(world.trayN, world.puzzlePieces);
          if (h.kind === 'place' && h.piece) {
            engine.state.hintGuide = { kind: 'place', cells: h.piece.cells, pos: h.pos };
            showToast('Hint: Drop the highlighted piece into the green zone!', 'ok');
          } else if (h.kind === 'cut' && h.piece) {
            engine.state.hintGuide = { kind: 'cut', wx: h.piece.wx, wz: h.piece.wz, axis: h.seam.axis, len: 1.8 };
            world.activeTool = 'scissors';
            renderToolsDock();
            showToast('Hint: Slice across the glowing seam!', 'ok');
          } else if (h.kind === 'remove') {
            showToast('Hint: Pull one misplaced piece off the tray first!', 'info');
          } else {
            showToast('Hint: Unlimited cuts! Slice any block to fit remaining cells!', 'info');
          }
        });
        addBtn('🎲 New', 'act-new', () => startBoard(world.boardNum + 1, world.boardSizeMode, true));
        addBtn(
          `📦 Container (${world.containerItems.length}) → Kitchen`,
          'act-kitchen',
          () => loops.slideToKitchen(),
          !pre.kitchen.ready
        );
      } else if (world.activeStation === 'kitchen') {
        addBtn('← Tray', 'act-back', () => loops.slideToPuzzle());
        addBtn(
          `📤 Drop 1 (${world.containerItems.length})`,
          'act-dispense',
          () => loops.dispenseNextBlock(),
          world.containerItems.length === 0
        );
        const messCount = world.kitchenDiceCubes.length + (world.grinder ? world.grinder.ribbons.length : 0) + world.kitchenLooseEyes.length + world.kitchenPuddles.length;
        addBtn('🧹 Clean Board', 'act-clean', () => loops.cleanKitchenBoard(), messCount === 0);
        addBtn('⚙️ Grind', 'act-grind', () => loops.feedMeatGrinder(), world.kitchenPieces.length === 0);
        if (world.activeTool === 'cleaver') {
          addBtn(
            world.bluntFlatMode ? '🪓 Mode: Flat-Slap' : '🪓 Mode: Sharp',
            world.bluntFlatMode ? 'act-diner' : 'act-belt',
            () => { world.bluntFlatMode = !world.bluntFlatMode; renderStationActions(); }
          );
        }
        if (world.kitchenPieces.length > 0) {
          addBtn('↩ To Tray', 'act-mercy', () => loops.sendKitchenPieceToTray());
        }
        addBtn(`🧬 Mold (${world.kitchenDiceCubes.length})`, 'act-mold', () => toggleSheet('mold'), !pre.mold.ready);
        addBtn('🔔 Diner', 'act-diner', () => loops.ringDinerBell(), !pre.diner.ready);
        addBtn('🧃 Sauce', 'act-sauce', () => toggleSheet('sauce'), !pre.distill.ready);
        addBtn('🗜️ Press', 'act-press', () => loops.pullHydraulicLever(), !pre.hydraulic.ready);
        addBtn('🫧 Bowl', 'act-bowl', () => loops.openFidgetBowl(), !pre.bowl.ready);
      } else if (world.activeStation === 'bowl') {
        addBtn('← Kitchen', 'act-back', () => loops.slideToKitchen());
        addBtn('📳 Shake Bowl!', 'act-shake', () => loops.shakeFidgetBowl());
        addBtn('← Tray', 'act-back', () => loops.slideToPuzzle());
      }
    }

    function toggleSheet(kind) {
      if (ui.moldSheet) ui.moldSheet.classList.toggle('open', kind === 'mold' && !ui.moldSheet.classList.contains('open'));
      if (ui.sauceSheet) ui.sauceSheet.classList.toggle('open', kind === 'sauce' && !ui.sauceSheet.classList.contains('open'));
    }

    function syncHUD() {
      if (ui.boardBadge) {
        const stationName = world.activeStation === 'puzzle' ? `Board #${world.boardNum}` : world.activeStation === 'kitchen' ? 'KITCHEN' : 'FIDGET BOWL';
        ui.boardBadge.textContent = `${stationName} · ∞ Cuts`;
      }
      if (ui.orbitBtn) {
        ui.orbitBtn.classList.toggle('active', world.orbitMode);
        ui.orbitBtn.setAttribute('aria-pressed', world.orbitMode ? 'true' : 'false');
        ui.orbitBtn.textContent = world.orbitMode ? '🔄 Orbit: ON' : '🔄 Orbit';
      }
      if (ui.sizeBar) {
        ui.sizeBar.style.display = world.activeStation === 'puzzle' ? 'flex' : 'none';
        ui.sizeBar.querySelectorAll('button').forEach(b => {
          const val = b.dataset.size === 'shuffle' ? 'shuffle' : Number(b.dataset.size);
          b.classList.toggle('active', world.boardSizeMode === val);
        });
      }
      syncGrinderPill();
      renderToolsDock();
      renderStationActions();
      renderLoopsModalList();
    }

    function syncGrinderPill() {
      if (!ui.grinderPill) return;
      const job = world.grinder.activeJob;
      if (!job) {
        ui.grinderPill.hidden = true;
        return;
      }
      ui.grinderPill.hidden = false;
      const pct = Math.round(job.progress * 100);
      const muffled = world.activeStation === 'puzzle';
      ui.grinderPill.textContent = muffled
        ? `🔇 Wall Grinder ${pct}%`
        : `⚙️ Grinding ${pct}%`;
      ui.grinderPill.className = `grinder-pill ${muffled ? 'occluded' : 'live'}`;
    }

    function renderLoopsModalList() {
      if (!ui.loopList) return;
      const pre = loops.checkPreconditions();
      ui.loopList.innerHTML = '';
      for (const lp of C.LOOPS) {
        const st = pre[lp.id] || { ready: true, reason: '' };
        const li = document.createElement('li');
        li.className = st.ready ? 'loop-ready' : 'loop-wait';
        li.innerHTML = `<strong>${lp.name}</strong><span>${st.ready ? 'Ready now' : st.reason}</span>`;
        ui.loopList.appendChild(li);
      }
    }

    if (ui.sizeBar) {
      ui.sizeBar.querySelectorAll('button').forEach(b => {
        b.addEventListener('click', () => {
          BEM.Audio.SFX.unlock();
          const val = b.dataset.size === 'shuffle' ? 'shuffle' : Number(b.dataset.size);
          startBoard(world.boardNum, val, false);
        });
      });
    }
    if (ui.orbitBtn) {
      ui.orbitBtn.addEventListener('click', () => {
        world.orbitMode = !world.orbitMode;
        syncHUD();
        showToast(world.orbitMode ? 'Orbit Mode ON: Drag 1 finger to rotate 360°!' : 'Orbit Mode OFF: 1 finger uses tools & blocks.', 'info');
      });
    }
    if (ui.resetCamBtn) {
      ui.resetCamBtn.addEventListener('click', () => {
        engine.camState.wantYaw = C.CAMERA.defaultYaw;
        engine.camState.wantPitch = C.CAMERA.defaultPitch;
        engine.camState.wantZoom = 1.0;
        engine.camState.wantX = world.activeStation === 'puzzle' ? C.STATIONS.puzzleX : world.activeStation === 'kitchen' ? C.STATIONS.kitchenX : C.STATIONS.bowlX;
        engine.camState.wantZ = world.activeStation === 'puzzle' ? CONFIG.PUZZLE_CAM_Z : 0.2;
      });
    }
    if (ui.cinemaSkip) ui.cinemaSkip.addEventListener('click', () => cutscenes.skip());
    if (ui.menuBtn) ui.menuBtn.addEventListener('click', () => { renderLoopsModalList(); ui.modal.classList.add('open'); });
    if (ui.modalClose) ui.modalClose.addEventListener('click', () => ui.modal.classList.remove('open'));
    if (ui.toggleSound) ui.toggleSound.addEventListener('change', e => {
      BEM.Audio.CONFIG.SOUND_ENABLED = e.target.checked;
      if (BEM.Audio.engineP2 && BEM.Audio.engineP2.CONFIG) {
        BEM.Audio.engineP2.CONFIG.SOUND_ENABLED = e.target.checked;
      }
    });
    if (ui.toggleHaptics) ui.toggleHaptics.addEventListener('change', e => { BEM.Audio.CONFIG.HAPTICS_ENABLED = e.target.checked; });
    if (ui.toggleCinema) ui.toggleCinema.addEventListener('change', e => { C.CUTSCENES.enabled = e.target.checked; });

    if (ui.moldSheet) {
      const box = ui.moldSheet.querySelector('.sheet-grid');
      C.MOLDS.forEach(m => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sheet-item';
        b.textContent = `🧬 ${m.name}`;
        b.addEventListener('click', () => { ui.moldSheet.classList.remove('open'); loops.castMoldBlock(m.id); });
        box.appendChild(b);
      });
    }
    if (ui.sauceSheet) {
      const box = ui.sauceSheet.querySelector('.sheet-grid');
      Object.values(C.SAUCES).forEach(s => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sheet-item';
        b.style.borderColor = s.color;
        b.textContent = `🧃 ${s.name}`;
        b.addEventListener('click', () => { ui.sauceSheet.classList.remove('open'); loops.blendSauce(s.id); });
        box.appendChild(b);
      });
    }

    if (ui.btnUpdate) {
      ui.btnUpdate.addEventListener('click', async () => {
        ui.btnUpdate.disabled = true;
        if (ui.updateBarWrap) ui.updateBarWrap.hidden = false;
        await BEM.Updater.checkForUpdates(st => {
          if (ui.updateMsg) ui.updateMsg.textContent = st.text;
          if (ui.updateBarFill) ui.updateBarFill.style.width = `${Math.max(5, Math.min(100, st.progress || 0))}%`;
        });
        ui.btnUpdate.disabled = false;
      });
    }

    function saveProgress() {
      try {
        localStorage.setItem(C.SAVE_KEY, JSON.stringify({
          boardNum: world.boardNum,
          boardSizeMode: world.boardSizeMode,
          stats: world.stats,
          toolGrime: world.toolGrime,
          containerItems: world.containerItems.slice(-16).map(it => ({
            cells: it.cells, colorIdx: it.colorIdx, isCut: it.isCut, traumaLevel: it.traumaLevel || 0
          }))
        }));
      } catch (e) {}
    }

    function loadProgress() {
      try {
        const raw = localStorage.getItem(C.SAVE_KEY);
        if (!raw) return;
        const d = JSON.parse(raw);
        if (d.boardNum) world.boardNum = d.boardNum;
        if (d.boardSizeMode) world.boardSizeMode = d.boardSizeMode;
        if (d.stats) Object.assign(world.stats, d.stats);
        if (d.toolGrime) Object.assign(world.toolGrime, d.toolGrime);
        if (Array.isArray(d.containerItems)) {
          world.containerItems = d.containerItems;
          engine.syncContainerVisual(world.containerItems);
        }
      } catch (e) {}
    }

    /* ---------- Main 60 FPS Simulation & Render Loop ---------- */
    let hudPulseTimer = 0;
    function stepFrame(dt, skipRender = false) {
      const jStep = juice ? juice.step(dt) : { simDt: dt, offsetX: 0, offsetY: 0, rollRad: 0 };
      if (engine.setJuiceOffsets) engine.setJuiceOffsets(jStep.offsetX, jStep.offsetY, jStep.rollRad);

      const timeScale = cutscenes.update(dt);
      const sdt = jStep.simDt * timeScale;

      // Phase 3 (Req #3 & #6): Step Pick-First Close-Up Cutting Stage & Real 3D Tool Animation!
      if (cutStage) cutStage.update(dt, world.puzzlePieces);

      // Phase 3 (Req #4): Active Picked-Up Juice Dripping while holding ANY block!
      if (engine.updatePickupDrip) {
        if (ptr.dragPiece) engine.updatePickupDrip(ptr.dragPiece, sdt, 'puzzle', world);
        if (ptr.dragKitchen) engine.updatePickupDrip(ptr.dragKitchen, sdt, 'kitchen', world);
      }

      // Module 8.3: Hold-to-Squeeze detection while holding finger still on a Kitchen block!
      if (ptr.dragKitchen && world.activeStation === 'kitchen' && world.activeTool === 'hand') {
        const holdDur = world.time - ptr.downTime;
        if (!ptr.holdingSqueeze && ptr.movedPx <= 16 && holdDur >= C.DEFORM.squeezeHoldSec) {
          ptr.holdingSqueeze = true;
          BEM.Audio.SFX.startSqueezeWhimper('kitchen', ptr.dragKitchen.traumaLevel || 0);
        }
        if (ptr.holdingSqueeze) {
          loops.stepHoldSqueeze(ptr.dragKitchen, sdt, holdDur);
        }
      }

      // Resolve loose Puzzle Board staging collisions so ZERO blocks ever clip the wooden frame!
      BEM.Physics3D.resolvePuzzleStagingCollisions(
        world.puzzlePieces,
        ptr.dragPiece,
        trayOuterHalf,
        engine.state.trayCellSize,
        engine.state.containerX
      );

      // Animate puzzle pieces (chute fall, trauma micro-tremor even when slotted!, breath, UV-locked face!)
      const ptrW = world.pointerWorld;
      for (let i = world.puzzlePieces.length - 1; i >= 0; i--) {
        const p = world.puzzlePieces[i];
        if (p.inContainer || p.gone) continue;
        if (p.onConveyor) {
          p.wx += BEM.Loops.CONFIG.CONVEYOR_SPEED * sdt;
          if (p.wx > 3.6) {
            tossPieceIntoContainer(p);
            continue;
          }
        }
        if (p !== ptr.dragPiece) {
          const targetY = p.onConveyor ? 0.24 : C.BOARD.surfY;
          p.wy += (targetY - p.wy) * Math.min(1, sdt * 10);
        }

        const tLvl = p.traumaLevel || 0;
        const isRattled = tLvl >= C.TRAUMA.rattledMin && tLvl < C.TRAUMA.dissociatedMin;
        const isTraumatized = tLvl >= C.TRAUMA.traumatizedMin && tLvl < C.TRAUMA.dissociatedMin;
        const isDissociated = tLvl >= C.TRAUMA.dissociatedMin;

        // Phase 2: Persistent dying nerve twitches, FFD wobble & periodic VOCAL_DISSOCIATED EVEN ON PUZZLE TRAY!
        const tb = loops.handAbuse
          ? loops.handAbuse.stepTraumaBehaviors(p, sdt, world.time, world.activeStation === 'puzzle' ? ptrW : null, false, world)
          : null;
        const tw = (tb && tb.nerveTwitch && tb.nerveTwitch.active) ? tb.nerveTwitch : null;

        // Module 8.4: Persistent sinusoidal micro-tremor jitter EVEN WHILE SLOTTED ON PUZZLE TRAY!
        const tremAmp = isTraumatized ? 0.028 : 0;
        p._tremorX = (tremAmp ? Math.sin(world.time * 44 + p.id * 2.7) * tremAmp : 0) + (tw ? tw.dx : 0);
        p._tremorZ = (tremAmp ? Math.cos(world.time * 52 + p.id * 1.9) * tremAmp : 0) + (tw ? tw.dz : 0);

        // Cursor-tracking gaze (dissociated stares off; rattled/unscathed/severed eyes track cursor!)
        let lookX = Math.sin(world.time + p.id) * 0.35;
        let lookY = 0;
        if (world.activeStation === 'puzzle' && ptrW.active && !isDissociated) {
          const gdx = ptrW.x - p.wx, gdz = ptrW.z - p.wz;
          const gd = Math.hypot(gdx, gdz) || 1;
          lookX = Math.max(-1, Math.min(1, gdx / Math.max(1.2, gd)));
          lookY = Math.max(-1, Math.min(1, gdz / Math.max(1.2, gd)));
        }

        const breathFreq = isDissociated ? 1.2 : isRattled ? 6.0 : 3.1;
        const breathAmp = isDissociated ? 0.008 : isRattled ? 0.038 : 0.024;
        let breath = 1 + Math.sin(world.time * breathFreq + p.id * 1.3) * breathAmp;
        let hopY = 0;
        let leanX = 0;

        // Phase 3 (Req #1 & #2): Run-In Herd Sprint, Tired Post-Run Gasp, Idle Bounce & Limb Twitches!
        if (BEM.LimbsAnimP3 && BEM.LimbsAnimP3.stepPieceAnimation) {
          const csSt = cutStage ? cutStage.getState() : null;
          const anim = BEM.LimbsAnimP3.stepPieceAnimation(p, sdt, world.time, {
            isSlotted: !!p.gridPos,
            isDragging: p === ptr.dragPiece,
            cutStageRole: p._cutStageRole || null,
            cutProgress: (csSt && csSt.mode === 'cutting') ? (csSt.cutProgress || 0) : 0,
            onDustPuff(dx, dy, dz) {
              engine.emitParticles(dx, dy, dz, '#ccb696', 3, { speed: 1.15, up: 1.45, size: 0.95, life: 0.44, floatUp: true });
            }
          });
          if (anim) {
            hopY = anim.hopY || 0;
            leanX = anim.leanX || 0;
            if (anim.breathScale) breath = anim.breathScale;
            if (anim.recommendedMood && !p.gridPos && !p.isCut && !p._cutStageRole && (p.traumaLevel || 0) < 0.26) {
              p.mood = anim.recommendedMood;
            }
          }
        }

        if (p.vis && p.vis.group) {
          p.vis.group.position.set(p.wx + p._tremorX, p.wy + hopY, p.wz + p._tremorZ);
          p.vis.group.rotation.set(leanX, tw ? tw.rotJitter : 0, 0);
          p.vis.group.scale.set(p.scale, p.scale * breath, p.scale);
          if (p.vis.shadow) {
            p.vis.shadow.position.set(p.wx, 0.015, p.wz);
            const cs = (BEM.ToolsGridJuiceP2 && BEM.ToolsGridJuiceP2.computeContactShadow)
              ? BEM.ToolsGridJuiceP2.computeContactShadow(Math.max(0, p.wy - C.BOARD.surfY), p.scale)
              : { scale: p.scale * Math.max(0.55, 1 - p.wy * 0.14), opacity: 0.28 };
            p.vis.shadow.scale.setScalar(cs.scale);
            if (p.vis.shadow.material) p.vis.shadow.material.opacity = cs.opacity;
          }
        }
        const blink = Math.sin(world.time * 2.2 + p.id * 2.3) > 0.965;
        engine.updatePieceTopCap(p, { time: world.time, blink, lookX, lookY });
      }

      loops.update(jStep.simDt, timeScale, dt);
      engine.stepAndRender(dt, world, skipRender);

      hudPulseTimer += dt;
      if (hudPulseTimer >= 0.25) {
        hudPulseTimer = 0;
        syncGrinderPill();
      }
    }

    let lastTs = performance.now();
    function rafLoop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      stepFrame(dt);
      requestAnimationFrame(rafLoop);
    }

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    loadProgress();
    startBoard(world.boardNum, world.boardSizeMode, true);
    requestAnimationFrame(rafLoop);

    // Deterministic URL inspection presets for visual verification in Obscura
    try {
      const sp = new URLSearchParams(location.search);
      const demo = sp.get('inspect');
      if (demo === 'puzzle') {
        cutscenes.skip();
        // Snap 1 piece cleanly onto tray to prove zero frame clipping!
        const first = world.puzzlePieces[0];
        if (first && pieceFits(first, 0, 0)) {
          first.gridPos = { x: 0, y: 0 };
          const pos = gridToWorld(0, 0, first.w, first.h);
          first.wx = pos.x; first.wz = pos.z; first.scale = 1.0; first.mood = 'proud';
        }
        stepFrame(0.05);
      } else if (demo === 'bisect') {
        // Visually demonstrate Module 7 (1:1 Face Bisection + Faceless Offcut) & Module 6.4 (Tray Stains) on Puzzle Board!
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.activeTool = 'scissors';
        // Pick a wide 2x2 or 3x2 piece so slicing dead center splits left & right eyes dramatically!
        const multi = world.puzzlePieces.find(p => p.w >= 2 && p.h >= 2) || world.puzzlePieces.find(p => p.w >= 2 || p.h >= 2);
        if (multi) {
          tryCutPuzzlePieceBySwipe(multi.wx, multi.wz - 1.2, multi.wx, multi.wz + 1.2);
          const halves = world.puzzlePieces.filter(p => p.originId === multi.originId && !p.inContainer);
          if (halves[0] && pieceFits(halves[0], 0, 0)) {
            halves[0].gridPos = { x: 0, y: 0 };
            const pos0 = gridToWorld(0, 0, halves[0].w, halves[0].h);
            halves[0].wx = pos0.x; halves[0].wz = pos0.z; halves[0].scale = 1.0;
            world.addTrayStain(pos0.x, pos0.z, C.PALETTE[halves[0].colorIdx % C.PALETTE.length], 0.38, 0.9);
          }
          if (halves[1] && pieceFits(halves[1], 2, 2)) {
            halves[1].gridPos = { x: 2, y: 2 };
            const pos1 = gridToWorld(2, 2, halves[1].w, halves[1].h);
            halves[1].wx = pos1.x; halves[1].wz = pos1.z; halves[1].scale = 1.0;
            world.addTrayStain(pos1.x, pos1.z, C.PALETTE[halves[1].colorIdx % C.PALETTE.length], 0.38, 0.9);
          }
        }
        for (let i = 0; i < 6; i++) stepFrame(1 / 30, i < 5);
      } else if (demo === 'kitchen') {
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.puzzlePieces.filter(q => !q.inContainer).slice(0, 4).forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen({ instant: true });
        for (let k = 0; k < 4; k++) loops.dispenseNextBlock();
        for (let i = 0; i < 15; i++) stepFrame(1 / 30, true);
        // Slice #0 right through its face!
        if (world.kitchenPieces[0]) {
          const p0 = world.kitchenPieces[0];
          loops.sliceKitchenAlongLine(p0.body.x, p0.body.z - 1.5, p0.body.x, p0.body.z + 1.5, 'scissors', { immediate: true });
        }
        // Tenderize #1 with waffle dents & sub-surface bruises!
        if (world.kitchenPieces[1]) {
          const p1 = world.kitchenPieces[1];
          loops.applyTenderizerHit(p1, p1.body.x, p1.body.z, 'tenderizer');
        }
        // Aborted score line on #2!
        if (world.kitchenPieces[2]) {
          const p2 = world.kitchenPieces[2];
          loops.sliceKitchenAlongLine(p2.body.x - 0.12, p2.body.z, p2.body.x + 0.12, p2.body.z + 0.14, 'knife', { immediate: true });
        }
        // Feed #3 into the Auto-Grinding Meat Grinder!
        if (world.kitchenPieces[3]) {
          loops.feedMeatGrinder(world.kitchenPieces[3]);
        }
        for (let i = 0; i < 45; i++) stepFrame(1 / 30, true);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = engine.camState.wantZoom;
        stepFrame(1 / 30, false);
      } else if (demo === 'sinews') {
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.puzzlePieces.filter(q => !q.inContainer).slice(0, 3).forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen({ instant: true });
        for (let k = 0; k < 3; k++) loops.dispenseNextBlock();
        for (let i = 0; i < 12; i++) stepFrame(1 / 30, true);
        if (world.kitchenPieces[0]) {
          const p0 = world.kitchenPieces[0];
          loops.sliceKitchenAlongLine(p0.body.x - 1.4, p0.body.z - 1.4, p0.body.x + 1.4, p0.body.z + 1.4, 'scissors', { immediate: true });
        }
        if (world.kitchenPieces[0]) {
          const pt = world.kitchenPieces[0];
          loops.updateBladeTentingAt(pt.body.x + 0.1, pt.body.z + 0.1, pt.body.x - 0.6, pt.body.z - 0.5);
        }
        if (world.kitchenPieces[1]) {
          loops.feedMeatGrinder(world.kitchenPieces[1]);
        }
        for (let i = 0; i < 5; i++) stepFrame(0.03, true);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = 1.12;
        stepFrame(0.01, false);
      } else if (demo === 'phase2-grid') {
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.puzzlePieces.filter(q => !q.inContainer).slice(0, 3).forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen({ instant: true });
        for (let i = 0; i < 6; i++) stepFrame(1 / 30, true);
        while (world.kitchenPieces.length < 12) {
          loops.spawnKitchenPiece({
            cells: [[0, 0], [1, 0], [0, 1]],
            colorIdx: world.kitchenPieces.length % C.PALETTE.length,
            isCut: world.kitchenPieces.length % 2 === 1,
            traumaLevel: (world.kitchenPieces.length % 4) * 0.28
          });
        }
        for (let i = 0; i < 30; i++) stepFrame(1 / 30, true);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = 1.0;
        stepFrame(1 / 30, false);
      } else if (demo === 'p3-runin') {
        // Phase 3 Visual Showcase: Fresh herd mid-sprint with stubby legs, pumping arms & dust puffs!
        cutscenes.skip();
        for (let i = 0; i < 16; i++) stepFrame(1 / 30, i < 15);
      } else if (demo === 'p3-cutstage') {
        // Phase 3 Visual Showcase: Pick-first close-up cutting stage with scared victim, crying bystanders & real 3D Scissors!
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        for (let i = 0; i < 55; i++) stepFrame(1 / 30, true); // let herd finish running in
        const victim = world.puzzlePieces.find(p => p.w >= 2 && p.h >= 2) || world.puzzlePieces.find(p => p.w >= 2 || p.h >= 2);
        if (victim && cutStage) {
          world.activeTool = 'scissors';
          cutStage.enterPickMode('scissors');
          cutStage.pickVictim(victim, world.puzzlePieces);
          cutStage.beginSwipeCut(victim.wx, victim.wz - 1.2, victim.wx, victim.wz + 1.2, world.puzzlePieces);
          for (let i = 0; i < 6; i++) stepFrame(1 / 30, true); // mid-chomp showing 3D orange scissors + arm clutch + crying bystanders!
          engine.camState.targetX = engine.camState.wantX;
          engine.camState.targetZ = engine.camState.wantZ;
          engine.camState.zoom = engine.camState.wantZoom;
          engine.camState.pitch = engine.camState.wantPitch;
          syncHUD();
          stepFrame(1 / 60, false);
        }
      } else if (demo === 'p3-drip') {
        // Phase 3 Visual Showcase: Held cut block dripping chroma-juice splatters onto wooden tray & floor!
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        for (let i = 0; i < 55; i++) stepFrame(1 / 30, true);
        const multi = world.puzzlePieces.find(p => p.w >= 2 || p.h >= 2);
        if (multi) {
          commitPuzzlePieceSplit(multi, multi.wx, multi.wz - 1.1, multi.wx, multi.wz + 1.1, 'scissors');
          const held = world.puzzlePieces.find(p => p.isCut);
          if (held) {
            ptr.dragPiece = held;
            held.wy = 1.05;
            held.scale = 1.0;
            for (let i = 0; i < 36; i++) {
              held.wx = -1.2 + (i / 36) * 3.6;
              held.wz = -0.3 + Math.sin(i * 0.25) * 1.4;
              stepFrame(1 / 30, i < 35);
            }
          }
        }
      } else if (demo === 'p3-kitchen') {
        // Phase 3 Visual Showcase: Papa's Pizzeria Isolated Kitchen + On-Demand 1 Block + Trash Chute + Clean Board Sweeper!
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.puzzlePieces.filter(q => !q.inContainer).slice(0, 4).forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen({ instant: true });
        loops.dispenseNextBlock();
        loops.dispenseNextBlock();
        if (world.kitchenPieces[0]) loops.applyPointTool('mincer', world.kitchenPieces[0].body.x, world.kitchenPieces[0].body.z);
        for (let i = 0; i < 20; i++) stepFrame(1 / 30, true);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = 1.0;
        stepFrame(1 / 30, false);
      } else if (demo === 'grinder-occluded') {
        cutscenes.skip();
        C.CUTSCENES.enabled = false;
        world.puzzlePieces.filter(q => !q.inContainer).slice(0, 2).forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen();
        if (world.kitchenPieces[0]) loops.feedMeatGrinder(world.kitchenPieces[0]);
        loops.slideToPuzzle();
        for (let i = 0; i < 75; i++) stepFrame(1 / 30, true);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        stepFrame(1 / 30, false);
      }
    } catch (e) { console.error('inspect error:', e); }

    // Deterministic verification hooks (GEMINI.md Part 9.3 + Modules 6-8)
    global.__bem = {
      state: () => ({
        webglOk: engine.webglOk,
        drawCalls: engine.state.drawCalls,
        station: world.activeStation,
        boardNum: world.boardNum,
        trayN: world.trayN,
        tool: world.activeTool,
        bluntFlatMode: world.bluntFlatMode,
        orbitMode: world.orbitMode,
        puzzleCount: world.puzzlePieces.filter(p => !p.inContainer).length,
        containerCount: world.containerItems.length,
        kitchenCount: world.kitchenPieces.length,
        diceCount: world.kitchenDiceCubes.length,
        eyesCount: world.kitchenLooseEyes.length,
        bowlCount: world.bowlItems.length,
        puddlesCount: world.kitchenPuddles.length,
        trayStainsCount: world.trayStains.length,
        sinewCount: engine.state.sinews.length,
        tentActive: !!(engine.state.activeTentPiece && engine.state.activeTentPiece.vis && engine.state.activeTentPiece.vis.tentStrength > 0),
        meatMode: C.PBR_RENDER.meatMode,
        toolGrime: world.toolGrime,
        grinder: {
          active: !!world.grinder.activeJob,
          progress: world.grinder.activeJob ? +world.grinder.activeJob.progress.toFixed(3) : 0,
          ribbons: world.grinder.ribbons.length,
          totalGround: world.grinder.totalGround
        },
        audioBus: BEM.Audio.getBusState(),
        voiceStats: BEM.Audio.getVoiceStats ? BEM.Audio.getVoiceStats() : null,
        viscera: engine.getVisceraStats ? engine.getVisceraStats() : null,
        pickupDrip: engine.getPickupDripStats ? engine.getPickupDripStats() : null,
        sceneRoots: engine.getSceneRootsVisible ? engine.getSceneRootsVisible() : null,
        cutStage: cutStage ? cutStage.getState() : null,
        iblEnabled: engine.state.iblEnabled,
        toolMachine: loops.toolMachine ? loops.toolMachine.getActiveState() : null,
        juice: juice ? juice.getState() : null,
        cutscene: cutscenes.isPlaying() ? cutscenes.current().id : null,
        preconditions: loops.checkPreconditions()
      }),
      seek(sec) {
        const steps = Math.max(1, Math.round(sec * 30));
        for (let i = 0; i < steps; i++) stepFrame(1 / 30, i < steps - 1);
      },
      skipCutscene: () => cutscenes.skip(),
      setTool: id => { world.activeTool = id; syncHUD(); },
      setOrbit: v => { world.orbitMode = !!v; syncHUD(); },
      setMeatMode: m => (BEM.Phase2Contract ? BEM.Phase2Contract.setMeatRenderMode(m) : m),
      audioHistory: n => (BEM.AudioBus ? BEM.AudioBus.getHistory(n || 40) : []),
      tossFirst: () => {
        const p = world.puzzlePieces.find(q => !q.inContainer);
        if (p) tossPieceIntoContainer(p);
      },
      slideToKitchen: opts => loops.slideToKitchen(opts),
      slideToPuzzle: opts => loops.slideToPuzzle(opts),
      dispenseOne: () => loops.dispenseNextBlock(),
      trashFirst: () => loops.trashKitchenPiece(),
      cleanBoard: () => loops.cleanKitchenBoard(),
      enterCutPick: (toolId = 'scissors') => {
        world.activeTool = toolId;
        return cutStage ? cutStage.enterPickMode(toolId) : false;
      },
      pickCutVictim: idx => {
        const v = world.puzzlePieces[idx || 0];
        return (cutStage && v) ? cutStage.pickVictim(v, world.puzzlePieces) : false;
      },
      swipeCutStage: () => {
        if (!cutStage) return false;
        const st = cutStage.getState();
        const v = world.puzzlePieces.find(p => p.id === st.victimId);
        return v ? cutStage.beginSwipeCut(v.wx, v.wz - 1.2, v.wx, v.wz + 1.2, world.puzzlePieces) : false;
      },
      holdDragPuzzle: (piece, wx, wz) => {
        ptr.dragPiece = piece;
        if (piece) { piece.wx = wx; piece.wz = wz; piece.wy = 1.0; }
      },
      feedGrinder: () => loops.feedMeatGrinder(),
      sendKitchenToTray: () => loops.sendKitchenPieceToTray(),
      openBowl: () => loops.openFidgetBowl(),
      sliceCenter: (toolId = 'knife', immediate = true) => {
        const kx = C.STATIONS.kitchenX;
        return loops.sliceKitchenAlongLine(kx - 2.4, -1.6, kx + 2.4, 1.6, toolId, { immediate });
      },
      startScissorsCut: () => {
        const p = world.kitchenPieces[0];
        if (!p) return 0;
        return loops.sliceKitchenAlongLine(p.body.x, p.body.z - 1.4, p.body.x, p.body.z + 1.4, 'scissors', { immediate: false });
      },
      startAxeCleave: () => {
        const p = world.kitchenPieces[0];
        if (!p) return 0;
        return loops.sliceKitchenAlongLine(p.body.x, p.body.z - 1.4, p.body.x, p.body.z + 1.4, 'cleaver', { immediate: false });
      },
      abortTool: () => loops.abortActiveTool(),
      spawnKitchenGridStress: count => {
        while (world.kitchenPieces.length < count) {
          loops.spawnKitchenPiece({ cells: [[0, 0], [1, 0]], colorIdx: world.kitchenPieces.length % C.PALETTE.length });
        }
        return world.kitchenPieces.length;
      },
      useToolCenter: toolId => {
        const p = world.kitchenPieces[0];
        return p ? loops.applyPointTool(toolId, p.body.x, p.body.z) : false;
      },
      cutStage,
      juice,
      loops,
      engine,
      world
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
