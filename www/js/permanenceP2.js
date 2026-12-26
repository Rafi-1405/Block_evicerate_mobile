/* Block Eviscerate Mobile — Phase 2 Permanence & Headless Continuity (Module 2A)
 * Zero-reset cross-scene state helpers, entity schema normalization, Chroma-Juice
 * tool blade grime tracking, room transfer with Puzzle Tray contamination, and
 * headless off-screen Kitchen/Puzzle continuity tick with typed AudioBus events.
 *
 * Offline Android WebView safe (classic IIFE + CommonJS export, zero CDN/network fetches).
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    WET_DECAY_SEC: 12.0,
    TRAY_STAIN_MIN_WETNESS: 0.25,
    TRAY_STAIN_BASE_RADIUS: 0.28,
    TRAY_STAIN_WET_RADIUS: 0.14,
    MINCER_BASE_RPM: 180,
    MINCER_PROGRESS_RPM: 140,
    WEEP_SPLAT_MIN_INTENSITY: 0.28,
    WEEP_SPLAT_MAX_INTENSITY: 0.45,
    DISSOC_MIN_TRAUMA: 0.86,
    DISSOC_INITIAL_CD: 0.9,
    DISSOC_INTERVAL_MIN: 3.4,
    DISSOC_INTERVAL_MAX: 5.8,
    TREMOR_MIN_TRAUMA: 0.26,
    TREMOR_BASE_RAD_S: 14.0,
    TREMOR_TRAUMA_RAD_S: 26.0,
    TWITCH_INTERVAL_MAX: 2.8,
    TWITCH_INTERVAL_MIN: 0.65,
    TWITCH_DECAY_RATE: 5.5,
    MAX_DT: 0.08
  };

  const ROOM_LISTS = [
    ['puzzlePieces', 'puzzle'],
    ['kitchenPieces', 'kitchen'],
    ['containerItems', 'container'],
    ['bowlItems', 'bowl']
  ];

  function getDeps(store, opts) {
    const o = opts || {};
    const cfg = o.config || (store && store._p2Config) || BEM.CONFIG || {};
    const contract = o.contract || (store && store._p2Contract) || BEM.Phase2Contract || null;
    const worldStore = o.worldStore || (store && store._p2WorldStore) || BEM.WorldStore || null;
    const audioBus = o.audioBus || (store && store._p2AudioBus) || BEM.AudioBus || global.AudioBus || null;
    const wetDecaySec = (contract && contract.TUNABLES && contract.TUNABLES.WET_DECAY_SEC)
      || (cfg.DEFORM && cfg.DEFORM.wetnessInitialSec)
      || CONFIG.WET_DECAY_SEC;
    return { cfg, contract, worldStore, audioBus, wetDecaySec };
  }

  function resolvePieceColorHex(pieceOrIdx, colorHex, cfg) {
    if (typeof colorHex === 'string' && colorHex.length >= 4) return colorHex;
    const pal = (cfg && cfg.PALETTE) || ['#ff9632'];
    if (pieceOrIdx && typeof pieceOrIdx === 'object') {
      if (typeof pieceOrIdx.colorHex === 'string' && pieceOrIdx.colorHex.length >= 4) {
        return pieceOrIdx.colorHex;
      }
      const idx = pieceOrIdx.colorIdx !== undefined ? pieceOrIdx.colorIdx : 0;
      return pal[((idx | 0) % pal.length + pal.length) % pal.length];
    }
    const idx = typeof pieceOrIdx === 'number' ? pieceOrIdx : 0;
    return pal[((idx | 0) % pal.length + pal.length) % pal.length];
  }

  function deriveGrimeColor(baseHex, worldStore) {
    if (worldStore && typeof worldStore.deriveChromaJuice === 'function') {
      return worldStore.deriveChromaJuice(baseHex);
    }
    return { base: baseHex, juiceHex: baseHex, brightHex: baseHex, bruiseHex: baseHex };
  }

  function computeWetnessRatio(wetnessTimer, wetDecaySec) {
    const t = typeof wetnessTimer === 'number' ? wetnessTimer : 0;
    if (t <= 0) return 0;
    return Math.max(0, Math.min(1, t / Math.max(0.1, wetDecaySec)));
  }

  function getPieceWorldX(piece, room, cfg) {
    if (piece && piece.body && typeof piece.body.x === 'number') return piece.body.x;
    if (piece && typeof piece.wx === 'number') return piece.wx;
    if (room === 'kitchen') return (cfg && cfg.STATIONS && cfg.STATIONS.kitchenX) || 13.5;
    if (room === 'bowl') return (cfg && cfg.STATIONS && cfg.STATIONS.bowlX) || 25.5;
    return 0;
  }

  function normalizeEntity(piece, roomLocation, deps) {
    if (!piece || typeof piece !== 'object') return piece;
    if (deps.contract && typeof deps.contract.syncEntitySchema === 'function') {
      deps.contract.syncEntitySchema(piece, roomLocation ? { roomLocation } : {});
    } else if (roomLocation) {
      piece.roomLocation = roomLocation;
    }
    piece.uWetness = computeWetnessRatio(piece.wetnessTimer, deps.wetDecaySec);
    return piece;
  }

  function buildAudioPayload(piece, room, overrides, deps) {
    const base = {
      blockId: piece ? piece.id : null,
      room,
      intensity: 1.0,
      blockMass: piece && typeof piece.blockMass === 'number' ? piece.blockMass : 1.0,
      traumaLevel: piece && typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0.0,
      hasMouth: piece && piece.hasMouth !== undefined ? !!piece.hasMouth : true,
      isMouthBisected: !!(piece && piece.isMouthBisected),
      voiceArchetype: (piece && piece.voiceArchetype)
        || (deps.contract && typeof deps.contract.pickVoiceArchetype === 'function'
          ? deps.contract.pickVoiceArchetype(piece)
          : 'cute'),
      worldX: getPieceWorldX(piece, room, deps.cfg)
    };
    return Object.assign(base, overrides || {});
  }

  function emitAudio(audioBus, eventName, payload) {
    if (!audioBus || typeof audioBus.emit !== 'function') return null;
    return audioBus.emit(eventName, payload);
  }

  /* ---------- 1. Enhance WorldStateStore with Phase 2 Persistence Helpers ---------- */
  function enhanceWorldStore(store, opts) {
    if (!store || typeof store !== 'object') return store;

    const deps = getDeps(store, opts);
    store._p2Config = deps.cfg;
    store._p2Contract = deps.contract;
    store._p2WorldStore = deps.worldStore;
    store._p2AudioBus = deps.audioBus;
    store._p2Enhanced = true;

    if (store.bladeGrimeColor === undefined) {
      store.bladeGrimeColor = null;
    }
    if (!store.toolGrime || typeof store.toolGrime !== 'object') {
      store.toolGrime = {};
    }

    // Wrap Phase 1 setToolGrime once so legacy calls keep store.bladeGrimeColor updated
    if (typeof store.setToolGrime === 'function' && !store._p2OrigSetToolGrime) {
      store._p2OrigSetToolGrime = store.setToolGrime.bind(store);
      store.setToolGrime = function (toolId, colorIdx, colorHex) {
        store._p2OrigSetToolGrime(toolId, colorIdx, colorHex);
        const entry = store.toolGrime[toolId];
        if (entry && entry.juiceHex) {
          entry.bladeGrimeColor = entry.juiceHex;
          store.bladeGrimeColor = entry.juiceHex;
        }
      };
    }

    // Wrap Phase 1 enqueueGrinderJob once to carry voice/mass metadata onto grinder jobs
    if (typeof store.enqueueGrinderJob === 'function' && !store._p2OrigEnqueueGrinderJob) {
      store._p2OrigEnqueueGrinderJob = store.enqueueGrinderJob.bind(store);
      store.enqueueGrinderJob = function (pieceSpec) {
        const spec = pieceSpec || {};
        const job = store._p2OrigEnqueueGrinderJob(spec);
        if (job) {
          const d = getDeps(store);
          job.blockId = spec.id !== undefined ? spec.id : (spec.blockId !== undefined ? spec.blockId : null);
          job.blockMass = typeof spec.blockMass === 'number' ? spec.blockMass : 1.15;
          job.hasMouth = spec.hasMouth !== undefined ? !!spec.hasMouth : true;
          job.isMouthBisected = !!spec.isMouthBisected;
          job.voiceArchetype = spec.voiceArchetype
            || (d.contract && typeof d.contract.pickVoiceArchetype === 'function'
              ? d.contract.pickVoiceArchetype(spec)
              : 'cute');
        }
        return job;
      };
    }

    store.normalizePiece = function (piece, roomLocation) {
      return normalizeEntity(piece, roomLocation, getDeps(store));
    };

    store.normalizeAllEntities = function () {
      const d = getDeps(store);
      let count = 0;
      for (let r = 0; r < ROOM_LISTS.length; r++) {
        const listName = ROOM_LISTS[r][0];
        const roomLoc = ROOM_LISTS[r][1];
        const list = store[listName];
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          normalizeEntity(list[i], roomLoc, d);
          count++;
        }
      }
      return count;
    };

    /* Coat a tool blade strictly with Chroma-Juice derived from block HSL color */
    store.coatToolBlade = function (toolId, pieceOrColorIdx, colorHex) {
      if (!toolId) return null;
      const d = getDeps(store);
      const isObj = pieceOrColorIdx && typeof pieceOrColorIdx === 'object';
      const colorIdx = isObj
        ? (pieceOrColorIdx.colorIdx !== undefined ? pieceOrColorIdx.colorIdx : 0)
        : (typeof pieceOrColorIdx === 'number' ? pieceOrColorIdx : 0);
      const baseHex = resolvePieceColorHex(pieceOrColorIdx, colorHex, d.cfg);
      const cj = deriveGrimeColor(baseHex, d.worldStore);

      if (typeof store._p2OrigSetToolGrime === 'function') {
        store._p2OrigSetToolGrime(toolId, colorIdx, baseHex);
      }
      const entry = Object.assign({}, store.toolGrime[toolId] || {}, {
        toolId,
        colorIdx,
        colorHex: baseHex,
        juiceHex: cj.juiceHex,
        brightHex: cj.brightHex,
        bruiseHex: cj.bruiseHex,
        bladeGrimeColor: cj.juiceHex,
        level: 1.0,
        updatedAt: store.time || 0
      });
      store.toolGrime[toolId] = entry;
      store.bladeGrimeColor = cj.juiceHex;
      if (isObj) {
        pieceOrColorIdx.bladeGrimeColor = cj.juiceHex;
      }
      return entry;
    };

    store.getToolBladeGrime = function (toolId) {
      const id = toolId || store.activeTool;
      if (!id) return null;
      return store.toolGrime[id] || null;
    };

    /* Transfer a piece between rooms with zero-reset preservation + Puzzle Tray staining */
    store.transferPieceRoom = function (piece, targetRoom, worldX, worldZ) {
      if (!piece || typeof piece !== 'object') return null;
      const d = getDeps(store);
      const fromRoom = piece.roomLocation || null;

      // Capture mutable trauma/deformation references to guarantee zero-reset preservation
      const preservedDentOffsets = piece.dentOffsets;
      const preservedFfdCage = piece.ffdCage;
      const preservedFaceRig = piece.faceRig;
      const preservedTrauma = typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0;
      const preservedWetness = typeof piece.wetnessTimer === 'number' ? piece.wetnessTimer : 0;
      const preservedGrime = piece.bladeGrimeColor;

      piece.roomLocation = targetRoom;
      if (typeof worldX === 'number') {
        piece.wx = worldX;
        if (piece.body && targetRoom === 'kitchen') piece.body.x = worldX;
      }
      if (typeof worldZ === 'number') {
        piece.wz = worldZ;
        if (piece.body && targetRoom === 'kitchen') piece.body.z = worldZ;
      }

      normalizeEntity(piece, targetRoom, d);

      // Restore exact preserved state
      if (preservedDentOffsets !== undefined) piece.dentOffsets = preservedDentOffsets;
      if (preservedFfdCage !== undefined) piece.ffdCage = preservedFfdCage;
      if (preservedFaceRig !== undefined) piece.faceRig = preservedFaceRig;
      piece.traumaLevel = preservedTrauma;
      piece.wetnessTimer = preservedWetness;
      if (preservedGrime !== undefined) piece.bladeGrimeColor = preservedGrime;
      piece.uWetness = computeWetnessRatio(piece.wetnessTimer, d.wetDecaySec);

      let stain = null;
      const wetnessRatio = piece.uWetness;
      if (targetRoom === 'puzzle' && (piece.wetnessTimer || 0) > CONFIG.TRAY_STAIN_MIN_WETNESS) {
        const sx = typeof worldX === 'number' ? worldX : (typeof piece.wx === 'number' ? piece.wx : 0);
        const sz = typeof worldZ === 'number' ? worldZ : (typeof piece.wz === 'number' ? piece.wz : 0);
        const colHex = resolvePieceColorHex(piece, null, d.cfg);
        const radius = CONFIG.TRAY_STAIN_BASE_RADIUS + CONFIG.TRAY_STAIN_WET_RADIUS * wetnessRatio;
        if (typeof store.addTrayStain === 'function') {
          stain = store.addTrayStain(sx, sz, colHex, radius, Math.max(0.15, wetnessRatio));
        }
        emitAudio(
          d.audioBus,
          'VISCERA_SPLAT',
          buildAudioPayload(piece, 'puzzle', {
            intensity: Math.max(CONFIG.WEEP_SPLAT_MIN_INTENSITY, Math.min(0.65, 0.26 + 0.34 * wetnessRatio)),
            worldX: sx,
            stainId: stain ? stain.id : null
          }, d)
        );
      }

      return {
        piece,
        fromRoom,
        toRoom: targetRoom,
        stain,
        wetnessRatio
      };
    };

    /* Deterministic cross-scene snapshot for persistence audits & save inspection */
    store.exportSnapshot = function () {
      const d = getDeps(store);
      store.normalizeAllEntities();
      const entities = [];
      for (let r = 0; r < ROOM_LISTS.length; r++) {
        const list = store[ROOM_LISTS[r][0]];
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          entities.push({
            id: p.id,
            roomLocation: p.roomLocation,
            colorIdx: p.colorIdx || 0,
            traumaLevel: p.traumaLevel || 0,
            wetnessTimer: p.wetnessTimer || 0,
            uWetness: p.uWetness || 0,
            hasMouth: !!p.hasMouth,
            isMouthBisected: !!p.isMouthBisected,
            voiceArchetype: p.voiceArchetype || 'cute',
            blockMass: p.blockMass || 1.0,
            bladeGrimeColor: p.bladeGrimeColor || null,
            dentCount: Array.isArray(p.dentOffsets) ? p.dentOffsets.length : 0,
            hasFfdCage: !!p.ffdCage
          });
        }
      }
      const toolGrimeCopy = {};
      const toolKeys = Object.keys(store.toolGrime || {});
      for (let i = 0; i < toolKeys.length; i++) {
        const k = toolKeys[i];
        toolGrimeCopy[k] = Object.assign({}, store.toolGrime[k]);
      }
      return {
        version: (d.contract && d.contract.VERSION) || '2.0.0',
        time: store.time || 0,
        activeStation: store.activeStation || 'puzzle',
        activeTool: store.activeTool || 'hand',
        bladeGrimeColor: store.bladeGrimeColor || null,
        toolGrime: toolGrimeCopy,
        counts: {
          puzzlePieces: (store.puzzlePieces || []).length,
          kitchenPieces: (store.kitchenPieces || []).length,
          containerItems: (store.containerItems || []).length,
          bowlItems: (store.bowlItems || []).length,
          kitchenPuddles: (store.kitchenPuddles || []).length,
          trayStains: (store.trayStains || []).length,
          ribbons: store.grinder && Array.isArray(store.grinder.ribbons) ? store.grinder.ribbons.length : 0
        },
        grinder: store.grinder ? {
          active: !!store.grinder.activeJob,
          activeJobId: store.grinder.activeJob ? store.grinder.activeJob.id : null,
          progress: store.grinder.activeJob ? store.grinder.activeJob.progress : 0,
          queueLength: store.grinder.queue ? store.grinder.queue.length : 0,
          totalGround: store.grinder.totalGround || 0,
          augerAngle: store.grinder.augerAngle || 0
        } : null,
        entities,
        stats: Object.assign({}, store.stats || {})
      };
    };

    /* Audit schema compliance & cross-room continuity invariants */
    store.getContinuityReport = function () {
      const d = getDeps(store);
      const requiredFields = (d.contract && Array.isArray(d.contract.ENTITY_FIELDS))
        ? d.contract.ENTITY_FIELDS.concat(['blockMass', 'uWetness'])
        : ['id', 'polygon', 'faceOrigin', 'faceBounds', 'hasMouth', 'isMouthBisected', 'wetnessTimer', 'dentOffsets', 'ffdCage', 'traumaLevel', 'roomLocation', 'bladeGrimeColor', 'voiceArchetype', 'blockMass', 'uWetness'];

      const missingFields = [];
      let totalEntities = 0;
      let wetPieces = 0;
      let traumatizedPieces = 0;
      let dissociatedPieces = 0;
      const T = (d.cfg && d.cfg.TRAUMA) || { traumatizedMin: 0.56, dissociatedMin: CONFIG.DISSOC_MIN_TRAUMA };

      for (let r = 0; r < ROOM_LISTS.length; r++) {
        const list = store[ROOM_LISTS[r][0]];
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          totalEntities++;
          const missing = [];
          for (let f = 0; f < requiredFields.length; f++) {
            if (p[requiredFields[f]] === undefined) missing.push(requiredFields[f]);
          }
          if (missing.length) missingFields.push({ id: p.id, missing });
          if ((p.wetnessTimer || 0) > 0) wetPieces++;
          if ((p.traumaLevel || 0) >= T.traumatizedMin) traumatizedPieces++;
          if ((p.traumaLevel || 0) >= T.dissociatedMin) dissociatedPieces++;
        }
      }

      return {
        schemaCompliant: missingFields.length === 0,
        totalEntities,
        missingFields,
        activeStation: store.activeStation || 'puzzle',
        grinderRunning: !!(store.grinder && store.grinder.activeJob),
        grinderQueue: store.grinder && store.grinder.queue ? store.grinder.queue.length : 0,
        totalGround: store.grinder ? (store.grinder.totalGround || 0) : 0,
        bladeGrimeColor: store.bladeGrimeColor || null,
        coatedTools: Object.keys(store.toolGrime || {}),
        wetPieces,
        traumatizedPieces,
        dissociatedPieces,
        puddleCount: (store.kitchenPuddles || []).length,
        trayStainCount: (store.trayStains || []).length
      };
    };

    store.stepHeadlessContinuity = function (dt, hooks) {
      return stepHeadlessContinuity(store, dt, hooks);
    };

    store.normalizeAllEntities();
    return store;
  }

  /* ---------- 2. Headless Cross-Scene Continuity Runner ---------- */
  function stepPieceTraumaTimers(piece, sdt, isKitchen, deps, hooks) {
    const T = (deps.cfg && deps.cfg.TRAUMA) || { rattledMin: CONFIG.TREMOR_MIN_TRAUMA, dissociatedMin: CONFIG.DISSOC_MIN_TRAUMA };
    const trauma = typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0;

    // Update continuous micro-tremor phase & dying nerve twitch timers off-screen
    if (trauma >= T.rattledMin) {
      const rate = CONFIG.TREMOR_BASE_RAD_S + trauma * CONFIG.TREMOR_TRAUMA_RAD_S;
      piece._tremorPhase = ((piece._tremorPhase || 0) + sdt * rate) % (Math.PI * 2);

      if (!piece._nerveTwitch || typeof piece._nerveTwitch !== 'object') {
        const seedOffset = ((piece.id || 1) * 0.43) % 1;
        piece._nerveTwitch = {
          phase: 0,
          timer: CONFIG.TWITCH_INTERVAL_MIN + seedOffset * (CONFIG.TWITCH_INTERVAL_MAX - CONFIG.TWITCH_INTERVAL_MIN),
          intensity: 0,
          active: false
        };
      }
      const nt = piece._nerveTwitch;
      nt.phase = (nt.phase + sdt * (9.0 + trauma * 16.0)) % (Math.PI * 2);
      nt.timer -= sdt;
      if (nt.timer <= 0) {
        const span = CONFIG.TWITCH_INTERVAL_MAX - CONFIG.TWITCH_INTERVAL_MIN;
        const frac = Math.max(0, 1 - trauma);
        const jitter = ((piece.id || 1) * 0.618 + nt.phase * 0.13) % 1;
        nt.timer = CONFIG.TWITCH_INTERVAL_MIN + span * (0.35 * frac + 0.65 * jitter * frac);
        nt.intensity = Math.min(1.0, 0.35 + trauma * 0.65);
        nt.active = true;
      } else if (nt.intensity > 0) {
        nt.intensity = Math.max(0, nt.intensity - sdt * CONFIG.TWITCH_DECAY_RATE);
        nt.active = nt.intensity > 0.02;
      }
    } else if (piece._nerveTwitch && typeof piece._nerveTwitch === 'object') {
      piece._nerveTwitch.intensity = 0;
      piece._nerveTwitch.active = false;
    }

    // Periodic VOCAL_DISSOCIATED emission on BOTH Kitchen and Puzzle rooms
    if (trauma >= T.dissociatedMin && !piece.inContainer && !piece.gone) {
      if (typeof piece._dissocCd !== 'number') {
        const stagger = (((piece.id || 0) * 0.37) % 1) * 0.8;
        piece._dissocCd = CONFIG.DISSOC_INITIAL_CD + stagger;
      }
      piece._dissocCd -= sdt;
      if (piece._dissocCd <= 0) {
        const jitter = (((piece.id || 1) * 0.618 + (piece._tremorPhase || 0) * 0.17) % 1);
        piece._dissocCd = CONFIG.DISSOC_INTERVAL_MIN + jitter * (CONFIG.DISSOC_INTERVAL_MAX - CONFIG.DISSOC_INTERVAL_MIN);
        const room = isKitchen ? 'kitchen' : 'puzzle';
        emitAudio(
          deps.audioBus,
          'VOCAL_DISSOCIATED',
          buildAudioPayload(piece, room, {
            intensity: Math.min(1.0, 0.55 + 0.45 * trauma)
          }, deps)
        );
        if (hooks && typeof hooks.onDissociatedVocal === 'function') {
          hooks.onDissociatedVocal(piece, room);
        }
      }
    }
  }

  function stepHeadlessContinuity(store, dt, hooks) {
    if (!store || typeof store !== 'object') return null;
    const h = hooks || {};
    const sdt = Math.min(CONFIG.MAX_DT, Math.max(0, typeof dt === 'number' ? dt : 0));
    const deps = getDeps(store, h);
    const G = (deps.cfg && deps.cfg.GRINDER) || { xOffset: -3.15, zPos: 0.42 };
    const kitchenX = (deps.cfg && deps.cfg.STATIONS && deps.cfg.STATIONS.kitchenX) || 13.5;
    const grinderWorldX = kitchenX + (G.xOffset !== undefined ? G.xOffset : -3.15);

    const pickArch = (obj) => (obj && obj.voiceArchetype)
      || (deps.contract && typeof deps.contract.pickVoiceArchetype === 'function'
        ? deps.contract.pickVoiceArchetype(obj)
        : 'cute');

    const wrappedHooks = {
      onGrinderChurn(job) {
        const progress = job && typeof job.progress === 'number' ? job.progress : 0;
        emitAudio(deps.audioBus, 'MINCER_CHURN_LOOP', {
          blockId: job && job.blockId !== undefined ? job.blockId : (job ? job.id : null),
          room: 'kitchen',
          active: true,
          rpm: CONFIG.MINCER_BASE_RPM + progress * CONFIG.MINCER_PROGRESS_RPM,
          intensity: Math.min(1.5, 0.72 + progress * 0.48),
          blockMass: job && typeof job.blockMass === 'number' ? job.blockMass : 1.15,
          traumaLevel: job && typeof job.traumaLevel === 'number' ? job.traumaLevel : 0.6,
          hasMouth: job && job.hasMouth !== undefined ? !!job.hasMouth : true,
          isMouthBisected: !!(job && job.isMouthBisected),
          voiceArchetype: pickArch(job),
          worldX: grinderWorldX,
          jobId: job ? job.id : null,
          progress
        });
        if (typeof h.onGrinderChurn === 'function') h.onGrinderChurn(job);
      },

      onGrinderScream(job) {
        const progress = job && typeof job.progress === 'number' ? job.progress : 0;
        emitAudio(deps.audioBus, 'VOCAL_CLEAVE_SCREAM', {
          blockId: job && job.blockId !== undefined ? job.blockId : (job ? job.id : null),
          room: 'kitchen',
          hasMouth: true,
          isMouthBisected: !!(job && job.isMouthBisected),
          traumaLevel: Math.max(0.65, (job && job.traumaLevel) || 0.75),
          voiceArchetype: pickArch(job),
          blockMass: job && typeof job.blockMass === 'number' ? job.blockMass : 1.15,
          intensity: Math.min(1.6, 0.88 + progress * 0.42),
          worldX: grinderWorldX,
          jobId: job ? job.id : null
        });
        if (typeof h.onGrinderScream === 'function') h.onGrinderScream(job);
      },

      onGrinderRibbon(job, rib) {
        emitAudio(deps.audioBus, 'VISCERA_SPLAT', {
          blockId: job && job.blockId !== undefined ? job.blockId : (job ? job.id : null),
          room: 'kitchen',
          intensity: 0.36,
          blockMass: job && typeof job.blockMass === 'number' ? job.blockMass : 1.0,
          traumaLevel: job && typeof job.traumaLevel === 'number' ? job.traumaLevel : 0.6,
          hasMouth: false,
          isMouthBisected: false,
          voiceArchetype: pickArch(job),
          worldX: rib && typeof rib.x === 'number' ? rib.x : grinderWorldX
        });
        if (typeof h.onGrinderRibbon === 'function') h.onGrinderRibbon(job, rib);
      },

      onGrinderComplete(finishedJob) {
        const stillRunning = !!(store.grinder && store.grinder.activeJob);
        if (!stillRunning) {
          store._p2GrinderWasActive = false;
          emitAudio(deps.audioBus, 'MINCER_CHURN_LOOP', {
            blockId: finishedJob && finishedJob.blockId !== undefined ? finishedJob.blockId : null,
            room: 'kitchen',
            active: false,
            rpm: 0,
            intensity: 0,
            blockMass: finishedJob && typeof finishedJob.blockMass === 'number' ? finishedJob.blockMass : 1.0,
            traumaLevel: 0,
            hasMouth: false,
            isMouthBisected: false,
            voiceArchetype: pickArch(finishedJob),
            worldX: grinderWorldX,
            jobId: finishedJob ? finishedJob.id : null
          });
        }
        if (typeof h.onGrinderComplete === 'function') h.onGrinderComplete(finishedJob);
      },

      onWetDrip(piece, room, colHex) {
        const wetRatio = computeWetnessRatio(piece && piece.wetnessTimer, deps.wetDecaySec);
        const span = CONFIG.WEEP_SPLAT_MAX_INTENSITY - CONFIG.WEEP_SPLAT_MIN_INTENSITY;
        emitAudio(
          deps.audioBus,
          'VISCERA_SPLAT',
          buildAudioPayload(piece, room || 'kitchen', {
            intensity: CONFIG.WEEP_SPLAT_MIN_INTENSITY + span * wetRatio
          }, deps)
        );
        if (typeof h.onWetDrip === 'function') h.onWetDrip(piece, room, colHex);
      },

      onTraumaSweat(piece, room, colHex) {
        const t = piece && typeof piece.traumaLevel === 'number' ? piece.traumaLevel : 0.56;
        const span = CONFIG.WEEP_SPLAT_MAX_INTENSITY - CONFIG.WEEP_SPLAT_MIN_INTENSITY;
        emitAudio(
          deps.audioBus,
          'VISCERA_SPLAT',
          buildAudioPayload(piece, room || 'kitchen', {
            intensity: CONFIG.WEEP_SPLAT_MIN_INTENSITY + span * Math.min(1, t * 0.75)
          }, deps)
        );
        if (typeof h.onTraumaSweat === 'function') h.onTraumaSweat(piece, room, colHex);
      }
    };

    const hadActiveGrinder = !!(store.grinder && store.grinder.activeJob);
    if (hadActiveGrinder) store._p2GrinderWasActive = true;

    if (typeof store.stepOffscreen === 'function') {
      store.stepOffscreen(sdt, wrappedHooks);
    } else {
      store.time = (store.time || 0) + sdt;
    }

    const hasActiveGrinder = !!(store.grinder && store.grinder.activeJob);
    if (hasActiveGrinder) {
      store._p2GrinderWasActive = true;
    } else if (store._p2GrinderWasActive) {
      store._p2GrinderWasActive = false;
      emitAudio(deps.audioBus, 'MINCER_CHURN_LOOP', {
        room: 'kitchen',
        active: false,
        rpm: 0,
        intensity: 0,
        blockMass: 1.0,
        worldX: grinderWorldX
      });
    }

    // Continuous entity normalization, uWetness sync, micro-tremor/nerve twitch & dissociated vocals
    for (let r = 0; r < ROOM_LISTS.length; r++) {
      const listName = ROOM_LISTS[r][0];
      const roomLoc = ROOM_LISTS[r][1];
      const list = store[listName];
      if (!Array.isArray(list)) continue;
      const isKitchen = roomLoc === 'kitchen';
      const isActiveRoomEntity = roomLoc === 'kitchen' || roomLoc === 'puzzle';
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p) continue;
        normalizeEntity(p, roomLoc, deps);
        if (isActiveRoomEntity) {
          stepPieceTraumaTimers(p, sdt, isKitchen, deps, h);
        }
      }
    }

    return {
      time: store.time || 0,
      grinderActive: hasActiveGrinder,
      activeStation: store.activeStation || 'puzzle'
    };
  }

  const PermanenceP2 = {
    CONFIG,
    enhanceWorldStore,
    stepHeadlessContinuity
  };

  BEM.PermanenceP2 = PermanenceP2;
  if (typeof module !== 'undefined' && module.exports) module.exports = PermanenceP2;
})(typeof window !== 'undefined' ? window : globalThis);
