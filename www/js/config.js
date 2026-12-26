/* Block Eviscerate Mobile — Master Configuration (v1.1.0)
 * Style note: Stylized Orthographic 3D (Three.js + Procedural MatCap).
 * Zero Red Blood / Chroma-Juice Only across all bruises, cuts, puddles, and residue.
 * Cute glossy living blocks meet dark-comedy chroma-jelly interiors, 1:1 UV-locked
 * anatomical face bisection, plastic trauma deformation, and persistent dual-room world state.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    APP_NAME: 'Block Eviscerate',
    APP_VERSION: '1.1.1',
    GITHUB_REPO: 'Rafi-1405/Block_evicerate_mobile',
    SAVE_KEY: 'bem.state.v2',

    // Vivid glossy candy-jelly exterior palette (12 distinct living chroma hues)
    PALETTE: [
      '#ff6347', // coral tangerine
      '#ff9632', // sunny orange
      '#ffc933', // lemon drop
      '#9bd638', // lime gummy
      '#39c46a', // mint jelly
      '#1cb8ac', // teal soda
      '#34aef2', // sky blue
      '#4f78ff', // cobalt berry
      '#8462f5', // grape jam
      '#c362ef', // orchid jelly
      '#ff5ca8', // bubble gum
      '#f26d85'  // guava pink
    ],

    // Board geometry (world units)
    BOARD: {
      insetWorld: 4.3,     // inner playable square size stays constant across 4x4..7x7
      railWidth: 0.30,
      railHeight: 0.40,
      surfY: 0.14,
      sizes: [4, 5, 6, 7],
      defaultSize: 4
    },

    // ExtrudeGeometry parameters (scaled cleanly to world units; preserves crisp bevels)
    SLAB: {
      depth: 0.36,
      bevelThickness: 0.052,
      bevelSize: 0.034,
      bevelSegments: 3,
      curveSegments: 10,
      minHeight: 0.08
    },

    // Station world X anchors (seamless horizontal 3D workshop!)
    STATIONS: {
      puzzleX: 0.45,            // slight right shift frames Tray + full Container cleanly on portrait mobile
      containerRailMinX: 3.35,  // tucked right beside tray so it never looks like a severed grey box!
      containerRailMaxX: 9.8,
      kitchenX: 13.5,
      bowlX: 25.5
    },

    // Orthographic camera defaults (aspect-aware framing computed in engine3d.js)
    CAMERA: {
      frustumSize: 13.8,
      minVisibleWidthPuzzle: 7.45,
      minVisibleWidthKitchen: 9.8,
      minVisibleWidthBowl: 6.8,
      minZoom: 0.58,
      maxZoom: 2.45,
      defaultYaw: 0.0,
      defaultPitch: 1.06,  // ~61 deg crisp orthographic view with clear vertical staging margin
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
      maxParticles: 240,
      maxDiceCubes: 160,
      maxPuddles: 56,
      maxTrayStains: 42,
      maxRibbons: 72
    },

    // Module 6: Auto-Grinding Meat Grinder & Wall-Occlusion Audio
    GRINDER: {
      xOffset: -3.25,     // relative to kitchenX
      zPos: 0.45,
      hopperRadius: 0.95,
      jobDurationSec: 5.5,
      ribbonsPerJob: 7,
      churnIntervalSec: 0.34,
      screamIntervalSec: 1.15
    },

    AUDIO_OCCLUSION: {
      activeCutoffHz: 20000,
      occludedCutoffHz: 540,  // 480Hz - 650Hz low-pass through room wall
      occludedQ: 1.2,
      activeGain: 1.0,
      occludedGain: 0.25,     // ~ -12 dB (within -10dB to -14dB)
      occludedPan: 0.55,      // stereo pan toward adjacent room wall
      occludedReverbSend: 0.32,
      rampSec: 0.18           // 180ms smooth unmuffle ramp
    },

    // Module 8: Sub-Lethal Trauma, Plastic Deformation & Bruising
    DEFORM: {
      segsPerUnit: 5,         // 4-6 deformable vertices per grid unit edge
      yieldThreshold: 0.32,   // impacts above this bake permanent plastic dentOffsets[]
      maxDentRatio: 0.34,     // prevents self-intersection on deep dents
      bruiseLightnessDelta: -0.28,
      bruiseHueShiftDeg: 12,
      wetnessInitialSec: 14.0,
      puddleDrySec: 12.0,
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

    // Full theatrical cutscenes (2.0s - 4.0s) with Skip support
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

    // All 15 tools available from minute 1 (zero progression!)
    TOOLS: [
      { id: 'hand',        name: 'Hand',        icon: '✋', scope: 'both',    gesture: 'drag',   cat: 'move',     desc: 'Pick up, slam hard, or hold-to-squeeze blocks' },
      { id: 'scissors',    name: 'Scissors',    icon: '✂️', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: '1:1 UV-locked face cuts; short pinch leaves score line' },
      { id: 'knife',       name: 'Chef Knife',  icon: '🔪', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: 'Clean arbitrary-angle slices; shallow nick scores skin' },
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

    // 3 Splat & Juice Distillery physics sauces
    SAUCES: {
      ice:    { id: 'ice',    name: 'Ice-Slick Glaze',  color: '#63d8ff', friction: 0.975, bounce: 0.35, desc: 'Blocks glide smoothly across the table' },
      glue:   { id: 'glue',   name: 'Glue-Trap Syrup',  color: '#ffbe3b', friction: 0.62,  bounce: 0.08, desc: 'Sticky syrup snaps & holds squirming blocks' },
      bounce: { id: 'bounce', name: 'Rubber Juice',     color: '#6cf058', friction: 0.91,  bounce: 0.86, desc: 'Blocks ricochet wildly with elastic bounce' }
    },

    // Mold Press shapes cast from minced cubes
    MOLDS: [
      { id: 'plug1',  name: '1x1 Plug',   cells: [[0, 0]] },
      { id: 'bar2',   name: '2x1 Bar',    cells: [[0, 0], [1, 0]] },
      { id: 'ell3',   name: 'Mini L',     cells: [[0, 0], [0, 1], [1, 1]] },
      { id: 'tee4',   name: 'Franken T',  cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
      { id: 'sq4',    name: '2x2 Patty',  cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }
    ],

    // All 10 zero-progression branch loops & their logical preconditions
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
