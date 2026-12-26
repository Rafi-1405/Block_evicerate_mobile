/* Block Eviscerate Mobile — Procedural Spatial WebAudio & Wall-Occlusion Filter (Module 6)
 * Routes every emitter through a room-aware acoustic bus:
 * - Active Room Bus: 20,000 Hz full-spectrum dry signal (0 dB), centered pan.
 * - Occluded Room Bus (Adjacent Room): Low-Pass BiquadFilterNode (540 Hz, Q 1.2),
 *   -12 dB gain attenuation, subtle dark-room reverb feedback, and stereo panning
 *   toward the connecting wall. Smoothly ramps cutoff open over 180 ms on room switch.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MASTER_VOL: 0.38,
    HAPTICS_ENABLED: true,
    SOUND_ENABLED: true,
    PIANO_SCALE: [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99]
  };

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let chordStep = 0;
  let activeRoom = 'puzzle';

  // Persistent room bus state (readable even in headless tests before user gesture!)
  const busState = {
    activeRoom: 'puzzle',
    puzzle:  { cutoffHz: 20000, q: 0.7, gain: 1.0,  gainDb: 0.0,   pan: 0.0,  reverbSend: 0.0 },
    kitchen: { cutoffHz: 540,   q: 1.2, gain: 0.25, gainDb: -12.0, pan: 0.55, reverbSend: 0.32 }
  };

  // Phase 2 Visceral AudioEngineP2 Bridge (subscribes to BEM.AudioBus with Chatterbox / Formant Fallback!)
  const engineP2 = (BEM.AudioEngineP2 && BEM.AudioBus)
    ? BEM.AudioEngineP2.createAudioEngine(BEM.AudioBus)
    : null;

  // Live WebAudio nodes per room
  const buses = { puzzle: null, kitchen: null, ui: null };
  let squeezeOsc = null;
  let squeezeGain = null;

  function buildDarkReverb(ac) {
    // Lightweight dark room impulse response (0.55s low-passed decaying noise)
    try {
      if (typeof ac.createConvolver === 'function') {
        const len = Math.floor(ac.sampleRate * 0.55);
        const ir = ac.createBuffer(2, len, ac.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = ir.getChannelData(ch);
          let lp = 0;
          for (let i = 0; i < len; i++) {
            const env = Math.pow(1 - i / len, 2.4);
            const raw = (Math.random() * 2 - 1) * env;
            lp = lp * 0.82 + raw * 0.18; // dark room tone
            data[i] = lp * 0.65;
          }
        }
        const conv = ac.createConvolver();
        conv.buffer = ir;
        return conv;
      }
    } catch (e) {}
    return null;
  }

  function createRoomBus(ac, init) {
    const input = ac.createGain();
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = init.cutoffHz;
    filter.Q.value = init.q;

    const dryGain = ac.createGain();
    dryGain.gain.value = init.gain;

    let panner = null;
    if (typeof ac.createStereoPanner === 'function') {
      panner = ac.createStereoPanner();
      panner.pan.value = init.pan;
    }

    const revSend = ac.createGain();
    revSend.gain.value = init.reverbSend;
    const darkRev = buildDarkReverb(ac);

    input.connect(filter);
    filter.connect(dryGain);
    if (panner) {
      dryGain.connect(panner);
      panner.connect(master);
    } else {
      dryGain.connect(master);
    }

    if (darkRev) {
      filter.connect(revSend);
      revSend.connect(darkRev);
      if (panner) darkRev.connect(panner);
      else darkRev.connect(master);
    }

    return { input, filter, dryGain, panner, revSend };
  }

  function ensureAudio() {
    if (engineP2) {
      engineP2.CONFIG && (engineP2.CONFIG.SOUND_ENABLED = CONFIG.SOUND_ENABLED);
      if (CONFIG.SOUND_ENABLED) engineP2.unlock();
    }
    if (!CONFIG.SOUND_ENABLED) return null;
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = CONFIG.MASTER_VOL;
        master.connect(ctx.destination);

        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

        buses.puzzle = createRoomBus(ctx, busState.puzzle);
        buses.kitchen = createRoomBus(ctx, busState.kitchen);
        buses.ui = master;
      } catch (e) {
        ctx = null;
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function getRoomInput(room) {
    if (room === 'ui' || !buses.puzzle) return master;
    if (room === 'kitchen' || room === 'bowl') return buses.kitchen.input;
    return buses.puzzle.input;
  }

  /* Module 6.3: Smoothly ramp Low-Pass BiquadFilterNode, gain, pan & reverb on scene switch */
  function setActiveRoom(room) {
    const occ = (BEM.CONFIG && BEM.CONFIG.AUDIO_OCCLUSION) || {
      activeCutoffHz: 20000,
      occludedCutoffHz: 540,
      occludedQ: 1.2,
      activeGain: 1.0,
      occludedGain: 0.25,
      occludedPan: 0.55,
      occludedReverbSend: 0.32,
      rampSec: 0.18
    };
    activeRoom = room === 'kitchen' || room === 'bowl' ? 'kitchen' : 'puzzle';
    busState.activeRoom = activeRoom;

    const applyTarget = (name, isActive, panWhenOccluded) => {
      const st = busState[name];
      st.cutoffHz = isActive ? occ.activeCutoffHz : occ.occludedCutoffHz;
      st.q = isActive ? 0.7 : occ.occludedQ;
      st.gain = isActive ? occ.activeGain : occ.occludedGain;
      st.gainDb = isActive ? 0.0 : +(20 * Math.log10(Math.max(0.001, occ.occludedGain))).toFixed(1);
      st.pan = isActive ? 0.0 : panWhenOccluded;
      st.reverbSend = isActive ? 0.0 : occ.occludedReverbSend;

      const b = buses[name];
      if (!ctx || !b) return;
      try {
        const now = ctx.currentTime;
        const end = now + occ.rampSec;
        b.filter.frequency.cancelScheduledValues(now);
        b.filter.frequency.setValueAtTime(Math.max(40, b.filter.frequency.value), now);
        b.filter.frequency.exponentialRampToValueAtTime(Math.max(40, st.cutoffHz), end);

        b.filter.Q.cancelScheduledValues(now);
        b.filter.Q.setValueAtTime(b.filter.Q.value, now);
        b.filter.Q.linearRampToValueAtTime(st.q, end);

        b.dryGain.gain.cancelScheduledValues(now);
        b.dryGain.gain.setValueAtTime(Math.max(0.001, b.dryGain.gain.value), now);
        b.dryGain.gain.linearRampToValueAtTime(st.gain, end);

        b.revSend.gain.cancelScheduledValues(now);
        b.revSend.gain.setValueAtTime(b.revSend.gain.value, now);
        b.revSend.gain.linearRampToValueAtTime(st.reverbSend, end);

        if (b.panner) {
          b.panner.pan.cancelScheduledValues(now);
          b.panner.pan.setValueAtTime(b.panner.pan.value, now);
          b.panner.pan.linearRampToValueAtTime(st.pan, end);
        }
      } catch (e) {}
    };

    // Kitchen sits to the RIGHT of Puzzle (+0.55); Puzzle sits to the LEFT of Kitchen (-0.55)
    applyTarget('puzzle', activeRoom === 'puzzle', -occ.occludedPan);
    applyTarget('kitchen', activeRoom === 'kitchen', +occ.occludedPan);
    if (engineP2) engineP2.setActiveRoom(activeRoom);
  }

  function getBusState() {
    if (engineP2) return engineP2.getBusState();
    return {
      activeRoom: busState.activeRoom,
      puzzle: { ...busState.puzzle },
      kitchen: { ...busState.kitchen }
    };
  }

  function haptic(pattern) {
    if (!CONFIG.HAPTICS_ENABLED) return;
    try {
      if (global.BEMAndroidUpdater && typeof global.BEMAndroidUpdater.vibrate === 'function') {
        const ms = Array.isArray(pattern) ? pattern[0] : pattern;
        global.BEMAndroidUpdater.vibrate(Math.max(10, Math.min(250, ms | 0)));
      } else if (global.navigator && typeof global.navigator.vibrate === 'function') {
        global.navigator.vibrate(pattern);
      }
    } catch (e) {}
  }

  function tone(freq, dur, type = 'sine', vol = 0.28, slideTo = null, delay = 0, room = null) {
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const targetBus = getRoomInput(room || activeRoom);
      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freq), now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g);
      g.connect(targetBus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (e) {}
  }

  function noiseBurst(dur, filterFreq, q = 1.5, vol = 0.22, filterType = 'bandpass', delay = 0, room = null) {
    const ac = ensureAudio();
    if (!ac || !noiseBuf) return;
    try {
      const targetBus = getRoomInput(room || activeRoom);
      const now = ac.currentTime + delay;
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      const flt = ac.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(filterFreq, now);
      flt.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(targetBus);
      src.start(now);
      src.stop(now + dur + 0.02);
    } catch (e) {}
  }

  /* Continuous pitch-bent Hold-to-Squeeze whimper oscillator */
  function startSqueezeWhimper(room = 'kitchen', trauma = 0) {
    stopSqueezeWhimper();
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const targetBus = getRoomInput(room);
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = trauma >= 0.86 ? 'sine' : 'triangle';
      const baseF = trauma >= 0.86 ? 210 : 340;
      osc.frequency.setValueAtTime(baseF, ac.currentTime);
      g.gain.setValueAtTime(0.001, ac.currentTime);
      g.gain.linearRampToValueAtTime(trauma >= 0.86 ? 0.06 : 0.13, ac.currentTime + 0.08);
      osc.connect(g);
      g.connect(targetBus);
      osc.start();
      squeezeOsc = osc;
      squeezeGain = g;
    } catch (e) {}
  }

  function updateSqueezeWhimper(intensity, trauma = 0) {
    if (!ctx || !squeezeOsc || !squeezeGain) return;
    try {
      const k = Math.max(0, Math.min(1, intensity));
      const baseF = trauma >= 0.86 ? 200 : 340;
      const topF = trauma >= 0.86 ? 290 : 790;
      const trem = Math.sin(ctx.currentTime * 28) * (14 + k * 24);
      squeezeOsc.frequency.setTargetAtTime(baseF + (topF - baseF) * k + trem, ctx.currentTime, 0.03);
      squeezeGain.gain.setTargetAtTime((trauma >= 0.86 ? 0.05 : 0.11) + k * 0.07, ctx.currentTime, 0.04);
    } catch (e) {}
  }

  function stopSqueezeWhimper() {
    if (!squeezeOsc) return;
    try {
      if (ctx && squeezeGain) {
        squeezeGain.gain.setTargetAtTime(0.0005, ctx.currentTime, 0.03);
      }
      squeezeOsc.stop((ctx ? ctx.currentTime : 0) + 0.06);
    } catch (e) {}
    squeezeOsc = null;
    squeezeGain = null;
  }

  const SFX = {
    unlock: ensureAudio,
    haptic,
    setActiveRoom,
    getBusState,
    startSqueezeWhimper,
    updateSqueezeWhimper,
    stopSqueezeWhimper,

    pianoPlace(room = 'puzzle') {
      const f = CONFIG.PIANO_SCALE[chordStep % CONFIG.PIANO_SCALE.length];
      chordStep++;
      tone(f, 0.42, 'triangle', 0.28, null, 0, room);
      tone(f * 2, 0.22, 'sine', 0.09, null, 0, room);
      if (room === activeRoom) haptic(14);
    },

    pickup(room, trauma = 0) {
      const r = room || activeRoom;
      if (trauma >= 0.86) {
        // Hollow muted dissociated vocal response
        tone(175, 0.22, 'sine', 0.10, 145, 0, r);
      } else {
        tone(340, 0.09, 'sine', 0.16, 520, 0, r);
      }
      if (r === activeRoom) haptic(10);
    },

    trayClear() {
      [261.63, 329.63, 392.0, 523.25, 659.25].forEach((f, i) => {
        tone(f, 0.65, 'triangle', 0.24, null, i * 0.075, 'puzzle');
        tone(f * 2, 0.3, 'sine', 0.07, null, i * 0.075, 'puzzle');
      });
      haptic([25, 40, 45]);
    },

    scissorSnip(room) {
      const r = room || activeRoom;
      noiseBurst(0.11, 2800, 3.5, 0.28, 'bandpass', 0, r);
      tone(1400, 0.07, 'sawtooth', 0.12, 420, 0, r);
      noiseBurst(0.18, 620, 1.4, 0.26, 'lowpass', 0.06, r);
      tone(680 + Math.random() * 240, 0.26, 'sawtooth', 0.14, 290, 0.05, r);
      if (r === activeRoom) haptic([24, 22, 36]);
    },

    knifeSlash(room) {
      const r = room || activeRoom;
      noiseBurst(0.12, 3400, 2.2, 0.24, 'highpass', 0, r);
      noiseBurst(0.15, 520, 1.8, 0.24, 'lowpass', 0.04, r);
      tone(580, 0.18, 'triangle', 0.14, 240, 0.03, r);
      if (r === activeRoom) haptic(22);
    },

    abortedScore(room) {
      const r = room || activeRoom;
      // Shallow skin nick + brief startled squeak
      noiseBurst(0.08, 2200, 3.0, 0.18, 'bandpass', 0, r);
      tone(520, 0.14, 'triangle', 0.14, 680, 0.02, r);
      if (r === activeRoom) haptic(14);
    },

    cleaverChop(room = 'kitchen') {
      tone(150, 0.22, 'sine', 0.42, 42, 0, room);
      noiseBurst(0.16, 800, 1.2, 0.34, 'lowpass', 0, room);
      tone(740, 0.32, 'sawtooth', 0.16, 220, 0.04, room);
      if (room === activeRoom) haptic([40, 20, 45]);
    },

    wetSmack(room = 'kitchen', trauma = 0) {
      // Visceral wet SMACK foley for Kinetic Wall/Board Slam!
      tone(145, 0.18, 'sine', 0.44, 48, 0, room);
      noiseBurst(0.13, 950, 1.2, 0.36, 'bandpass', 0, room);
      noiseBurst(0.15, 420, 1.0, 0.28, 'lowpass', 0.02, room);
      if (trauma >= 0.86) {
        tone(190, 0.2, 'sine', 0.09, 140, 0.03, room);
      } else {
        tone(640 + Math.random() * 180, 0.22, 'sawtooth', 0.14, 310, 0.02, room);
      }
      if (room === activeRoom) haptic([35, 18, 28]);
    },

    tenderizerThud(room = 'kitchen', trauma = 0) {
      // Deep muted blunt waffle-mallet thud
      tone(118, 0.24, 'sine', 0.46, 38, 0, room);
      noiseBurst(0.16, 560, 1.3, 0.30, 'lowpass', 0, room);
      tone(trauma >= 0.86 ? 185 : 390, 0.20, 'triangle', 0.13, 170, 0.03, room);
      if (room === activeRoom) haptic([42, 20, 20]);
    },

    grinderChurn(room = 'kitchen') {
      // Continuous mechanical auger churn (audibly muffled when on Puzzle Board!)
      tone(86 + Math.random() * 16, 0.30, 'sawtooth', 0.22, 68, 0, room);
      noiseBurst(0.28, 720, 1.4, 0.20, 'bandpass', 0.02, room);
      if (room === activeRoom) haptic(12);
    },

    wetDrip(room = 'kitchen') {
      tone(880 + Math.random() * 240, 0.06, 'sine', 0.07, 420, 0, room);
    },

    minceChop(room = 'kitchen') {
      for (let i = 0; i < 4; i++) {
        noiseBurst(0.05, 1900 + i * 250, 2, 0.18, 'bandpass', i * 0.045, room);
        tone(220 + i * 35, 0.05, 'triangle', 0.15, 90, i * 0.045, room);
      }
      if (room === activeRoom) haptic([15, 25, 15, 25, 20]);
    },

    hammerSmash(room = 'kitchen') {
      tone(130, 0.28, 'sine', 0.48, 36, 0, room);
      noiseBurst(0.22, 420, 1.1, 0.36, 'lowpass', 0, room);
      tone(420, 0.2, 'sawtooth', 0.14, 140, 0.03, room);
      if (room === activeRoom) haptic([55, 25, 30]);
    },

    screwdriver(room = 'kitchen') {
      for (let i = 0; i < 3; i++) {
        tone(920 + i * 160, 0.04, 'square', 0.1, 600, i * 0.055, room);
      }
      tone(280, 0.18, 'sine', 0.26, 760, 0.16, room);
      if (room === activeRoom) haptic([14, 25, 22]);
    },

    drillWhir(room = 'kitchen') {
      tone(180, 0.24, 'sawtooth', 0.22, 320, 0, room);
      noiseBurst(0.24, 1500, 2.5, 0.2, 'bandpass', 0, room);
      if (room === activeRoom) haptic(35);
    },

    stapleClunk(room) {
      const r = room || activeRoom;
      tone(240, 0.08, 'square', 0.24, 90, 0, r);
      noiseBurst(0.07, 2600, 4, 0.24, 'bandpass', 0.02, r);
      if (r === activeRoom) haptic(28);
    },

    springBoing(room = 'kitchen') {
      tone(190, 0.34, 'sine', 0.28, 620, 0, room);
      tone(280, 0.28, 'triangle', 0.14, 480, 0.05, room);
      if (room === activeRoom) haptic(20);
    },

    torchSizzle(room = 'kitchen') {
      noiseBurst(0.28, 2200, 0.8, 0.24, 'highpass', 0, room);
      tone(110, 0.26, 'sawtooth', 0.09, 95, 0, room);
      if (room === activeRoom) haptic(18);
    },

    blenderSpin(room = 'kitchen') {
      tone(120, 0.45, 'sawtooth', 0.2, 460, 0, room);
      noiseBurst(0.45, 900, 1.5, 0.22, 'bandpass', 0, room);
      if (room === activeRoom) haptic([25, 20, 40]);
    },

    dinerBell(room = 'kitchen') {
      tone(1568, 0.72, 'sine', 0.3, null, 0, room);
      tone(3136, 0.42, 'sine', 0.14, null, 0, room);
      if (room === activeRoom) haptic(24);
    },

    hydraulicCrush(room = 'kitchen') {
      noiseBurst(0.42, 3400, 0.9, 0.18, 'highpass', 0, room);
      tone(95, 0.55, 'sawtooth', 0.34, 34, 0.22, room);
      if (room === activeRoom) haptic([65, 30, 75]);
    },

    mercyHeal(room = 'kitchen') {
      [392, 493.88, 587.33, 783.99].forEach((f, i) => tone(f, 0.4, 'sine', 0.2, null, i * 0.08, room));
      if (room === activeRoom) haptic([16, 30, 18]);
    },

    containerDrop(room) {
      const r = room || activeRoom;
      tone(340, 0.18, 'sine', 0.2, 130, 0, r);
      noiseBurst(0.12, 1200, 2, 0.16, 'bandpass', 0.09, r);
      if (r === activeRoom) haptic(22);
    },

    railSlide() {
      noiseBurst(0.32, 1600, 2.8, 0.18, 'bandpass', 0, 'ui');
      tone(220, 0.28, 'triangle', 0.14, 360, 0, 'ui');
      haptic(18);
    },

    blockScream(room, trauma = 0) {
      const r = room || activeRoom;
      if (trauma >= 0.86) {
        tone(220, 0.32, 'sine', 0.09, 160, 0, r);
        return;
      }
      const pitch = 520 + Math.random() * 280;
      tone(pitch, 0.36, 'sawtooth', 0.16, pitch * 0.48, 0, r);
      tone(pitch * 1.15, 0.28, 'triangle', 0.1, pitch * 0.6, 0.04, r);
    },

    bumpLocked() {
      tone(160, 0.14, 'square', 0.16, 110, 0, 'ui');
      haptic([20, 30, 20]);
    }
  };

  BEM.Audio = {
    CONFIG,
    SFX,
    engineP2,
    setActiveRoom,
    getBusState,
    getVoiceStats: () => (engineP2 ? engineP2.getVoiceStats() : null)
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = BEM.Audio;
})(typeof window !== 'undefined' ? window : globalThis);
