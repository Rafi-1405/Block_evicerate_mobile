/* Block Eviscerate Mobile — Phase 2 Shaders, IBL Lighting & GPU Instanced Viscera
 * Modules: 2A-Shader (Dermis & 4-Layer Triplanar POM Wet Meat), 2B-Viscera (Single-Draw Instanced),
 *          2D-Shader (Wetness Clearcoat Decay & Trauma Capillary Pulse), 2F-Lighting (Offline Studio IBL + Volumetric Rig).
 *
 * Strictly Three.js r128 compatible (only replaces real ShaderLib.physical r128 chunks).
 * 100% offline procedural (zero CDN/HDR fetches, classic IIFE + CommonJS export).
 * Zero Red Blood default: strictly obeys BEM.Phase2Contract.getMeatRenderMode().
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    IBL: {
      roomSize: 14,
      roomHeight: 9,
      pmremSigma: 0.035,
      defaultEnvMapIntensity: 1.12,
      shellColor: '#2a2623',
      overheadPanelColor: '#fff2dc',
      specularStripColor: '#ffffff',
      coolWallColor: '#b9d8f5',
      steelReflectorColor: '#dde8f2',
      warmBounceColor: '#f0cfa8',
      woodFloorColor: '#b67b46',
      rimCardColor: '#c4e3ff'
    },
    LIGHTING_RIG: {
      rimColor: '#b8dcff',
      rimIntensity: 0.68,
      rimOffsetX: -4.8,
      rimOffsetY: 5.4,
      rimOffsetZ: -5.8,
      coneHeight: 6.4,
      coneRadius: 3.85,
      coneRadialSegments: 32,
      coneColor: '#ffebc7',
      coneOpacity: 0.11,
      coneFresnelPower: 1.8,
      coneOffsetX: 0.2,
      coneOffsetZ: 0.08,
      dustCount: 48,
      dustColor: '#fff5df',
      dustOpacity: 0.42,
      dustMinSize: 2.2,
      dustMaxSize: 5.2,
      dustDriftSpeed: 0.45
    },
    SKIN_SHADER: {
      poreScale: 5.4,
      poreNormalStrength: 0.34,
      sssStrength: 0.40,
      sssFresnelPower: 2.2,
      tentRadius: 0.78,
      tentDepth: 0.11,
      breathAmp: 0.008,
      pulseAmp: 0.015,
      tremorAmp: 0.012,
      tremorThreshold: 0.56,
      dissociatedThreshold: 0.86,
      wetRoughMin: 0.06,
      wetRoughMax: 0.52
    },
    MEAT_SHADER: {
      pomSteps: 4,
      pomScale: 0.045,
      cavityStrength: 0.48,
      normalStrength: 0.85,
      sssStrength: 0.34,
      sssFresnelPower: 2.2,
      dualLobeSharpPower: 76.0,
      dualLobeBroadPower: 14.0,
      dualLobeSharpGain: 0.46,
      dualLobeBroadGain: 0.18,
      wetRoughMin: 0.06,
      wetRoughMax: 0.52
    },
    VISCERA: {
      maxCount: 240,
      baseRadius: 0.064,
      gravity: -22.0,
      airDrag: 0.988,
      floorY: 0.03,
      maxLifetimeSec: 3.4,
      splatThrottleMs: 42,
      dropletRatio: 0.56,
      fleckRatio: 0.22
    }
  };

  /* ---------- Color & Contract Utilities ---------- */

  function getContract() {
    return BEM.Phase2Contract || null;
  }

  function getTunables() {
    const c = getContract();
    return (c && c.TUNABLES) || {};
  }

  function getMeatMode(override) {
    if (override === 'raw-anatomical' || override === 'chroma-meat') return override;
    const c = getContract();
    if (c && typeof c.getMeatRenderMode === 'function') return c.getMeatRenderMode();
    return (BEM.CONFIG && BEM.CONFIG.PBR_RENDER && BEM.CONFIG.PBR_RENDER.meatMode) || 'chroma-meat';
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#ff9632').replace('#', '');
    const n = parseInt(clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean, 16);
    if (isNaN(n)) return [255, 150, 50];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHex(rgb) {
    const clampByte = v => Math.max(0, Math.min(255, Math.round(v)));
    const h = n => clampByte(n).toString(16).padStart(2, '0');
    return '#' + h(rgb[0]) + h(rgb[1]) + h(rgb[2]);
  }

  function rgbToHsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    let h = 0, s = 0;
    const l = (max + min) * 0.5;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    const hn = (((h % 360) + 360) % 360) / 360;
    const sc = Math.max(0, Math.min(1, s));
    const lc = Math.max(0, Math.min(1, l));
    if (sc === 0) {
      const v = Math.round(lc * 255);
      return [v, v, v];
    }
    const q = lc < 0.5 ? lc * (1 + sc) : lc + sc - lc * sc;
    const p = 2 * lc - q;
    const hue2rgb = t => {
      let tn = t;
      if (tn < 0) tn += 1;
      if (tn > 1) tn -= 1;
      if (tn < 1 / 6) return p + (q - p) * 6 * tn;
      if (tn < 1 / 2) return q;
      if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(hn + 1 / 3) * 255),
      Math.round(hue2rgb(hn) * 255),
      Math.round(hue2rgb(hn - 1 / 3) * 255)
    ];
  }

  function computeMeatColors(baseHex, modeOverride) {
    const mode = getMeatMode(modeOverride);
    if (BEM.PBR && typeof BEM.PBR.computeMeatLayerColors === 'function') {
      return BEM.PBR.computeMeatLayerColors(baseHex, mode);
    }
    if (mode === 'raw-anatomical') {
      return {
        epidermis: [82, 18, 24],
        fascia: [244, 218, 206],
        muscleDeep: [132, 18, 28],
        muscleMid: [186, 36, 46],
        vein: [248, 224, 214]
      };
    }
    const [h, s, l] = rgbToHsl(...hexToRgb(baseHex));
    return {
      epidermis: hslToRgb(h + 10, Math.min(1, s * 1.12), Math.max(0.14, l * 0.36)),
      fascia: hslToRgb(h - 6, Math.max(0.18, s * 0.38), Math.min(0.93, l + 0.34)),
      muscleDeep: hslToRgb(h + 6, Math.min(1, s * 1.18), Math.max(0.18, l * 0.52)),
      muscleMid: hslToRgb(h + 2, Math.min(1, s * 1.10), Math.max(0.28, l * 0.76)),
      vein: hslToRgb(h - 4, Math.max(0.14, s * 0.32), Math.min(0.96, l + 0.38))
    };
  }

  function paletteHex(colorIdx) {
    const pal = (BEM.CONFIG && BEM.CONFIG.PALETTE) || ['#ff9632'];
    const idx = Math.abs(Math.floor(colorIdx || 0)) % pal.length;
    return pal[idx];
  }

  function createSharedUniforms(opts) {
    const c = getContract();
    if (c && typeof c.createSharedShaderUniforms === 'function') {
      return c.createSharedShaderUniforms(opts || {});
    }
    const o = opts || {};
    const hasThree = typeof THREE !== 'undefined';
    const bp = o.bladePos || [0, 0];
    const bd = o.bladeDir || [1, 0];
    return {
      uWetness: { value: o.wetness !== undefined ? o.wetness : 0.0 },
      uBladePos: { value: hasThree ? new THREE.Vector2(bp[0] || 0, bp[1] || 0) : { x: bp[0] || 0, y: bp[1] || 0 } },
      uBladeDir: { value: hasThree ? new THREE.Vector2(bd[0] !== undefined ? bd[0] : 1, bd[1] || 0) : { x: bd[0] !== undefined ? bd[0] : 1, y: bd[1] || 0 } },
      uPullStrength: { value: o.pullStrength !== undefined ? o.pullStrength : 0.0 },
      uTraumaLevel: { value: o.traumaLevel !== undefined ? o.traumaLevel : 0.0 },
      uTime: { value: o.time !== undefined ? o.time : 0.0 }
    };
  }

  function makeColor(rgb) {
    return new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  }

  /* ---------- 1. Procedural Offline Studio-Kitchen IBL (PMREMGenerator) ---------- */

  function createKitchenEnvironment(renderer, scene, opts = {}) {
    if (typeof THREE === 'undefined' || !renderer || !scene || typeof THREE.PMREMGenerator !== 'function') {
      return { ok: false, reason: 'pmrem_unavailable', envMap: null, dispose: () => {} };
    }
    const cfg = Object.assign({}, CONFIG.IBL, opts);
    const disposables = [];
    let pmrem = null;
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      if (typeof pmrem.compileEquirectangularShader === 'function') {
        pmrem.compileEquirectangularShader();
      }

      const envScene = new THREE.Scene();
      const halfW = cfg.roomSize * 0.5;
      const halfH = cfg.roomHeight * 0.5;

      const addPanel = (geo, hex, x, y, z, rx, ry, rz, side) => {
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(hex),
          side: side !== undefined ? side : THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        if (rx || ry || rz) mesh.rotation.set(rx || 0, ry || 0, rz || 0);
        envScene.add(mesh);
        disposables.push(geo, mat);
        return mesh;
      };

      // Enclosing studio kitchen shell (gives clear contrast between light cards and room darks)
      addPanel(
        new THREE.BoxGeometry(cfg.roomSize, cfg.roomHeight, cfg.roomSize),
        cfg.shellColor, 0, 0, 0, 0, 0, 0, THREE.BackSide
      );

      // Warm overhead studio softbox panel
      addPanel(
        new THREE.PlaneGeometry(6.8, 5.2),
        cfg.overheadPanelColor, 0.3, halfH - 0.15, 0.4, Math.PI * 0.5, 0, 0
      );

      // Crisp specular strip inside overhead lamp for pinpoint wet-meat catchlights
      addPanel(
        new THREE.PlaneGeometry(2.6, 0.75),
        cfg.specularStripColor, 0.4, halfH - 0.22, 0.2, Math.PI * 0.5, 0, 0
      );

      // Cool tiled kitchen rear wall bounce
      addPanel(
        new THREE.PlaneGeometry(11.0, 5.4),
        cfg.coolWallColor, 0, 0.6, -halfW + 0.18, 0, 0, 0
      );

      // Brushed stainless-steel right reflector card
      addPanel(
        new THREE.PlaneGeometry(8.5, 4.6),
        cfg.steelReflectorColor, halfW - 0.18, 0.4, 0.2, 0, -Math.PI * 0.5, 0
      );

      // Opposite warm counter fill card
      addPanel(
        new THREE.PlaneGeometry(7.2, 4.0),
        cfg.warmBounceColor, -halfW + 0.18, 0.1, 0.8, 0, Math.PI * 0.5, 0
      );

      // Warm end-grain butcher-wood floor bounce
      addPanel(
        new THREE.PlaneGeometry(12.0, 12.0),
        cfg.woodFloorColor, 0, -halfH + 0.18, 0, -Math.PI * 0.5, 0, 0
      );

      // Cool rear-top-left rim separation card
      addPanel(
        new THREE.PlaneGeometry(4.2, 2.4),
        cfg.rimCardColor, -3.2, 2.6, -halfW + 0.45, 0.25, 0.42, 0
      );

      const rt = pmrem.fromScene(envScene, cfg.pmremSigma);
      const envMap = rt.texture;
      scene.environment = envMap;
      scene.userData = scene.userData || {};
      scene.userData.defaultEnvMapIntensity = cfg.defaultEnvMapIntensity;

      // Apply sensible default envMapIntensity to existing physical/standard materials if not explicitly locked
      if (typeof scene.traverse === 'function') {
        scene.traverse(obj => {
          const m = obj && obj.material;
          if (!m) return;
          const list = Array.isArray(m) ? m : [m];
          for (let i = 0; i < list.length; i++) {
            const mat = list[i];
            if (mat && typeof mat.envMapIntensity === 'number' && !mat.userData.lockEnvIntensity) {
              mat.envMapIntensity = cfg.defaultEnvMapIntensity;
            }
          }
        });
      }

      for (let i = 0; i < disposables.length; i++) {
        if (disposables[i] && typeof disposables[i].dispose === 'function') disposables[i].dispose();
      }
      pmrem.dispose();

      return {
        ok: true,
        envMap,
        renderTarget: rt,
        envMapIntensity: cfg.defaultEnvMapIntensity,
        dispose() {
          if (scene.environment === envMap) scene.environment = null;
          if (rt && typeof rt.dispose === 'function') rt.dispose();
        }
      };
    } catch (err) {
      for (let i = 0; i < disposables.length; i++) {
        if (disposables[i] && typeof disposables[i].dispose === 'function') disposables[i].dispose();
      }
      if (pmrem && typeof pmrem.dispose === 'function') pmrem.dispose();
      return { ok: false, reason: err && err.message ? err.message : 'pmrem_failed', envMap: null, dispose: () => {} };
    }
  }

  /* ---------- 2. Kitchen Atmospheric Lighting Rig (Rim + Fresnel Volumetric Cone + Dust Motes) ---------- */

  function createKitchenLightingRig(scene, kitchenX, cfg = {}) {
    if (typeof THREE === 'undefined' || !scene) {
      return {
        group: null,
        rimLight: null,
        lampCone: null,
        dustMotes: null,
        update() {},
        dispose() {}
      };
    }

    const opt = Object.assign({}, CONFIG.LIGHTING_RIG, cfg);
    const kx = typeof kitchenX === 'number'
      ? kitchenX
      : ((BEM.CONFIG && BEM.CONFIG.STATIONS && BEM.CONFIG.STATIONS.kitchenX) || 13.5);

    const group = new THREE.Group();
    group.name = 'BEM_KitchenLightingRigP2';

    // 2A. Cool Rim Back-Light Separation (rear-top-left separating silhouettes from butcher block)
    const rimTarget = new THREE.Object3D();
    rimTarget.position.set(kx, 0.25, 0);
    group.add(rimTarget);

    const rimLight = new THREE.DirectionalLight(opt.rimColor, opt.rimIntensity);
    rimLight.position.set(kx + opt.rimOffsetX, opt.rimOffsetY, opt.rimOffsetZ);
    rimLight.target = rimTarget;
    group.add(rimLight);

    // 2B. Fresnel-Faded Volumetric Overhead Lamp Cone (zero hard edges, zero white-out)
    const coneGeo = new THREE.ConeGeometry(opt.coneRadius, opt.coneHeight, opt.coneRadialSegments, 1, true);
    const coneUniforms = {
      uColor: { value: new THREE.Color(opt.coneColor) },
      uOpacity: { value: opt.coneOpacity },
      uFresnelPow: { value: opt.coneFresnelPower },
      uTime: { value: 0.0 },
      uStationFade: { value: 1.0 }
    };
    const coneMat = new THREE.ShaderMaterial({
      uniforms: coneUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vViewNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mvPos = modelViewMatrix * vec4( position, 1.0 );',
        '  vViewNormal = normalize( normalMatrix * normal );',
        '  vViewDir = normalize( -mvPos.xyz );',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'uniform float uFresnelPow;',
        'uniform float uTime;',
        'uniform float uStationFade;',
        'varying vec2 vUv;',
        'varying vec3 vViewNormal;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  float ndotv = abs( dot( normalize( vViewNormal ), normalize( vViewDir ) ) );',
        '  float fresnelFade = pow( clamp( ndotv, 0.0, 1.0 ), uFresnelPow );',
        '  float bottomFade = smoothstep( 0.0, 0.30, vUv.y );',
        '  float topCapFade = smoothstep( 1.0, 0.84, vUv.y );',
        '  float verticalAtten = mix( 0.24, 1.0, vUv.y ) * bottomFade * topCapFade;',
        '  float airShimmer = 0.94 + 0.06 * sin( vUv.y * 9.0 - uTime * 1.1 + vUv.x * 6.2831 );',
        '  float alpha = uOpacity * fresnelFade * verticalAtten * airShimmer * uStationFade;',
        '  gl_FragColor = vec4( uColor * alpha, alpha );',
        '}'
      ].join('\n')
    });

    const lampCone = new THREE.Mesh(coneGeo, coneMat);
    lampCone.position.set(kx + opt.coneOffsetX, opt.coneHeight * 0.5 + 0.14, opt.coneOffsetZ);
    lampCone.renderOrder = 4;
    lampCone.frustumCulled = false;
    group.add(lampCone);

    // 2C. Drifting Dust Motes (48 soft particles inside lamp cone, single draw call!)
    const count = opt.dustCount || 48;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    let rng = 9421;
    const rand = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const hFrac = 0.12 + rand() * 0.82; // vertical fraction inside cone
      const maxR = opt.coneRadius * (1.0 - hFrac * 0.72) * 0.78;
      const r = Math.sqrt(rand()) * maxR;
      const ang = rand() * Math.PI * 2;
      positions[i * 3] = kx + opt.coneOffsetX + Math.cos(ang) * r;
      positions[i * 3 + 1] = 0.35 + hFrac * (opt.coneHeight - 0.75);
      positions[i * 3 + 2] = opt.coneOffsetZ + Math.sin(ang) * r;

      seeds[i * 3] = rand() * 6.2831;
      seeds[i * 3 + 1] = 0.65 + rand() * 0.85;
      seeds[i * 3 + 2] = rand();
      sizes[i] = opt.dustMinSize + rand() * (opt.dustMaxSize - opt.dustMinSize);
    }

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const dustUniforms = {
      uTime: { value: 0.0 },
      uDriftSpeed: { value: opt.dustDriftSpeed },
      uColor: { value: new THREE.Color(opt.dustColor) },
      uOpacity: { value: opt.dustOpacity },
      uStationFade: { value: 1.0 }
    };
    const dustMat = new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'attribute vec3 aSeed;',
        'attribute float aSize;',
        'uniform float uTime;',
        'uniform float uDriftSpeed;',
        'varying float vTwinkle;',
        'void main() {',
        '  vec3 p = position;',
        '  float t = uTime * uDriftSpeed * aSeed.y + aSeed.x;',
        '  p.x += sin( t * 0.9 + aSeed.z * 6.2831 ) * 0.28;',
        '  p.y += sin( t * 0.55 + aSeed.x ) * 0.22;',
        '  p.z += cos( t * 0.82 + aSeed.z * 4.5 ) * 0.24;',
        '  vTwinkle = 0.48 + 0.52 * sin( t * 1.45 + aSeed.z * 12.0 );',
        '  vec4 mvPos = modelViewMatrix * vec4( p, 1.0 );',
        '  gl_PointSize = aSize;',
        '  gl_Position = projectionMatrix * mvPos;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uOpacity;',
        'uniform float uStationFade;',
        'varying float vTwinkle;',
        'void main() {',
        '  float d = length( gl_PointCoord - vec2( 0.5 ) );',
        '  if ( d > 0.5 ) discard;',
        '  float softDisc = smoothstep( 0.5, 0.08, d );',
        '  float alpha = softDisc * softDisc * uOpacity * vTwinkle * uStationFade;',
        '  gl_FragColor = vec4( uColor * alpha, alpha );',
        '}'
      ].join('\n')
    });

    const dustMotes = new THREE.Points(dustGeo, dustMat);
    dustMotes.renderOrder = 5;
    dustMotes.frustumCulled = false;
    group.add(dustMotes);

    scene.add(group);

    let currentFade = 1.0;

    return {
      group,
      rimLight,
      lampCone,
      dustMotes,
      update(dt, time, activeStation) {
        const safeDt = Math.min(0.1, Math.max(0, dt || 0.016));
        const targetFade = !activeStation || activeStation === 'kitchen' ? 1.0 : 0.35;
        currentFade += (targetFade - currentFade) * Math.min(1, safeDt * 4.5);
        const t = typeof time === 'number' ? time : (coneUniforms.uTime.value + safeDt);
        coneUniforms.uTime.value = t;
        coneUniforms.uStationFade.value = currentFade;
        dustUniforms.uTime.value = t;
        dustUniforms.uStationFade.value = currentFade;
      },
      dispose() {
        scene.remove(group);
        coneGeo.dispose();
        coneMat.dispose();
        dustGeo.dispose();
        dustMat.dispose();
      }
    };
  }

  /* ---------- 3. Phase 2 Upgraded Shaders (Living Dermis & 4-Layer Triplanar POM Wet Meat) ---------- */

  function ensureDerivativesExtension(mat) {
    mat.extensions = Object.assign({}, mat.extensions, { derivatives: true });
  }

  /* 3A. Upgrade Material 0 (Living Dermis Skin) */
  function upgradeOuterSkinMaterial(mat, baseHex, opts = {}) {
    if (!mat) return mat;
    const S = CONFIG.SKIN_SHADER;
    const T = getTunables();
    const rgb = hexToRgb(baseHex || '#ff9632');
    const hasThree = typeof THREE !== 'undefined';

    const sssCol = hasThree
      ? new THREE.Color(
          Math.min(1, (rgb[0] / 255) * 1.18 + 0.08),
          Math.min(1, (rgb[1] / 255) * 0.92 + 0.03),
          Math.min(1, (rgb[2] / 255) * 0.88 + 0.02)
        )
      : { r: 1, g: 0.7, b: 0.5 };

    const shared = createSharedUniforms(opts);
    const uniforms = Object.assign(shared, {
      uTentRadius: { value: opts.tentRadius !== undefined ? opts.tentRadius : S.tentRadius },
      uTentDepth: { value: opts.tentDepth !== undefined ? opts.tentDepth : S.tentDepth },
      uSssColor: { value: sssCol },
      uSssStrength: { value: opts.sssStrength !== undefined ? opts.sssStrength : S.sssStrength },
      uSssFresnelPow: { value: opts.sssFresnelPower !== undefined ? opts.sssFresnelPower : S.sssFresnelPower },
      uPoreScale: { value: opts.poreScale !== undefined ? opts.poreScale : S.poreScale },
      uPoreNormalStrength: { value: opts.poreNormalStrength !== undefined ? opts.poreNormalStrength : S.poreNormalStrength },
      uWetRoughMin: { value: T.WET_CLEARCOAT_MIN_ROUGH !== undefined ? T.WET_CLEARCOAT_MIN_ROUGH : S.wetRoughMin },
      uWetRoughMax: { value: T.WET_CLEARCOAT_MAX_ROUGH !== undefined ? T.WET_CLEARCOAT_MAX_ROUGH : S.wetRoughMax },
      uBreathAmp: { value: S.breathAmp },
      uPulseAmp: { value: S.pulseAmp },
      uTremorAmp: { value: S.tremorAmp }
    });

    ensureDerivativesExtension(mat);
    mat.userData = mat.userData || {};
    mat.userData.p2Uniforms = uniforms;
    mat.userData.skinUniforms = uniforms; // Backward-compatible alias for engine3d tenting hooks!
    mat.userData.isP2UpgradedSkin = true;
    mat.customProgramCacheKey = () => 'bem_p2_outer_dermis_v2';

    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWetness;
          uniform vec2 uBladePos;
          uniform vec2 uBladeDir;
          uniform float uPullStrength;
          uniform float uTraumaLevel;
          uniform float uTime;
          uniform float uTentRadius;
          uniform float uTentDepth;
          uniform float uBreathAmp;
          uniform float uPulseAmp;
          uniform float uTremorAmp;
          varying float vTentStretch;
          varying vec3 vDermisWorldNormal;
          varying vec3 vObjPos;
          varying vec3 vObjNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vObjPos = position;
          vObjNormal = normalize( objectNormal );

          // GPU Capillary Pulse, Calm Breathing, Trauma Micro-Tremor & Dissociated Limp Stillness
          float trauma = clamp( uTraumaLevel, 0.0, 1.0 );
          float limpDamp = 1.0 - smoothstep( 0.84, 0.90, trauma );
          float calmMask = 1.0 - smoothstep( 0.16, 0.42, trauma );
          float panicMask = smoothstep( 0.18, 0.60, trauma ) * limpDamp;
          float tremorMask = smoothstep( 0.56, 0.72, trauma ) * limpDamp;

          float calmBreath = sin( uTime * 2.1 ) * uBreathAmp * calmMask;
          float pulseFreq = mix( 5.2, 12.5, trauma );
          float capWave = pow( 0.5 + 0.5 * sin( uTime * pulseFreq - ( position.x + position.z ) * 2.4 ), 2.0 );
          float capPulse = ( capWave - 0.35 ) * uPulseAmp * panicMask;

          float tPhase = uTime * 46.0 + position.x * 19.0 + position.z * 23.0;
          vec3 microTremor = vec3( sin( tPhase ), cos( tPhase * 1.13 ) * 0.4, cos( tPhase * 0.91 ) ) * uTremorAmp * tremorMask;
          float topMask = smoothstep( 0.02, 0.28, transformed.y );
          transformed += objectNormal * ( calmBreath + capPulse ) * ( 0.45 + 0.55 * topMask ) + microTremor * topMask;

          // Phase 1+2 Real-Time Gaussian Skin-Tenting along active blade pinch zone
          vTentStretch = 0.0;
          if ( uPullStrength > 0.001 ) {
            vec2 bDir = normalize( uBladeDir + vec2( 1e-5, 0.0 ) );
            vec2 rel = transformed.xz - uBladePos;
            float perp = dot( rel, vec2( -bDir.y, bDir.x ) );
            float along = dot( rel, bDir );
            float gPerp = exp( - ( perp * perp ) / max( 0.02, uTentRadius * uTentRadius * 0.28 ) );
            float gAlong = exp( - ( along * along ) / max( 0.08, uTentRadius * uTentRadius * 1.65 ) );
            float tent = uPullStrength * gPerp * gAlong;
            transformed.xz -= vec2( -bDir.y, bDir.x ) * perp * tent * 0.46;
            transformed.y -= tent * uTentDepth * smoothstep( 0.04, 0.32, transformed.y );
            vTentStretch = clamp( tent * 1.35, 0.0, 1.0 );
          }
          vDermisWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWetness;
          uniform float uTraumaLevel;
          uniform float uTime;
          uniform vec3 uSssColor;
          uniform float uSssStrength;
          uniform float uSssFresnelPow;
          uniform float uPoreScale;
          uniform float uPoreNormalStrength;
          uniform float uWetRoughMin;
          uniform float uWetRoughMax;
          varying float vTentStretch;
          varying vec3 vDermisWorldNormal;
          varying vec3 vObjPos;
          varying vec3 vObjNormal;

          float bemSkinHash( vec2 p ) {
            return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
          }

          float bemSkinNoise( vec2 p ) {
            vec2 i = floor( p );
            vec2 f = fract( p );
            vec2 u = f * f * ( 3.0 - 2.0 * f );
            float a = bemSkinHash( i );
            float b = bemSkinHash( i + vec2( 1.0, 0.0 ) );
            float c = bemSkinHash( i + vec2( 0.0, 1.0 ) );
            float d = bemSkinHash( i + vec2( 1.0, 1.0 ) );
            return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
          }

          float bemSkinPorePlane( vec2 uv ) {
            vec2 g = floor( uv );
            vec2 f = fract( uv ) - 0.5;
            vec2 jitter = vec2( bemSkinHash( g ), bemSkinHash( g + 19.3 ) ) - 0.5;
            float d = length( f - jitter * 0.48 );
            float dimple = smoothstep( 0.05, 0.32, d );
            float mottle = bemSkinNoise( uv * 0.35 );
            return mix( 0.38, 1.0, dimple ) * 0.72 + mottle * 0.28;
          }

          float bemTriplanarSkinPore( vec3 objP, vec3 objN ) {
            vec3 w = pow( abs( normalize( objN ) ), vec3( 4.0 ) );
            w /= max( 0.0001, w.x + w.y + w.z );
            vec3 sp = objP * uPoreScale;
            float pXY = bemSkinPorePlane( sp.xy );
            float pXZ = bemSkinPorePlane( sp.xz );
            float pYZ = bemSkinPorePlane( sp.yz );
            return pXY * w.z + pXZ * w.y + pYZ * w.x;
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float bemSkinPoreH = bemTriplanarSkinPore( vObjPos, vObjNormal );
          float bemWetClamped = clamp( uWetness, 0.0, 1.0 );
          // Subtle triplanar micro-pore shading (zero UV stretch on angled/dented surfaces)
          diffuseColor.rgb *= mix( 0.90, 1.04, bemSkinPoreH );
          // Subtle trauma capillary flush derived strictly from block albedo
          float bemFlushPulse = ( 0.5 + 0.5 * sin( uTime * 8.5 ) ) * smoothstep( 0.25, 0.75, uTraumaLevel ) * ( 1.0 - smoothstep( 0.84, 0.92, uTraumaLevel ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.09, bemFlushPulse * 0.22 );
          // Pale tensile stress-whitening sheen along active Scissors/Blade pinch zone
          if ( vTentStretch > 0.005 ) {
            vec3 stressPale = mix( diffuseColor.rgb, vec3( 0.97, 0.96, 0.94 ), 0.68 );
            diffuseColor.rgb = mix( diffuseColor.rgb, stressPale, clamp( vTentStretch, 0.0, 0.88 ) );
          }`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp( roughnessFactor * mix( 1.08, 0.92, bemSkinPoreH ) * mix( 1.0, 0.68, bemWetClamped ), 0.08, 0.95 );`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // Analytical Screen-Space Normal Perturbation (dFdx/dFdy) on triplanar dermal pore heightfield
          vec3 bemPosDx = dFdx( -vViewPosition );
          vec3 bemPosDy = dFdy( -vViewPosition );
          vec3 bemR1 = cross( bemPosDy, normal );
          vec3 bemR2 = cross( normal, bemPosDx );
          float bemDet = dot( bemPosDx, bemR1 );
          float bemDhDx = dFdx( bemSkinPoreH );
          float bemDhDy = dFdy( bemSkinPoreH );
          vec3 bemSurfGrad = sign( bemDet ) * ( bemDhDx * bemR1 + bemDhDy * bemR2 );
          normal = normalize( max( abs( bemDet ), 1e-6 ) * normal - bemSurfGrad * uPoreNormalStrength );`
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
          #ifdef CLEARCOAT
            // Sweating / freshly cut skin glistens via wet clearcoat, then decays smoothly to matte
            material.clearcoat = mix( material.clearcoat, 0.92, bemWetClamped * 0.72 );
            material.clearcoatRoughness = clamp( mix( uWetRoughMax, uWetRoughMin, bemWetClamped ) + geometryRoughness, 0.0525, 1.0 );
          #endif`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Thickness-approximated SSS + Fresnel rim glow (pow(1 - |N.V|, 2.2))
          vec3 sssView = normalize( vViewPosition );
          vec3 sssN = normalize( normal );
          float rimSss = pow( 1.0 - clamp( abs( dot( sssN, sssView ) ), 0.0, 1.0 ), uSssFresnelPow );
          float topWrap = clamp( vDermisWorldNormal.y * 0.45 + 0.55, 0.0, 1.0 );
          float thinApprox = mix( 0.65, 1.15, 1.0 - clamp( abs( vObjNormal.y ), 0.0, 1.0 ) );
          vec3 sssGlow = uSssColor * ( rimSss * 0.72 * thinApprox + topWrap * 0.28 ) * uSssStrength;
          reflectedLight.indirectDiffuse += sssGlow;`
        );
    };

    mat.needsUpdate = true;
    return mat;
  }

  /* 3B. Upgrade Material 1 (4-Layer Triplanar POM Wet Meat Cross-Section) */
  function upgradeExposedMeatMaterial(mat, baseHex, meatMode, opts = {}) {
    if (!mat) return mat;
    const M = CONFIG.MEAT_SHADER;
    const T = getTunables();
    const mode = getMeatMode(meatMode);
    const layers = computeMeatColors(baseHex || '#ff9632', mode);
    const hasThree = typeof THREE !== 'undefined';
    const toC = rgb => hasThree ? makeColor(rgb) : { r: rgb[0] / 255, g: rgb[1] / 255, b: rgb[2] / 255 };

    const shared = createSharedUniforms(Object.assign({ wetness: 1.0 }, opts));
    const uniforms = Object.assign(shared, {
      uEpidermisCol: { value: toC(layers.epidermis) },
      uFasciaCol: { value: toC(layers.fascia) },
      uMuscleDeepCol: { value: toC(layers.muscleDeep) },
      uMuscleMidCol: { value: toC(layers.muscleMid) },
      uVeinCol: { value: toC(layers.vein) },
      uPomScale: { value: opts.pomScale !== undefined ? opts.pomScale : M.pomScale },
      uCavityStrength: { value: opts.cavityStrength !== undefined ? opts.cavityStrength : M.cavityStrength },
      uNormalStrength: { value: opts.normalStrength !== undefined ? opts.normalStrength : M.normalStrength },
      uSssStrength: { value: opts.sssStrength !== undefined ? opts.sssStrength : M.sssStrength },
      uSssFresnelPow: { value: opts.sssFresnelPower !== undefined ? opts.sssFresnelPower : M.sssFresnelPower },
      uDualSharpPow: { value: M.dualLobeSharpPower },
      uDualBroadPow: { value: M.dualLobeBroadPower },
      uDualSharpGain: { value: M.dualLobeSharpGain },
      uDualBroadGain: { value: M.dualLobeBroadGain },
      uWetRoughMin: { value: T.WET_CLEARCOAT_MIN_ROUGH !== undefined ? T.WET_CLEARCOAT_MIN_ROUGH : M.wetRoughMin },
      uWetRoughMax: { value: T.WET_CLEARCOAT_MAX_ROUGH !== undefined ? T.WET_CLEARCOAT_MAX_ROUGH : M.wetRoughMax }
    });

    ensureDerivativesExtension(mat);
    mat.userData = mat.userData || {};
    mat.userData.p2Uniforms = uniforms;
    mat.userData.meatUniforms = uniforms; // Backward-compatible alias
    mat.userData.meatMode = mode;
    mat.userData.isP2UpgradedMeat = true;
    mat.customProgramCacheKey = () => 'bem_p2_4layer_wet_meat_v2';

    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec2 aMeatUV;
          varying vec2 vMeatUV;
          varying vec3 vObjPos;
          varying vec3 vObjNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vMeatUV = aMeatUV;
          vObjPos = position;
          vObjNormal = normalize( objectNormal );`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWetness;
          uniform float uTraumaLevel;
          uniform float uTime;
          uniform vec3 uEpidermisCol;
          uniform vec3 uFasciaCol;
          uniform vec3 uMuscleDeepCol;
          uniform vec3 uMuscleMidCol;
          uniform vec3 uVeinCol;
          uniform float uPomScale;
          uniform float uCavityStrength;
          uniform float uNormalStrength;
          uniform float uSssStrength;
          uniform float uSssFresnelPow;
          uniform float uDualSharpPow;
          uniform float uDualBroadPow;
          uniform float uDualSharpGain;
          uniform float uDualBroadGain;
          uniform float uWetRoughMin;
          uniform float uWetRoughMax;
          varying vec2 vMeatUV;
          varying vec3 vObjPos;
          varying vec3 vObjNormal;

          vec2 bemHash2( vec2 p ) {
            p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) );
            return fract( sin( p ) * 43758.5453 );
          }

          float bemNoise( vec2 p ) {
            vec2 i = floor( p );
            vec2 f = fract( p );
            vec2 u = f * f * ( 3.0 - 2.0 * f );
            float a = fract( sin( dot( i, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
            float b = fract( sin( dot( i + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
            float c = fract( sin( dot( i + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
            float d = fract( sin( dot( i + vec2( 1.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
            return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
          }

          // Returns vec3( F1 nearest cell center, F2-F1 cell border distance, cellId )
          vec3 bemWorley( vec2 p ) {
            vec2 n = floor( p );
            vec2 f = fract( p );
            float f1 = 8.0;
            float f2 = 8.0;
            float cid = 0.0;
            for ( int j = -1; j <= 1; j ++ ) {
              for ( int i = -1; i <= 1; i ++ ) {
                vec2 g = vec2( float( i ), float( j ) );
                vec2 o = bemHash2( n + g );
                vec2 r = g + o - f;
                float d = dot( r, r );
                if ( d < f1 ) {
                  f2 = f1;
                  f1 = d;
                  cid = o.x + o.y * 13.0;
                } else if ( d < f2 ) {
                  f2 = d;
                }
              }
            }
            return vec3( sqrt( f1 ), sqrt( f2 ) - sqrt( f1 ), cid );
          }

          vec3 bemTriplanarWeights( vec3 n ) {
            vec3 w = pow( abs( normalize( n ) ), vec3( 4.0 ) );
            return w / max( 0.0001, w.x + w.y + w.z );
          }

          // Triplanar meat heightfield (fascicle domes, vein crevices, pore pits) for POM & analytical normals
          float bemTriplanarMeatHeight( vec3 p, vec3 w ) {
            vec2 uvXY = p.xy * 4.6;
            vec2 uvXZ = p.xz * 4.6;
            vec2 uvYZ = p.yz * 4.6;
            vec3 wXY = bemWorley( uvXY );
            vec3 wXZ = bemWorley( uvXZ );
            vec3 wYZ = bemWorley( uvYZ );
            float f1 = wXY.x * w.z + wXZ.x * w.y + wYZ.x * w.x;
            float border = wXY.y * w.z + wXZ.y * w.y + wYZ.y * w.x;
            float dome = clamp( 1.0 - f1 * 0.92, 0.0, 1.0 );
            float crevice = smoothstep( 0.02, 0.14, border );
            float porePit = smoothstep( 0.04, 0.20, f1 );
            float fib = 0.5 + 0.5 * sin( ( p.x + p.z ) * 24.0 + p.y * 10.0 );
            return clamp( dome * 0.58 * crevice * porePit + fib * 0.16 + 0.18, 0.0, 1.0 );
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float bemWetClamped = clamp( uWetness, 0.0, 1.0 );
          vec3 bemTriW = bemTriplanarWeights( vObjNormal );

          // Lightweight 4-Step Parallax Occlusion Mapping (POM) in object-space tangent plane
          vec3 bemViewDir = normalize( vViewPosition );
          vec3 bemObjDx = dFdx( vObjPos );
          vec3 bemObjDy = dFdy( vObjPos );
          vec3 bemViewDx = dFdx( -vViewPosition );
          vec3 bemViewDy = dFdy( -vViewPosition );
          vec3 bemTanStep = normalize( bemObjDx * dot( bemViewDir, bemViewDx ) + bemObjDy * dot( bemViewDir, bemViewDy ) + vec3( 1e-5 ) );
          vec3 bemPomPos = vObjPos;
          float bemLayerDepth = 0.25;
          float bemCurrDepth = 0.0;
          float bemSampleH = bemTriplanarMeatHeight( bemPomPos, bemTriW );
          for ( int pomIdx = 0; pomIdx < 4; pomIdx ++ ) {
            if ( bemCurrDepth < ( 1.0 - bemSampleH ) ) {
              bemPomPos -= bemTanStep * ( uPomScale * bemLayerDepth );
              bemCurrDepth += bemLayerDepth;
              bemSampleH = bemTriplanarMeatHeight( bemPomPos, bemTriW );
            }
          }
          float bemMeatHeightVal = bemSampleH;
          float bemCavityAO = clamp( mix( 1.0 - uCavityStrength, 1.0, smoothstep( 0.18, 0.78, bemMeatHeightVal ) ), 0.35, 1.0 );

          // Triplanar object-space Worley + Striations (zero UV stretching on angled/ragged/dented cuts!)
          vec3 triP = bemPomPos * vec3( 5.2, 4.6, 5.2 );
          vec3 worXY = bemWorley( triP.xy );
          vec3 worXZ = bemWorley( triP.xz );
          vec3 worYZ = bemWorley( triP.yz );
          vec3 wor = worXY * bemTriW.z + worXZ * bemTriW.y + worYZ * bemTriW.x;

          vec2 mUV = vMeatUV;
          if ( abs( mUV.x ) + abs( mUV.y ) < 0.0001 ) {
            mUV = vec2( bemPomPos.x + bemPomPos.z, clamp( bemPomPos.y / 0.52, 0.0, 1.0 ) );
          }
          float triNoiseWarp =
            bemNoise( bemPomPos.xy * 6.0 ) * bemTriW.z +
            bemNoise( bemPomPos.xz * 6.0 ) * bemTriW.y +
            bemNoise( bemPomPos.yz * 6.0 ) * bemTriW.x;
          float triNoiseFine =
            bemNoise( bemPomPos.xy * 15.0 ) * bemTriW.z +
            bemNoise( bemPomPos.xz * 15.0 ) * bemTriW.y +
            bemNoise( bemPomPos.yz * 15.0 ) * bemTriW.x;
          float edgeDist = min( mUV.y, 1.0 - mUV.y ) + ( triNoiseWarp - 0.5 ) * 0.075 + ( triNoiseFine - 0.5 ) * 0.035;

          // Layer 3 Core: Worley cellular muscle fascicles + directional ridged striations + marbling veins
          float striation = abs( sin( ( bemPomPos.x + bemPomPos.z ) * 22.0 + triNoiseWarp * 5.5 + bemPomPos.y * 8.0 ) );
          float ridge = pow( 1.0 - striation, 1.7 );
          vec3 meatCol = mix( uMuscleDeepCol, uMuscleMidCol, clamp( ridge * 0.62 + ( 1.0 - wor.x ) * 0.52, 0.0, 1.0 ) );

          float veinMask = 1.0 - smoothstep( 0.015, 0.095, wor.y );
          meatCol = mix( meatCol, uVeinCol, veinMask * 0.64 );

          // Layer 4: Animated oozing micro-pores pulsing wet fluid highlights
          float porePulse = 0.5 + 0.5 * sin( uTime * 3.6 + wor.z * 6.2831 );
          float poreCore = 1.0 - smoothstep( 0.0, 0.17, wor.x );
          meatCol = mix( meatCol, uMuscleDeepCol * 0.48, poreCore * 0.68 );
          float bemWetSpark = poreCore * porePulse * mix( 0.35, 1.0, bemWetClamped );

          // Layer 2: Irregular pale translucent Fascia / Subcutaneous Fat Band
          float fasciaOuter = smoothstep( 0.075, 0.115, edgeDist );
          float fasciaInner = 1.0 - smoothstep( 0.19, 0.27, edgeDist );
          float fasciaBand = fasciaOuter * fasciaInner;
          meatCol = mix( meatCol, uFasciaCol, fasciaBand * 0.88 );

          // Layer 1: Curled darkened Epidermis Lip along top & bottom cut borders
          float epiMask = 1.0 - smoothstep( 0.045, 0.105, edgeDist );
          meatCol = mix( meatCol, uEpidermisCol, epiMask * 0.94 );

          // Crevice cavity darkening (POM AO) + drying darkening as wetness fades
          meatCol *= bemCavityAO * mix( 0.84, 1.0, bemWetClamped );
          diffuseColor.rgb = meatCol;
          totalEmissiveRadiance += mix( uMuscleMidCol, vec3( 1.0 ), 0.55 ) * ( bemWetSpark * 0.15 );`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = clamp( mix( 0.48, 0.11, bemWetClamped ) * mix( 1.18, 0.86, bemCavityAO ), 0.06, 0.92 );`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          // Analytical Screen-Space Normal Perturbation (dFdx/dFdy) from POM meat heightfield!
          vec3 bemMPosDx = dFdx( -vViewPosition );
          vec3 bemMPosDy = dFdy( -vViewPosition );
          vec3 bemMR1 = cross( bemMPosDy, normal );
          vec3 bemMR2 = cross( normal, bemMPosDx );
          float bemMDet = dot( bemMPosDx, bemMR1 );
          float bemMDhDx = dFdx( bemMeatHeightVal );
          float bemMDhDy = dFdy( bemMeatHeightVal );
          vec3 bemMSurfGrad = sign( bemMDet ) * ( bemMDhDx * bemMR1 + bemMDhDy * bemMR2 );
          normal = normalize( max( abs( bemMDet ), 1e-6 ) * normal - bemMSurfGrad * uNormalStrength );`
        )
        .replace(
          '#include <lights_physical_fragment>',
          `#include <lights_physical_fragment>
          #ifdef CLEARCOAT
            // Live wet clearcoat roughness decay: 0.06 glossy wet -> 0.52 matte dry!
            material.clearcoat = mix( 0.28, 1.0, bemWetClamped );
            material.clearcoatRoughness = clamp( mix( uWetRoughMax, uWetRoughMin, bemWetClamped ) + geometryRoughness, 0.0525, 1.0 );
          #endif`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Dual-Lobe Specular (razor-sharp wet fluid film + broad damp fascia sheen) + Thickness SSS
          vec3 mView = normalize( vViewPosition );
          vec3 mNorm = normalize( normal );
          vec3 mHalf = normalize( mView + normalize( vec3( 0.25, 0.88, 0.35 ) ) );
          float mNdotH = max( dot( mNorm, mHalf ), 0.0 );
          float lobeSharp = pow( mNdotH, uDualSharpPow ) * uDualSharpGain * bemWetClamped * bemCavityAO;
          float lobeBroad = pow( mNdotH, uDualBroadPow ) * uDualBroadGain * mix( 0.22, 1.0, bemWetClamped );
          reflectedLight.directSpecular += vec3( 1.0, 0.97, 0.93 ) * ( lobeSharp + lobeBroad );

          float mRimSss = pow( 1.0 - clamp( abs( dot( mNorm, mView ) ), 0.0, 1.0 ), uSssFresnelPow );
          reflectedLight.indirectDiffuse += mix( uMuscleMidCol, uFasciaCol, 0.35 ) * mRimSss * uSssStrength * bemCavityAO;`
        );
    };

    mat.needsUpdate = true;
    return mat;
  }

  /* Create per-piece upgraded Living Dermis material */
  function createUpgradedPieceSkinMaterial(colorIdx, opts = {}) {
    if (typeof THREE === 'undefined') return null;
    const P = (BEM.CONFIG && BEM.CONFIG.PBR_RENDER) || {};
    const hex = opts.baseHex || paletteHex(colorIdx);
    const maps = (BEM.PBR && typeof BEM.PBR.getSkinMicroMaps === 'function') ? BEM.PBR.getSkinMicroMaps() : { normalMap: null, roughnessMap: null };
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      roughness: P.skinRoughness !== undefined ? P.skinRoughness : 0.42,
      metalness: 0.0,
      clearcoat: P.skinClearcoat !== undefined ? P.skinClearcoat : 0.25,
      clearcoatRoughness: P.skinClearcoatRoughness !== undefined ? P.skinClearcoatRoughness : 0.22,
      normalMap: maps.normalMap || null,
      normalScale: new THREE.Vector2(P.skinNormalScale || 0.38, P.skinNormalScale || 0.38),
      roughnessMap: maps.roughnessMap || null
    });
    return upgradeOuterSkinMaterial(mat, hex, opts);
  }

  /* Create per-piece upgraded 4-Layer Wet Meat material (per-piece wetness decay!) */
  function createUpgradedExposedMeatMaterial(colorIdx, modeOverride, opts = {}) {
    if (typeof THREE === 'undefined') return null;
    const P = (BEM.CONFIG && BEM.CONFIG.PBR_RENDER) || {};
    const hex = opts.baseHex || paletteHex(colorIdx);
    const mode = getMeatMode(modeOverride);
    const maps = (BEM.PBR && typeof BEM.PBR.getSkinMicroMaps === 'function') ? BEM.PBR.getSkinMicroMaps() : { normalMap: null };
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: P.meatRoughness !== undefined ? P.meatRoughness : 0.15,
      metalness: 0.02,
      clearcoat: P.meatClearcoat !== undefined ? P.meatClearcoat : 1.0,
      clearcoatRoughness: CONFIG.MEAT_SHADER.wetRoughMin,
      normalMap: maps.normalMap || null,
      normalScale: new THREE.Vector2(0.24, 0.24)
    });
    return upgradeExposedMeatMaterial(mat, hex, mode, opts);
  }

  /* Per-frame zero-allocation sync of piece wetnessTimer, traumaLevel, and timeSec -> GPU uniforms */
  function syncPieceShaderUniforms(piece, timeSec) {
    if (!piece) return;
    const T = getTunables();
    const decaySec = T.WET_DECAY_SEC || 12.0;
    const wetMin = T.WET_CLEARCOAT_MIN_ROUGH !== undefined ? T.WET_CLEARCOAT_MIN_ROUGH : 0.06;
    const wetMax = T.WET_CLEARCOAT_MAX_ROUGH !== undefined ? T.WET_CLEARCOAT_MAX_ROUGH : 0.52;

    const wetRaw = typeof piece.wetnessTimer === 'number' ? piece.wetnessTimer / decaySec : 0.0;
    const wetness = Math.max(0, Math.min(1, wetRaw));
    const trauma = Math.max(0, Math.min(1, typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0.0));
    const t = typeof timeSec === 'number' ? timeSec : 0.0;

    const syncMat = mat => {
      if (!mat || !mat.userData) return;
      const u = mat.userData.p2Uniforms || mat.userData.skinUniforms || mat.userData.meatUniforms;
      if (u) {
        if (u.uWetness) u.uWetness.value = wetness;
        if (u.uTraumaLevel) u.uTraumaLevel.value = trauma;
        if (u.uTime) u.uTime.value = t;
      }
      if (mat.userData.isP2UpgradedMeat && typeof mat.clearcoatRoughness === 'number') {
        mat.clearcoatRoughness = wetMax + (wetMin - wetMax) * wetness;
      }
    };

    const vis = piece.vis;
    if (vis) {
      if (vis.skinMat) syncMat(vis.skinMat);
      if (vis.meatMat) syncMat(vis.meatMat);
      if (vis.mesh && vis.mesh.material) {
        const mats = Array.isArray(vis.mesh.material) ? vis.mesh.material : [vis.mesh.material];
        for (let i = 0; i < mats.length; i++) syncMat(mats[i]);
      }
    }
    if (piece.skinMat) syncMat(piece.skinMat);
    if (piece.meatMat) syncMat(piece.meatMat);
  }

  /* ---------- 4. Single-Draw-Call GPU Instanced Viscera System (1 InstancedMesh) ---------- */

  const VISCERA_TYPE_DROPLET = 0;
  const VISCERA_TYPE_FLECK = 1;
  const VISCERA_TYPE_CHUNK = 2;
  const VISCERA_TYPE_NAMES = ['droplet', 'fleck', 'chunk'];

  function createInstancedVisceraSystem(scene, opts = {}) {
    const T = getTunables();
    const V = CONFIG.VISCERA;
    const capacity = Math.max(16, opts.maxCount || T.VISCERA_MAX_INSTANCES || V.maxCount);
    const floorY = opts.floorY !== undefined ? opts.floorY : V.floorY;
    const gravity = opts.gravity !== undefined ? opts.gravity : V.gravity;
    const airDrag = opts.airDrag !== undefined ? opts.airDrag : V.airDrag;
    const splatThrottleMs = opts.splatThrottleMs !== undefined ? opts.splatThrottleMs : V.splatThrottleMs;
    const hasThree = typeof THREE !== 'undefined';

    // Flat typed-array pool for zero-GC mobile 60fps simulation
    const active = new Uint8Array(capacity);
    const pType = new Uint8Array(capacity);
    const posX = new Float32Array(capacity);
    const posY = new Float32Array(capacity);
    const posZ = new Float32Array(capacity);
    const velX = new Float32Array(capacity);
    const velY = new Float32Array(capacity);
    const velZ = new Float32Array(capacity);
    const rotX = new Float32Array(capacity);
    const rotY = new Float32Array(capacity);
    const rotZ = new Float32Array(capacity);
    const angX = new Float32Array(capacity);
    const angY = new Float32Array(capacity);
    const angZ = new Float32Array(capacity);
    const baseScale = new Float32Array(capacity);
    const life = new Float32Array(capacity);
    const maxLife = new Float32Array(capacity);
    const colR = new Float32Array(capacity);
    const colG = new Float32Array(capacity);
    const colB = new Float32Array(capacity);
    const colorHexArr = new Array(capacity).fill('#ff9632');
    const roomArr = new Array(capacity).fill('kitchen');
    const blockIdArr = new Array(capacity).fill(null);

    let cursor = 0;
    let activeCount = 0;
    let totalSpawned = 0;
    let totalLanded = 0;
    let lastSplatMs = -1000;
    let clockMs = 0;
    let matrixDirty = false;
    let colorDirty = false;

    // Build single InstancedMesh (strictly 1 draw call!)
    let instancedMesh = null;
    let geometry = null;
    let material = null;

    // Pre-allocated math scratchpad (zero per-frame heap allocations)
    const _mat4 = hasThree ? new THREE.Matrix4() : null;
    const _pos = hasThree ? new THREE.Vector3() : null;
    const _quat = hasThree ? new THREE.Quaternion() : null;
    const _euler = hasThree ? new THREE.Euler() : null;
    const _scale = hasThree ? new THREE.Vector3() : null;
    const _dir = hasThree ? new THREE.Vector3() : null;
    const _upAxis = hasThree ? new THREE.Vector3(0, 1, 0) : null;
    const _zeroScale = hasThree ? new THREE.Vector3(0, 0, 0) : null;
    const _tmpColor = hasThree ? new THREE.Color() : null;

    if (hasThree && scene) {
      geometry = new THREE.IcosahedronGeometry(V.baseRadius, 1);
      // Subtle organic facet asymmetry so chunks/droplets catch varied specular highlights
      const posAttr = geometry.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i), vy = posAttr.getY(i), vz = posAttr.getZ(i);
        const warp = 1.0 + 0.14 * Math.sin(vx * 38.0 + vy * 27.0) * Math.cos(vz * 31.0);
        posAttr.setXYZ(i, vx * warp, vy * warp, vz * warp);
      }
      geometry.computeVertexNormals();

      material = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ffffff'),
        roughness: 0.10,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06
      });

      instancedMesh = new THREE.InstancedMesh(geometry, material, capacity);
      instancedMesh.name = 'BEM_InstancedVisceraP2';
      instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instancedMesh.frustumCulled = false;

      // Initialize all slots hidden (zero scale) & white instance color
      _pos.set(0, -100, 0);
      _quat.identity();
      _mat4.compose(_pos, _quat, _zeroScale);
      _tmpColor.setRGB(1, 1, 1);
      for (let i = 0; i < capacity; i++) {
        instancedMesh.setMatrixAt(i, _mat4);
        instancedMesh.setColorAt(i, _tmpColor);
      }
      instancedMesh.instanceMatrix.needsUpdate = true;
      if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
      scene.add(instancedMesh);
    }

    function hideSlot(i) {
      if (!instancedMesh) return;
      _pos.set(0, -100, 0);
      _quat.identity();
      _mat4.compose(_pos, _quat, _zeroScale);
      instancedMesh.setMatrixAt(i, _mat4);
      matrixDirty = true;
    }

    function writeSlotMatrix(i) {
      if (!instancedMesh) return;
      const t = pType[i];
      const s = baseScale[i];
      _pos.set(posX[i], posY[i], posZ[i]);

      if (t === VISCERA_TYPE_DROPLET) {
        const vx = velX[i], vy = velY[i], vz = velZ[i];
        const spd = Math.hypot(vx, vy, vz);
        if (spd > 0.001) {
          _dir.set(vx / spd, vy / spd, vz / spd);
          _quat.setFromUnitVectors(_upAxis, _dir);
        } else {
          _quat.identity();
        }
        const stretch = Math.min(3.4, 1.25 + spd * 0.18);
        const pinch = Math.max(0.42, 0.72 / Math.sqrt(stretch));
        _scale.set(s * pinch, s * stretch, s * pinch);
      } else if (t === VISCERA_TYPE_FLECK) {
        _euler.set(rotX[i], rotY[i], rotZ[i]);
        _quat.setFromEuler(_euler);
        _scale.set(s * 1.32, s * 0.28, s * 1.04);
      } else {
        _euler.set(rotX[i], rotY[i], rotZ[i]);
        _quat.setFromEuler(_euler);
        _scale.set(s * 1.18, s * 0.84, s * 0.96);
      }

      _mat4.compose(_pos, _quat, _scale);
      instancedMesh.setMatrixAt(i, _mat4);
      matrixDirty = true;
    }

    let rngState = 24681357;
    function rand() {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 4294967296;
    }

    function burst(x, y, z, colorIdx, count = 16, burstOpts = {}) {
      const n = Math.max(1, Math.min(capacity, Math.floor(count)));
      const baseHex = burstOpts.colorHex || paletteHex(colorIdx);
      const layers = computeMeatColors(baseHex, burstOpts.meatMode);
      const dirX = burstOpts.dirX !== undefined ? burstOpts.dirX : 0;
      const dirZ = burstOpts.dirZ !== undefined ? burstOpts.dirZ : 0;
      const dirLen = Math.hypot(dirX, dirZ);
      const hasDir = dirLen > 0.001;
      const nx = hasDir ? dirX / dirLen : 0;
      const nz = hasDir ? dirZ / dirLen : 0;
      const spread = burstOpts.spread !== undefined ? burstOpts.spread : (hasDir ? 0.65 : 1.0);
      const speedMult = burstOpts.speedMult !== undefined ? burstOpts.speedMult : 1.0;
      const upMult = burstOpts.upMult !== undefined ? burstOpts.upMult : 1.0;
      const room = burstOpts.room || 'kitchen';
      const blockId = burstOpts.blockId !== undefined ? burstOpts.blockId : null;

      for (let k = 0; k < n; k++) {
        const slot = cursor;
        cursor = (cursor + 1) % capacity;
        if (!active[slot]) activeCount++;
        active[slot] = 1;
        totalSpawned++;

        const roll = rand();
        const type = roll < V.dropletRatio
          ? VISCERA_TYPE_DROPLET
          : (roll < V.dropletRatio + V.fleckRatio ? VISCERA_TYPE_FLECK : VISCERA_TYPE_CHUNK);
        pType[slot] = type;

        const rgb = type === VISCERA_TYPE_DROPLET
          ? layers.muscleMid
          : (type === VISCERA_TYPE_FLECK ? layers.fascia : layers.muscleDeep);

        colR[slot] = rgb[0] / 255;
        colG[slot] = rgb[1] / 255;
        colB[slot] = rgb[2] / 255;
        colorHexArr[slot] = rgbToHex(rgb);
        roomArr[slot] = room;
        blockIdArr[slot] = blockId;

        posX[slot] = x + (rand() - 0.5) * 0.16;
        posY[slot] = Math.max(floorY + 0.06, y + rand() * 0.14);
        posZ[slot] = z + (rand() - 0.5) * 0.16;

        const baseSpeed = (1.6 + rand() * 3.4) * speedMult * (type === VISCERA_TYPE_DROPLET ? 1.18 : (type === VISCERA_TYPE_CHUNK ? 0.78 : 0.94));
        if (hasDir) {
          const sideSign = (k % 2 === 0 ? 1 : -1) * (burstOpts.bidirectional ? 1 : 0);
          const sign = burstOpts.bidirectional ? sideSign : 1;
          const jitterAng = (rand() - 0.5) * Math.PI * spread;
          const ca = Math.cos(jitterAng), sa = Math.sin(jitterAng);
          const vxDir = (nx * ca - nz * sa) * sign;
          const vzDir = (nx * sa + nz * ca) * sign;
          velX[slot] = vxDir * baseSpeed;
          velZ[slot] = vzDir * baseSpeed;
        } else {
          const ang = rand() * Math.PI * 2;
          velX[slot] = Math.cos(ang) * baseSpeed * spread;
          velZ[slot] = Math.sin(ang) * baseSpeed * spread;
        }
        velY[slot] = (2.1 + rand() * 3.2) * upMult * (0.75 + 0.25 * Math.min(2.5, speedMult));

        rotX[slot] = rand() * Math.PI * 2;
        rotY[slot] = rand() * Math.PI * 2;
        rotZ[slot] = rand() * Math.PI * 2;
        angX[slot] = (rand() - 0.5) * 14.0;
        angY[slot] = (rand() - 0.5) * 14.0;
        angZ[slot] = (rand() - 0.5) * 14.0;

        baseScale[slot] = type === VISCERA_TYPE_DROPLET
          ? (0.75 + rand() * 0.65)
          : (type === VISCERA_TYPE_FLECK ? (0.65 + rand() * 0.55) : (0.95 + rand() * 0.75));
        life[slot] = 0;
        maxLife[slot] = V.maxLifetimeSec * (0.7 + rand() * 0.45);

        if (instancedMesh) {
          _tmpColor.setRGB(colR[slot], colG[slot], colB[slot]);
          instancedMesh.setColorAt(slot, _tmpColor);
          colorDirty = true;
          writeSlotMatrix(slot);
        }
      }
      if (instancedMesh) {
        if (colorDirty && instancedMesh.instanceColor) {
          instancedMesh.instanceColor.needsUpdate = true;
          colorDirty = false;
        }
        if (matrixDirty) {
          instancedMesh.instanceMatrix.needsUpdate = true;
          matrixDirty = false;
        }
      }
      return n;
    }

    function update(dt, callbacks = {}) {
      const safeDt = Math.min(0.05, Math.max(0, dt || 0));
      if (safeDt <= 0 || activeCount === 0) return activeCount;
      clockMs += safeDt * 1000;
      const dragPow = Math.pow(airDrag, safeDt * 60.0);
      const onLand = callbacks && typeof callbacks.onLand === 'function' ? callbacks.onLand : null;
      const bus = BEM.AudioBus || global.AudioBus || null;

      for (let i = 0; i < capacity; i++) {
        if (!active[i]) continue;
        life[i] += safeDt;
        velY[i] += gravity * safeDt;
        velX[i] *= dragPow;
        velZ[i] *= dragPow;
        posX[i] += velX[i] * safeDt;
        posY[i] += velY[i] * safeDt;
        posZ[i] += velZ[i] * safeDt;

        rotX[i] += angX[i] * safeDt;
        rotY[i] += angY[i] * safeDt;
        rotZ[i] += angZ[i] * safeDt;

        if (posY[i] <= floorY || life[i] >= maxLife[i]) {
          const landed = posY[i] <= floorY;
          const lx = posX[i];
          const lz = posZ[i];
          const cHex = colorHexArr[i];
          const typeIdx = pType[i];
          const s = baseScale[i];
          const impactSpd = Math.hypot(velX[i], velY[i], velZ[i]);

          active[i] = 0;
          activeCount = Math.max(0, activeCount - 1);
          hideSlot(i);

          if (landed) {
            totalLanded++;
            const splatRadius = (typeIdx === VISCERA_TYPE_CHUNK ? 0.24 : (typeIdx === VISCERA_TYPE_FLECK ? 0.14 : 0.18)) * (0.75 + s * 0.35);
            if (onLand) {
              onLand(lx, lz, cHex, splatRadius, VISCERA_TYPE_NAMES[typeIdx]);
            }
            if (bus && typeof bus.emit === 'function' && (clockMs - lastSplatMs >= splatThrottleMs)) {
              lastSplatMs = clockMs;
              bus.emit('VISCERA_SPLAT', {
                blockId: blockIdArr[i],
                room: roomArr[i],
                intensity: Math.max(0.25, Math.min(1.5, impactSpd * 0.18)),
                worldX: lx
              });
            }
          }
          continue;
        }
        writeSlotMatrix(i);
      }

      if (instancedMesh && matrixDirty) {
        instancedMesh.instanceMatrix.needsUpdate = true;
        matrixDirty = false;
      }
      return activeCount;
    }

    function draw2D(ctx, proj, scale) {
      if (!ctx || typeof proj !== 'function' || activeCount === 0) return;
      const sc = scale || 40;
      ctx.save();
      for (let i = 0; i < capacity; i++) {
        if (!active[i]) continue;
        const p = proj(posX[i], posY[i], posZ[i]);
        if (!p) continue;
        const t = pType[i];
        const r = Math.max(2.0, baseScale[i] * V.baseRadius * sc * 1.15);
        ctx.fillStyle = colorHexArr[i];

        if (t === VISCERA_TYPE_DROPLET) {
          const pNext = proj(posX[i] + velX[i] * 0.03, posY[i] + velY[i] * 0.03, posZ[i] + velZ[i] * 0.03);
          const ang = pNext ? Math.atan2(pNext[1] - p[1], pNext[0] - p[0]) : 0;
          const stretch = Math.min(2.6, 1.2 + Math.hypot(velX[i], velY[i], velZ[i]) * 0.14);
          ctx.save();
          ctx.translate(p[0], p[1]);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.ellipse(0, 0, r * stretch, r * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          ctx.beginPath();
          ctx.ellipse(-r * 0.25, -r * 0.18, r * 0.36, r * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (t === VISCERA_TYPE_FLECK) {
          ctx.save();
          ctx.translate(p[0], p[1]);
          ctx.rotate(rotZ[i]);
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 1.18, r * 0.56, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(p[0], p[1]);
          ctx.rotate(rotY[i]);
          ctx.beginPath();
          ctx.moveTo(-r, -r * 0.45);
          ctx.lineTo(r * 0.4, -r * 0.95);
          ctx.lineTo(r * 1.05, r * 0.2);
          ctx.lineTo(0, r * 0.92);
          ctx.lineTo(-r * 0.9, r * 0.55);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    function clear() {
      for (let i = 0; i < capacity; i++) {
        if (active[i]) {
          active[i] = 0;
          hideSlot(i);
        }
      }
      activeCount = 0;
      if (instancedMesh && matrixDirty) {
        instancedMesh.instanceMatrix.needsUpdate = true;
        matrixDirty = false;
      }
    }

    function getStats() {
      return {
        activeCount,
        capacity,
        drawCalls: 1,
        totalSpawned,
        totalLanded
      };
    }

    function dispose() {
      clear();
      if (instancedMesh && scene) scene.remove(instancedMesh);
      if (geometry) geometry.dispose();
      if (material) material.dispose();
      instancedMesh = null;
      geometry = null;
      material = null;
    }

    return {
      mesh: instancedMesh,
      capacity,
      burst,
      update,
      draw2D,
      clear,
      getStats,
      dispose
    };
  }

  const ShadersVisceraP2 = {
    CONFIG,
    createKitchenEnvironment,
    createKitchenLightingRig,
    upgradeOuterSkinMaterial,
    upgradeExposedMeatMaterial,
    createUpgradedPieceSkinMaterial,
    createUpgradedExposedMeatMaterial,
    syncPieceShaderUniforms,
    createInstancedVisceraSystem,
    computeMeatColors
  };

  BEM.ShadersVisceraP2 = ShadersVisceraP2;
  if (typeof module !== 'undefined' && module.exports) module.exports = ShadersVisceraP2;
})(typeof window !== 'undefined' ? window : globalThis);
