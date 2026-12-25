/* Block Eviscerate Mobile — Master Configuration
 * Style note: Stylized Orthographic 3D (Three.js + Procedural MatCap).
 * Cute glossy living blocks meet dark-comedy wet meat interiors, juice splatters,
 * and tactile workshop/kitchen tools. Zero progression locks; logical preconditions only.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    APP_NAME: 'Block Eviscerate',
    APP_VERSION: '1.0.0',
    GITHUB_REPO: 'Rafi-1405/Block_evicerate_mobile',
    SAVE_KEY: 'bem.state.v1',

    // Vivid glossy candy-jelly exterior palette (12 distinct living colors)
    PALETTE: [
      '#ff5a48', // coral red
      '#ff9632', // tangerine
      '#ffc933', // sunny lemon
      '#9bd638', // lime gummy
      '#39c46a', // mint jelly
      '#1cb8ac', // teal soda
      '#34aef2', // sky blue
      '#4f78ff', // cobalt berry
      '#8462f5', // grape jam
      '#c362ef', // orchid jelly
      '#ff5ca8', // bubble gum
      '#e03a62'  // cherry crimson
    ],

    // Board geometry (world units)
    BOARD: {
      insetWorld: 4.4,     // inner playable square size stays constant across 4x4..7x7
      railWidth: 0.34,
      railHeight: 0.42,
      surfY: 0.14,
      sizes: [4, 5, 6, 7],
      defaultSize: 4
    },

    // ExtrudeGeometry parameters (scaled cleanly to world units; preserves 3:2 bevel ratio)
    SLAB: {
      depth: 0.36,
      bevelThickness: 0.055,
      bevelSize: 0.038,
      bevelSegments: 3,
      curveSegments: 12,
      minHeight: 0.08
    },

    // Station world X anchors (seamless horizontal 3D workshop!)
    STATIONS: {
      puzzleX: 0,
      containerRailMinX: 3.65,
      containerRailMaxX: 9.8,
      kitchenX: 13.5,
      bowlX: 25.5
    },

    // Orthographic camera defaults
    CAMERA: {
      frustumSize: 14.0,
      minZoom: 0.58,
      maxZoom: 2.45,
      defaultYaw: 0.0,
      defaultPitch: 0.96,  // ~55 deg crisp orthographic isometric view
      minPitch: 0.28,
      maxPitch: 1.48,
      distance: 18
    },

    // 3D rigid-body physics for Kitchen & Fidget Bowl
    PHYSICS: {
      gravity: -24,
      bounce: 0.44,
      friction: 0.88,
      angDamping: 0.9,
      boardHalfW: 3.4,
      boardHalfD: 2.35,
      bowlRadius: 2.55,
      maxParticles: 240,
      maxDiceCubes: 160,
      maxStains: 64
    },

    // Full theatrical cutscenes (2.0s - 4.2s) with Skip support
    CUTSCENES: {
      enabled: true,
      arrivalDur: 2.4,
      heroCutDur: 2.5,
      trayClearDur: 2.6,
      railRideDur: 2.3,
      dinerCriticDur: 3.4,
      hydraulicDur: 3.1,
      mercyDur: 2.4,
      moldCastDur: 2.5
    },

    // All 14 tools available from minute 1 (zero progression!)
    TOOLS: [
      { id: 'hand',        name: 'Hand',        icon: '✋', scope: 'both',    gesture: 'drag',   cat: 'move',     desc: 'Pick up, place, toss, or slide Container' },
      { id: 'scissors',    name: 'Scissors',    icon: '✂️', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: 'Unlimited cuts on tray seams or freeform in Kitchen' },
      { id: 'knife',       name: 'Chef Knife',  icon: '🔪', scope: 'both',    gesture: 'swipe',  cat: 'cut',      desc: 'Razor-clean arbitrary-angle 2D-to-3D slices' },
      { id: 'cleaver',     name: 'Cleaver',     icon: '🪓', scope: 'kitchen', gesture: 'swipe',  cat: 'cut',      desc: 'Heavy double-chop slam with huge meat splatter' },
      { id: 'mincer',      name: 'Mincer',      icon: '⚙️', scope: 'kitchen', gesture: 'tap',    cat: 'cut',      desc: 'Dice any block into tumbling 3D minced cubes' },
      { id: 'grater',      name: 'Grater',      icon: '🧀', scope: 'kitchen', gesture: 'scrub',  cat: 'cut',      desc: 'Scrub blocks into fine shredded ribbons & crumbs' },
      { id: 'hammer',      name: 'Hammer',      icon: '🔨', scope: 'kitchen', gesture: 'tap',    cat: 'smash',    desc: 'Smash flat (squish height, widen footprint) or shatter crisps' },
      { id: 'screwdriver', name: 'Screwdriver', icon: '🪛', scope: 'kitchen', gesture: 'circle', cat: 'hardware', desc: 'Unscrew living eyes & bolts right off a block' },
      { id: 'drill',       name: 'Power Drill', icon: '🔫', scope: 'kitchen', gesture: 'hold',   cat: 'hardware', desc: 'Bore smoking holes and spin chunks off blocks' },
      { id: 'wrench',      name: 'Wrench',      icon: '🔧', scope: 'kitchen', gesture: 'circle', cat: 'hardware', desc: 'Twist, bend, and stretch block geometry' },
      { id: 'stapler',     name: 'Stapler',     icon: '📎', scope: 'kitchen', gesture: 'swipe',  cat: 'hardware', desc: 'Swipe across two fragments to bolt them into a hybrid' },
      { id: 'spring',      name: 'Spring Kit',  icon: '🌀', scope: 'kitchen', gesture: 'tap',    cat: 'hardware', desc: 'Attach bouncy spring legs so blocks hop around' },
      { id: 'torch',       name: 'Blowtorch',   icon: '🔥', scope: 'kitchen', gesture: 'hold',   cat: 'heat',     desc: 'Sear, smoke, shrink, and crisp blocks into brittle chips' },
      { id: 'bandage',     name: 'Patch-Up',    icon: '🩹', scope: 'kitchen', gesture: 'tap',    cat: 'mercy',    desc: 'Stitch & heal crying blocks into flexing tray helpers' }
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
      { id: 'mold',      name: 'Mold Press',        need: 'Mince or smash blocks into pulp first' },
      { id: 'diner',     name: 'Crazy Diner',       need: 'Prepare at least 1 block piece in Kitchen' },
      { id: 'hardware',  name: 'Hardware Bench',    need: 'Bring a block into the Kitchen' },
      { id: 'distill',   name: 'Juice Distillery',  need: 'Drop scraps or juice into the Blender' },
      { id: 'griddle',   name: 'Griddle & Torch',   need: 'Place a block piece on the Kitchen board' },
      { id: 'hydraulic', name: 'Hydraulic Press',   need: 'Have 2+ scraps or blocks in the Kitchen' },
      { id: 'mercy',     name: 'Mercy Patch-Up',    need: 'Have a cut or bruised block in Kitchen' },
      { id: 'conveyor',  name: 'Conveyor Switch',   need: 'Flip the brass table switch anytime' },
      { id: 'bowl',      name: 'Fidget Bowl',       need: 'Have blocks, eyes, or cubes to tip in' }
    ]
  };

  BEM.CONFIG = CONFIG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
})(typeof window !== 'undefined' ? window : globalThis);
