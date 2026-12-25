/* Block Eviscerate Mobile — Endless Puzzle Generator & Exact-Cover Solver
 * Reverse-engineered from Block Puzzle Torture's partition + protrude/mergePair
 * + exact-cover backtracking solver, upgraded for zero-progression open board sizes
 * (4x4..7x7), unlimited cutting on the main interface, and live hint generation.
 */
(function (global) {
  'use strict';
  const BEM = (global.BEM = global.BEM || {});

  const CONFIG = {
    MAX_EXTENT: 5,
    SOLVER_NODE_LIMIT: 180000,
    TIERS_BY_SIZE: {
      4: { n: 4, k: 4, decoys: 2, cutsNeeded: 1 },
      5: { n: 5, k: 5, decoys: 2, cutsNeeded: 1 },
      6: { n: 6, k: 6, decoys: 3, cutsNeeded: 2 },
      7: { n: 7, k: 7, decoys: 3, cutsNeeded: 2 }
    }
  };

  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function hash32(n) {
    n = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
    n ^= n >>> 13;
    n = Math.imul(n, 0xc2b2ae35);
    n ^= n >>> 16;
    return n >>> 0;
  }

  function rngFrom(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(arr, r) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function normCells(cells) {
    let mx = Infinity, my = Infinity, gx = -Infinity, gy = -Infinity;
    for (const [x, y] of cells) {
      if (x < mx) mx = x;
      if (y < my) my = y;
      if (x > gx) gx = x;
      if (y > gy) gy = y;
    }
    const cs = cells.map(([x, y]) => [x - mx, y - my]);
    return { cells: cs, w: gx - mx + 1, h: gy - my + 1, x0: mx, y0: my };
  }

  function shapeKey(cells) {
    let best = null;
    for (let t = 0; t < 8; t++) {
      const c = cells.map(([x, y]) => {
        let a = x, b = y;
        if (t & 1) { const s = a; a = b; b = s; }
        if (t & 2) a = -a;
        if (t & 4) b = -b;
        return [a, b];
      });
      const mx = Math.min(...c.map(p => p[0]));
      const my = Math.min(...c.map(p => p[1]));
      const k = c.map(([a, b]) => (a - mx) + ',' + (b - my)).sort().join(';');
      if (best === null || k < best) best = k;
    }
    return best;
  }

  /* Partition an n x n grid into k balanced connected polyomino regions */
  function partitionGrid(n, k, r) {
    const N = n * n;
    const owner = new Int8Array(N).fill(-1);
    const size = new Array(k).fill(0);
    const order = shuffled(Array.from({ length: N }, (_, i) => i), r);
    const seeds = [];
    let minD = Math.max(1, Math.round(n / Math.sqrt(k)));
    while (minD >= 0) {
      seeds.length = 0;
      for (const c of order) {
        if (seeds.length === k) break;
        const cx = c % n, cy = (c / n) | 0;
        if (seeds.every(s => Math.abs((s % n) - cx) + Math.abs(((s / n) | 0) - cy) > minD)) {
          seeds.push(c);
        }
      }
      if (seeds.length === k) break;
      minD--;
    }
    if (seeds.length < k) return null;
    seeds.forEach((c, i) => { owner[c] = i; size[i] = 1; });

    let rem = N - k;
    while (rem > 0) {
      const cands = [];
      for (let c = 0; c < N; c++) {
        if (owner[c] !== -1) continue;
        const x = c % n, y = (c / n) | 0;
        if (x > 0 && owner[c - 1] >= 0) cands.push([owner[c - 1], c]);
        if (x < n - 1 && owner[c + 1] >= 0) cands.push([owner[c + 1], c]);
        if (y > 0 && owner[c - n] >= 0) cands.push([owner[c - n], c]);
        if (y < n - 1 && owner[c + n] >= 0) cands.push([owner[c + n], c]);
      }
      if (!cands.length) return null;
      let tot = 0;
      const ws = cands.map(([o]) => { const w = 1 / Math.pow(size[o], 1.7); tot += w; return w; });
      let pick = r() * tot, i = 0;
      while (i < ws.length - 1 && pick > ws[i]) { pick -= ws[i]; i++; }
      const [o, c] = cands[i];
      owner[c] = o;
      size[o]++;
      rem--;
    }

    const regions = Array.from({ length: k }, () => []);
    for (let c = 0; c < N; c++) regions[owner[c]].push([c % n, (c / n) | 0]);
    return regions;
  }

  function randomPoly(size, r) {
    for (let tries = 0; tries < 50; tries++) {
      const cells = [[0, 0]], has = new Set(['0,0']);
      while (cells.length < size) {
        const cand = [];
        for (const [x, y] of cells) {
          for (const [dx, dy] of DIRS4) {
            const k = (x + dx) + ',' + (y + dy);
            if (has.has(k)) continue;
            let nb = 0;
            for (const [ex, ey] of DIRS4) if (has.has((x + dx + ex) + ',' + (y + dy + ey))) nb++;
            cand.push([x + dx, y + dy, nb]);
          }
        }
        let tot = 0;
        const ws = cand.map(c => { const w = c[2] === 1 ? 1 : 2.2; tot += w; return w; });
        let pick = r() * tot, i = 0;
        while (i < ws.length - 1 && pick > ws[i]) { pick -= ws[i]; i++; }
        cells.push([cand[i][0], cand[i][1]]);
        has.add(cand[i][0] + ',' + cand[i][1]);
      }
      const nc = normCells(cells);
      if (nc.w <= CONFIG.MAX_EXTENT && nc.h <= CONFIG.MAX_EXTENT) return nc;
    }
    return normCells([[0, 0], [1, 0], [2, 0], [2, 1]]);
  }

  /* Split polyomino cells across straight seam axis ('v' = col k-1|k, 'h' = row k-1|k) */
  function splitBySeam(cells, axis, k) {
    const map = new Map(cells.map(c => [c[0] + ',' + c[1], c]));
    const sideOf = c => ((axis === 'v' ? c[0] : c[1]) >= k ? 1 : 0);
    const seen = new Set();
    const parts = [];
    for (const c of cells) {
      const ck = c[0] + ',' + c[1];
      if (seen.has(ck)) continue;
      const comp = [], st = [c], sd = sideOf(c);
      seen.add(ck);
      while (st.length) {
        const [x, y] = st.pop();
        comp.push([x, y]);
        for (const [dx, dy] of DIRS4) {
          const nk = (x + dx) + ',' + (y + dy);
          if (seen.has(nk) || !map.has(nk)) continue;
          const nc = map.get(nk);
          if (sideOf(nc) !== sd) continue;
          seen.add(nk);
          st.push(nc);
        }
      }
      parts.push({ side: sd, cells: comp });
    }
    return parts;
  }

  function shapeOf(cells) {
    const cs = cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const offs = new Int8Array(cs.length * 2);
    cs.forEach(([x, y], i) => { offs[i * 2] = x; offs[i * 2 + 1] = y; });
    return { offs, ax: cs[0][0], ay: cs[0][1], area: cs.length };
  }

  function partsFor(cells, axis, k) {
    return splitBySeam(cells, axis, k).map(pc => {
      const nc = normCells(pc.cells);
      return { cells: nc.cells, w: nc.w, h: nc.h, x0: nc.x0, y0: nc.y0, side: pc.side, shape: shapeOf(nc.cells) };
    });
  }

  function cutOptions(cells, w, h) {
    const opts = [];
    for (let k = 1; k < w; k++) opts.push({ axis: 'v', k, parts: partsFor(cells, 'v', k) });
    for (let k = 1; k < h; k++) opts.push({ axis: 'h', k, parts: partsFor(cells, 'h', k) });
    return opts;
  }

  function solverUnit(cells, w, h, cuttable) {
    const u = { kind: cuttable ? 'whole' : 'part', shape: shapeOf(cells), cuts: null, minPart: 99 };
    if (cuttable) {
      u.cuts = cutOptions(cells, w, h);
      for (const c of u.cuts) for (const p of c.parts) if (p.shape.area < u.minPart) u.minPart = p.shape.area;
    }
    return u;
  }

  /* Exact-cover backtracking solver with region flood-fill pruning & optional cuts */
  function solveTiling(n, occ, unitsIn, cutsLeft, limit = CONFIG.SOLVER_NODE_LIMIT) {
    const N = n * n;
    const grid = new Uint8Array(N);
    if (occ) grid.set(occ);
    const order = unitsIn.map((_, i) => i).sort((a, b) => unitsIn[b].shape.area - unitsIn[a].shape.area);
    const units = order.map(i => unitsIn[i]);
    const U = units.length;
    const used = new Uint8Array(U);
    const cutSel = new Int16Array(U).fill(-1);
    const pused = units.map(u => u.cuts ? new Uint8Array(Math.max(1, ...u.cuts.map(c => c.parts.length))) : null);
    const sol = [];
    let nodes = 0, aborted = false;

    const fits = (sh, ox, oy) => {
      const o = sh.offs;
      for (let j = 0; j < o.length; j += 2) {
        const x = ox + o[j], y = oy + o[j + 1];
        if (x < 0 || y < 0 || x >= n || y >= n || grid[y * n + x]) return false;
      }
      return true;
    };
    const put = (sh, ox, oy, v) => {
      const o = sh.offs;
      for (let j = 0; j < o.length; j += 2) grid[(oy + o[j + 1]) * n + ox + o[j]] = v;
    };

    function minArea(cl) {
      let m = 99;
      for (let i = 0; i < U; i++) {
        const u = units[i];
        if (u.kind === 'part') { if (!used[i] && u.shape.area < m) m = u.shape.area; continue; }
        if (cutSel[i] >= 0) {
          const ps = u.cuts[cutSel[i]].parts;
          for (let j = 0; j < ps.length; j++) if (!pused[i][j] && ps[j].shape.area < m) m = ps[j].shape.area;
          continue;
        }
        if (used[i]) continue;
        if (u.shape.area < m) m = u.shape.area;
        if (cl > 0 && u.cuts && u.minPart < m) m = u.minPart;
      }
      return m;
    }

    const seen = new Uint8Array(N), stack = new Int16Array(N);
    function regionsOK(m) {
      if (m <= 1) return true;
      seen.fill(0);
      for (let s = 0; s < N; s++) {
        if (grid[s] || seen[s]) continue;
        let top = 0, cnt = 0;
        stack[top++] = s; seen[s] = 1;
        while (top) {
          const c = stack[--top]; cnt++;
          const x = c % n, y = (c / n) | 0;
          if (x > 0 && !grid[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack[top++] = c - 1; }
          if (x < n - 1 && !grid[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack[top++] = c + 1; }
          if (y > 0 && !grid[c - n] && !seen[c - n]) { seen[c - n] = 1; stack[top++] = c - n; }
          if (y < n - 1 && !grid[c + n] && !seen[c + n]) { seen[c + n] = 1; stack[top++] = c + n; }
        }
        if (cnt < m) return false;
      }
      return true;
    }

    function rec(i0, cl) {
      if (++nodes > limit) { aborted = true; return false; }
      let i = i0;
      while (i < N && grid[i]) i++;
      if (i >= N) return true;
      if (!regionsOK(minArea(cl))) return false;
      const tx = i % n, ty = (i / n) | 0;
      for (let ui = 0; ui < U; ui++) {
        const u = units[ui];
        if (u.kind === 'part') {
          if (used[ui]) continue;
          const sh = u.shape, ox = tx - sh.ax, oy = ty - sh.ay;
          if (!fits(sh, ox, oy)) continue;
          used[ui] = 1; put(sh, ox, oy, 1); sol.push({ ui, x: ox, y: oy });
          if (rec(i + 1, cl)) return true;
          sol.pop(); put(sh, ox, oy, 0); used[ui] = 0;
          if (aborted) return false;
          continue;
        }
        if (cutSel[ui] >= 0) {
          const ps = u.cuts[cutSel[ui]].parts;
          for (let j = 0; j < ps.length; j++) {
            if (pused[ui][j]) continue;
            const sh = ps[j].shape, ox = tx - sh.ax, oy = ty - sh.ay;
            if (!fits(sh, ox, oy)) continue;
            pused[ui][j] = 1; put(sh, ox, oy, 1); sol.push({ ui, cut: cutSel[ui], part: j, x: ox, y: oy });
            if (rec(i + 1, cl)) return true;
            sol.pop(); put(sh, ox, oy, 0); pused[ui][j] = 0;
            if (aborted) return false;
          }
          continue;
        }
        if (used[ui]) continue;
        const sh = u.shape, ox = tx - sh.ax, oy = ty - sh.ay;
        if (fits(sh, ox, oy)) {
          used[ui] = 1; put(sh, ox, oy, 1); sol.push({ ui, x: ox, y: oy });
          if (rec(i + 1, cl)) return true;
          sol.pop(); put(sh, ox, oy, 0); used[ui] = 0;
          if (aborted) return false;
        }
        if (cl > 0 && u.cuts) {
          for (let c = 0; c < u.cuts.length; c++) {
            const ps = u.cuts[c].parts;
            for (let j = 0; j < ps.length; j++) {
              const psh = ps[j].shape, pox = tx - psh.ax, poy = ty - psh.ay;
              if (!fits(psh, pox, poy)) continue;
              cutSel[ui] = c; pused[ui].fill(0); pused[ui][j] = 1; put(psh, pox, poy, 1);
              sol.push({ ui, cut: c, part: j, x: pox, y: poy });
              if (rec(i + 1, cl - 1)) return true;
              sol.pop(); put(psh, pox, poy, 0); pused[ui][j] = 0; cutSel[ui] = -1;
              if (aborted) return false;
            }
          }
        }
      }
      return false;
    }

    const ok = rec(0, cutsLeft);
    return { ok, sol: ok ? sol.map(e => ({ ...e, ui: order[e.ui] })) : null, aborted, nodes };
  }

  function protrude(pieces, r) {
    const idx = shuffled(pieces.map((_, i) => i).filter(i => pieces[i].sol && !pieces[i].mod && pieces[i].cells.length <= 7), r);
    for (const i of idx) {
      const P = pieces[i];
      for (const dir of shuffled(['R', 'L', 'D', 'U'], r)) {
        let starts;
        if (dir === 'R') starts = P.cells.filter(c => c[0] === P.w - 1).map(([x, y]) => [x + 1, y]);
        else if (dir === 'L') starts = P.cells.filter(c => c[0] === 0).map(([x, y]) => [x - 1, y]);
        else if (dir === 'D') starts = P.cells.filter(c => c[1] === P.h - 1).map(([x, y]) => [x, y + 1]);
        else starts = P.cells.filter(c => c[1] === 0).map(([x, y]) => [x, y - 1]);
        const inHalf = ([x, y]) => dir === 'R' ? x >= P.w : dir === 'L' ? x < 0 : dir === 'D' ? y >= P.h : y < 0;
        for (let tr = 0; tr < 4; tr++) {
          const sz = r() < 0.3 ? 1 : r() < 0.65 ? 2 : 3;
          const st = starts[(r() * starts.length) | 0];
          const X = [st], xs = new Set([st[0] + ',' + st[1]]);
          while (X.length < sz) {
            const cand = [];
            for (const [x, y] of X) {
              for (const [dx, dy] of DIRS4) {
                const c = [x + dx, y + dy];
                if (!inHalf(c) || xs.has(c[0] + ',' + c[1])) continue;
                cand.push(c);
              }
            }
            if (!cand.length) break;
            const c = cand[(r() * cand.length) | 0];
            X.push(c); xs.add(c[0] + ',' + c[1]);
          }
          const nc = normCells(P.cells.concat(X));
          if (nc.w > CONFIG.MAX_EXTENT || nc.h > CONFIG.MAX_EXTENT) continue;
          const seam = dir === 'R' ? { axis: 'v', k: P.w - nc.x0 }
            : dir === 'L' ? { axis: 'v', k: -nc.x0 }
            : dir === 'D' ? { axis: 'h', k: P.h - nc.y0 }
            : { axis: 'h', k: -nc.y0 };
          const keepSide = (dir === 'R' || dir === 'D') ? 0 : 1;
          const out = pieces.slice();
          out[i] = { cells: nc.cells, w: nc.w, h: nc.h, sol: null, mod: { type: 'extra', seam, keep: { [keepSide]: P.sol } } };
          return out;
        }
      }
    }
    return null;
  }

  function mergePair(pieces, r) {
    const idx = shuffled(pieces.map((_, i) => i).filter(i => pieces[i].sol && !pieces[i].mod), r);
    for (let a = 0; a < idx.length; a++) {
      for (let b = a + 1; b < idx.length; b++) {
        const A = pieces[idx[a]], B = pieces[idx[b]];
        if (A.cells.length + B.cells.length > 10) continue;
        const ca = A.cells.map(([x, y]) => [x + A.sol.x, y + A.sol.y]);
        const cb = B.cells.map(([x, y]) => [x + B.sol.x, y + B.sol.y]);
        const sa = new Set(ca.map(c => c[0] + ',' + c[1]));
        const sb = new Set(cb.map(c => c[0] + ',' + c[1]));
        let seam = null, first = null, second = null;
        for (const [P, Q, qs, pp, qq] of [[ca, cb, sb, A, B], [cb, ca, sa, B, A]]) {
          const maxPX = Math.max(...P.map(c => c[0])), minQX = Math.min(...Q.map(c => c[0]));
          if (maxPX + 1 === minQX && P.some(([x, y]) => x === minQX - 1 && qs.has(minQX + ',' + y))) {
            seam = { axis: 'v', k: minQX }; first = pp; second = qq; break;
          }
          const maxPY = Math.max(...P.map(c => c[1])), minQY = Math.min(...Q.map(c => c[1]));
          if (maxPY + 1 === minQY && P.some(([x, y]) => y === minQY - 1 && qs.has(x + ',' + minQY))) {
            seam = { axis: 'h', k: minQY }; first = pp; second = qq; break;
          }
        }
        if (!seam) continue;
        const nc = normCells(ca.concat(cb));
        if (nc.w > CONFIG.MAX_EXTENT || nc.h > CONFIG.MAX_EXTENT) continue;
        const s2 = { axis: seam.axis, k: seam.k - (seam.axis === 'v' ? nc.x0 : nc.y0) };
        const out = pieces.filter((_, i) => i !== idx[a] && i !== idx[b]);
        out.push({ cells: nc.cells, w: nc.w, h: nc.h, sol: null, mod: { type: 'merge', seam: s2, keep: { 0: first.sol, 1: second.sol } } });
        return out;
      }
    }
    return null;
  }

  /* Generate an endless guaranteed-solvable board that rewards cutting (zero locked tiers!) */
  function generateEndlessLevel(opts = {}) {
    const boardNum = Math.max(1, (opts.boardNum | 0) || 1);
    const chosenSize = opts.size === 'shuffle'
      ? [4, 5, 6, 7][hash32(boardNum * 7919 + 17) % 4]
      : (CONFIG.TIERS_BY_SIZE[opts.size] ? opts.size : 4);
    const tier = CONFIG.TIERS_BY_SIZE[chosenSize] || CONFIG.TIERS_BY_SIZE[4];
    const baseSeed = opts.seed !== undefined ? (opts.seed >>> 0) : hash32(boardNum * 977 + chosenSize * 131 + 7);
    const r = rngFrom(baseSeed);

    const maxSize = Math.min(9, Math.ceil((tier.n * tier.n) / tier.k * 1.55));
    const minSize = 3;

    let basePieces = null;
    for (let attempt = 0; attempt < 350; attempt++) {
      const regions = partitionGrid(tier.n, tier.k, r);
      if (!regions) continue;
      const shapes = regions.map(normCells);
      if (shapes.some(s => s.cells.length < minSize || s.cells.length > maxSize || s.w > CONFIG.MAX_EXTENT || s.h > CONFIG.MAX_EXTENT)) continue;
      const keys = shapes.map(s => shapeKey(s.cells));
      if (new Set(keys).size < shapes.length - 1) continue;

      const decoys = [];
      for (let i = 0; i < tier.decoys; i++) {
        const refLen = shapes[(r() * shapes.length) | 0].cells.length;
        const sz = Math.max(minSize, Math.min(maxSize, refLen + (r() < 0.5 ? 0 : r() < 0.5 ? -1 : 1)));
        decoys.push(randomPoly(sz, r));
      }
      basePieces = shapes.map(s => ({ cells: s.cells, w: s.w, h: s.h, sol: { x: s.x0, y: s.y0 }, mod: null }))
        .concat(decoys.map(d => ({ cells: d.cells, w: d.w, h: d.h, sol: null, mod: null })));
      break;
    }

    if (!basePieces) {
      // Deterministic exact n x n row-strip fallback (valid for ANY grid size n!)
      basePieces = [];
      for (let row = 0; row < tier.n; row++) {
        const splitAt = (tier.n / 2) | 0;
        const leftCells = Array.from({ length: splitAt }, (_, x) => [x, 0]);
        const rightCells = Array.from({ length: tier.n - splitAt }, (_, x) => [x, 0]);
        basePieces.push({ cells: leftCells, w: splitAt, h: 1, sol: { x: 0, y: row }, mod: null });
        basePieces.push({ cells: rightCells, w: tier.n - splitAt, h: 1, sol: { x: splitAt, y: row }, mod: null });
      }
      basePieces.push({ cells: [[0, 0], [1, 0], [1, 1]], w: 2, h: 2, sol: null, mod: null });
    }

    // Mutate so cutting is meaningfully required (verify 0-cut fails!)
    let finalPieces = basePieces;
    const rMut = rngFrom(baseSeed ^ 0x2c1b3c6d);
    for (let attempt = 0; attempt < 26; attempt++) {
      let cur = basePieces.map(q => ({ ...q }));
      let ok = true;
      for (let c = 0; c < tier.cutsNeeded; c++) {
        const nxt = (rMut() < 0.35 && mergePair(cur, rMut)) || protrude(cur, rMut);
        if (!nxt) { ok = false; break; }
        cur = nxt;
      }
      if (!ok) continue;
      const units0 = cur.map(q => solverUnit(q.cells, q.w, q.h, false));
      const check0 = solveTiling(tier.n, null, units0, 0, 32000);
      if (!check0.ok) {
        finalPieces = cur;
        break;
      }
    }

    // Assign shuffled vivid colors
    const colors = shuffled(Array.from({ length: 12 }, (_, i) => i), rngFrom(baseSeed ^ 0x55aa33));
    const pieces = shuffled(finalPieces, rngFrom(baseSeed ^ 0x9911)).map((p, idx) => ({
      id: idx,
      cells: p.cells,
      w: p.w,
      h: p.h,
      colorIdx: colors[idx % colors.length],
      sol: p.sol,
      mod: p.mod
    }));

    return { n: tier.n, boardNum, seed: baseSeed, pieces };
  }

  /* Mathematically prove a generated level's constructive solution covers n x n with 0 gaps/overlaps */
  function verifyConstructiveSolution(level) {
    const n = level.n;
    const grid = new Uint8Array(n * n);
    for (const p of level.pieces) {
      if (p.sol) {
        for (const [cx, cy] of p.cells) {
          const x = p.sol.x + cx, y = p.sol.y + cy;
          if (x < 0 || y < 0 || x >= n || y >= n || grid[y * n + x]) return false;
          grid[y * n + x] = 1;
        }
      } else if (p.mod && p.mod.seam && p.mod.keep) {
        const parts = partsFor(p.cells, p.mod.seam.axis, p.mod.seam.k);
        for (const pt of parts) {
          const pos = p.mod.keep[pt.side];
          if (!pos) continue;
          for (const [cx, cy] of pt.cells) {
            const x = pos.x + cx, y = pos.y + cy;
            if (x < 0 || y < 0 || x >= n || y >= n || grid[y * n + x]) return false;
            grid[y * n + x] = 1;
          }
        }
      }
    }
    return grid.every(v => v === 1);
  }

  /* Live Hint from any current board state (instant constructive plan + exact-cover solver!) */
  function findLiveHint(n, pieces) {
    const live = pieces.filter(p => !p.inContainer && !p.gone);
    const occ = new Uint8Array(n * n);
    for (const p of live) {
      if (!p.gridPos) continue;
      for (const [cx, cy] of p.cells) {
        const gx = p.gridPos.x + cx, gy = p.gridPos.y + cy;
        if (gx >= 0 && gy >= 0 && gx < n && gy < n) occ[gy * n + gx] = 1;
      }
    }
    // Instant O(1) plan hint when intact constructive pieces exist (zero mobile frame stutter on 7x7!)
    const fitsOcc = (cells, ox, oy) => cells.every(([cx, cy]) => {
      const x = ox + cx, y = oy + cy;
      return x >= 0 && y >= 0 && x < n && y < n && !occ[y * n + x];
    });
    for (const p of live) {
      if (!p.gridPos && p.sol && fitsOcc(p.cells, p.sol.x, p.sol.y)) {
        return { kind: 'place', piece: p, pos: { x: p.sol.x, y: p.sol.y } };
      }
    }
    for (const p of live) {
      if (!p.gridPos && !p.isCut && p.mod && p.mod.seam) {
        return { kind: 'cut', piece: p, seam: p.mod.seam };
      }
    }
    const free = live.filter(p => !p.gridPos);
    const units = free.map(p => solverUnit(p.cells, p.w, p.h, p.w > 1 || p.h > 1));
    for (let cuts = 0; cuts <= 2; cuts++) {
      const res = solveTiling(n, occ, units, cuts, 60000);
      if (res.ok && res.sol && res.sol.length) {
        const whole = res.sol.find(e => e.cut === undefined);
        if (whole) return { kind: 'place', piece: free[whole.ui], pos: { x: whole.x, y: whole.y } };
        const cutMove = res.sol.find(e => e.cut !== undefined);
        if (cutMove) {
          const opt = units[cutMove.ui].cuts[cutMove.cut];
          return { kind: 'cut', piece: free[cutMove.ui], seam: { axis: opt.axis, k: opt.k } };
        }
      }
    }
    const allUnits = live.map(p => solverUnit(p.cells, p.w, p.h, p.w > 1 || p.h > 1));
    for (let cuts = 0; cuts <= 2; cuts++) {
      const res = solveTiling(n, null, allUnits, cuts, 60000);
      if (res.ok && res.sol) {
        const keep = new Set(res.sol.filter(e => e.cut === undefined && live[e.ui].gridPos && live[e.ui].gridPos.x === e.x && live[e.ui].gridPos.y === e.y).map(e => live[e.ui]));
        const wrong = live.find(p => p.gridPos && !keep.has(p));
        if (wrong) return { kind: 'remove', piece: wrong };
      }
    }
    return { kind: 'cut-any' };
  }

  const Puzzle = {
    CONFIG,
    hash32,
    rngFrom,
    normCells,
    splitBySeam,
    partsFor,
    cutOptions,
    solverUnit,
    solveTiling,
    generateEndlessLevel,
    verifyConstructiveSolution,
    findLiveHint
  };

  BEM.Puzzle = Puzzle;
  if (typeof module !== 'undefined' && module.exports) module.exports = Puzzle;
})(typeof window !== 'undefined' ? window : globalThis);
