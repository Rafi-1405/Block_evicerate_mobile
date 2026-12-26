/* Block Eviscerate Mobile — Full Theatrical Cutscene Director (2-4s Cinema)
 * Choreographs letterbox cinema bars, Orthographic 3D camera swoops, hit-stop
 * slow-mo, spatial audio wall-occlusion ramps, and instant Skip.
 * Strictly enforces Zero Red Blood / Chroma-Juice Only particles!
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    SLOWMO_SCALE: 0.28,
    PUZZLE_CAM_Z: 1.45
  };

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function chromaColors(hex) {
    if (BEM.WorldStore && BEM.WorldStore.deriveChromaJuice) {
      return BEM.WorldStore.deriveChromaJuice(hex || '#ff9632');
    }
    return { base: hex || '#ff9632', juiceHex: '#d4741c', brightHex: '#ffcf88' };
  }

  function createCutsceneDirector(engine, hooks = {}) {
    let active = null;

    function play(spec) {
      if (!BEM.CONFIG.CUTSCENES.enabled) {
        if (spec.events) {
          for (const ev of spec.events) {
            if (ev.mustRun) { try { ev.fn(); } catch (e) {} }
          }
        }
        if (spec.endTarget) {
          const cs = engine.camState;
          if (spec.endTarget.x !== undefined) cs.wantX = spec.endTarget.x;
          if (spec.endTarget.z !== undefined) cs.wantZ = spec.endTarget.z;
          if (spec.endTarget.zoom !== undefined) cs.wantZoom = spec.endTarget.zoom;
          if (spec.endTarget.yaw !== undefined) cs.wantYaw = spec.endTarget.yaw;
          if (spec.endTarget.pitch !== undefined) cs.wantPitch = spec.endTarget.pitch;
        }
        if (spec.onFinish) spec.onFinish();
        return;
      }
      if (active) skip();
      const cs = engine.camState;
      active = {
        id: spec.id || 'scene',
        title: spec.title || '',
        caption: spec.caption || '',
        dur: Math.max(1.6, spec.dur || 2.3),
        t: 0,
        from: { x: cs.targetX, y: cs.targetY, z: cs.targetZ, yaw: cs.yaw, pitch: cs.pitch, zoom: cs.zoom },
        keys: spec.keys || [],
        events: (spec.events || []).map(e => ({ ...e, fired: false })),
        onFinish: spec.onFinish || null,
        restoreWant: spec.restoreWant !== false,
        endTarget: spec.endTarget || null
      };
      cs.cutsceneLock = true;
      if (hooks.onStart) hooks.onStart(active);
    }

    function skip() {
      if (!active) return;
      const a = active;
      for (const ev of a.events) {
        if (!ev.fired && ev.mustRun) {
          ev.fired = true;
          try { ev.fn(); } catch (e) {}
        }
      }
      active = null;
      const cs = engine.camState;
      cs.cutsceneLock = false;
      if (a.endTarget) {
        cs.wantX = a.endTarget.x !== undefined ? a.endTarget.x : cs.wantX;
        cs.wantZ = a.endTarget.z !== undefined ? a.endTarget.z : cs.wantZ;
        cs.wantZoom = a.endTarget.zoom !== undefined ? a.endTarget.zoom : cs.wantZoom;
        cs.wantYaw = a.endTarget.yaw !== undefined ? a.endTarget.yaw : cs.wantYaw;
        cs.wantPitch = a.endTarget.pitch !== undefined ? a.endTarget.pitch : cs.wantPitch;
      }
      if (hooks.onEnd) hooks.onEnd(a);
      if (a.onFinish) a.onFinish();
    }

    function update(dt) {
      if (!active) return 1.0;
      const a = active;
      a.t += dt;
      const u = Math.min(1, a.t / a.dur);

      const cs = engine.camState;
      if (a.keys.length) {
        let prev = { t: 0, ...a.from };
        let next = a.keys[a.keys.length - 1];
        for (let i = 0; i < a.keys.length; i++) {
          if (u <= a.keys[i].t) {
            next = a.keys[i];
            prev = i === 0 ? { t: 0, ...a.from } : a.keys[i - 1];
            break;
          }
        }
        const span = Math.max(1e-4, next.t - prev.t);
        const k = smoothstep((u - prev.t) / span);
        cs.targetX = lerp(prev.x !== undefined ? prev.x : a.from.x, next.x !== undefined ? next.x : a.from.x, k);
        cs.targetY = lerp(prev.y !== undefined ? prev.y : a.from.y, next.y !== undefined ? next.y : a.from.y, k);
        cs.targetZ = lerp(prev.z !== undefined ? prev.z : a.from.z, next.z !== undefined ? next.z : a.from.z, k);
        cs.yaw = lerp(prev.yaw !== undefined ? prev.yaw : a.from.yaw, next.yaw !== undefined ? next.yaw : a.from.yaw, k);
        cs.pitch = lerp(prev.pitch !== undefined ? prev.pitch : a.from.pitch, next.pitch !== undefined ? next.pitch : a.from.pitch, k);
        cs.zoom = lerp(prev.zoom !== undefined ? prev.zoom : a.from.zoom, next.zoom !== undefined ? next.zoom : a.from.zoom, k);
      }

      let timeScale = 1.0;
      for (const ev of a.events) {
        if (!ev.fired && u >= ev.at) {
          ev.fired = true;
          try { ev.fn(); } catch (e) {}
        }
        if (ev.slowMoUntil && u >= ev.at && u <= ev.slowMoUntil) {
          timeScale = CONFIG.SLOWMO_SCALE;
        }
      }

      if (hooks.onTick) hooks.onTick(a, u);
      if (a.t >= a.dur) skip();
      return timeScale;
    }

    /* Preset 1: Living Block Crowd Arrival */
    function playArrival(boardNum, onReady) {
      const C = BEM.CONFIG;
      const px = C.STATIONS.puzzleX;
      play({
        id: 'arrival',
        title: `BOARD #${boardNum}`,
        caption: 'Fresh blocks hop eagerly toward the wooden tray...',
        dur: C.CUTSCENES.arrivalDur,
        keys: [
          { t: 0.24, x: px, z: 0.4, yaw: -0.28, pitch: 0.82, zoom: 1.18 },
          { t: 0.65, x: px + 0.25, z: 0.7, yaw: 0.22, pitch: 0.94, zoom: 1.06 },
          { t: 1.0,  x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          { at: 0.15, fn: () => BEM.Audio.SFX.pianoPlace('puzzle') },
          { at: 0.45, fn: () => BEM.Audio.SFX.pianoPlace('puzzle') }
        ],
        endTarget: { x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onReady
      });
    }

    /* Preset 2: Theatrical Surgical Cut Close-Up (Chroma-Juice Only — Zero Red Blood!) */
    function playSurgicalCut(worldX, worldZ, colorHex, onExecuteCut, onDone) {
      const C = BEM.CONFIG;
      const origX = engine.camState.wantX, origZ = engine.camState.wantZ;
      const cj = chromaColors(colorHex);
      play({
        id: 'hero-cut',
        title: 'SURGICAL INCISION',
        caption: 'The blades clamp down... hold still!',
        dur: C.CUTSCENES.heroCutDur,
        keys: [
          { t: 0.28, x: worldX, z: worldZ, yaw: engine.camState.yaw + 0.28, pitch: 0.76, zoom: 1.72 },
          { t: 0.62, x: worldX, z: worldZ, yaw: engine.camState.yaw - 0.12, pitch: 0.72, zoom: 1.88 },
          { t: 1.0,  x: origX,  z: origZ,  yaw: engine.camState.wantYaw, pitch: engine.camState.wantPitch, zoom: engine.camState.wantZoom }
        ],
        events: [
          { at: 0.16, fn: () => { BEM.Audio.SFX.blockScream('puzzle'); engine.camState.shake = 0.15; } },
          {
            at: 0.44,
            mustRun: true,
            slowMoUntil: 0.72,
            fn: () => {
              if (onExecuteCut) onExecuteCut();
              BEM.Audio.SFX.scissorSnip('puzzle');
              engine.camState.shake = 0.42;
              engine.emitParticles(worldX, 0.55, worldZ, cj.juiceHex, 24, { speed: 5.2, up: 6.0 });
              engine.emitParticles(worldX, 0.65, worldZ, cj.brightHex, 14, { speed: 4.0, up: 5.0 });
              engine.emitParticles(worldX, 0.45, worldZ, colorHex, 14, { speed: 4.5, up: 5.2 });
            }
          }
        ],
        onFinish: onDone
      });
    }

    /* Preset 3: Tray Completion Press & Container Unlock */
    function playTrayClear(boardNum, onDone) {
      const C = BEM.CONFIG;
      const px = C.STATIONS.puzzleX;
      play({
        id: 'tray-clear',
        title: `TRAY #${boardNum} SEALED!`,
        caption: 'Tray packed tight! Toss leftover blocks into the Container.',
        dur: C.CUTSCENES.trayClearDur,
        keys: [
          { t: 0.35, x: 0, z: 0, yaw: 0.36, pitch: 0.84, zoom: 1.24 },
          { t: 0.72, x: 1.8, z: 0.3, yaw: -0.16, pitch: 0.94, zoom: 1.06 },
          { t: 1.0,  x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          { at: 0.12, fn: () => { BEM.Audio.SFX.trayClear(); engine.emitParticles(0, 0.6, 0, '#ffe169', 26, { speed: 5, up: 6 }); } },
          { at: 0.55, fn: () => { engine.state.containerLidOpen = 1; BEM.Audio.SFX.railSlide(); } }
        ],
        endTarget: { x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    /* Preset 4: Container Slide-Right Rail Ride Into Kitchen (triggers Spatial Wall-Occlusion ramp!) */
    function playContainerRailRide(toKitchen, onMid, onDone) {
      const C = BEM.CONFIG;
      const targetStationX = toKitchen ? C.STATIONS.kitchenX : C.STATIONS.puzzleX;
      const railX = toKitchen ? C.STATIONS.containerRailMaxX : C.STATIONS.containerRailMinX;
      play({
        id: toKitchen ? 'rail-kitchen' : 'rail-puzzle',
        title: toKitchen ? 'INTO THE KITCHEN' : 'BACK TO THE TRAY',
        caption: toKitchen ? 'Container rattles along the steel rail toward the chopping board...' : 'Sliding back to the wooden puzzle tray...',
        dur: C.CUTSCENES.railRideDur,
        keys: [
          { t: 0.25, x: toKitchen ? 5.2 : 8.5, z: 0.2, yaw: toKitchen ? -0.24 : 0.24, pitch: 0.84, zoom: 1.12 },
          { t: 0.68, x: toKitchen ? 10.6 : 3.2, z: 0.2, yaw: toKitchen ? 0.18 : -0.18, pitch: 0.94, zoom: 1.04 },
          { t: 1.0,  x: targetStationX, z: toKitchen ? 0.2 : CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          {
            at: 0.08,
            mustRun: true,
            fn: () => {
              engine.state.containerTargetX = railX;
              BEM.Audio.SFX.railSlide();
              // Smoothly ramp spatial acoustic filter cutoff over 180ms!
              BEM.Audio.setActiveRoom(toKitchen ? 'kitchen' : 'puzzle');
            }
          },
          { at: 0.56, mustRun: true, fn: () => { if (onMid) onMid(); } }
        ],
        endTarget: { x: targetStationX, z: toKitchen ? 0.2 : CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    /* Preset 5: Giant Crazy Diner Critic Inspection */
    function playDinerCritic(dishName, verdict, criticMood, onReward, onDone) {
      const C = BEM.CONFIG;
      const kx = C.STATIONS.kitchenX;
      play({
        id: 'diner-critic',
        title: dishName.toUpperCase(),
        caption: verdict,
        dur: C.CUTSCENES.dinerCriticDur,
        keys: [
          { t: 0.25, x: kx + 1.4, z: -2.6, yaw: 0.15, pitch: 0.45, zoom: 1.48 },
          { t: 0.72, x: kx + 1.6, z: -2.8, yaw: -0.18, pitch: 0.42, zoom: 1.62 },
          { t: 1.0,  x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          { at: 0.08, fn: () => { BEM.Audio.SFX.dinerBell('kitchen'); engine.state.dinerShutterOpen = 1; engine.state.criticVisible = true; engine.state.criticMood = 'critic'; } },
          { at: 0.45, mustRun: true, fn: () => { engine.state.criticMood = criticMood; BEM.Audio.SFX.pianoPlace('kitchen'); engine.emitParticles(kx + 1.6, 1.2, -3.1, '#ffde59', 22, { speed: 4.2, up: 4.8 }); if (onReward) onReward(); } },
          { at: 0.88, mustRun: true, fn: () => { engine.state.dinerShutterOpen = 0; engine.state.criticVisible = false; } }
        ],
        endTarget: { x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    /* Preset 6: Hydraulic Compactor Slow-Mo Crush (Chroma-Juice Only!) */
    function playHydraulicCrush(chromaHex, onCrush, onDone) {
      const C = BEM.CONFIG;
      const kx = C.STATIONS.kitchenX;
      const cj = chromaColors(chromaHex || '#39c46a');
      play({
        id: 'hydraulic-crush',
        title: 'HYDRAULIC COMPACTOR',
        caption: '40 tons of brass piston — brace for impact!',
        dur: C.CUTSCENES.hydraulicDur,
        keys: [
          { t: 0.28, x: kx + 4.0, z: -1.1, yaw: -0.45, pitch: 0.62, zoom: 1.68 },
          { t: 0.66, x: kx + 4.0, z: -1.1, yaw: 0.22, pitch: 0.56, zoom: 1.85 },
          { t: 1.0,  x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          { at: 0.15, fn: () => { BEM.Audio.SFX.blockScream('kitchen'); BEM.Audio.SFX.hydraulicCrush('kitchen'); engine.state.hydraulicY = 1.15; } },
          {
            at: 0.48,
            mustRun: true,
            slowMoUntil: 0.72,
            fn: () => {
              engine.state.hydraulicY = 0.45;
              engine.camState.shake = 0.65;
              engine.emitParticles(kx + 4.05, 0.5, -1.1, '#ffffff', 20, { speed: 5.2, up: 3.5, floatUp: true });
              engine.emitParticles(kx + 4.05, 0.4, -1.1, cj.juiceHex, 20, { speed: 5.6, up: 4.5 });
              engine.emitParticles(kx + 4.05, 0.45, -1.1, cj.brightHex, 12, { speed: 4.4, up: 4.8 });
              if (onCrush) onCrush();
            }
          },
          { at: 0.82, mustRun: true, fn: () => { engine.state.hydraulicY = 2.3; } }
        ],
        endTarget: { x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    /* Preset 7: Mercy Revival Cutscene */
    function playMercyRevival(wx, wz, onHeal, onDone) {
      const C = BEM.CONFIG;
      const kx = C.STATIONS.kitchenX;
      play({
        id: 'mercy-heal',
        title: 'MERCY PATCH-UP',
        caption: 'Stitches, ice pack, and gentle bandages... it calms down!',
        dur: C.CUTSCENES.mercyDur,
        keys: [
          { t: 0.35, x: wx, z: wz, yaw: 0.25, pitch: 0.72, zoom: 1.72 },
          { t: 0.75, x: wx, z: wz, yaw: -0.2, pitch: 0.78, zoom: 1.55 },
          { t: 1.0,  x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          { at: 0.36, mustRun: true, fn: () => { BEM.Audio.SFX.mercyHeal('kitchen'); engine.emitParticles(wx, 0.6, wz, '#8bffc6', 24, { speed: 3.5, up: 5.5, floatUp: true }); if (onHeal) onHeal(); } }
        ],
        endTarget: { x: kx, z: 0.2, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    /* Preset 8: Franken-Block Mold Press Cast */
    function playMoldCast(shapeName, onCast, onDone) {
      const C = BEM.CONFIG;
      const kx = C.STATIONS.kitchenX;
      const px = C.STATIONS.puzzleX;
      play({
        id: 'mold-cast',
        title: `MOLDED: ${shapeName.toUpperCase()}`,
        caption: 'Minced scraps compressed into a stitched Franken-Block!',
        dur: C.CUTSCENES.moldCastDur,
        keys: [
          { t: 0.32, x: kx - 1.5, z: 0.6, yaw: -0.35, pitch: 0.68, zoom: 1.65 },
          { t: 0.72, x: kx - 0.5, z: 0.4, yaw: 0.25, pitch: 0.8, zoom: 1.4 },
          { t: 1.0,  x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 }
        ],
        events: [
          {
            at: 0.35,
            mustRun: true,
            fn: () => {
              BEM.Audio.SFX.stapleClunk('kitchen');
              BEM.Audio.SFX.pianoPlace('puzzle');
              BEM.Audio.setActiveRoom('puzzle');
              engine.camState.shake = 0.34;
              engine.emitParticles(kx - 1.2, 0.55, 0.5, '#ff9632', 22, { speed: 4.8, up: 5.8 });
              if (onCast) onCast();
            }
          }
        ],
        endTarget: { x: px, z: CONFIG.PUZZLE_CAM_Z, yaw: C.CAMERA.defaultYaw, pitch: C.CAMERA.defaultPitch, zoom: 1.0 },
        onFinish: onDone
      });
    }

    return {
      CONFIG,
      isPlaying: () => !!active,
      current: () => active,
      play,
      skip,
      update,
      playArrival,
      playSurgicalCut,
      playTrayClear,
      playContainerRailRide,
      playDinerCritic,
      playHydraulicCrush,
      playMercyRevival,
      playMoldCast
    };
  }

  BEM.Cutscenes = { CONFIG, createCutsceneDirector };
})(typeof window !== 'undefined' ? window : globalThis);
