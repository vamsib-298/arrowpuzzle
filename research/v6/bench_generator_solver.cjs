'use strict';
/**
 * C006-03 / C006-04 / C006-06 Comparative Mathematical Benchmarks
 * Independent clean-room models of frontier-recursive generation & occupancy solvers
 * benchmarked head-to-head against Arrow Atlas Engine/Generator/PuzzleDNA on identical geometries.
 * Zero GPL code copied; all code written independently from documented mathematical behavior.
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const Engine = require('../../app/src/main/assets/engine.js');
const Generator = require('../../app/src/main/assets/generator.js');
const PuzzleDNA = require('../../app/src/main/assets/dna.js');

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const ALL8 = [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return Number(sorted[idx].toFixed(3));
}
function stats(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const mean = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  return { n: arr.length, mean: Number(mean.toFixed(3)), p50: pct(s, 0.5), p95: pct(s, 0.95), p99: pct(s, 0.99), max: pct(s, 1.0) };
}

function runFrontierGenerator(seed, { n, maxLen, mask = 'rectangle', straightPref = 0.90, maxRecursionNodes = 150000, enforceAtlasHeadContract = false, maxSnakes = Infinity }) {
  const rnd = Generator.random(seed);
  const allowed = new Uint8Array(n * n);
  const maskCells = Generator.maskCells(n, n, mask);
  for (const c of maskCells) allowed[c] = 1;
  const occupied = new Uint8Array(n * n);
  const paths = [];
  const frontier = new Map();
  let nodeBudgetLeft = maxRecursionNodes;

  const hasClearRay = (head, dir) => {
    const [dx, dy] = DIRS[dir];
    let x = head % n + dx, y = Math.floor(head / n) + dy;
    while (x >= 0 && y >= 0 && x < n && y < n) {
      if (occupied[y * n + x]) return false;
      x += dx; y += dy;
    }
    return true;
  };
  const raySet = (head, dir) => {
    const s = new Uint8Array(n * n);
    const [dx, dy] = DIRS[dir];
    let x = head % n + dx, y = Math.floor(head / n) + dy;
    while (x >= 0 && y >= 0 && x < n && y < n) { s[y * n + x] = 1; x += dx; y += dy; }
    return s;
  };
  const nextToExisting = (cell, body) => {
    const cx = cell % n, cy = Math.floor(cell / n);
    for (const [dx, dy] of ALL8) {
      const nx = cx + dx, ny = cy + dy;
      if (nx >= 0 && ny >= 0 && nx < n && ny < n && occupied[ny * n + nx]) return true;
    }
    for (let i = 0; i < body.length - 1; i++) {
      const bx = body[i] % n, by = Math.floor(body[i] / n);
      if (Math.abs(bx - cx) <= 1 && Math.abs(by - cy) <= 1) return true;
    }
    return false;
  };
  const buildRecursive = (head, headDir, checkAdj) => {
    const forbidden = raySet(head, headDir);
    const inBody = new Uint8Array(n * n);
    inBody[head] = 1;
    const body = [head];
    if (enforceAtlasHeadContract) {
      // Force first backward step = head - headDir so tail->head exit direction matches headDir exactly.
      const bx = (head % n) - DIRS[headDir][0], by = Math.floor(head / n) - DIRS[headDir][1];
      if (bx < 0 || by < 0 || bx >= n || by >= n) return [head];
      const bc = by * n + bx;
      if (!allowed[bc] || occupied[bc] || forbidden[bc]) return [head];
      if (checkAdj && !nextToExisting(bc, body)) return [head];
      inBody[bc] = 1; body.push(bc);
    }
    let best = body.slice();
    const dfs = (prevDir) => {
      if (body.length >= maxLen) { best = body.slice(); return true; }
      if (--nodeBudgetLeft <= 0) return true;
      const tail = body[body.length - 1];
      const tx = tail % n, ty = Math.floor(tail / n);
      const possible = [];
      for (let d = 0; d < 4; d++) {
        const nx = tx + DIRS[d][0], ny = ty + DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const nc = ny * n + nx;
        if (!allowed[nc] || occupied[nc] || inBody[nc] || forbidden[nc]) continue;
        if (checkAdj && !nextToExisting(nc, body)) continue;
        possible.push(d);
      }
      if (!possible.length) return false;
      for (let i = possible.length - 1; i > 0; i--) {
        const j = rnd(i + 1);
        [possible[i], possible[j]] = [possible[j], possible[i]];
      }
      if (prevDir >= 0 && possible.includes(prevDir) && rnd(1000) < straightPref * 1000) {
        possible.splice(possible.indexOf(prevDir), 1);
        possible.unshift(prevDir);
      }
      for (const d of possible) {
        const nc = (ty + DIRS[d][1]) * n + (tx + DIRS[d][0]);
        inBody[nc] = 1; body.push(nc);
        if (body.length > best.length) best = body.slice();
        const done = dfs(d);
        body.pop(); inBody[nc] = 0;
        if (done) return true;
      }
      return false;
    };
    dfs(enforceAtlasHeadContract ? (headDir + 2) % 4 : -1);
    return best;
  };

  const addSnake = (headToTail, headDir) => {
    if (headToTail.length < 2) return false;
    paths.push({ body: headToTail, dir: headDir });
    for (const c of headToTail) {
      occupied[c] = 1;
      for (let d = 0; d < 4; d++) frontier.delete(c * 4 + d);
    }
    for (const c of headToTail) {
      const cx = c % n, cy = Math.floor(c / n);
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const nc = ny * n + nx;
        if (!allowed[nc] || occupied[nc]) continue;
        for (let hd = 0; hd < 4; hd++) {
          if (hasClearRay(nc, hd)) frontier.set(nc * 4 + hd, [nc, hd]);
        }
      }
    }
    return true;
  };

  let firstHead = -1;
  for (let a = 0; a < 100; a++) {
    const c = rnd(n * n);
    if (allowed[c]) { firstHead = c; break; }
  }
  if (firstHead < 0) return null;
  const firstDir = rnd(4);
  const firstBody = buildRecursive(firstHead, firstDir, false);
  if (firstBody.length >= 2) addSnake(firstBody, firstDir);

  while (frontier.size > 0 && nodeBudgetLeft > 0 && paths.length < maxSnakes) {
    const cands = [...frontier.values()];
    for (let i = cands.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
    let best = null, bestDir = 0;
    for (const [h, d] of cands) {
      if (occupied[h] || !allowed[h] || !hasClearRay(h, d)) {
        frontier.delete(h * 4 + d);
        continue;
      }
      const b = buildRecursive(h, d, true);
      if (b.length >= 2 && (!best || b.length > best.length)) {
        best = b; bestDir = d;
        if (b.length >= maxLen) break;
      }
    }
    if (!best) break;
    addSnake(best, bestDir);
  }

  const grid = new Int32Array(n * n).fill(-1);
  paths.forEach((p, idx) => p.body.forEach(c => { grid[c] = idx; }));
  const blockers = paths.map((p, idx) => {
    const [dx, dy] = DIRS[p.dir];
    let x = p.body[0] % n + dx, y = Math.floor(p.body[0] / n) + dy;
    const set = new Set();
    while (x >= 0 && y >= 0 && x < n && y < n) {
      const o = grid[y * n + x];
      if (o >= 0 && o !== idx) set.add(o);
      x += dx; y += dy;
    }
    return [...set];
  });
  const indeg = blockers.map(b => b.length);
  const unlocks = paths.map(() => []);
  blockers.forEach((bs, i) => bs.forEach(b => unlocks[b].push(i)));
  const q = [], depth = new Int32Array(paths.length).fill(1);
  indeg.forEach((v, i) => { if (v === 0) q.push(i); });
  for (let i = 0; i < q.length; i++) {
    for (const nxt of unlocks[q[i]]) {
      if (depth[q[i]] + 1 > depth[nxt]) depth[nxt] = depth[q[i]] + 1;
      if (--indeg[nxt] === 0) q.push(nxt);
    }
  }
  const solved = q.length === paths.length;
  const maxDepth = solved && depth.length ? Math.max(...depth) : 0;
  const usedCells = paths.reduce((s, p) => s + p.body.length, 0);
  if (enforceAtlasHeadContract && paths.length > 0) {
    const atlasPaths = paths.map(p => p.body.slice().reverse());
    const compiled = Engine.compile(n, atlasPaths);
    const sol = Engine.solve(compiled);
    if (!sol.solved || !Engine.verifyOrder(compiled, sol.order)) {
      throw Error('Atlas-contract frontier board failed Engine.compile/verifyOrder');
    }
  }
  return {
    n,
    arrows: paths.length,
    occupancy: usedCells / maskCells.length,
    depth: maxDepth,
    edges: blockers.reduce((s, b) => s + b.length, 0),
    initialFree: blockers.filter(b => b.length === 0).length,
    solved,
    budgetExhausted: nodeBudgetLeft <= 0
  };
}

const categories = [
  { name: 'small_6x6', n: 6, atlasCount: 8, maxLen: 4, mask: 'rectangle', trials: 25 },
  { name: 'medium_10x10', n: 10, atlasCount: 16, maxLen: 6, mask: 'rectangle', trials: 25 },
  { name: 'large_15x15', n: 15, atlasCount: 30, maxLen: 8, mask: 'rectangle', trials: 20 },
  { name: 'expert_20x20', n: 20, atlasCount: 55, maxLen: 10, mask: 'rectangle', trials: 12 },
  { name: 'silhouette_heart_12', n: 12, atlasCount: 14, maxLen: 6, mask: 'heart', trials: 20 },
  { name: 'silhouette_star_14', n: 14, atlasCount: 18, maxLen: 6, mask: 'star', trials: 20 }
];

const genBench = {};
for (const cat of categories) {
  const atlasMs = [], atlasOcc = [], atlasDepth = [], atlasArrows = [], atlasWidth = [];
  let atlasSolved = 0;
  const atlasSigs = new Set();
  Generator.clearCandidateCache();
  for (let i = 0; i < cat.trials; i++) {
    const seed = 70001 + i * 131;
    const t0 = performance.now();
    const b = Generator.generateBoard(seed, { width: cat.n, height: cat.n, count: cat.atlasCount, maxLength: cat.maxLen, mask: cat.mask, cache: false });
    const dt = performance.now() - t0;
    atlasMs.push(dt);
    if (b) {
      const sol = Engine.solve(b);
      if (sol.solved && Engine.verifyOrder(b, sol.order)) atlasSolved++;
      const playable = Generator.maskCells(cat.n, cat.n, cat.mask).length;
      atlasOcc.push(b.arrows.reduce((s, a) => s + a.length, 0) / playable);
      atlasDepth.push(sol.depth);
      atlasArrows.push(b.arrows.length);
      const dna = PuzzleDNA.extract(b);
      if (dna.poset) atlasWidth.push(dna.poset.width);
      atlasSigs.add(dna.structuralSignature);
    }
  }

  const frontMs = [], frontOcc = [], frontDepth = [], frontArrows = [];
  let frontSolved = 0, frontBudgetHits = 0;
  for (let i = 0; i < cat.trials; i++) {
    const seed = 70001 + i * 131;
    const t0 = performance.now();
    const res = runFrontierGenerator(seed, { n: cat.n, maxLen: cat.maxLen, mask: cat.mask, maxRecursionNodes: 150000 });
    const dt = performance.now() - t0;
    frontMs.push(dt);
    if (res) {
      if (res.solved) frontSolved++;
      if (res.budgetExhausted) frontBudgetHits++;
      frontOcc.push(res.occupancy);
      frontDepth.push(res.depth);
      frontArrows.push(res.arrows);
    }
  }

  const matchedMs = [], matchedOcc = [], matchedDepth = [], matchedArrows = [];
  let matchedSolved = 0, matchedBudgetHits = 0;
  for (let i = 0; i < cat.trials; i++) {
    const seed = 70001 + i * 131;
    const t0 = performance.now();
    const res = runFrontierGenerator(seed, { n: cat.n, maxLen: cat.maxLen, mask: cat.mask, maxRecursionNodes: 150000, enforceAtlasHeadContract: true, maxSnakes: cat.atlasCount });
    const dt = performance.now() - t0;
    matchedMs.push(dt);
    if (res) {
      if (res.solved) matchedSolved++;
      if (res.budgetExhausted) matchedBudgetHits++;
      matchedOcc.push(res.occupancy);
      matchedDepth.push(res.depth);
      matchedArrows.push(res.arrows);
    }
  }

  genBench[cat.name] = {
    atlas: {
      timeMs: stats(atlasMs),
      solvedRate: `${atlasSolved}/${cat.trials}`,
      meanArrows: stats(atlasArrows).mean,
      meanOccupancy: stats(atlasOcc).mean,
      meanDepth: stats(atlasDepth).mean,
      meanDilworthWidth: stats(atlasWidth).mean,
      uniqueStructuralSigs: atlasSigs.size
    },
    frontierSkeinContractModel: {
      timeMs: stats(frontMs),
      solvedRate: `${frontSolved}/${cat.trials}`,
      budgetExhausted: frontBudgetHits,
      meanArrows: stats(frontArrows).mean,
      meanOccupancy: stats(frontOcc).mean,
      meanDepth: stats(frontDepth).mean
    },
    frontierAtlasContractMatched: {
      timeMs: stats(matchedMs),
      solvedRate: `${matchedSolved}/${cat.trials}`,
      budgetExhausted: matchedBudgetHits,
      meanArrows: stats(matchedArrows).mean,
      meanOccupancy: stats(matchedOcc).mean,
      meanDepth: stats(matchedDepth).mean
    }
  };
}

function refIterativeOccupancySolve(board) {
  const n = board.n, count = board.arrows.length;
  const grid = new Int32Array(n * n).fill(-1);
  for (let id = 0; id < count; id++) for (const c of board.arrows[id]) grid[c] = id;
  const alive = new Uint8Array(count).fill(1);
  let rem = count;
  while (rem > 0) {
    let found = -1;
    for (let id = 0; id < count; id++) {
      if (!alive[id]) continue;
      const p = board.arrows[id], h = p[p.length - 1], pr = p[p.length - 2];
      const dx = (h % n) - (pr % n), dy = Math.floor(h / n) - Math.floor(pr / n);
      let x = (h % n) + dx, y = Math.floor(h / n) + dy, clear = true;
      while (x >= 0 && y >= 0 && x < n && y < n) {
        const occ = grid[y * n + x];
        if (occ >= 0 && occ !== id) { clear = false; break; }
        x += dx; y += dy;
      }
      if (clear) { found = id; break; }
    }
    if (found < 0) return false;
    alive[found] = 0; rem--;
    for (const c of board.arrows[found]) grid[c] = -1;
  }
  return true;
}

function refLineOfSightBuildAndQuery(board, live) {
  const n = board.n;
  const occ = new Uint8Array(n * n);
  for (let id = 0; id < board.arrows.length; id++) if (live[id]) for (const c of board.arrows[id]) occ[c] = 1;
  let blocked = 0;
  for (let id = 0; id < board.arrows.length; id++) {
    if (!live[id]) continue;
    const p = board.arrows[id], h = p[p.length - 1], pr = p[p.length - 2];
    const dx = (h % n) - (pr % n), dy = Math.floor(h / n) - Math.floor(pr / n);
    let x = (h % n) + dx, y = Math.floor(h / n) + dy;
    while (x >= 0 && y >= 0 && x < n && y < n) {
      if (occ[y * n + x]) { blocked++; break; }
      x += dx; y += dy;
    }
  }
  return blocked;
}

const solverBench = {};
for (const cfg of [
  { name: '6x6_8a', n: 6, count: 8, iters: 400 },
  { name: '12x12_22a', n: 12, count: 22, iters: 300 },
  { name: '24x24_90a', n: 24, count: 90, iters: 150 },
  { name: '48x48_300a', n: 48, count: 300, iters: 40 }
]) {
  const b = Generator.generateBoard(99101, { width: cfg.n, height: cfg.n, count: cfg.count, maxLength: 6, cache: false });
  const live = b.arrows.map(() => true);

  let t0 = performance.now();
  for (let i = 0; i < cfg.iters; i++) refIterativeOccupancySolve(b);
  const iterOccUs = ((performance.now() - t0) * 1000) / cfg.iters;

  t0 = performance.now();
  for (let i = 0; i < cfg.iters; i++) Engine.solve(b);
  const kahnUs = ((performance.now() - t0) * 1000) / cfg.iters;

  t0 = performance.now();
  for (let i = 0; i < cfg.iters; i++) {
    const compiled = Engine.compile(b.n, b.arrows);
    Engine.solve(compiled);
  }
  const compilePlusKahnUs = ((performance.now() - t0) * 1000) / cfg.iters;

  const order = Engine.solve(b).order;
  const playRuns = Math.max(10, Math.floor(cfg.iters / 2));
  t0 = performance.now();
  for (let i = 0; i < playRuns; i++) {
    const ig = Engine.createIncrementalGraph(b);
    for (const id of order) ig.remove(id);
  }
  const incPlayUs = ((performance.now() - t0) * 1000) / playRuns;

  t0 = performance.now();
  for (let i = 0; i < cfg.iters; i++) refLineOfSightBuildAndQuery(b, live);
  const losAllUs = ((performance.now() - t0) * 1000) / cfg.iters;

  const rc = Engine.buildRowColIndex(b.n, b.arrows);
  // Assert exact equivalence across solvers & blocker engines before timing
  const refSolved = refIterativeOccupancySolve(b);
  const kahnSolved = Engine.solve(b).solved;
  if (refSolved !== kahnSolved) throw Error(`Solver mismatch on ${cfg.name}: ref=${refSolved} kahn=${kahnSolved}`);
  let losCheck = 0, rcCheck = 0;
  for (let id = 0; id < b.arrows.length; id++) {
    const rcB = Engine.queryRowColBlockers(rc, b.n, b.arrows[id], id, live, false);
    const statB = b.blockers[id].find(x => live[x]) ?? -1;
    if (rcB !== statB) throw Error(`RowCol mismatch on ${cfg.name} id=${id}: rc=${rcB} static=${statB}`);
    if (rcB >= 0) rcCheck++;
  }
  losCheck = refLineOfSightBuildAndQuery(b, live);
  if (losCheck !== rcCheck) throw Error(`LineOfSight mismatch on ${cfg.name}: los=${losCheck} rc=${rcCheck}`);

  t0 = performance.now();
  for (let i = 0; i < cfg.iters; i++) {
    for (let id = 0; id < b.arrows.length; id++) Engine.queryRowColBlockers(rc, b.n, b.arrows[id], id, live, false);
  }
  const rowColAllUs = ((performance.now() - t0) * 1000) / cfg.iters;

  solverBench[cfg.name] = {
    arrows: b.arrows.length,
    iterOccupancySolveUs: Number(iterOccUs.toFixed(2)),
    kahnSolveUs: Number(kahnUs.toFixed(2)),
    compilePlusKahnUs: Number(compilePlusKahnUs.toFixed(2)),
    incrementalFullPlayUs: Number(incPlayUs.toFixed(2)),
    lineOfSightBuildAndAllQueriesUs: Number(losAllUs.toFixed(2)),
    rowColAllQueriesUs: Number(rowColAllUs.toFixed(2)),
    kahnSpeedupVsIterOcc: Number((iterOccUs / Math.max(0.01, kahnUs)).toFixed(2))
  };
}

function skeinProgression(L) {
  const step = Math.floor(L / 10);
  const sizeRed = step * 3;
  const livesRed = step * 1;
  const h = Math.max(1, 5 + Math.floor((L - 1) / 2) - sizeRed);
  const w = Math.max(1, 5 + Math.floor(L / 2) - sizeRed);
  const lives = Math.max(1, 5 - livesRed);
  const snakeLen = Math.max(4, Math.min(30, 3 + Math.floor(L / 2)));
  return { level: L, w, h, cells: w * h, snakeLen, lives };
}

function atlasV6Progression(L) {
  if (L <= 1000) return { level: L, source: 'packaged_1_1000', lives: 3 };
  const extra = L - 1000;
  const isRecovery = (L % 7 === 0);
  const isMilestone = (L % 25 === 0);
  const n = Math.min(16, Math.max(12, Math.round(11 + 1.35 * Math.log10(extra + 10))));
  const baseArrows = Math.min(42, Math.round(22 + 5.5 * Math.log10(extra + 10)));
  const count = isRecovery ? Math.max(16, baseArrows - 6) : isMilestone ? Math.min(44, baseArrows + 3) : baseArrows;
  const targetMinDepth = isRecovery ? 5 : Math.min(12, Math.round(7 + 1.4 * Math.log10(extra + 10)));
  return { level: L, source: 'deterministic_v6', n, cells: n * n, targetArrows: count, targetMinDepth, lives: 3, role: isRecovery ? 'recovery' : isMilestone ? 'milestone' : 'standard' };
}

const progressionLevels = [1, 10, 50, 100, 500, 1000, 1001, 10000, 100000, 1000000, 2147483646];
const progressionCompare = progressionLevels.map(L => ({
  level: L,
  skein: skeinProgression(L),
  atlasV6: atlasV6Progression(L)
}));

const out = {
  timestamp: new Date().toISOString(),
  node: process.version,
  generatorBenchmark: genBench,
  solverBenchmark: solverBench,
  progressionComparison: progressionCompare
};
const outPath = path.join(__dirname, 'results_gen_solver_prog.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({
  saved: outPath,
  genSummary: Object.fromEntries(Object.entries(genBench).map(([k, v]) => [k, { atlasP50ms: v.atlas.timeMs.p50, atlasMaxMs: v.atlas.timeMs.max, atlasDepth: v.atlas.meanDepth, atlasOcc: v.atlas.meanOccupancy, matchedP50ms: v.frontierAtlasContractMatched.timeMs.p50, matchedMaxMs: v.frontierAtlasContractMatched.timeMs.max, matchedDepth: v.frontierAtlasContractMatched.meanDepth, matchedOcc: v.frontierAtlasContractMatched.meanOccupancy, skeinModelP50ms: v.frontierSkeinContractModel.timeMs.p50, skeinModelOcc: v.frontierSkeinContractModel.meanOccupancy }])),
  solverSummary: solverBench,
  progressionExtremes: progressionCompare.filter(x => [1, 50, 1000, 1001, 100000, 1000000].includes(x.level))
}, null, 2));
