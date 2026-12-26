/* Automated Verification Suite for Block Eviscerate Mobile (v1.1.0)
 * Verifies:
 * - Endless exact-cover generation & unlimited cutting
 * - Concave 2D-to-3D polygon slicing
 * - Module 6: Persistent WorldStateStore, off-screen Meat Grinder, drying puddles, blade grime, tray stains & wall-occluded audio bus
 * - Module 7: 1:1 UV-locked Anatomical Face-Bisection (Anti-Mitosis Rule) & faceless offcuts
 * - Module 8: Subdivided plastic dentOffsets[], waffle tenderizer stiffness softening, kinetic slams, aborted scores, 4-tier trauma & Zero Red Blood
 * - Mobile Puzzle Board wooden-frame rail-exclusion physics & offline bundle budget
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');

// Load core pure-JS + Phase 2 modules into globalThis.BEM in exact index.html boot order
const CONFIG = require(path.join(www, 'js', 'config.js'));
const THREE = require(path.join(www, 'vendor', 'three.min.js'));
globalThis.THREE = THREE;
const Phase2Contract = require(path.join(www, 'js', 'phase2Contract.js'));
const WorldStore = require(path.join(www, 'js', 'worldstore.js'));
const PermanenceP2 = require(path.join(www, 'js', 'permanenceP2.js'));
const PolyCut = require(path.join(www, 'js', 'polycut.js'));
const Puzzle = require(path.join(www, 'js', 'puzzle.js'));
const PBR = require(path.join(www, 'js', 'matcap.js'));
const ShadersVisceraP2 = require(path.join(www, 'js', 'shadersVisceraP2.js'));
const FaceTraumaP2 = require(path.join(www, 'js', 'faceTraumaP2.js'));
const AudioEngineP2 = require(path.join(www, 'js', 'audioEngineP2.js'));
const AudioMod = require(path.join(www, 'js', 'audio.js'));
const Physics3D = require(path.join(www, 'js', 'physics3d.js'));
const ToolsGridJuiceP2 = require(path.join(www, 'js', 'toolsGridJuiceP2.js'));
const LimbsAnimP3 = require(path.join(www, 'js', 'limbsAnimP3.js'));
const CutStage3DModelsP3 = require(path.join(www, 'js', 'cutStage3DModelsP3.js'));
const PickupDripP3 = require(path.join(www, 'js', 'pickupDripP3.js'));
const SceneKitchenP3 = require(path.join(www, 'js', 'sceneKitchenP3.js'));
const FacesMod = require(path.join(www, 'js', 'faces.js'));
const Updater = require(path.join(www, 'js', 'updater.js'));

const results = {};

// 1. Endless Generator & Exact-Cover Solvability across 4x4, 5x5, 6x6, 7x7, shuffle
let boardsChecked = 0;
for (const size of [4, 5, 6, 7, 'shuffle']) {
  for (let b = 1; b <= 8; b++) {
    const lvl = Puzzle.generateEndlessLevel({ boardNum: b, size });
    assert.ok(lvl.n >= 4 && lvl.n <= 7, 'valid grid size');
    assert.ok(lvl.pieces.length >= 4, 'has pieces');
    assert.ok(Puzzle.verifyConstructiveSolution(lvl), `Board #${b} size=${size} constructive exact-cover failed`);
    if (lvl.n <= 5) {
      const units = lvl.pieces.map(p => Puzzle.solverUnit(p.cells, p.w, p.h, true));
      const solved = Puzzle.solveTiling(lvl.n, null, units, 2, 180000);
      assert.ok(solved.ok, `Board #${b} size=${size} exact-cover solver must pass`);
    }
    boardsChecked++;
  }
}
results.endlessBoardsVerified = boardsChecked;

// 2. Unlimited multi-stage cutting down to 1x1 cells
const piece = { cells: [[0,0],[1,0],[2,0],[2,1],[2,2]], w: 3, h: 3 };
const stage1 = Puzzle.partsFor(piece.cells, 'v', 2);
assert.equal(stage1.length, 2, 'L-piece splits into 2 connected parts');
const stage2 = Puzzle.partsFor(stage1[0].cells, 'v', 1);
assert.equal(stage2.length, 2, 'Already-cut fragment can be cut again infinitely');
assert.equal(stage2[0].cells.length, 1, 'Cuts cleanly down to 1x1 cell');
results.unlimitedSeamCut = 'PASS';

// 3. Concave 2D Polygon Line Slicing (U-shape & L-shape)
const uPoly = PolyCut.polyominoToPolygon([[0,0],[0,1],[1,1],[2,1],[2,0]], 1.0, 0.04);
const origArea = Math.abs(PolyCut.signedArea(uPoly));
const uSplit = PolyCut.splitPolygonByLine(uPoly, -5, -0.2, 5, -0.2);
const totalPieces = uSplit.left.length + uSplit.right.length;
assert.ok(totalPieces >= 3, `Concave U-shape split should yield >=3 pieces, got ${totalPieces}`);
const areaAfter = [...uSplit.left, ...uSplit.right].reduce((s, p) => s + Math.abs(PolyCut.signedArea(p)), 0);
assert.ok(Math.abs(areaAfter - origArea) < 0.08, 'Area conservation failed');
results.concavePolygonSlicing = { uSplitPieces: totalPieces, areaError: +(Math.abs(areaAfter - origArea)).toFixed(5) };

// 4. MODULE 6: Authoritative WorldStateStore, Off-Screen Grinder, Drying Puddles, Grime & Wall-Occluded Audio
const store = WorldStore.createWorldStateStore(CONFIG);
store.setToolGrime('scissors', 3, CONFIG.PALETTE[3]);
assert.equal(store.toolGrime.scissors.colorHex, CONFIG.PALETTE[3], 'Blade grime persists in WorldStateStore');

const puddle = store.addKitchenPuddle(CONFIG.STATIONS.kitchenX, 0.2, CONFIG.PALETTE[6], 0.5);
assert.equal(puddle.wetness, 1.0, 'Fresh puddle starts glossy wet');

const job = store.enqueueGrinderJob({ colorIdx: 4, duration: 4.0 });
let churnCount = 0, screamCount = 0, ribbons = 0;
store.activeStation = 'puzzle'; // Switch away to Puzzle Board while grinder runs!
AudioMod.setActiveRoom('puzzle');
const occludedBus = AudioMod.getBusState();
assert.ok(occludedBus.kitchen.cutoffHz >= 480 && occludedBus.kitchen.cutoffHz <= 650, `Occluded cutoff ${occludedBus.kitchen.cutoffHz}Hz must be in 480-650Hz`);
assert.equal(occludedBus.kitchen.q, 1.2, 'Occluded Q must be 1.2');
assert.ok(occludedBus.kitchen.gainDb <= -10 && occludedBus.kitchen.gainDb >= -14, `Occluded gain ${occludedBus.kitchen.gainDb}dB must be -10..-14dB`);
assert.ok(occludedBus.kitchen.pan > 0.3, 'Occluded kitchen panned toward right wall');
assert.ok(occludedBus.kitchen.reverbSend > 0, 'Occluded kitchen includes dark-room reverb send');

// Tick 1.5s then 1.5s (3.0s total) while player is on Puzzle Board -> grinder progresses & viscous puddle dries over 3s!
for (let i = 0; i < 45; i++) {
  store.stepOffscreen(1 / 30, {
    onGrinderChurn: () => churnCount++,
    onGrinderScream: () => screamCount++,
    onGrinderRibbon: () => ribbons++
  });
}
const midWetness = puddle.wetness;
assert.ok(midWetness > 0.35 && midWetness < 0.65, `Viscous puddle halfway dry at 1.5s: ${midWetness}`);
for (let i = 0; i < 45; i++) {
  store.stepOffscreen(1 / 30, {
    onGrinderChurn: () => churnCount++,
    onGrinderScream: () => screamCount++,
    onGrinderRibbon: () => ribbons++
  });
}
assert.ok(job.progress >= 0.7 && job.progress < 1.0, `Off-screen grinder progressed accurately: ${job.progress}`);
assert.ok(churnCount >= 5 && screamCount >= 1 && ribbons >= 4, 'Off-screen grinder churned, screamed, and extruded ribbons');
assert.ok(puddle.wetness < 1e-6, `Viscous puddle dries to permanent darkened matte stain after 3.0s: ${puddle.wetness}`);
assert.ok(store.kitchenPuddles.includes(puddle), 'Dried stain persists permanently on kitchen board');

// Switch back to Kitchen -> low-pass cutoff opens to 20,000 Hz, 0 dB dry!
AudioMod.setActiveRoom('kitchen');
const liveBus = AudioMod.getBusState();
assert.equal(liveBus.kitchen.cutoffHz, 20000, 'Kitchen audio unmuffles to 20000 Hz');
assert.equal(liveBus.kitchen.gainDb, 0, 'Kitchen audio returns to 0 dB');
assert.equal(liveBus.kitchen.pan, 0, 'Kitchen audio centers pan');

// Cross-scene Puzzle Tray contamination stain
const stain = store.addTrayStain(0.5, -0.5, CONFIG.PALETTE[4], 0.34, 0.9);
assert.ok(stain && store.trayStains.length === 1, 'Wet piece deposits Puzzle Tray damp smear');
results.module6_ContinuityAndOcclusion = {
  grinderProgressAfter3s: +job.progress.toFixed(2),
  ribbonsExtruded: ribbons,
  puddleWetnessAfter3s: +puddle.wetness.toFixed(2),
  occludedKitchenCutoffHz: occludedBus.kitchen.cutoffHz,
  occludedKitchenGainDb: occludedBus.kitchen.gainDb,
  liveKitchenCutoffHz: liveBus.kitchen.cutoffHz
};

// 5. MODULE 7: 1:1 Anatomical Face-Bisection & UV-Locked Anti-Mitosis Rule
const sqPoly = PolyCut.polyominoToPolygon([[0,0],[1,0],[0,1],[1,1]], 1.0, 0.04);
const parentRig = PolyCut.createFaceRig(sqPoly);
assert.ok(parentRig.hasLeftEye && parentRig.hasRightEye && parentRig.hasMouth, 'Intact block starts with 1 complete face');

// Case A: Vertical slice DEAD CENTER right between left and right eyes (x = 0)
const midCut = PolyCut.splitPolygonByLine(sqPoly, 0, -3, 0, 3);
assert.equal(midCut.left.length, 1);
assert.equal(midCut.right.length, 1);
const leftRec = PolyCut.recenterPolygon(midCut.left[0]);
const rightRec = PolyCut.recenterPolygon(midCut.right[0]);
const leftRig = PolyCut.inheritFaceRig(parentRig, leftRec.poly, leftRec.centroid, midCut.cuts);
const rightRig = PolyCut.inheritFaceRig(parentRig, rightRec.poly, rightRec.centroid, midCut.cuts);
// Anti-Mitosis Check: Left piece has ONLY one eye, right piece has ONLY the OTHER eye! Neither has both eyes!
assert.equal(leftRig.bisected, true, 'Left half marked bisected');
assert.equal(rightRig.bisected, true, 'Right half marked bisected');
assert.notEqual(leftRig.hasLeftEye, leftRig.hasRightEye, 'Left half must NOT duplicate both eyes!');
assert.notEqual(rightRig.hasLeftEye, rightRig.hasRightEye, 'Right half must NOT duplicate both eyes!');
assert.notEqual(leftRig.hasLeftEye, rightRig.hasLeftEye, 'Left and right halves hold opposite original eyes!');

// Case B: Corner / edge offcut that completely misses faceBounds -> STRICTLY FACELESS CHUNK!
const barPoly = PolyCut.polyominoToPolygon([[0,0],[1,0],[2,0],[3,0]], 1.0, 0.04);
const barRig = PolyCut.createFaceRig(barPoly);
const cornerCut = PolyCut.splitPolygonByLine(barPoly, 1.05, -2, 1.05, 2);
const cLeft = PolyCut.recenterPolygon(cornerCut.left[0]);
const cRight = PolyCut.recenterPolygon(cornerCut.right[0]);
const rLeft = PolyCut.inheritFaceRig(barRig, cLeft.poly, cLeft.centroid, cornerCut.cuts);
const rRight = PolyCut.inheritFaceRig(barRig, cRight.poly, cRight.centroid, cornerCut.cuts);
const facelessCount = [rLeft, rRight].filter(r => !r.hasAnyFace).length;
const intactCount = [rLeft, rRight].filter(r => r.hasLeftEye && r.hasRightEye).length;
assert.equal(facelessCount, 1, 'Offcut missing faceBounds must be strictly faceless (0 facial features)');
assert.equal(intactCount, 1, 'Only main chunk keeps intact face');
results.module7_FaceBisection = {
  midCutLeftHasOnly1Eye: leftRig.hasLeftEye !== leftRig.hasRightEye,
  midCutRightHasOnly1Eye: rightRig.hasLeftEye !== rightRig.hasRightEye,
  cornerOffcutFaceless: facelessCount === 1
};

// 6. MODULE 8: Subdivided Plastic Dents, Bruising, Aborted Scores, Kinetic Slams, Tenderizer & 4-Tier Trauma
const deform = PolyCut.createDeformState(sqPoly, 5);
assert.ok(deform.basePoly.length >= 24, `Subdivided hull must have >=4 verts/unit edge, got ${deform.basePoly.length}`);

// Light poke below yieldThreshold -> zero permanent plastic dent!
const lightRes = PolyCut.applyPlasticImpact(deform, 0.9, 0, -1, 0, 0.18, 0.6, CONFIG.DEFORM.yieldThreshold);
assert.equal(lightRes.plasticBaked, false, 'Light poke stays purely elastic');

// Heavy impact above yieldThreshold -> permanent dentOffsets[] baked!
const heavyRes = PolyCut.applyPlasticImpact(deform, 0.9, 0, -1, 0, 0.95, 0.75, CONFIG.DEFORM.yieldThreshold);
assert.equal(heavyRes.plasticBaked, true, 'Heavy slam bakes permanent plastic vertex dent');
assert.ok(heavyRes.maxDent > 0.04, `Permanent dent magnitude > 0.04: ${heavyRes.maxDent}`);

// Aborted short cut score detection
const scoreSeg = PolyCut.clipSegmentToPolygonScore(sqPoly, -0.2, 0.1, 0.25, 0.2);
assert.ok(scoreSeg && Math.hypot(scoreSeg.x2 - scoreSeg.x1, scoreSeg.z2 - scoreSeg.z1) > 0.1, 'Aborted cut yields score line');

// Tenderizer stiffness softening & Kinetic Wall Slam detection
const kPiece = {
  body: Physics3D.createBody({ x: 13.5, y: 0.4, z: 0, vx: 12.0, vy: -2.0, vz: 0, radius: 0.5 }),
  traumaLevel: 0.1
};
kPiece.body.armedForSlam = true;
const slams = Physics3D.stepKitchenBodies([kPiece], 1 / 60, 13.5, 3.35, 2.35, null);
// Step until floor/wall hit triggers slam event
let totalSlams = slams.length;
for (let i = 0; i < 40; i++) {
  totalSlams += Physics3D.stepKitchenBodies([kPiece], 1 / 60, 13.5, 3.35, 2.35, null).length;
}
assert.ok(totalSlams >= 1, 'High-velocity throw triggers Kinetic Slam event');
Physics3D.applyBluntSoften(kPiece.body, 0.65, 0.18);
assert.ok(Math.abs(kPiece.body.springStiffness - 0.65) < 0.01, 'Tenderizer reduces springStiffness *= 0.65');

// 4-Tier Trauma mapping
assert.equal(WorldStore.traumaTier(0.10), 'unscathed');
assert.equal(WorldStore.traumaTier(0.40), 'rattled');
assert.equal(WorldStore.traumaTier(0.70), 'traumatized');
assert.equal(WorldStore.traumaTier(0.92), 'dissociated');

// Chroma-Juice bruise shift check (Zero Red Blood!)
const limeBruise = WorldStore.deriveBruiseColor('#9bd638', 1);
assert.notEqual(limeBruise.toLowerCase(), '#b82532', 'Bruise must derive from block baseColor, never red blood');
results.module8_TraumaAndDeform = {
  subdividedVerts: deform.basePoly.length,
  maxPlasticDent: +heavyRes.maxDent.toFixed(3),
  kineticSlamsDetected: totalSlams,
  softenedStiffness: kPiece.body.springStiffness,
  limeBruiseHex: limeBruise
};

// 7. Puzzle Board Wooden-Frame Rail Exclusion Physics (Fixes Screenshot Pink-Block Clipping Bug!)
const trayOuterHalf = CONFIG.BOARD.insetWorld * 0.5 + CONFIG.BOARD.railWidth;
const railClipper = { wx: 1.6, wz: 2.25, w: 2, h: 2, scale: 0.46, gridPos: null, inContainer: false, gone: false, onConveyor: false };
Physics3D.enforcePuzzlePieceSafeBounds(railClipper, trayOuterHalf, CONFIG.BOARD.insetWorld / 4, CONFIG.STATIONS.containerRailMinX);
assert.ok(railClipper.wz > trayOuterHalf + 0.45, `Piece overlapping wooden rail must eject cleanly south of frame (wz=${railClipper.wz}, outerHalf=${trayOuterHalf})`);
results.puzzleRailExclusionFix = { ejectedZ: +railClipper.wz.toFixed(2), trayOuterHalf: +trayOuterHalf.toFixed(2) };

// 8. PHASE 1 CORE RENDERING OVERHAUL: Zero MatCap, Dual-Group PBR + GLSL Validation & Jagged Contours
for (const file of fs.readdirSync(path.join(www, 'js'))) {
  const src = fs.readFileSync(path.join(www, 'js', file), 'utf8');
  assert.ok(!/THREE\.MeshMatcapMaterial/.test(src), `MatCap retirement violation: THREE.MeshMatcapMaterial still found in www/js/${file}`);
}

const outerSkinMat = PBR.createPieceSkinMaterial(0);
const exposedMeatMat = PBR.getExposedMeatMaterial(0, 'chroma-meat');
const rawMeatMat = PBR.getExposedMeatMaterial(0, 'raw-anatomical');
assert.equal(outerSkinMat.isMeshPhysicalMaterial, true, 'Material 0 must be MeshPhysicalMaterial');
assert.equal(exposedMeatMat.isMeshPhysicalMaterial, true, 'Material 1 must be MeshPhysicalMaterial');
assert.equal(outerSkinMat.roughness, 0.42, 'Living dermis roughness = 0.42');
assert.equal(outerSkinMat.clearcoat, 0.25, 'Living dermis clearcoat = 0.25');
assert.equal(exposedMeatMat.clearcoat, 1.0, 'Wet meat clearcoat = 1.0');
assert.equal(exposedMeatMat.clearcoatRoughness, 0.08, 'Wet meat clearcoatRoughness = 0.08');
assert.ok(CONFIG.SLAB.bevelSegments >= 4, `Orthographic bevelSegments >= 4 (${CONFIG.SLAB.bevelSegments})`);

// Expand Three.js r128 ShaderLib.physical with our custom onBeforeCompile hooks & validate GLSL integrity!
function validateCompiledPhysicalShader(mat, label) {
  const shader = {
    uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
    vertexShader: THREE.ShaderLib.physical.vertexShader,
    fragmentShader: THREE.ShaderLib.physical.fragmentShader
  };
  assert.equal(typeof mat.onBeforeCompile, 'function', `${label} must define onBeforeCompile`);
  mat.onBeforeCompile(shader);
  const expand = glsl => glsl.replace(/^[ \t]*#include <([\w\d_]+)>/gm, (_, name) => {
    assert.ok(THREE.ShaderChunk[name], `${label} references missing Three.js ShaderChunk <${name}>`);
    return THREE.ShaderChunk[name];
  });
  const vExp = expand(shader.vertexShader);
  const fExp = expand(shader.fragmentShader);
  assert.ok(!vExp.includes('#include <'), `${label} vertex shader has unexpanded #include`);
  assert.ok(!fExp.includes('#include <'), `${label} fragment shader has unexpanded #include`);
  const countChar = (s, c) => (s.match(new RegExp('\\' + c, 'g')) || []).length;
  assert.equal(countChar(vExp, '{'), countChar(vExp, '}'), `${label} vertex shader unbalanced braces`);
  assert.equal(countChar(fExp, '{'), countChar(fExp, '}'), `${label} fragment shader unbalanced braces`);
  assert.equal(countChar(vExp, '('), countChar(vExp, ')'), `${label} vertex shader unbalanced parens`);
  assert.equal(countChar(fExp, '('), countChar(fExp, ')'), `${label} fragment shader unbalanced parens`);
  return { shader, vExp, fExp };
}

const skinCompiled = validateCompiledPhysicalShader(outerSkinMat, 'outerSkinMat');
assert.ok(skinCompiled.vExp.includes('uPullStrength') && skinCompiled.vExp.includes('vTentStretch'), 'Skin vertex shader includes real-time skin-tenting');
assert.ok(skinCompiled.vExp.includes('uTraumaLevel') && skinCompiled.fExp.includes('dFdx'), 'Phase 2 skin shader includes GPU capillary pulse & analytical dFdx/dFdy normals');
assert.ok(skinCompiled.fExp.includes('stressPale'), 'Skin fragment shader includes stress-whitening');

const meatCompiled = validateCompiledPhysicalShader(exposedMeatMat, 'exposedMeatMat');
validateCompiledPhysicalShader(rawMeatMat, 'rawMeatMat');
assert.ok(meatCompiled.vExp.includes('aMeatUV'), 'Meat vertex shader reads cut-seam attribute aMeatUV');
assert.ok(
  meatCompiled.fExp.includes('uEpidermisCol') &&
  meatCompiled.fExp.includes('uFasciaCol') &&
  meatCompiled.fExp.includes('bemWorley') &&
  meatCompiled.fExp.includes('porePulse') &&
  meatCompiled.fExp.includes('bemCavityAO') &&
  meatCompiled.fExp.includes('dFdx') &&
  meatCompiled.fExp.includes('uWetness'),
  'Phase 2 meat shader implements all 4 anatomical layers + triplanar + POM cavity AO + dFdx/dFdy + live wetness decay'
);

// Verify multi-octave jagged cut contours (steps >= 6, non-collinear organic points!)
assert.ok(midCut.jaggedCuts && midCut.jaggedCuts[0].jagged.length >= 7, 'Cut seam must be subdivided into >=6 multi-octave jagged steps');
const jagSample = midCut.jaggedCuts[0].jagged;
const maxPerpDeviation = Math.max(...jagSample.slice(1, -1).map(pt => Math.abs(pt[0])));
assert.ok(maxPerpDeviation > 0.005, `Cut contour must have non-zero multi-octave jaggedness (maxDev=${maxPerpDeviation})`);

// Verify real THREE.ExtrudeGeometry Dual-Group Partitioning (Group 0 = caps + uncut walls, Group 1 = severed cut walls)
const testShape = new THREE.Shape();
leftRec.poly.forEach((pt, idx) => idx === 0 ? testShape.moveTo(pt[0], -pt[1]) : testShape.lineTo(pt[0], -pt[1]));
testShape.closePath();
const testExtGeo = new THREE.ExtrudeGeometry(testShape, {
  depth: CONFIG.SLAB.depth,
  bevelEnabled: true,
  bevelThickness: CONFIG.SLAB.bevelThickness,
  bevelSize: CONFIG.SLAB.bevelSize,
  bevelSegments: CONFIG.SLAB.bevelSegments
});
assert.equal(testExtGeo.groups.length, 2, 'ExtrudeGeometry natively produces Group 0 (caps) and Group 1 (walls/bevels)');
assert.ok(testExtGeo.groups[0].count > 0 && testExtGeo.groups[1].count > 0, 'Both ExtrudeGeometry material groups populated');

results.phase1_PbrAndShaders = {
  matcapOccurrencesInCode: 0,
  skinMaterial: 'MeshPhysicalMaterial (SSS + Skin-Tenting)',
  meatMaterial: 'MeshPhysicalMaterial (4-Layer Worley GLSL)',
  bevelSegments: CONFIG.SLAB.bevelSegments,
  extrudeGroups: testExtGeo.groups.length,
  jaggedCutVertices: jagSample.length,
  maxJaggedDeviation: +maxPerpDeviation.toFixed(4),
  puddleDryTimeSec: CONFIG.DEFORM.puddleDrySec
};

// 9. Zero Red Blood Source Audit (in default chroma-meat mode) + Offline Zero-CDN + Tiny Storage Budget
const bannedRedBloodHex = ['#b82532', '#c92a38', '#b32030', '#7c1c28'];
for (const file of fs.readdirSync(path.join(www, 'js'))) {
  const src = fs.readFileSync(path.join(www, 'js', file), 'utf8').toLowerCase();
  for (const hex of bannedRedBloodHex) {
    assert.ok(!src.includes(hex), `Zero Red Blood violation: found ${hex} in www/js/${file}`);
  }
}

assert.equal(CONFIG.LOOPS.length, 10, 'Exactly 10 expanded branch loops defined');
assert.equal(CONFIG.TOOLS.length, 15, 'All 15 tools open from minute 1');
assert.equal(Updater.isNewer('v1.1.0', '1.0.0'), true, 'v1.1.0 is newer than v1.0.0');

const indexHtml = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
assert.ok(!/https?:\/\//i.test(indexHtml), 'index.html must contain zero external CDN URLs');

let totalBytes = 0;
function sumDir(d) {
  for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
    const full = path.join(d, ent.name);
    if (ent.isDirectory()) sumDir(full);
    else totalBytes += fs.statSync(full).size;
  }
}
sumDir(www);
// 10. PHASE 2 FULL OVERHAUL INTEGRATION CHECKS
const p2Store = PermanenceP2.enhanceWorldStore(WorldStore.createWorldStateStore(CONFIG));
const gridLayout = ToolsGridJuiceP2.createKitchenGridLayout({ kitchenX: CONFIG.STATIONS.kitchenX });
const gridScales = {};
for (const n of [2, 6, 12, 18]) {
  const layout = gridLayout.computeSlots(n, CONFIG.STATIONS.kitchenX);
  assert.equal(layout.slots.length, n);
  gridScales[n] = +layout.targetScale.toFixed(3);
  for (let i = 0; i < layout.slots.length; i++) {
    const s = layout.slots[i];
    assert.ok(s.slotX >= layout.bounds.minX && s.slotX <= layout.bounds.maxX, `Grid slotX within bounds for N=${n}`);
    assert.ok(s.slotZ >= layout.bounds.minZ && s.slotZ <= layout.bounds.maxZ, `Grid slotZ within bounds for N=${n}`);
    for (let j = i + 1; j < layout.slots.length; j++) {
      const d = Math.hypot(s.slotX - layout.slots[j].slotX, s.slotZ - layout.slots[j].slotZ);
      assert.ok(d > 0.25, `Zero overlap in KitchenGridLayout for N=${n}`);
    }
  }
}
assert.ok(gridScales[2] > gridScales[6] && gridScales[6] > gridScales[12] && gridScales[12] > gridScales[18], 'KitchenGridLayout smoothly shrinks scale as N grows');

// Single-draw-call GPU Instanced Viscera
const viscera = ShadersVisceraP2.createInstancedVisceraSystem(new THREE.Scene(), { maxCount: 240 });
let visceraLanded = 0;
viscera.burst(CONFIG.STATIONS.kitchenX, 0.5, 0, 2, 24, { speedMult: 1.5, room: 'kitchen' });
for (let i = 0; i < 60; i++) viscera.update(1 / 30, { onLand: () => visceraLanded++ });
assert.equal(viscera.getStats().drawCalls, 1, 'Instanced viscera must be strictly 1 draw call');
assert.ok(visceraLanded > 0, 'Instanced viscera lands and stamps decals');

// Exact Face-Bisection Mouth Split & Anti-Mitosis + FFD/PBD Soft-Body
const exactLeft = FaceTraumaP2.bisectFaceRigExact(parentRig, leftRec.poly, leftRec.centroid, midCut.cuts);
const exactRight = FaceTraumaP2.bisectFaceRigExact(parentRig, rightRec.poly, rightRec.centroid, midCut.cuts);
assert.equal(exactLeft.isMouthBisected, true, 'Center vertical slice bisects mouth on left half');
assert.equal(exactRight.isMouthBisected, true, 'Center vertical slice bisects mouth on right half');
assert.equal(FaceTraumaP2.verifyAntiMitosisPair(parentRig, exactLeft, exactRight).ok, true, 'Anti-Mitosis holds');

// AudioEngineP2 graceful formant fallback + choke-cut + faceless suppression + wall occlusion
const voiceBefore = AudioMod.getVoiceStats();
assert.equal(voiceBefore.mode, 'formant-fallback', 'AudioEngineP2 gracefully falls back to formant synth without baked sprite');
Phase2Contract.AudioBus.emit('VOCAL_DREAD', { blockId: 901, room: 'kitchen', hasMouth: true, blockMass: 1.2 });
Phase2Contract.AudioBus.emit('VOCAL_SEVERED_GASP', { blockId: 901, room: 'kitchen', hasMouth: true, interrupt: true, blockMass: 0.4 });
Phase2Contract.AudioBus.emit('VOCAL_SNIP_PAIN', { blockId: 902, room: 'kitchen', hasMouth: false, blockMass: 0.3 });
const voiceAfter = AudioMod.getVoiceStats();
assert.ok(voiceAfter.chokeCuts >= 1, 'Mid-word severance choke-cut triggered');
assert.ok(voiceAfter.suppressedFaceless >= 1, 'Faceless offcut speech strictly suppressed');

// Wetness clearcoat decay check (0.06 -> 0.52)
const testWetPiece = { wetnessTimer: 12.0, traumaLevel: 0.7, vis: { skinMat: outerSkinMat, meatMat: exposedMeatMat } };
ShadersVisceraP2.syncPieceShaderUniforms(testWetPiece, 1.0);
const wetRough = exposedMeatMat.clearcoatRoughness;
testWetPiece.wetnessTimer = 0.0;
ShadersVisceraP2.syncPieceShaderUniforms(testWetPiece, 13.0);
const dryRough = exposedMeatMat.clearcoatRoughness;
assert.ok(Math.abs(wetRough - 0.06) < 0.01 && Math.abs(dryRough - 0.52) < 0.01, `Clearcoat roughness decays 0.06 -> 0.52 (got ${wetRough} -> ${dryRough})`);

results.phase2_Integration = {
  gridScales,
  visceraDrawCalls: viscera.getStats().drawCalls,
  visceraLanded,
  voiceMode: voiceAfter.mode,
  chokeCuts: voiceAfter.chokeCuts,
  suppressedFaceless: voiceAfter.suppressedFaceless,
  clearcoatDecay: `${wetRough.toFixed(2)} -> ${dryRough.toFixed(2)}`,
  p2StoreEnhanced: !!p2Store.stepHeadlessContinuity
};

// 11. PHASE 3 IMMERSIVE & FRAMERATE ARCHITECTURE CHECKS
// 11a. Limbs, Run-In Entrance, Tired Gasp & Cutting Twitches
const p3Piece = {
  id: 501, poly: sqPoly, deformedPoly: sqPoly, colorIdx: 4,
  homeX: 0, homeZ: 3.1, wx: 0, wy: 0.14, wz: 3.1, scale: 0.5,
  faceRig: PolyCut.createFaceRig(sqPoly)
};
const limbs3D = LimbsAnimP3.buildLimbsGroup3D(p3Piece, CONFIG.PALETTE[4]);
assert.ok(limbs3D && limbs3D.isGroup && limbs3D.children.length >= 4, '3D articulated arms & legs built');
LimbsAnimP3.initPieceEntrance(p3Piece, 0, 4);
assert.equal(p3Piece.animState.phase, 'running', 'New block starts in running entrance phase');
let p3Dust = 0;
for (let i = 0; i < 60; i++) LimbsAnimP3.stepPieceAnimation(p3Piece, 1 / 30, i / 30, { onDustPuff: () => p3Dust++ });
assert.ok(p3Dust > 0, 'Running block emits dust puffs');
assert.ok(p3Piece.animState.phase === 'tired' || p3Piece.animState.phase === 'idle', 'Block arrives into tired gasp / idle');
const cutLimbPose = LimbsAnimP3.stepPieceAnimation(p3Piece, 1 / 30, 2.0, { cutStageRole: 'target_cutting', cutProgress: 0.6 });
assert.ok(cutLimbPose.armLClutch > 0.3 || cutLimbPose.armRClutch > 0.3, 'Arms clutch inward during cutting');

// 11b. Pick-First Close-Up Cutting Stage + Real 3D Scissors/Knife/Cleaver Models
const rig3D = CutStage3DModelsP3.create3DToolRig(new THREE.Scene());
const toolMeshes = rig3D.getMeshes();
assert.ok(toolMeshes.scissors && toolMeshes.knife && toolMeshes.cleaver, 'All 3 real 3D tool models built');
let p3Committed = 0;
const csCtrl = CutStage3DModelsP3.createCutStageController({
  onCommitCut: () => p3Committed++
});
csCtrl.enterPickMode('scissors');
assert.equal(csCtrl.beginSwipeCut(0, -1, 0, 1, [p3Piece]), false, 'Must pick victim before swiping');
const bystander = { id: 502, wx: 1.5, wz: 3.1, mood: 'eager', colorIdx: 1 };
csCtrl.pickVictim(p3Piece, [p3Piece, bystander]);
assert.equal(csCtrl.getState().mode, 'aim', 'Picking victim enters close-up aim mode');
assert.equal(p3Piece.mood, 'scared', 'Picked victim reacts scared');
assert.equal(bystander.mood, 'cry_witness', 'Bystander block reacts with crying witness mood');
assert.equal(csCtrl.beginSwipeCut(p3Piece.wx, p3Piece.wz - 1, p3Piece.wx, p3Piece.wz + 1, [p3Piece, bystander]), true);
for (let i = 0; i < 40; i++) csCtrl.update(1 / 30, [p3Piece, bystander]);
assert.equal(p3Committed, 1, '3D Scissors cut animation commits exactly once');

// 11c. Picked-Up Juice Dripping
const dripCtrl = PickupDripP3.createPickupDripController(new THREE.Scene());
const dripPiece = { id: 503, wx: 0, wy: 1.1, wz: 0, colorIdx: 1, isCut: true, wetnessTimer: 10, poly: sqPoly, faceRig: exactLeft };
for (let i = 0; i < 30; i++) {
  dripCtrl.updateHeldPiece(dripPiece, 1 / 30, 'puzzle', p2Store);
  dripCtrl.step(1 / 30, p2Store);
}
assert.ok(dripCtrl.getStats().totalDripped >= 3 && dripCtrl.getStats().totalSplatted >= 1, 'Held cut block actively drips & splats');

// 11d. Papa's Pizzeria Discrete Scene Switching + On-Demand Spawner + Trash Chute + Clean Board Sweeper
const swRoots = { puzzle: new THREE.Group(), kitchen: new THREE.Group(), bowl: new THREE.Group() };
const switcher = SceneKitchenP3.createSceneSwitcher({ roots: swRoots });
switcher.switchTo('kitchen', { instant: true });
assert.equal(swRoots.puzzle.visible, false, 'Puzzle root hidden in Kitchen');
assert.equal(swRoots.kitchen.visible, true, 'Kitchen root visible in Kitchen');
assert.equal(swRoots.bowl.visible, false, 'Bowl root hidden in Kitchen');

const dispWorld = WorldStore.createWorldStateStore(CONFIG);
dispWorld.containerItems.push({ colorIdx: 0 }, { colorIdx: 1 }, { colorIdx: 2 });
const dRes = SceneKitchenP3.dispenseNextBlock(dispWorld, item => {
  const kp = { id: 700 + dispWorld.kitchenPieces.length, colorIdx: item.colorIdx, body: { x: 13.5, y: 0.2, z: 0 }, vis: {} };
  dispWorld.kitchenPieces.push(kp);
  return kp;
});
assert.equal(dRes.ok, true, 'On-demand dispenser spawns 1 block');
assert.equal(dispWorld.containerItems.length, 2, 'Strictly 1 block dispensed, 2 remain queued (never auto-dumps all!)');

let disposedVis = 0;
const chuteCtrl = SceneKitchenP3.createTrashChuteController({ kitchenX: CONFIG.STATIONS.kitchenX });
const mockEng = { destroyPieceVisual: () => disposedVis++, syncKitchenPuddles: () => {} };
chuteCtrl.trashBlock(dispWorld.kitchenPieces[0], dispWorld, mockEng);
for (let i = 0; i < 15; i++) chuteCtrl.update(1 / 30, dispWorld, mockEng);
assert.equal(dispWorld.kitchenPieces.length, 0, 'Trash chute deletes block from kitchenPieces');
assert.equal(disposedVis, 1, 'Trash chute disposes GPU visual buffers');

dispWorld.kitchenDiceCubes.push({ x: 13.5, y: 0.1, z: 0 }, { x: 13.8, y: 0.1, z: 0.2 });
dispWorld.grinder.ribbons.push({ x: 12, y: 0.1, z: 0 });
dispWorld.addKitchenPuddle(13.5, 0, '#ff9632', 0.4);
const sweeper = SceneKitchenP3.createBoardSweeper({ kitchenX: CONFIG.STATIONS.kitchenX });
sweeper.startSweep(dispWorld, mockEng);
for (let i = 0; i < 20; i++) sweeper.update(1 / 30, dispWorld, mockEng);
assert.equal(dispWorld.kitchenDiceCubes.length, 0, 'Clean Board sweeps all minced cubes');
assert.equal(dispWorld.grinder.ribbons.length, 0, 'Clean Board sweeps all grinder ribbons');
assert.equal(dispWorld.kitchenPuddles.length, 0, 'Clean Board flushes puddles');

// 11e. New Expressive Moods
for (const m of ['gasp', 'running', 'cry_witness', 'bloodshot']) {
  assert.ok(FacesMod.MOODS[m], `Missing Phase 3 mood: ${m}`);
}

results.phase3_ImmersionAndFramerate = {
  runInDustPuffs: p3Dust,
  cutStageCommitted: p3Committed,
  pickupDrips: dripCtrl.getStats().totalDripped,
  pickupSplats: dripCtrl.getStats().totalSplatted,
  pizzeriaSceneIsolated: !swRoots.puzzle.visible && swRoots.kitchen.visible && !swRoots.bowl.visible,
  onDemandRemainingAfter1Drop: dispWorld.containerItems.length,
  trashDisposed: disposedVis,
  cleanBoardZeroDebris: dispWorld.kitchenDiceCubes.length === 0 && dispWorld.grinder.ribbons.length === 0
};

results.wwwTotalKB = Math.round(totalBytes / 1024);
assert.ok(totalBytes < 1950 * 1024, `Offline www/ bundle must stay tiny (<1950 KB), got ${results.wwwTotalKB} KB`);

console.log(JSON.stringify({ status: 'ALL_TESTS_PASSED', results }, null, 2));
