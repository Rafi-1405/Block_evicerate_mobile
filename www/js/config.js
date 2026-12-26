/* Block Eviscerate Mobile — Master Configuration (v1.3.0 Phase 2 + Phase 3 Immersive Overhaul)
 * Style note: Stylized Orthographic 3D (Three.js r128 PBR + Custom GLSL onBeforeCompile).
 * Living Dermis Skin (normal/roughness pores + SSS + real-time skin-tenting) +
 * 4-Layer Wet Meat Cross-Sections + Verlet 3D Sinew Bridges + End-Grain Shadowed Kitchen.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    APP_NAME: 'Block Eviscerate',
    APP_VERSION: '1.3.0',
    GITHUB_REPO: 'Rafi-1405/Block_evicerate_mobile',
    SAVE_KEY: 'bem.state.v2',

    // Vivid living block dermis palette (12 distinct organic hues)
    PALETTE: [
      '#ff6347', // coral tangerine
      '#ff9632', // sunny orange
      '#ffc933', // lemon drop
      '#9bd638', // lime gummy
      '#39c46a', // mint dermis
      '#1cb8ac', // teal soda
      '#34aef2', // sky blue
      '#4f78ff', // cobalt berry
      '#8462f5', // grape jam
      '#c362ef', // orchid dermis
      '#ff5ca8', // bubble gum
      '#f26d85'  // guava pink
    ],

    // Board geometry (world units)
    BOARD: {
      insetWorld: 4.3,
      railWidth: 0.30,
      railHeight: 0.40,
      surfY: 0.14,
      sizes: [4, 5, 6, 7],
      defaultSize: 4
    },

    // Phase 1 Orthographic Visibility Rule: pronounced organic bevels (bevelSegments >= 4)
    SLAB: {
      depth: 0.38,
      bevelThickness: 0.082,
      bevelSize: 0.064,
      bevelSegments: 5,
      curveSegments: 10,
      minHeight: 0.09
    },

    // Phase 1 PBR, Custom GLSL, Skin-Tenting, Verlet Sinews & Shadow Rig Parameters
    PBR_RENDER: {
      meatMode: 'chroma-meat', // 'chroma-meat' (block HSL derived) | 'raw-anatomical' (crimson switch)
      skinRoughness: 0.42,
      skinClearcoat: 0.25,
      skinClearcoatRoughness: 0.22,
      skinNormalScale: 0.42,
      sssStrength: 0.38,
      meatRoughness: 0.15,
      meatClearcoat: 1.0,
      meatClearcoatRoughness: 0.08,
      cutNoiseDisplacement: 0.036,
      cutJaggedSteps: 7,       // >= 4 multi-octave organic jagged subdivisions along blade path
      cutJaggedAmp: 0.052,
      tentRadius: 0.78,
      tentDepth: 0.11,
      sinewMinCount: 6,
      sinewMaxCount: 10,
      sinewRecoilSec: 0.18,    // controlled 180ms micro-recoil stretch before sequential snap
      sinewSnapEndSec: 0.36,
      shadowMapSize: 1024
    },

    // Station world X anchors (seamless horizontal 3D workshop!)
    STATIONS: {
      puzzleX: 0.45,
      containerRailMinX: 3.35,
      containerRailMaxX: 9.8,
      kitchenX: 13.5,
      bowlX: 25.5
    },

    // Orthographic camera defaults
    CAMERA: {
      frustumSize: 13.8,
      minVisibleWidthPuzzle: 7.45,
      minVisibleWidthKitchen: 9.8,
      minVisibleWidthBowl: 6.8,
      minZoom: 0.58,
      maxZoom: 2.45,
      defaultYaw: 0.0,
      defaultPitch: 1.04,
      minPitch: 0.32,
      maxPitch: 1.48,
      distance: 18
    },

    // 3D rigid-body physics for Kitchen & Fidget Bowl
    PHYSICS: {
      gravity: -24,
      bounce: 0.44,
      friction: 0.88,
      angDamping: 0.9,
      boardHalfW: 3.35,
      boardHalfD: 2.35,
      bowlRadius: 2.55,
      slamThreshold: 6.2,
      maxParticles: 96,
      maxDiceCubes: 64,
      maxPuddles: 48,
      maxTrayStains: 42,
      maxRibbons: 36
    },

    // Module 6: Auto-Grinding Meat Grinder & Wall-Occlusion Audio
    GRINDER: {
      xOffset: -3.15,
      zPos: 0.42,
      hopperRadius: 1.02,
      jobDurationSec: 5.5,
      ribbonsPerJob: 8,
      churnIntervalSec: 0.34,
      screamIntervalSec: 1.15
    },

    AUDIO_OCCLUSION: {
      activeCutoffHz: 20000,
      occludedCutoffHz: 520,
      occludedQ: 1.2,
      activeGain: 1.0,
      occludedGain: 0.25,
      occludedPan: 0.58,
      occludedReverbSend: 0.34,
      rampSec: 0.18
    },

    // Module 8 & Phase 1: Sub-Lethal Trauma, Plastic Deformation & 3-Second Viscous Stain Drying
    DEFORM: {
      segsPerUnit: 5,
      yieldThreshold: 0.32,
      maxDentRatio: 0.34,
      bruiseLightnessDelta: -0.28,
      bruiseHueShiftDeg: 12,
      wetnessInitialSec: 12.0,
      puddleDrySec: 3.0,      // viscous splashes darken/matte over 3.0s as they dry!
      squeezeHoldSec: 0.22,
      tenderizerStiffnessMult: 0.65,
      minSpringStiffness: 0.18
    },

    TRAUMA: {
      rattledMin: 0.26,
      traumatizedMin: 0.56,
      dissociatedMin: 0.86,
      cutDelta: 0.30,
      slamDelta: 0.22,
      abortedCutDelta: 0.16,
      tenderizerDelta: 0.20,
      squeezePerSec: 0.19,
      witnessGrinderPerSec: 0.09
    },

    CUTSCENES: {
      enabled: true,
      arrivalDur: 2.2,
      heroCutDur: 2.3,
      trayClearDur: 2.4,
      railRideDur: 2.1,
      dinerCriticDur: 3.2,
      hydraulicDur: 2.9,
      mercyDur: 2.2,
      moldCastDur: 2.3
    },

    TOOLS: [
      { id: 'hand',        name: 'Hand',        icon: '✋', scope: 'both',    gesture: 'drag',   cat: 'move',     desc: 'Pick up, slam hard, or hold-to-squeeze blocks' },
      { id: 'scissors',    name: 'Scissors',    icon: '✂️', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: 'Tents & whitens skin, then slices 4-layer wet meat' },
      { id: 'knife',       name: 'Chef Knife',  icon: '🔪', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: 'Organic jagged cuts with snapping 3D sinew strands' },
      { id: 'cleaver',     name: 'Cleaver',     icon: '🪓', scope: 'kitchen', gesture: 'swipe',  cat: 'cut',      desc: 'Heavy chop or toggle Flat-Slap for blunt bruises' },
      { id: 'tenderizer',  name: 'Tenderizer',  icon: '🥩', scope: 'kitchen', gesture: 'tap',    cat: 'smash',    desc: 'Waffle-dent & bruise without severing; softens stiffness' },
      { id: 'mincer',      name: 'Mincer',      icon: '⚙️', scope: 'kitchen', gesture: 'tap',    cat: 'cut',      desc: 'Dice any block into tumbling 3D minced cubes' },
      { id: 'grater',      name: 'Grater',      icon: '🧀', scope: 'kitchen', gesture: 'scrub',  cat: 'cut',      desc: 'Scrub blocks into shredded chroma ribbons & crumbs' },
      { id: 'hammer',      name: 'Hammer',      icon: '🔨', scope: 'kitchen', gesture: 'tap',    cat: 'smash',    desc: 'Smash flat with permanent dents or shatter crisps' },
      { id: 'screwdriver', name: 'Screwdriver', icon: '🪛', scope: 'kitchen', gesture: 'circle', cat: 'hardware', desc: 'Unscrew living eyes & bolts right off a block' },
      { id: 'drill',       name: 'Power Drill', icon: '🔫', scope: 'kitchen', gesture: 'hold',   cat: 'hardware', desc: 'Bore smoking holes and spin chunks off blocks' },
      { id: 'wrench',      name: 'Wrench',      icon: '🔧', scope: 'kitchen', gesture: 'circle', cat: 'hardware', desc: 'Twist, bend, and stretch-fissure block geometry' },
      { id: 'stapler',     name: 'Stapler',     icon: '📎', scope: 'kitchen', gesture: 'swipe',  cat: 'hardware', desc: 'Swipe across two fragments to bolt them into a hybrid' },
      { id: 'spring',      name: 'Spring Kit',  icon: '🌀', scope: 'kitchen', gesture: 'tap',    cat: 'hardware', desc: 'Attach bouncy spring legs so blocks hop around' },
      { id: 'torch',       name: 'Blowtorch',   icon: '🔥', scope: 'kitchen', gesture: 'hold',   cat: 'heat',     desc: 'Sear, smoke, shrink, and crisp blocks into brittle chips' },
      { id: 'bandage',     name: 'Patch-Up',    icon: '🩹', scope: 'kitchen', gesture: 'tap',    cat: 'mercy',    desc: 'Stitch & soothe traumatized blocks into tray helpers' }
    ],

    SAUCES: {
      ice:    { id: 'ice',    name: 'Ice-Slick Glaze',  color: '#63d8ff', friction: 0.975, bounce: 0.35, desc: 'Blocks glide smoothly across the table' },
      glue:   { id: 'glue',   name: 'Glue-Trap Syrup',  color: '#ffbe3b', friction: 0.62,  bounce: 0.08, desc: 'Sticky syrup snaps & holds squirming blocks' },
      bounce: { id: 'bounce', name: 'Rubber Juice',     color: '#6cf058', friction: 0.91,  bounce: 0.86, desc: 'Blocks ricochet wildly with elastic bounce' }
    },

    MOLDS: [
      { id: 'plug1',  name: '1x1 Plug',   cells: [[0, 0]] },
      { id: 'bar2',   name: '2x1 Bar',    cells: [[0, 0], [1, 0]] },
      { id: 'ell3',   name: 'Mini L',     cells: [[0, 0], [0, 1], [1, 1]] },
      { id: 'tee4',   name: 'Franken T',  cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
      { id: 'sq4',    name: '2x2 Patty',  cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }
    ],

    LOOPS: [
      { id: 'kitchen',   name: 'Kitchen Prep',      need: 'Toss at least 1 block into the Container' },
      { id: 'mold',      name: 'Mold Press',        need: 'Mince, grind, or smash blocks into pulp first' },
      { id: 'diner',     name: 'Crazy Diner',       need: 'Prepare at least 1 block piece in Kitchen' },
      { id: 'hardware',  name: 'Hardware Bench',    need: 'Bring a block into the Kitchen' },
      { id: 'distill',   name: 'Juice Distillery',  need: 'Drop scraps or juice into the Blender' },
      { id: 'griddle',   name: 'Griddle & Torch',   need: 'Place a block piece on the Kitchen board' },
      { id: 'hydraulic', name: 'Hydraulic Press',   need: 'Have 2+ scraps or blocks in the Kitchen' },
      { id: 'mercy',     name: 'Mercy Patch-Up',    need: 'Have a cut, dented, or bruised block in Kitchen' },
      { id: 'conveyor',  name: 'Conveyor Switch',   need: 'Flip the brass table switch anytime' },
      { id: 'bowl',      name: 'Fidget Bowl',       need: 'Have blocks, eyes, or cubes to tip in' }
    ]
  };

  BEM.CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
