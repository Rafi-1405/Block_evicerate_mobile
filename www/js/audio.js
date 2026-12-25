/* Block Eviscerate Mobile — 100% Procedural WebAudio Synth & Phone Haptics
 * Zero external MP3/WAV assets. Synthesizes warm reactive grand piano chords,
 * visceral cut/squelch/hammer/drill/torch/bell/scream SFX, and vibration haptics.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MASTER_VOL: 0.36,
    HAPTICS_ENABLED: true,
    SOUND_ENABLED: true,
    // Warm C-major / A-minor pentatonic piano notes (Hz)
    PIANO_SCALE: [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99]
  };

  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let chordStep = 0;

  function ensureAudio() {
    if (!CONFIG.SOUND_ENABLED) return null;
    if (!ctx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = CONFIG.MASTER_VOL;
        master.connect(ctx.destination);
        // Reusable 1-second white noise buffer
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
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

  function tone(freq, dur, type = 'sine', vol = 0.28, slideTo = null, delay = 0) {
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(vol, now + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(g); g.connect(master);
      osc.start(now); osc.stop(now + dur + 0.02);
    } catch (e) {}
  }

  function noiseBurst(dur, filterFreq, q = 1.5, vol = 0.22, filterType = 'bandpass', delay = 0) {
    const ac = ensureAudio();
    if (!ac || !noiseBuf) return;
    try {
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
      src.connect(flt); flt.connect(g); g.connect(master);
      src.start(now); src.stop(now + dur + 0.02);
    } catch (e) {}
  }

  const SFX = {
    unlock: ensureAudio,
    haptic,

    pianoPlace() {
      const f = CONFIG.PIANO_SCALE[chordStep % CONFIG.PIANO_SCALE.length];
      chordStep++;
      tone(f, 0.42, 'triangle', 0.28);
      tone(f * 2, 0.22, 'sine', 0.09);
      haptic(14);
    },

    pickup() {
      tone(340, 0.09, 'sine', 0.16, 520);
      haptic(10);
    },

    trayClear() {
      [261.63, 329.63, 392.0, 523.25, 659.25].forEach((f, i) => {
        tone(f, 0.65, 'triangle', 0.24, null, i * 0.075);
        tone(f * 2, 0.3, 'sine', 0.07, null, i * 0.075);
      });
      haptic([25, 40, 45]);
    },

    scissorSnip() {
      // Metallic rasp + wet fleshy tear + tiny block squeal
      noiseBurst(0.11, 2800, 3.5, 0.28, 'bandpass');
      tone(1400, 0.07, 'sawtooth', 0.12, 420);
      noiseBurst(0.18, 620, 1.4, 0.26, 'lowpass', 0.06);
      tone(680 + Math.random() * 240, 0.26, 'sawtooth', 0.14, 290, 0.05);
      haptic([24, 22, 36]);
    },

    knifeSlash() {
      noiseBurst(0.12, 3400, 2.2, 0.24, 'highpass');
      noiseBurst(0.15, 520, 1.8, 0.24, 'lowpass', 0.04);
      tone(580, 0.18, 'triangle', 0.14, 240, 0.03);
      haptic(22);
    },

    cleaverChop() {
      tone(150, 0.22, 'sine', 0.42, 42);
      noiseBurst(0.16, 800, 1.2, 0.34, 'lowpass');
      tone(740, 0.32, 'sawtooth', 0.16, 220, 0.04);
      haptic([40, 20, 45]);
    },

    minceChop() {
      for (let i = 0; i < 4; i++) {
        noiseBurst(0.05, 1900 + i * 250, 2, 0.18, 'bandpass', i * 0.045);
        tone(220 + i * 35, 0.05, 'triangle', 0.15, 90, i * 0.045);
      }
      haptic([15, 25, 15, 25, 20]);
    },

    hammerSmash() {
      tone(130, 0.28, 'sine', 0.48, 36);
      noiseBurst(0.22, 420, 1.1, 0.36, 'lowpass');
      tone(420, 0.2, 'sawtooth', 0.14, 140, 0.03);
      haptic([55, 25, 30]);
    },

    screwdriver() {
      for (let i = 0; i < 3; i++) {
        tone(920 + i * 160, 0.04, 'square', 0.1, 600, i * 0.055);
      }
      // Eye pop boing!
      tone(280, 0.18, 'sine', 0.26, 760, 0.16);
      haptic([14, 25, 22]);
    },

    drillWhir() {
      tone(180, 0.24, 'sawtooth', 0.22, 320);
      noiseBurst(0.24, 1500, 2.5, 0.2, 'bandpass');
      haptic(35);
    },

    stapleClunk() {
      tone(240, 0.08, 'square', 0.24, 90);
      noiseBurst(0.07, 2600, 4, 0.24, 'bandpass', 0.02);
      haptic(28);
    },

    springBoing() {
      tone(190, 0.34, 'sine', 0.28, 620);
      tone(280, 0.28, 'triangle', 0.14, 480, 0.05);
      haptic(20);
    },

    torchSizzle() {
      noiseBurst(0.28, 2200, 0.8, 0.24, 'highpass');
      tone(110, 0.26, 'sawtooth', 0.09, 95);
      haptic(18);
    },

    blenderSpin() {
      tone(120, 0.45, 'sawtooth', 0.2, 460);
      noiseBurst(0.45, 900, 1.5, 0.22, 'bandpass');
      haptic([25, 20, 40]);
    },

    dinerBell() {
      tone(1568, 0.72, 'sine', 0.3);
      tone(3136, 0.42, 'sine', 0.14);
      haptic(24);
    },

    hydraulicCrush() {
      noiseBurst(0.42, 3400, 0.9, 0.18, 'highpass'); // steam hiss
      tone(95, 0.55, 'sawtooth', 0.34, 34, 0.22);
      haptic([65, 30, 75]);
    },

    mercyHeal() {
      [392, 493.88, 587.33, 783.99].forEach((f, i) => tone(f, 0.4, 'sine', 0.2, null, i * 0.08));
      haptic([16, 30, 18]);
    },

    containerDrop() {
      tone(340, 0.18, 'sine', 0.2, 130);
      noiseBurst(0.12, 1200, 2, 0.16, 'bandpass', 0.09);
      haptic(22);
    },

    railSlide() {
      noiseBurst(0.32, 1600, 2.8, 0.18, 'bandpass');
      tone(220, 0.28, 'triangle', 0.14, 360);
      haptic(18);
    },

    blockScream() {
      const pitch = 520 + Math.random() * 280;
      tone(pitch, 0.36, 'sawtooth', 0.16, pitch * 0.48);
      tone(pitch * 1.15, 0.28, 'triangle', 0.1, pitch * 0.6, 0.04);
    },

    bumpLocked() {
      tone(160, 0.14, 'square', 0.16, 110);
      haptic([20, 30, 20]);
    }
  };

  BEM.Audio = { CONFIG, SFX };
})(typeof window !== 'undefined' ? window : globalThis);
