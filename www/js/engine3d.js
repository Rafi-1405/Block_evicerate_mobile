/* Block Eviscerate Mobile — Stylized Orthographic 3D Engine (Three.js + MatCap + Modules 6-8)
 * Implements:
 * 1. Aspect-aware responsive OrthographicCamera (cleanly frames Tray + Container + Staging on 9:20 phones!)
 * 2. Deformable 2D Polygon -> Beveled THREE.ExtrudeGeometry mesh + 1:1 Polygon-Matched Top-Cap Face/Trauma Mesh
 * 3. Module 6: Physical 3D Auto-Grinding Meat Grinder + live extruded Chroma-Jelly ribbons + drying puddles + tray smears
 * 4. Module 7: Strictly polygon-clipped UV-locked bisected faces (ZERO face mitosis in WebGL AND 2D Fallback!)
 * 5. Module 8: Real 3D plastic dents, sub-surface chroma bruises, score lines, micro-fissures, and 4-tier trauma jitter
 * 6. Live snap ghost preview on the wooden tray & sleek retractable Conveyor Belt (hidden cleanly when OFF!)
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MAX_DPR: 1.5,
    SWEEP_LIFETIME: 0.34,
    PARTICLE_GRAVITY: -18,
    TOP_CAP_REDRAW_SEC: 0.055 // ~18 Hz dynamic face/tremor update per moving piece for locked 60 FPS
  };

  function createEngine(canvas) {
    const C = BEM.CONFIG;
    const width = () => Math.max(320, canvas.clientWidth || window.innerWidth || 390);
    const height = () => Math.max(320, canvas.clientHeight || window.innerHeight || 844);

    // Camera state (Stylized Orthographic 3D)
    const camState = {
      yaw: C.CAMERA.defaultYaw,
      pitch: C.CAMERA.defaultPitch,
      zoom: 1.0,
      targetX: C.STATIONS.puzzleX,
      targetY: 0,
      targetZ: 1.45,
      wantX: C.STATIONS.puzzleX,
      wantY: 0,
      wantZ: 1.45,
      wantYaw: C.CAMERA.defaultYaw,
      wantPitch: C.CAMERA.defaultPitch,
      wantZoom: 1.0,
      shake: 0,
      shakeDecay: 8,
      cutsceneLock: false,
      stationFrustumWidth: C.CAMERA.minVisibleWidthPuzzle,
      effectiveFrustumH: C.CAMERA.frustumSize
    };

    let renderer = null;
    let scene = null;
    let camera = null;
    let webglOk = false;
    let ctx2d = null;

    function computeFrustumSize(asp) {
      const minW = camState.stationFrustumWidth || C.CAMERA.minVisibleWidthPuzzle;
      return Math.max(C.CAMERA.frustumSize, minW / Math.max(0.32, asp));
    }

    if (typeof THREE !== 'undefined') {
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.MAX_DPR));
        renderer.setSize(width(), height(), false);
        renderer.setClearColor('#f7ecda', 1);
        scene = new THREE.Scene();
        scene.fog = new THREE.Fog('#f7ecda', 32, 68);
        const asp = width() / height();
        const f = computeFrustumSize(asp);
        camState.effectiveFrustumH = f;
        camera = new THREE.OrthographicCamera((-f * asp) / 2, (f * asp) / 2, f / 2, -f / 2, 0.1, 120);
        webglOk = true;
      } catch (err) {
        webglOk = false;
        renderer = null;
      }
    }

    if (!webglOk) {
      ctx2d = canvas.getContext('2d');
    }

    const state = {
      webglOk,
      drawCalls: 0,
      trayN: 4,
      trayCellSize: C.BOARD.insetWorld / 4,
      containerX: C.STATIONS.containerRailMinX,
      containerTargetX: C.STATIONS.containerRailMinX,
      containerLidOpen: 0,
      containerCount: 0,
      conveyorOn: false,
      conveyorReveal: 0,
      conveyorOffset: 0,
      dinerShutterOpen: 0,
      criticVisible: false,
      criticMood: 'critic',
      criticBob: 0,
      hydraulicY: 2.3,
      blenderSpin: 0,
      blenderColor: '#ff9632',
      blenderFill: 0,
      griddleHeat: 0.35,
      sweeps: [],
      particles: [],
      diceCubes: [],
      looseEyes: [],
      trophyTiles: [],
      hintGuide: null,
      dragPreview: null // { cells, pos, valid } live placement outline on wooden tray!
    };

    const refs = {
      trayGroup: null,
      trayInsetSurface: null,
      containerGroup: null,
      containerLidPivot: null,
      containerLedMat: null,
      containerContentsGroup: null,
      conveyorGroup: null,
      conveyorBeltTex: null,
      kitchenBoardSurface: null,
      grinderGroup: null,
      grinderAuger: null,
      grinderLedMat: null,
      grinderHopperBlock: null,
      griddleMat: null,
      blenderLiquidMesh: null,
      hydraulicRam: null,
      trophyWallGroup: null,
      dinerShutter: null,
      criticGroup: null,
      criticFaceMat: null,
      towerGroup: null,
      hintGroup: null,
      previewGroup: null,
      sweepGroup: null,
      juiceInst: null,
      diceInst: null,
      ribbonInst: null,
      eyeInst: null,
      raycaster: webglOk ? new THREE.Raycaster() : null,
      groundPlane: webglOk ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null,
      dummyObj: webglOk ? new THREE.Object3D() : null,
      tmpColor: webglOk ? new THREE.Color() : null,
      tmpVec3: webglOk ? new THREE.Vector3() : null
    };

    function disposeMeshTree(root) {
      if (!root) return;
      root.traverse(obj => {
        if (obj.geometry && obj.geometry.dispose && !obj.userData.sharedGeo) obj.geometry.dispose();
        if (obj.material && !obj.userData.sharedMat) {
          if (Array.isArray(obj.material)) obj.material.forEach(m => m && m.dispose && m.dispose());
          else {
            if (obj.material.map && !obj.userData.sharedTex && obj.material.map.dispose) obj.material.map.dispose();
            if (obj.material.dispose) obj.material.dispose();
          }
        }
      });
    }

    /* Convert 2D polygon [[x,z],...] -> smooth rounded THREE.Shape (respects deformable vertices!) */
    function polygonToShape(poly, cornerRadius = 0.05) {
      const shape = new THREE.Shape();
      const n = poly.length;
      if (n < 3) return shape;
      // If polygon is densely subdivided (deformable mesh > 14 verts), use tiny corner radius to preserve dents!
      const useR = n > 14 ? Math.min(0.015, cornerRadius) : cornerRadius;
      for (let i = 0; i < n; i++) {
        const prev = poly[(i + n - 1) % n];
        const curr = poly[i];
        const next = poly[(i + 1) % n];
        const d1x = prev[0] - curr[0], d1y = prev[1] - curr[1];
        const d2x = next[0] - curr[0], d2y = next[1] - curr[1];
        const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
        const r = Math.min(useR, l1 * 0.30, l2 * 0.30);
        const ax = curr[0] + (d1x / (l1 || 1)) * r;
        const ay = -(curr[1] + (d1y / (l1 || 1)) * r);
        const bx = curr[0] + (d2x / (l2 || 1)) * r;
        const by = -(curr[1] + (d2y / (l2 || 1)) * r);
        if (i === 0) shape.moveTo(ax, ay);
        else shape.lineTo(ax, ay);
        shape.quadraticCurveTo(curr[0], -curr[1], bx, by);
      }
      shape.closePath();
      return shape;
    }

    /* Build exact 1:1 polygon-matched Top-Cap ShapeGeometry with normalized [0..1] UVs */
    function createTopCapGeometry(poly) {
      const shape = polygonToShape(poly, 0.02);
      const geo = new THREE.ShapeGeometry(shape, 4);
      const b = BEM.PolyCut.polygonBounds(poly);
      const spanX = Math.max(0.15, b.w);
      const spanZ = Math.max(0.15, b.h);
      const pad = 0.04;
      const minX = b.minX - spanX * pad;
      const minZ = b.minY - spanZ * pad;
      const fullW = spanX * (1 + pad * 2);
      const fullH = spanZ * (1 + pad * 2);

      // Shape coordinates have shapeX = polyX, shapeY = -polyZ
      const pos = geo.attributes.position;
      const uvs = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = -pos.getY(i);
        uvs[i * 2] = (px - minX) / fullW;
        uvs[i * 2 + 1] = 1 - (pz - minZ) / fullH;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.rotateX(-Math.PI / 2);
      return geo;
    }

    /* Build dynamic 3D beveled piece + 1:1 Polygon-Clipped UV-Locked TopCap Canvas Overlay! */
    function buildPieceVisual(piece) {
      const poly = piece.deformedPoly || piece.poly;
      if (!webglOk) {
        return { is2D: true, lastAnim: { time: 0, blink: false, lookX: 0, lookY: 0 }, capDirty: true };
      }

      const group = new THREE.Group();
      const S = C.SLAB;
      const depth = Math.max(S.minHeight, (piece.extrudeH || S.depth));
      const bevelT = Math.min(S.bevelThickness, depth * 0.25);
      const bevelS = S.bevelSize;
      const shape = polygonToShape(poly, piece.isCut ? 0.025 : 0.075);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevelT,
        bevelSize: bevelS,
        bevelSegments: S.bevelSegments,
        curveSegments: S.curveSegments
      });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, bevelT, 0);

      // Material 0 = Top/Bottom glossy candy MatCap; Material 1 = Side walls (Chroma-Jelly interior when cut!)
      const topMat = piece.cookLevel >= 0.72
        ? BEM.MatCap.getCharMaterial()
        : BEM.MatCap.getJellyMaterial(piece.colorIdx);
      const sideMat = piece.cookLevel >= 0.72
        ? BEM.MatCap.getCharMaterial()
        : (piece.isCut ? BEM.MatCap.getChromaInteriorMaterial(piece.colorIdx) : topMat);

      const slabMesh = new THREE.Mesh(geo, [topMat, sideMat]);
      slabMesh.userData.sharedMat = true;
      group.add(slabMesh);

      // Module 7 & 8: 1:1 Polygon-Matched Top-Cap Overlay (clipped bisected face + bruises + scores + fissures!)
      const topCanvas = document.createElement('canvas');
      topCanvas.width = BEM.Faces.CONFIG.TOP_CAP_SIZE;
      topCanvas.height = BEM.Faces.CONFIG.TOP_CAP_SIZE;
      BEM.Faces.renderTopCapCanvas(topCanvas, piece, { time: 0 });
      const topTex = new THREE.CanvasTexture(topCanvas);
      topTex.needsUpdate = true;
      const topCapGeo = createTopCapGeometry(poly);
      const topCapMat = new THREE.MeshBasicMaterial({
        map: topTex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      const topCapMesh = new THREE.Mesh(topCapGeo, topCapMat);
      topCapMesh.position.y = depth + bevelT * 2 + 0.008;
      topCapMesh.renderOrder = 3;
      group.add(topCapMesh);

      // Hardware decorations
      if (piece.stapled) {
        const stGeo = new THREE.BoxGeometry(0.42, 0.04, 0.08);
        const stMesh = new THREE.Mesh(stGeo, BEM.MatCap.getMetalMaterial());
        stMesh.userData.sharedMat = true;
        stMesh.position.set(0, depth + bevelT * 2 + 0.025, 0);
        group.add(stMesh);
      }
      if (piece.drillHoles && piece.drillHoles.length) {
        const hMat = new THREE.MeshBasicMaterial({ color: '#2b1b22' });
        for (const [hx, hz] of piece.drillHoles) {
          const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), hMat);
          hMesh.position.set(hx, depth + bevelT * 2 + 0.005, hz);
          group.add(hMesh);
        }
      }
      if (piece.hasSpringLegs) {
        const spMat = BEM.MatCap.getMetalMaterial('#e3b24c');
        for (const sx of [-0.22, 0.22]) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), spMat);
          sp.userData.sharedMat = true;
          sp.position.set(sx, -0.08, 0);
          group.add(sp);
        }
      }

      const b = BEM.PolyCut.polygonBounds(poly);
      const sGeo = new THREE.PlaneGeometry(Math.max(0.7, b.w * 1.25), Math.max(0.7, b.h * 1.25));
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: BEM.MatCap.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.62
      });
      const shadow = new THREE.Mesh(sGeo, sMat);
      shadow.position.y = 0.015;
      shadow.renderOrder = 1;
      scene.add(shadow);
      scene.add(group);

      return {
        group,
        slabMesh,
        topCapMesh,
        topCanvas,
        topTex,
        shadow,
        depth: depth + bevelT * 2,
        lastCapDraw: -1,
        capDirty: true
      };
    }

    function destroyPieceVisual(vis) {
      if (!vis) return;
      if (webglOk && !vis.is2D) {
        if (vis.group) { scene.remove(vis.group); disposeMeshTree(vis.group); }
        if (vis.shadow) { scene.remove(vis.shadow); disposeMeshTree(vis.shadow); }
      }
    }

    /* Refresh dynamic UV-clipped face + bruise + trauma top-cap canvas cleanly */
    function updatePieceTopCap(piece, anim = {}, force = false) {
      const vis = piece && piece.vis;
      if (!vis) return;
      if (vis.is2D) {
        vis.lastAnim = anim;
        return;
      }
      if (!vis.topCanvas) return;
      const now = anim.time || 0;
      if (!force && !vis.capDirty && Math.abs(now - (vis.lastCapDraw || 0)) < CONFIG.TOP_CAP_REDRAW_SEC) {
        return;
      }
      BEM.Faces.renderTopCapCanvas(vis.topCanvas, piece, anim);
      if (vis.topTex) vis.topTex.needsUpdate = true;
      vis.lastCapDraw = now;
      vis.capDirty = false;
    }

    /* Rebuild 3D ExtrudeGeometry + TopCap when permanent plastic dents or mesh changes happen */
    function rebuildPieceVisual(piece) {
      destroyPieceVisual(piece.vis);
      piece.vis = buildPieceVisual(piece);
      if (piece.vis) piece.vis.capDirty = true;
    }

    function setStationFraming(station) {
      if (station === 'kitchen') camState.stationFrustumWidth = C.CAMERA.minVisibleWidthKitchen;
      else if (station === 'bowl') camState.stationFrustumWidth = C.CAMERA.minVisibleWidthBowl;
      else camState.stationFrustumWidth = C.CAMERA.minVisibleWidthPuzzle;
      resize();
    }

    /* Build static 3D Workshop Architecture */
    function initWorld3D() {
      if (!webglOk) return;
      const woodMat = BEM.MatCap.getWoodMaterial();
      const steelMat = BEM.MatCap.getMetalMaterial('#dce6ef');
      const brassMat = BEM.MatCap.getMetalMaterial('#e3b24c');

      // 1. Ceramic Tile Floor
      const floorGeo = new THREE.PlaneGeometry(78, 52);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshBasicMaterial({ map: BEM.MatCap.getFloorTexture() });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.position.set(11, 0, 0);
      scene.add(floor);

      // 2. Wooden Puzzle Tray (x = 0)
      refs.trayGroup = new THREE.Group();
      scene.add(refs.trayGroup);
      rebuildTrayMesh(state.trayN);

      // Background Cleared Tower
      refs.towerGroup = new THREE.Group();
      refs.towerGroup.position.set(-3.6, 0, -3.5);
      scene.add(refs.towerGroup);

      // 3. Sliding Steel Rails + Diegetic Room Partition Wall (x = 7.25) with Pass-Through Arch!
      for (const rz of [-0.95, 0.95]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.14), steelMat);
        rail.position.set(6.7, 0.05, rz);
        scene.add(rail);
      }
      const wallMat = new THREE.MeshBasicMaterial({ color: '#e5d5bc' });
      const wallTop = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.85, 3.6), wallMat);
      wallTop.position.set(7.25, 0.92, -3.55);
      scene.add(wallTop);
      const wallBot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.85, 3.8), wallMat);
      wallBot.position.set(7.25, 0.92, 3.65);
      scene.add(wallBot);
      const archLint = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 3.6), steelMat);
      archLint.position.set(7.25, 1.64, 0);
      scene.add(archLint);

      // 4. Sleek Slideable Stainless-Steel Container (compact 1.48 x 2.05 so it frames 100% cleanly on mobile!)
      refs.containerGroup = new THREE.Group();
      refs.containerGroup.position.set(state.containerX, 0, 0);
      const tubBase = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 2.05), steelMat);
      tubBase.position.y = 0.09;
      refs.containerGroup.add(tubBase);
      const wallFB = new THREE.BoxGeometry(1.48, 0.86, 0.12);
      const wallLR = new THREE.BoxGeometry(0.12, 0.86, 2.05);
      for (const [wx, wz, geo] of [[0, -0.96, wallFB], [0, 0.96, wallFB], [-0.68, 0, wallLR], [0.68, 0, wallLR]]) {
        const w = new THREE.Mesh(geo, steelMat);
        w.position.set(wx, 0.52, wz);
        refs.containerGroup.add(w);
      }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.12, 12), brassMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0.86, 0.62, 0);
      refs.containerGroup.add(handle);
      refs.containerLedMat = new THREE.MeshBasicMaterial({ color: '#9aa4ae' });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.14), refs.containerLedMat);
      led.position.set(0, 0.86, 1.03);
      refs.containerGroup.add(led);
      refs.containerLidPivot = new THREE.Group();
      refs.containerLidPivot.position.set(0, 0.96, -0.98);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.09, 2.10), steelMat);
      lid.position.set(0, 0.05, 0.98);
      refs.containerLidPivot.add(lid);
      refs.containerGroup.add(refs.containerLidPivot);
      refs.containerContentsGroup = new THREE.Group();
      refs.containerGroup.add(refs.containerContentsGroup);
      scene.add(refs.containerGroup);

      // 5. Loop 9: Sleek Retractable Conveyor Belt (hidden cleanly behind tray when Belt is OFF!)
      refs.conveyorGroup = new THREE.Group();
      refs.conveyorGroup.position.set(0, 0.04, -3.55);
      refs.conveyorGroup.visible = false;
      const beltCanvas = document.createElement('canvas');
      beltCanvas.width = 256; beltCanvas.height = 64;
      const bctx = beltCanvas.getContext('2d');
      bctx.fillStyle = '#3c424b'; bctx.fillRect(0, 0, 256, 64);
      bctx.fillStyle = '#58606d';
      for (let x = 0; x < 256; x += 32) bctx.fillRect(x, 6, 12, 52);
      refs.conveyorBeltTex = new THREE.CanvasTexture(beltCanvas);
      refs.conveyorBeltTex.wrapS = THREE.RepeatWrapping;
      refs.conveyorBeltTex.repeat.set(5, 1);
      const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.16, 1.15), new THREE.MeshBasicMaterial({ map: refs.conveyorBeltTex }));
      beltMesh.position.y = 0.08;
      refs.conveyorGroup.add(beltMesh);
      const switchBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.46), brassMat);
      switchBase.position.set(-4.3, 0.14, 0.35);
      refs.conveyorGroup.add(switchBase);
      scene.add(refs.conveyorGroup);

      // 6. STATION B: THE KITCHEN (x = 13.5)
      const kx = C.STATIONS.kitchenX;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.22, 6.8), steelMat);
      counter.position.set(kx, -0.09, -0.2);
      scene.add(counter);

      // Butcher-Block Cutting Board (mutable knife scores & live drying chroma puddles!)
      refs.kitchenBoardSurface = BEM.MatCap.createKitchenBoardSurface();
      const boardTopMat = new THREE.MeshBasicMaterial({ map: refs.kitchenBoardSurface.texture });
      const cutBoard = new THREE.Mesh(
        new THREE.BoxGeometry(C.PHYSICS.boardHalfW * 2, 0.18, C.PHYSICS.boardHalfD * 2),
        [woodMat, woodMat, boardTopMat, woodMat, woodMat, woodMat]
      );
      cutBoard.position.set(kx, -0.08, 0);
      scene.add(cutBoard);

      // MODULE 6: Auto-Grinding Stainless Meat Grinder (left side of Kitchen board!)
      const gx = kx + C.GRINDER.xOffset;
      const gz = C.GRINDER.zPos;
      refs.grinderGroup = new THREE.Group();
      refs.grinderGroup.position.set(gx, 0.08, gz);
      const gBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.12), steelMat);
      gBody.position.y = 0.36;
      refs.grinderGroup.add(gBody);
      // Funnel hopper
      const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.28, 0.54, 16), steelMat);
      hopper.position.set(0, 0.96, 0);
      refs.grinderGroup.add(hopper);
      // Spinning brass auger inside hopper
      refs.grinderAuger = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 16), brassMat);
      refs.grinderAuger.rotation.x = Math.PI / 2;
      refs.grinderAuger.position.set(0, 0.88, 0);
      refs.grinderGroup.add(refs.grinderAuger);
      // Extrusion nozzle pointing toward cutting board
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.52, 14), brassMat);
      nozzle.rotation.z = -Math.PI / 2;
      nozzle.position.set(0.68, 0.36, 0.25);
      refs.grinderGroup.add(nozzle);
      // Active status LED
      refs.grinderLedMat = new THREE.MeshBasicMaterial({ color: '#7a8a98' });
      const gLed = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.12), refs.grinderLedMat);
      gLed.position.set(0, 0.62, 0.58);
      refs.grinderGroup.add(gLed);
      // Wobbling victim block inside hopper while active!
      refs.grinderHopperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52), BEM.MatCap.getJellyMaterial(0));
      refs.grinderHopperBlock.position.set(0, 1.15, 0);
      refs.grinderHopperBlock.visible = false;
      refs.grinderGroup.add(refs.grinderHopperBlock);
      scene.add(refs.grinderGroup);

      // Loop 6: Cast-Iron Hot Griddle
      refs.griddleMat = new THREE.MeshBasicMaterial({ color: '#3b2420' });
      const griddle = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 1.5), refs.griddleMat);
      griddle.position.set(kx - 3.1, 0.12, -2.95);
      scene.add(griddle);

      // Loop 5: Blender / Juice Distillery
      const blenderBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.45, 16), steelMat);
      blenderBase.position.set(kx - 0.8, 0.22, -3.05);
      scene.add(blenderBase);
      const jarMat = new THREE.MeshBasicMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.38 });
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.44, 1.1, 16), jarMat);
      jar.position.set(kx - 0.8, 0.96, -3.05);
      scene.add(jar);
      refs.blenderLiquidMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.4, 0.1, 14),
        new THREE.MeshBasicMaterial({ color: '#ff9632' })
      );
      refs.blenderLiquidMesh.position.set(kx - 0.8, 0.54, -3.05);
      refs.blenderLiquidMesh.visible = false;
      scene.add(refs.blenderLiquidMesh);

      // Loop 3: Crazy Diner Shutter Window + Giant Block Critic
      const dinerFrame = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.2, 0.28), steelMat);
      dinerFrame.position.set(kx + 1.6, 1.1, -3.55);
      scene.add(dinerFrame);
      refs.dinerShutter = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.85, 0.14), brassMat);
      refs.dinerShutter.position.set(kx + 1.6, 1.05, -3.4);
      scene.add(refs.dinerShutter);

      refs.criticGroup = new THREE.Group();
      refs.criticGroup.position.set(kx + 1.6, 0.95, -4.35);
      const criticBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.5, 1.1), BEM.MatCap.getJellyMaterial(8));
      refs.criticGroup.add(criticBody);
      refs.criticFaceMat = new THREE.MeshBasicMaterial({ map: BEM.Faces.getFaceTexture('critic', false, 0, 0), transparent: true });
      const criticFace = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.05), refs.criticFaceMat);
      criticFace.position.set(0, 0.08, 0.57);
      refs.criticGroup.add(criticFace);
      refs.criticGroup.visible = false;
      scene.add(refs.criticGroup);

      // Loop 7: Hydraulic Compactor & Trophy Wall
      const pressBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 1.6), steelMat);
      pressBase.position.set(kx + 4.05, 0.12, -1.1);
      scene.add(pressBase);
      for (const px of [-0.68, 0.68]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 10), steelMat);
        post.position.set(kx + 4.05 + px, 1.35, -1.1);
        scene.add(post);
      }
      refs.hydraulicRam = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.45, 1.36), brassMat);
      refs.hydraulicRam.position.set(kx + 4.05, state.hydraulicY, -1.1);
      scene.add(refs.hydraulicRam);
      refs.trophyWallGroup = new THREE.Group();
      refs.trophyWallGroup.position.set(kx + 4.2, 0.3, -3.45);
      scene.add(refs.trophyWallGroup);

      // Loop 8: Mercy Patch-Up Bandage Mat
      const matMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.45), new THREE.MeshBasicMaterial({ color: '#d7f7e6' }));
      matMesh.position.set(kx + 3.9, 0.05, 1.45);
      scene.add(matMesh);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.16), new THREE.MeshBasicMaterial({ color: '#29b36b' }));
      crossH.position.set(kx + 3.9, 0.055, 1.45);
      scene.add(crossH);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.55), new THREE.MeshBasicMaterial({ color: '#29b36b' }));
      crossV.position.set(kx + 3.9, 0.055, 1.45);
      scene.add(crossV);

      // 7. STATION C: FIDGET PHYSICS BOWL (x = 25.5)
      const bx = C.STATIONS.bowlX;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.35, 0.3, 24), woodMat);
      ped.position.set(bx, 0.12, 0);
      scene.add(ped);
      const bowlGeo = new THREE.SphereGeometry(C.PHYSICS.bowlRadius, 24, 14, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
      const bowlMat = new THREE.MeshBasicMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.28, side: THREE.DoubleSide });
      const bowl = new THREE.Mesh(bowlGeo, bowlMat);
      bowl.position.set(bx, 2.65, 0);
      scene.add(bowl);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(C.PHYSICS.bowlRadius * 0.99, 0.07, 10, 32), steelMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(bx, 2.65 - C.PHYSICS.bowlRadius * Math.cos(Math.PI * 0.45), 0);
      scene.add(rim);

      // 8. Pooled InstancedMeshes (<50 draw calls!)
      const pGeo = new THREE.SphereGeometry(0.11, 8, 6);
      const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      refs.juiceInst = new THREE.InstancedMesh(pGeo, pMat, C.PHYSICS.maxParticles);
      refs.juiceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.juiceInst.count = 0;
      scene.add(refs.juiceInst);

      const dGeo = new THREE.BoxGeometry(0.28, 0.24, 0.28);
      const dMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      refs.diceInst = new THREE.InstancedMesh(dGeo, dMat, C.PHYSICS.maxDiceCubes);
      refs.diceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.diceInst.count = 0;
      scene.add(refs.diceInst);

      // Extruded Meat Grinder Chroma-Jelly Ribbons (1 draw call!)
      const rGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.48, 8);
      rGeo.rotateZ(Math.PI / 2);
      const rMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      refs.ribbonInst = new THREE.InstancedMesh(rGeo, rMat, C.PHYSICS.maxRibbons);
      refs.ribbonInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.ribbonInst.count = 0;
      scene.add(refs.ribbonInst);

      const eGeo = new THREE.SphereGeometry(0.16, 10, 8);
      const eMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
      refs.eyeInst = new THREE.InstancedMesh(eGeo, eMat, 32);
      refs.eyeInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.eyeInst.count = 0;
      scene.add(refs.eyeInst);

      refs.hintGroup = new THREE.Group();
      scene.add(refs.hintGroup);
      refs.previewGroup = new THREE.Group();
      scene.add(refs.previewGroup);
      refs.sweepGroup = new THREE.Group();
      scene.add(refs.sweepGroup);
    }

    function rebuildTrayMesh(n, trayStains = []) {
      state.trayN = n;
      state.trayCellSize = C.BOARD.insetWorld / n;
      if (!webglOk || !refs.trayGroup) return;
      while (refs.trayGroup.children.length) disposeMeshTree(refs.trayGroup.children.pop());
      const woodMat = BEM.MatCap.getWoodMaterial();
      const inset = C.BOARD.insetWorld;
      const rw = C.BOARD.railWidth;
      const rh = C.BOARD.railHeight;
      const outer = inset + rw * 2;

      refs.trayInsetSurface = BEM.MatCap.createTrayInsetSurface(n);
      refs.trayInsetSurface.redrawStains(trayStains, inset);
      const floorMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(inset, inset),
        new THREE.MeshBasicMaterial({ map: refs.trayInsetSurface.texture })
      );
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = C.BOARD.surfY;
      refs.trayGroup.add(floorMesh);

      const hBar = new THREE.BoxGeometry(outer, rh, rw);
      const vBar = new THREE.BoxGeometry(rw, rh, inset);
      for (const [x, z, geo] of [
        [0, -(inset + rw) * 0.5, hBar],
        [0, (inset + rw) * 0.5, hBar],
        [-(inset + rw) * 0.5, 0, vBar],
        [(inset + rw) * 0.5, 0, vBar]
      ]) {
        const m = new THREE.Mesh(geo, woodMat);
        m.userData.sharedMat = true;
        m.position.set(x, rh * 0.5, z);
        refs.trayGroup.add(m);
      }
    }

    function syncTrayStains(trayStains) {
      if (webglOk && refs.trayInsetSurface) {
        refs.trayInsetSurface.redrawStains(trayStains || [], C.BOARD.insetWorld);
      }
    }

    function syncKitchenPuddles(puddles) {
      if (webglOk && refs.kitchenBoardSurface) {
        refs.kitchenBoardSurface.redrawPuddles(puddles || [], C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD);
      }
    }

    function syncContainerVisual(items) {
      state.containerCount = items.length;
      if (!webglOk || !refs.containerContentsGroup) return;
      while (refs.containerContentsGroup.children.length) disposeMeshTree(refs.containerContentsGroup.children.pop());
      refs.containerLedMat.color.set(items.length > 0 ? '#36db7a' : '#9aa4ae');
      const show = items.slice(-10);
      show.forEach((it, idx) => {
        const row = (idx / 2) | 0;
        const col = idx % 2;
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.30, 0.42),
          BEM.MatCap.getJellyMaterial(it.colorIdx || 0)
        );
        box.userData.sharedMat = true;
        box.position.set((col - 0.5) * 0.5, 0.32 + row * 0.25, ((idx % 3) - 1) * 0.48);
        box.rotation.set(0.2 * idx, idx * 0.8, 0.15 * (idx - 1));
        refs.containerContentsGroup.add(box);
      });
    }

    function addTowerTile(colorIdx) {
      if (!webglOk || !refs.towerGroup) return;
      const idx = refs.towerGroup.children.length;
      if (idx > 28) return;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 0.18, 1.55),
        BEM.MatCap.getJellyMaterial(colorIdx % 12)
      );
      slab.userData.sharedMat = true;
      slab.position.set((Math.sin(idx * 1.7) * 0.05), 0.1 + idx * 0.19, (Math.cos(idx * 2.1) * 0.05));
      slab.rotation.y = Math.sin(idx * 0.9) * 0.08;
      refs.towerGroup.add(slab);
    }

    function addTrophyMosaic(colors) {
      state.trophyTiles.push({ colors });
      if (!webglOk || !refs.trophyWallGroup) return;
      const idx = refs.trophyWallGroup.children.length;
      const col = idx % 4;
      const row = (idx / 4) | 0;
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 64;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff5e4'; ctx.fillRect(0, 0, 64, 64);
      colors.forEach((ci, k) => {
        ctx.fillStyle = C.PALETTE[ci % C.PALETTE.length];
        const x = (k % 2) * 28 + 4, y = ((k / 2) | 0) * 28 + 4;
        ctx.fillRect(x, y, 26, 26);
      });
      ctx.strokeStyle = '#6c4d35'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 60, 60);
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.68, 0.12),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) })
      );
      tile.position.set((col - 1.5) * 0.78, row * 0.78 + 0.5, 0);
      refs.trophyWallGroup.add(tile);
    }

    function emitParticles(x, y, z, colorHex, count = 14, opts = {}) {
      const speed = opts.speed || 4.2;
      const up = opts.up || 4.8;
      const size = opts.size || 1.0;
      const floatUp = !!opts.floatUp;
      for (let i = 0; i < count; i++) {
        if (state.particles.length >= C.PHYSICS.maxParticles) state.particles.shift();
        const a = Math.random() * Math.PI * 2;
        const r = (0.3 + Math.random() * 0.7) * speed;
        state.particles.push({
          x, y, z,
          vx: Math.cos(a) * r,
          vy: floatUp ? (1.2 + Math.random() * 2.2) : (up * (0.5 + Math.random() * 0.8)),
          vz: Math.sin(a) * r,
          size: size * (0.55 + Math.random() * 0.7),
          color: colorHex || '#ff9632',
          life: 0,
          maxLife: opts.life || (0.55 + Math.random() * 0.5),
          floatUp
        });
      }
    }

    function addBladeSweep(x1, z1, x2, z2, colorHex = '#ffffff') {
      state.sweeps.push({ x1, z1, x2, z2, color: colorHex, life: 0, maxLife: CONFIG.SWEEP_LIFETIME });
      if (webglOk && refs.kitchenBoardSurface) {
        const kx = C.STATIONS.kitchenX;
        if (Math.abs((x1 + x2) * 0.5 - kx) <= C.PHYSICS.boardHalfW + 0.4) {
          refs.kitchenBoardSurface.addScoreMark(x1 - kx, z1, x2 - kx, z2, C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD);
        }
      }
    }

    function addBoardStain(worldX, worldZ, colorHex, radius = 0.42, isBurn = false) {
      if (webglOk && refs.kitchenBoardSurface) {
        const kx = C.STATIONS.kitchenX;
        if (Math.abs(worldX - kx) <= C.PHYSICS.boardHalfW + 0.4) {
          refs.kitchenBoardSurface.addStain(worldX - kx, worldZ, colorHex, radius, C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD, isBurn);
        }
      }
    }

    /* Unproject screen point onto horizontal plane y = planeY at ANY 360-degree camera orbit! */
    function screenToBoardXZ(clientX, clientY, planeY = 0) {
      const rect = canvas.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

      if (webglOk && camera && refs.raycaster) {
        refs.groundPlane.constant = -planeY;
        refs.raycaster.setFromCamera({ x: nx, y: ny }, camera);
        const hit = refs.raycaster.ray.intersectPlane(refs.groundPlane, refs.tmpVec3);
        if (hit) return { x: hit.x, z: hit.z };
      }

      const asp = rect.width / Math.max(1, rect.height);
      const f = computeFrustumSize(asp);
      const halfH = (f * 0.5) / camState.zoom;
      const halfW = halfH * asp;
      const sx = nx * halfW;
      const sy = ny * halfH;
      const sinP = Math.max(0.25, Math.sin(camState.pitch));
      const cosY = Math.cos(camState.yaw), sinY = Math.sin(camState.yaw);
      const dzCam = -sy / sinP;
      return {
        x: camState.targetX + sx * cosY - dzCam * sinY,
        z: camState.targetZ + sx * sinY + dzCam * cosY
      };
    }

    function updateCamera(dt) {
      const k = Math.min(1, dt * 8.5);
      if (!camState.cutsceneLock) {
        camState.targetX += (camState.wantX - camState.targetX) * k;
        camState.targetY += (camState.wantY - camState.targetY) * k;
        camState.targetZ += (camState.wantZ - camState.targetZ) * k;
        camState.yaw += (camState.wantYaw - camState.yaw) * k;
        camState.pitch += (camState.wantPitch - camState.pitch) * k;
        camState.zoom += (camState.wantZoom - camState.zoom) * k;
      }
      camState.shake = Math.max(0, camState.shake - camState.shake * camState.shakeDecay * dt);
      if (!webglOk || !camera) return;

      const sx = camState.shake > 0.002 ? (Math.random() - 0.5) * camState.shake : 0;
      const sy = camState.shake > 0.002 ? (Math.random() - 0.5) * camState.shake : 0;
      const dist = C.CAMERA.distance;
      const horiz = Math.cos(camState.pitch) * dist;
      const cy = Math.sin(camState.pitch) * dist;
      camera.position.set(
        camState.targetX + Math.sin(camState.yaw) * horiz + sx,
        camState.targetY + cy + sy,
        camState.targetZ + Math.cos(camState.yaw) * horiz
      );
      camera.lookAt(camState.targetX, camState.targetY, camState.targetZ);
      camera.zoom = camState.zoom;
      camera.updateProjectionMatrix();
    }

    function resize() {
      const w = width(), h = height();
      const asp = w / Math.max(1, h);
      const f = computeFrustumSize(asp);
      camState.effectiveFrustumH = f;
      if (webglOk && renderer && camera) {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.MAX_DPR));
        renderer.setSize(w, h, false);
        camera.left = (-f * asp) / 2;
        camera.right = (f * asp) / 2;
        camera.top = f / 2;
        camera.bottom = -f / 2;
        camera.updateProjectionMatrix();
      } else if (ctx2d) {
        const dpr = Math.min(window.devicePixelRatio || 1, CONFIG.MAX_DPR);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    }

    function stepSimOnly(dt, worldView) {
      updateCamera(dt);

      state.containerX += (state.containerTargetX - state.containerX) * Math.min(1, dt * 8);
      if (state.conveyorOn) state.conveyorOffset = (state.conveyorOffset + dt * 0.9) % 1;
      state.conveyorReveal += ((state.conveyorOn ? 1 : 0) - state.conveyorReveal) * Math.min(1, dt * 8);
      state.criticBob += dt * 4.5;

      for (let i = state.particles.length - 1; i >= 0; i--) {
        const p = state.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) { state.particles.splice(i, 1); continue; }
        if (!p.floatUp) p.vy += CONFIG.PARTICLE_GRAVITY * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.04) { p.y = 0.04; p.vy *= -0.35; p.vx *= 0.7; p.vz *= 0.7; }
      }

      for (let i = state.sweeps.length - 1; i >= 0; i--) {
        state.sweeps[i].life += dt;
        if (state.sweeps[i].life >= state.sweeps[i].maxLife) state.sweeps.splice(i, 1);
      }
    }

    function stepAndRender(dt, worldView, skipRender = false) {
      stepSimOnly(dt, worldView);
      if (skipRender) return;

      // Sync mutable Kitchen puddles & Puzzle Tray contamination stains when dirty
      if (worldView && worldView.kitchenPuddlesDirty) {
        syncKitchenPuddles(worldView.kitchenPuddles);
        worldView.kitchenPuddlesDirty = false;
      }
      if (worldView && worldView.trayStainsDirty) {
        syncTrayStains(worldView.trayStains);
        worldView.trayStainsDirty = false;
      }

      if (webglOk) {
        if (refs.containerGroup) refs.containerGroup.position.x = state.containerX;
        if (refs.containerLidPivot) refs.containerLidPivot.rotation.x = -state.containerLidOpen * 1.8;
        if (refs.conveyorGroup) {
          refs.conveyorGroup.visible = state.conveyorReveal > 0.04;
          refs.conveyorGroup.position.y = -0.35 + state.conveyorReveal * 0.39;
        }
        if (refs.conveyorBeltTex) refs.conveyorBeltTex.offset.x = -state.conveyorOffset;
        if (refs.dinerShutter) refs.dinerShutter.position.y = 1.05 + state.dinerShutterOpen * 1.55;
        if (refs.criticGroup) {
          refs.criticGroup.visible = state.criticVisible;
          refs.criticGroup.position.y = 0.95 + Math.sin(state.criticBob) * 0.08;
          if (refs.criticFaceMat) {
            const ft = BEM.Faces.getFaceTexture(state.criticMood, false, 0, 0);
            if (refs.criticFaceMat.map !== ft) { refs.criticFaceMat.map = ft; refs.criticFaceMat.needsUpdate = true; }
          }
        }
        if (refs.hydraulicRam) refs.hydraulicRam.position.y = state.hydraulicY;
        if (refs.blenderLiquidMesh) {
          refs.blenderLiquidMesh.visible = state.blenderFill > 0.01;
          refs.blenderLiquidMesh.scale.y = Math.max(0.1, state.blenderFill * 8);
          refs.blenderLiquidMesh.position.y = 0.52 + state.blenderFill * 0.35;
          refs.blenderLiquidMesh.material.color.set(state.blenderColor);
        }
        if (refs.griddleMat) {
          refs.griddleMat.color.setRGB(0.24 + state.griddleHeat * 0.55, 0.14 + state.griddleHeat * 0.14, 0.12);
        }

        // Sync Meat Grinder auger, LED, and victim block inside hopper!
        const gr = worldView && worldView.grinder;
        if (gr && refs.grinderAuger) {
          refs.grinderAuger.rotation.z = gr.augerAngle;
          const job = gr.activeJob;
          if (refs.grinderLedMat) refs.grinderLedMat.color.set(job ? '#36db7a' : '#7a8a98');
          if (refs.grinderHopperBlock) {
            refs.grinderHopperBlock.visible = !!job;
            if (job) {
              const sink = 1.24 - job.progress * 0.52;
              refs.grinderHopperBlock.position.set(Math.sin(gr.augerAngle * 2) * 0.05, sink, Math.cos(gr.augerAngle * 2.3) * 0.05);
              refs.grinderHopperBlock.scale.setScalar(Math.max(0.28, 1 - job.progress * 0.65));
              refs.grinderHopperBlock.material = BEM.MatCap.getJellyMaterial(job.colorIdx || 0);
            }
          }
        }

        // Sync instanced particles
        const dummy = refs.dummyObj;
        const pCount = Math.min(state.particles.length, C.PHYSICS.maxParticles);
        refs.juiceInst.count = pCount;
        for (let i = 0; i < pCount; i++) {
          const p = state.particles[i];
          const s = p.size * (1 - p.life / p.maxLife);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(Math.max(0.01, s));
          dummy.updateMatrix();
          refs.juiceInst.setMatrixAt(i, dummy.matrix);
          refs.tmpColor.set(p.color);
          refs.juiceInst.setColorAt(i, refs.tmpColor);
        }
        refs.juiceInst.instanceMatrix.needsUpdate = true;
        if (refs.juiceInst.instanceColor) refs.juiceInst.instanceColor.needsUpdate = true;

        // Sync instanced diced cubes (combine kitchen cubes + bowl block items cleanly without overwriting!)
        const activeCubes = [];
        if (worldView && worldView.kitchenDiceCubes) {
          for (const d of worldView.kitchenDiceCubes) activeCubes.push(d);
        }
        if (worldView && worldView.bowlItems) {
          for (const bi of worldView.bowlItems) if (bi.kind !== 'eye') activeCubes.push(bi);
        }
        const dCount = Math.min(activeCubes.length, C.PHYSICS.maxDiceCubes);
        refs.diceInst.count = dCount;
        for (let i = 0; i < dCount; i++) {
          const d = activeCubes[i];
          dummy.position.set(d.x, d.y + 0.12, d.z);
          dummy.rotation.set(d.rotX || 0, d.rotY || 0, d.rotZ || 0);
          dummy.scale.setScalar(d.size || 1);
          dummy.updateMatrix();
          refs.diceInst.setMatrixAt(i, dummy.matrix);
          refs.tmpColor.set(C.PALETTE[(d.colorIdx || 0) % C.PALETTE.length]);
          refs.diceInst.setColorAt(i, refs.tmpColor);
        }
        refs.diceInst.instanceMatrix.needsUpdate = true;
        if (refs.diceInst.instanceColor) refs.diceInst.instanceColor.needsUpdate = true;

        // Sync extruded Meat Grinder Chroma-Jelly Ribbons
        const ribs = (gr && gr.ribbons) || [];
        const rCount = Math.min(ribs.length, C.PHYSICS.maxRibbons);
        refs.ribbonInst.count = rCount;
        for (let i = 0; i < rCount; i++) {
          const r = ribs[i];
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(0, r.rotY || 0, 0);
          dummy.scale.set((r.len || 0.48) / 0.48, 1, 1);
          dummy.updateMatrix();
          refs.ribbonInst.setMatrixAt(i, dummy.matrix);
          refs.tmpColor.set(r.colorHex || '#ff9632');
          refs.ribbonInst.setColorAt(i, refs.tmpColor);
        }
        refs.ribbonInst.instanceMatrix.needsUpdate = true;
        if (refs.ribbonInst.instanceColor) refs.ribbonInst.instanceColor.needsUpdate = true;

        // Sync unscrewed eyeballs (Kitchen + Bowl)
        const activeEyes = [];
        if (worldView && worldView.kitchenLooseEyes) {
          for (const e of worldView.kitchenLooseEyes) activeEyes.push(e);
        }
        if (worldView && worldView.bowlItems) {
          for (const bi of worldView.bowlItems) if (bi.kind === 'eye') activeEyes.push(bi);
        }
        const eCount = Math.min(activeEyes.length, 32);
        refs.eyeInst.count = eCount;
        for (let i = 0; i < eCount; i++) {
          const e = activeEyes[i];
          dummy.position.set(e.x, e.y + 0.14, e.z);
          dummy.rotation.set(e.rotX || 0, e.rotY || 0, e.rotZ || 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          refs.eyeInst.setMatrixAt(i, dummy.matrix);
        }
        refs.eyeInst.instanceMatrix.needsUpdate = true;

        // Sync glowing blade sweeps
        while (refs.sweepGroup.children.length) disposeMeshTree(refs.sweepGroup.children.pop());
        for (const sw of state.sweeps) {
          const len = Math.hypot(sw.x2 - sw.x1, sw.z2 - sw.z1);
          if (len < 0.05) continue;
          const op = 1 - sw.life / sw.maxLife;
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(len, 0.06, 0.08 * op + 0.02),
            new THREE.MeshBasicMaterial({ color: sw.color, transparent: true, opacity: op })
          );
          bar.position.set((sw.x1 + sw.x2) * 0.5, 0.62, (sw.z1 + sw.z2) * 0.5);
          bar.rotation.y = -Math.atan2(sw.z2 - sw.z1, sw.x2 - sw.x1);
          refs.sweepGroup.add(bar);
        }

        // Sync live drag snap preview on wooden tray
        while (refs.previewGroup.children.length) disposeMeshTree(refs.previewGroup.children.pop());
        if (state.dragPreview && state.dragPreview.pos) {
          const dp = state.dragPreview;
          const cs = state.trayCellSize;
          const half = C.BOARD.insetWorld * 0.5;
          const mat = new THREE.MeshBasicMaterial({
            color: dp.valid ? '#32d47d' : '#ff7b47',
            transparent: true,
            opacity: dp.valid ? 0.52 : 0.36
          });
          for (const [cx, cy] of dp.cells) {
            const tile = new THREE.Mesh(new THREE.PlaneGeometry(cs * 0.90, cs * 0.90), mat);
            tile.rotation.x = -Math.PI / 2;
            tile.position.set(-half + (dp.pos.x + cx + 0.5) * cs, C.BOARD.surfY + 0.022, -half + (dp.pos.y + cy + 0.5) * cs);
            refs.previewGroup.add(tile);
          }
        }

        // Sync hint guide overlay
        while (refs.hintGroup.children.length) disposeMeshTree(refs.hintGroup.children.pop());
        if (state.hintGuide && state.hintGuide.kind === 'place') {
          const hg = state.hintGuide;
          const cs = state.trayCellSize;
          const half = C.BOARD.insetWorld * 0.5;
          const pulse = 0.45 + 0.35 * Math.sin(performance.now() * 0.008);
          const mat = new THREE.MeshBasicMaterial({ color: '#38e089', transparent: true, opacity: pulse });
          for (const [cx, cy] of hg.cells) {
            const tile = new THREE.Mesh(new THREE.PlaneGeometry(cs * 0.88, cs * 0.88), mat);
            tile.rotation.x = -Math.PI / 2;
            tile.position.set(-half + (hg.pos.x + cx + 0.5) * cs, C.BOARD.surfY + 0.025, -half + (hg.pos.y + cy + 0.5) * cs);
            refs.hintGroup.add(tile);
          }
        } else if (state.hintGuide && state.hintGuide.kind === 'cut') {
          const hg = state.hintGuide;
          const pulse = 0.5 + 0.4 * Math.sin(performance.now() * 0.01);
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(hg.len || 1.6, 0.08, 0.09),
            new THREE.MeshBasicMaterial({ color: '#ff8a24', transparent: true, opacity: pulse })
          );
          bar.position.set(hg.wx, 0.58, hg.wz);
          bar.rotation.y = hg.axis === 'v' ? Math.PI / 2 : 0;
          refs.hintGroup.add(bar);
        }

        renderer.render(scene, camera);
        state.drawCalls = renderer.info && renderer.info.render ? renderer.info.render.calls : 0;
      } else if (ctx2d) {
        renderFallback2D(worldView);
      }
    }

    /* Full 1:1 Parity 2.5D Isometric Fallback Renderer (used when WebGL unavailable, e.g. Obscura headless) */
    function renderFallback2D(wv) {
      const ctx = ctx2d;
      const cw = canvas.width, ch = canvas.height;
      const asp = cw / Math.max(1, ch);
      const f = computeFrustumSize(asp);
      const halfH = (f * 0.5) / camState.zoom;
      const scale = ch / (halfH * 2);
      const sinP = Math.max(0.25, Math.sin(camState.pitch));
      const cosY = Math.cos(camState.yaw), sinY = Math.sin(camState.yaw);

      const proj = (wx, wy, wz) => {
        const dx = wx - camState.targetX, dz = wz - camState.targetZ;
        const rx = dx * cosY + dz * sinY;
        const rz = -dx * sinY + dz * cosY;
        return [cw * 0.5 + rx * scale, ch * 0.5 + (rz * sinP - wy * Math.cos(camState.pitch)) * scale];
      };

      ctx.fillStyle = '#f8efe1';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#e5d6be';
      ctx.lineWidth = 1.5;
      for (let gx = -10; gx <= 36; gx += 1.5) {
        const a = proj(gx, 0, -10), b = proj(gx, 0, 12);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      for (let gz = -10; gz <= 12; gz += 1.5) {
        const a = proj(-10, 0, gz), b = proj(36, 0, gz);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }

      const drawPrism2D = (cx, cz, bw, bd, y0, y1, topFill, sideFill, stroke) => {
        const corners = [
          [cx - bw / 2, cz - bd / 2],
          [cx + bw / 2, cz - bd / 2],
          [cx + bw / 2, cz + bd / 2],
          [cx - bw / 2, cz + bd / 2]
        ];
        const bot = corners.map(([x, z]) => proj(x, y0, z));
        const top = corners.map(([x, z]) => proj(x, y1, z));
        if (y1 > y0) {
          ctx.fillStyle = sideFill;
          for (const [i, j] of [[2, 3], [1, 2], [3, 0]]) {
            ctx.beginPath();
            ctx.moveTo(top[i][0], top[i][1]); ctx.lineTo(top[j][0], top[j][1]);
            ctx.lineTo(bot[j][0], bot[j][1]); ctx.lineTo(bot[i][0], bot[i][1]);
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.fillStyle = topFill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(top[0][0], top[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(top[i][0], top[i][1]);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      };

      // Retractable Conveyor Belt (only drawn when ON!)
      if (state.conveyorReveal > 0.05) {
        drawPrism2D(0, -3.55, 8.0, 1.1, 0, 0.16, '#48505c', '#2e343d', '#242930');
      }

      // Wooden Puzzle Tray
      const outer = C.BOARD.insetWorld + C.BOARD.railWidth * 2;
      drawPrism2D(0, 0, outer, outer, 0, 0.36, '#cc9558', '#8c5628', '#75461e');
      drawPrism2D(0, 0, C.BOARD.insetWorld, C.BOARD.insetWorld, 0.14, 0.14, '#e3b57d', '#b88246', '#9a6330');
      const cs = state.trayCellSize, h = C.BOARD.insetWorld * 0.5;
      ctx.strokeStyle = 'rgba(92,50,18,0.45)'; ctx.lineWidth = 2;
      for (let i = 1; i < state.trayN; i++) {
        const o = -h + i * cs;
        let a = proj(o, 0.14, -h), b = proj(o, 0.14, h);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        a = proj(-h, 0.14, o); b = proj(h, 0.14, o);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }

      // Puzzle Tray Contamination Stains (Module 6.4)
      if (wv && wv.trayStains) {
        for (const st of wv.trayStains) {
          const sp = proj(st.x, 0.15, st.z);
          const rr = Math.max(8, st.radius * scale * 0.72);
          ctx.save();
          ctx.globalAlpha = 0.24 + (st.wetness || 0) * 0.28;
          ctx.fillStyle = st.colorHex || '#ff9632';
          ctx.beginPath(); ctx.ellipse(sp[0], sp[1], rr, rr * sinP, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }

      // Live snap preview ghost
      if (state.dragPreview && state.dragPreview.pos) {
        const dp = state.dragPreview;
        for (const [cx, cy] of dp.cells) {
          drawPrism2D(-h + (dp.pos.x + cx + 0.5) * cs, -h + (dp.pos.y + cy + 0.5) * cs, cs * 0.88, cs * 0.88, 0.15, 0.16,
            dp.valid ? 'rgba(50,212,125,0.48)' : 'rgba(255,123,71,0.38)', 'transparent', dp.valid ? '#1d9c58' : '#d65120');
        }
      }

      // Sliding Stainless Steel Rails + Acoustic Room Partition Wall (x = 7.25)
      drawPrism2D(6.7, -0.95, 7.2, 0.14, 0, 0.1, '#c3cfd9', '#7f8f9f', '#6b7b8c');
      drawPrism2D(6.7, 0.95, 7.2, 0.14, 0, 0.1, '#c3cfd9', '#7f8f9f', '#6b7b8c');
      drawPrism2D(7.25, -3.55, 0.36, 3.6, 0, 1.45, '#eadcc6', '#c5b193', '#a69172');
      drawPrism2D(7.25, 3.65, 0.36, 3.8, 0, 1.45, '#eadcc6', '#c5b193', '#a69172');
      drawPrism2D(7.25, 0, 0.44, 3.5, 1.18, 1.48, '#ccd6e0', '#8b9ba9', '#5f6f7e');

      // Compact Sleek Stainless Container Tub
      drawPrism2D(state.containerX, 0, 1.48, 2.05, 0, 0.86, '#d9e3ec', '#8f9fad', '#5b6c7c');
      drawPrism2D(state.containerX, 0, 1.18, 1.72, 0.68, 0.68, '#697887', '#4e5c69', '#4a5765');
      drawPrism2D(state.containerX + 0.84, 0, 0.16, 1.05, 0.45, 0.66, '#f0c45d', '#a5791e', '#7c5912');
      const ledCol = state.containerCount > 0 ? '#36db7a' : '#9aa4ae';
      drawPrism2D(state.containerX, 1.04, 0.40, 0.12, 0.74, 0.86, ledCol, ledCol, '#2e3a46');
      if (wv && wv.containerItems) {
        wv.containerItems.slice(-6).forEach((it, idx) => {
          const ox = ((idx % 2) - 0.5) * 0.44, oz = (((idx / 2) | 0) - 0.6) * 0.46;
          const col = C.PALETTE[(it.colorIdx || 0) % C.PALETTE.length];
          const cj = BEM.WorldStore ? BEM.WorldStore.deriveChromaJuice(col) : { juiceHex: '#886644' };
          drawPrism2D(state.containerX + ox, oz, 0.36, 0.36, 0.68, 0.92, col, cj.juiceHex, '#ffffff');
        });
      }

      // Station B: The Kitchen Counter & Machines
      const kx = C.STATIONS.kitchenX;
      drawPrism2D(kx, -0.2, 10.0, 6.8, 0, 0.08, '#dde5ed', '#9baab8', '#7f8f9f');
      drawPrism2D(kx, 0, C.PHYSICS.boardHalfW * 2, C.PHYSICS.boardHalfD * 2, 0.05, 0.16, '#e2ba86', '#9e6b36', '#855524');

      // Persistent Drying Kitchen Puddles (Module 6.1)
      if (wv && wv.kitchenPuddles) {
        for (const pd of wv.kitchenPuddles) {
          const sp = proj(pd.x, 0.17, pd.z);
          const wet = pd.wetness || 0;
          const rr = Math.max(8, pd.radius * (0.85 + wet * 0.18) * scale * 0.72);
          ctx.save();
          ctx.globalAlpha = pd.isBurn ? 0.42 : (0.18 + wet * 0.36);
          ctx.fillStyle = pd.colorHex || '#ff9632';
          ctx.beginPath(); ctx.ellipse(sp[0], sp[1], rr, rr * sinP, 0, 0, Math.PI * 2); ctx.fill();
          if (!pd.isBurn && wet > 0.18) {
            ctx.fillStyle = 'rgba(255,255,255,0.6)';
            ctx.beginPath(); ctx.ellipse(sp[0] - rr * 0.25, sp[1] - rr * 0.2 * sinP, rr * 0.22, rr * 0.11 * sinP, -0.3, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      }

      // Auto-Grinding Meat Grinder (Module 6.2)
      const gx = kx + C.GRINDER.xOffset, gz = C.GRINDER.zPos;
      const gJob = wv && wv.grinder && wv.grinder.activeJob;
      drawPrism2D(gx, gz, 1.18, 1.12, 0.08, 0.76, '#cdd8e3', '#7a8a98', '#4d5d6b');
      drawPrism2D(gx, gz, 0.78, 0.78, 0.76, 1.12, gJob ? gJob.colorHex : '#5a6672', '#4a5662', '#39434d');
      drawPrism2D(gx + 0.68, gz + 0.25, 0.42, 0.32, 0.25, 0.52, '#f0c45d', '#a5791e', '#6f4f12');
      drawPrism2D(gx, gz + 0.56, 0.38, 0.12, 0.62, 0.74, gJob ? '#36db7a' : '#7a8a98', '#333', '#222');

      // Extruded Chroma-Jelly Ribbons on Kitchen counter
      if (wv && wv.grinder && wv.grinder.ribbons) {
        for (const r of wv.grinder.ribbons) {
          const p1 = proj(r.x - Math.cos(r.rotY) * r.len * 0.5, 0.18, r.z - Math.sin(r.rotY) * r.len * 0.5);
          const p2 = proj(r.x + Math.cos(r.rotY) * r.len * 0.5, 0.18, r.z + Math.sin(r.rotY) * r.len * 0.5);
          ctx.strokeStyle = r.colorHex || '#ff9632';
          ctx.lineWidth = Math.max(4, scale * 0.11);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
        }
      }

      // Other Kitchen Loop Stations
      drawPrism2D(kx - 3.1, -2.95, 2.1, 1.5, 0.05, 0.28, '#4f2720', '#2b130f', '#ff7b3b');
      drawPrism2D(kx - 0.8, -3.05, 1.1, 1.1, 0.05, 0.85, state.blenderFill > 0 ? state.blenderColor : '#ccecff', '#7aa9c4', '#4d7f9c');
      drawPrism2D(kx + 1.6, -3.4, 2.8, 0.55, 0.05, 1.25, '#e8bc58', '#9e7520', '#6d4e11');
      drawPrism2D(kx + 4.05, -1.1, 1.6, 1.6, 0.05, 0.32, '#c5d1dc', '#6b7b8b', '#4d5d6d');
      drawPrism2D(kx + 4.05, -1.1, 1.2, 1.2, 0.65, 1.05, '#e8bc58', '#9e7520', '#6e4e11');
      drawPrism2D(kx + 3.9, 1.45, 1.75, 1.45, 0.05, 0.14, '#d7f7e6', '#83c9a4', '#38b27d');
      drawPrism2D(kx + 3.9, 1.45, 0.6, 0.18, 0.15, 0.16, '#29b36b', '#29b36b', '#29b36b');
      drawPrism2D(kx + 3.9, 1.45, 0.18, 0.6, 0.15, 0.16, '#29b36b', '#29b36b', '#29b36b');

      // Station C: Fidget Bowl
      const bowlC = proj(C.STATIONS.bowlX, 0.5, 0);
      ctx.fillStyle = 'rgba(202,238,255,0.52)';
      ctx.strokeStyle = '#6da6c4';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(bowlC[0], bowlC[1], C.PHYSICS.bowlRadius * scale * 0.82, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();

      // Draw ALL Living Extruded Pieces with 1:1 Polygon-Clipped UV-Locked Faces, Plastic Dents & Bruises!
      const drawPolyPiece = (p, isKitchen) => {
        if (!p || !p.poly || p.inContainer || p.gone) return;
        const poly = p.deformedPoly || p.poly;
        const baseHex = C.PALETTE[(p.colorIdx || 0) % C.PALETTE.length];
        const cj = BEM.WorldStore ? BEM.WorldStore.deriveChromaJuice(baseHex) : { juiceHex: '#886644', brightHex: '#ffddaa' };
        const col = p.cookLevel >= 0.72 ? '#6a2f18' : baseHex;
        const fScale = isKitchen ? (p.body ? p.body.footprintScale : 1) : (p.scale || 1);
        const hScale = isKitchen ? (p.body ? p.body.heightScale : 1) : 1;
        const depth = (p.extrudeH || C.SLAB.depth) * hScale;
        const rot = isKitchen && p.body ? p.body.rotY : 0;
        const cr = Math.cos(rot), sr = Math.sin(rot);
        const jx = p._tremorX || 0, jz = p._tremorZ || 0;
        const toW = pt => [
          p.wx + jx + (pt[0] * cr - pt[1] * sr) * fScale,
          p.wz + jz + (pt[0] * sr + pt[1] * cr) * fScale
        ];
        const basePts = poly.map(pt => { const [wx, wz] = toW(pt); return proj(wx, p.wy || 0.14, wz); });
        const topPts = poly.map(pt => { const [wx, wz] = toW(pt); return proj(wx, (p.wy || 0.14) + depth, wz); });

        // Contact shadow
        ctx.fillStyle = 'rgba(68,38,14,0.22)';
        ctx.beginPath();
        basePts.forEach((s, idx) => idx === 0 ? ctx.moveTo(s[0] + 4, s[1] + 6) : ctx.lineTo(s[0] + 4, s[1] + 6));
        ctx.closePath(); ctx.fill();

        // Extruded side walls (glossy Chroma-Jelly interior when cut — ZERO red blood!)
        ctx.fillStyle = p.cookLevel >= 0.72 ? '#36160b' : (p.isCut ? cj.juiceHex : cj.bruiseHex || '#5a3a26');
        for (let i = 0; i < basePts.length; i++) {
          const j = (i + 1) % basePts.length;
          ctx.beginPath();
          ctx.moveTo(topPts[i][0], topPts[i][1]);
          ctx.lineTo(topPts[j][0], topPts[j][1]);
          ctx.lineTo(basePts[j][0], basePts[j][1]);
          ctx.lineTo(basePts[i][0], basePts[i][1]);
          ctx.closePath(); ctx.fill();
        }

        // Top glossy jelly fill
        ctx.fillStyle = col;
        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        topPts.forEach((s, idx) => idx === 0 ? ctx.moveTo(s[0], s[1]) : ctx.lineTo(s[0], s[1]));
        ctx.closePath(); ctx.fill(); ctx.stroke();

        // Direct vector 1:1 Polygon-Clipped Overlay (UV-locked bisected face + bruises + scores + fissures + cut lip!)
        const topY = (p.wy || 0.14) + depth + 0.02;
        const localToScreen = (lx, lz) => {
          const [wx, wz] = toW([lx, lz]);
          return proj(wx, topY, wz);
        };
        const scU = fScale * scale;
        const scV = fScale * scale * sinP;
        const lastAnim = (p.vis && p.vis.lastAnim) || { time: wv ? wv.time : 0 };
        BEM.Faces.drawPieceTopOverlay2D(ctx, p, topPts, localToScreen, scU, scV, {
          ...lastAnim,
          extraRot: rot
        });
      };

      if (wv && wv.puzzlePieces) wv.puzzlePieces.forEach(p => drawPolyPiece(p, false));
      if (wv && wv.kitchenPieces) wv.kitchenPieces.forEach(p => drawPolyPiece(p, true));

      if (wv && wv.bowlItems && wv.bowlItems.length) {
        for (const it of wv.bowlItems) {
          const s = proj(it.x, it.y, it.z);
          const r = Math.max(8, (it.size || 0.34) * scale * 0.48);
          if (it.kind === 'eye') {
            ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#281a12'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#281a12'; ctx.beginPath(); ctx.arc(s[0] + 2, s[1], r * 0.45, 0, Math.PI * 2); ctx.fill();
          } else {
            const col = C.PALETTE[(it.colorIdx || 0) % C.PALETTE.length];
            ctx.fillStyle = col; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          }
        }
      }

      if (wv && wv.kitchenDiceCubes) {
        for (const d of wv.kitchenDiceCubes) {
          const s = proj(d.x, d.y + 0.12, d.z);
          const r = Math.max(5, (d.size || 0.8) * scale * 0.14);
          const col = C.PALETTE[(d.colorIdx || 0) % C.PALETTE.length];
          const cj = BEM.WorldStore ? BEM.WorldStore.deriveChromaJuice(col) : { juiceHex: '#886644' };
          ctx.fillStyle = col;
          ctx.strokeStyle = cj.juiceHex; ctx.lineWidth = 2;
          ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
          ctx.strokeRect(s[0] - r, s[1] - r, r * 2, r * 2);
        }
      }

      if (wv && wv.kitchenLooseEyes) {
        for (const e of wv.kitchenLooseEyes) {
          const s = proj(e.x, e.y + 0.14, e.z);
          const r = Math.max(6, scale * 0.12);
          ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#281a12'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#281a12';
          ctx.beginPath(); ctx.arc(s[0] + 2, s[1], r * 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }

      for (const sw of state.sweeps) {
        const a = proj(sw.x1, 0.5, sw.z1), b = proj(sw.x2, 0.5, sw.z2);
        ctx.strokeStyle = sw.color; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      for (const pt of state.particles) {
        const s = proj(pt.x, pt.y, pt.z);
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(2.5, pt.size * scale * 0.08), 0, Math.PI * 2); ctx.fill();
      }
    }

    initWorld3D();
    resize();

    return {
      CONFIG,
      camState,
      state,
      refs,
      webglOk,
      resize,
      setStationFraming,
      rebuildTrayMesh,
      syncTrayStains,
      syncKitchenPuddles,
      buildPieceVisual,
      rebuildPieceVisual,
      destroyPieceVisual,
      updatePieceTopCap,
      syncContainerVisual,
      addTowerTile,
      addTrophyMosaic,
      emitParticles,
      addBladeSweep,
      addBoardStain,
      screenToBoardXZ,
      stepAndRender
    };
  }

  BEM.Engine3D = { CONFIG, createEngine };
})(typeof window !== 'undefined' ? window : globalThis);
