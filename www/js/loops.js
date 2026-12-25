/* Block Eviscerate Mobile — All 10 Zero-Progression Branch Loops & 14 Kitchen Tools
 * Enforces strictly physical preconditions (no XP/level locks!).
 * Connects Main Cutting Puzzle <-> Sliding Container <-> Kitchen Stations <-> Fidget Bowl.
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

    function notify(msg, tone = 'info') {
      if (callbacks.onToast) callbacks.onToast(msg, tone);
    }
    function refreshUI() {
      if (callbacks.onStateChange) callbacks.onStateChange();
    }

    /* Logical Physical Preconditions (Zero Progression Locks!) */
    function checkPreconditions() {
      const cont = world.containerItems.length;
      const kp = world.kitchenPieces.length;
      const cubes = engine.state.diceCubes.length;
      const eyes = engine.state.looseEyes.length;
      const smashed = world.kitchenPieces.filter(p => p.body.heightScale < 0.78).length;
      const hurt = world.kitchenPieces.filter(p => p.isCut || p.unscrewed || p.cookLevel > 0.15 || p.body.heightScale < 0.85).length;

      return {
        kitchen:   { ready: cont > 0 || kp > 0 || cubes > 0, reason: 'Toss at least 1 block or offcut into the Container first!' },
        mold:      { ready: cubes >= 2 || smashed >= 1,      reason: 'Mince or hammer-smash blocks in the Kitchen to make pulp first!' },
        diner:     { ready: kp > 0 || cubes > 0,             reason: 'Prepare at least 1 sliced, minced, or cooked block in Kitchen first!' },
        hardware:  { ready: kp > 0,                          reason: 'Slide a block into the Kitchen first to unscrew, drill, or staple it!' },
        distill:   { ready: kp > 0 || cubes > 0,             reason: 'Have scraps or blocks on the Kitchen board to blend into sauce!' },
        griddle:   { ready: kp > 0,                          reason: 'Bring a block onto the Kitchen board to sear or blowtorch!' },
        hydraulic: { ready: kp + (cubes >= 4 ? 1 : 0) >= 2,  reason: 'Place 2+ blocks or scraps in the Kitchen before crushing!' },
        mercy:     { ready: hurt > 0,                        reason: 'Slice, smash, or unscrew a block first before patching it up!' },
        conveyor:  { ready: true,                            reason: 'Always ready!' },
        bowl:      { ready: cont + kp + cubes + eyes > 0,    reason: 'Collect tossed blocks, minced cubes, or unscrewed eyes first!' }
      };
    }

    /* Spawn a 3D Kitchen Physics Piece from a 2D polygon */
    function spawnKitchenPiece(opts) {
      if (world.kitchenPieces.length >= CONFIG.MAX_KITCHEN_PIECES) {
        const oldest = world.kitchenPieces.shift();
        engine.destroyPieceVisual(oldest.vis);
      }
      const kx = C.STATIONS.kitchenX;
      const poly = opts.poly || BEM.PolyCut.polyominoToPolygon(opts.cells || [[0, 0], [1, 0], [0, 1]], 0.78);
      const b = BEM.PolyCut.polygonBounds(poly);
      const radius = Math.max(0.32, Math.hypot(b.w, b.h) * 0.42);
      const body = BEM.Physics3D.createBody({
        x: opts.x !== undefined ? opts.x : kx + (Math.random() - 0.5) * 3.4,
        y: opts.y !== undefined ? opts.y : 1.1,
        z: opts.z !== undefined ? opts.z : (Math.random() - 0.5) * 2.2,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        vz: opts.vz || 0,
        rotY: opts.rotY || (Math.random() - 0.5) * 0.6,
        radius,
        heightScale: opts.heightScale || 1.0,
        footprintScale: opts.footprintScale || 1.0,
        hasSpringLegs: !!opts.hasSpringLegs
      });
      const piece = {
        id: nextKitchenId++,
        poly,
        cells: opts.cells || null,
        colorIdx: opts.colorIdx !== undefined ? opts.colorIdx : 0,
        extrudeH: opts.extrudeH || C.SLAB.depth,
        isCut: !!opts.isCut,
        cookLevel: opts.cookLevel || 0,
        mood: opts.mood || (opts.isCut ? 'beg' : 'scared'),
        hasFace: opts.hasFace !== false,
        bandaged: !!opts.bandaged,
        unscrewed: !!opts.unscrewed,
        stapled: !!opts.stapled,
        hasSpringLegs: !!opts.hasSpringLegs,
        drillHoles: opts.drillHoles ? opts.drillHoles.slice() : [],
        body,
        wx: body.x,
        wy: body.y,
        wz: body.z,
        vis: null
      };
      piece.vis = engine.buildPieceVisual(piece);
      world.kitchenPieces.push(piece);
      return piece;
    }

    function rebuildKitchenPieceMesh(p) {
      engine.destroyPieceVisual(p.vis);
      p.vis = engine.buildPieceVisual(p);
    }

    /* Loop 1: Dump Container onto Kitchen Butcher Board when sliding right */
    function dumpContainerToKitchen() {
      if (!world.containerItems.length) return;
      const kx = C.STATIONS.kitchenX;
      while (world.containerItems.length) {
        const it = world.containerItems.shift();
        const poly = it.poly || BEM.PolyCut.polyominoToPolygon(it.cells || [[0, 0], [1, 0]], 0.78);
        const p = spawnKitchenPiece({
          poly,
          cells: it.cells,
          colorIdx: it.colorIdx,
          isCut: it.isCut,
          mood: it.isCut ? 'beg' : 'scared',
          x: kx - 2.2 + Math.random() * 4.4,
          y: 1.4 + Math.random() * 0.9,
          z: -1.2 + Math.random() * 2.4,
          vx: 1.5 + Math.random() * 2.2,
          vz: (Math.random() - 0.5) * 2.6
        });
        p.body.angY = (Math.random() - 0.5) * 6;
      }
      engine.syncContainerVisual(world.containerItems);
      BEM.Audio.SFX.containerDrop();
      refreshUI();
    }

    function slideToKitchen() {
      const pre = checkPreconditions().kitchen;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        engine.camState.shake = 0.22;
        notify(pre.reason, 'warn');
        return false;
      }
      world.activeStation = 'kitchen';
      cutscenes.playContainerRailRide(true, () => {
        dumpContainerToKitchen();
      }, () => {
        refreshUI();
      });
      return true;
    }

    function slideToPuzzle() {
      world.activeStation = 'puzzle';
      cutscenes.playContainerRailRide(false, null, () => {
        refreshUI();
      });
      return true;
    }

    /* Freeform Arbitrary-Angle 2D-to-3D Polygon Slice on Kitchen Board (Scissors, Knife, Cleaver) */
    function sliceKitchenAlongLine(x1, z1, x2, z2, toolId) {
      const isCleaver = toolId === 'cleaver';
      const isScissors = toolId === 'scissors';
      engine.addBladeSweep(x1, z1, x2, z2, isCleaver ? '#ff9a3c' : '#ffffff');

      const lx = x2 - x1, lz = z2 - z1;
      const len = Math.hypot(lx, lz);
      if (len < 0.25) return 0;
      // Unit normal perpendicular to cut line
      const nx = -lz / len, nz = lx / len;

      let hits = 0;
      const snapshot = world.kitchenPieces.slice();
      for (const p of snapshot) {
        // Transform line into piece local 2D space (accounting for rotY & footprintScale!)
        const rot = p.body.rotY;
        const sc = p.body.footprintScale;
        const cs = Math.cos(-rot), sn = Math.sin(-rot);
        const toLocal = (wx, wz) => {
          const dx = (wx - p.body.x) / sc, dz = (wz - p.body.z) / sc;
          return [dx * cs - dz * sn, dx * sn + dz * cs];
        };
        const a = toLocal(x1, z1), b = toLocal(x2, z2);
        const res = BEM.PolyCut.splitPolygonByLine(p.poly, a[0], a[1], b[0], b[1]);
        if (!res.left.length || !res.right.length) continue;

        hits++;
        // Remove parent piece and spawn extruded 3D halves with opposite impulses!
        const idx = world.kitchenPieces.indexOf(p);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
        engine.destroyPieceVisual(p.vis);

        const colHex = C.PALETTE[p.colorIdx % C.PALETTE.length];
        engine.addBoardStain(p.body.x, p.body.z, colHex, isCleaver ? 0.65 : 0.42);
        engine.emitParticles(p.body.x, 0.45, p.body.z, '#b82532', isCleaver ? 22 : 13, { speed: isCleaver ? 5.6 : 4.2, up: 5.2 });
        engine.emitParticles(p.body.x, 0.55, p.body.z, '#c8f0ff', 7, { speed: 3.4, up: 4.6 });

        const csF = Math.cos(rot), snF = Math.sin(rot);
        const spawnGroup = (polys, sideDir) => {
          for (const sub of polys) {
            const rec = BEM.PolyCut.recenterPolygon(sub);
            const wx = p.body.x + (rec.centroid[0] * csF - rec.centroid[1] * snF) * sc;
            const wz = p.body.z + (rec.centroid[0] * snF + rec.centroid[1] * csF) * sc;
            const child = spawnKitchenPiece({
              poly: rec.poly,
              colorIdx: p.colorIdx,
              extrudeH: p.extrudeH,
              isCut: true,
              cookLevel: p.cookLevel,
              mood: sideDir > 0 ? 'agony' : 'rolled',
              hasFace: Math.abs(BEM.PolyCut.signedArea(rec.poly)) > 0.22,
              unscrewed: p.unscrewed,
              heightScale: p.body.heightScale,
              footprintScale: p.body.footprintScale,
              hasSpringLegs: p.hasSpringLegs,
              x: wx,
              y: Math.max(0.08, p.body.y),
              z: wz,
              rotY: rot
            });
            BEM.Physics3D.applySliceImpulse(
              child.body,
              nx * sideDir,
              nz * sideDir,
              isCleaver ? BEM.Physics3D.CONFIG.CLEAVER_IMPULSE : BEM.Physics3D.CONFIG.SLICE_IMPULSE
            );
          }
        };
        spawnGroup(res.left, 1);
        spawnGroup(res.right, -1);
      }

      if (hits > 0) {
        if (isCleaver) BEM.Audio.SFX.cleaverChop();
        else if (isScissors) BEM.Audio.SFX.scissorSnip();
        else BEM.Audio.SFX.knifeSlash();
        engine.camState.shake = Math.max(engine.camState.shake, isCleaver ? 0.42 : 0.2);
        world.stats.kitchenActions += hits;
        refreshUI();
      }
      return hits;
    }

    /* Stapler Tool (Loop 4): Swipe across 2 pieces to bolt them into a freak hybrid! */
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
        for (const [px, pz] of p.poly) {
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
        mood: 'franken',
        x: midX + rec.centroid[0],
        y: 0.35,
        z: midZ + rec.centroid[1],
        vy: 3.2
      });
      BEM.Audio.SFX.stapleClunk();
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

    /* Apply tap / hold / circle / scrub Kitchen Tools (Mincer, Grater, Hammer, Screwdriver, Drill, Wrench, Spring, Torch, Bandage) */
    function applyPointTool(toolId, wx, wz) {
      const p = pickKitchenPieceAt(wx, wz);
      if (!p) return false;
      const colHex = C.PALETTE[p.colorIdx % C.PALETTE.length];

      if (toolId === 'mincer' || toolId === 'grater') {
        const step = toolId === 'grater' ? 0.26 : 0.34;
        const chunks = BEM.PolyCut.dicePolygon(p.poly, step, toolId === 'grater' ? 24 : 18);
        const cs = Math.cos(p.body.rotY), sn = Math.sin(p.body.rotY), sc = p.body.footprintScale;
        const idx = world.kitchenPieces.indexOf(p);
        if (idx >= 0) world.kitchenPieces.splice(idx, 1);
        engine.destroyPieceVisual(p.vis);

        for (const ch of chunks) {
          if (engine.state.diceCubes.length >= C.PHYSICS.maxDiceCubes) engine.state.diceCubes.shift();
          const cx = p.body.x + (ch.cx * cs - ch.cy * sn) * sc;
          const cz = p.body.z + (ch.cx * sn + ch.cy * cs) * sc;
          engine.state.diceCubes.push({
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
        BEM.Audio.SFX.minceChop();
        engine.addBoardStain(p.body.x, p.body.z, colHex, 0.68);
        engine.emitParticles(p.body.x, 0.5, p.body.z, '#b82532', 20, { speed: 5, up: 5.5 });
        engine.camState.shake = 0.28;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'hammer') {
        // Crispy seared pieces SHATTER into crunchy shards!
        if (p.cookLevel >= 0.72) {
          return applyPointTool('mincer', wx, wz);
        }
        BEM.Physics3D.applyHammerSmash(p.body);
        p.mood = 'dizzy';
        p.isCut = true;
        BEM.Audio.SFX.hammerSmash();
        engine.addBoardStain(p.body.x, p.body.z, colHex, 0.6);
        engine.emitParticles(p.body.x, 0.35, p.body.z, colHex, 18, { speed: 5.8, up: 4.5 });
        engine.emitParticles(p.body.x, 0.45, p.body.z, '#b82532', 12, { speed: 4.6, up: 4.2 });
        engine.camState.shake = 0.46;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'screwdriver') {
        if (!p.unscrewed) {
          p.unscrewed = true;
          p.mood = 'unscrewed';
          // Pop TWO living eyeballs off the block!
          for (const side of [-1, 1]) {
            if (engine.state.looseEyes.length >= 32) engine.state.looseEyes.shift();
            engine.state.looseEyes.push({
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
          BEM.Audio.SFX.screwdriver();
          engine.emitParticles(p.body.x, 0.6, p.body.z, '#ffe169', 14, { speed: 4.2, up: 5.0 });
          notify('Unscrewed its living eyes right off!', 'ok');
          world.stats.kitchenActions++;
          refreshUI();
          return true;
        }
        p.body.angY += 9.5;
        BEM.Audio.SFX.screwdriver();
        return true;
      }

      if (toolId === 'drill') {
        if (p.drillHoles.length < 6) {
          p.drillHoles.push([(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5]);
          p.isCut = true;
          p.mood = 'agony';
          rebuildKitchenPieceMesh(p);
        }
        p.body.angY += 12;
        BEM.Audio.SFX.drillWhir();
        engine.emitParticles(p.body.x, 0.55, p.body.z, '#b82532', 14, { speed: 5.2, up: 6.0 });
        engine.emitParticles(p.body.x, 0.6, p.body.z, '#d9e4ec', 8, { speed: 2.0, up: 3.2, floatUp: true });
        engine.camState.shake = 0.22;
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'wrench') {
        // Twist & stretch geometry plastically!
        p.poly = BEM.PolyCut.scalePolygon(p.poly, 1.15, 0.88);
        p.mood = 'strain';
        p.body.angY -= 8.5;
        rebuildKitchenPieceMesh(p);
        BEM.Audio.SFX.stapleClunk();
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
        BEM.Audio.SFX.springBoing();
        notify('Spring legs attached! Catch it if you can!', 'ok');
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'torch') {
        p.cookLevel = Math.min(1, p.cookLevel + 0.36);
        p.mood = 'seared';
        p.body.footprintScale = Math.max(0.76, p.body.footprintScale * 0.94);
        engine.state.griddleHeat = Math.min(1, engine.state.griddleHeat + 0.25);
        engine.addBoardStain(p.body.x, p.body.z, '#28120a', 0.48, true);
        engine.emitParticles(p.body.x, 0.55, p.body.z, '#ff8822', 14, { speed: 2.4, up: 4.0, floatUp: true });
        engine.emitParticles(p.body.x, 0.75, p.body.z, '#cccccc', 10, { speed: 1.8, up: 3.5, floatUp: true });
        BEM.Audio.SFX.torchSizzle();
        if (p.cookLevel >= 0.72) {
          rebuildKitchenPieceMesh(p);
          notify('Seared crispy! Tap with Hammer to shatter!', 'ok');
        }
        world.stats.kitchenActions++;
        refreshUI();
        return true;
      }

      if (toolId === 'bandage') {
        if (!p.isCut && !p.unscrewed && p.cookLevel < 0.15 && p.body.heightScale >= 0.85) {
          notify('This block is not hurt yet — slice or smash one first!', 'info');
          return false;
        }
        cutscenes.playMercyRevival(p.body.x, p.body.z, () => {
          p.bandaged = true;
          p.unscrewed = false;
          p.cookLevel = 0;
          p.isCut = false;
          p.mood = 'bandaged';
          p.body.heightScale = 1.0;
          p.body.footprintScale = 1.0;
          p.mercyFlex = true;
          rebuildKitchenPieceMesh(p);
        }, () => {
          notify('Healed! Tap "Send Helper to Tray" to use its Mercy Flex!', 'ok');
          refreshUI();
        });
        return true;
      }

      return false;
    }

    /* Loop 2: Mincer & Mold Press -> Cast Custom Franken-Block back to Main Board! */
    function castMoldBlock(moldId) {
      const pre = checkPreconditions().mold;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const mold = C.MOLDS.find(m => m.id === moldId) || C.MOLDS[0];
      cutscenes.playMoldCast(mold.name, () => {
        // Consume minced cubes or 1 smashed block
        let colorIdx = 0;
        if (engine.state.diceCubes.length >= 2) {
          const take = Math.min(6, engine.state.diceCubes.length);
          colorIdx = engine.state.diceCubes[engine.state.diceCubes.length - 1].colorIdx || 0;
          engine.state.diceCubes.splice(engine.state.diceCubes.length - take, take);
        } else {
          const si = world.kitchenPieces.findIndex(p => p.body.heightScale < 0.78);
          if (si >= 0) {
            colorIdx = world.kitchenPieces[si].colorIdx;
            engine.destroyPieceVisual(world.kitchenPieces[si].vis);
            world.kitchenPieces.splice(si, 1);
          }
        }
        world.activeStation = 'puzzle';
        if (callbacks.onInjectPuzzlePiece) {
          callbacks.onInjectPuzzlePiece({ cells: mold.cells, colorIdx, isFranken: true, mood: 'franken' });
        }
      }, () => {
        notify(`Cast ${mold.name} Franken-Block onto your Puzzle Board!`, 'ok');
        refreshUI();
      });
      return true;
    }

    /* Loop 8 helper: Send a Healed Mercy block back to Puzzle Board as a flexible 1x1 or 2x1 helper */
    function sendHealedToTray() {
      const idx = world.kitchenPieces.findIndex(p => p.bandaged);
      if (idx < 0) {
        BEM.Audio.SFX.bumpLocked();
        notify('Patch up a hurt block with the Bandage tool first!', 'warn');
        return false;
      }
      const p = world.kitchenPieces.splice(idx, 1)[0];
      engine.destroyPieceVisual(p.vis);
      world.activeStation = 'puzzle';
      cutscenes.playContainerRailRide(false, () => {
        if (callbacks.onInjectPuzzlePiece) {
          callbacks.onInjectPuzzlePiece({ cells: [[0, 0]], colorIdx: p.colorIdx, bandaged: true, mood: 'bandaged' });
        }
      }, () => {
        notify('Healed buddy hopped back as a cheerful 1x1 Flex Plug!', 'ok');
        refreshUI();
      });
      return true;
    }

    /* Loop 3: Crazy Diner Window -> Giant Critic Rates Your Mangled Dish! */
    function ringDinerBell() {
      const pre = checkPreconditions().diner;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const kp = world.kitchenPieces;
      const cubes = engine.state.diceCubes.length;
      const seared = kp.some(p => p.cookLevel >= 0.5);
      const unscrewed = kp.some(p => p.unscrewed);
      const stapled = kp.some(p => p.stapled);
      const flat = kp.some(p => p.body.heightScale < 0.72);
      const adjectives = [];
      if (seared) adjectives.push('Char-Seared');
      if (unscrewed) adjectives.push('Eyeless');
      if (stapled) adjectives.push('Stapled');
      if (flat) adjectives.push('Hammer-Flat');
      if (cubes >= 4) adjectives.push('Minced');
      if (!adjectives.length) adjectives.push('Fresh-Sliced');
      const dishName = `${adjectives.slice(0, 2).join(' ')} Jelly Tartare`;
      const verdicts = [
        { mood: 'cheer',  text: '"10/10! It is STILL wiggling on the fork!"' },
        { mood: 'shock',  text: '"WAIT—did you unscrew its eyes?! Brilliant!"' },
        { mood: 'sparkle', text: '"Exquisite crunch! Here is a mystery block!"' },
        { mood: 'agony',  text: '"TOO SPICY! Wait... I love it! Five stars!"' }
      ];
      const pick = verdicts[(kp.length + cubes + world.stats.dinerServed) % verdicts.length];

      cutscenes.playDinerCritic(dishName, pick.text, pick.mood, () => {
        // Critic consumes 1 dish piece and drops a weird bonus block onto the board!
        if (kp.length) {
          const eaten = kp.pop();
          engine.destroyPieceVisual(eaten.vis);
        } else if (engine.state.diceCubes.length) {
          engine.state.diceCubes.splice(0, Math.min(6, engine.state.diceCubes.length));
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

    /* Loop 5: Splat & Juice Distillery -> Blend into Physics Sauce! */
    function blendSauce(sauceId) {
      const pre = checkPreconditions().distill;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const sauce = C.SAUCES[sauceId] || C.SAUCES.bounce;
      if (engine.state.diceCubes.length >= 2) {
        engine.state.diceCubes.splice(0, Math.min(4, engine.state.diceCubes.length));
      } else if (world.kitchenPieces.length) {
        const rem = world.kitchenPieces.pop();
        engine.destroyPieceVisual(rem.vis);
      }
      world.activeSauce = sauce.id;
      engine.state.blenderColor = sauce.color;
      engine.state.blenderFill = 0.9;
      BEM.Audio.SFX.blenderSpin();
      engine.emitParticles(C.STATIONS.kitchenX - 0.8, 1.35, -3.05, sauce.color, 24, { speed: 4.4, up: 5.8 });
      notify(`Blended ${sauce.name}! ${sauce.desc}`, 'ok');
      refreshUI();
      return true;
    }

    /* Loop 7: Hydraulic Compactor -> Crush 2+ pieces into Trophy Wall Mosaic! */
    function pullHydraulicLever() {
      const pre = checkPreconditions().hydraulic;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      cutscenes.playHydraulicCrush(() => {
        const colors = [];
        while (colors.length < 4 && world.kitchenPieces.length) {
          const p = world.kitchenPieces.pop();
          colors.push(p.colorIdx);
          engine.destroyPieceVisual(p.vis);
        }
        while (colors.length < 4 && engine.state.diceCubes.length) {
          const d = engine.state.diceCubes.pop();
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

    /* Loop 9: Conveyor Belt Brass Switch (Always open!) */
    function toggleConveyor() {
      engine.state.conveyorOn = !engine.state.conveyorOn;
      BEM.Audio.SFX.stapleClunk();
      notify(engine.state.conveyorOn ? 'Conveyor ON! Grab or slice passing blocks!' : 'Conveyor OFF.', 'info');
      refreshUI();
    }

    /* Loop 10: Fidget Physics Bowl (Torture Aquarium) */
    function openFidgetBowl() {
      const pre = checkPreconditions().bowl;
      if (!pre.ready) {
        BEM.Audio.SFX.bumpLocked();
        notify(pre.reason, 'warn');
        return false;
      }
      const bx = C.STATIONS.bowlX;
      // Tip Container items, dice cubes, and unscrewed eyes into the glass bowl!
      while (world.containerItems.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const it = world.containerItems.shift();
        world.bowlItems.push({
          x: bx + (Math.random() - 0.5) * 1.8, y: 2.2 + Math.random(), z: (Math.random() - 0.5) * 1.8,
          vx: (Math.random() - 0.5) * 3, vy: 0, vz: (Math.random() - 0.5) * 3,
          size: 0.36, colorIdx: it.colorIdx, kind: 'block'
        });
      }
      while (engine.state.diceCubes.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const d = engine.state.diceCubes.pop();
        world.bowlItems.push({
          x: bx + (Math.random() - 0.5) * 1.8, y: 2.4 + Math.random(), z: (Math.random() - 0.5) * 1.8,
          vx: (Math.random() - 0.5) * 3, vy: 0, vz: (Math.random() - 0.5) * 3,
          size: 0.28, colorIdx: d.colorIdx, kind: 'cube'
        });
      }
      while (engine.state.looseEyes.length && world.bowlItems.length < CONFIG.MAX_BOWL_ITEMS) {
        const e = engine.state.looseEyes.pop();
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
      engine.camState.wantX = bx;
      engine.camState.wantZ = 0.2;
      engine.camState.wantZoom = 1.15;
      BEM.Audio.SFX.containerDrop();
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
      BEM.Audio.SFX.springBoing();
    }

    /* Per-frame simulation for Kitchen physics, Conveyor belt, Dice cubes, Loose eyes, Fidget Bowl */
    function update(dt, timeScale = 1.0) {
      const sdt = dt * timeScale;
      const kx = C.STATIONS.kitchenX;

      // 1. Kitchen 3D rigid bodies
      const bodies = world.kitchenPieces.map(p => p.body);
      BEM.Physics3D.stepKitchenBodies(bodies, sdt, kx, C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD, world.activeSauce);
      for (const p of world.kitchenPieces) {
        p.wx = p.body.x; p.wy = p.body.y; p.wz = p.body.z;
        // Auto-sear if dragged close to the Hot Griddle (back-left)!
        if (p.body.x < kx - 1.9 && p.body.z < -1.8 && p.cookLevel < 1) {
          p.cookLevel = Math.min(1, p.cookLevel + sdt * 0.45);
          engine.state.griddleHeat = 0.95;
          if (Math.random() < 0.25) engine.emitParticles(p.body.x, 0.5, p.body.z, '#ff9944', 2, { speed: 1.5, up: 3.2, floatUp: true });
          if (p.cookLevel >= 0.72 && p.mood !== 'seared') {
            p.mood = 'seared';
            rebuildKitchenPieceMesh(p);
          }
        }
        // Sync Three.js transforms + squish + living faces
        if (p.vis && p.vis.group) {
          const sq = 1 + p.body.squishSpring;
          p.vis.group.position.set(p.body.x, p.body.y, p.body.z);
          p.vis.group.rotation.set(p.body.tiltX, p.body.rotY, p.body.tiltZ);
          p.vis.group.scale.set(
            p.body.footprintScale * (1 / Math.sqrt(Math.max(0.4, sq))),
            p.body.heightScale * Math.max(0.35, sq),
            p.body.footprintScale * (1 / Math.sqrt(Math.max(0.4, sq)))
          );
          if (p.vis.shadow) {
            p.vis.shadow.position.set(p.body.x, 0.015, p.body.z);
            p.vis.shadow.scale.setScalar(p.body.footprintScale * Math.max(0.55, 1 - p.body.y * 0.16));
          }
          const blink = Math.sin(world.time * 2.1 + p.id * 1.9) > 0.96;
          engine.updatePieceFace(p.vis, p.mood, blink, Math.sin(world.time + p.id) * 0.4, 0, p.bandaged);
        }
      }

      // 2. Tumbling 3D diced cubes & loose eyeballs on Kitchen board (only when NOT overwritten by bowl!)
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
      if (world.activeStation !== 'bowl') {
        stepMicro(engine.state.diceCubes);
        stepMicro(engine.state.looseEyes);
      }

      // 3. Fidget Bowl physics (Loop 10)
      if (world.bowlItems.length) {
        BEM.Physics3D.stepBowlItems(world.bowlItems, sdt, C.STATIONS.bowlX, C.PHYSICS.bowlRadius, world.tiltGX, world.tiltGZ);
        if (world.activeStation === 'bowl') {
          engine.state.diceCubes = world.bowlItems.filter(it => it.kind !== 'eye');
          engine.state.looseEyes = world.bowlItems.filter(it => it.kind === 'eye');
        }
      }

      // 4. Conveyor Belt spawner (Loop 9)
      if (engine.state.conveyorOn && world.activeStation === 'puzzle') {
        conveyorTimer -= sdt;
        if (conveyorTimer <= 0 && callbacks.onSpawnConveyorBlock) {
          conveyorTimer = CONFIG.CONVEYOR_SPAWN_SEC;
          callbacks.onSpawnConveyorBlock();
        }
      }

      // Cool down griddle slowly
      engine.state.griddleHeat = Math.max(0.3, engine.state.griddleHeat - sdt * 0.08);
    }

    return {
      CONFIG,
      checkPreconditions,
      spawnKitchenPiece,
      dumpContainerToKitchen,
      slideToKitchen,
      slideToPuzzle,
      sliceKitchenAlongLine,
      stapleAcrossLine,
      applyPointTool,
      pickKitchenPieceAt,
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
