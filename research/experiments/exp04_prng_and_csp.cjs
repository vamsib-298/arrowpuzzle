'use strict';
/**
 * EXP-04 (PRNG Quality & Statistical Suite: LCG vs Mulberry32 vs SplitMix32 vs xoshiro128++)
 * EXP-05 (Backtracking CSP + Forward Checking vs Dependency-Guided Reverse Construction)
 * Isolated laboratory experiment — does NOT modify production code.
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const G = require('../../app/src/main/assets/generator.js');

function lcgRaw(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
}

function mulberry32Raw(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function splitmix32Raw(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return (z ^ (z >>> 16)) >>> 0;
  };
}

function xoshiro128ppRaw(seed) {
  const sm = splitmix32Raw(seed);
  let s0 = sm(), s1 = sm(), s2 = sm(), s3 = sm();
  const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0;
  return () => {
    const res = (rotl((s0 + s3) >>> 0, 7) + s0) >>> 0;
    const t = (s1 << 9) >>> 0;
    s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3;
    s2 ^= t; s3 = rotl(s3, 11);
    return res;
  };
}

function testPrng(name, rawFactory) {
  const N = 200000;
  const rng = rawFactory(42);
  const t0 = performance.now();
  const bins16 = new Int32Array(16);
  const lowBitChanges = { transitions: 0, prev: 0 };
  const pairBins = new Int32Array(64); // 8x8 2D pair chi-square
  let sumX = 0, sumX2 = 0, sumXY = 0, prevU = 0;

  for (let i = 0; i < N; i++) {
    const v = rng();
    const u = v / 4294967296;
    bins16[Math.floor(u * 16)]++;
    const lb = v & 1;
    if (i > 0) {
      if (lb !== lowBitChanges.prev) lowBitChanges.transitions++;
      const b1 = Math.floor(prevU * 8);
      const b2 = Math.floor(u * 8);
      pairBins[b1 * 8 + b2]++;
      sumXY += prevU * u;
    }
    lowBitChanges.prev = lb;
    sumX += u; sumX2 += u * u;
    prevU = u;
  }
  const ms = performance.now() - t0;

  // 1D Chi-square (df=15, 95% critical = 25.00)
  const exp1 = N / 16;
  let chi1 = 0;
  for (let i = 0; i < 16; i++) chi1 += ((bins16[i] - exp1) ** 2) / exp1;

  // 2D Pair Chi-square (df=63, 95% critical = 82.53)
  const exp2 = (N - 1) / 64;
  let chi2 = 0;
  for (let i = 0; i < 64; i++) chi2 += ((pairBins[i] - exp2) ** 2) / exp2;

  // Lag-1 autocorrelation
  const mean = sumX / N;
  const varX = sumX2 / N - mean * mean;
  const cov1 = (sumXY / (N - 1)) - mean * mean;
  const lag1Corr = cov1 / varX;

  // Low-bit transition ratio (ideal = 0.5000; LCG bit 0 alternates 1.0000!)
  const lowBitTransitionRate = lowBitChanges.transitions / (N - 1);

  return {
    prng: name,
    samples: N,
    nsPerDraw: Number(((ms * 1e6) / N).toFixed(2)),
    chiSquare1D_df15: Number(chi1.toFixed(2)),
    chiSquare2D_df63: Number(chi2.toFixed(2)),
    lag1Autocorrelation: Number(lag1Corr.toFixed(5)),
    lsbTransitionRate: Number(lowBitTransitionRate.toFixed(4)),
    lsbPeriodDefect: Math.abs(lowBitTransitionRate - 0.5) > 0.05
  };
}

// --- EXP-05: Backtracking CSP (Haralick-Elliott Forward Checking) vs Reverse Construction ---
/**
 * Attempt to pack `target` arrows on an n x n grid using backtracking CSP over
 * candidate straight/L arrows, checking acyclicity incrementally via reachability.
 */
