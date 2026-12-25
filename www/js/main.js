/* Block Eviscerate Mobile — Main Controller, Touch Routing & Test Hooks
 * Ties together Orthographic 3D Engine, Endless Exact-Cover Cutting Puzzle,
 * Sliding Container -> Kitchen 10-Loop Workshop, Full Theatrical Cutscenes,
 * Procedural WebAudio, and Explicit Orbit Camera Mode.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    RACK_Z_BASE: 2.75,
    RACK_SCALE: 0.48,
    PUZZLE_CAM_Z: 1.55,
    SWIPE_MIN_WORLD: 0.32,
    HOLD_REPEAT_SEC: 0.24,
    CIRCLE_STEP_RAD: 1.05
  };

  function boot() {
    const C = BEM.CONFIG;
    const canvas = document.getElementById('stage-canvas');
    const engine = BEM.Engine3D.createEngine(canvas);

    // Core reactive game world state
    const world = {
      time: 0,
      boardNum: 1,
      boardSizeMode: 4, // 4 | 5 | 6 | 7 | 'shuffle'
      trayN: 4,
      activeStation: 'puzzle', // 'puzzle' | 'kitchen' | 'bowl'
      activeTool: 'hand',
      orbitMode: false,
      activeSauce: null,
      tiltGX: 0,
      tiltGZ: 0,
      nextPuzzleId: 1,
      trayCleared: false,
      firstCutCinemaDone: false,
      puzzlePieces: [],
      conveyorPieces: [],
      containerItems: [],
      kitchenPieces: [],
      bowlItems: [],
      stats: {
        boardsCleared: 0,
        cutsMade: 0,
        kitchenActions: 0,
        dinerServed: 0,
        mosaics: 0
      }
    };

    // UI elements
    const $ = id => document.getElementById(id);
    const ui = {
      boardBadge: $('board-badge'),
      sizeBar: $('size-bar'),
      orbitBtn: $('btn-orbit'),
      resetCamBtn: $('btn-reset-cam'),
      menuBtn: $('btn-menu'),
      toolDock: $('tool-dock'),
      stationActions: $('station-actions'),
      toast: $('toast-banner'),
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

    // Theatrical Cutscene Director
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

    // All 10 Loops Manager
    const loops = BEM.Loops.createLoopsManager(engine, cutscenes, world, {
      onToast: showToast,
      onStateChange: syncHUD,
      onInjectPuzzlePiece(opts) {
        injectHelperPuzzlePiece(opts);
      },
      onSpawnConveyorBlock() {
        spawnConveyorPiece();
      }
    });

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
      const occ = occupiedCells(null);
      return occ.size >= world.trayN * world.trayN;
    }

    function layoutRackPieces() {
      const loose = world.puzzlePieces.filter(p => !p.gridPos && !p.inContainer && !p.gone && !p.onConveyor);
      const count = loose.length;
      if (!count) return;
      const cs = engine.state.trayCellSize;
      const sc = CONFIG.RACK_SCALE;
      const gap = 0.52;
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
        zCur += maxH + 0.55;
      }
    }

    function createPuzzlePieceObj(spec, spawnFromChute = false) {
      const cs = engine.state.trayCellSize;
      const nc = BEM.Puzzle.normCells(spec.cells);
      const poly = BEM.PolyCut.polyominoToPolygon(nc.cells, cs, 0.045);
      const p = {
        id: world.nextPuzzleId++,
        originId: spec.originId || world.nextPuzzleId,
        cells: nc.cells,
        w: nc.w,
        h: nc.h,
        poly,
        colorIdx: spec.colorIdx !== undefined ? spec.colorIdx : (world.nextPuzzleId % C.PALETTE.length),
        sol: spec.sol || null,
        mod: spec.mod || null,
        extrudeH: C.SLAB.depth,
        isCut: !!spec.isCut,
        bandaged: !!spec.bandaged,
        isFranken: !!spec.isFranken,
        mood: spec.mood || 'eager',
        hasFace: true,
        gridPos: null,
        inContainer: false,
        gone: false,
        onConveyor: !!spec.onConveyor,
        userMoved: false,
        homeX: spec.wx || 0,
        homeZ: spec.wz || CONFIG.RACK_Z_BASE,
        wx: spec.wx || 0,
        wy: spawnFromChute ? 2.4 + Math.random() * 1.2 : C.BOARD.surfY,
        wz: spec.wz || CONFIG.RACK_Z_BASE,
        scale: CONFIG.RACK_SCALE,
        vis: null
      };
      p.vis = engine.buildPieceVisual(p);
      return p;
    }

    function injectHelperPuzzlePiece(opts) {
      const p = createPuzzlePieceObj({
        cells: opts.cells,
        colorIdx: opts.colorIdx,
        isFranken: opts.isFranken,
        bandaged: opts.bandaged,
        mood: opts.mood || 'bandaged',
        wx: 1.8,
        wz: CONFIG.RACK_Z_BASE
      }, true);
      p.userMoved = true;
      world.puzzlePieces.push(p);
      syncHUD();
    }

    /* Loop 9: Spawn living block on the moving Conveyor Belt */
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
        wx: -4.1,
        wz: -3.45
      });
      p.wy = 0.24;
      p.scale = 0.65;
      world.puzzlePieces.push(p);
      world.conveyorPieces.push(p);
    }

    /* Load an endless procedurally generated board */
    function startBoard(boardNum, sizeMode, withCutscene = true) {
      // Clean old pieces
      for (const p of world.puzzlePieces) engine.destroyPieceVisual(p.vis);
      world.puzzlePieces.length = 0;
      world.conveyorPieces.length = 0;
      world.boardNum = boardNum;
      world.boardSizeMode = sizeMode;
      world.trayCleared = false;
      world.firstCutCinemaDone = false;
      engine.state.hintGuide = null;

      const gen = BEM.Puzzle.generateEndlessLevel({ boardNum, size: sizeMode });
      world.trayN = gen.n;
      engine.rebuildTrayMesh(gen.n);

      for (const sp of gen.pieces) {
        const p = createPuzzlePieceObj(sp, true);
        world.puzzlePieces.push(p);
      }
      layoutRackPieces();

      world.activeStation = 'puzzle';
      engine.state.containerTargetX = C.STATIONS.containerRailMinX;
      engine.camState.wantX = C.STATIONS.puzzleX;
      engine.camState.wantZ = CONFIG.PUZZLE_CAM_Z;
      engine.camState.wantZoom = 1.0;

      if (withCutscene) {
        cutscenes.playArrival(boardNum);
      } else {
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
      }
      syncHUD();
      saveProgress();
    }

    /* Toss any loose block or cut offcut into the Container (NEVER wasted!) */
    function tossPieceIntoContainer(p) {
      if (!p || p.inContainer || p.gone) return;
      p.gridPos = null;
      p.onConveyor = false;
      p.inContainer = true;
      engine.destroyPieceVisual(p.vis);
      p.vis = null;
      const ci = world.conveyorPieces.indexOf(p);
      if (ci >= 0) world.conveyorPieces.splice(ci, 1);

      world.containerItems.push({
        cells: p.cells,
        poly: BEM.PolyCut.polyominoToPolygon(p.cells, 0.78, 0.04),
        colorIdx: p.colorIdx,
        isCut: p.isCut
      });
      engine.syncContainerVisual(world.containerItems);
      engine.state.containerLidOpen = 1;
      setTimeout(() => { if (!world.trayCleared) engine.state.containerLidOpen = 0; }, 750);
      BEM.Audio.SFX.containerDrop();
      engine.emitParticles(engine.state.containerX, 1.1, 0, C.PALETTE[p.colorIdx % C.PALETTE.length], 10, { speed: 2.5, up: 4.0 });

      // Original game detail: surviving cut twin REMEMBERS and watches in dread!
      for (const other of world.puzzlePieces) {
        if (other !== p && !other.inContainer && other.originId === p.originId) {
          other.mood = 'watch';
        }
      }

      // Check if all leftovers were deposited after tray full -> celebrate & advance!
      const leftovers = world.puzzlePieces.filter(q => !q.gridPos && !q.inContainer && !q.gone && !q.onConveyor);
      if (world.trayCleared && leftovers.length === 0) {
        world.stats.boardsCleared++;
        engine.addTowerTile(world.boardNum);
        showToast(`Board #${world.boardNum} cleared! Slide Container right to cook scraps!`, 'ok');
        setTimeout(() => startBoard(world.boardNum + 1, world.boardSizeMode, true), 900);
      } else {
        showToast(`Tossed into Container (${world.containerItems.length} ready for Kitchen!)`, 'ok');
      }
      syncHUD();
      saveProgress();
    }

    /* Check Tray Completion */
    function checkBoardComplete() {
      if (world.trayCleared || !isTrayFull()) return;
      world.trayCleared = true;
      engine.state.hintGuide = null;
      for (const p of world.puzzlePieces) {
        if (p.gridPos) p.mood = 'cheer';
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

    /* UNLIMITED Main-Board Grid-Seam Slicing (Scissors or Chef Knife) */
    function tryCutPuzzlePieceBySwipe(x1, z1, x2, z2) {
      engine.addBladeSweep(x1, z1, x2, z2, '#ffffff');
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      const dx = x2 - x1, dz = z2 - z1;
      if (Math.hypot(dx, dz) < CONFIG.SWIPE_MIN_WORLD) return false;

      // Pick closest cuttable puzzle piece near swipe midpoint
      let target = null, bestD = Infinity;
      for (const p of world.puzzlePieces) {
        if (p.inContainer || p.gone || (p.w <= 1 && p.h <= 1)) continue;
        const d = Math.hypot(p.wx - mx, p.wz - mz);
        const reach = Math.max(p.w, p.h) * engine.state.trayCellSize * p.scale * 0.85 + 0.45;
        if (d < reach && d < bestD) { bestD = d; target = p; }
      }
      if (!target) return false;

      // Determine vertical vs horizontal seam closest to swipe line!
      const cs = engine.state.trayCellSize * target.scale;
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

      const executeSplit = () => {
        const idx = world.puzzlePieces.indexOf(target);
        if (idx < 0) return;
        world.puzzlePieces.splice(idx, 1);
        engine.destroyPieceVisual(target.vis);
        const ci = world.conveyorPieces.indexOf(target);
        if (ci >= 0) world.conveyorPieces.splice(ci, 1);

        // Neighbors flinch in horror!
        for (const nb of world.puzzlePieces) {
          if (!nb.inContainer && !nb.gridPos) nb.mood = 'shock';
        }

        const dirX = axis === 'v' ? 1 : 0;
        const dirZ = axis === 'h' ? 1 : 0;
        parts.forEach((pt, pi) => {
          const offset = (pt.side === 0 ? -0.42 : 0.42);
          const child = createPuzzlePieceObj({
            originId: target.originId,
            cells: pt.cells,
            colorIdx: target.colorIdx,
            isCut: true,
            mood: pi === 0 ? 'pain' : 'agony',
            wx: target.wx + dirX * offset,
            wz: target.wz + dirZ * offset
          });
          child.userMoved = true;
          child.wy = 0.22;
          world.puzzlePieces.push(child);
        });
        world.stats.cutsMade++;
        engine.state.hintGuide = null;
        syncHUD();
        saveProgress();
      };

      // Full Theatrical Surgical Cut Cutscene!
      target.mood = 'strain';
      const colHex = C.PALETTE[target.colorIdx % C.PALETTE.length];
      cutscenes.playSurgicalCut(target.wx, target.wz, colHex, executeSplit);
      return true;
    }

    /* ---------- Touch & Pointer Routing (Explicit Orbit Toggle!) ---------- */
    const ptr = {
      active: new Map(),
      pinchDist: 0,
      dragPiece: null,
      dragKitchen: null,
      draggingContainer: false,
      swipeStart: null,
      lastXZ: null,
      circleAccum: 0,
      lastAngle: 0,
      holdTimer: 0
    };

    function pickPuzzlePiece(wx, wz) {
      let best = null, bd = Infinity;
      for (let i = world.puzzlePieces.length - 1; i >= 0; i--) {
        const p = world.puzzlePieces[i];
        if (p.inContainer || p.gone) continue;
        const reach = Math.max(p.w, p.h) * engine.state.trayCellSize * p.scale * 0.6 + 0.35;
        const d = Math.hypot(p.wx - wx, p.wz - wz);
        if (d < reach && d < bd) { bd = d; best = p; }
      }
      return best;
    }

    function overContainer(wx, wz) {
      return Math.abs(wx - engine.state.containerX) < 1.35 && Math.abs(wz) < 1.45;
    }

    canvas.addEventListener('pointerdown', e => {
      BEM.Audio.SFX.unlock();
      if (cutscenes.isPlaying()) return;
      canvas.setPointerCapture(e.pointerId);
      ptr.active.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // 2-finger pinch zoom works anytime!
      if (ptr.active.size === 2) {
        const pts = [...ptr.active.values()];
        ptr.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        ptr.dragPiece = null;
        ptr.dragKitchen = null;
        ptr.swipeStart = null;
        return;
      }

      // Explicit Orbit Mode ON -> 1-finger rotates 360° Orthographic Camera!
      if (world.orbitMode || e.button === 2) return;

      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);
      ptr.lastXZ = xz;
      ptr.holdTimer = 0;
      ptr.circleAccum = 0;

      if (world.activeStation === 'bowl') {
        loops.shakeFidgetBowl();
        return;
      }

      if (world.activeStation === 'puzzle') {
        // Slide Container directly by dragging it right!
        if (world.activeTool === 'hand' && overContainer(xz.x, xz.z)) {
          ptr.draggingContainer = true;
          ptr.swipeStart = xz;
          return;
        }
        if (world.activeTool === 'scissors' || world.activeTool === 'knife') {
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
          hit.mood = 'hope';
          BEM.Audio.SFX.pickup();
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
            hit.body.y = 0.65;
            hit.mood = 'shock';
            BEM.Audio.SFX.pickup();
          }
        } else if (t === 'scissors' || t === 'knife' || t === 'cleaver' || t === 'stapler') {
          ptr.swipeStart = xz;
        } else {
          // Immediate tactile hit for tap/hold/circle tools (Hammer, Mincer, Screwdriver, Drill, Wrench, Spring, Torch, Bandage, Grater)
          loops.applyPointTool(t, xz.x, xz.z);
          ptr.swipeStart = xz;
        }
      }
    });

    canvas.addEventListener('pointermove', e => {
      if (!ptr.active.has(e.pointerId)) return;
      const prev = ptr.active.get(e.pointerId);
      const dxPx = e.clientX - prev.x;
      const dyPx = e.clientY - prev.y;
      ptr.active.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Pinch zoom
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

      // Explicit Orbit Camera Rotation (full 360° yaw + pitch tilt!)
      if (world.orbitMode || e.buttons === 2) {
        engine.camState.wantYaw -= dxPx * 0.009;
        engine.camState.wantPitch = Math.max(C.CAMERA.minPitch, Math.min(C.CAMERA.maxPitch, engine.camState.wantPitch + dyPx * 0.007));
        return;
      }

      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);

      if (ptr.draggingContainer && ptr.swipeStart) {
        if (xz.x - ptr.swipeStart.x > 1.1) {
          ptr.draggingContainer = false;
          ptr.swipeStart = null;
          loops.slideToKitchen();
        }
        return;
      }

      if (ptr.dragPiece) {
        ptr.dragPiece.wx = xz.x;
        ptr.dragPiece.wz = xz.z;
        ptr.dragPiece.wy = 0.65;
        engine.state.containerLidOpen = overContainer(xz.x, xz.z) ? 1 : (world.trayCleared ? 1 : 0);
        return;
      }

      if (ptr.dragKitchen) {
        ptr.dragKitchen.body.x = xz.x;
        ptr.dragKitchen.body.z = xz.z;
        ptr.dragKitchen.body.vx = (xz.x - (ptr.lastXZ ? ptr.lastXZ.x : xz.x)) * 18;
        ptr.dragKitchen.body.vz = (xz.z - (ptr.lastXZ ? ptr.lastXZ.z : xz.z)) * 18;
        ptr.lastXZ = xz;
        return;
      }

      // Continuous gestures in Kitchen (Grater scrub, Torch sweep, Screwdriver/Wrench circle)
      if (world.activeStation === 'kitchen' && ptr.swipeStart) {
        const t = world.activeTool;
        if (t === 'grater' || t === 'torch' || t === 'drill') {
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
      const xz = engine.screenToBoardXZ(e.clientX, e.clientY, 0.14);

      if (ptr.draggingContainer) {
        ptr.draggingContainer = false;
        ptr.swipeStart = null;
        return;
      }

      if (ptr.dragPiece) {
        const p = ptr.dragPiece;
        ptr.dragPiece = null;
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
          p.mood = p.bandaged ? 'bandaged' : 'proud';
          engine.state.hintGuide = null;
          BEM.Audio.SFX.pianoPlace();
          checkBoardComplete();
        } else {
          p.wy = C.BOARD.surfY;
          p.scale = CONFIG.RACK_SCALE;
          p.mood = p.isCut ? 'beg' : 'eager';
        }
        syncHUD();
        return;
      }

      if (ptr.dragKitchen) {
        ptr.dragKitchen.body.dragging = false;
        ptr.dragKitchen.mood = 'scared';
        ptr.dragKitchen = null;
        return;
      }

      if (ptr.swipeStart) {
        const s = ptr.swipeStart;
        ptr.swipeStart = null;
        if (world.activeStation === 'puzzle' && (world.activeTool === 'scissors' || world.activeTool === 'knife')) {
          tryCutPuzzlePieceBySwipe(s.x, s.z, xz.x, xz.z);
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

    // Accelerometer / DeviceOrientation tilt for Loop 10 Fidget Bowl!
    if (global.addEventListener) {
      global.addEventListener('deviceorientation', ev => {
        if (world.activeStation !== 'bowl') return;
        world.tiltGX = Math.max(-1, Math.min(1, (ev.gamma || 0) / 35));
        world.tiltGZ = Math.max(-1, Math.min(1, ((ev.beta || 45) - 45) / 35));
      });
      global.addEventListener('keydown', e => {
        if (e.key === 'Escape' && cutscenes.isPlaying()) cutscenes.skip();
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
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `tool-pill ${world.activeTool === tool.id ? 'active' : ''}`;
        btn.innerHTML = `<span class="t-ico">${tool.icon}</span><span class="t-name">${tool.name}</span><span class="t-gest">${tool.gesture}</span>`;
        btn.title = tool.desc;
        btn.addEventListener('click', () => {
          BEM.Audio.SFX.unlock();
          world.activeTool = tool.id;
          if (world.orbitMode) {
            world.orbitMode = false;
            syncHUD();
          } else {
            renderToolsDock();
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
        b.addEventListener('click', () => { BEM.Audio.SFX.unlock(); onClick(); });
        ui.stationActions.appendChild(b);
      };

      if (world.activeStation === 'puzzle') {
        addBtn(engine.state.conveyorOn ? '⚙️ Belt: ON' : '⚙️ Belt: OFF', 'act-belt', () => loops.toggleConveyor());
        addBtn('💡 Hint', 'act-hint', () => {
          const h = BEM.Puzzle.findLiveHint(world.trayN, world.puzzlePieces);
          if (h.kind === 'place' && h.piece) {
            engine.state.hintGuide = { kind: 'place', cells: h.piece.cells, pos: h.pos };
            showToast('Hint: Drop the highlighted piece into the glowing green zone!', 'ok');
          } else if (h.kind === 'cut' && h.piece) {
            engine.state.hintGuide = { kind: 'cut', wx: h.piece.wx, wz: h.piece.wz, axis: h.seam.axis, len: 1.8 };
            world.activeTool = 'scissors';
            renderToolsDock();
            showToast('Hint: Slice across the glowing red seam!', 'ok');
          } else if (h.kind === 'remove') {
            showToast('Hint: Pull one misplaced piece off the tray first!', 'info');
          } else {
            showToast('Hint: Unlimited cuts! Slice any block to fit remaining cells!', 'info');
          }
        });
        addBtn('🎲 New Board', 'act-new', () => startBoard(world.boardNum + 1, world.boardSizeMode, true));
        addBtn(
          `📦 Container (${world.containerItems.length}) → Kitchen`,
          'act-kitchen',
          () => loops.slideToKitchen(),
          !pre.kitchen.ready
        );
      } else if (world.activeStation === 'kitchen') {
        addBtn('← Tray', 'act-back', () => loops.slideToPuzzle());
        addBtn(`🧬 Mold (${engine.state.diceCubes.length})`, 'act-mold', () => toggleSheet('mold'), !pre.mold.ready);
        addBtn('🔔 Diner Bell', 'act-diner', () => loops.ringDinerBell(), !pre.diner.ready);
        addBtn('🧃 Sauce', 'act-sauce', () => toggleSheet('sauce'), !pre.distill.ready);
        addBtn('🗜️ Press', 'act-press', () => loops.pullHydraulicLever(), !pre.hydraulic.ready);
        if (world.kitchenPieces.some(p => p.bandaged)) {
          addBtn('🩹 Send Helper → Tray', 'act-mercy', () => loops.sendHealedToTray());
        }
        addBtn('🫧 Bowl →', 'act-bowl', () => loops.openFidgetBowl(), !pre.bowl.ready);
      } else if (world.activeStation === 'bowl') {
        addBtn('← Kitchen', 'act-back', () => {
          world.activeStation = 'kitchen';
          engine.camState.wantX = C.STATIONS.kitchenX;
          engine.camState.wantZoom = 0.96;
          syncHUD();
        });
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
      renderToolsDock();
      renderStationActions();
      renderLoopsModalList();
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

    // Bind static buttons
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
        engine.camState.wantZoom = world.activeStation === 'kitchen' ? 0.96 : 1.0;
        engine.camState.wantX = world.activeStation === 'puzzle' ? C.STATIONS.puzzleX : world.activeStation === 'kitchen' ? C.STATIONS.kitchenX : C.STATIONS.bowlX;
        engine.camState.wantZ = world.activeStation === 'puzzle' ? 0.35 : 0.2;
      });
    }
    if (ui.cinemaSkip) ui.cinemaSkip.addEventListener('click', () => cutscenes.skip());
    if (ui.menuBtn) ui.menuBtn.addEventListener('click', () => { renderLoopsModalList(); ui.modal.classList.add('open'); });
    if (ui.modalClose) ui.modalClose.addEventListener('click', () => ui.modal.classList.remove('open'));
    if (ui.toggleSound) ui.toggleSound.addEventListener('change', e => { BEM.Audio.CONFIG.SOUND_ENABLED = e.target.checked; });
    if (ui.toggleHaptics) ui.toggleHaptics.addEventListener('change', e => { BEM.Audio.CONFIG.HAPTICS_ENABLED = e.target.checked; });
    if (ui.toggleCinema) ui.toggleCinema.addEventListener('change', e => { C.CUTSCENES.enabled = e.target.checked; });

    // Populate Mold & Sauce quick-pick sheets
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

    // Manual-only In-App GitHub Updater Button (Zero background traffic!)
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

    /* ---------- Local Offline Persistence ---------- */
    function saveProgress() {
      try {
        localStorage.setItem(C.SAVE_KEY, JSON.stringify({
          boardNum: world.boardNum,
          boardSizeMode: world.boardSizeMode,
          stats: world.stats,
          containerItems: world.containerItems.slice(-16)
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
        if (Array.isArray(d.containerItems)) {
          world.containerItems = d.containerItems;
          engine.syncContainerVisual(world.containerItems);
        }
      } catch (e) {}
    }

    /* ---------- Main 60 FPS Simulation & Render Loop ---------- */
    function stepFrame(dt) {
      const timeScale = cutscenes.update(dt);
      const sdt = dt * timeScale;
      world.time += sdt;

      // Animate puzzle pieces (chute fall, breath bob, conveyor ride, living faces)
      for (let i = world.puzzlePieces.length - 1; i >= 0; i--) {
        const p = world.puzzlePieces[i];
        if (p.inContainer || p.gone) continue;
        if (p.onConveyor) {
          p.wx += BEM.Loops.CONFIG.CONVEYOR_SPEED * sdt;
          if (p.wx > 4.2) {
            tossPieceIntoContainer(p);
            continue;
          }
        }
        if (p !== ptr.dragPiece) {
          const targetY = p.onConveyor ? 0.24 : C.BOARD.surfY;
          p.wy += (targetY - p.wy) * Math.min(1, sdt * 10);
        }
        const breath = 1 + Math.sin(world.time * 3.1 + p.id * 1.3) * 0.025;
        if (p.vis && p.vis.group) {
          p.vis.group.position.set(p.wx, p.wy, p.wz);
          p.vis.group.scale.set(p.scale, p.scale * breath, p.scale);
          if (p.vis.shadow) {
            p.vis.shadow.position.set(p.wx, 0.015, p.wz);
            p.vis.shadow.scale.setScalar(p.scale * Math.max(0.55, 1 - p.wy * 0.14));
          }
          const blink = Math.sin(world.time * 2.2 + p.id * 2.3) > 0.965;
          engine.updatePieceFace(p.vis, p.mood, blink, Math.sin(world.time + p.id) * 0.35, 0, p.bandaged);
        }
      }

      loops.update(dt, timeScale);
      engine.stepAndRender(dt, world);
    }

    let lastTs = performance.now();
    function rafLoop(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      stepFrame(dt);
      requestAnimationFrame(rafLoop);
    }

    // Boot offline service worker safely (local assets only, zero remote calls)
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    loadProgress();
    startBoard(world.boardNum, world.boardSizeMode, true);
    requestAnimationFrame(rafLoop);

    // Optional deterministic URL inspection hook (zero external network impact)
    try {
      const sp = new URLSearchParams(location.search);
      const demo = sp.get('inspect');
      if (demo === 'puzzle') {
        cutscenes.skip();
        stepFrame(0.05);
      } else if (demo === 'kitchen') {
        cutscenes.skip();
        const loose = world.puzzlePieces.filter(q => !q.inContainer).slice(0, 3);
        loose.forEach(q => tossPieceIntoContainer(q));
        loops.slideToKitchen();
        cutscenes.skip();
        for (let i = 0; i < 25; i++) stepFrame(1 / 30);
        const kx = C.STATIONS.kitchenX;
        loops.sliceKitchenAlongLine(kx - 2.6, -1.5, kx + 2.6, 1.5, 'knife');
        if (world.kitchenPieces[0]) loops.applyPointTool('hammer', world.kitchenPieces[0].body.x, world.kitchenPieces[0].body.z);
        if (world.kitchenPieces[1]) loops.applyPointTool('screwdriver', world.kitchenPieces[1].body.x, world.kitchenPieces[1].body.z);
        if (world.kitchenPieces[2]) loops.applyPointTool('mincer', world.kitchenPieces[2].body.x, world.kitchenPieces[2].body.z);
        for (let i = 0; i < 18; i++) stepFrame(1 / 30);
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = engine.camState.wantZoom;
        stepFrame(1 / 30);
      } else if (demo === 'bowl') {
        cutscenes.skip();
        world.puzzlePieces.slice(0, 3).forEach(q => tossPieceIntoContainer(q));
        loops.openFidgetBowl();
        loops.shakeFidgetBowl();
        engine.camState.targetX = engine.camState.wantX;
        engine.camState.targetZ = engine.camState.wantZ;
        engine.camState.zoom = engine.camState.wantZoom;
        for (let i = 0; i < 20; i++) stepFrame(1 / 30);
      } else if (demo === 'modal') {
        cutscenes.skip();
        if (world.puzzlePieces[0]) tossPieceIntoContainer(world.puzzlePieces[0]);
        renderLoopsModalList();
        if (ui.modal) ui.modal.classList.add('open');
        stepFrame(1 / 30);
      }
    } catch (e) { console.error('inspect error:', e); }

    // Deterministic verification hooks (GEMINI.md Part 9.3)
    global.__bem = {
      state: () => ({
        webglOk: engine.webglOk,
        drawCalls: engine.state.drawCalls,
        station: world.activeStation,
        boardNum: world.boardNum,
        trayN: world.trayN,
        tool: world.activeTool,
        orbitMode: world.orbitMode,
        puzzleCount: world.puzzlePieces.filter(p => !p.inContainer).length,
        containerCount: world.containerItems.length,
        kitchenCount: world.kitchenPieces.length,
        diceCount: engine.state.diceCubes.length,
        eyesCount: engine.state.looseEyes.length,
        bowlCount: world.bowlItems.length,
        mosaics: world.stats.mosaics,
        cutscene: cutscenes.isPlaying() ? cutscenes.current().id : null,
        preconditions: loops.checkPreconditions()
      }),
      seek(sec) {
        const steps = Math.max(1, Math.round(sec * 30));
        for (let i = 0; i < steps; i++) stepFrame(1 / 30);
      },
      skipCutscene: () => cutscenes.skip(),
      setTool: id => { world.activeTool = id; syncHUD(); },
      setOrbit: v => { world.orbitMode = !!v; syncHUD(); },
      tossFirst: () => {
        const p = world.puzzlePieces.find(q => !q.inContainer);
        if (p) tossPieceIntoContainer(p);
      },
      slideToKitchen: () => loops.slideToKitchen(),
      slideToPuzzle: () => loops.slideToPuzzle(),
      openBowl: () => loops.openFidgetBowl(),
      sliceCenter: (toolId = 'knife') => {
        const kx = C.STATIONS.kitchenX;
        return loops.sliceKitchenAlongLine(kx - 2.4, -1.6, kx + 2.4, 1.6, toolId);
      },
      useToolCenter: toolId => {
        const p = world.kitchenPieces[0];
        return p ? loops.applyPointTool(toolId, p.body.x, p.body.z) : false;
      },
      loops,
      engine,
      world
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
