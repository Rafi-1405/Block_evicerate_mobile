/* Block Eviscerate Mobile — Phase 2 Runtime Visceral Audio Engine (`BEM.AudioEngineP2`)
 * Offline Android WebView safe (classic IIFE + CommonJS export, zero external fetches/CDNs).
 * Features:
 * 1. Master Mix Bus + Mobile Speaker Protection (DynamicsCompressor + tanh Soft Clipper + 14-voice stealing)
 * 2. Spatial Wall-Occlusion Acoustic Router (520Hz Q 1.2 -12dB + pan toward wall, 180ms smooth ramp)
 *    + Procedural Cold-Tiled Kitchen Reverb (~0.45s IR) & Dark Muffled Occlusion Reverb
 * 3. Hybrid Chatterbox VoiceBank Player (Base64 zero-CORS) + Dual-Formant (F1/F2) Procedural Fallback
 * 4. Mass-Inverse Pitch Shifting (0.76x heavy -> 1.45x tiny), Mid-Word Severance Choke-Cut (12ms),
 *    Faceless Speech Suppression (`hasMouth === false`), Trauma 15Hz Quiver (>0.6), Bisected Mouth Grit
 * 5. Layered Organic Meat, Skin & Tool Foley for all 19 BEM.AudioBus events
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});
  const P2 = BEM.Phase2Contract || null;
  const T = (P2 && P2.TUNABLES) || {};

  const CONFIG = {
    MASTER_VOL: 0.44,
    MAX_VOICES: T.AUDIO_MAX_VOICES || 14,
    STEAL_FADE_SEC: 0.008,
    PITCH_JITTER: T.AUDIO_PITCH_JITTER || 0.07,
    VOICE_PITCH_JITTER: 0.06,

    // Master speaker protection
    COMP_THRESHOLD_DB: -12,
    COMP_KNEE_DB: 6,
    COMP_RATIO: 6,
    COMP_ATTACK_SEC: 0.004,
    COMP_RELEASE_SEC: 0.12,
    CLIP_DRIVE: 1.35,

    // Spatial Wall-Occlusion & Cold-Tiled Kitchen Reverb
    ACTIVE_CUTOFF_HZ: T.AUDIO_ACTIVE_HZ || 20000,
    ACTIVE_Q: 0.7,
    ACTIVE_GAIN: 1.0,
    ACTIVE_TILED_SEND: 0.14,

    OCCLUDED_CUTOFF_HZ: T.AUDIO_OCCLUDED_HZ || 520,
    OCCLUDED_Q: T.AUDIO_OCCLUDED_Q || 1.2,
    OCCLUDED_DB: T.AUDIO_OCCLUDED_DB || -12,
    OCCLUDED_GAIN: Math.pow(10, (T.AUDIO_OCCLUDED_DB || -12) / 20), // ~0.2512
    OCCLUDED_PAN: 0.58,
    OCCLUDED_DARK_SEND: 0.34,
    RAMP_SEC: T.AUDIO_RAMP_SEC || 0.18,

    TILED_REVERB_DECAY_SEC: T.AUDIO_REVERB_DECAY_SEC || 0.45,
    DARK_REVERB_DECAY_SEC: 0.52,

    // Vocal DSP Mutator
    MASS_MIN: 0.28,
    MASS_MAX: 2.2,
    RATE_AT_TINY: 1.45,
    RATE_AT_HEAVY: 0.76,
    CHOKE_FADE_SEC: T.AUDIO_CHOKE_FADE_SEC || 0.012,
    TRAUMA_QUIVER_THRESHOLD: 0.6,
    TRAUMA_QUIVER_HZ: 15,
    BISECTED_BP_HZ: 1150,
    BISECTED_BP_Q: 1.8,

    // WorldX stereo spread inside active room
    WORLD_PAN_SCALE: 0.085,
    WORLD_PAN_MAX: 0.36
  };

  const VOCAL_EVENT_TO_CATEGORY = Object.freeze({
    VOCAL_DREAD:         'DREAD',
    VOCAL_SNIP_PAIN:     'SNIP_PAIN',
    VOCAL_CLEAVE_SCREAM: 'CLEAVE_SCREAM',
    VOCAL_SEVERED_GASP:  'SEVERED_GASP',
    VOCAL_SLAM_GRUNT:    'SLAM_GRUNT',
    VOCAL_DISSOCIATED:   'DISSOCIATED'
  });

  const INTERRUPTING_VOCAL_EVENTS = new Set([
    'VOCAL_SEVERED_GASP',
    'VOCAL_CLEAVE_SCREAM',
    'VOCAL_SLAM_GRUNT'
  ]);

  // Archetype fundamental & formant multipliers for Dual-Formant procedural fallback
  const ARCHETYPE_PROFILES = {
    cute:  { f0Mult: 1.28, formantMult: 1.18, breath: 0.14, wave: 'sawtooth' },
    heavy: { f0Mult: 0.72, formantMult: 0.84, breath: 0.18, wave: 'sawtooth' },
    raspy: { f0Mult: 0.96, formantMult: 1.02, breath: 0.42, wave: 'sawtooth' }
  };

  // Per-category F1/F2 vocal tract formant trajectories (Hz) & pitch contours
  const CATEGORY_FORMANTS = {
    DREAD:         { dur: 0.46, f0Start: 310, f0End: 370, f1: [520, 660],  f2: [1480, 1820], vibHz: 6.5,  vibDepth: 14, gain: 0.24 },
    SNIP_PAIN:     { dur: 0.34, f0Start: 440, f0End: 590, f1: [760, 880],  f2: [1650, 2240], vibHz: 9.0,  vibDepth: 18, gain: 0.28 },
    CLEAVE_SCREAM: { dur: 0.56, f0Start: 560, f0End: 320, f1: [860, 640],  f2: [2150, 1280], vibHz: 11.0, vibDepth: 28, gain: 0.32 },
    SEVERED_GASP:  { dur: 0.22, f0Start: 480, f0End: 170, f1: [620, 380],  f2: [1720, 1020], vibHz: 0,    vibDepth: 0,  gain: 0.27, extraBreath: 0.55 },
    SLAM_GRUNT:    { dur: 0.26, f0Start: 240, f0End: 140, f1: [560, 420],  f2: [1120, 880],  vibHz: 0,    vibDepth: 0,  gain: 0.30 },
    DISSOCIATED:   { dur: 0.52, f0Start: 195, f0End: 162, f1: [410, 350],  f2: [1180, 980],  vibHz: 3.5,  vibDepth: 5,  gain: 0.16, extraBreath: 0.30 }
  };

  const FALLBACK_EVENTS = [
    'SCISSOR_TENSION', 'SCISSOR_SNIP', 'SKIN_RIP', 'SINEW_SNAP',
    'AXE_WHOOSH', 'AXE_CLEAVE_IMPACT', 'BLOCK_SLAM', 'BLOCK_SQUEEZE_LOOP',
    'MINCER_CHURN_LOOP', 'VISCERA_SPLAT', 'VOCAL_DREAD', 'VOCAL_SNIP_PAIN',
    'VOCAL_CLEAVE_SCREAM', 'VOCAL_SEVERED_GASP', 'VOCAL_SLAM_GRUNT',
    'VOCAL_DISSOCIATED', 'GRID_PLOP', 'UI_CLICK', 'UI_INVALID'
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function jitterMult(spread) {
    const s = typeof spread === 'number' ? spread : CONFIG.PITCH_JITTER;
    return 1 + (Math.random() * 2 - 1) * s;
  }

  /* Mass-Inverse Pitch Shifting: 0.76x (mass >= 2.2) -> 1.45x (mass <= 0.28) + +-6% jitter */
  function computePlaybackRate(blockMass, jitter) {
    const m = typeof blockMass === 'number' && isFinite(blockMass) ? blockMass : 1.0;
    const clampedM = clamp(m, CONFIG.MASS_MIN, CONFIG.MASS_MAX);
    const t = Math.log(clampedM / CONFIG.MASS_MIN) / Math.log(CONFIG.MASS_MAX / CONFIG.MASS_MIN);
    const baseRate = CONFIG.RATE_AT_TINY + (CONFIG.RATE_AT_HEAVY - CONFIG.RATE_AT_TINY) * clamp(t, 0, 1);

    let j = 0;
    if (typeof jitter === 'number') {
      j = jitter;
    } else if (jitter !== false) {
      j = (Math.random() * 2 - 1) * CONFIG.VOICE_PITCH_JITTER;
    }
    return clamp(baseRate * (1 + j), 0.55, 1.78);
  }

  function buildTanhCurve(drive, samples) {
    const n = samples || 512;
    const curve = new Float32Array(n);
    const k = drive || CONFIG.CLIP_DRIVE;
    const norm = Math.tanh(k) || 1;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * k) / norm;
    }
    return curve;
  }

  function buildRaggedGritCurve(samples) {
    const n = samples || 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(x * 3.2) * 0.86 + Math.sin(x * Math.PI * 3) * 0.08;
    }
    return curve;
  }

  function decodeBase64ToArrayBuffer(input) {
    if (typeof input !== 'string' || !input.length) return null;
    const commaIdx = input.indexOf(',');
    const b64 = commaIdx >= 0 ? input.slice(commaIdx + 1) : input;
    try {
      if (typeof global.atob === 'function') {
        const bin = global.atob(b64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
      }
      if (typeof Buffer !== 'undefined') {
        const buf = Buffer.from(b64, 'base64');
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      }
    } catch (e) {}
    return null;
  }

  function isValidManifest(manifest) {
    if (P2 && typeof P2.validateVoiceBankManifest === 'function') {
      return P2.validateVoiceBankManifest(manifest);
    }
    if (!manifest || typeof manifest !== 'object') return { ok: false, clipCount: 0 };
    const archMap = manifest.archetypes || manifest.voices || manifest;
    let count = 0;
    for (const arch of ['cute', 'heavy', 'raspy']) {
      const catMap = archMap && archMap[arch];
      if (!catMap) continue;
      for (const cat of Object.values(VOCAL_EVENT_TO_CATEGORY)) {
        const arr = catMap[cat];
        if (Array.isArray(arr)) count += arr.length;
      }
    }
    return { ok: count > 0, clipCount: count };
  }

  function createAudioEngine(audioBus, opts) {
    const cfg = Object.assign({}, CONFIG, opts || {});
    const bus = audioBus || BEM.AudioBus || global.AudioBus || null;

    let ctx = null;
    let masterGain = null;
    let compressor = null;
    let softClipper = null;
    let noiseBuffer = null;
    let tiledReverb = null;
    let darkReverb = null;
    let gritCurve = null;

    let activeRoom = 'puzzle';
    const roomBuses = { puzzle: null, kitchen: null, ui: null };

    // Persistent readable acoustic metrics (valid before user gesture / headless)
    const busState = {
      activeRoom: 'puzzle',
      puzzle: {
        cutoffHz: cfg.ACTIVE_CUTOFF_HZ,
        q: cfg.ACTIVE_Q,
        gain: cfg.ACTIVE_GAIN,
        gainDb: 0,
        pan: 0,
        reverbSend: cfg.ACTIVE_TILED_SEND
      },
      kitchen: {
        cutoffHz: cfg.OCCLUDED_CUTOFF_HZ,
        q: cfg.OCCLUDED_Q,
        gain: cfg.OCCLUDED_GAIN,
        gainDb: cfg.OCCLUDED_DB,
        pan: cfg.OCCLUDED_PAN,
        reverbSend: cfg.OCCLUDED_DARK_SEND
      }
    };

    // Polyphony & vocal tracking
    let nextVoiceId = 1;
    const activeVoices = [];
    const activeVocals = new Map(); // blockId -> handle
    const lastClipIndex = new Map(); // "arch:cat" -> idx (no immediate repeats)

    // Continuous loops
    let squeezeLoop = null;
    let mincerLoop = null;

    // VoiceBank runtime state
    let voiceBuffer = null;
    let voiceManifest = null;
    let voiceMode = 'formant-fallback';
    let voiceLoadAttempted = false;
    let loadedClips = 0;

    const stats = {
      chokeCuts: 0,
      suppressedFaceless: 0,
      stolenVoices: 0,
      totalVocalsPlayed: 0,
      totalEventsHandled: 0
    };

    const unsubscribers = [];

    /* ---------- Procedural Impulse Responses (Zero External Audio Files) ---------- */
    function createTiledKitchenIR(ac) {
      try {
        if (typeof ac.createConvolver !== 'function') return null;
        const sr = ac.sampleRate;
        const len = Math.max(256, Math.floor(sr * cfg.TILED_REVERB_DECAY_SEC));
        const ir = ac.createBuffer(2, len, sr);
        // Early discrete ceramic tile reflections (ms, amp)
        const taps = [
          [0.008, 0.55], [0.014, -0.44], [0.021, 0.38], [0.029, -0.32],
          [0.039, 0.28], [0.052, -0.22], [0.068, 0.18], [0.089, -0.14]
        ];
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          let prev = 0;
          for (let i = 0; i < len; i++) {
            const t = i / len;
            const env = Math.pow(1 - t, 2.2);
            const raw = (Math.random() * 2 - 1);
            // High-mid tile shimmer emphasis (first-order brightness difference + body)
            const shimmer = (raw - prev * 0.55) * 0.52 + raw * 0.32;
            prev = raw;
            d[i] = shimmer * env * 0.38;
          }
          for (let k = 0; k < taps.length; k++) {
            const idx = Math.floor((taps[k][0] + ch * 0.0023) * sr);
            if (idx >= 0 && idx < len) {
              d[idx] += taps[k][1] * (ch === 0 ? 1 : -0.92);
            }
          }
        }
        const conv = ac.createConvolver();
        conv.buffer = ir;
        return conv;
      } catch (e) {
        return null;
      }
    }

    function createDarkOcclusionIR(ac) {
      try {
        if (typeof ac.createConvolver !== 'function') return null;
        const sr = ac.sampleRate;
        const len = Math.max(256, Math.floor(sr * cfg.DARK_REVERB_DECAY_SEC));
        const ir = ac.createBuffer(2, len, sr);
        for (let ch = 0; ch < 2; ch++) {
          const d = ir.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < len; i++) {
            const env = Math.pow(1 - i / len, 2.5);
            const raw = (Math.random() * 2 - 1) * env;
            lp = lp * 0.84 + raw * 0.16;
            d[i] = lp * 0.62;
          }
        }
        const conv = ac.createConvolver();
        conv.buffer = ir;
        return conv;
      } catch (e) {
        return null;
      }
    }

    function createRoomBus(ac, initState, isActive) {
      const input = ac.createGain();
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = initState.cutoffHz;
      filter.Q.value = initState.q;

      const dryGain = ac.createGain();
      dryGain.gain.value = initState.gain;

      const tiledSend = ac.createGain();
      tiledSend.gain.value = isActive ? cfg.ACTIVE_TILED_SEND : 0.0;

      const darkSend = ac.createGain();
      darkSend.gain.value = isActive ? 0.0 : cfg.OCCLUDED_DARK_SEND;

      let panner = null;
      if (typeof ac.createStereoPanner === 'function') {
        panner = ac.createStereoPanner();
        panner.pan.value = initState.pan;
      }

      const busOut = panner || masterGain;
      input.connect(filter);
      filter.connect(dryGain);
      dryGain.connect(busOut);

      if (tiledReverb) {
        filter.connect(tiledSend);
        tiledSend.connect(tiledReverb);
      }
      if (darkReverb) {
        filter.connect(darkSend);
        darkSend.connect(darkReverb);
      }
      if (panner) {
        panner.connect(masterGain);
      }

      return { input, filter, dryGain, tiledSend, darkSend, panner };
    }

    /* ---------- AudioContext Boot & Speaker Protection Chain ---------- */
    function unlock() {
      if (!ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try {
          ctx = new AC();
          masterGain = ctx.createGain();
          masterGain.gain.value = cfg.MASTER_VOL;

          compressor = typeof ctx.createDynamicsCompressor === 'function'
            ? ctx.createDynamicsCompressor() : null;
          if (compressor) {
            compressor.threshold.value = cfg.COMP_THRESHOLD_DB;
            compressor.knee.value = cfg.COMP_KNEE_DB;
            compressor.ratio.value = cfg.COMP_RATIO;
            compressor.attack.value = cfg.COMP_ATTACK_SEC;
            compressor.release.value = cfg.COMP_RELEASE_SEC;
          }

          softClipper = typeof ctx.createWaveShaper === 'function'
            ? ctx.createWaveShaper() : null;
          if (softClipper) {
            softClipper.curve = buildTanhCurve(cfg.CLIP_DRIVE, 512);
            softClipper.oversample = 'none';
          }

          gritCurve = buildRaggedGritCurve(256);

          // Chain: masterGain -> compressor -> softClipper -> destination
          let tail = masterGain;
          if (compressor) {
            tail.connect(compressor);
            tail = compressor;
          }
          if (softClipper) {
            tail.connect(softClipper);
            tail = softClipper;
          }
          tail.connect(ctx.destination);

          // Procedural white noise buffer (1s)
          noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const nd = noiseBuffer.getChannelData(0);
          for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

          // Shared procedural room reverbs
          tiledReverb = createTiledKitchenIR(ctx);
          if (tiledReverb) tiledReverb.connect(masterGain);
          darkReverb = createDarkOcclusionIR(ctx);
          if (darkReverb) darkReverb.connect(masterGain);

          roomBuses.puzzle = createRoomBus(ctx, busState.puzzle, activeRoom === 'puzzle');
          roomBuses.kitchen = createRoomBus(ctx, busState.kitchen, activeRoom === 'kitchen');
          roomBuses.ui = masterGain;
        } catch (e) {
          ctx = null;
          return null;
        }
      }

      if (ctx && ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) {}
      }

      if (!voiceLoadAttempted) {
        loadVoiceBank();
      }
      return ctx;
    }

    /* ---------- Zero-CORS Offline Chatterbox VoiceBank Loader ---------- */
    function loadVoiceBank() {
      voiceLoadAttempted = true;
      const manifest = global.VOICEBANK_MANIFEST || null;
      const check = isValidManifest(manifest);
      if (!check.ok) {
        voiceMode = 'formant-fallback';
        return Promise.resolve(false);
      }

      voiceManifest = manifest;
      loadedClips = check.clipCount || 0;

      // Priority 1: Embedded Base64 string/data-URI (100% zero-CORS on file:// Android WebView)
      if (typeof global.VOICEBANK_DATA === 'string' && global.VOICEBANK_DATA.length > 16) {
        const ab = decodeBase64ToArrayBuffer(global.VOICEBANK_DATA);
        if (ab && ctx && typeof ctx.decodeAudioData === 'function') {
          return new Promise((resolve) => {
            try {
              const p = ctx.decodeAudioData(ab.slice(0), (decoded) => {
                voiceBuffer = decoded;
                voiceMode = 'chatterbox-sprite';
                resolve(true);
              }, () => {
                voiceMode = 'formant-fallback';
                resolve(false);
              });
              if (p && typeof p.then === 'function') {
                p.then((decoded) => {
                  if (decoded) {
                    voiceBuffer = decoded;
                    voiceMode = 'chatterbox-sprite';
                    resolve(true);
                  }
                }).catch(() => {
                  voiceMode = 'formant-fallback';
                  resolve(false);
                });
              }
            } catch (e) {
              voiceMode = 'formant-fallback';
              resolve(false);
            }
          });
        }
        return Promise.resolve(false);
      }

      // Priority 2: HTTP(S) relative file fetch only when NOT on file:// protocol
      const proto = global.location && global.location.protocol;
      if (proto && proto !== 'file:' && typeof global.fetch === 'function' && ctx) {
        const fileUrl = manifest.file || './assets/voicebank.mp3';
        return global.fetch(fileUrl)
          .then((res) => (res && res.ok ? res.arrayBuffer() : null))
          .then((ab) => (ab && ctx ? ctx.decodeAudioData(ab) : null))
          .then((decoded) => {
            if (decoded) {
              voiceBuffer = decoded;
              voiceMode = 'chatterbox-sprite';
              return true;
            }
            voiceMode = 'formant-fallback';
            return false;
          })
          .catch(() => {
            voiceMode = 'formant-fallback';
            return false;
          });
      }

      voiceMode = 'formant-fallback';
      return Promise.resolve(false);
    }

    /* ---------- Spatial Wall-Occlusion Room Router ---------- */
    function setActiveRoom(room) {
      activeRoom = (room === 'kitchen' || room === 'bowl') ? 'kitchen' : 'puzzle';
      busState.activeRoom = activeRoom;

      const applyRoom = (name, isActive, occludedPan) => {
        const st = busState[name];
        st.cutoffHz = isActive ? cfg.ACTIVE_CUTOFF_HZ : cfg.OCCLUDED_CUTOFF_HZ;
        st.q = isActive ? cfg.ACTIVE_Q : cfg.OCCLUDED_Q;
        st.gain = isActive ? cfg.ACTIVE_GAIN : cfg.OCCLUDED_GAIN;
        st.gainDb = isActive ? 0 : cfg.OCCLUDED_DB;
        st.pan = isActive ? 0 : occludedPan;
        st.reverbSend = isActive ? cfg.ACTIVE_TILED_SEND : cfg.OCCLUDED_DARK_SEND;

        const rb = roomBuses[name];
        if (!ctx || !rb) return;
        try {
          const now = ctx.currentTime;
          const end = now + cfg.RAMP_SEC;

          rb.filter.frequency.cancelScheduledValues(now);
          rb.filter.frequency.setValueAtTime(Math.max(40, rb.filter.frequency.value), now);
          rb.filter.frequency.exponentialRampToValueAtTime(Math.max(40, st.cutoffHz), end);

          rb.filter.Q.cancelScheduledValues(now);
          rb.filter.Q.setValueAtTime(rb.filter.Q.value, now);
          rb.filter.Q.linearRampToValueAtTime(st.q, end);

          rb.dryGain.gain.cancelScheduledValues(now);
          rb.dryGain.gain.setValueAtTime(Math.max(0.001, rb.dryGain.gain.value), now);
          rb.dryGain.gain.linearRampToValueAtTime(st.gain, end);

          rb.tiledSend.gain.cancelScheduledValues(now);
          rb.tiledSend.gain.setValueAtTime(rb.tiledSend.gain.value, now);
          rb.tiledSend.gain.linearRampToValueAtTime(isActive ? cfg.ACTIVE_TILED_SEND : 0.0, end);

          rb.darkSend.gain.cancelScheduledValues(now);
          rb.darkSend.gain.setValueAtTime(rb.darkSend.gain.value, now);
          rb.darkSend.gain.linearRampToValueAtTime(isActive ? 0.0 : cfg.OCCLUDED_DARK_SEND, end);

          if (rb.panner) {
            rb.panner.pan.cancelScheduledValues(now);
            rb.panner.pan.setValueAtTime(rb.panner.pan.value, now);
            rb.panner.pan.linearRampToValueAtTime(st.pan, end);
          }
        } catch (e) {}
      };

      // Kitchen sits right of Puzzle (+0.58); Puzzle sits left of Kitchen (-0.58)
      applyRoom('puzzle', activeRoom === 'puzzle', -cfg.OCCLUDED_PAN);
      applyRoom('kitchen', activeRoom === 'kitchen', +cfg.OCCLUDED_PAN);
      return getBusState();
    }

    function getBusState() {
      return {
        activeRoom: busState.activeRoom,
        puzzle: Object.assign({}, busState.puzzle),
        kitchen: Object.assign({}, busState.kitchen)
      };
    }

    function getTargetBus(room) {
      if (room === 'ui' || !roomBuses.puzzle) return masterGain;
      if (room === 'kitchen' || room === 'bowl') return roomBuses.kitchen.input;
      return roomBuses.puzzle.input;
    }

    function computeLocalPan(room, worldX) {
      const normRoom = (room === 'kitchen' || room === 'bowl') ? 'kitchen' : 'puzzle';
      if (normRoom !== activeRoom || typeof worldX !== 'number') return 0;
      const anchorX = normRoom === 'kitchen' ? 13.5 : 0.45;
      return clamp((worldX - anchorX) * cfg.WORLD_PAN_SCALE, -cfg.WORLD_PAN_MAX, cfg.WORLD_PAN_MAX);
    }

    function connectToRoom(ac, node, room, worldX) {
      const target = getTargetBus(room);
      if (!target) return;
      const panVal = computeLocalPan(room, worldX);
      if (Math.abs(panVal) > 0.02 && typeof ac.createStereoPanner === 'function') {
        const p = ac.createStereoPanner();
        p.pan.value = panVal;
        node.connect(p);
        p.connect(target);
        return p;
      }
      node.connect(target);
      return null;
    }

    /* ---------- Polyphony Voice-Stealing (maxVoices = 14) ---------- */
    function pruneExpiredVoices(nowMs) {
      for (let i = activeVoices.length - 1; i >= 0; i--) {
        if (activeVoices[i].stopped || nowMs >= activeVoices[i].endsAtMs) {
          activeVoices.splice(i, 1);
        }
      }
    }

    function registerVoice(priority, durSec, stopFn, meta) {
      const nowMs = Date.now();
      pruneExpiredVoices(nowMs);

      while (activeVoices.length >= cfg.MAX_VOICES) {
        // Steal oldest lowest-priority voice
        let stealIdx = 0;
        for (let i = 1; i < activeVoices.length; i++) {
          const cand = activeVoices[i];
          const best = activeVoices[stealIdx];
          if (cand.priority < best.priority ||
              (cand.priority === best.priority && cand.startedAtMs < best.startedAtMs)) {
            stealIdx = i;
          }
        }
        const victim = activeVoices.splice(stealIdx, 1)[0];
        if (victim && !victim.stopped) {
          victim.stopped = true;
          stats.stolenVoices++;
          try { if (victim.stopFn) victim.stopFn(cfg.STEAL_FADE_SEC); } catch (e) {}
          if (victim.blockId !== null && activeVocals.get(victim.blockId) === victim) {
            activeVocals.delete(victim.blockId);
          }
        }
      }

      const handle = {
        id: nextVoiceId++,
        priority: priority || 0,
        startedAtMs: nowMs,
        endsAtMs: nowMs + Math.max(40, Math.ceil((durSec || 0.25) * 1000)),
        stopped: false,
        stopFn: stopFn || null,
        blockId: meta && meta.blockId !== undefined ? meta.blockId : null,
        category: meta && meta.category ? meta.category : null,
        stop(fadeSec) {
          if (this.stopped) return;
          this.stopped = true;
          try { if (this.stopFn) this.stopFn(fadeSec !== undefined ? fadeSec : cfg.STEAL_FADE_SEC); } catch (e) {}
          const idx = activeVoices.indexOf(this);
          if (idx >= 0) activeVoices.splice(idx, 1);
          if (this.blockId !== null && activeVocals.get(this.blockId) === this) {
            activeVocals.delete(this.blockId);
          }
        }
      };

      activeVoices.push(handle);
      return handle;
    }

    /* ---------- Low-Level Primitives (Jittered & Voice-Tracked) ---------- */
    function playTone(ac, opts) {
      if (!ac) return null;
      const now = ac.currentTime + (opts.delay || 0);
      const dur = Math.max(0.02, opts.dur || 0.14);
      const j = opts.noJitter ? 1 : jitterMult(cfg.PITCH_JITTER);
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = opts.type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, opts.freq * j), now);
      if (opts.slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo * j), now + dur);
      }
      const vol = Math.max(0.001, opts.vol || 0.2);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.22));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      osc.connect(g);
      connectToRoom(ac, g, opts.room || activeRoom, opts.worldX);
      osc.start(now);
      osc.stop(now + dur + 0.02);

      return registerVoice(opts.priority || 0, (opts.delay || 0) + dur + 0.02, (fadeSec) => {
        try {
          const t = ac.currentTime;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(Math.max(0.0008, g.gain.value), t);
          g.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
          osc.stop(t + fadeSec + 0.005);
        } catch (e) {}
      });
    }

    function playNoise(ac, opts) {
      if (!ac || !noiseBuffer) return null;
      const now = ac.currentTime + (opts.delay || 0);
      const dur = Math.max(0.02, opts.dur || 0.12);
      const j = opts.noJitter ? 1 : jitterMult(cfg.PITCH_JITTER);
      const src = ac.createBufferSource();
      src.buffer = noiseBuffer;
      const flt = ac.createBiquadFilter();
      flt.type = opts.filterType || 'bandpass';
      flt.frequency.setValueAtTime(clamp((opts.freq || 1000) * j, 60, 18000), now);
      if (opts.freqEnd) {
        flt.frequency.exponentialRampToValueAtTime(clamp(opts.freqEnd * j, 60, 18000), now + dur);
      }
      flt.Q.value = opts.q || 1.5;

      const g = ac.createGain();
      const vol = Math.max(0.001, opts.vol || 0.2);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(0.012, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      src.connect(flt);
      flt.connect(g);
      connectToRoom(ac, g, opts.room || activeRoom, opts.worldX);
      src.start(now, Math.random() * 0.45, dur + 0.03);

      return registerVoice(opts.priority || 0, (opts.delay || 0) + dur + 0.02, (fadeSec) => {
        try {
          const t = ac.currentTime;
          g.gain.cancelScheduledValues(t);
          g.gain.setValueAtTime(Math.max(0.0008, g.gain.value), t);
          g.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
          src.stop(t + fadeSec + 0.005);
        } catch (e) {}
      });
    }

    /* Subtle wet tissue / meat foley (used on faceless suppression & choke-cut splices) */
    function playWetMeatFoley(payload, scale) {
      const ac = ctx;
      const s = scale || 1.0;
      const k = clamp((payload.intensity || 1) * s, 0.2, 1.5);
      if (!ac) {
        registerVoice(0, 0.14, null, { blockId: null });
        return;
      }
      playNoise(ac, {
        dur: 0.11,
        freq: 740,
        freqEnd: 340,
        q: 1.6,
        vol: 0.16 * k,
        filterType: 'bandpass',
        room: payload.room,
        worldX: payload.worldX
      });
      playTone(ac, {
        freq: 210,
        slideTo: 85,
        dur: 0.08,
        type: 'sine',
        vol: 0.12 * k,
        room: payload.room,
        worldX: payload.worldX
      });
    }

    /* ---------- Vocal FX Chain (Trauma 15Hz Quiver + Bisected Mouth Grit) ---------- */
    function buildVocalOutputChain(ac, payload, baseGain) {
      const input = ac.createGain();
      let head = input;

      // Bisected mouth: ragged bandpass (1150Hz, Q 1.8) + soft waveshaper grit
      if (payload.isMouthBisected) {
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = cfg.BISECTED_BP_HZ * jitterMult(0.05);
        bp.Q.value = cfg.BISECTED_BP_Q;

        const shaper = typeof ac.createWaveShaper === 'function' ? ac.createWaveShaper() : null;
        if (shaper && gritCurve) {
          shaper.curve = gritCurve;
          shaper.oversample = 'none';
          head.connect(bp);
          bp.connect(shaper);
          head = shaper;
        } else {
          head.connect(bp);
          head = bp;
        }
      }

      const outGain = ac.createGain();
      outGain.gain.value = baseGain;
      head.connect(outGain);

      // Trauma > 0.6: real-time 15Hz gain-tremolo quiver LFO
      let lfo = null;
      if ((payload.traumaLevel || 0) > cfg.TRAUMA_QUIVER_THRESHOLD) {
        const depth = clamp(((payload.traumaLevel - cfg.TRAUMA_QUIVER_THRESHOLD) / 0.4) * 0.34 + 0.14, 0.14, 0.44);
        lfo = ac.createOscillator();
        const lfoGain = ac.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = cfg.TRAUMA_QUIVER_HZ * jitterMult(0.04);
        lfoGain.gain.value = baseGain * depth;
        lfo.connect(lfoGain);
        lfoGain.connect(outGain.gain);
        lfo.start(ac.currentTime);
      }

      connectToRoom(ac, outGain, payload.room || activeRoom, payload.worldX);
      return { input, outGain, lfo };
    }

    function pickSpriteClip(archetype, category) {
      if (!voiceBuffer || !voiceManifest) return null;
      const archMap = voiceManifest.archetypes || voiceManifest.voices || voiceManifest;
      const catMap = archMap && (archMap[archetype] || archMap.cute);
      const list = catMap && catMap[category];
      if (!Array.isArray(list) || !list.length) return null;

      const key = archetype + ':' + category;
      let idx = Math.floor(Math.random() * list.length);
      if (list.length > 1 && lastClipIndex.get(key) === idx) {
        idx = (idx + 1) % list.length;
      }
      lastClipIndex.set(key, idx);
      const clip = list[idx];
      if (!clip || typeof clip.start !== 'number' || typeof clip.duration !== 'number' || clip.duration <= 0) {
        return null;
      }
      return clip;
    }

    /* ---------- Dual-Formant (F1/F2) Procedural Vocal Tract Synthesizer ---------- */
    function synthDualFormantVocal(ac, category, payload, playbackRate, onDone) {
      const arch = ARCHETYPE_PROFILES[payload.voiceArchetype] || ARCHETYPE_PROFILES.cute;
      const spec = CATEGORY_FORMANTS[category] || CATEGORY_FORMANTS.DREAD;
      const now = ac.currentTime;
      const dur = clamp(spec.dur / Math.max(0.65, Math.min(1.5, playbackRate)), 0.14, 0.72);
      const intensity = clamp(payload.intensity || 1.0, 0.25, 1.5);
      const baseVol = spec.gain * intensity * (payload.isMouthBisected ? 1.35 : 1.0);

      const chain = buildVocalOutputChain(ac, payload, baseVol);

      // Glottal source (sawtooth) + optional breathiness noise
      const glottal = ac.createOscillator();
      glottal.type = arch.wave;
      const f0Scale = arch.f0Mult * playbackRate;
      glottal.frequency.setValueAtTime(clamp(spec.f0Start * f0Scale, 65, 1400), now);
      glottal.frequency.exponentialRampToValueAtTime(clamp(spec.f0End * f0Scale, 55, 1400), now + dur);

      // Vibrato / pitch wobble
      let vibOsc = null;
      if (spec.vibHz > 0 && spec.vibDepth > 0) {
        vibOsc = ac.createOscillator();
        const vibG = ac.createGain();
        vibOsc.type = 'sine';
        vibOsc.frequency.value = spec.vibHz * jitterMult(0.06);
        vibG.gain.value = spec.vibDepth * f0Scale;
        vibOsc.connect(vibG);
        vibG.connect(glottal.frequency);
        vibOsc.start(now);
        vibOsc.stop(now + dur + 0.04);
      }

      // Parallel F1 & F2 bandpass resonant vocal-tract formants
      const fScale = arch.formantMult * Math.pow(playbackRate, 0.42);
      const f1 = ac.createBiquadFilter();
      f1.type = 'bandpass';
      f1.Q.value = 5.2;
      f1.frequency.setValueAtTime(clamp(spec.f1[0] * fScale, 200, 1800), now);
      f1.frequency.exponentialRampToValueAtTime(clamp(spec.f1[1] * fScale, 180, 1800), now + dur);

      const f2 = ac.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.value = 7.0;
      f2.frequency.setValueAtTime(clamp(spec.f2[0] * fScale, 600, 4200), now);
      f2.frequency.exponentialRampToValueAtTime(clamp(spec.f2[1] * fScale, 550, 4200), now + dur);

      const f1Gain = ac.createGain();
      f1Gain.gain.value = 0.72;
      const f2Gain = ac.createGain();
      f2Gain.gain.value = 0.48;

      const env = ac.createGain();
      env.gain.setValueAtTime(0.001, now);
      env.gain.linearRampToValueAtTime(1.0, now + Math.min(0.025, dur * 0.16));
      env.gain.setValueAtTime(0.88, now + dur * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      glottal.connect(f1);
      glottal.connect(f2);
      f1.connect(f1Gain);
      f2.connect(f2Gain);
      f1Gain.connect(env);
      f2Gain.connect(env);

      // Breath / rasp aspiration noise routed through F2
      let breathSrc = null;
      const breathAmt = (arch.breath || 0.15) + (spec.extraBreath || 0);
      if (noiseBuffer && breathAmt > 0.05) {
        breathSrc = ac.createBufferSource();
        breathSrc.buffer = noiseBuffer;
        const bg = ac.createGain();
        bg.gain.value = clamp(breathAmt * 0.45, 0.04, 0.4);
        breathSrc.connect(bg);
        bg.connect(f2);
        breathSrc.start(now, Math.random() * 0.4, dur + 0.04);
      }

      env.connect(chain.input);
      glottal.start(now);
      glottal.stop(now + dur + 0.03);
      if (chain.lfo) chain.lfo.stop(now + dur + 0.04);

      glottal.onended = () => { if (onDone) onDone(); };

      return {
        durSec: dur,
        stopFn(fadeSec) {
          try {
            const t = ac.currentTime;
            const fd = Math.max(0.004, fadeSec || cfg.CHOKE_FADE_SEC);
            chain.outGain.gain.cancelScheduledValues(t);
            chain.outGain.gain.setValueAtTime(Math.max(0.0005, chain.outGain.gain.value), t);
            chain.outGain.gain.linearRampToValueAtTime(0.0001, t + fd);
            glottal.stop(t + fd + 0.005);
            if (vibOsc) vibOsc.stop(t + fd + 0.005);
            if (breathSrc) breathSrc.stop(t + fd + 0.005);
            if (chain.lfo) chain.lfo.stop(t + fd + 0.005);
          } catch (e) {}
        }
      };
    }

    /* ---------- Hybrid Vocal Player (Chatterbox Sprite -> Formant Fallback) ---------- */
    function playVocal(category, payload, eventName) {
      const p = payload || {};
      const blockId = p.blockId !== undefined ? p.blockId : null;

      // STRICT SPEECH SUPPRESSION when block has no mouth!
      if (p.hasMouth === false) {
        stats.suppressedFaceless++;
        playWetMeatFoley(p, 0.75);
        return { suppressed: true, reason: 'faceless' };
      }

      const nowMs = Date.now();
      const isInterruptive = p.interrupt === true ||
        (eventName && INTERRUPTING_VOCAL_EVENTS.has(eventName)) ||
        category === 'SEVERED_GASP' || category === 'CLEAVE_SCREAM' || category === 'SLAM_GRUNT';

      // Mid-Word Severance Choke-Cut check per blockId
      let chokeCutTriggered = false;
      if (blockId !== null && activeVocals.has(blockId)) {
        const prev = activeVocals.get(blockId);
        const stillPlaying = prev && !prev.stopped && nowMs < prev.endsAtMs;
        if (stillPlaying && isInterruptive) {
          prev.stop(cfg.CHOKE_FADE_SEC); // 12ms hard fade to 0
          stats.chokeCuts++;
          chokeCutTriggered = true;
          playWetMeatFoley(p, 1.0);
        } else if (stillPlaying) {
          prev.stop(cfg.STEAL_FADE_SEC);
        } else {
          activeVocals.delete(blockId);
        }
      }

      const rate = computePlaybackRate(p.blockMass);
      const priority = isInterruptive ? 2 : 1;
      const spec = CATEGORY_FORMANTS[category] || CATEGORY_FORMANTS.DREAD;

      let durSec = spec.dur / Math.max(0.65, rate);
      let stopFn = null;
      let usedMode = 'formant-fallback';

      if (ctx) {
        try {
          const clip = voiceMode === 'chatterbox-sprite'
            ? pickSpriteClip(p.voiceArchetype || 'cute', category) : null;

          if (clip && voiceBuffer) {
            usedMode = 'chatterbox-sprite';
            const src = ctx.createBufferSource();
            src.buffer = voiceBuffer;
            src.playbackRate.value = rate;
            durSec = clip.duration / rate;

            const vol = clamp((p.intensity || 1.0) * 0.78 * (p.isMouthBisected ? 1.28 : 1.0), 0.1, 1.15);
            const chain = buildVocalOutputChain(ctx, p, vol);
            src.connect(chain.input);

            const now = ctx.currentTime;
            src.start(now, clip.start, clip.duration);
            if (chain.lfo) chain.lfo.stop(now + durSec + 0.04);

            stopFn = (fadeSec) => {
              try {
                const t = ctx.currentTime;
                const fd = Math.max(0.004, fadeSec || cfg.CHOKE_FADE_SEC);
                chain.outGain.gain.cancelScheduledValues(t);
                chain.outGain.gain.setValueAtTime(Math.max(0.0005, chain.outGain.gain.value), t);
                chain.outGain.gain.linearRampToValueAtTime(0.0001, t + fd);
                src.stop(t + fd + 0.005);
                if (chain.lfo) chain.lfo.stop(t + fd + 0.005);
              } catch (e) {}
            };
          } else {
            const synth = synthDualFormantVocal(ctx, category, p, rate);
            durSec = synth.durSec;
            stopFn = synth.stopFn;
          }
        } catch (e) {
          // Minimal/headless WebAudio stub fallback: keep logical voice tracking active
        }
      }

      const handle = registerVoice(priority, durSec, stopFn, { blockId, category });
      if (blockId !== null) {
        activeVocals.set(blockId, handle);
      }
      stats.totalVocalsPlayed++;
      return { suppressed: false, chokeCut: chokeCutTriggered, mode: usedMode, rate, handle };
    }

    /* ---------- Continuous Loop Controllers (Squeeze & Mincer) ---------- */
    function stopSqueezeLoop() {
      if (!squeezeLoop) return;
      try { squeezeLoop.stop(0.04); } catch (e) {}
      squeezeLoop = null;
    }

    function handleSqueezeLoop(p) {
      if (p.stop === true || p.active === false) {
        stopSqueezeLoop();
        return;
      }
      const k = clamp(p.intensity !== undefined ? p.intensity : 0.5, 0, 1.5);
      if (!ctx) {
        if (!squeezeLoop) squeezeLoop = registerVoice(1, 3.0, null, { blockId: p.blockId });
        return;
      }
      if (!squeezeLoop || squeezeLoop.stopped) {
        const now = ctx.currentTime;
        const squelch = ctx.createBufferSource();
        squelch.buffer = noiseBuffer;
        squelch.loop = true;
        const sqFlt = ctx.createBiquadFilter();
        sqFlt.type = 'bandpass';
        sqFlt.frequency.value = 680 + k * 520;
        sqFlt.Q.value = 3.2;
        const sqGain = ctx.createGain();
        sqGain.gain.setValueAtTime(0.001, now);
        sqGain.gain.linearRampToValueAtTime(0.08 + k * 0.06, now + 0.06);
        squelch.connect(sqFlt);
        sqFlt.connect(sqGain);
        connectToRoom(ctx, sqGain, p.room, p.worldX);
        squelch.start(now);

        let osc = null;
        let oscGain = null;
        if (p.hasMouth !== false) {
          osc = ctx.createOscillator();
          osc.type = (p.traumaLevel || 0) >= 0.86 ? 'sine' : 'triangle';
          const rate = computePlaybackRate(p.blockMass, 0);
          osc.frequency.setValueAtTime(310 * rate, now);
          oscGain = ctx.createGain();
          oscGain.gain.setValueAtTime(0.001, now);
          oscGain.gain.linearRampToValueAtTime(0.09 + k * 0.05, now + 0.07);
          osc.connect(oscGain);
          connectToRoom(ctx, oscGain, p.room, p.worldX);
          osc.start(now);
        } else {
          stats.suppressedFaceless++;
        }

        const handle = registerVoice(1, 8.0, (fadeSec) => {
          try {
            const t = ctx.currentTime;
            const fd = Math.max(0.01, fadeSec || 0.04);
            sqGain.gain.setTargetAtTime(0.0005, t, fd * 0.5);
            squelch.stop(t + fd + 0.02);
            if (osc && oscGain) {
              oscGain.gain.setTargetAtTime(0.0005, t, fd * 0.5);
              osc.stop(t + fd + 0.02);
            }
          } catch (e) {}
        }, { blockId: p.blockId });
        handle._sqFlt = sqFlt;
        handle._sqGain = sqGain;
        handle._osc = osc;
        handle._oscGain = oscGain;
        squeezeLoop = handle;
      } else {
        try {
          const t = ctx.currentTime;
          const rate = computePlaybackRate(p.blockMass, 0);
          squeezeLoop.endsAtMs = Date.now() + 2500;
          if (squeezeLoop._sqFlt) {
            squeezeLoop._sqFlt.frequency.setTargetAtTime(640 + k * 760, t, 0.03);
          }
          if (squeezeLoop._osc) {
            const trem = (p.traumaLevel || 0) > cfg.TRAUMA_QUIVER_THRESHOLD ? Math.sin(t * 94) * 24 : Math.sin(t * 26) * 10;
            squeezeLoop._osc.frequency.setTargetAtTime((300 + k * 360) * rate + trem, t, 0.03);
          }
        } catch (e) {}
      }
    }

    function stopMincerLoop() {
      if (!mincerLoop) return;
      try { mincerLoop.stop(0.05); } catch (e) {}
      mincerLoop = null;
    }

    function handleMincerLoop(p) {
      if (p.stop === true || p.active === false) {
        stopMincerLoop();
        return;
      }
      const k = clamp(p.intensity || 1.0, 0.3, 1.6);
      const rpm = clamp(p.rpm || 1.0, 0.5, 2.5);
      if (!ctx) {
        registerVoice(0, 0.28, null);
        return;
      }
      // Cast-iron rhythmic chug + wet extrusion squelch pulse
      playTone(ctx, {
        freq: 76 * rpm,
        slideTo: 54 * rpm,
        dur: 0.22,
        type: 'sawtooth',
        vol: 0.19 * k,
        room: p.room,
        worldX: p.worldX
      });
      playNoise(ctx, {
        dur: 0.20,
        freq: 580 * rpm,
        freqEnd: 920 * rpm,
        q: 2.1,
        vol: 0.17 * k,
        filterType: 'bandpass',
        delay: 0.02,
        room: p.room,
        worldX: p.worldX
      });
    }

    /* ---------- Layered Organic Meat, Skin & Tool Foley (All 19 Events) ---------- */
    function handleEvent(eventName, payload) {
      stats.totalEventsHandled++;
      const p = payload || {};
      const k = clamp(p.intensity !== undefined ? p.intensity : 1.0, 0.15, 2.0);
      const room = p.room || activeRoom;

      // 6 Vocal events -> Hybrid Chatterbox / Dual-Formant Mutator
      if (VOCAL_EVENT_TO_CATEGORY[eventName]) {
        return playVocal(VOCAL_EVENT_TO_CATEGORY[eventName], p, eventName);
      }

      // Loop events
      if (eventName === 'BLOCK_SQUEEZE_LOOP') {
        handleSqueezeLoop(p);
        return;
      }
      if (eventName === 'MINCER_CHURN_LOOP') {
        handleMincerLoop(p);
        return;
      }

      // Headless safe tracking for foley when no WebAudio context exists
      if (!ctx) {
        registerVoice(0, 0.18, null, { blockId: p.blockId });
        return;
      }

      switch (eventName) {
        case 'SCISSOR_TENSION': {
          // Taut FM skin-tenting creak rising with intensity
          const now = ctx.currentTime;
          const dur = 0.14;
          const carrier = ctx.createOscillator();
          const mod = ctx.createOscillator();
          const modG = ctx.createGain();
          const outG = ctx.createGain();
          const j = jitterMult(cfg.PITCH_JITTER);
          carrier.type = 'triangle';
          carrier.frequency.setValueAtTime((135 + k * 95) * j, now);
          carrier.frequency.exponentialRampToValueAtTime((195 + k * 140) * j, now + dur);
          mod.type = 'sine';
          mod.frequency.value = (24 + k * 28) * j;
          modG.gain.value = 38 + k * 46;
          outG.gain.setValueAtTime(0.001, now);
          outG.gain.linearRampToValueAtTime(0.14 * k, now + 0.02);
          outG.gain.exponentialRampToValueAtTime(0.0008, now + dur);
          mod.connect(modG);
          modG.connect(carrier.frequency);
          carrier.connect(outG);
          connectToRoom(ctx, outG, room, p.worldX);
          mod.start(now);
          carrier.start(now);
          mod.stop(now + dur + 0.02);
          carrier.stop(now + dur + 0.02);
          registerVoice(0, dur + 0.02, (fd) => {
            try {
              const t = ctx.currentTime;
              outG.gain.setTargetAtTime(0.0005, t, fd);
              carrier.stop(t + fd + 0.01);
              mod.stop(t + fd + 0.01);
            } catch (e) {}
          });
          break;
        }

        case 'SCISSOR_SNIP': {
          // Metallic inharmonic scissor shear (paired high-Q partials + snappy click)
          const partials = [2340, 3710, 5290];
          for (let i = 0; i < partials.length; i++) {
            playTone(ctx, {
              freq: partials[i],
              slideTo: partials[i] * 0.86,
              dur: 0.055 + i * 0.012,
              type: 'triangle',
              vol: (0.09 - i * 0.02) * k,
              room,
              worldX: p.worldX
            });
          }
          playNoise(ctx, {
            dur: 0.075,
            freq: 3200,
            freqEnd: 1600,
            q: 4.0,
            vol: 0.24 * k,
            filterType: 'bandpass',
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'SKIN_RIP': {
          // Multi-band granular wet tissue tearing bursts
          const bands = [540, 1180, 1950, 820];
          for (let i = 0; i < bands.length; i++) {
            playNoise(ctx, {
              dur: 0.065,
              freq: bands[i],
              freqEnd: bands[i] * 0.65,
              q: 2.2,
              vol: 0.16 * k,
              filterType: 'bandpass',
              delay: i * 0.032,
              room,
              worldX: p.worldX
            });
          }
          break;
        }

        case 'SINEW_SNAP': {
          // Elastic pitch-flick twip (900Hz -> 240Hz) + tiny wet flick
          playTone(ctx, {
            freq: 900,
            slideTo: 240,
            dur: 0.075,
            type: 'triangle',
            vol: 0.22 * k,
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.045,
            freq: 1750,
            freqEnd: 680,
            q: 2.8,
            vol: 0.14 * k,
            filterType: 'bandpass',
            delay: 0.01,
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'AXE_WHOOSH': {
          // Swept bandpass air-blade whoosh
          playNoise(ctx, {
            dur: 0.19,
            freq: 340,
            freqEnd: 1480,
            q: 1.9,
            vol: 0.24 * k,
            filterType: 'bandpass',
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.12,
            freq: 1480,
            freqEnd: 390,
            q: 1.6,
            vol: 0.16 * k,
            filterType: 'bandpass',
            delay: 0.08,
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'AXE_CLEAVE_IMPACT': {
          // Sub-bass butcher-block THUD (140Hz -> 38Hz) + wood/bone crack + wet crunch
          playTone(ctx, {
            freq: 140,
            slideTo: 38,
            dur: 0.24,
            type: 'sine',
            vol: 0.44 * k,
            priority: 2,
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.06,
            freq: 2200,
            freqEnd: 780,
            q: 2.4,
            vol: 0.28 * k,
            filterType: 'bandpass',
            priority: 1,
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.16,
            freq: 640,
            freqEnd: 240,
            q: 1.2,
            vol: 0.30 * k,
            filterType: 'lowpass',
            delay: 0.015,
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'BLOCK_SLAM': {
          // Visceral wet SMACK + sub-thud
          playTone(ctx, {
            freq: 145,
            slideTo: 46,
            dur: 0.19,
            type: 'sine',
            vol: 0.40 * k,
            priority: 1,
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.12,
            freq: 980,
            freqEnd: 420,
            q: 1.4,
            vol: 0.32 * k,
            filterType: 'bandpass',
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'VISCERA_SPLAT': {
          // Velocity/intensity-scaled wet splat/drip
          playTone(ctx, {
            freq: 520 + k * 240,
            slideTo: 180,
            dur: 0.07,
            type: 'sine',
            vol: 0.14 * k,
            room,
            worldX: p.worldX
          });
          playNoise(ctx, {
            dur: 0.09,
            freq: 1100 + k * 600,
            freqEnd: 460,
            q: 2.0,
            vol: 0.18 * k,
            filterType: 'bandpass',
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'GRID_PLOP': {
          // Soft rubbery settle plop
          playTone(ctx, {
            freq: 220,
            slideTo: 390,
            dur: 0.055,
            type: 'sine',
            vol: 0.22 * k,
            room,
            worldX: p.worldX
          });
          playTone(ctx, {
            freq: 370,
            slideTo: 175,
            dur: 0.09,
            type: 'triangle',
            vol: 0.16 * k,
            delay: 0.04,
            room,
            worldX: p.worldX
          });
          break;
        }

        case 'UI_CLICK': {
          // Crisp tactile click
          playTone(ctx, {
            freq: 1850,
            slideTo: 640,
            dur: 0.026,
            type: 'triangle',
            vol: 0.16 * k,
            room: 'ui'
          });
          break;
        }

        case 'UI_INVALID': {
          // Muted double wood-clack
          playTone(ctx, { freq: 215, slideTo: 155, dur: 0.06, type: 'square', vol: 0.12 * k, room: 'ui' });
          playTone(ctx, { freq: 170, slideTo: 120, dur: 0.07, type: 'square', vol: 0.13 * k, delay: 0.075, room: 'ui' });
          break;
        }

        default:
          break;
      }
    }

    function getVoiceStats() {
      pruneExpiredVoices(Date.now());
      return {
        mode: voiceMode,
        chokeCuts: stats.chokeCuts,
        suppressedFaceless: stats.suppressedFaceless,
        stolenVoices: stats.stolenVoices,
        activeVoices: activeVoices.length,
        maxVoices: cfg.MAX_VOICES,
        totalVocalsPlayed: stats.totalVocalsPlayed,
        totalEventsHandled: stats.totalEventsHandled,
        loadedClips
      };
    }

    function stopLoops() {
      stopSqueezeLoop();
      stopMincerLoop();
    }

    function dispose() {
      stopLoops();
      for (let i = activeVoices.length - 1; i >= 0; i--) {
        activeVoices[i].stop(0.005);
      }
      activeVoices.length = 0;
      activeVocals.clear();
      for (let i = 0; i < unsubscribers.length; i++) {
        try { unsubscribers[i](); } catch (e) {}
      }
      unsubscribers.length = 0;
    }

    // Subscribe to ALL 19 AudioBus events automatically
    if (bus && typeof bus.on === 'function') {
      const evNames = (P2 && P2.AUDIO_EVENTS) ? Object.values(P2.AUDIO_EVENTS) : FALLBACK_EVENTS;
      for (let i = 0; i < evNames.length; i++) {
        const name = evNames[i];
        unsubscribers.push(bus.on(name, (normPayload, ev) => handleEvent(ev || name, normPayload)));
      }
    }

    return {
      CONFIG: cfg,
      unlock,
      loadVoiceBank,
      setActiveRoom,
      getBusState,
      computePlaybackRate,
      getVoiceStats,
      playVocal,
      handleEvent,
      stopLoops,
      dispose
    };
  }

  const AudioEngineP2 = {
    CONFIG,
    VOCAL_EVENT_TO_CATEGORY,
    INTERRUPTING_VOCAL_EVENTS,
    computePlaybackRate,
    createAudioEngine
  };

  BEM.AudioEngineP2 = AudioEngineP2;
  if (typeof module !== 'undefined' && module.exports) module.exports = AudioEngineP2;
})(typeof window !== 'undefined' ? window : globalThis);