function solveCSPPack(n, target, seed, nodeLimit = 15000) {
  const rng = mulberry32Raw(seed);
  // Pre-enumerate a bounded candidate pool of length-2 and length-3 arrows
  const cands = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const c0 = y * n + x;
      for (const [dx, dy] of E.directions) {
        const x1 = x + dx, y1 = y + dy;
        if (x1 < 0 || y1 < 0 || x1 >= n || y1 >= n) continue;
        const c1 = y1 * n + x1;
        cands.push([c0, c1]);
      }
    }
  }
  // Fisher-Yates shuffle
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor((rng() / 4294967296) * (i + 1));
    const tmp = cands[i]; cands[i] = cands[j]; cands[j] = tmp;
  }
  // Precompute rays
  const rays = cands.map(p => E.ray(n, p));
  const occ = new Int16Array(n * n).fill(-1);
  const chosen = [];
  let nodes = 0;

  function isAcyclic(paths) {
    try {
      const b = E.compile(n, paths);
      return E.solve(b).solved;
    } catch { return false; }
  }

  function backtrack(startIdx) {
    nodes++;
    if (nodes > nodeLimit) return false;
    if (chosen.length === target) return isAcyclic(chosen);
    // Forward checking: count remaining free cells
    let freeCells = 0;
    for (let c = 0; c < n * n; c++) if (occ[c] === -1) freeCells++;
    if (freeCells < 2 * (target - chosen.length)) return false;

    for (let i = startIdx; i < cands.length; i++) {
      const p = cands[i];
      if (occ[p[0]] !== -1 || occ[p[1]] !== -1) continue;
      occ[p[0]] = chosen.length;
      occ[p[1]] = chosen.length;
      chosen.push(p);
      // Incremental acyclicity forward-check every placement
      if (isAcyclic(chosen)) {
        if (backtrack(i + 1)) return true;
      }
      chosen.pop();
      occ[p[0]] = -1;
      occ[p[1]] = -1;
      if (nodes > nodeLimit) return false;
    }
    return false;
  }

  const t0 = performance.now();
  const ok = backtrack(0);
  const ms = performance.now() - t0;
  return { solved: ok, nodes, ms: Number(ms.toFixed(3)), hitBudget: nodes >= nodeLimit };
}

function benchCSPvsReverse() {
  const cases = [
    { label: '5x5_6arrows', n: 5, count: 6 },
    { label: '7x7_12arrows', n: 7, count: 12 },
    { label: '10x10_24arrows', n: 10, count: 24 },
    { label: '12x12_40arrows', n: 12, count: 40 }
  ];
  const rows = [];
  for (const tc of cases) {
    let cspOk = 0, cspMs = 0, cspNodes = 0, cspBudgets = 0;
    let revOk = 0, revMs = 0;
    const trials = 10;
    for (let i = 0; i < trials; i++) {
      const rCsp = solveCSPPack(tc.n, tc.count, 5000 + i, 5000);
      if (rCsp.solved) cspOk++;
      if (rCsp.hitBudget) cspBudgets++;
      cspMs += rCsp.ms;
      cspNodes += rCsp.nodes;

      const t0 = performance.now();
      const b = G.generateBoard(5000 + i, { width: tc.n, height: tc.n, count: tc.count, template: 'cascade', cache: false });
      const dt = performance.now() - t0;
      if (b && E.solve(b).solved) revOk++;
      revMs += dt;
    }
    rows.push({
      case: tc.label,
      trials,
      cspForwardCheck: { solved: cspOk, budgetExhausted: cspBudgets, meanMs: Number((cspMs / trials).toFixed(3)), meanNodes: Math.round(cspNodes / trials) },
      reverseConstruction: { solved: revOk, meanMs: Number((revMs / trials).toFixed(3)) }
    });
  }
  return rows;
}

const out = {
  exp04_prng_quality: [
    testPrng('lcg_nr32_current', lcgRaw),
    testPrng('mulberry32', mulberry32Raw),
    testPrng('splitmix32', splitmix32Raw),
    testPrng('xoshiro128pp', xoshiro128ppRaw)
  ],
  exp05_csp_vs_reverse: benchCSPvsReverse()
};

fs.writeFileSync(path.join(__dirname, 'results_exp04_exp05.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
