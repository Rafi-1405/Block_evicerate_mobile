/* Block Eviscerate Mobile — Phase 1 PBR Orthographic 3D Engine (Three.js r128 + Custom GLSL)
 * Implements:
 * 1. Dual-Group MeshPhysicalMaterial blocks: Group 0 = Living Dermis Skin (micro-pore normal/roughness,
 *    SSS wrap glow, real-time vertex-shader Skin-Tenting + stress-whitening); Group 1 = 4-Layer Wet Meat
 *    Cross-Section ONLY on freshly severed ragged cut walls (uncut perimeter walls stay Group 0 skin!)
 * 2. Pronounced ragged bevels (bevelSegments = 5) + cut-normal vertex noise for Orthographic visibility
 * 3. 3D Elastic Verlet Sinew Bridges (6-10 tapered QuadraticBezier TubeGeometry strands, 180ms recoil + sequential snap)
 * 4. Real Shadow-Casting Rig (PCFSoftShadowMap, 1024x1024 DirectionalLight + warm Kitchen SpotLight)
 * 5. End-Grain Butcher Block + Persistent Viscous `decalCanvas` fluid pools (3-second wet -> matte drying)
 * 6. Complete Articulated Multi-Part 3D Procedural Mincer (Lathe hopper, ribbed cast-iron body,
 *    perforated die-plate, rotating crank handle, and live extruding meat ribbons)
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MAX_DPR: 1.5,
    SWEEP_LIFETIME: 0.34,
    PARTICLE_GRAVITY: -18,
    TOP_CAP_REDRAW_SEC: 0.055
  };

  function createEngine(canvas) {
    const C = BEM.CONFIG;
    const P = C.PBR_RENDER || {};
    const width = () => Math.max(320, canvas.clientWidth || window.innerWidth || 390);
    const height = () => Math.max(320, canvas.clientHeight || window.innerHeight || 844);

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
      parallaxYaw: 0,
      parallaxPitch: 0,
      wantParallaxYaw: 0,
      wantParallaxPitch: 0,
      juiceShakeX: 0,
      juiceShakeY: 0,
      juiceRoll: 0,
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
        renderer.setClearColor('#efe2cd', 1);
        // Phase 1.3: Real Soft Shadow-Casting Rig & Filmic PBR Tone Mapping
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        if (THREE.ACESFilmicToneMapping !== undefined) {
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.06;
        }
        if ('outputEncoding' in renderer && THREE.sRGBEncoding !== undefined) {
          renderer.outputEncoding = THREE.sRGBEncoding;
        }
        scene = new THREE.Scene();
        scene.fog = new THREE.Fog('#efe2cd', 34, 72);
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
      shaderTime: 0,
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
      sinews: [],      // Phase 1.2: Active 3D Verlet elastic sinew bridges!
      diceCubes: [],
      looseEyes: [],
      trophyTiles: [],
      hintGuide: null,
      dragPreview: null,
      activeTentPiece: null,
      hoverTelegraph: null,
      bladePose: null,
      activeToolPose: null,
      activeToolGrimeHex: '#ff9632',
      chuteState: { lidOpen: 0, hoverProx: 0, gulpPulse: 0 },
      sweeperState: { active: false, x: 10.15, progress: 0 },
      iblEnabled: false
    };

    const refs = {
      sceneRoots: null,
      sceneSwitcher: null,
      toolRig3D: null,
      pickupDrip: null,
      trashChuteGroup: null,
      sweeperGroup: null,
      hemiLight: null,
      keyDirLight: null,
      keyDirTarget: null,
      kitchenSpotLight: null,
      kitchenSpotTarget: null,
      rimLight: null,
      kitchenEnv: null,
      kitchenLightingRig: null,
      visceraSystem: null,
      telegraphGroup: null,
      bladePropGroup: null,
      trayGroup: null,
      trayInsetSurface: null,
      containerGroup: null,
      containerLidPivot: null,
      containerLedMat: null,
      containerContentsGroup: null,
      conveyorGroup: null,
      conveyorBeltTex: null,
      kitchenBoardSurface: null,
      kitchenDecalMesh: null,
      grinderGroup: null,
      grinderAuger: null,
      grinderCrankPivot: null,
      grinderLedMat: null,
      grinderHopperBlock: null,
      grinderNozzleStrands: [],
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
      sinewGroup: null,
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
          if (Array.isArray(obj.material)) {
            obj.material.forEach(m => {
              if (m && !m.userData?.sharedMat && m.dispose) m.dispose();
            });
          } else {
            if (obj.material.map && !obj.userData.sharedTex && obj.material.map.dispose) obj.material.map.dispose();
            if (obj.material.dispose) obj.material.dispose();
          }
        }
      });
    }

    /* Convert 2D polygon [[x,z],...] -> smooth rounded THREE.Shape (preserves jagged cut teeth!) */
    function polygonToShape(poly, cornerRadius = 0.05) {
      const shape = new THREE.Shape();
      const n = poly.length;
      if (n < 3) return shape;
      const useR = n > 14 ? Math.min(0.014, cornerRadius) : cornerRadius;
      for (let i = 0; i < n; i++) {
        const prev = poly[(i + n - 1) % n];
        const curr = poly[i];
        const next = poly[(i + 1) % n];
        const d1x = prev[0] - curr[0], d1y = prev[1] - curr[1];
        const d2x = next[0] - curr[0], d2y = next[1] - curr[1];
        const l1 = Math.hypot(d1x, d1y), l2 = Math.hypot(d2x, d2y);
        const r = Math.min(useR, l1 * 0.28, l2 * 0.28);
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

    /* Distance & projection from 2D point (px, pz) onto a jagged cut edge record { a, b, jagged } */
    function projectOntoCutEdges(px, pz, cutEdges) {
      let bestDist = Infinity;
      let bestAlong = 0;
      let bestNx = 0, bestNz = 0;
      for (let c = 0; c < cutEdges.length; c++) {
        const ce = cutEdges[c];
        const pts = (ce.jagged && ce.jagged.length >= 2) ? ce.jagged : [ce.a, ce.b];
        let accum = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const x1 = pts[i][0], z1 = pts[i][1];
          const x2 = pts[i + 1][0], z2 = pts[i + 1][1];
          const dx = x2 - x1, dz = z2 - z1;
          const segLen = Math.hypot(dx, dz);
          if (segLen < 1e-5) continue;
          const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / (segLen * segLen)));
          const qx = x1 + dx * t, qz = z1 + dz * t;
          const d = Math.hypot(px - qx, pz - qz);
          if (d < bestDist) {
            bestDist = d;
            bestAlong = accum + t * segLen;
            bestNx = -dz / segLen;
            bestNz = dx / segLen;
          }
          accum += segLen;
        }
      }
      return { dist: bestDist, along: bestAlong, nx: bestNx, nz: bestNz };
    }

    /* Phase 1.1: Partition ExtrudeGeometry so:
     * - Group 0 (`outerSkinMat`): Front/back caps + ALL uncut original perimeter side walls & bevels!
     * - Group 1 (`exposedMeatMat`): ONLY freshly severed cut walls & ragged cut bevels, enriched with
     *   `aMeatUV` seam attributes + subtle organic vertex-noise bulge for Orthographic visibility!
     */
    function partitionExtrudeCutGeometry(geo, piece, totalH, bevelSize) {
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      const uvAttr = geo.attributes.uv;
      const vertCount = posAttr.count;
      const meatUV = new Float32Array(vertCount * 2);

      const cutEdges = (piece.faceRig && piece.faceRig.cutEdges) || piece.cutEdges || [];
      if (!piece.isCut || !cutEdges.length || geo.groups.length < 2) {
        geo.clearGroups();
        geo.addGroup(0, vertCount, 0);
        geo.setAttribute('aMeatUV', new THREE.BufferAttribute(meatUV, 2));
        return { skinVerts: vertCount, meatVerts: 0 };
      }

      const capGroup = geo.groups[0];
      const sideGroup = geo.groups[1];
      const sideStart = sideGroup.start;
      const sideEnd = sideStart + sideGroup.count;
      const posArr = posAttr.array;
      const normArr = normAttr.array;
      const uvArr = uvAttr ? uvAttr.array : null;

      // Threshold includes bevel horizontal reach + jagged tooth tolerance
      const cutThresh = bevelSize * 1.45 + 0.075;
      const noiseAmp = P.cutNoiseDisplacement !== undefined ? P.cutNoiseDisplacement : 0.036;
      const polyCen = BEM.PolyCut.polygonCentroid(piece.deformedPoly || piece.poly);

      const skinPos = [], skinNorm = [], skinUv = [];
      const meatPos = [], meatNorm = [], meatUv = [], meatSeamUv = [];

      for (let v = sideStart; v < sideEnd; v += 3) {
        const i0 = v * 3, i1 = (v + 1) * 3, i2 = (v + 2) * 3;
        const cx = (posArr[i0] + posArr[i1] + posArr[i2]) / 3;
        const cy = (posArr[i0 + 1] + posArr[i1 + 1] + posArr[i2 + 1]) / 3;
        const cz = (posArr[i0 + 2] + posArr[i1 + 2] + posArr[i2 + 2]) / 3;
        // Average triangle normal horizontal component ensures flat top/bottom inner cap triangles stay skin!
        const avgNy = Math.abs((normArr[i0 + 1] + normArr[i1 + 1] + normArr[i2 + 1]) / 3);
        const pr = projectOntoCutEdges(cx, cz, cutEdges);

        const isCutFace = pr.dist <= cutThresh && avgNy < 0.94;
        if (!isCutFace) {
          for (let k = 0; k < 3; k++) {
            const pk = (v + k) * 3, uk = (v + k) * 2;
            skinPos.push(posArr[pk], posArr[pk + 1], posArr[pk + 2]);
            skinNorm.push(normArr[pk], normArr[pk + 1], normArr[pk + 2]);
            if (uvArr) skinUv.push(uvArr[uk], uvArr[uk + 1]);
          }
        } else {
          // Ensure outward normal points away from polygon centroid
          let outX = cx - polyCen[0], outZ = cz - polyCen[1];
          if (outX * pr.nx + outZ * pr.nz < 0) {
            outX = -pr.nx; outZ = -pr.nz;
          } else {
            outX = pr.nx; outZ = pr.nz;
          }
          for (let k = 0; k < 3; k++) {
            const pk = (v + k) * 3, uk = (v + k) * 2;
            let vx = posArr[pk], vy = posArr[pk + 1], vz = posArr[pk + 2];
            const vp = projectOntoCutEdges(vx, vz, cutEdges);
            const vNormH = Math.max(0, Math.min(1, vy / Math.max(0.08, totalH)));
            // Organic ragged meat bulge along cut wall & bevel so OrthographicCamera sees lush thick meat!
            const midBulge = Math.sin(Math.PI * vNormH);
            const nWave = Math.sin(vp.along * 19.0 + vy * 15.0 + piece.id) * 0.55 +
                          Math.cos(vp.along * 33.0 - vy * 21.0) * 0.45;
            const disp = (midBulge * 0.62 + nWave * 0.38 * midBulge) * noiseAmp;
            vx += outX * disp;
            vz += outZ * disp;

            meatPos.push(vx, vy, vz);
            meatNorm.push(normArr[pk], normArr[pk + 1], normArr[pk + 2]);
            if (uvArr) meatUv.push(uvArr[uk], uvArr[uk + 1]);
            meatSeamUv.push(vp.along, vNormH);
          }
        }
      }

      // Write re-ordered side triangles back into geometry buffers
      let pOut = sideStart * 3;
      let uOut = sideStart * 2;
      const skinSideCount = skinPos.length / 3;
      const meatSideCount = meatPos.length / 3;

      for (let i = 0; i < skinPos.length; i++) {
        posArr[pOut + i] = skinPos[i];
        normArr[pOut + i] = skinNorm[i];
      }
      if (uvArr) {
        for (let i = 0; i < skinUv.length; i++) uvArr[uOut + i] = skinUv[i];
      }

      const meatPosOffset = pOut + skinPos.length;
      const meatUvOffset = uOut + skinUv.length;
      for (let i = 0; i < meatPos.length; i++) {
        posArr[meatPosOffset + i] = meatPos[i];
        normArr[meatPosOffset + i] = meatNorm[i];
      }
      if (uvArr) {
        for (let i = 0; i < meatUv.length; i++) uvArr[meatUvOffset + i] = meatUv[i];
      }
      for (let i = 0; i < meatSeamUv.length; i++) {
        meatUV[meatUvOffset + i] = meatSeamUv[i];
      }

      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
      if (uvAttr) uvAttr.needsUpdate = true;

      const totalSkinVerts = capGroup.count + skinSideCount;
      geo.clearGroups();
      geo.addGroup(0, totalSkinVerts, 0);
      if (meatSideCount > 0) {
        geo.addGroup(totalSkinVerts, meatSideCount, 1);
      }
      geo.setAttribute('aMeatUV', new THREE.BufferAttribute(meatUV, 2));
      return { skinVerts: totalSkinVerts, meatVerts: meatSideCount };
    }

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

    /* Build Dual-Group PBR Beveled Block (`[outerSkinMat, exposedMeatMat]`, ZERO MeshMatcapMaterial!) */
    function buildPieceVisual(piece) {
      const poly = piece.deformedPoly || piece.poly;
      if (!webglOk) {
        return { is2D: true, lastAnim: { time: 0, blink: false, lookX: 0, lookY: 0 }, capDirty: true, tentStrength: 0 };
      }

      const group = new THREE.Group();
      const S = C.SLAB;
      const depth = Math.max(S.minHeight, (piece.extrudeH || S.depth));
      const bevelT = Math.min(S.bevelThickness, depth * 0.28);
      const bevelS = S.bevelSize;
      const totalH = depth + bevelT * 2;
      const shape = polygonToShape(poly, piece.isCut ? 0.022 : 0.068);

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevelT,
        bevelSize: bevelS,
        bevelSegments: Math.max(4, S.bevelSegments || 5),
        curveSegments: S.curveSegments
      });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, bevelT, 0);

      const partStats = partitionExtrudeCutGeometry(geo, piece, totalH, bevelS);

      // Material 0: Living Dermis Skin (per-piece instance so real-time Skin-Tenting uniforms isolate cleanly!)
      const isCharred = (piece.cookLevel || 0) >= 0.72;
      const outerSkinMat = isCharred
        ? BEM.PBR.getCharMaterial()
        : BEM.PBR.createPieceSkinMaterial(piece.colorIdx);
      if (isCharred) outerSkinMat.userData.sharedMat = true;

      // Material 1: 4-Layer Wet Meat Cross-Section (per-piece on cut blocks for individual wetness clearcoat decay 0.06 -> 0.52!)
      const exposedMeatMat = isCharred
        ? BEM.PBR.getCharMaterial()
        : (piece.isCut && BEM.PBR.createPieceExposedMeatMaterial
          ? BEM.PBR.createPieceExposedMeatMaterial(piece.colorIdx)
          : BEM.PBR.getExposedMeatMaterial(piece.colorIdx));
      if (isCharred || !piece.isCut) exposedMeatMat.userData.sharedMat = true;

      const slabMesh = new THREE.Mesh(geo, [outerSkinMat, exposedMeatMat]);
      slabMesh.castShadow = true;
      slabMesh.receiveShadow = true;
      group.add(slabMesh);

      // Phase 3: Real 3D Articulated Stubby Arms & Legs!
      const baseHex = C.PALETTE[(piece.colorIdx || 0) % C.PALETTE.length];
      let limbsGroup = null;
      if (BEM.LimbsAnimP3 && BEM.LimbsAnimP3.buildLimbsGroup3D) {
        limbsGroup = BEM.LimbsAnimP3.buildLimbsGroup3D(piece, baseHex);
        if (limbsGroup) group.add(limbsGroup);
      }

      // 1:1 Polygon-Matched Top-Cap Overlay (UV-locked bisected face + sub-surface bruises + scores)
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
      topCapMesh.position.y = totalH + 0.006;
      topCapMesh.renderOrder = 3;
      group.add(topCapMesh);

      if (piece.stapled) {
        const stGeo = new THREE.BoxGeometry(0.42, 0.04, 0.08);
        const stMesh = new THREE.Mesh(stGeo, BEM.PBR.getMetalMaterial());
        stMesh.userData.sharedMat = true;
        stMesh.castShadow = true;
        stMesh.position.set(0, totalH + 0.025, 0);
        group.add(stMesh);
      }
      if (piece.drillHoles && piece.drillHoles.length) {
        const hMat = new THREE.MeshBasicMaterial({ color: '#24151c' });
        for (const [hx, hz] of piece.drillHoles) {
          const hMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 12), hMat);
          hMesh.position.set(hx, totalH + 0.005, hz);
          group.add(hMesh);
        }
      }
      if (piece.hasSpringLegs) {
        const spMat = BEM.PBR.getMetalMaterial('#e3b24c');
        spMat.userData.sharedMat = true;
        for (const sx of [-0.22, 0.22]) {
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), spMat);
          sp.userData.sharedMat = true;
          sp.castShadow = true;
          sp.position.set(sx, -0.08, 0);
          group.add(sp);
        }
      }

      // Subtle ambient contact shadow grounds piece even during air lift
      const b = BEM.PolyCut.polygonBounds(poly);
      const sGeo = new THREE.PlaneGeometry(Math.max(0.65, b.w * 1.15), Math.max(0.65, b.h * 1.15));
      sGeo.rotateX(-Math.PI / 2);
      const sMat = new THREE.MeshBasicMaterial({
        map: BEM.PBR.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.28
      });
      sMat.userData.sharedTex = true;
      const shadow = new THREE.Mesh(sGeo, sMat);
      shadow.position.y = 0.014;
      shadow.renderOrder = 1;
      const roomKey = (piece.roomLocation === 'kitchen' || piece.body) ? 'kitchen' : 'puzzle';
      const parentRoot = (refs.sceneRoots && refs.sceneRoots[roomKey]) ? refs.sceneRoots[roomKey] : scene;
      parentRoot.add(shadow);
      parentRoot.add(group);

      return {
        group,
        slabMesh,
        limbsGroup,
        skinMat: outerSkinMat,
        meatMat: exposedMeatMat,
        partStats,
        topCapMesh,
        topCanvas,
        topTex,
        shadow,
        roomKey,
        depth: totalH,
        lastCapDraw: -1,
        capDirty: true,
        tentStrength: 0
      };
    }

    function destroyPieceVisual(vis) {
      if (!vis) return;
      if (webglOk && !vis.is2D) {
        if (vis.group) {
          if (vis.group.parent) vis.group.parent.remove(vis.group);
          else scene.remove(vis.group);
          disposeMeshTree(vis.group);
        }
        if (vis.shadow) {
          if (vis.shadow.parent) vis.shadow.parent.remove(vis.shadow);
          else scene.remove(vis.shadow);
          disposeMeshTree(vis.shadow);
        }
      }
    }

    /* Phase 1.2: Real-Time Vertex-Shader Skin-Tenting & Stress-Whitening Uniform Control */
    function setPieceSkinTenting(piece, localX, localZ, dirX, dirZ, pullStrength) {
      if (state.activeTentPiece && state.activeTentPiece !== piece) {
        clearPieceSkinTenting(state.activeTentPiece);
      }
      if (!piece || !piece.vis) return;
      state.activeTentPiece = pullStrength > 0.001 ? piece : null;
      piece.vis.tentStrength = pullStrength;
      piece.vis.tentLocal = { x: localX, z: localZ, dx: dirX, dz: dirZ };
      const u = piece.vis.skinMat && piece.vis.skinMat.userData && piece.vis.skinMat.userData.skinUniforms;
      if (u && u.uBladePos && u.uBladeDir) {
        u.uBladePos.value.set(localX, localZ);
        const l = Math.hypot(dirX, dirZ) || 1;
        u.uBladeDir.value.set(dirX / l, dirZ / l);
        u.uPullStrength.value = Math.max(0, Math.min(1, pullStrength));
      }
    }

    function clearPieceSkinTenting(piece) {
      const target = piece || state.activeTentPiece;
      if (!target || !target.vis) return;
      target.vis.tentStrength = 0;
      const u = target.vis.skinMat && target.vis.skinMat.userData && target.vis.skinMat.userData.skinUniforms;
      if (u && u.uPullStrength) u.uPullStrength.value = 0;
      if (state.activeTentPiece === target) state.activeTentPiece = null;
    }

    /* Phase 1.2: Spawn 6-10 Tapered 3D Elastic Verlet Sinew Bridges Anchored Directly to Separating Meat Walls! */
    function spawnSinewStrands(opts) {
      const minC = P.sinewMinCount || 6;
      const maxC = P.sinewMaxCount || 10;
      const count = opts.count || (minC + Math.floor(Math.random() * (maxC - minC + 1)));
      const x1 = opts.x1, z1 = opts.z1, x2 = opts.x2, z2 = opts.z2;
      const nx = opts.nx || 1, nz = opts.nz || 0;
      const colorIdx = opts.colorIdx || 0;
      const slabH = opts.height || (C.SLAB.depth + C.SLAB.bevelThickness * 2);
      const baseY = opts.baseY !== undefined ? opts.baseY : 0.10;
      const recoilDur = P.sinewRecoilSec || 0.18;
      const snapEnd = P.sinewSnapEndSec || 0.36;
      const pieceA = opts.pieceA || null;
      const pieceB = opts.pieceB || null;
      const mat = webglOk ? BEM.PBR.getSinewStrandMaterial(colorIdx) : null;
      const hex = C.PALETTE[colorIdx % C.PALETTE.length];
      const layers = BEM.PBR.computeMeatLayerColors(hex, P.meatMode || 'chroma-meat');
      const dropletHex = BEM.PBR.rgbStr(layers.muscleMid);
      const highlightHex = BEM.PBR.rgbStr(layers.fascia);

      const worldToPieceLocal = (piece, wx, wz) => {
        if (!piece) return null;
        const bx = piece.body ? piece.body.x : piece.wx;
        const bz = piece.body ? piece.body.z : piece.wz;
        const rot = piece.body ? piece.body.rotY : 0;
        const sc = piece.body ? piece.body.footprintScale : (piece.scale || 1);
        const cs = Math.cos(-rot), sn = Math.sin(-rot);
        const dx = (wx - bx) / Math.max(0.2, sc), dz = (wz - bz) / Math.max(0.2, sc);
        return [dx * cs - dz * sn, dx * sn + dz * cs];
      };

      for (let i = 0; i < count; i++) {
        const u = (i + 0.35 + Math.random() * 0.3) / count;
        const cx = x1 + (x2 - x1) * u;
        const cz = z1 + (z2 - z1) * u;
        const yFrac = 0.20 + ((i * 0.618) % 0.68);
        const yOff = baseY + slabH * yFrac;
        const maxSep = 0.38 + Math.random() * 0.28;
        const snapAt = recoilDur + (i / Math.max(1, count - 1)) * (snapEnd - recoilDur) + Math.random() * 0.02;

        const ax0 = cx - nx * 0.03, az0 = cz - nz * 0.03;
        const bx0 = cx + nx * 0.03, bz0 = cz + nz * 0.03;

        const strand = {
          ax: ax0, ay: yOff, az: az0,
          bx: bx0, by: yOff + (Math.random() - 0.5) * 0.04, bz: bz0,
          pieceA,
          pieceB,
          localA: worldToPieceLocal(pieceA, ax0, az0),
          localB: worldToPieceLocal(pieceB, bx0, bz0),
          yFrac,
          slabH,
          ox: cx, oy: yOff, oz: cz,
          nx, nz,
          mx: cx, my: yOff - 0.01, mz: cz,
          pmx: cx, pmy: yOff - 0.01, pmz: cz,
          maxSep,
          recoilDur,
          snapAt,
          age: 0,
          snapped: false,
          retractAge: 0,
          snapSide: i % 2 === 0 ? -1 : 1,
          baseRadius: 0.024 + (i % 3) * 0.005,
          colorIdx,
          dropletHex,
          highlightHex,
          mesh: null
        };

        if (webglOk && refs.sinewGroup && mat) {
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(strand.ax, strand.ay, strand.az),
            new THREE.Vector3(strand.mx, strand.my, strand.mz),
            new THREE.Vector3(strand.bx, strand.by, strand.bz)
          );
          const geo = new THREE.TubeGeometry(curve, 7, strand.baseRadius, 5, false);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.sharedMat = true;
          mesh.castShadow = true;
          refs.sinewGroup.add(mesh);
          strand.mesh = mesh;
        }
        state.sinews.push(strand);
      }
      return count;
    }

    function stepSinewStrands(dt) {
      if (!state.sinews.length) return;
      const c = Math.min(0.035, dt);

      const pieceLocalToWorld = (piece, loc, yFrac, slabH) => {
        const bx = piece.body ? piece.body.x : piece.wx;
        const by = piece.body ? piece.body.y : (piece.wy || 0.14);
        const bz = piece.body ? piece.body.z : piece.wz;
        const rot = piece.body ? piece.body.rotY : 0;
        const sc = piece.body ? piece.body.footprintScale : (piece.scale || 1);
        const cs = Math.cos(rot), sn = Math.sin(rot);
        return [
          bx + (loc[0] * cs - loc[1] * sn) * sc,
          by + slabH * yFrac,
          bz + (loc[0] * sn + loc[1] * cs) * sc
        ];
      };

      for (let i = state.sinews.length - 1; i >= 0; i--) {
        const s = state.sinews[i];
        s.age += c;

        if (!s.snapped) {
          const rProg = Math.min(1.25, s.age / Math.max(0.05, s.recoilDur));
          const ease = 1 - Math.pow(Math.max(0, 1 - Math.min(1, rProg)), 2.2) + Math.max(0, rProg - 1) * 0.35;
          if (s.pieceA && s.localA && !s.pieceA.inContainer && !s.pieceA.gone) {
            const wA = pieceLocalToWorld(s.pieceA, s.localA, s.yFrac, s.slabH);
            s.ax = wA[0]; s.ay = wA[1]; s.az = wA[2];
          } else {
            s.ax = s.ox - s.nx * s.maxSep * ease;
            s.az = s.oz - s.nz * s.maxSep * ease;
          }
          if (s.pieceB && s.localB && !s.pieceB.inContainer && !s.pieceB.gone) {
            const wB = pieceLocalToWorld(s.pieceB, s.localB, s.yFrac, s.slabH);
            s.bx = wB[0]; s.by = wB[1]; s.bz = wB[2];
          } else {
            s.bx = s.ox + s.nx * s.maxSep * ease;
            s.bz = s.oz + s.nz * s.maxSep * ease;
          }

          // Verlet integration on sagging/vibrating fibrous midpoint
          const vx = (s.mx - s.pmx) * 0.82;
          const vy = (s.my - s.pmy) * 0.82;
          const vz = (s.mz - s.pmz) * 0.82;
          s.pmx = s.mx; s.pmy = s.my; s.pmz = s.mz;
          const span = Math.hypot(s.bx - s.ax, s.bz - s.az);
          const targetMx = (s.ax + s.bx) * 0.5;
          const targetMy = (s.ay + s.by) * 0.5 - Math.min(0.14, 0.05 * span);
          const targetMz = (s.az + s.bz) * 0.5;
          s.mx += vx + (targetMx - s.mx) * 0.52;
          s.my = Math.max(0.04, s.my + vy + (targetMy - s.my) * 0.45 - 2.8 * c * c);
          s.mz += vz + (targetMz - s.mz) * 0.52;

          if (s.age >= s.snapAt || span > 2.8) {
            s.snapped = true;
            s.retractAge = 0;
            if (refs.visceraSystem) {
              refs.visceraSystem.burst(s.mx, s.my, s.mz, s.colorIdx || 0, 3, { speedMult: 0.72, up: 2.8, room: s.mx > 7 ? 'kitchen' : 'puzzle' });
            } else {
              emitParticles(s.mx, s.my, s.mz, s.dropletHex, 2, { speed: 3.4, up: 3.2, size: 0.48, life: 0.42 });
            }
          }
        } else {
          // Whip retract toward surviving wall over 90ms
          s.retractAge += c;
          const k = Math.min(1, s.retractAge / 0.09);
          const anchorX = s.snapSide < 0 ? s.ax : s.bx;
          const anchorY = s.snapSide < 0 ? s.ay : s.by;
          const anchorZ = s.snapSide < 0 ? s.az : s.bz;
          if (s.snapSide < 0) {
            s.bx += (anchorX - s.bx) * 0.45;
            s.by += (anchorY - s.by) * 0.45;
            s.bz += (anchorZ - s.bz) * 0.45;
          } else {
            s.ax += (anchorX - s.ax) * 0.45;
            s.ay += (anchorY - s.ay) * 0.45;
            s.az += (anchorZ - s.az) * 0.45;
          }
          s.mx = (s.ax + s.bx) * 0.5;
          s.my = (s.ay + s.by) * 0.5 + Math.sin(k * Math.PI) * 0.04;
          s.mz = (s.az + s.bz) * 0.5;

          if (k >= 1) {
            if (s.mesh && refs.sinewGroup) {
              refs.sinewGroup.remove(s.mesh);
              if (s.mesh.geometry) s.mesh.geometry.dispose();
            }
            state.sinews.splice(i, 1);
            continue;
          }
        }

        // Rebuild thinned tapered Bezier TubeGeometry
        if (webglOk && s.mesh) {
          const stretch = Math.min(0.82, s.age / Math.max(0.08, s.snapAt));
          const rad = Math.max(0.0045, s.baseRadius * (1 - stretch * 0.74));
          const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(s.ax, s.ay, s.az),
            new THREE.Vector3(s.mx, s.my, s.mz),
            new THREE.Vector3(s.bx, s.by, s.bz)
          );
          const nextGeo = new THREE.TubeGeometry(curve, 7, rad, 5, false);
          // Pinch center waist of tube so sinew visibly necks down at mid-span!
          const pos = nextGeo.attributes.position;
          for (let v = 0; v < pos.count; v++) {
            const segIdx = Math.floor(v / 6) / 7;
            const neck = 1 - Math.sin(Math.PI * Math.min(1, segIdx)) * (0.48 * stretch);
            const pt = curve.getPoint(Math.min(1, segIdx));
            pos.setXYZ(
              v,
              pt.x + (pos.getX(v) - pt.x) * neck,
              pt.y + (pos.getY(v) - pt.y) * neck,
              pt.z + (pos.getZ(v) - pt.z) * neck
            );
          }
          if (s.mesh.geometry) s.mesh.geometry.dispose();
          s.mesh.geometry = nextGeo;
        }
      }
    }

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

    /* Phase 1.3: Build Complete Articulated Multi-Part 3D Procedural Mincer (`THREE.Group`) */
    function buildArticulatedMincerGroup(castIronMat, steelMat, brassMat, woodMat) {
      const g = new THREE.Group();

      // 1. Cast-Iron Bolted Pedestal Stand & Flanged Feet
      const standShape = new THREE.Shape();
      standShape.moveTo(-0.46, 0);
      standShape.lineTo(0.46, 0);
      standShape.lineTo(0.32, 0.42);
      standShape.lineTo(-0.32, 0.42);
      standShape.closePath();
      const standGeo = new THREE.ExtrudeGeometry(standShape, {
        depth: 0.72,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.035,
        bevelSegments: 3
      });
      standGeo.translate(0, 0, -0.36);
      const standMesh = new THREE.Mesh(standGeo, castIronMat);
      standMesh.castShadow = true;
      standMesh.receiveShadow = true;
      g.add(standMesh);

      // Base mounting plate + 4 hex bolts
      const basePlate = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.10, 0.96), castIronMat);
      basePlate.position.y = 0.05;
      basePlate.castShadow = true;
      basePlate.receiveShadow = true;
      g.add(basePlate);
      for (const [bx, bz] of [[-0.46, -0.36], [0.46, -0.36], [-0.46, 0.36], [0.46, 0.36]]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 6), steelMat);
        bolt.position.set(bx, 0.12, bz);
        g.add(bolt);
      }

      // 2. Horizontal Ribbed Auger Barrel Housing (pointing +X toward cutting board!)
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 1.18, 20), castIronMat);
      barrel.rotation.z = -Math.PI / 2;
      barrel.position.set(0.08, 0.56, 0);
      barrel.castShadow = true;
      barrel.receiveShadow = true;
      g.add(barrel);

      // Cast-iron reinforcing barrel ribs
      for (const rx of [-0.34, 0.04, 0.38]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.042, 10, 22), castIronMat);
        rib.rotation.y = Math.PI / 2;
        rib.position.set(rx, 0.56, 0);
        rib.castShadow = true;
        g.add(rib);
      }

      // 3. Lathe-Turned Flared Funnel Hopper (`THREE.LatheGeometry` bell profile!)
      const lathePts = [
        new THREE.Vector2(0.22, 0.0),
        new THREE.Vector2(0.24, 0.18),
        new THREE.Vector2(0.34, 0.36),
        new THREE.Vector2(0.50, 0.56),
        new THREE.Vector2(0.58, 0.68),
        new THREE.Vector2(0.61, 0.73),
        new THREE.Vector2(0.54, 0.74),
        new THREE.Vector2(0.46, 0.56),
        new THREE.Vector2(0.19, 0.14)
      ];
      const hopperMat = BEM.PBR.getMetalMaterial('#dce6ef', { roughness: 0.24, metalness: 0.86 });
      hopperMat.side = THREE.DoubleSide;
      const hopper = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 24), hopperMat);
      hopper.position.set(-0.04, 0.78, 0);
      hopper.castShadow = true;
      hopper.receiveShadow = true;
      g.add(hopper);

      // Dark inner throat shadow disc
      const throat = new THREE.Mesh(
        new THREE.CylinderGeometry(0.21, 0.18, 0.08, 16),
        new THREE.MeshBasicMaterial({ color: '#171c22' })
      );
      throat.position.set(-0.04, 0.90, 0);
      g.add(throat);

      // 4. Helical Internal Auger Screw (rotates down inside the hopper & barrel!)
      const augerGroup = new THREE.Group();
      augerGroup.position.set(-0.04, 0.94, 0);
      const augerCore = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 12), brassMat);
      augerGroup.add(augerCore);
      for (let k = 0; k < 3; k++) {
        const flight = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.038, 8, 16, Math.PI * 1.4), steelMat);
        flight.rotation.x = Math.PI / 2 + 0.22;
        flight.rotation.z = k * 2.1;
        flight.position.y = -0.10 + k * 0.10;
        augerGroup.add(flight);
      }
      g.add(augerGroup);
      refs.grinderAuger = augerGroup;

      // 5. Machined Front Locking Collar + Perforated Multi-Hole Die-Plate (+X output face!)
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 22), steelMat);
      collar.rotation.z = -Math.PI / 2;
      collar.position.set(0.68, 0.56, 0);
      collar.castShadow = true;
      g.add(collar);

      const dieTex = BEM.PBR.getMincerDiePlateTextures();
      const dieFaceMat = new THREE.MeshPhysicalMaterial({
        map: dieTex ? dieTex.map : null,
        metalness: 0.78,
        roughness: 0.28,
        clearcoat: 0.3
      });
      const diePlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.05, 22),
        [steelMat, dieFaceMat, steelMat]
      );
      diePlate.rotation.z = -Math.PI / 2;
      diePlate.position.set(0.76, 0.56, 0);
      g.add(diePlate);

      // Status LED on front housing
      refs.grinderLedMat = new THREE.MeshBasicMaterial({ color: '#7a8a98' });
      const gLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.10), refs.grinderLedMat);
      gLed.position.set(0.18, 0.88, 0.38);
      g.add(gLed);

      // 6. Articulated Rear Rotating Crank Handle (`grinderCrankPivot`)!
      const crankPivot = new THREE.Group();
      crankPivot.position.set(-0.56, 0.56, 0);

      // Rear drive shaft axle
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 12), steelMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.x = -0.08;
      crankPivot.add(axle);

      // Beveled S-curved cast-iron crank arm
      const armShape = new THREE.Shape();
      armShape.absarc(0, 0, 0.12, Math.PI * 0.5, Math.PI * 1.5, false);
      armShape.lineTo(0.08, -0.58);
      armShape.absarc(0, -0.58, 0.10, 0, Math.PI, true);
      armShape.lineTo(-0.12, 0);
      const armGeo = new THREE.ExtrudeGeometry(armShape, {
        depth: 0.08,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2
      });
      armGeo.rotateY(Math.PI / 2);
      armGeo.translate(-0.22, 0, 0);
      const armMesh = new THREE.Mesh(armGeo, castIronMat);
      armMesh.castShadow = true;
      crankPivot.add(armMesh);

      // Brass ferrule + turned hardwood crank grip handle
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12), brassMat);
      ferrule.rotation.z = Math.PI / 2;
      ferrule.position.set(-0.26, -0.58, 0);
      crankPivot.add(ferrule);

      const gripPts = [
        new THREE.Vector2(0.04, 0.0),
        new THREE.Vector2(0.085, 0.08),
        new THREE.Vector2(0.095, 0.22),
        new THREE.Vector2(0.075, 0.36),
        new THREE.Vector2(0.045, 0.42),
        new THREE.Vector2(0.0, 0.44)
      ];
      const grip = new THREE.Mesh(new THREE.LatheGeometry(gripPts, 14), woodMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(-0.30, -0.58, 0);
      grip.castShadow = true;
      crankPivot.add(grip);

      g.add(crankPivot);
      refs.grinderCrankPivot = crankPivot;

      // 7. Wobbling victim block inside hopper throat while grinding
      refs.grinderHopperBlock = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.50, 0.50), BEM.PBR.getSharedSkinMaterial(0));
      refs.grinderHopperBlock.position.set(-0.04, 1.32, 0);
      refs.grinderHopperBlock.castShadow = true;
      refs.grinderHopperBlock.visible = false;
      g.add(refs.grinderHopperBlock);

      // 8. Dynamic Extruding Nozzle Meat Ribbon Strands (5 live curved tubes emerging from die holes!)
      refs.grinderNozzleStrands = [];
      const holeOffsets = [[0, 0.14], [-0.14, 0.04], [0.14, 0.04], [-0.09, -0.13], [0.09, -0.13]];
      for (let i = 0; i < holeOffsets.length; i++) {
        const [oz, oy] = holeOffsets[i];
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0.77, 0.56 + oy, oz),
          new THREE.Vector3(1.02, 0.46 + oy * 0.6, oz * 1.15),
          new THREE.Vector3(1.18, 0.12, oz * 1.35)
        );
        const sGeo = new THREE.TubeGeometry(curve, 8, 0.042, 6, false);
        const sMesh = new THREE.Mesh(sGeo, BEM.PBR.getSinewStrandMaterial(0));
        sMesh.castShadow = true;
        sMesh.visible = false;
        g.add(sMesh);
        refs.grinderNozzleStrands.push({ mesh: sMesh, oy, oz, phase: i * 1.3 });
      }

      return g;
    }

    function initWorld3D() {
      if (!webglOk) return;
      const woodMat = BEM.PBR.getWoodMaterial();
      const steelMat = BEM.PBR.getMetalMaterial('#dce6ef');
      const castIronMat = BEM.PBR.getMetalMaterial('#5c6670', { castIron: true });
      const brassMat = BEM.PBR.getMetalMaterial('#e3b24c', { roughness: 0.24, metalness: 0.85 });

      // Phase 2: Procedural Offline Studio-Kitchen IBL (THREE.PMREMGenerator -> scene.environment)
      if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.createKitchenEnvironment) {
        refs.kitchenEnv = BEM.ShadersVisceraP2.createKitchenEnvironment(renderer, scene);
        state.iblEnabled = !!(refs.kitchenEnv && refs.kitchenEnv.ok);
      }

      // Phase 1.3: Real Shadow-Casting Rig (Hemisphere + 1024x1024 Directional + Warm Kitchen SpotLight + Rim)
      refs.hemiLight = new THREE.HemisphereLight('#fff6e8', '#70533e', 0.68);
      scene.add(refs.hemiLight);

      refs.keyDirTarget = new THREE.Object3D();
      refs.keyDirTarget.position.set(C.STATIONS.puzzleX, 0, 0.5);
      scene.add(refs.keyDirTarget);

      const mapSize = P.shadowMapSize || 1024;
      refs.keyDirLight = new THREE.DirectionalLight('#fff2dc', 0.86);
      refs.keyDirLight.position.set(C.STATIONS.puzzleX + 3.6, 11.5, 4.8);
      refs.keyDirLight.target = refs.keyDirTarget;
      refs.keyDirLight.castShadow = true;
      refs.keyDirLight.shadow.mapSize.width = mapSize;
      refs.keyDirLight.shadow.mapSize.height = mapSize;
      refs.keyDirLight.shadow.camera.near = 1.0;
      refs.keyDirLight.shadow.camera.far = 28.0;
      refs.keyDirLight.shadow.camera.left = -6.6;
      refs.keyDirLight.shadow.camera.right = 6.6;
      refs.keyDirLight.shadow.camera.top = 6.6;
      refs.keyDirLight.shadow.camera.bottom = -6.6;
      refs.keyDirLight.shadow.bias = -0.0007;
      if ('normalBias' in refs.keyDirLight.shadow) refs.keyDirLight.shadow.normalBias = 0.018;
      scene.add(refs.keyDirLight);

      const kx = C.STATIONS.kitchenX;
      refs.kitchenSpotTarget = new THREE.Object3D();
      refs.kitchenSpotTarget.position.set(kx, 0, -0.1);
      scene.add(refs.kitchenSpotTarget);

      refs.kitchenSpotLight = new THREE.SpotLight('#ffe6be', 0.92, 24, Math.PI * 0.30, 0.58, 1.0);
      refs.kitchenSpotLight.position.set(kx + 0.5, 8.8, 1.3);
      refs.kitchenSpotLight.target = refs.kitchenSpotTarget;
      refs.kitchenSpotLight.castShadow = true;
      refs.kitchenSpotLight.shadow.mapSize.width = 512;
      refs.kitchenSpotLight.shadow.mapSize.height = 512;
      refs.kitchenSpotLight.shadow.camera.near = 2.0;
      refs.kitchenSpotLight.shadow.camera.far = 16.0;
      refs.kitchenSpotLight.shadow.bias = -0.0005;
      scene.add(refs.kitchenSpotLight);

      refs.rimLight = new THREE.DirectionalLight('#cbe3ff', 0.32);
      refs.rimLight.position.set(-5.5, 6.0, -5.5);
      scene.add(refs.rimLight);

      // Phase 3: Papa's Pizzeria Discrete Station Scene Roots (ONLY active room renders -> huge mobile FPS boost!)
      refs.sceneRoots = {
        puzzle: new THREE.Group(),
        kitchen: new THREE.Group(),
        bowl: new THREE.Group()
      };
      refs.sceneRoots.puzzle.name = 'SceneRoot_Puzzle';
      refs.sceneRoots.kitchen.name = 'SceneRoot_Kitchen';
      refs.sceneRoots.bowl.name = 'SceneRoot_Bowl';
      refs.sceneRoots.puzzle.visible = true;
      refs.sceneRoots.kitchen.visible = false;
      refs.sceneRoots.bowl.visible = false;
      scene.add(refs.sceneRoots.puzzle);
      scene.add(refs.sceneRoots.kitchen);
      scene.add(refs.sceneRoots.bowl);

      // Phase 2: Rim Back-Light Separation + Fresnel Volumetric Overhead Lamp Cone + Drifting Dust Motes
      if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.createKitchenLightingRig) {
        refs.kitchenLightingRig = BEM.ShadersVisceraP2.createKitchenLightingRig(refs.sceneRoots.kitchen, kx, C);
      }

      // 1. Ceramic Tile Floor (receives soft shadows!)
      const floorGeo = new THREE.PlaneGeometry(78, 52);
      floorGeo.rotateX(-Math.PI / 2);
      const floorMat = new THREE.MeshStandardMaterial({
        map: BEM.PBR.getFloorTexture(),
        roughness: 0.72,
        metalness: 0.02
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.position.set(11, 0, 0);
      floor.receiveShadow = true;
      scene.add(floor);

      // 2. Wooden Puzzle Tray (x = 0) -> Puzzle Scene Root
      refs.trayGroup = new THREE.Group();
      refs.sceneRoots.puzzle.add(refs.trayGroup);
      rebuildTrayMesh(state.trayN);

      refs.towerGroup = new THREE.Group();
      refs.towerGroup.position.set(-3.6, 0, -3.5);
      refs.sceneRoots.puzzle.add(refs.towerGroup);

      // 3. Slideable Stainless-Steel Container -> Puzzle Scene Root
      refs.containerGroup = new THREE.Group();
      refs.containerGroup.position.set(state.containerX, 0, 0);
      const tubBase = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 2.05), steelMat);
      tubBase.position.y = 0.09;
      tubBase.castShadow = true;
      tubBase.receiveShadow = true;
      refs.containerGroup.add(tubBase);
      const wallFB = new THREE.BoxGeometry(1.48, 0.86, 0.12);
      const wallLR = new THREE.BoxGeometry(0.12, 0.86, 2.05);
      for (const [wx, wz, geo] of [[0, -0.96, wallFB], [0, 0.96, wallFB], [-0.68, 0, wallLR], [0.68, 0, wallLR]]) {
        const w = new THREE.Mesh(geo, steelMat);
        w.position.set(wx, 0.52, wz);
        w.castShadow = true;
        w.receiveShadow = true;
        refs.containerGroup.add(w);
      }
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.12, 12), brassMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.set(0.86, 0.62, 0);
      handle.castShadow = true;
      refs.containerGroup.add(handle);
      refs.containerLedMat = new THREE.MeshBasicMaterial({ color: '#9aa4ae' });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.14), refs.containerLedMat);
      led.position.set(0, 0.86, 1.03);
      refs.containerGroup.add(led);
      refs.containerLidPivot = new THREE.Group();
      refs.containerLidPivot.position.set(0, 0.96, -0.98);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.09, 2.10), steelMat);
      lid.position.set(0, 0.05, 0.98);
      lid.castShadow = true;
      refs.containerLidPivot.add(lid);
      refs.containerGroup.add(refs.containerLidPivot);
      refs.containerContentsGroup = new THREE.Group();
      refs.containerGroup.add(refs.containerContentsGroup);
      refs.sceneRoots.puzzle.add(refs.containerGroup);

      // 4. Retractable Conveyor Belt -> Puzzle Scene Root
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
      const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.16, 1.15), new THREE.MeshStandardMaterial({ map: refs.conveyorBeltTex, roughness: 0.7 }));
      beltMesh.position.y = 0.08;
      beltMesh.receiveShadow = true;
      refs.conveyorGroup.add(beltMesh);
      const switchBase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.46), brassMat);
      switchBase.position.set(-4.3, 0.14, 0.35);
      refs.conveyorGroup.add(switchBase);
      refs.sceneRoots.puzzle.add(refs.conveyorGroup);

      // 5. STATION B: ISOLATED KITCHEN SCENE ROOT (x = 13.5, hidden while solving puzzles!)
      const kRoot = refs.sceneRoots.kitchen;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.22, 6.8), steelMat);
      counter.position.set(kx, -0.09, -0.2);
      counter.receiveShadow = true;
      kRoot.add(counter);

      // Phase 1.3: End-Grain Butcher Block + Persistent Viscous `decalCanvas` Overlay!
      refs.kitchenBoardSurface = BEM.PBR.createKitchenBoardSurface();
      const boardTopMat = new THREE.MeshPhysicalMaterial({
        map: refs.kitchenBoardSurface.texture,
        roughness: 0.52,
        metalness: 0.0,
        clearcoat: 0.18,
        clearcoatRoughness: 0.38
      });
      const cutBoard = new THREE.Mesh(
        new THREE.BoxGeometry(C.PHYSICS.boardHalfW * 2, 0.18, C.PHYSICS.boardHalfD * 2),
        [woodMat, woodMat, boardTopMat, woodMat, woodMat, woodMat]
      );
      cutBoard.position.set(kx, -0.08, 0);
      cutBoard.castShadow = true;
      cutBoard.receiveShadow = true;
      kRoot.add(cutBoard);

      // Dedicated Persistent Viscous Fluid Decal Overlay (high clearcoat specular gloss!)
      const decalMat = new THREE.MeshPhysicalMaterial({
        map: refs.kitchenBoardSurface.decalTexture,
        transparent: true,
        roughness: 0.10,
        metalness: 0.0,
        clearcoat: 0.96,
        clearcoatRoughness: 0.08,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1
      });
      refs.kitchenDecalMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(C.PHYSICS.boardHalfW * 2, C.PHYSICS.boardHalfD * 2),
        decalMat
      );
      refs.kitchenDecalMesh.rotation.x = -Math.PI / 2;
      refs.kitchenDecalMesh.position.set(kx, 0.014, 0);
      refs.kitchenDecalMesh.receiveShadow = true;
      refs.kitchenDecalMesh.renderOrder = 2;
      kRoot.add(refs.kitchenDecalMesh);

      // Phase 1.3: Complete Articulated Multi-Part 3D Procedural Mincer!
      const gx = kx + C.GRINDER.xOffset;
      const gz = C.GRINDER.zPos;
      refs.grinderGroup = buildArticulatedMincerGroup(castIronMat, steelMat, brassMat, woodMat);
      refs.grinderGroup.position.set(gx, 0.02, gz);
      kRoot.add(refs.grinderGroup);

      // Phase 3: Interactive 3D Trash Chute + Clean Board Stainless Squeegee Sweeper!
      if (BEM.SceneKitchenP3) {
        if (BEM.SceneKitchenP3.buildTrashChuteGroup3D) {
          refs.trashChuteGroup = BEM.SceneKitchenP3.buildTrashChuteGroup3D(steelMat, castIronMat);
          refs.trashChuteGroup.position.set(
            kx + BEM.SceneKitchenP3.CONFIG.CHUTE_X_OFFSET,
            0.02,
            BEM.SceneKitchenP3.CONFIG.CHUTE_Z_POS
          );
          kRoot.add(refs.trashChuteGroup);
        }
        if (BEM.SceneKitchenP3.buildSweeperBlade3D) {
          refs.sweeperGroup = BEM.SceneKitchenP3.buildSweeperBlade3D(steelMat, woodMat);
          refs.sweeperGroup.visible = false;
          kRoot.add(refs.sweeperGroup);
        }
      }

      // Loop 6: Cast-Iron Hot Griddle
      refs.griddleMat = new THREE.MeshStandardMaterial({ color: '#3b2420', roughness: 0.65, metalness: 0.45 });
      const griddle = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 1.5), refs.griddleMat);
      griddle.position.set(kx - 3.1, 0.12, -2.95);
      griddle.receiveShadow = true;
      kRoot.add(griddle);

      // Loop 5: Blender / Juice Distillery
      const blenderBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.45, 16), steelMat);
      blenderBase.position.set(kx - 0.8, 0.22, -3.05);
      kRoot.add(blenderBase);
      const jarMat = new THREE.MeshPhysicalMaterial({ color: '#d8f4ff', transparent: true, opacity: 0.36, roughness: 0.08, clearcoat: 1.0 });
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.44, 1.1, 16), jarMat);
      jar.position.set(kx - 0.8, 0.96, -3.05);
      kRoot.add(jar);
      refs.blenderLiquidMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.4, 0.1, 14),
        new THREE.MeshPhysicalMaterial({ color: '#ff9632', roughness: 0.15, clearcoat: 0.9 })
      );
      refs.blenderLiquidMesh.position.set(kx - 0.8, 0.54, -3.05);
      refs.blenderLiquidMesh.visible = false;
      kRoot.add(refs.blenderLiquidMesh);

      // Loop 3: Crazy Diner Shutter Window + Giant Block Critic
      const dinerFrame = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.2, 0.28), steelMat);
      dinerFrame.position.set(kx + 1.6, 1.1, -3.55);
      kRoot.add(dinerFrame);
      refs.dinerShutter = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.85, 0.14), brassMat);
      refs.dinerShutter.position.set(kx + 1.6, 1.05, -3.4);
      kRoot.add(refs.dinerShutter);

      refs.criticGroup = new THREE.Group();
      refs.criticGroup.position.set(kx + 1.6, 0.95, -4.35);
      const criticBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.5, 1.1), BEM.PBR.getSharedSkinMaterial(8));
      refs.criticGroup.add(criticBody);
      refs.criticFaceMat = new THREE.MeshBasicMaterial({ map: BEM.Faces.getFaceTexture('critic', false, 0, 0), transparent: true });
      const criticFace = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.05), refs.criticFaceMat);
      criticFace.position.set(0, 0.08, 0.57);
      refs.criticGroup.add(criticFace);
      refs.criticGroup.visible = false;
      kRoot.add(refs.criticGroup);

      // Loop 7: Hydraulic Compactor & Trophy Wall
      const pressBase = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 1.6), castIronMat);
      pressBase.position.set(kx + 4.05, 0.12, -1.65);
      pressBase.receiveShadow = true;
      kRoot.add(pressBase);
      for (const px of [-0.68, 0.68]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.5, 10), steelMat);
        post.position.set(kx + 4.05 + px, 1.35, -1.65);
        kRoot.add(post);
      }
      refs.hydraulicRam = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.45, 1.36), brassMat);
      refs.hydraulicRam.position.set(kx + 4.05, state.hydraulicY, -1.65);
      kRoot.add(refs.hydraulicRam);
      refs.trophyWallGroup = new THREE.Group();
      refs.trophyWallGroup.position.set(kx + 4.2, 0.3, -3.45);
      kRoot.add(refs.trophyWallGroup);

      // Loop 8: Mercy Patch-Up Bandage Mat
      const matMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.45), new THREE.MeshStandardMaterial({ color: '#d7f7e6', roughness: 0.6 }));
      matMesh.position.set(kx + 3.9, 0.05, 1.85);
      matMesh.receiveShadow = true;
      kRoot.add(matMesh);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 0.16), new THREE.MeshBasicMaterial({ color: '#29b36b' }));
      crossH.position.set(kx + 3.9, 0.055, 1.85);
      kRoot.add(crossH);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.55), new THREE.MeshBasicMaterial({ color: '#29b36b' }));
      crossV.position.set(kx + 3.9, 0.055, 1.85);
      kRoot.add(crossV);

      // 6. STATION C: ISOLATED FIDGET BOWL SCENE ROOT (x = 25.5)
      const bRoot = refs.sceneRoots.bowl;
      const bx = C.STATIONS.bowlX;
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.35, 0.3, 24), woodMat);
      ped.position.set(bx, 0.12, 0);
      ped.receiveShadow = true;
      bRoot.add(ped);
      const bowlGeo = new THREE.SphereGeometry(C.PHYSICS.bowlRadius, 24, 14, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
      const bowlMat = new THREE.MeshPhysicalMaterial({ color: '#d8f2ff', transparent: true, opacity: 0.30, roughness: 0.08, clearcoat: 1.0, side: THREE.DoubleSide });
      const bowl = new THREE.Mesh(bowlGeo, bowlMat);
      bowl.position.set(bx, 2.65, 0);
      bRoot.add(bowl);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(C.PHYSICS.bowlRadius * 0.99, 0.07, 10, 32), steelMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(bx, 2.65 - C.PHYSICS.bowlRadius * Math.cos(Math.PI * 0.45), 0);
      bRoot.add(rim);

      // 7. Pooled Mobile-Capped InstancedMeshes (castShadow disabled on tiny debris for 60fps mobile!)
      const pGeo = new THREE.SphereGeometry(0.105, 8, 6);
      const pMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.12, clearcoat: 1.0 });
      refs.juiceInst = new THREE.InstancedMesh(pGeo, pMat, C.PHYSICS.maxParticles);
      refs.juiceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.juiceInst.count = 0;
      scene.add(refs.juiceInst);

      const dGeo = new THREE.BoxGeometry(0.27, 0.23, 0.27);
      const dMat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.24,
        clearcoat: 0.85,
        normalMap: BEM.PBR.getSkinMicroMaps().normalMap
      });
      refs.diceInst = new THREE.InstancedMesh(dGeo, dMat, C.PHYSICS.maxDiceCubes);
      refs.diceInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.diceInst.castShadow = false;
      refs.diceInst.receiveShadow = true;
      refs.diceInst.count = 0;
      scene.add(refs.diceInst);

      // Coiled Extruded Meat Grinder Ribbons (curved 3D TubeGeometry instances!)
      const ribCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-0.26, 0.03, -0.05),
        new THREE.Vector3(0.0, 0.08, 0.08),
        new THREE.Vector3(0.26, 0.03, -0.03)
      );
      const rGeo = new THREE.TubeGeometry(ribCurve, 7, 0.062, 6, false);
      const rMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.14, clearcoat: 1.0 });
      refs.ribbonInst = new THREE.InstancedMesh(rGeo, rMat, C.PHYSICS.maxRibbons);
      refs.ribbonInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.ribbonInst.castShadow = false;
      refs.ribbonInst.receiveShadow = true;
      refs.ribbonInst.count = 0;
      kRoot.add(refs.ribbonInst);

      const eGeo = new THREE.SphereGeometry(0.16, 10, 8);
      const eMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.12, clearcoat: 1.0 });
      refs.eyeInst = new THREE.InstancedMesh(eGeo, eMat, 32);
      refs.eyeInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      refs.eyeInst.castShadow = false;
      refs.eyeInst.count = 0;
      scene.add(refs.eyeInst);

      refs.sinewGroup = new THREE.Group();
      scene.add(refs.sinewGroup);
      refs.hintGroup = new THREE.Group();
      scene.add(refs.hintGroup);
      refs.previewGroup = new THREE.Group();
      scene.add(refs.previewGroup);
      refs.sweepGroup = new THREE.Group();
      scene.add(refs.sweepGroup);
      refs.telegraphGroup = new THREE.Group();
      scene.add(refs.telegraphGroup);
      refs.bladePropGroup = new THREE.Group();
      scene.add(refs.bladePropGroup);
    }

    function rebuildTrayMesh(n, trayStains = []) {
      state.trayN = n;
      state.trayCellSize = C.BOARD.insetWorld / n;
      if (!webglOk || !refs.trayGroup) return;
      while (refs.trayGroup.children.length) disposeMeshTree(refs.trayGroup.children.pop());
      const woodMat = BEM.PBR.getWoodMaterial();
      const inset = C.BOARD.insetWorld;
      const rw = C.BOARD.railWidth;
      const rh = C.BOARD.railHeight;
      const outer = inset + rw * 2;

      refs.trayInsetSurface = BEM.PBR.createTrayInsetSurface(n);
      refs.trayInsetSurface.redrawStains(trayStains, inset);
      const floorMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(inset, inset),
        new THREE.MeshPhysicalMaterial({ map: refs.trayInsetSurface.texture, roughness: 0.56, clearcoat: 0.16 })
      );
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = C.BOARD.surfY;
      floorMesh.receiveShadow = true;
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
        m.castShadow = true;
        m.receiveShadow = true;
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
          BEM.PBR.getSharedSkinMaterial(it.colorIdx || 0)
        );
        box.userData.sharedMat = true;
        box.castShadow = true;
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
        BEM.PBR.getSharedSkinMaterial(colorIdx % 12)
      );
      slab.userData.sharedMat = true;
      slab.castShadow = true;
      slab.receiveShadow = true;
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
        new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), roughness: 0.45 })
      );
      tile.position.set((col - 1.5) * 0.78, row * 0.78 + 0.5, 0);
      refs.trophyWallGroup.add(tile);
    }

    function emitViscera(x, y, z, colorIdx, count = 18, opts = {}) {
      if (refs.visceraSystem) {
        return refs.visceraSystem.burst(x, y, z, colorIdx || 0, count, opts);
      }
      const hex = C.PALETTE[(colorIdx || 0) % C.PALETTE.length];
      emitParticles(x, y, z, hex, count, opts);
      return count;
    }

    function setParallax(yawOff, pitchOff) {
      camState.wantParallaxYaw = yawOff || 0;
      camState.wantParallaxPitch = pitchOff || 0;
    }

    function setJuiceOffsets(ox, oy, roll) {
      camState.juiceShakeX = ox || 0;
      camState.juiceShakeY = oy || 0;
      camState.juiceRoll = roll || 0;
    }

    function setHoverTelegraph(st) {
      state.hoverTelegraph = st && st.active ? st : null;
    }

    function setBladePose(pose) {
      state.bladePose = pose && pose.active !== false ? pose : null;
      if (pose && pose.active !== false) {
        pose3DTool({
          visible: true,
          tool: pose.tool || 'cleaver',
          x: pose.x !== undefined ? pose.x : C.STATIONS.kitchenX,
          y: pose.liftY !== undefined ? pose.liftY : 0.65,
          z: pose.z || 0,
          angle: pose.angle || 0,
          openRad: pose.openRad !== undefined ? pose.openRad : 0.25,
          rollRad: pose.wobbleRad || 0,
          scale: pose.scale || 1.0
        });
      } else if (!state.activeToolPose || !state.activeToolPose.fromCutStage) {
        pose3DTool(null);
      }
    }

    function pose3DTool(pose) {
      if (!pose || pose.visible === false) {
        state.activeToolPose = null;
        if (refs.toolRig3D) refs.toolRig3D.hideAll();
        return;
      }
      state.activeToolPose = pose;
      if (refs.toolRig3D) refs.toolRig3D.poseTool(pose);
    }

    function set3DToolGrime(toolId, colorHex, level = 0.92) {
      if (colorHex) state.activeToolGrimeHex = colorHex;
      if (refs.toolRig3D) refs.toolRig3D.setToolGrime(toolId, colorHex, level);
    }

    function updatePickupDrip(piece, dt, room, worldRef) {
      if (refs.pickupDrip && piece) {
        refs.pickupDrip.updateHeldPiece(piece, dt, room, worldRef);
      }
    }

    function getPickupDripStats() {
      return refs.pickupDrip ? refs.pickupDrip.getStats() : { activeDrips: 0, totalDripped: 0, totalSplatted: 0, floorStainCount: 0, drawCalls: 0 };
    }

    function switchScene(stationName, opts = {}) {
      if (refs.sceneSwitcher) {
        return refs.sceneSwitcher.switchTo(stationName, opts);
      }
      setStationFraming(stationName);
      return true;
    }

    function getSceneRootsVisible() {
      if (refs.sceneRoots) {
        return {
          puzzle: !!refs.sceneRoots.puzzle.visible,
          kitchen: !!refs.sceneRoots.kitchen.visible,
          bowl: !!refs.sceneRoots.bowl.visible,
          active: refs.sceneSwitcher ? refs.sceneSwitcher.getActiveRootName() : 'puzzle'
        };
      }
      const act = refs.sceneSwitcher ? refs.sceneSwitcher.getActiveRootName() : 'puzzle';
      return { puzzle: act === 'puzzle', kitchen: act === 'kitchen', bowl: act === 'bowl', active: act };
    }

    function getVisceraStats() {
      return refs.visceraSystem ? refs.visceraSystem.getStats() : { activeCount: 0, capacity: 0, drawCalls: 0 };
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
      if (refs.kitchenBoardSurface) {
        const kx = C.STATIONS.kitchenX;
        if (Math.abs((x1 + x2) * 0.5 - kx) <= C.PHYSICS.boardHalfW + 0.4) {
          refs.kitchenBoardSurface.addScoreMark(x1 - kx, z1, x2 - kx, z2, C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD);
        }
      }
    }

    function addBoardStain(worldX, worldZ, colorHex, radius = 0.42, isBurn = false) {
      if (refs.kitchenBoardSurface) {
        const kx = C.STATIONS.kitchenX;
        if (Math.abs(worldX - kx) <= C.PHYSICS.boardHalfW + 0.4) {
          refs.kitchenBoardSurface.addStain(worldX - kx, worldZ, colorHex, radius, C.PHYSICS.boardHalfW, C.PHYSICS.boardHalfD, isBurn);
        }
      }
    }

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
      camState.parallaxYaw += (camState.wantParallaxYaw - camState.parallaxYaw) * Math.min(1, dt * 7.5);
      camState.parallaxPitch += (camState.wantParallaxPitch - camState.parallaxPitch) * Math.min(1, dt * 7.5);
      if (!webglOk || !camera) return;

      const sx = (camState.shake > 0.002 ? (Math.random() - 0.5) * camState.shake : 0) + (camState.juiceShakeX || 0);
      const sy = (camState.shake > 0.002 ? (Math.random() - 0.5) * camState.shake : 0) + (camState.juiceShakeY || 0);
      const effYaw = camState.yaw + (camState.cutsceneLock ? 0 : camState.parallaxYaw);
      const effPitch = Math.max(C.CAMERA.minPitch, Math.min(C.CAMERA.maxPitch, camState.pitch + (camState.cutsceneLock ? 0 : camState.parallaxPitch)));
      const dist = C.CAMERA.distance;
      const horiz = Math.cos(effPitch) * dist;
      const cy = Math.sin(effPitch) * dist;
      camera.position.set(
        camState.targetX + Math.sin(effYaw) * horiz + sx,
        camState.targetY + cy + sy,
        camState.targetZ + Math.cos(effYaw) * horiz
      );
      camera.lookAt(camState.targetX, camState.targetY, camState.targetZ);
      if (camState.juiceRoll) camera.rotation.z += camState.juiceRoll;
      camera.zoom = camState.zoom;
      camera.updateProjectionMatrix();

      // Keep 1024x1024 shadow-casting DirectionalLight tightly centered on active station frustum!
      if (refs.keyDirLight && refs.keyDirTarget) {
        refs.keyDirTarget.position.set(camState.targetX, 0, camState.targetZ * 0.4);
        refs.keyDirLight.position.set(camState.targetX + 3.6, 11.5, camState.targetZ * 0.4 + 4.6);
      }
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

    function stepSimOnly(dt) {
      state.shaderTime += dt;
      BEM.PBR.stepShaderTime(state.shaderTime);
      updateCamera(dt);

      state.containerX += (state.containerTargetX - state.containerX) * Math.min(1, dt * 8);
      if (state.conveyorOn) state.conveyorOffset = (state.conveyorOffset + dt * 0.9) % 1;
      state.conveyorReveal += ((state.conveyorOn ? 1 : 0) - state.conveyorReveal) * Math.min(1, dt * 8);
      state.criticBob += dt * 4.5;

      stepSinewStrands(dt);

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
      stepSimOnly(dt);

      // Phase 3: Step Papa's Pizzeria discrete scene curtain + active picked-up gravity drips!
      if (refs.sceneSwitcher) {
        refs.sceneSwitcher.update(dt, worldView);
      }
      if (refs.pickupDrip) {
        refs.pickupDrip.step(dt, worldView);
      }

      // Phase 2: Step single-draw-call GPU Instanced Viscera & stamp landing droplets onto persistent decalCanvas!
      if (refs.visceraSystem) {
        refs.visceraSystem.update(dt, {
          onLand(x, z, colorHex, radius) {
            if (worldView && worldView.addKitchenPuddle) {
              worldView.addKitchenPuddle(x, z, colorHex, Math.max(0.14, radius));
            }
          }
        });
      }
      if (refs.kitchenLightingRig) {
        refs.kitchenLightingRig.update(dt, state.shaderTime, worldView ? worldView.activeStation : 'puzzle');
      }
      if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.syncPieceShaderUniforms && worldView) {
        const kp = worldView.kitchenPieces;
        if (kp) for (let i = 0; i < kp.length; i++) BEM.ShadersVisceraP2.syncPieceShaderUniforms(kp[i], state.shaderTime);
        const pp = worldView.puzzlePieces;
        if (pp) for (let i = 0; i < pp.length; i++) BEM.ShadersVisceraP2.syncPieceShaderUniforms(pp[i], state.shaderTime);
      }

      if (skipRender) return;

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

        // Sync Articulated 3D Mincer: rotating crank handle, helical auger, hopper block, and live extruding meat strands!
        const gr = worldView && worldView.grinder;
        if (gr) {
          const job = gr.activeJob;
          if (refs.grinderAuger) refs.grinderAuger.rotation.y = -gr.augerAngle;
          if (refs.grinderCrankPivot) refs.grinderCrankPivot.rotation.x = gr.augerAngle;
          if (refs.grinderLedMat) refs.grinderLedMat.color.set(job ? '#36db7a' : '#7a8a98');
          if (refs.grinderHopperBlock) {
            refs.grinderHopperBlock.visible = !!job;
            if (job) {
              const sink = 1.34 - job.progress * 0.52;
              refs.grinderHopperBlock.position.set(-0.04 + Math.sin(gr.augerAngle * 2) * 0.04, sink, Math.cos(gr.augerAngle * 2.3) * 0.04);
              refs.grinderHopperBlock.scale.setScalar(Math.max(0.26, 1 - job.progress * 0.65));
              refs.grinderHopperBlock.material = BEM.PBR.getSharedSkinMaterial(job.colorIdx || 0);
            }
          }
          // Live extruding noodles pushing out of the perforated front die-plate!
          if (refs.grinderNozzleStrands && refs.grinderNozzleStrands.length) {
            const sMat = job ? BEM.PBR.getSinewStrandMaterial(job.colorIdx || 0) : null;
            for (const ns of refs.grinderNozzleStrands) {
              ns.mesh.visible = !!(job && job.progress > 0.05);
              if (ns.mesh.visible) {
                ns.mesh.material = sMat;
                const ext = Math.min(1, job.progress * 3.2) * (0.82 + 0.18 * Math.sin(gr.augerAngle * 1.4 + ns.phase));
                ns.mesh.scale.set(ext, 1, 1);
                ns.mesh.position.x = 0.77 * (1 - ext);
              }
            }
          }
        }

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

        // Phase 2: Diegetic Tool Hover Telegraphing & Axe Ballistic Blade Prop
        if (refs.telegraphGroup) {
          while (refs.telegraphGroup.children.length) disposeMeshTree(refs.telegraphGroup.children.pop());
          const ht = state.hoverTelegraph;
          if (ht && ht.active) {
            if (ht.kind === 'scissors_seam' || ht.kind === 'cleaver_band') {
              const targetPiece = worldView && worldView.kitchenPieces
                ? worldView.kitchenPieces.find(p => p.id === ht.blockId)
                : null;
              if (targetPiece && targetPiece.body) {
                const isBand = ht.kind === 'cleaver_band';
                const tremb = isBand ? 0 : Math.sin(state.shaderTime * 48) * 0.035;
                const bar = new THREE.Mesh(
                  new THREE.BoxGeometry(1.45, 0.05, isBand ? 0.14 : 0.05),
                  new THREE.MeshBasicMaterial({
                    color: isBand ? (ht.colorHex || '#f59e0b') : '#ffffff',
                    transparent: true,
                    opacity: isBand ? (ht.pulseAlpha || 0.65) : 0.85
                  })
                );
                bar.position.set(targetPiece.body.x + tremb, (targetPiece.body.y || 0.04) + 0.58, targetPiece.body.z);
                bar.rotation.y = -(ht.angle || 0);
                refs.telegraphGroup.add(bar);
              }
            }
            if (ht.hopperGlow > 0.02 && refs.grinderGroup) {
              const gx = C.STATIONS.kitchenX + C.GRINDER.xOffset;
              const gz = C.GRINDER.zPos;
              const ring = new THREE.Mesh(
                new THREE.RingGeometry(0.42, 0.64 + ht.hopperGlow * 0.16, 20),
                new THREE.MeshBasicMaterial({ color: '#ffae33', transparent: true, opacity: 0.35 + ht.hopperGlow * 0.5, side: THREE.DoubleSide })
              );
              ring.rotation.x = -Math.PI / 2;
              ring.position.set(gx - 0.04, 1.56, gz);
              refs.telegraphGroup.add(ring);
              refs.grinderGroup.position.x = gx + Math.sin(state.shaderTime * 62) * 0.035 * (ht.hopperRumble || 0);
            }
          } else if (refs.grinderGroup) {
            refs.grinderGroup.position.x = C.STATIONS.kitchenX + C.GRINDER.xOffset;
          }
        }
        if (refs.bladePropGroup) {
          while (refs.bladePropGroup.children.length) disposeMeshTree(refs.bladePropGroup.children.pop());
          const bp = state.bladePose;
          if (bp && bp.tool === 'cleaver' && (bp.shadowDarkness || 0) > 0.05) {
            // Strike ground shadow beneath the real articulated 3D Cleaver model!
            const sh = new THREE.Mesh(
              new THREE.PlaneGeometry(1.1, 0.28),
              new THREE.MeshBasicMaterial({ color: '#1a0e08', transparent: true, opacity: Math.min(0.65, bp.shadowDarkness * 0.6), depthWrite: false })
            );
            sh.rotation.x = -Math.PI / 2;
            sh.rotation.z = bp.angle || 0;
            sh.position.set(bp.x || C.STATIONS.kitchenX, 0.02, bp.z || 0);
            refs.bladePropGroup.add(sh);
          }
        }

        renderer.render(scene, camera);
        state.drawCalls = renderer.info && renderer.info.render ? renderer.info.render.calls : 0;
      } else if (ctx2d) {
        renderFallback2D(worldView);
      }
    }

    /* Full Phase 1 Parity 2.5D Renderer (for headless Obscura verification: 4-layer meat, sinews, end-grain board, articulated Mincer & shadows!) */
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

      ctx.fillStyle = '#efe2cd';
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = '#dccab0';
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
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(top[0][0], top[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(top[i][0], top[i][1]);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      };

      const activeStation = (wv && wv.activeStation) || (refs.sceneSwitcher ? refs.sceneSwitcher.getActiveRootName() : 'puzzle');

      // Papa's Pizzeria Discrete 2D Scene Rendering: ONLY draw active station!
      if (activeStation === 'puzzle') {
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

        // Container Station on right edge of Puzzle Scene
        drawPrism2D(state.containerX, 0, 1.48, 2.05, 0, 0.86, '#d9e3ec', '#8f9fad', '#5b6c7c');
        drawPrism2D(state.containerX, 0, 1.18, 1.72, 0.68, 0.68, '#697887', '#4e5c69', '#4a5765');
        drawPrism2D(state.containerX + 0.84, 0, 0.16, 1.05, 0.45, 0.66, '#f0c45d', '#a5791e', '#7c5912');
        const ledCol = state.containerCount > 0 ? '#36db7a' : '#9aa4ae';
        drawPrism2D(state.containerX, 1.04, 0.40, 0.12, 0.74, 0.86, ledCol, ledCol, '#2e3a46');
      } else if (activeStation === 'kitchen') {
        // Station B: Isolated Kitchen Counter + End-Grain Checkerboard Butcher Block!
        const kx = C.STATIONS.kitchenX;
        drawPrism2D(kx, -0.2, 10.0, 6.8, 0, 0.08, '#ced8e2', '#8e9eab', '#6f808f');
        drawPrism2D(kx, 0, C.PHYSICS.boardHalfW * 2, C.PHYSICS.boardHalfD * 2, 0.05, 0.16, '#cfa068', '#8a5828', '#6e4318');
        const bhw = C.PHYSICS.boardHalfW, bhd = C.PHYSICS.boardHalfD;
        const egCols = 8, egRows = 6;
        const egTones = ['#ddb27c', '#c89258', '#bd854b', '#e2bb86'];
        for (let r = 0; r < egRows; r++) {
          for (let c = 0; c < egCols; c++) {
            const x0 = kx - bhw + (c / egCols) * bhw * 2;
            const x1 = kx - bhw + ((c + 1) / egCols) * bhw * 2;
            const z0 = -bhd + (r / egRows) * bhd * 2;
            const z1 = -bhd + ((r + 1) / egRows) * bhd * 2;
            const p0 = proj(x0, 0.162, z0), p1 = proj(x1, 0.162, z0), p2 = proj(x1, 0.162, z1), p3 = proj(x0, 0.162, z1);
            ctx.fillStyle = egTones[(r * 3 + c + ((r + c) % 2)) % egTones.length];
            ctx.beginPath();
            ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
            ctx.closePath(); ctx.fill();
          }
        }

        const spotC = proj(kx + 0.2, 0.17, 0);
        const spotG = ctx.createRadialGradient(spotC[0], spotC[1], 10, spotC[0], spotC[1], scale * 4.4);
        spotG.addColorStop(0, 'rgba(255,244,214,0.22)');
        spotG.addColorStop(0.65, 'rgba(255,232,188,0.06)');
        spotG.addColorStop(1, 'rgba(25,14,8,0.16)');
        ctx.fillStyle = spotG;
        ctx.fillRect(0, 0, cw, ch);

        if (wv && wv.kitchenPuddles) {
          for (const pd of wv.kitchenPuddles) {
            const sp = proj(pd.x, 0.17, pd.z);
            const wet = Math.max(0, Math.min(1, pd.wetness || 0));
            const rr = Math.max(8, pd.radius * (0.86 + wet * 0.18) * scale * 0.75);
            const rawRgb = BEM.PBR.hexToRgb(pd.colorHex || '#ff9632');
            const dryRgb = BEM.PBR.mixRgb(BEM.PBR.mixRgb(rawRgb, [28, 16, 12], 0.45), rawRgb, wet);
            ctx.save();
            ctx.globalAlpha = pd.isBurn ? 0.48 : (0.28 + wet * 0.46);
            ctx.fillStyle = BEM.PBR.rgbStr(dryRgb);
            ctx.beginPath(); ctx.ellipse(sp[0], sp[1], rr, rr * sinP, 0, 0, Math.PI * 2); ctx.fill();
            if (!pd.isBurn && wet > 0.14) {
              ctx.fillStyle = `rgba(255,255,255,${(wet * 0.78).toFixed(2)})`;
              ctx.beginPath(); ctx.ellipse(sp[0] - rr * 0.26, sp[1] - rr * 0.22 * sinP, rr * 0.26, rr * 0.11 * sinP, -0.35, 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();
          }
        }

        // Articulated Multi-Part 3D Mincer
        const gx = kx + C.GRINDER.xOffset, gz = C.GRINDER.zPos;
        const gJob = wv && wv.grinder && wv.grinder.activeJob;
        const augAng = (wv && wv.grinder && wv.grinder.augerAngle) || 0;
        drawPrism2D(gx, gz, 1.12, 0.92, 0.06, 0.24, '#6e7a86', '#46505a', '#2e363e');
        drawPrism2D(gx + 0.08, gz, 1.18, 0.74, 0.24, 0.86, '#7b8794', '#4d5863', '#313942');
        const hopBot = proj(gx - 0.04, 0.86, gz), hopTop = proj(gx - 0.04, 1.48, gz);
        ctx.fillStyle = '#dce6ef'; ctx.strokeStyle = '#52606e'; ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(hopBot[0] - scale * 0.24, hopBot[1]);
        ctx.lineTo(hopTop[0] - scale * 0.56, hopTop[1]);
        ctx.lineTo(hopTop[0] + scale * 0.56, hopTop[1]);
        ctx.lineTo(hopBot[0] + scale * 0.24, hopBot[1]);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = gJob ? gJob.colorHex : '#232a32';
        ctx.beginPath(); ctx.ellipse(hopTop[0], hopTop[1], scale * 0.52, scale * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const dieC = proj(gx + 0.76, 0.56, gz);
        ctx.fillStyle = '#b9c6d2'; ctx.strokeStyle = '#3a444e'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(dieC[0], dieC[1], scale * 0.22, scale * 0.30, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#181e24';
        for (let hIdx = 0; hIdx < 7; hIdx++) {
          const ha = (hIdx / 6) * Math.PI * 2;
          const hr = hIdx === 6 ? 0 : scale * 0.12;
          ctx.beginPath(); ctx.arc(dieC[0] + Math.cos(ha) * hr * 0.7, dieC[1] + Math.sin(ha) * hr, Math.max(1.6, scale * 0.032), 0, Math.PI * 2); ctx.fill();
        }
        const crankHub = proj(gx - 0.62, 0.56, gz);
        const crankTip = proj(gx - 0.76, 0.56 + Math.cos(augAng) * 0.56, gz + Math.sin(augAng) * 0.56);
        const handleTip = proj(gx - 1.12, 0.56 + Math.cos(augAng) * 0.56, gz + Math.sin(augAng) * 0.56);
        ctx.strokeStyle = '#4e5862'; ctx.lineWidth = Math.max(4, scale * 0.11); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(crankHub[0], crankHub[1]); ctx.lineTo(crankTip[0], crankTip[1]); ctx.stroke();
        ctx.strokeStyle = '#b87638'; ctx.lineWidth = Math.max(5, scale * 0.14);
        ctx.beginPath(); ctx.moveTo(crankTip[0], crankTip[1]); ctx.lineTo(handleTip[0], handleTip[1]); ctx.stroke();
        if (gJob) {
          ctx.strokeStyle = gJob.colorHex;
          ctx.lineWidth = Math.max(3, scale * 0.075);
          for (let s = -1; s <= 1; s++) {
            const nEnd = proj(gx + 1.16, 0.18, gz + s * 0.18);
            ctx.beginPath();
            ctx.moveTo(dieC[0], dieC[1] + s * 4);
            ctx.quadraticCurveTo((dieC[0] + nEnd[0]) * 0.5, dieC[1] + 2, nEnd[0], nEnd[1]);
            ctx.stroke();
          }
        }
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

        // Other Kitchen Stations + Phase 3 Interactive 3D Trash Chute & Clean Board Sweeper!
        drawPrism2D(kx - 3.1, -2.95, 2.1, 1.5, 0.05, 0.28, '#4f2720', '#2b130f', '#ff7b3b');
        drawPrism2D(kx - 0.8, -3.05, 1.1, 1.1, 0.05, 0.85, state.blenderFill > 0 ? state.blenderColor : '#ccecff', '#7aa9c4', '#4d7f9c');
        drawPrism2D(kx + 1.6, -3.4, 2.8, 0.55, 0.05, 1.25, '#e8bc58', '#9e7520', '#6d4e11');
        drawPrism2D(kx + 4.05, -1.65, 1.6, 1.4, 0.05, 0.32, '#7c8894', '#4f5a65', '#39424b');
        drawPrism2D(kx + 4.05, -1.65, 1.2, 1.1, 0.65, 1.05, '#e8bc58', '#9e7520', '#6e4e11');
        drawPrism2D(kx + 3.9, 1.85, 1.75, 1.3, 0.05, 0.14, '#d7f7e6', '#83c9a4', '#38b27d');
        drawPrism2D(kx + 3.9, 1.85, 0.6, 0.18, 0.15, 0.16, '#29b36b', '#29b36b', '#29b36b');
        drawPrism2D(kx + 3.9, 1.85, 0.18, 0.6, 0.15, 0.16, '#29b36b', '#29b36b', '#29b36b');
        if (BEM.SceneKitchenP3 && BEM.SceneKitchenP3.drawKitchenChuteAndSweeper2D) {
          BEM.SceneKitchenP3.drawKitchenChuteAndSweeper2D(ctx, kx, proj, scale, state.chuteState, state.sweeperState);
        }
      } else if (activeStation === 'bowl') {
        const bowlC = proj(C.STATIONS.bowlX, 0.5, 0);
        ctx.fillStyle = 'rgba(202,238,255,0.52)';
        ctx.strokeStyle = '#6da6c4';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(bowlC[0], bowlC[1], C.PHYSICS.bowlRadius * scale * 0.82, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }

      // Draw Pickup Floor Splatters underneath blocks in Puzzle Scene!
      if (refs.pickupDrip && refs.pickupDrip.draw2D) {
        refs.pickupDrip.draw2D(ctx, proj, scale, activeStation);
      }

      // Draw Living Blocks with Directional Cast Shadows, Selective 4-Layer Wet Meat Cut Walls & Skin-Tenting!
      const drawPolyPiece = (p, isKitchen) => {
        if (!p || !p.poly || p.inContainer || p.gone) return;
        const poly = p.deformedPoly || p.poly;
        const baseHex = C.PALETTE[(p.colorIdx || 0) % C.PALETTE.length];
        const layers = BEM.PBR.computeMeatLayerColors(baseHex, P.meatMode || 'chroma-meat');
        const skinSideCol = BEM.PBR.rgbStr(BEM.PBR.mixRgb(BEM.PBR.hexToRgb(baseHex), [42, 24, 20], 0.34));
        const epiCol = BEM.PBR.rgbStr(layers.epidermis);
        const fasciaCol = BEM.PBR.rgbStr(layers.fascia);
        const muscleCol = BEM.PBR.rgbStr(layers.muscleMid);
        const col = p.cookLevel >= 0.72 ? '#5a2614' : baseHex;

        const fScale = isKitchen ? (p.body ? p.body.footprintScale : 1) : (p.scale || 1);
        const hScale = isKitchen ? (p.body ? p.body.heightScale : 1) : 1;
        const depth = ((p.extrudeH || C.SLAB.depth) + C.SLAB.bevelThickness * 1.4) * hScale;
        const rot = isKitchen && p.body ? p.body.rotY : 0;
        const cr = Math.cos(rot), sr = Math.sin(rot);
        const jx = p._tremorX || 0, jz = p._tremorZ || 0;
        const tent = (p.vis && p.vis.tentStrength) || 0;
        const tentL = (p.vis && p.vis.tentLocal) || null;

        const toW = pt => {
          let lx = pt[0], lz = pt[1];
          // Mirror real-time Skin-Tenting pinch in 2D fallback too!
          if (tent > 0.01 && tentL) {
            const d = Math.hypot(lx - tentL.x, lz - tentL.z);
            const g = Math.exp(-(d * d) / 0.36) * tent * 0.32;
            lx += (tentL.x - lx) * g;
            lz += (tentL.z - lz) * g;
          }
          return [
            p.wx + jx + (lx * cr - lz * sr) * fScale,
            p.wz + jz + (lx * sr + lz * cr) * fScale
          ];
        };

        const basePts = poly.map(pt => { const [wx, wz] = toW(pt); return proj(wx, p.wy || 0.14, wz); });
        const topPts = poly.map(pt => { const [wx, wz] = toW(pt); return proj(wx, (p.wy || 0.14) + depth, wz); });

        // Directional cast shadow offset opposite key light (+3.6, +11.5, +4.6)
        ctx.fillStyle = 'rgba(42,22,10,0.26)';
        ctx.beginPath();
        basePts.forEach((s, idx) => idx === 0 ? ctx.moveTo(s[0] - 8, s[1] + 9) : ctx.lineTo(s[0] - 8, s[1] + 9));
        ctx.closePath(); ctx.fill();

        const cutEdges = (p.faceRig && p.faceRig.cutEdges) || [];
        // Extruded side walls: ONLY severed cut edges show 4-Layer Wet Meat; uncut walls keep outer skin!
        for (let i = 0; i < basePts.length; i++) {
          const j = (i + 1) % basePts.length;
          const midLx = (poly[i][0] + poly[j][0]) * 0.5;
          const midLz = (poly[i][1] + poly[j][1]) * 0.5;
          const isSeveredWall = p.isCut && cutEdges.length > 0 && projectOntoCutEdges(midLx, midLz, cutEdges).dist < 0.12;

          ctx.fillStyle = p.cookLevel >= 0.72 ? '#30140a' : (isSeveredWall ? muscleCol : skinSideCol);
          ctx.beginPath();
          ctx.moveTo(topPts[i][0], topPts[i][1]);
          ctx.lineTo(topPts[j][0], topPts[j][1]);
          ctx.lineTo(basePts[j][0], basePts[j][1]);
          ctx.lineTo(basePts[i][0], basePts[i][1]);
          ctx.closePath(); ctx.fill();

          // Render visible 4-layer fascia band & curled epidermis lip on severed walls!
          if (isSeveredWall && p.cookLevel < 0.72) {
            ctx.strokeStyle = fasciaCol;
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo((topPts[i][0] * 0.78 + basePts[i][0] * 0.22), (topPts[i][1] * 0.78 + basePts[i][1] * 0.22));
            ctx.lineTo((topPts[j][0] * 0.78 + basePts[j][0] * 0.22), (topPts[j][1] * 0.78 + basePts[j][1] * 0.22));
            ctx.stroke();
            ctx.strokeStyle = epiCol;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(topPts[i][0], topPts[i][1]); ctx.lineTo(topPts[j][0], topPts[j][1]);
            ctx.stroke();
          }
        }

        // Top Dermis Skin Cap + SSS warm rim stroke
        ctx.fillStyle = col;
        ctx.strokeStyle = tent > 0.05 ? '#fffdf9' : 'rgba(255,244,228,0.62)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        topPts.forEach((s, idx) => idx === 0 ? ctx.moveTo(s[0], s[1]) : ctx.lineTo(s[0], s[1]));
        ctx.closePath(); ctx.fill(); ctx.stroke();

        // Pale tensile stress-whitening band when Scissors tent the skin!
        if (tent > 0.04 && tentL) {
          const sp = proj(...toW([tentL.x, tentL.z]).reduce((acc, v, idx) => idx === 0 ? [v, (p.wy || 0.14) + depth + 0.02] : [acc[0], acc[1], v], []));
          const gW = ctx.createRadialGradient(sp[0], sp[1], 2, sp[0], sp[1], scale * 0.55);
          gW.addColorStop(0, `rgba(255,255,255,${(tent * 0.78).toFixed(2)})`);
          gW.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gW;
          ctx.beginPath(); ctx.arc(sp[0], sp[1], scale * 0.55, 0, Math.PI * 2); ctx.fill();
        }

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

        // Phase 3: Animated Stubby Arms, Round Hands, Legs & Feet (stride, bounce, clutch, slotted tuck!)
        if (BEM.LimbsAnimP3 && BEM.LimbsAnimP3.drawPieceLimbs2D) {
          BEM.LimbsAnimP3.drawPieceLimbs2D(ctx, p, toW, proj, scale, baseHex);
        }
      };

      if (activeStation === 'puzzle' && wv && wv.puzzlePieces) wv.puzzlePieces.forEach(p => drawPolyPiece(p, false));
      if (activeStation === 'kitchen' && wv && wv.kitchenPieces) wv.kitchenPieces.forEach(p => drawPolyPiece(p, true));

      // Draw Active 3D Elastic Verlet Sinew Bridges (multi-segment Bezier polyline + wet fascia specular glint!)
      for (const s of state.sinews) {
        const pA = proj(s.ax, s.ay, s.az);
        const pM = proj(s.mx, s.my, s.mz);
        const pB = proj(s.bx, s.by, s.bz);
        const stretch = Math.min(0.82, s.age / Math.max(0.08, s.snapAt));
        const w = Math.max(1.8, (1 - stretch * 0.62) * scale * 0.068);
        ctx.lineCap = 'round';
        ctx.strokeStyle = s.dropletHex;
        ctx.lineWidth = w;
        ctx.beginPath();
        for (let k = 0; k <= 8; k++) {
          const t = k / 8, ot = 1 - t;
          const qx = ot * ot * pA[0] + 2 * ot * t * pM[0] + t * t * pB[0];
          const qy = ot * ot * pA[1] + 2 * ot * t * pM[1] + t * t * pB[1];
          if (k === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
        }
        ctx.stroke();
        // Inner wet fascia highlight filament
        ctx.strokeStyle = s.highlightHex || 'rgba(255,255,255,0.75)';
        ctx.lineWidth = Math.max(0.9, w * 0.38);
        ctx.beginPath();
        for (let k = 1; k <= 7; k++) {
          const t = k / 8, ot = 1 - t;
          const qx = ot * ot * pA[0] + 2 * ot * t * pM[0] + t * t * pB[0];
          const qy = ot * ot * pA[1] + 2 * ot * t * pM[1] + t * t * pB[1] - 0.8;
          if (k === 1) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
        }
        ctx.stroke();
      }

      if (activeStation === 'kitchen' && wv && wv.kitchenDiceCubes) {
        for (const d of wv.kitchenDiceCubes) {
          const s = proj(d.x, d.y + 0.12, d.z);
          const r = Math.max(5, (d.size || 0.8) * scale * 0.14);
          const col = C.PALETTE[(d.colorIdx || 0) % C.PALETTE.length];
          ctx.fillStyle = col;
          ctx.strokeStyle = 'rgba(40,20,14,0.45)'; ctx.lineWidth = 1.8;
          ctx.fillRect(s[0] - r, s[1] - r, r * 2, r * 2);
          ctx.strokeRect(s[0] - r, s[1] - r, r * 2, r * 2);
        }
      }

      if (activeStation === 'kitchen' && wv && wv.kitchenLooseEyes) {
        for (const e of wv.kitchenLooseEyes) {
          const s = proj(e.x, e.y + 0.14, e.z);
          const r = Math.max(6, scale * 0.12);
          ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#281a12'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#281a12';
          ctx.beginPath(); ctx.arc(s[0] + 2, s[1], r * 0.45, 0, Math.PI * 2); ctx.fill();
        }
      }

      if (refs.visceraSystem && refs.visceraSystem.draw2D) {
        refs.visceraSystem.draw2D(ctx, proj, scale);
      }

      // Phase 3: Real Articulated 3D Scissors / Chef Knife / Cleaver Tool Pose in 2D Fallback!
      if (state.activeToolPose && BEM.CutStage3DModelsP3 && BEM.CutStage3DModelsP3.drawToolPose2D) {
        BEM.CutStage3DModelsP3.drawToolPose2D(ctx, state.activeToolPose, proj, scale, state.activeToolGrimeHex);
      }

      for (const sw of state.sweeps) {
        const a = proj(sw.x1, 0.5, sw.z1), b = proj(sw.x2, 0.5, sw.z2);
        ctx.strokeStyle = sw.color; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      for (const pt of state.particles) {
        const s = proj(pt.x, pt.y, pt.z);
        const alpha = pt.floatUp ? Math.max(0.18, 0.78 * (1 - pt.life / Math.max(0.05, pt.maxLife))) : 1;
        const rad = pt.floatUp
          ? Math.max(4.5, pt.size * scale * 0.145)
          : Math.max(2.5, pt.size * scale * 0.08);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath(); ctx.arc(s[0], s[1], rad, 0, Math.PI * 2); ctx.fill();
        if (pt.floatUp) {
          ctx.strokeStyle = 'rgba(130, 98, 62, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Subtle dark moody vignette post-effect!
      const vig = ctx.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.34, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.76);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(22,12,6,0.28)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, cw, ch);
    }

    initWorld3D();
    // Phase 2 Single-Draw-Call Instanced Viscera works in BOTH WebGL (1 InstancedMesh) and 2D fallback!
    if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.createInstancedVisceraSystem) {
      refs.visceraSystem = BEM.ShadersVisceraP2.createInstancedVisceraSystem(webglOk ? scene : null, {
        maxCount: (BEM.Phase2Contract && BEM.Phase2Contract.TUNABLES.VISCERA_MAX_INSTANCES) || 240
      });
    }
    // Phase 3: Real Articulated 3D Scissors, Chef Knife & Cleaver Rig!
    if (BEM.CutStage3DModelsP3 && BEM.CutStage3DModelsP3.create3DToolRig) {
      refs.toolRig3D = BEM.CutStage3DModelsP3.create3DToolRig(webglOk ? scene : null);
    }
    // Phase 3: Active Picked-Up Juice Dripping System (Instanced teardrops + persistent floor splatter decal!)
    if (BEM.PickupDripP3 && BEM.PickupDripP3.createPickupDripController) {
      refs.pickupDrip = BEM.PickupDripP3.createPickupDripController(webglOk ? scene : null);
    }
    // Phase 3: Papa's Pizzeria Discrete Station Scene Switcher!
    if (BEM.SceneKitchenP3 && BEM.SceneKitchenP3.createSceneSwitcher) {
      const curtainEl = typeof document !== 'undefined' ? document.getElementById('scene-curtain') : null;
      const curtainLbl = typeof document !== 'undefined' ? document.getElementById('scene-curtain-label') : null;
      const stationLabels = { puzzle: 'PUZZLE TRAY', kitchen: 'KITCHEN COUNTER', bowl: 'FIDGET BOWL' };
      refs.sceneSwitcher = BEM.SceneKitchenP3.createSceneSwitcher({
        roots: refs.sceneRoots,
        kitchenSpotLight: refs.kitchenSpotLight,
        onSwap(stationName) {
          state.particles.length = 0;
          state.sweeps.length = 0;
          setStationFraming(stationName);
          if (stationName === 'kitchen') {
            camState.wantX = camState.targetX = C.STATIONS.kitchenX;
            camState.wantZ = camState.targetZ = 0.2;
            camState.wantZoom = camState.zoom = 1.0;
          } else if (stationName === 'bowl') {
            camState.wantX = camState.targetX = C.STATIONS.bowlX;
            camState.wantZ = camState.targetZ = 0.2;
            camState.wantZoom = camState.zoom = 1.05;
          } else {
            camState.wantX = camState.targetX = C.STATIONS.puzzleX;
            camState.wantZ = camState.targetZ = 1.45;
            camState.wantZoom = camState.zoom = 1.0;
          }
          if (BEM.Audio && BEM.Audio.setActiveRoom) BEM.Audio.setActiveRoom(stationName);
        },
        onTransitionFrame(st) {
          const alpha = st ? (st.curtain || 0) : 0;
          const label = st && st.target ? (stationLabels[st.target] || st.target.toUpperCase()) : '';
          if (curtainEl) {
            curtainEl.classList.toggle('active', alpha > 0.05);
            curtainEl.style.opacity = alpha > 0.02 ? String(Math.min(1, alpha)) : '0';
          }
          if (curtainLbl && label) curtainLbl.textContent = label;
        }
      });
    }
    resize();

    return {
      CONFIG,
      camState,
      state,
      refs,
      webglOk,
      resize,
      setStationFraming,
      switchScene,
      getSceneRootsVisible,
      rebuildTrayMesh,
      syncTrayStains,
      syncKitchenPuddles,
      buildPieceVisual,
      rebuildPieceVisual,
      destroyPieceVisual,
      setPieceSkinTenting,
      clearPieceSkinTenting,
      spawnSinewStrands,
      updatePieceTopCap,
      syncContainerVisual,
      addTowerTile,
      addTrophyMosaic,
      emitParticles,
      emitViscera,
      getVisceraStats,
      setParallax,
      setJuiceOffsets,
      setHoverTelegraph,
      setBladePose,
      pose3DTool,
      set3DToolGrime,
      updatePickupDrip,
      getPickupDripStats,
      addBladeSweep,
      addBoardStain,
      screenToBoardXZ,
      stepAndRender
    };
  }

  BEM.Engine3D = { CONFIG, createEngine };
})(typeof window !== 'undefined' ? window : globalThis);
