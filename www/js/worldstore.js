/* Block Eviscerate Mobile — Authoritative WorldStateStore (Module 6)
 * Pure decoupled simulation state & headless off-screen Kitchen continuity runner.
 * Enforces Zero-Reset Persistence across Puzzle Board <-> Kitchen <-> Fidget Bowl,
 * tracks tool blade grime, drying chroma puddles, Puzzle Tray contamination smears,
 * and continuous auto-grinding Meat Grinder jobs.
 * Strict Zero Red Blood / Chroma-Juice Only color derivation helpers included.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    WEEP_DRIP_INTERVAL: 1.65,
    TRAUMA_DRIP_INTERVAL: 2.4
  };

  /* ---------- Strict Chroma-Juice Only Color Math (Zero Red Blood!) ---------- */
  function hexToRgb(hex) {
    const clean = (hex || '#ff9632').replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) * 0.5;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [h * 360, s, l];
  }

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    s = Math.max(0, Math.min(1, s));
    l = Math.max(0, Math.min(1, l));
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = t => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(h + 1 / 3) * 255),
      Math.round(hue2rgb(h) * 255),
      Math.round(hue2rgb(h - 1 / 3) * 255)
    ];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map(v => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('');
  }

  function rgbaStr(rgb, alpha) {
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }

  /* Derive sub-surface chromatic bruise color: baseColor shifted -28% lightness, +12% hue shift */
  function deriveBruiseColor(baseHex, alpha = 0.65) {
    const D = (BEM.CONFIG && BEM.CONFIG.DEFORM) || { bruiseLightnessDelta: -0.28, bruiseHueShiftDeg: 12 };
    const [h, s, l] = rgbToHsl(...hexToRgb(baseHex));
    // Shift hue +12% of a hue sector (~43 deg) or +12deg minimum while staying away from red blood
    const hueDelta = D.bruiseHueShiftDeg >= 1 ? D.bruiseHueShiftDeg * 1.6 : 18;
    const rgb = hslToRgb(h + hueDelta, Math.min(1, s * 1.12), Math.max(0.12, l + D.bruiseLightnessDelta));
    return alpha < 1 ? rgbaStr(rgb, alpha) : rgbToHex(rgb);
  }

  /* Derive glossy exposed chroma-jelly cross-section color (purely from block hue, zero red blood!) */
  function deriveChromaJuice(baseHex) {
    const [h, s, l] = rgbToHsl(...hexToRgb(baseHex));
    const deep = hslToRgb(h + 4, Math.min(1, s * 1.15), Math.max(0.24, l * 0.72));
    const bright = hslToRgb(h - 4, Math.min(1, s * 1.05), Math.min(0.82, l + 0.18));
    const fissure = hslToRgb(h, Math.max(0.15, s * 0.45), Math.min(0.95, l + 0.34));
    return {
      base: baseHex,
      juiceHex: rgbToHex(deep),
      juiceRgb: deep,
      brightHex: rgbToHex(bright),
      fissureHex: rgbToHex(fissure),
      bruiseHex: deriveBruiseColor(baseHex, 1)
    };
  }

  function traumaTier(level) {
    const T = (BEM.CONFIG && BEM.CONFIG.TRAUMA) || { rattledMin: 0.26, traumatizedMin: 0.56, dissociatedMin: 0.86 };
    const v = Math.max(0, Math.min(1, level || 0));
    if (v >= T.dissociatedMin) return 'dissociated';
    if (v >= T.traumatizedMin) return 'traumatized';
    if (v >= T.rattledMin) return 'rattled';
    return 'unscathed';
  }

  /* ---------- Authoritative WorldStateStore Factory ---------- */
  function createWorldStateStore(C) {
    const cfg = C || BEM.CONFIG;
    let nextPuddleId = 1;
    let nextTrayStainId = 1;
    let nextGrinderJobId = 1;
    let nextRibbonId = 1;

    const store = {
      time: 0,
      boardNum: 1,
      boardSizeMode: 4, // 4 | 5 | 6 | 7 | 'shuffle'
      trayN: 4,
      activeStation: 'puzzle', // 'puzzle' | 'kitchen' | 'bowl'
      activeTool: 'hand',
      bluntFlatMode: false,    // secondary blunt flat-slap toggle on Cleaver/Hammer
      orbitMode: false,
      activeSauce: null,
      tiltGX: 0,
      tiltGZ: 0,
      pointerWorld: { x: 0, z: 0, active: false, speed: 0 },
      nextPuzzleId: 1,
      trayCleared: false,
      firstCutCinemaDone: false,

      // Live persistent room entities (never unloaded on room switch!)
      puzzlePieces: [],
      conveyorPieces: [],
      containerItems: [],
      kitchenPieces: [],
      kitchenDiceCubes: [],
      kitchenLooseEyes: [],
      bowlItems: [],

      // Module 6.1: Persistent Tool Blade Grime (coated in chroma-juice of last block cut)
      toolGrime: {},

      // Module 6.1 & 6.2: Persistent Kitchen Puddles (wet -> dry smoothly even off-screen)
      kitchenPuddles: [],
      kitchenPuddlesDirty: false,

      // Module 6.4: Persistent Puzzle Tray Contamination Stains (from wet pieces)
      trayStains: [],
      trayStainsDirty: false,

      // Module 6.2: Persistent Auto-Grinding Meat Grinder
      grinder: {
        activeJob: null,
        queue: [],
        ribbons: [],
        totalGround: 0,
        augerAngle: 0,
        churnTimer: 0,
        screamTimer: 0
      },

      stats: {
        boardsCleared: 0,
        cutsMade: 0,
        kitchenActions: 0,
        dinerServed: 0,
        mosaics: 0,
        slams: 0,
        abortedScores: 0
      },

      /* Coat a tool blade with chroma-juice grime */
      setToolGrime(toolId, colorIdx, colorHex) {
        if (!toolId) return;
        const hex = colorHex || cfg.PALETTE[(colorIdx || 0) % cfg.PALETTE.length];
        store.toolGrime[toolId] = {
          colorIdx: colorIdx || 0,
          colorHex: hex,
          juiceHex: deriveChromaJuice(hex).juiceHex,
          level: 1.0,
          updatedAt: store.time
        };
      },

      /* Add a glossy wet chroma-juice puddle onto Kitchen board (dries over time!) */
      addKitchenPuddle(worldX, worldZ, colorHex, radius = 0.44, isBurn = false) {
        const kx = cfg.STATIONS.kitchenX;
        const lx = worldX - kx;
        if (Math.abs(lx) > cfg.PHYSICS.boardHalfW + 0.45 || Math.abs(worldZ) > cfg.PHYSICS.boardHalfD + 0.45) return null;
        if (store.kitchenPuddles.length >= cfg.PHYSICS.maxPuddles) store.kitchenPuddles.shift();
        const cj = deriveChromaJuice(colorHex);
        const puddle = {
          id: nextPuddleId++,
          x: worldX,
          lx,
          z: worldZ,
          radius: Math.max(0.14, radius),
          colorHex: isBurn ? '#382014' : cj.juiceHex,
          brightHex: isBurn ? '#5c3822' : cj.brightHex,
          isBurn: !!isBurn,
          wetness: isBurn ? 0.0 : 1.0, // 1.0 glossy wet -> 0.0 matte dried ring
          seed: (nextPuddleId * 7919) % 1000,
          createdAt: store.time
        };
        store.kitchenPuddles.push(puddle);
        store.kitchenPuddlesDirty = true;
        return puddle;
      },

      /* Module 6.4: Leave faint damp chroma-juice smear on Puzzle Tray slots */
      addTrayStain(worldX, worldZ, colorHex, radius = 0.34, wetness = 0.85) {
        const half = cfg.BOARD.insetWorld * 0.5;
        if (Math.abs(worldX) > half + 0.25 || Math.abs(worldZ) > half + 0.25) return null;
        if (store.trayStains.length >= cfg.PHYSICS.maxTrayStains) store.trayStains.shift();
        const cj = deriveChromaJuice(colorHex);
        const stain = {
          id: nextTrayStainId++,
          x: worldX,
          z: worldZ,
          radius: Math.max(0.12, radius),
          colorHex: cj.juiceHex,
          baseHex: colorHex,
          wetness: Math.max(0.1, Math.min(1, wetness)),
          seed: (nextTrayStainId * 6133) % 1000,
          createdAt: store.time
        };
        store.trayStains.push(stain);
        store.trayStainsDirty = true;
        return stain;
      },

      /* Module 6.2: Enqueue a block into the Auto-Grinding Meat Grinder */
      enqueueGrinderJob(pieceSpec) {
        const G = cfg.GRINDER;
        const colIdx = pieceSpec.colorIdx !== undefined ? pieceSpec.colorIdx : 0;
        const job = {
          id: nextGrinderJobId++,
          colorIdx: colIdx,
          colorHex: cfg.PALETTE[colIdx % cfg.PALETTE.length],
          progress: 0,
          duration: pieceSpec.duration || G.jobDurationSec,
          ribbonsSpawned: 0,
          totalRibbons: G.ribbonsPerJob,
          traumaLevel: pieceSpec.traumaLevel || 0.5,
          startedAt: store.time,
          completed: false
        };
        if (!store.grinder.activeJob) {
          store.grinder.activeJob = job;
          store.grinder.churnTimer = 0.05;
          store.grinder.screamTimer = 0.35;
        } else {
          store.grinder.queue.push(job);
        }
        return job;
      },

      /* Increment persistent psychosomatic traumaLevel safely (0.0 -> 1.0) */
      addTrauma(piece, delta) {
        if (!piece) return 0;
        const prev = piece.traumaLevel || 0;
        piece.traumaLevel = Math.max(0, Math.min(1, prev + delta));
        piece.traumaTier = traumaTier(piece.traumaLevel);
        return piece.traumaLevel;
      },

      /* Headless Cross-Scene Tick Runner: ALWAYS runs even when player is on Puzzle Board! */
      stepOffscreen(dt, hooks = {}) {
        const sdt = Math.min(0.08, Math.max(0, dt));
        store.time += sdt;
        const G = cfg.GRINDER;
        const D = cfg.DEFORM;
        const T = cfg.TRAUMA;
        const kx = cfg.STATIONS.kitchenX;
        const gx = kx + G.xOffset;
        const gz = G.zPos;

        // 1. Dry down Kitchen puddles continuously (even while player is solving puzzles!)
        const dryRate = 1 / Math.max(2, D.puddleDrySec);
        for (let i = 0; i < store.kitchenPuddles.length; i++) {
          const pd = store.kitchenPuddles[i];
          if (pd.wetness > 0) {
            pd.wetness = Math.max(0, pd.wetness - sdt * dryRate);
            store.kitchenPuddlesDirty = true;
          }
        }

        // 2. Dry down Puzzle Tray contamination stains slowly
        for (let i = 0; i < store.trayStains.length; i++) {
          const st = store.trayStains[i];
          if (st.wetness > 0.15) {
            st.wetness = Math.max(0.15, st.wetness - sdt * dryRate * 0.55);
            store.trayStainsDirty = true;
          }
        }

        // 3. Step Auto-Grinding Meat Grinder (runs off-screen & triggers occluded kitchen audio!)
        const gr = store.grinder;
        if (!gr.activeJob && gr.queue.length) {
          gr.activeJob = gr.queue.shift();
          gr.churnTimer = 0.05;
          gr.screamTimer = 0.35;
        }
        if (gr.activeJob) {
          const job = gr.activeJob;
          job.progress = Math.min(1, job.progress + sdt / Math.max(0.5, job.duration));
          gr.augerAngle += sdt * 11.5;

          // Periodic mechanical churn audio routed to 'kitchen' acoustic bus
          gr.churnTimer -= sdt;
          if (gr.churnTimer <= 0) {
            gr.churnTimer = G.churnIntervalSec;
            if (hooks.onGrinderChurn) hooks.onGrinderChurn(job);
          }

          // Periodic muffled/live screaming audio routed to 'kitchen' acoustic bus
          gr.screamTimer -= sdt;
          if (gr.screamTimer <= 0) {
            gr.screamTimer = G.screamIntervalSec * (0.8 + Math.random() * 0.4);
            if (hooks.onGrinderScream) hooks.onGrinderScream(job);
          }

          // Extrude glossy chroma-jelly ribbons onto counter as auger progresses
          const wantRibbons = Math.floor(job.progress * job.totalRibbons);
          while (job.ribbonsSpawned < wantRibbons) {
            job.ribbonsSpawned++;
            const cj = deriveChromaJuice(job.colorHex);
            if (gr.ribbons.length >= cfg.PHYSICS.maxRibbons) gr.ribbons.shift();
            const ang = (job.ribbonsSpawned * 0.85) + (job.id * 1.1);
            const rx = gx + 0.92 + Math.cos(ang) * 0.32 + (job.ribbonsSpawned * 0.06);
            const rz = gz + 0.38 + Math.sin(ang) * 0.28;
            const rib = {
              id: nextRibbonId++,
              x: rx,
              y: 0.16,
              z: rz,
              rotY: ang,
              len: 0.42 + (job.ribbonsSpawned % 3) * 0.14,
              colorIdx: job.colorIdx,
              colorHex: cj.juiceHex,
              brightHex: cj.brightHex
            };
            gr.ribbons.push(rib);
            // Also produce usable pulp cubes so Mold Press / Sauce Distillery work with grinder output!
            if (store.kitchenDiceCubes.length < cfg.PHYSICS.maxDiceCubes) {
              store.kitchenDiceCubes.push({
                x: rx, y: 0.36, z: rz,
                vx: 1.4 + Math.random() * 1.6,
                vy: 1.6 + Math.random() * 1.4,
                vz: (Math.random() - 0.5) * 1.8,
                rotX: Math.random() * 6, rotY: Math.random() * 6, rotZ: Math.random() * 6,
                angY: (Math.random() - 0.5) * 7,
                size: 0.82,
                colorIdx: job.colorIdx
              });
            }
            store.addKitchenPuddle(rx, rz, job.colorHex, 0.26);
            if (hooks.onGrinderRibbon) hooks.onGrinderRibbon(job, rib);
          }

          // Nearby kitchen blocks witness the grinder and accumulate psychosomatic trauma!
          for (let i = 0; i < store.kitchenPieces.length; i++) {
            const kp = store.kitchenPieces[i];
            store.addTrauma(kp, T.witnessGrinderPerSec * sdt);
            if (kp.traumaLevel >= T.rattledMin && kp.mood === 'eager') kp.mood = 'scared';
          }

          if (job.progress >= 1) {
            job.completed = true;
            gr.totalGround++;
            const finished = job;
            gr.activeJob = gr.queue.length ? gr.queue.shift() : null;
            if (hooks.onGrinderComplete) hooks.onGrinderComplete(finished);
          }
        }

        // 4. Slow post-cut weeping/dripping & wetnessTimer countdown on ALL Kitchen & Puzzle pieces
        const tickWeep = (list, isKitchen) => {
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (p.inContainer || p.gone) continue;
            if (p.wetnessTimer > 0) {
              p.wetnessTimer = Math.max(0, p.wetnessTimer - sdt);
              p._dripCd = (p._dripCd || CONFIG.WEEP_DRIP_INTERVAL) - sdt;
              if (p._dripCd <= 0) {
                p._dripCd = CONFIG.WEEP_DRIP_INTERVAL * (0.75 + Math.random() * 0.6);
                const colHex = cfg.PALETTE[(p.colorIdx || 0) % cfg.PALETTE.length];
                if (isKitchen) {
                  store.addKitchenPuddle(p.body ? p.body.x : p.wx, p.body ? p.body.z : p.wz, colHex, 0.20);
                  if (hooks.onWetDrip) hooks.onWetDrip(p, 'kitchen', colHex);
                } else if (p.gridPos) {
                  store.addTrayStain(p.wx, p.wz, colHex, 0.22, Math.min(0.75, p.wetnessTimer / D.wetnessInitialSec));
                  if (hooks.onWetDrip) hooks.onWetDrip(p, 'puzzle', colHex);
                }
              }
            }
            // High-trauma blocks (>=0.56) weep periodic chroma-juice sweat/tear beads!
            if ((p.traumaLevel || 0) >= T.traumatizedMin) {
              p._tearCd = (p._tearCd || CONFIG.TRAUMA_DRIP_INTERVAL) - sdt;
              if (p._tearCd <= 0) {
                p._tearCd = CONFIG.TRAUMA_DRIP_INTERVAL * (0.7 + Math.random() * 0.7);
                const colHex = cfg.PALETTE[(p.colorIdx || 0) % cfg.PALETTE.length];
                if (isKitchen) {
                  store.addKitchenPuddle((p.body ? p.body.x : p.wx) + (Math.random() - 0.5) * 0.25, (p.body ? p.body.z : p.wz) + (Math.random() - 0.5) * 0.25, colHex, 0.16);
                }
                if (hooks.onTraumaSweat) hooks.onTraumaSweat(p, isKitchen ? 'kitchen' : 'puzzle', colHex);
              }
            }
            p.traumaTier = traumaTier(p.traumaLevel || 0);
          }
        };
        tickWeep(store.kitchenPieces, true);
        tickWeep(store.puzzlePieces, false);
      }
    };

    return store;
  }

  const WorldStore = {
    CONFIG,
    hexToRgb,
    rgbToHsl,
    hslToRgb,
    rgbToHex,
    deriveBruiseColor,
    deriveChromaJuice,
    traumaTier,
    createWorldStateStore
  };

  BEM.WorldStore = WorldStore;
  if (typeof module !== 'undefined' && module.exports) module.exports = WorldStore;
})(typeof window !== 'undefined' ? window : globalThis);
