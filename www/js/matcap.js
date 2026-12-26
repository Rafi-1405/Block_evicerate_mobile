/* Block Eviscerate Mobile — Phase 1 Dual-Group PBR, Custom GLSL & Surfaces (Retires Block MatCaps!)
 * Implements:
 * 1. Material 0 (`outerSkinMat`): MeshPhysicalMaterial (roughness 0.42, clearcoat 0.25) with
 *    offline-baked 256x256 procedural micro-pore normalMap + mottling roughnessMap, soft wrap-lighting
 *    Subsurface Scattering (SSS), and real-time vertex-shader Skin-Tenting + tensile stress-whitening!
 * 2. Material 1 (`exposedMeatMat`): MeshPhysicalMaterial (clearcoat 1.0, clearcoatRoughness 0.08) with
 *    custom GLSL 4-Layer Wet Meat fragment shader (Curled Epidermis Lip, Irregular Fascia/Fat Band,
 *    Worley + Striated Muscle & Marbling Core, and Animated Oozing Wet Pores) supporting both
 *    `chroma-meat` (block HSL derived) and `raw-anatomical` config switch!
 * 3. Brushed Cast-Iron / Steel / Wood PBR materials + End-Grain Butcher Block + Persistent Viscous
 *    `decalCanvas` fluid layer that pools glossily and dries to darkened matte stains over 3 seconds!
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    SKIN_TEX_SIZE: 256,
    BOARD_TEX_SIZE: 768,
    BOARD_TEX_H: 512,
    TILE_TEX_SIZE: 256
  };

  let skinMapsCache = null;
  let metalMapsCache = null;
  let charMatCache = null;
  let metalPbrCache = new Map();
  let woodPbrCache = null;
  let floorTexCache = null;
  let shadowTexCache = null;
  const exposedMeatCache = new Map();
  const sharedSkinCache = new Map();
  const liveUniformMaterials = new Set();

  function makeCanvas(w, h) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function hexToRgb(hex) {
    const n = parseInt((hex || '#ff9632').replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mixRgb(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function rgbStr(c, alpha = 1) {
    return alpha < 1 ? `rgba(${c[0]},${c[1]},${c[2]},${alpha})` : `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  /* ---------- 1. Offline-Baked 256x256 Micro-Pore Normal + Organic Mottling Roughness Maps ---------- */
  function getSkinMicroMaps() {
    if (skinMapsCache) return skinMapsCache;
    const S = CONFIG.SKIN_TEX_SIZE;
    const hField = new Float32Array(S * S);

    // Deterministic tileable micro-pores + soft organic dermal mottling
    let seed = 1337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

    // Base low-frequency organic dermal undulation (tileable)
    for (let y = 0; y < S; y++) {
      const vy = (y / S) * Math.PI * 2;
      for (let x = 0; x < S; x++) {
        const vx = (x / S) * Math.PI * 2;
        const mottle =
          Math.sin(vx * 3 + Math.cos(vy * 2)) * 0.22 +
          Math.cos(vy * 4 - Math.sin(vx * 3)) * 0.18 +
          Math.sin((vx + vy) * 7) * 0.08;
        hField[y * S + x] = 0.55 + mottle * 0.35;
      }
    }

    // Stamp 420 micro skin pores (dimples with subtle raised collar) across tileable torus
    for (let i = 0; i < 420; i++) {
      const px = rnd() * S;
      const py = rnd() * S;
      const pr = 2.0 + rnd() * 3.8;
      const depth = 0.24 + rnd() * 0.28;
      const rCeil = Math.ceil(pr * 1.6);
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        const yy = ((Math.round(py) + dy) % S + S) % S;
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          const xx = ((Math.round(px) + dx) % S + S) % S;
          const d = Math.hypot(dx, dy) / pr;
          if (d < 1.45) {
            const prof = d < 1.0 ? -(1 - d * d) * depth : Math.exp(-(d - 1.0) * 5.0) * depth * 0.18;
            hField[yy * S + xx] += prof;
          }
        }
      }
    }

    const normCv = makeCanvas(S, S);
    const roughCv = makeCanvas(S, S);
    if (!normCv || typeof THREE === 'undefined') {
      skinMapsCache = { normalMap: null, roughnessMap: null };
      return skinMapsCache;
    }
    const nCtx = normCv.getContext('2d');
    const rCtx = roughCv.getContext('2d');
    const nImg = nCtx.createImageData(S, S);
    const rImg = rCtx.createImageData(S, S);
    const strength = 2.35;

    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S, yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S, xp = (x + 1) % S;
        const dhx = (hField[y * S + xp] - hField[y * S + xm]) * strength;
        const dhy = (hField[yp * S + x] - hField[ym * S + x]) * strength;
        let nx = -dhx, ny = -dhy, nz = 1.0;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        nx *= inv; ny *= inv; nz *= inv;
        const idx = (y * S + x) * 4;
        nImg.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        nImg.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nImg.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        nImg.data[idx + 3] = 255;

        // Roughness mottling centered around 1.0 multiplier for material.roughness = 0.42
        const hVal = Math.max(0.15, Math.min(1.0, hField[y * S + x]));
        const rByte = Math.round(188 + (1.0 - hVal) * 62);
        rImg.data[idx] = rByte;
        rImg.data[idx + 1] = rByte;
        rImg.data[idx + 2] = rByte;
        rImg.data[idx + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    const normalMap = new THREE.CanvasTexture(normCv);
    const roughnessMap = new THREE.CanvasTexture(roughCv);
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(2.2, 2.2);
    roughnessMap.repeat.set(2.2, 2.2);
    skinMapsCache = { normalMap, roughnessMap };
    return skinMapsCache;
  }

  /* ---------- 2. GLSL Shader Sources for Living Dermis (Mat 0) & 4-Layer Wet Meat (Mat 1) ---------- */

  /* Injects Skin-Tenting vertex displacement + tensile stress-whitening + Subsurface Scattering (SSS) */
  function attachOuterSkinShader(mat, baseHex, tentUniforms) {
    const P = (BEM.CONFIG && BEM.CONFIG.PBR_RENDER) || {};
    const rgb = hexToRgb(baseHex);
    // Warm saturated subsurface scatter color (shifted slightly warmer & brighter)
    const sssCol = typeof THREE !== 'undefined'
      ? new THREE.Color(
          Math.min(1, (rgb[0] / 255) * 1.18 + 0.08),
          Math.min(1, (rgb[1] / 255) * 0.92 + 0.03),
          Math.min(1, (rgb[2] / 255) * 0.88 + 0.02)
        )
      : null;

    const uniforms = tentUniforms || {
      uBladePos: { value: typeof THREE !== 'undefined' ? new THREE.Vector2(0, 0) : null },
      uBladeDir: { value: typeof THREE !== 'undefined' ? new THREE.Vector2(1, 0) : null },
      uPullStrength: { value: 0.0 },
      uTentRadius: { value: P.tentRadius || 0.78 },
      uTentDepth: { value: P.tentDepth || 0.11 },
      uSssColor: { value: sssCol },
      uSssStrength: { value: P.sssStrength !== undefined ? P.sssStrength : 0.38 }
    };
    if (!uniforms.uSssColor) uniforms.uSssColor = { value: sssCol };
    if (!uniforms.uSssStrength) uniforms.uSssStrength = { value: P.sssStrength !== undefined ? P.sssStrength : 0.38 };
    if (!uniforms.uTentRadius) uniforms.uTentRadius = { value: P.tentRadius || 0.78 };
    if (!uniforms.uTentDepth) uniforms.uTentDepth = { value: P.tentDepth || 0.11 };

    mat.userData.skinUniforms = uniforms;
    mat.customProgramCacheKey = () => 'bem_outer_dermis_v1';

    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec2 uBladePos;
          uniform vec2 uBladeDir;
          uniform float uPullStrength;
          uniform float uTentRadius;
          uniform float uTentDepth;
          varying float vTentStretch;
          varying vec3 vDermisWorldNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vTentStretch = 0.0;
          if ( uPullStrength > 0.001 ) {
            vec2 bDir = normalize( uBladeDir + vec2( 1e-5, 0.0 ) );
            vec2 rel = transformed.xz - uBladePos;
            float perp = dot( rel, vec2( -bDir.y, bDir.x ) );
            float along = dot( rel, bDir );
            float gPerp = exp( - ( perp * perp ) / max( 0.02, uTentRadius * uTentRadius * 0.28 ) );
            float gAlong = exp( - ( along * along ) / max( 0.08, uTentRadius * uTentRadius * 1.65 ) );
            float tent = uPullStrength * gPerp * gAlong;
            // Pull vertices inward toward active blade line & pinch top dermis downward!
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
          uniform vec3 uSssColor;
          uniform float uSssStrength;
          varying float vTentStretch;
          varying vec3 vDermisWorldNormal;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Pale tensile stress-whitening sheen along active Scissors/Blade pinch zone!
          if ( vTentStretch > 0.005 ) {
            vec3 stressPale = mix( diffuseColor.rgb, vec3( 0.97, 0.96, 0.94 ), 0.68 );
            diffuseColor.rgb = mix( diffuseColor.rgb, stressPale, clamp( vTentStretch, 0.0, 0.88 ) );
          }`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          // Soft Wrap-Lighting Subsurface Scattering (SSS) so living block edges glow like plump tissue!
          vec3 sssView = normalize( vViewPosition );
          vec3 sssN = normalize( normal );
          float rimSss = pow( 1.0 - clamp( abs( dot( sssN, sssView ) ), 0.0, 1.0 ), 2.1 );
          float topWrap = clamp( vDermisWorldNormal.y * 0.45 + 0.55, 0.0, 1.0 );
          vec3 sssGlow = uSssColor * ( rimSss * 0.68 + topWrap * 0.32 ) * uSssStrength;
          reflectedLight.indirectDiffuse += sssGlow;`
        );
    };
    return mat;
  }

  /* Derive 4-layer meat palette from either block HSL (`chroma-meat`) or `raw-anatomical` switch */
  function computeMeatLayerColors(baseHex, meatMode) {
    if (meatMode === 'raw-anatomical') {
      return {
        epidermis: [82, 18, 24],
        fascia: [244, 218, 206],
        muscleDeep: [132, 18, 28],
        muscleMid: [186, 36, 46],
        vein: [248, 224, 214]
      };
    }
    // Default `chroma-meat`: strictly derived from block HSL (Zero Red Blood compliance!)
    const ws = BEM.WorldStore;
    if (ws && ws.hexToRgb && ws.rgbToHsl && ws.hslToRgb) {
      const [h, s, l] = ws.rgbToHsl(...ws.hexToRgb(baseHex));
      return {
        epidermis: ws.hslToRgb(h + 10, Math.min(1, s * 1.12), Math.max(0.14, l * 0.36)),
        fascia: ws.hslToRgb(h - 6, Math.max(0.18, s * 0.38), Math.min(0.93, l + 0.34)),
        muscleDeep: ws.hslToRgb(h + 6, Math.min(1, s * 1.18), Math.max(0.18, l * 0.52)),
        muscleMid: ws.hslToRgb(h + 2, Math.min(1, s * 1.10), Math.max(0.28, l * 0.76)),
        vein: ws.hslToRgb(h - 4, Math.max(0.14, s * 0.32), Math.min(0.96, l + 0.38))
      };
    }
    const base = hexToRgb(baseHex);
    return {
      epidermis: mixRgb(base, [20, 14, 22], 0.62),
      fascia: mixRgb(base, [250, 246, 240], 0.72),
      muscleDeep: mixRgb(base, [26, 18, 28], 0.45),
      muscleMid: mixRgb(base, [40, 25, 35], 0.20),
      vein: mixRgb(base, [255, 252, 246], 0.78)
    };
  }

  /* Injects 4-Layer Anatomical Wet Meat Cross-Section GLSL Fragment Shader */
  function attachExposedMeatShader(mat, baseHex, meatMode) {
    const layers = computeMeatLayerColors(baseHex, meatMode);
    const toC = rgb => new THREE.Color(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
    const uniforms = {
      uTime: { value: 0.0 },
      uEpidermisCol: { value: toC(layers.epidermis) },
      uFasciaCol: { value: toC(layers.fascia) },
      uMuscleDeepCol: { value: toC(layers.muscleDeep) },
      uMuscleMidCol: { value: toC(layers.muscleMid) },
      uVeinCol: { value: toC(layers.vein) }
    };
    mat.userData.meatUniforms = uniforms;
    liveUniformMaterials.add(mat);
    mat.customProgramCacheKey = () => 'bem_4layer_wet_meat_v1';

    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec2 aMeatUV;
          varying vec2 vMeatUV;
          varying vec3 vMeatLocalPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vMeatUV = aMeatUV;
          vMeatLocalPos = position;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec3 uEpidermisCol;
          uniform vec3 uFasciaCol;
          uniform vec3 uMuscleDeepCol;
          uniform vec3 uMuscleMidCol;
          uniform vec3 uVeinCol;
          varying vec2 vMeatUV;
          varying vec3 vMeatLocalPos;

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
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Seam coordinates: u = distance along cut, v = 0 (bottom skin) .. 1 (top skin)
          vec2 mUV = vMeatUV;
          if ( abs( mUV.x ) + abs( mUV.y ) < 0.0001 ) {
            mUV = vec2( vMeatLocalPos.x + vMeatLocalPos.z, clamp( vMeatLocalPos.y / 0.52, 0.0, 1.0 ) );
          }
          float nWarp = ( bemNoise( mUV * vec2( 6.5, 5.0 ) ) - 0.5 ) * 0.075;
          float nFine = ( bemNoise( mUV * vec2( 16.0, 12.0 ) ) - 0.5 ) * 0.035;
          float edgeDist = min( mUV.y, 1.0 - mUV.y ) + nWarp + nFine;

          // Layer 3 Core: Worley cellular muscle fascicles + directional ridged striations + pale marbling veins
          vec2 coreP = vec2( mUV.x * 5.2, mUV.y * 4.4 );
          vec3 wor = bemWorley( coreP );
          float striation = abs( sin( mUV.x * 22.0 + bemNoise( coreP * 1.8 ) * 5.5 + mUV.y * 6.0 ) );
          float ridge = pow( 1.0 - striation, 1.7 );
          vec3 meatCol = mix( uMuscleDeepCol, uMuscleMidCol, clamp( ridge * 0.65 + ( 1.0 - wor.x ) * 0.5, 0.0, 1.0 ) );

          // Thin branching marbling veins along Worley cell boundaries
          float veinMask = 1.0 - smoothstep( 0.015, 0.095, wor.y );
          meatCol = mix( meatCol, uVeinCol, veinMask * 0.62 );

          // Layer 4: Animated oozing micro-pores pulsing wet fluid highlights!
          float porePulse = 0.5 + 0.5 * sin( uTime * 3.6 + wor.z * 6.2831 );
          float poreCore = 1.0 - smoothstep( 0.0, 0.17, wor.x );
          meatCol = mix( meatCol, uMuscleDeepCol * 0.52, poreCore * 0.65 );
          float wetSpark = poreCore * porePulse;

          // Layer 2: Irregular noisy pale translucent Fascia / Subcutaneous Fat Band inside lip
          float fasciaOuter = smoothstep( 0.075, 0.115, edgeDist );
          float fasciaInner = 1.0 - smoothstep( 0.19, 0.27, edgeDist );
          float fasciaBand = fasciaOuter * fasciaInner;
          meatCol = mix( meatCol, uFasciaCol, fasciaBand * 0.88 );

          // Layer 1: Curled darkened Epidermis Lip along top & bottom cut borders
          float epiMask = 1.0 - smoothstep( 0.045, 0.105, edgeDist );
          meatCol = mix( meatCol, uEpidermisCol, epiMask * 0.94 );

          diffuseColor.rgb = meatCol;
          totalEmissiveRadiance += mix( uMuscleMidCol, vec3( 1.0 ), 0.55 ) * ( wetSpark * 0.16 );`
        );
    };
    return mat;
  }

  /* Create per-piece Living Dermis `outerSkinMat` (Phase 2 triplanar + dFdx/dFdy + capillary pulse + skin-tenting!) */
  function createPieceSkinMaterial(colorIdx) {
    if (typeof THREE === 'undefined') return null;
    const C = BEM.CONFIG;
    const P = C.PBR_RENDER || {};
    const hex = C.PALETTE[(colorIdx || 0) % C.PALETTE.length];
    const maps = getSkinMicroMaps();
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      roughness: P.skinRoughness !== undefined ? P.skinRoughness : 0.42,
      metalness: 0.0,
      clearcoat: P.skinClearcoat !== undefined ? P.skinClearcoat : 0.25,
      clearcoatRoughness: P.skinClearcoatRoughness !== undefined ? P.skinClearcoatRoughness : 0.22,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(P.skinNormalScale || 0.42, P.skinNormalScale || 0.42),
      roughnessMap: maps.roughnessMap
    });
    if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.upgradeOuterSkinMaterial) {
      BEM.ShadersVisceraP2.upgradeOuterSkinMaterial(mat, hex);
      liveUniformMaterials.add(mat);
      return mat;
    }
    return attachOuterSkinShader(mat, hex, null);
  }

  /* Per-piece 4-Layer Wet Meat Cross-Section (allows per-piece wetness clearcoat decay 0.06 -> 0.52!) */
  function createPieceExposedMeatMaterial(colorIdx, modeOverride) {
    if (typeof THREE === 'undefined') return null;
    const C = BEM.CONFIG;
    const P = C.PBR_RENDER || {};
    const mode = modeOverride || (BEM.Phase2Contract ? BEM.Phase2Contract.getMeatRenderMode() : (P.meatMode || 'chroma-meat'));
    const cIdx = (colorIdx || 0) % C.PALETTE.length;
    const hex = C.PALETTE[cIdx];
    const maps = getSkinMicroMaps();
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: P.meatRoughness !== undefined ? P.meatRoughness : 0.15,
      metalness: 0.02,
      clearcoat: P.meatClearcoat !== undefined ? P.meatClearcoat : 1.0,
      clearcoatRoughness: P.meatClearcoatRoughness !== undefined ? P.meatClearcoatRoughness : 0.08,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28)
    });
    if (BEM.ShadersVisceraP2 && BEM.ShadersVisceraP2.upgradeExposedMeatMaterial) {
      BEM.ShadersVisceraP2.upgradeExposedMeatMaterial(mat, hex, mode);
      liveUniformMaterials.add(mat);
      return mat;
    }
    return attachExposedMeatShader(mat, hex, mode);
  }

  /* Shared non-tenting Living Dermis PBR material (for InstancedMesh diced cubes, Container previews, Tower) */
  function getSharedSkinMaterial(colorIdx) {
    if (typeof THREE === 'undefined') return null;
    const C = BEM.CONFIG;
    const key = (colorIdx || 0) % C.PALETTE.length;
    if (!sharedSkinCache.has(key)) {
      const mat = createPieceSkinMaterial(key);
      sharedSkinCache.set(key, mat);
    }
    return sharedSkinCache.get(key);
  }

  /* Shared 4-Layer Wet Meat Cross-Section PBR Material (cached per colorIdx + meatMode) */
  function getExposedMeatMaterial(colorIdx, modeOverride) {
    if (typeof THREE === 'undefined') return null;
    const C = BEM.CONFIG;
    const P = C.PBR_RENDER || {};
    const mode = modeOverride || (BEM.Phase2Contract ? BEM.Phase2Contract.getMeatRenderMode() : (P.meatMode || 'chroma-meat'));
    const cIdx = (colorIdx || 0) % C.PALETTE.length;
    const key = `${cIdx}|${mode}`;
    if (!exposedMeatCache.has(key)) {
      exposedMeatCache.set(key, createPieceExposedMeatMaterial(cIdx, mode));
    }
    return exposedMeatCache.get(key);
  }

  /* Elastic Wet Specular PBR Material for 3D Verlet Sinew Strands */
  const sinewMatCache = new Map();
  function getSinewStrandMaterial(colorIdx) {
    if (typeof THREE === 'undefined') return null;
    const C = BEM.CONFIG;
    const P = C.PBR_RENDER || {};
    const mode = P.meatMode || 'chroma-meat';
    const cIdx = (colorIdx || 0) % C.PALETTE.length;
    const key = `${cIdx}|${mode}`;
    if (!sinewMatCache.has(key)) {
      const layers = computeMeatLayerColors(C.PALETTE[cIdx], mode);
      const col = mixRgb(layers.fascia, layers.muscleMid, 0.42);
      const mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(rgbStr(col)),
        roughness: 0.12,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06
      });
      sinewMatCache.set(key, mat);
    }
    return sinewMatCache.get(key);
  }

  /* Tick animated `uTime` across all active Phase 2 skin & 4-layer wet meat shaders! */
  function stepShaderTime(timeSec) {
    for (const mat of liveUniformMaterials) {
      if (mat.userData && mat.userData.meatUniforms && mat.userData.meatUniforms.uTime) {
        mat.userData.meatUniforms.uTime.value = timeSec;
      }
      if (mat.userData && mat.userData.skinUniforms && mat.userData.skinUniforms.uTime) {
        mat.userData.skinUniforms.uTime.value = timeSec;
      }
    }
  }

  /* ---------- 3. Brushed Cast-Iron / Steel / Wood / Char PBR Workshop Materials ---------- */
  function getBrushedMetalMaps() {
    if (metalMapsCache) return metalMapsCache;
    const S = 128;
    const cv = makeCanvas(S, S);
    if (!cv || typeof THREE === 'undefined') {
      metalMapsCache = { bumpMap: null };
      return metalMapsCache;
    }
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      const v = 110 + ((y * 37) % 36);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, S, 1);
    }
    // Cast-iron micro grain speckles
    for (let i = 0; i < 220; i++) {
      const x = (i * 73) % S, y = (i * 41) % S;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    metalMapsCache = { bumpMap: tex };
    return metalMapsCache;
  }

  function getMetalMaterial(tint = '#dce6ef', opts = {}) {
    if (typeof THREE === 'undefined') return null;
    const key = `${tint}|${opts.roughness || ''}|${opts.metalness || ''}`;
    if (metalPbrCache.has(key)) return metalPbrCache.get(key);
    const maps = getBrushedMetalMaps();
    const isCastIron = tint === '#5c6670' || opts.castIron;
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tint),
      metalness: opts.metalness !== undefined ? opts.metalness : (isCastIron ? 0.76 : 0.82),
      roughness: opts.roughness !== undefined ? opts.roughness : (isCastIron ? 0.46 : 0.28),
      clearcoat: isCastIron ? 0.12 : 0.35,
      clearcoatRoughness: 0.25,
      bumpMap: maps.bumpMap,
      bumpScale: isCastIron ? 0.018 : 0.008
    });
    metalPbrCache.set(key, mat);
    return mat;
  }

  function getCharMaterial() {
    if (charMatCache || typeof THREE === 'undefined') return charMatCache;
    const maps = getSkinMicroMaps();
    charMatCache = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#4a2012'),
      roughness: 0.78,
      metalness: 0.04,
      clearcoat: 0.12,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85)
    });
    return charMatCache;
  }

  function getWoodMaterial() {
    if (woodPbrCache || typeof THREE === 'undefined') return woodPbrCache;
    const S = 256;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c89256';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(92,50,18,0.22)';
    for (let i = 0; i < 40; i++) {
      ctx.lineWidth = 1.4 + (i % 3);
      const y = (i / 40) * S;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(S * 0.33, y + Math.sin(i) * 7, S * 0.66, y - Math.cos(i) * 7, S, y);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    woodPbrCache = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: 0.54,
      metalness: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42
    });
    return woodPbrCache;
  }

  /* Perforated Front Die-Plate Texture + Bump for Articulated 3D Mincer */
  let diePlateTexCache = null;
  function getMincerDiePlateTextures() {
    if (diePlateTexCache || typeof THREE === 'undefined') return diePlateTexCache;
    const S = 256;
    const colCv = makeCanvas(S, S);
    const cctx = colCv.getContext('2d');
    const g = cctx.createRadialGradient(S * 0.42, S * 0.38, 8, S * 0.5, S * 0.5, S * 0.5);
    g.addColorStop(0, '#eef4f8');
    g.addColorStop(0.7, '#9aa8b6');
    g.addColorStop(1, '#586470');
    cctx.fillStyle = g;
    cctx.fillRect(0, 0, S, S);

    // Outer machined rim
    cctx.strokeStyle = '#39434d';
    cctx.lineWidth = 12;
    cctx.beginPath();
    cctx.arc(S * 0.5, S * 0.5, S * 0.45, 0, Math.PI * 2);
    cctx.stroke();

    // Center auger pin boss
    cctx.fillStyle = '#4e5964';
    cctx.beginPath();
    cctx.arc(S * 0.5, S * 0.5, 16, 0, Math.PI * 2);
    cctx.fill();

    // Concentric rings of dark perforated extrusion holes (18 holes!)
    const drawHole = (hx, hy, hr) => {
      cctx.fillStyle = '#14181d';
      cctx.beginPath(); cctx.arc(hx, hy, hr, 0, Math.PI * 2); cctx.fill();
      cctx.strokeStyle = 'rgba(255,255,255,0.45)';
      cctx.lineWidth = 2;
      cctx.beginPath(); cctx.arc(hx, hy, hr + 1.5, 0.8, 3.8); cctx.stroke();
    };
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      drawHole(S * 0.5 + Math.cos(a) * 44, S * 0.5 + Math.sin(a) * 44, 11);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      drawHole(S * 0.5 + Math.cos(a) * 84, S * 0.5 + Math.sin(a) * 84, 10.5);
    }
    const map = new THREE.CanvasTexture(colCv);
    diePlateTexCache = { map };
    return diePlateTexCache;
  }

  function getFloorTexture() {
    if (floorTexCache) return floorTexCache;
    const S = CONFIG.TILE_TEX_SIZE;
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#efe3cf';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 0, S, S);
    g.addColorStop(0, '#fbf3e4');
    g.addColorStop(1, '#e6d5bc');
    ctx.fillStyle = g;
    ctx.fillRect(4, 4, S - 8, S - 8);
    ctx.strokeStyle = '#d3c1a6';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, S - 4, S - 4);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 16);
    floorTexCache = tex;
    return tex;
  }

  /* Mutable Wooden Puzzle Tray Surface */
  function createTrayInsetSurface(n) {
    const S = 512;
    const baseCv = makeCanvas(S, S);
    const bctx = baseCv.getContext('2d');
    const cv = makeCanvas(S, S);
    const ctx = cv.getContext('2d');
    const tex = typeof THREE !== 'undefined' ? new THREE.CanvasTexture(cv) : null;

    function paintBase(gridN) {
      const g = bctx.createLinearGradient(0, 0, S, S);
      g.addColorStop(0, '#dfb078');
      g.addColorStop(1, '#c58c50');
      bctx.fillStyle = g;
      bctx.fillRect(0, 0, S, S);
      bctx.strokeStyle = 'rgba(110,64,25,0.13)';
      bctx.lineWidth = 1.5;
      for (let i = 0; i < 42; i++) {
        const y = (i / 42) * S;
        bctx.beginPath(); bctx.moveTo(0, y); bctx.lineTo(S, y + Math.sin(i * 0.7) * 5); bctx.stroke();
      }
      const step = S / gridN;
      for (let i = 1; i < gridN; i++) {
        const p = i * step;
        bctx.strokeStyle = 'rgba(92,50,18,0.44)';
        bctx.lineWidth = 4;
        bctx.beginPath(); bctx.moveTo(p, 0); bctx.lineTo(p, S); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, p); bctx.lineTo(S, p); bctx.stroke();
        bctx.strokeStyle = 'rgba(255,232,196,0.34)';
        bctx.lineWidth = 2;
        bctx.beginPath(); bctx.moveTo(p + 3, 0); bctx.lineTo(p + 3, S); bctx.stroke();
        bctx.beginPath(); bctx.moveTo(0, p + 3); bctx.lineTo(S, p + 3); bctx.stroke();
      }
      bctx.strokeStyle = 'rgba(84,46,16,0.42)';
      bctx.lineWidth = 14;
      bctx.strokeRect(0, 0, S, S);
    }

    function redrawStains(trayStains, insetWorld) {
      ctx.drawImage(baseCv, 0, 0);
      if (trayStains && trayStains.length) {
        const half = insetWorld * 0.5;
        for (const st of trayStains) {
          const u = ((st.x + half) / insetWorld) * S;
          const v = ((st.z + half) / insetWorld) * S;
          const r = Math.max(10, (st.radius / insetWorld) * S);
          const col = hexToRgb(st.colorHex || '#ff9632');
          const wet = st.wetness || 0;
          const g = ctx.createRadialGradient(u, v, r * 0.1, u, v, r);
          g.addColorStop(0, rgbStr(col, 0.24 + wet * 0.28));
          g.addColorStop(0.68, rgbStr(col, 0.15 + wet * 0.15));
          g.addColorStop(1, rgbStr(col, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(u, v, r, 0, Math.PI * 2); ctx.fill();
          if (wet > 0.22) {
            ctx.fillStyle = `rgba(255,255,255,${(wet * 0.48).toFixed(2)})`;
            ctx.beginPath(); ctx.ellipse(u - r * 0.24, v - r * 0.22, r * 0.18, r * 0.09, -0.4, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      if (tex) tex.needsUpdate = true;
    }

    paintBase(n);
    redrawStains([], 4.3);
    return { canvas: cv, texture: tex, redrawStains };
  }

  /* ---------- 4. Procedural End-Grain Butcher Block + Dedicated Persistent Viscous `decalCanvas` ---------- */
  function createKitchenBoardSurface() {
    const W = CONFIG.BOARD_TEX_SIZE, H = CONFIG.BOARD_TEX_H;
    const woodCv = makeCanvas(W, H);
    const wctx = woodCv.getContext('2d');
    const decalCv = makeCanvas(W, H);
    const dctx = decalCv.getContext('2d');

    const woodTex = typeof THREE !== 'undefined' ? new THREE.CanvasTexture(woodCv) : null;
    const decalTex = typeof THREE !== 'undefined' ? new THREE.CanvasTexture(decalCv) : null;

    function paintEndGrainBase() {
      // Rich End-Grain Walnut/Maple Checkerboard Butcher Block with annual growth rings + pre-worn knife scratches!
      const cols = 12, rows = 8;
      const cw = W / cols, ch = H / rows;
      const tones = ['#d9ab73', '#c89459', '#b88046', '#e0b782', '#be884e'];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = (r * 7 + c * 3 + ((r + c) % 2) * 2) % tones.length;
          const x0 = c * cw, y0 = r * ch;
          wctx.fillStyle = tones[idx];
          wctx.fillRect(x0, y0, cw + 0.6, ch + 0.6);

          // End-grain concentric growth ring arcs inside each hardwood block!
          wctx.save();
          wctx.beginPath();
          wctx.rect(x0 + 1, y0 + 1, cw - 2, ch - 2);
          wctx.clip();
          const rcx = x0 + ((c * 37) % 2 === 0 ? -cw * 0.2 : cw * 1.2);
          const rcy = y0 + ((r * 23) % 2 === 0 ? -ch * 0.15 : ch * 1.15);
          wctx.strokeStyle = 'rgba(82,42,14,0.16)';
          wctx.lineWidth = 1.6;
          for (let ring = 10; ring < cw * 1.9; ring += 8) {
            wctx.beginPath();
            wctx.arc(rcx, rcy, ring, 0, Math.PI * 2);
            wctx.stroke();
          }
          wctx.restore();

          // Subtle glue-line bevel between end-grain blocks
          wctx.strokeStyle = 'rgba(74,38,14,0.22)';
          wctx.lineWidth = 1.2;
          wctx.strokeRect(x0, y0, cw, ch);
        }
      }

      // Subtle pre-aged chef knife micro-scratches in center prep zone
      for (let i = 0; i < 38; i++) {
        const sx = W * 0.2 + ((i * 97) % (W * 0.6));
        const sy = H * 0.2 + ((i * 61) % (H * 0.6));
        const ang = ((i * 1.37) % 1.2) - 0.6;
        const len = 18 + (i % 5) * 11;
        wctx.strokeStyle = 'rgba(68,34,12,0.18)';
        wctx.lineWidth = 1.2;
        wctx.beginPath();
        wctx.moveTo(sx - Math.cos(ang) * len, sy - Math.sin(ang) * len);
        wctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
        wctx.stroke();
      }

      // Deep routed perimeter juice groove
      wctx.strokeStyle = 'rgba(76,38,14,0.48)';
      wctx.lineWidth = 12;
      wctx.strokeRect(22, 22, W - 44, H - 44);
      wctx.strokeStyle = 'rgba(255,232,198,0.28)';
      wctx.lineWidth = 3;
      wctx.strokeRect(27, 27, W - 54, H - 54);

      dctx.clearRect(0, 0, W, H);
      if (woodTex) woodTex.needsUpdate = true;
      if (decalTex) decalTex.needsUpdate = true;
    }

    function worldToUV(lx, lz, halfW, halfD) {
      return [((lx / halfW) * 0.5 + 0.5) * W, ((lz / halfD) * 0.5 + 0.5) * H];
    }

    function addScoreMark(x1, z1, x2, z2, halfW, halfD) {
      const [u1, v1] = worldToUV(x1, z1, halfW, halfD);
      const [u2, v2] = worldToUV(x2, z2, halfW, halfD);
      wctx.save();
      wctx.lineCap = 'round';
      wctx.strokeStyle = 'rgba(62,28,10,0.58)';
      wctx.lineWidth = 3.2;
      wctx.beginPath(); wctx.moveTo(u1, v1); wctx.lineTo(u2, v2); wctx.stroke();
      wctx.strokeStyle = 'rgba(255,235,204,0.34)';
      wctx.lineWidth = 1.2;
      wctx.beginPath(); wctx.moveTo(u1 + 2, v1 + 2); wctx.lineTo(u2 + 2, v2 + 2); wctx.stroke();
      wctx.restore();
      if (woodTex) woodTex.needsUpdate = true;
    }

    /* Render viscous merging fluid pools onto dedicated `decalCanvas` (wet gloss -> dark matte over 3s!) */
    function redrawPuddles(puddles, halfW, halfD) {
      dctx.clearRect(0, 0, W, H);
      if (puddles && puddles.length) {
        for (const pd of puddles) {
          const [u, v] = worldToUV(pd.lx, pd.z, halfW, halfD);
          const wet = Math.max(0, Math.min(1, pd.wetness || 0));
          const rBase = Math.max(9, pd.radius * (0.88 + wet * 0.16) * (W / (halfW * 2)));
          const rawCol = hexToRgb(pd.colorHex || '#ff9632');
          // Gradually darken by 38% as fluid dries from wet=1 -> wet=0 over 3 seconds!
          const col = pd.isBurn ? [38, 18, 10] : mixRgb(mixRgb(rawCol, [28, 16, 12], 0.42), rawCol, wet);
          const seed = pd.seed || 17;

          // Multi-lobe organic viscous pool silhouette so nearby splashes merge naturally
          for (let lobe = 0; lobe < 3; lobe++) {
            const ang = seed * 0.7 + lobe * 2.1;
            const off = lobe === 0 ? 0 : rBase * 0.34;
            const lu = u + Math.cos(ang) * off;
            const lv = v + Math.sin(ang) * off * 0.82;
            const lr = lobe === 0 ? rBase : rBase * (0.52 + (lobe * 0.11));

            const g = dctx.createRadialGradient(lu, lv, lr * 0.1, lu, lv, lr);
            if (pd.isBurn) {
              g.addColorStop(0, rgbStr(col, 0.58));
              g.addColorStop(0.7, rgbStr(col, 0.26));
              g.addColorStop(1, rgbStr(col, 0));
            } else if (wet > 0.06) {
              // Viscous glossy wet fluid pool with thick meniscus edge!
              g.addColorStop(0, rgbStr(col, 0.48 + wet * 0.36));
              g.addColorStop(0.76, rgbStr(col, 0.38 + wet * 0.32));
              g.addColorStop(0.94, rgbStr(mixRgb(col, [20, 10, 12], 0.35), 0.26 + wet * 0.24));
              g.addColorStop(1, rgbStr(col, 0));
            } else {
              // Dried darkened matte stain soaked into end-grain wood fibers
              g.addColorStop(0, rgbStr(col, 0.24));
              g.addColorStop(0.78, rgbStr(col, 0.34));
              g.addColorStop(1, rgbStr(col, 0));
            }
            dctx.fillStyle = g;
            dctx.beginPath();
            dctx.arc(lu, lv, lr, 0, Math.PI * 2);
            dctx.fill();
          }

          // Crisp wet specular fluid meniscus glint (fades to matte as wetness -> 0 over 3s!)
          if (!pd.isBurn && wet > 0.12) {
            dctx.fillStyle = `rgba(255,255,255,${(wet * 0.78).toFixed(2)})`;
            dctx.beginPath();
            dctx.ellipse(u - rBase * 0.28, v - rBase * 0.24, rBase * 0.28, rBase * 0.11, -0.45, 0, Math.PI * 2);
            dctx.fill();
            dctx.fillStyle = `rgba(255,255,255,${(wet * 0.45).toFixed(2)})`;
            dctx.beginPath();
            dctx.arc(u + rBase * 0.26, v + rBase * 0.22, Math.max(1.8, rBase * 0.07), 0, Math.PI * 2);
            dctx.fill();
          }
        }
      }
      if (decalTex) decalTex.needsUpdate = true;
    }

    function addStain(lx, lz, colorHex, radius, halfW, halfD, isBurn = false) {
      const [u, v] = worldToUV(lx, lz, halfW, halfD);
      const r = Math.max(10, radius * (W / (halfW * 2)));
      const col = isBurn ? [42, 20, 12] : mixRgb(hexToRgb(colorHex || '#ff9632'), [36, 20, 14], 0.38);
      const g = wctx.createRadialGradient(u, v, r * 0.15, u, v, r);
      g.addColorStop(0, rgbStr(col, isBurn ? 0.52 : 0.24));
      g.addColorStop(0.7, rgbStr(col, isBurn ? 0.24 : 0.14));
      g.addColorStop(1, rgbStr(col, 0));
      wctx.fillStyle = g;
      wctx.beginPath();
      wctx.arc(u, v, r, 0, Math.PI * 2);
      wctx.fill();
      if (woodTex) woodTex.needsUpdate = true;
    }

    paintEndGrainBase();
    return {
      canvas: woodCv,
      texture: woodTex,
      decalCanvas: decalCv,
      decalTexture: decalTex,
      reset: paintEndGrainBase,
      addScoreMark,
      addStain,
      redrawPuddles
    };
  }

  function getContactShadowTexture() {
    if (shadowTexCache) return shadowTexCache;
    const cv = makeCanvas(128, 128);
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(54,30,12,0.42)');
    g.addColorStop(0.6, 'rgba(54,30,12,0.18)');
    g.addColorStop(1, 'rgba(54,30,12,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    shadowTexCache = new THREE.CanvasTexture(cv);
    return shadowTexCache;
  }

  const PBR = {
    CONFIG,
    getSkinMicroMaps,
    createPieceSkinMaterial,
    createPieceExposedMeatMaterial,
    getSharedSkinMaterial,
    getExposedMeatMaterial,
    getSinewStrandMaterial,
    getMincerDiePlateTextures,
    computeMeatLayerColors,
    stepShaderTime,
    getJellyMaterial: getSharedSkinMaterial,          // Zero MatCap left on blocks!
    getChromaInteriorMaterial: getExposedMeatMaterial,
    getMeatMaterial: getExposedMeatMaterial,
    getCharMaterial,
    getMetalMaterial,
    getWoodMaterial,
    getFloorTexture,
    createTrayInsetTexture: n => createTrayInsetSurface(n).texture,
    createTrayInsetSurface,
    createKitchenBoardSurface,
    getContactShadowTexture,
    hexToRgb,
    mixRgb,
    rgbStr
  };

  BEM.PBR = PBR;
  BEM.MatCap = PBR; // Backward-compatible namespace pointing 100% to PBR (Zero MeshMatcapMaterial!)
  if (typeof module !== 'undefined' && module.exports) module.exports = PBR;
})(typeof window !== 'undefined' ? window : globalThis);
