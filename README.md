# Block Eviscerate Mobile

An offline-first stylized Orthographic 3D mobile cutting-block puzzle and 10-loop chaotic kitchen toy.

## Core Design
- **Stylized Orthographic 3D Engine**: `THREE.OrthographicCamera`, dynamic 2D polygon-to-3D `THREE.ExtrudeGeometry`, procedural MatCap candy-jelly and wet-meat materials, and rigid-body kitchen physics.
- **Unlimited Main-Board Cutting**: Endless exact-cover `4x4` to `7x7` boards with live hints and zero cut-count limits.
- **Slideable Container to Kitchen**: Leftover and cut-off blocks enter a rail-mounted Container instead of a trash bin. Slide the Container right to move blocks into the Kitchen.
- **Zero Progression**: All 14 tools and all 10 gameplay loops stay open from minute one. Logical physical preconditions apply (for example, the Kitchen needs at least one tossed block).
- **Full Theatrical Cutscenes & Procedural Audio**: 2 to 5 second dramatic camera swoops with a Skip button, plus 100% WebAudio synthesis and phone haptics.
- **100% Offline + Manual In-App GitHub Updater**: Plays completely offline. Tapping **Check for Updates** queries `Rafi-1405/Block_evicerate_mobile` releases, downloads the APK inside the app, and launches the Android installer directly.

## The 10 Zero-Progression Gameplay Loops
1. **Kitchen Prep Counter**: Freeform slicing, mincing, grating, hammering, and torching on the butcher board.
2. **Mincer & Mold Press**: Compress minced cubes into stitched Franken-Blocks and send them left to the puzzle tray.
3. **Crazy Diner Window**: Ring the bell so a giant 3D Block Critic rates your dish and drops bonus blocks.
4. **Hardware Disassembly Bench**: Unscrew living eyes, drill holes, twist shapes, staple hybrids, or add hopping spring legs.
5. **Splat & Juice Distillery**: Blend scraps into Ice-Slick, Glue-Trap, or Rubber-Bounce physics sauces.
6. **Hot Griddle & Blowtorch**: Sear and crisp blocks until one hammer tap shatters them.
7. **Hydraulic Compactor Wall**: Crush two or more pieces flat into mosaic tiles for the workshop trophy wall.
8. **Mercy Patch-Up Mat**: Bandage hurt blocks so they cheer and return as flexible tray helpers.
9. **Conveyor Belt Switch**: Flip the brass table switch anytime to slice or grab moving blocks.
10. **Fidget Physics Bowl**: Tip blocks, minced cubes, and loose eyes into a 3D glass bowl and shake or tilt your phone.

## Run Locally
Serve `www/` on any local HTTP server or open `www/index.html` directly.

## Build & Publish Android APK
1. Open `android/` in Android Studio or run `gradle -p android assembleRelease`.
2. Push a Git tag such as `v1.0.1` to trigger `.github/workflows/release-apk.yml`.
3. The workflow builds the minimal APK and publishes it to GitHub Releases for the in-app updater.
