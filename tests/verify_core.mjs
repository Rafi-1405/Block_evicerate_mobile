/* Automated Verification Suite for Block Eviscerate Mobile
 * Verifies endless exact-cover generation, concave 2D-to-3D polygon slicing,
 * unlimited cutting, 3D physics bounds, offline zero-CDN compliance, and storage budget.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');

// Load modules in order into globalThis.BEM
const CONFIG = require(path.join(www, 'js', 'config.js'));
const PolyCut = require(path.join(www, 'js', 'polycut.js'));
const Puzzle = require(path.join(www, 'js', 'puzzle.js'));
const Physics3D = require(path.join(www, 'js', 'physics3d.js'));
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
let piece = { cells: [[0,0],[1,0],[2,0],[2,1],[2,2]], w: 3, h: 3 };
const stage1 = Puzzle.partsFor(piece.cells, 'v', 2);
assert.equal(stage1.length, 2, 'L-piece splits into 2 connected parts');
const stage2 = Puzzle.partsFor(stage1[0].cells, 'v', 1);
assert.equal(stage2.length, 2, 'Already-cut fragment can be cut again infinitely');
assert.equal(stage2[0].cells.length, 1, 'Cuts cleanly down to 1x1 cell');
results.unlimitedSeamCut = 'PASS';

// 3. Concave 2D Polygon Line Slicing (L-shape & U-shape at arbitrary diagonal angles!)
const uCells = [[0,0],[0,1],[1,1],[2,1],[2,0]];
const uPoly = PolyCut.polyominoToPolygon(uCells, 1.0, 0.04);
const origArea = Math.abs(PolyCut.signedArea(uPoly));
assert.ok(origArea > 3.5, 'U-poly area valid');

// Horizontal cut through both arms of U-shape -> must split into 3 watertight polygons (2 top tips + 1 bottom bar)!
const uSplit = PolyCut.splitPolygonByLine(uPoly, -5, -0.2, 5, -0.2);
const totalPieces = uSplit.left.length + uSplit.right.length;
assert.ok(totalPieces >= 3, `Concave U-shape split should yield >=3 pieces, got ${totalPieces}`);
const areaAfter = [...uSplit.left, ...uSplit.right].reduce((s, p) => s + Math.abs(PolyCut.signedArea(p)), 0);
assert.ok(Math.abs(areaAfter - origArea) < 0.08, `Area conservation failed: ${origArea} vs ${areaAfter}`);

// Arbitrary 37-degree diagonal cut on L-shape
const lPoly = PolyCut.polyominoToPolygon([[0,0],[0,1],[0,2],[1,2],[2,2]], 1.0, 0.04);
const lArea = Math.abs(PolyCut.signedArea(lPoly));
const lDiag = PolyCut.splitPolygonByLine(lPoly, -2, -1.1, 2, 1.8);
assert.ok(lDiag.left.length >= 1 && lDiag.right.length >= 1, 'Diagonal arbitrary-angle cut splits cleanly');
const lAfter = [...lDiag.left, ...lDiag.right].reduce((s, p) => s + Math.abs(PolyCut.signedArea(p)), 0);
assert.ok(Math.abs(lAfter - lArea) < 0.08, 'Diagonal cut preserves area');

// Dicing & Convex Hull Stapling
const dice = PolyCut.dicePolygon(lPoly, 0.34);
assert.ok(dice.length >= 4, 'Mincer produces tumbling 3D cubes');
const hull = PolyCut.convexHull(lPoly.concat(uPoly.map(([x, y]) => [x + 2, y])));
assert.ok(hull.length >= 3 && Math.abs(PolyCut.signedArea(hull)) > lArea, 'Stapler hybrid hull valid');
results.concavePolygonSlicing = { uSplitPieces: totalPieces, diceCount: dice.length, areaError: +(Math.abs(areaAfter - origArea)).toFixed(5) };

// 4. 3D Rigid-Body Physics Containment & Hammer Smash
const body = Physics3D.createBody({ x: 13.5, y: 1.0, z: 0, radius: 0.5 });
Physics3D.applySliceImpulse(body, 1, 0.5, 6.0);
Physics3D.applyHammerSmash(body);
assert.ok(body.heightScale < 0.7 && body.footprintScale > 1.1, 'Hammer flattens height and widens footprint');
for (let i = 0; i < 180; i++) {
  Physics3D.stepKitchenBodies([body], 1 / 60, 13.5, 3.4, 2.35, 'bounce');
}
assert.ok(Math.abs(body.x - 13.5) <= 3.4 && Math.abs(body.z) <= 2.35 && body.y >= 0.019, 'Body stays contained on board');

const bowlItem = { x: 25.5, y: 2.0, z: 0, vx: 8, vy: 2, vz: -7, size: 0.3 };
for (let i = 0; i < 180; i++) Physics3D.stepBowlItems([bowlItem], 1 / 60, 25.5, 2.55, 0.4, -0.3);
assert.ok(Math.hypot(bowlItem.x - 25.5, bowlItem.z) <= 2.55, 'Bowl item stays inside glass sphere');
results.physics3D = 'PASS';

// 5. Config & Updater Checks (10 loops, 14 tools, exact GitHub repo, offline safety)
assert.equal(CONFIG.LOOPS.length, 10, 'Exactly 10 expanded branch loops defined');
assert.equal(CONFIG.TOOLS.length, 14, 'All 14 tools open from minute 1');
assert.equal(CONFIG.GITHUB_REPO, 'Rafi-1405/Block_evicerate_mobile');
assert.equal(Updater.isNewer('v1.0.1', '1.0.0'), true);
assert.equal(Updater.isNewer('v1.0.0', '1.0.0'), false);
assert.equal(Updater.isNewer('v0.9.9', '1.0.0'), false);

// Verify zero external CDN URLs in www/index.html and calculate total offline asset storage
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
results.wwwTotalKB = Math.round(totalBytes / 1024);
assert.ok(totalBytes < 850 * 1024, `Offline www/ bundle must stay tiny (<850 KB), got ${results.wwwTotalKB} KB`);

console.log(JSON.stringify({ status: 'ALL_TESTS_PASSED', results }, null, 2));
