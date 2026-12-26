/* Block Eviscerate Mobile — Phase 2 Shared Interface Contract (Stage 1)
 * Single source of truth for all Phase 2 modules:
 * 1. Shared GLSL shader uniforms (uWetness, uBladePos, uBladeDir, uPullStrength, uTraumaLevel, uTime)
 * 2. Authoritative WorldStateStore entity schema & normalizer
 * 3. Typed Audio Event Bus (BEM.AudioBus / window.AudioBus) across all 19 visceral events
 * 4. VoiceBank Sprite Manifest Schema (window.VOICEBANK_MANIFEST / window.VOICEBANK_DATA)
 * 5. Global Chroma-Juice vs Raw-Anatomical mode switch & Phase 2 tunables
 *
 * Offline Android WebView safe (classic IIFE + CommonJS export, zero CDN/network fetches).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  /* ---------- 1. Global Render Mode Switch (Zero Red Blood Default!) ---------- */
  function getMeatRenderMode() {
    if (global.MEAT_RENDER_MODE === 'raw-anatomical' || global.MEAT_RENDER_MODE === 'chroma-meat') {
      return global.MEAT_RENDER_MODE;
    }
    if (BEM.CONFIG && BEM.CONFIG.PBR_RENDER && BEM.CONFIG.PBR_RENDER.meatMode) {
      return BEM.CONFIG.PBR_RENDER.meatMode;
    }
    return 'chroma-meat';
  }

  function setMeatRenderMode(mode) {
    const valid = mode === 'raw-anatomical' ? 'raw-anatomical' : 'chroma-meat';
    global.MEAT_RENDER_MODE = valid;
    if (BEM.CONFIG && BEM.CONFIG.PBR_RENDER) {
      BEM.CONFIG.PBR_RENDER.meatMode = valid;
    }
    return valid;
  }

  if (!global.MEAT_RENDER_MODE) {
    global.MEAT_RENDER_MODE = getMeatRenderMode();
  }

  /* ---------- 2. Phase 2 Tunable Constants ---------- */
  const TUNABLES = {
    // Wetness -> Clearcoat roughness decay (0.06 glossy wet -> 0.52 matte dry)
    WET_CLEARCOAT_MIN_ROUGH: 0.06,
    WET_CLEARCOAT_MAX_ROUGH: 0.52,
    WET_DECAY_SEC: 12.0,

    // Single-draw-call GPU Instanced Viscera budget (mobile 60fps safe)
    VISCERA_MAX_INSTANCES: 240,
    VISCERA_DRAW_CALLS: 1,

    // Asymmetric Tool State Machines
    SCISSOR_BEATS: 3,
    SCISSOR_BEAT_MS: 200,
    SCISSOR_TENSION_PAUSE_MS: 30,
    AXE_LIFT_MS: 150,
    AXE_SLAM_MS: 70,
    AXE_HITSTOP_MS: 65,
    AXE_SQUASH_Y: -0.22,
    AXE_SQUASH_XZ: 0.14,
    AXE_VISCERA_MULT: 2.5,
    AXE_WOBBLE_MS: 240,

    // Deterministic Auto-Scaling KitchenGridLayout (Anti-Fling Protocol)
    GRID_MIN_X_OFFSET: -1.85,  // leaves clear corridor for Mincer hopper at xOffset = -3.15
    GRID_MAX_X_OFFSET: 2.95,
    GRID_MIN_Z: -1.92,
    GRID_MAX_Z: 1.92,
    GRID_SCALE_TRANSITION_MS: 220,
    GRID_RECOIL_CAP_SEC: 0.18,
    GRID_RECOIL_MAX_WORLD: 0.44, // ~20-28px on mobile orthographic view
    GRID_MIN_PIECE_SCALE: 0.36,
    GRID_MAX_PIECE_SCALE: 1.0,

    // Orthographic Micro-Parallax & Camera Juice
    PARALLAX_MAX_DEG: 2.2,
    TRAUMA_SHAKE_MAX: 0.52,
    TRAUMA_DECAY_PER_SEC: 2.6,

    // FFD Lattice & PBD Soft-Body
    FFD_COLS: 3,
    FFD_ROWS: 3,
    BLUNT_STIFFNESS_MULT: 0.65,
    MIN_SOFT_STIFFNESS: 0.18,

    // Audio Engine Mobile Protection & Occlusion
    AUDIO_MAX_VOICES: 14,
    AUDIO_PITCH_JITTER: 0.07,
    AUDIO_OCCLUDED_HZ: 520,
    AUDIO_OCCLUDED_Q: 1.2,
    AUDIO_OCCLUDED_DB: -12,
    AUDIO_ACTIVE_HZ: 20000,
    AUDIO_RAMP_SEC: 0.18,
    AUDIO_CHOKE_FADE_SEC: 0.012,
    AUDIO_REVERB_DECAY_SEC: 0.45
  };

  /* ---------- 3. Shared Shader Uniforms Schema & Factory ---------- */
  const UNIFORM_KEYS = ['uWetness', 'uBladePos', 'uBladeDir', 'uPullStrength', 'uTraumaLevel', 'uTime'];

  function createSharedShaderUniforms(opts = {}) {
    const hasThree = typeof THREE !== 'undefined';
    const bp = opts.bladePos || [0, 0];
    const bd = opts.bladeDir || [1, 0];
    return {
      uWetness:      { value: opts.wetness !== undefined ? opts.wetness : 0.0 },
      uBladePos:     { value: hasThree ? new THREE.Vector2(bp[0] || 0, bp[1] || 0) : { x: bp[0] || 0, y: bp[1] || 0 } },
      uBladeDir:     { value: hasThree ? new THREE.Vector2(bd[0] !== undefined ? bd[0] : 1, bd[1] || 0) : { x: bd[0] !== undefined ? bd[0] : 1, y: bd[1] || 0 } },
      uPullStrength: { value: opts.pullStrength !== undefined ? opts.pullStrength : 0.0 },
      uTraumaLevel:  { value: opts.traumaLevel !== undefined ? opts.traumaLevel : 0.0 },
      uTime:         { value: opts.time !== undefined ? opts.time : 0.0 }
    };
  }

  /* ---------- 4. VoiceBank Sprite Manifest Schema ---------- */
  const VOICE_CATEGORIES = [
    'DREAD',
    'SNIP_PAIN',
    'CLEAVE_SCREAM',
    'SEVERED_GASP',
    'SLAM_GRUNT',
    'DISSOCIATED'
  ];

  const VOICE_ARCHETYPES = ['cute', 'heavy', 'raspy'];

  const VOICEBANK_SCHEMA = {
    version: '1.0',
    categories: VOICE_CATEGORIES,
    archetypes: VOICE_ARCHETYPES,
    defaultFile: './assets/voicebank.mp3',
    clipFields: ['start', 'duration']
  };

  function pickVoiceArchetype(piece) {
    if (piece && VOICE_ARCHETYPES.indexOf(piece.voiceArchetype) >= 0) {
      return piece.voiceArchetype;
    }
    const mass = piece && typeof piece.blockMass === 'number' ? piece.blockMass : 1.0;
    const idx = ((piece && (piece.colorIdx !== undefined ? piece.colorIdx : piece.id)) || 0) % 3;
    if (mass >= 1.55) return 'heavy';
    if (idx === 2) return 'raspy';
    if (idx === 1) return 'heavy';
    return 'cute';
  }

  function validateVoiceBankManifest(manifest) {
    if (!manifest || typeof manifest !== 'object') return { ok: false, reason: 'missing_manifest' };
    const archMap = manifest.archetypes || manifest.voices || manifest;
    if (!archMap || typeof archMap !== 'object') return { ok: false, reason: 'missing_archetypes' };
    let clipCount = 0;
    for (const arch of VOICE_ARCHETYPES) {
      const catMap = archMap[arch];
      if (!catMap || typeof catMap !== 'object') continue;
      for (const cat of VOICE_CATEGORIES) {
        const list = catMap[cat];
        if (!Array.isArray(list)) continue;
        for (const c of list) {
          if (typeof c.start === 'number' && typeof c.duration === 'number' && c.duration > 0) {
            clipCount++;
          }
        }
      }
    }
    return { ok: clipCount > 0, clipCount };
  }

  /* ---------- 5. Authoritative WorldStateStore Entity Schema ---------- */
  const ENTITY_FIELDS = [
    'id',
    'polygon',
    'faceOrigin',
    'faceBounds',
    'hasMouth',
    'isMouthBisected',
    'wetnessTimer',
    'dentOffsets',
    'ffdCage',
    'traumaLevel',
    'roomLocation',
    'bladeGrimeColor',
    'voiceArchetype'
  ];

  function computePolygonArea(poly) {
    if (!Array.isArray(poly) || poly.length < 3) return 1.0;
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.max(0.05, Math.abs(a * 0.5));
  }

  /* Synchronize Phase 1 legacy piece properties <-> Phase 2 authoritative entity fields */
  function syncEntitySchema(piece, opts = {}) {
    if (!piece || typeof piece !== 'object') return piece;
    const poly = piece.deformedPoly || piece.polygon || piece.poly || [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    piece.polygon = poly;
    if (!piece.poly) piece.poly = poly;

    const rig = piece.faceRig || null;
    if (rig) {
      piece.faceOrigin = {
        x: typeof rig.originOffsetX === 'number' ? rig.originOffsetX : 0,
        z: typeof rig.originOffsetZ === 'number' ? rig.originOffsetZ : 0
      };
      piece.faceBounds = {
        width: rig.width || 0.85,
        height: rig.height || 0.64,
        rot: rig.rot || 0
      };
      const hasAny = piece.hasFace !== false && rig.hasAnyFace !== false;
      piece.hasMouth = !!(hasAny && rig.hasMouth !== false);
      if (typeof rig.isMouthBisected === 'boolean') {
        piece.isMouthBisected = rig.isMouthBisected;
      } else {
        piece.isMouthBisected = !!(piece.hasMouth && rig.bisected);
      }
    } else {
      piece.faceOrigin = piece.faceOrigin || { x: 0, z: 0 };
      piece.faceBounds = piece.faceBounds || { width: 0.85, height: 0.64, rot: 0 };
      piece.hasMouth = piece.hasMouth !== undefined ? !!piece.hasMouth : (piece.hasFace !== false);
      piece.isMouthBisected = !!piece.isMouthBisected;
    }

    if (typeof piece.wetnessTimer !== 'number') piece.wetnessTimer = 0;
    if (!piece.dentOffsets) {
      piece.dentOffsets = (piece.deform && piece.deform.dentOffsets) ? piece.deform.dentOffsets : [];
    }
    if (piece.ffdCage === undefined) piece.ffdCage = null;
    if (typeof piece.traumaLevel !== 'number') piece.traumaLevel = 0;

    if (opts.roomLocation) {
      piece.roomLocation = opts.roomLocation;
    } else if (!piece.roomLocation) {
      piece.roomLocation = piece.inContainer ? 'container' : (piece.body ? 'kitchen' : 'puzzle');
    }

    if (piece.bladeGrimeColor === undefined) {
      const pal = BEM.CONFIG && BEM.CONFIG.PALETTE ? BEM.CONFIG.PALETTE : ['#ff9632'];
      piece.bladeGrimeColor = pal[(piece.colorIdx || 0) % pal.length];
    }

    const area = computePolygonArea(poly);
    const scale = piece.body ? (piece.body.footprintScale || 1) : (piece.scale || 1);
    piece.blockMass = Math.max(0.18, Math.min(3.5, area * scale * scale));
    piece.voiceArchetype = pickVoiceArchetype(piece);
    return piece;
  }

  /* ---------- 6. Typed Audio Event Bus (`BEM.AudioBus` / `window.AudioBus`) ---------- */
  const AUDIO_EVENTS = Object.freeze({
    SCISSOR_TENSION:    'SCISSOR_TENSION',
    SCISSOR_SNIP:       'SCISSOR_SNIP',
    SKIN_RIP:           'SKIN_RIP',
    SINEW_SNAP:         'SINEW_SNAP',
    AXE_WHOOSH:         'AXE_WHOOSH',
    AXE_CLEAVE_IMPACT:  'AXE_CLEAVE_IMPACT',
    BLOCK_SLAM:         'BLOCK_SLAM',
    BLOCK_SQUEEZE_LOOP: 'BLOCK_SQUEEZE_LOOP',
    MINCER_CHURN_LOOP:  'MINCER_CHURN_LOOP',
    VISCERA_SPLAT:      'VISCERA_SPLAT',
    VOCAL_DREAD:        'VOCAL_DREAD',
    VOCAL_SNIP_PAIN:    'VOCAL_SNIP_PAIN',
    VOCAL_CLEAVE_SCREAM:'VOCAL_CLEAVE_SCREAM',
    VOCAL_SEVERED_GASP: 'VOCAL_SEVERED_GASP',
    VOCAL_SLAM_GRUNT:   'VOCAL_SLAM_GRUNT',
    VOCAL_DISSOCIATED:  'VOCAL_DISSOCIATED',
    GRID_PLOP:          'GRID_PLOP',
    UI_CLICK:           'UI_CLICK',
    UI_INVALID:         'UI_INVALID'
  });

  const VALID_AUDIO_EVENT_SET = new Set(Object.values(AUDIO_EVENTS));

  function createAudioBus(maxHistory = 120) {
    const listeners = new Map();
    const history = [];

    function normalizePayload(raw = {}) {
      const p = raw && typeof raw === 'object' ? raw : {};
      const room = p.room === 'kitchen' || p.room === 'bowl' || p.room === 'ui' ? p.room : 'puzzle';
      return Object.assign({}, p, {
        blockId:         p.blockId !== undefined ? p.blockId : null,
        room,
        intensity:       typeof p.intensity === 'number' ? Math.max(0, Math.min(2, p.intensity)) : 1.0,
        blockMass:       typeof p.blockMass === 'number' ? Math.max(0.12, Math.min(4.0, p.blockMass)) : 1.0,
        traumaLevel:     typeof p.traumaLevel === 'number' ? Math.max(0, Math.min(1, p.traumaLevel)) : 0.0,
        hasMouth:        p.hasMouth !== undefined ? !!p.hasMouth : true,
        isMouthBisected: !!p.isMouthBisected,
        voiceArchetype:  VOICE_ARCHETYPES.indexOf(p.voiceArchetype) >= 0 ? p.voiceArchetype : 'cute',
        worldX:          typeof p.worldX === 'number' ? p.worldX : (room === 'kitchen' ? 13.5 : 0)
      });
    }

    function on(eventName, fn) {
      if (typeof fn !== 'function') return () => {};
      if (!listeners.has(eventName)) listeners.set(eventName, new Set());
      listeners.get(eventName).add(fn);
      return () => off(eventName, fn);
    }

    function off(eventName, fn) {
      const set = listeners.get(eventName);
      if (set) set.delete(fn);
    }

    function emit(eventName, payload = {}) {
      if (!VALID_AUDIO_EVENT_SET.has(eventName)) return null;
      const norm = normalizePayload(payload);
      const record = { eventName, payload: norm, ts: Date.now() };
      history.push(record);
      if (history.length > maxHistory) history.shift();

      const exact = listeners.get(eventName);
      if (exact) {
        for (const fn of exact) {
          try { fn(norm, eventName); } catch (e) {}
        }
      }
      const wild = listeners.get('*');
      if (wild) {
        for (const fn of wild) {
          try { fn(eventName, norm); } catch (e) {}
        }
      }
      return record;
    }

    function clearHistory() {
      history.length = 0;
    }

    function getHistory(limit = 40) {
      return history.slice(-Math.max(1, limit));
    }

    /* Convenience builder from any Puzzle or Kitchen piece object */
    function payloadFromPiece(piece, overrides = {}) {
      if (piece) syncEntitySchema(piece);
      const room = overrides.room || (piece && piece.roomLocation === 'kitchen' ? 'kitchen' : (piece && piece.body ? 'kitchen' : 'puzzle'));
      const wx = piece ? (piece.body ? piece.body.x : (piece.wx || 0)) : 0;
      return Object.assign({
        blockId: piece ? piece.id : null,
        room,
        intensity: 1.0,
        blockMass: piece ? piece.blockMass : 1.0,
        traumaLevel: piece ? (piece.traumaLevel || 0) : 0.0,
        hasMouth: piece ? piece.hasMouth : true,
        isMouthBisected: piece ? piece.isMouthBisected : false,
        voiceArchetype: piece ? piece.voiceArchetype : 'cute',
        worldX: wx
      }, overrides);
    }

    return {
      EVENTS: AUDIO_EVENTS,
      on,
      off,
      emit,
      getHistory,
      clearHistory,
      payloadFromPiece
    };
  }

  const AudioBus = global.AudioBus || createAudioBus();

  const Phase2Contract = {
    VERSION: '2.0.0',
    TUNABLES,
    UNIFORM_KEYS,
    ENTITY_FIELDS,
    AUDIO_EVENTS,
    VOICE_CATEGORIES,
    VOICE_ARCHETYPES,
    VOICEBANK_SCHEMA,
    getMeatRenderMode,
    setMeatRenderMode,
    createSharedShaderUniforms,
    computePolygonArea,
    syncEntitySchema,
    pickVoiceArchetype,
    validateVoiceBankManifest,
    createAudioBus,
    AudioBus
  };

  Object.defineProperty(Phase2Contract, 'MEAT_RENDER_MODE', {
    get: getMeatRenderMode,
    set: setMeatRenderMode,
    enumerable: true
  });

  BEM.Phase2Contract = Phase2Contract;
  BEM.AudioBus = AudioBus;
  global.AudioBus = AudioBus;
  if (typeof module !== 'undefined' && module.exports) module.exports = Phase2Contract;
})(typeof window !== 'undefined' ? window : globalThis);
