'use strict';
/*
 * R002-04I deterministic random generation audit (research only; never imported by production).
 * Reproduce:  node .work\swarm\slot.cjs cpu --tag A04I -- node research\r002\r002_04i_prng.cjs
 * Quick smoke (no file written): node research\r002\r002_04i_prng.cjs --quick
 * Every run is deterministic: fixed seeds, no Math.random, no wall-clock input except timing fields.
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const ROOT = path.join(__dirname, '..', '..');
const asset = p => path.join(ROOT, 'app', 'src', 'main', 'assets', p);
const E = require(asset('engine.js'));
const G = require(asset('generator.js'));
const W = require(asset('workshop.js'));
const Studio = require(asset('studio.js'));
const { LEVELS } = require('./r002_02_proof_audit.cjs');

const QUICK = process.argv.includes('--quick');
const OUT = path.join(__dirname, 'results_r002_04i_prng.json');
const T0 = performance.now();
const TWO32 = 4294967296;
const BASE_SEED = 20261128;
const log = (...a) => console.log(...a);

// ---------------------------------------------------------------- generators (raw uint32 streams)
const A_LCG = 1664525, C_LCG = 1013904223;
function lcgRaw(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, A_LCG) + C_LCG) >>> 0); }
function fmix32(h) { // MurmurHash3 32-bit finalizer
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0;
}
function splitmix32Raw(seed) { let s = seed >>> 0; return () => { s = (s + 0x9e3779b9) >>> 0; return fmix32(s); }; }
const rotl = (x, k) => (x << k) | (x >>> (32 - k));
function xoshiro128ssRaw(seed) { // xoshiro128** 1.1 (Blackman & Vigna reference C, prng.di.unimi.it/xoshiro128starstar.c)
  const sm = splitmix32Raw(seed);
  let s0 = sm() | 0, s1 = sm() | 0, s2 = sm() | 0, s3 = sm() | 0;
  if ((s0 | s1 | s2 | s3) === 0) s0 = 1;
  return () => {
    const result = Math.imul(rotl(Math.imul(s1, 5), 7), 9) >>> 0;
    const t = s1 << 9;
    s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rotl(s3, 11);
    return result;
  };
}
function umulhi32(a, b) {
  const a0 = a & 0xffff, a1 = a >>> 16, b0 = b & 0xffff, b1 = b >>> 16;
  const t0 = a0 * b0, t1 = a1 * b0 + (t0 >>> 16), t2 = a0 * b1 + (t1 & 0xffff);
  return (a1 * b1 + (t1 >>> 16) + (t2 >>> 16)) >>> 0;
}
const PCG_MUL_HI = 0x5851F42D, PCG_MUL_LO = 0x4C957F2D; // 6364136223846793005
function pcg32Raw(initstate, initseq = 54) { // pcg32_srandom_r / pcg32_random_r (XSH-RR), pcg-c-basic
  let shi = 0, slo = 0;
  const seqlo = initseq >>> 0, seqhi = Math.floor(initseq / TWO32) >>> 0;
  const inclo = ((seqlo << 1) | 1) >>> 0, inchi = ((seqhi << 1) | (seqlo >>> 31)) >>> 0;
  const step = () => {
    const lo = Math.imul(slo, PCG_MUL_LO) >>> 0;
    const hi = (umulhi32(slo, PCG_MUL_LO) + Math.imul(shi, PCG_MUL_LO) + Math.imul(slo, PCG_MUL_HI)) >>> 0;
    const nlo = lo + inclo;
    slo = nlo >>> 0; shi = (hi + inchi + (nlo >= TWO32 ? 1 : 0)) >>> 0;
  };
  const next = () => {
    const ohi = shi, olo = slo;
    step();
    const xlo = ((olo >>> 18) | (ohi << 14)) ^ olo, xhi = (ohi >>> 18) ^ ohi;
    const xs = ((xlo >>> 27) | (xhi << 5)) >>> 0, rot = ohi >>> 27;
    return ((xs >>> rot) | (xs << ((-rot) & 31))) >>> 0;
  };
  step();
  const islo = initstate >>> 0, ishi = Math.floor(initstate / TWO32) >>> 0;
  const add = slo + islo; slo = add >>> 0; shi = (shi + ishi + (add >= TWO32 ? 1 : 0)) >>> 0;
  step();
  return next;
}
function pcg32BigInt(initstate, initseq) {
  const M = (1n << 64n) - 1n, MUL = 6364136223846793005n;
  let state = 0n; const inc = ((BigInt(initseq) << 1n) | 1n) & M;
  const step = () => { state = (state * MUL + inc) & M; };
  const next = () => {
    const old = state; step();
    const xs = Number((((old >> 18n) ^ old) >> 27n) & 0xffffffffn), rot = Number(old >> 59n);
    return ((xs >>> rot) | (xs << ((-rot) & 31))) >>> 0;
  };
  step(); state = (state + BigInt(initstate)) & M; step();
  return next;
}
const mapRand = (u, max) => (max <= 0 ? 0 : Math.floor((u / TWO32) * max)); // generator.js:9 mapping

// mapped-stream factories: f(seed) -> rand(max)
const VARIANTS = {
  production_lcg: seed => G.random(seed), // the real generator.js function, not a copy
  lcg_hashed_seed: seed => { const r = lcgRaw(fmix32(seed >>> 0)); return m => mapRand(r(), m); },
  splitmix32: seed => { const r = splitmix32Raw(seed); return m => mapRand(r(), m); },
  xoshiro128ss: seed => { const r = xoshiro128ssRaw(seed); return m => mapRand(r(), m); },
  pcg32: seed => { const r = pcg32Raw(seed >>> 0, 54); return m => mapRand(r(), m); },
  control_lcg_low16: seed => { const r = lcgRaw(seed); return m => mapRand(((r() & 0xffff) << 16) >>> 0, m); }
};

// ---------------------------------------------------------------- statistics
const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lnGamma(z) {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1; let x = 0.99999999999980993;
  for (let i = 0; i < 8; i++) x += LANCZOS[i] / (z + i + 1);
  const t = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function gammaPSeries(a, x) {
  let sum = 1 / a, del = sum, ap = a;
  for (let n = 0; n < 1e6; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
  return sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
}
function gammaQCf(a, x) {
  const FPMIN = 1e-300; let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 1e6; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
function gammaQ(a, x) { if (x <= 0) return 1; return x < a + 1 ? Math.max(0, 1 - gammaPSeries(a, x)) : gammaQCf(a, x); }
const chi2sf = (x, df) => gammaQ(df / 2, x / 2);
const normal2 = z => gammaQ(0.5, (z * z) / 2); // two-sided p = erfc(|z|/sqrt2)
function ksUniform(ps) {
  const a = ps.slice().sort((x, y) => x - y), n = a.length; let d = 0;
  for (let i = 0; i < n; i++) d = Math.max(d, (i + 1) / n - a[i], a[i] - i / n);
  const en = Math.sqrt(n), lam = (en + 0.12 + 0.11 / en) * d;
  let sum = 0, sign = 1, prev = 0;
  for (let j = 1; j <= 100; j++) {
    const term = 2 * sign * Math.exp(-2 * j * j * lam * lam); sum += term;
    if (Math.abs(term) <= 1e-12 * Math.abs(sum) || Math.abs(term) <= 1e-14 * prev) return { n, D: r6(d), p: r6(Math.min(1, Math.max(0, sum))) };
    sign = -sign; prev = Math.abs(term);
  }
  return { n, D: r6(d), p: 1 };
}
const r6 = x => (x === 0 || !Number.isFinite(x) ? x : Math.abs(x) < 1e-4 ? Number(x.toPrecision(4)) : Number(x.toFixed(6)));

function testFreq(r, m) {
  const c = new Float64Array(m); for (let i = 0; i < r.length; i++) c[r[i]]++;
  const e = r.length / m; let x = 0; for (const v of c) x += (v - e) ** 2 / e;
  return { stat: r6(x), df: m - 1, p: r6(chi2sf(x, m - 1)) };
}
function testSerialPairs(r, m) {
  const c = new Float64Array(m * m), P = r.length >> 1;
  for (let j = 0; j < P; j++) c[r[2 * j] * m + r[2 * j + 1]]++;
  const e = P / (m * m); let x = 0; for (const v of c) x += (v - e) ** 2 / e;
  return { stat: r6(x), df: m * m - 1, p: r6(chi2sf(x, m * m - 1)), pairs: P };
}
function testLag1(r) {
  const n = r.length; let s = 0, s2 = 0, sxy = 0;
  for (let i = 0; i < n; i++) { s += r[i]; s2 += r[i] * r[i]; if (i) sxy += r[i - 1] * r[i]; }
  const mean = s / n, v = s2 / n - mean * mean, cov = sxy / (n - 1) - mean * mean, rho = cov / v, z = rho * Math.sqrt(n);
  return { rho: r6(rho), z: r6(z), p: r6(normal2(z)) };
}
function testRuns(r, m) {
  let n1 = 0, n2 = 0, runs = 0, prev = -1;
  for (let i = 0; i < r.length; i++) { const b = 2 * r[i] < m ? 1 : 0; if (b) n1++; else n2++; if (b !== prev) runs++; prev = b; }
  const n = n1 + n2, mu = (2 * n1 * n2) / n + 1, v = (2 * n1 * n2 * (2 * n1 * n2 - n)) / (n * n * (n - 1)), z = (runs - mu) / Math.sqrt(v);
  return { runs, expected: r6(mu), z: r6(z), p: r6(normal2(z)) };
}
function testGap(r, m) {
  const p = 1 / m, q = 1 - p, gaps = []; let last = -1;
  for (let i = 0; i < r.length; i++) if (r[i] === 0) { if (last >= 0) gaps.push(i - last - 1); last = i; }
  const Gn = gaps.length; let t = 1;
  while (t < 200 && Gn * p * q ** t >= 5 && Gn * q ** (t + 1) >= 5) t++;
  const obs = new Float64Array(t + 1); for (const g of gaps) obs[Math.min(g, t)]++;
  let x = 0; for (let g = 0; g <= t; g++) { const e = g < t ? Gn * p * q ** g : Gn * q ** t; x += (obs[g] - e) ** 2 / e; }
  return { gaps: Gn, bins: t + 1, stat: r6(x), df: t, p: r6(chi2sf(x, t)) };
}
function poissonChi(counts, lambda) {
  const K = counts.length, maxJ = Math.max(...counts, Math.ceil(lambda * 3));
  const pmf = []; let lp = -lambda; for (let j = 0; j <= maxJ + 1; j++) { pmf.push(Math.exp(lp)); lp += Math.log(lambda) - Math.log(j + 1); }
  // bins: merge from both tails until expected >= 5
  let lo = 0, cumLo = pmf[0]; while (K * cumLo < 5) { lo++; cumLo += pmf[lo]; }
  let hi = maxJ, cumHi = 1 - pmf.slice(0, maxJ).reduce((a, b) => a + b, 0); while (K * cumHi < 5) { hi--; cumHi += pmf[hi]; }
  const bins = [], exp = [];
  bins.push(counts.filter(c => c <= lo).length); exp.push(K * cumLo);
  for (let j = lo + 1; j < hi; j++) { bins.push(counts.filter(c => c === j).length); exp.push(K * pmf[j]); }
  bins.push(counts.filter(c => c >= hi).length); exp.push(K * cumHi);
  let x = 0; for (let i = 0; i < bins.length; i++) x += (bins[i] - exp[i]) ** 2 / exp[i];
  const total = counts.reduce((a, b) => a + b, 0), zTot = (total - K * lambda) / Math.sqrt(K * lambda);
  return { reps: K, lambda, meanJ: r6(total / K), chi: r6(x), df: bins.length - 1, p: r6(chi2sf(x, bins.length - 1)), totalJ: total, zTotal: r6(zTot), pTotal: r6(normal2(zTot)) };
}
function birthdaySpacings(sampler, reps, mB = 1024, daysBits = 24) {
  const days = 2 ** daysBits, lambda = mB ** 3 / (4 * days), counts = [];
  const y = new Float64Array(mB), sp = new Float64Array(mB);
  for (let k = 0; k < reps; k++) {
    for (let i = 0; i < mB; i++) y[i] = sampler();
    y.sort();
    for (let i = 1; i < mB; i++) sp[i - 1] = y[i] - y[i - 1];
    sp[mB - 1] = y[0] + days - y[mB - 1];
    sp.sort();
    let J = 0; for (let i = 1; i < mB; i++) if (sp[i] === sp[i - 1]) J++;
    counts.push(J);
  }
  return poissonChi(counts, lambda);
}

const results = {
  meta: {
    id: 'R002-04I', script: 'research/r002/r002_04i_prng.cjs', quick: QUICK, baseSeed: BASE_SEED, node: process.version,
    reproduce: 'node .work\\swarm\\slot.cjs cpu --tag A04I -- node research\\r002\\r002_04i_prng.cjs'
  }
};

// ---------------------------------------------------------------- 0. self-checks of statistics + implementations
{
  const statChecks = {
    chi2sf_3p841_df1: r6(chi2sf(3.841458820694124, 1)), chi2sf_25p00_df15: r6(chi2sf(24.99579013972863, 15)),
    chi2sf_82p53_df63: r6(chi2sf(82.52872654147597, 63)), normal2_1p959964: r6(normal2(1.959963984540054)),
    chi2sf_1000_df899: r6(chi2sf(1000, 899)), cycle1_chi1D_25p31_df15_p: r6(chi2sf(25.31, 15))
  };
  const pv = pcg32Raw(42, 54), got = Array.from({ length: 6 }, () => '0x' + pv().toString(16).padStart(8, '0'));
  const ref = ['0xa15c02b7', '0x7b47f409', '0xba1d3330', '0x83d2f293', '0xbfa4784b', '0xcbed606e'];
  let pcgBigMatch = 0; for (const s of [0, 1, 4301, 2 ** 32 - 1]) { const a = pcg32Raw(s, 54), b = pcg32BigInt(s, 54); let ok = true; for (let i = 0; i < 2000; i++) if (a() !== b()) ok = false; if (ok) pcgBigMatch++; }
  // production equivalence: G.random(seed)(max) === floor(lcgRaw/2^32*max)
  let eqChecks = 0, eqMismatch = 0;
  const maxes = [0, 1, 2, 3, 4, 5, 7, 8, 10, 13, 16, 29, 30, 64, 100, 1000, 16777216];
  for (let s = 0; s < (QUICK ? 2000 : 20000); s++) {
    const seed = s < 10 ? [0, 1, 2, 0xffffffff, 0x80000000, -1, 4301, 8801, 123, 707][s] : (s * 2654435761) >>> 0;
    const pr = G.random(seed), raw = lcgRaw(seed);
    for (let k = 0; k < 40; k++) { const m = maxes[k % maxes.length]; eqChecks++; if (pr(m) !== mapRand(raw(), m)) eqMismatch++; }
  }
  results.selfChecks = {
    statChecks, pcg32_seed42_seq54_first6: got, pcg32_reference_first6: ref, pcg32MatchesReferenceVector: got.join() === ref.join(),
    pcg32SplitVsBigIntSeedsMatched: pcgBigMatch + '/4 (2000 draws each)',
    productionEquivalence: { draws: eqChecks, mismatches: eqMismatch, note: 'G.random(seed)(max) vs floor((lcgRaw(seed)()/2^32)*max), maxes incl. 0,1,2^24' }
  };
  log('selfChecks', JSON.stringify(results.selfChecks));
}

// ---------------------------------------------------------------- 1. exact low-bit periods via affine jump-ahead
{
  const M = (1n << 32n) - 1n, a = BigInt(A_LCG), c = BigInt(C_LCG);
  const jump = k => { // x -> A x + C after k steps (mod 2^32)
    let A = 1n, C = 0n, ah = a, ch = c, kk = BigInt(k);
    while (kk > 0n) { if (kk & 1n) { A = (A * ah) & M; C = (C * ah + ch) & M; } ch = (ch * ah + ch) & M; ah = (ah * ah) & M; kk >>= 1n; }
    return [A, C];
  };
  const bits = [];
  for (let i = 0; i < 32; i++) {
    const [A, C] = jump(2 ** i), mod = (1n << BigInt(i + 1)) - 1n;
    bits.push({ bit: i, flipsEvery2pow: i, A_mod_2pow_i1_is_1: (A & mod) === 1n, C_mod_2pow_i1_is_2pow_i: (C & mod) === (1n << BigInt(i)), exactPeriod: '2^' + (i + 1) });
  }
  const [Afull, Cfull] = jump(2 ** 32), [Ahalf, Chalf] = jump(2 ** 31);
  // empirical: raw state bit transition rates and mapped parity transition rates (200k draws, seed 42 as in EXP-04)
  const N = 200000, raw = lcgRaw(42), bitTrans = new Array(8).fill(0); let prevX = raw();
  for (let i = 1; i < N; i++) { const x = raw(); for (let b = 0; b < 8; b++) if (((x ^ prevX) >>> b) & 1) bitTrans[b]++; prevX = x; }
  const mappedParity = {};
  for (let m = 2; m <= 30; m++) {
    const r = G.random(42); let prev = r(m) & 1, tr = 0;
    for (let i = 1; i < N; i++) { const v = r(m) & 1; if (v !== prev) tr++; prev = v; }
    mappedParity[m] = r6(tr / (N - 1));
  }
  // smallest power-of-two period of mapped outputs inside a 2^18 window (none expected)
  const W18 = QUICK ? 1 << 15 : 1 << 18, periodic = {};
  for (let m = 2; m <= 30; m++) {
    const r = G.random(BASE_SEED + m), arr = new Uint8Array(W18); for (let i = 0; i < W18; i++) arr[i] = r(m);
    let found = null;
    for (let j = 1; j <= 16 && !found; j++) { const p = 1 << j; let ok = true; for (let k = 0; k + p < W18; k++) if (arr[k] !== arr[k + p]) { ok = false; break; } if (ok) found = p; }
    periodic[m] = found;
  }
  results.lowBits = {
    recurrence: 'x_{k+1} = (1664525*x_k + 1013904223) mod 2^32; rand(max) = floor((x_{k+1}/2^32)*max), 0 if max<=0',
    hullDobell: { c_odd: C_LCG % 2 === 1, aMinus1_div4: (A_LCG - 1) % 4 === 0, jump2pow32_isIdentity: Afull === 1n && Cfull === 0n, jump2pow31_isIdentity: Ahalf === 1n && Chalf === 0n },
    exactBitPeriods: bits, allBitsExact: bits.every(b => b.A_mod_2pow_i1_is_1 && b.C_mod_2pow_i1_is_2pow_i),
    rawStateBitTransitionRate_seed42_200k: bitTrans.map(t => r6(t / (N - 1))),
    mappedParityTransitionRate_seed42_200k: mappedParity,
    mappedSmallestPow2PeriodInWindow: { window: W18, byMax: periodic }
  };
  log('lowBits allExact', results.lowBits.allBitsExact, 'rawTrans', results.lowBits.rawStateBitTransitionRate_seed42_200k.join(','));
}

// ---------------------------------------------------------------- 2. reproduce cycle-1 EXP-04 chi1D for the LCG and show its sampling spread
{
  const one = seed => { const raw = lcgRaw(seed), bins = new Float64Array(16), N = 200000; for (let i = 0; i < N; i++) bins[Math.floor((raw() / TWO32) * 16)]++; let x = 0; for (const b of bins) x += (b - N / 16) ** 2 / (N / 16); return x; };
  const seed42 = one(42), spread = []; for (let s = 1; s <= (QUICK ? 10 : 100); s++) spread.push(chi2sf(one(s), 15));
  results.cycle1Reproduction = {
    exp04_lcg_seed42_chi1D_df15: r6(seed42), p: r6(chi2sf(seed42, 15)),
    seeds1toN_count: spread.length, seeds_with_p_below_0p05: spread.filter(p => p < 0.05).length, ks_of_p: ksUniform(spread)
  };
  log('cycle1', JSON.stringify(results.cycle1Reproduction));
}

// ---------------------------------------------------------------- 3. single-stream battery, max = 2..30
{
  const NDRAW = QUICK ? 40000 : 400000, battery = {}, summary = {};
  const order = Object.keys(VARIANTS);
  order.forEach((name, gi) => {
    const rows = [], ps = [];
    for (let m = 2; m <= 30; m++) {
      const rnd = VARIANTS[name](BASE_SEED + 1000 * gi + m), r = new Uint8Array(NDRAW);
      for (let i = 0; i < NDRAW; i++) r[i] = rnd(m);
      const row = { max: m, freq: testFreq(r, m), serial: testSerialPairs(r, m), lag1: testLag1(r), runs: testRuns(r, m), gap: testGap(r, m) };
      rows.push(row); ps.push(row.freq.p, row.serial.p, row.lag1.p, row.runs.p, row.gap.p);
    }
    battery[name] = rows;
    const T = ps.length;
    summary[name] = { tests: T, below0p01: ps.filter(p => p < 0.01).length, below0p001: ps.filter(p => p < 0.001).length,
      expectedBelow0p01: r6(T * 0.01), bonferroni0p01Threshold: r6(0.01 / T), bonferroniFails: ps.filter(p => p < 0.01 / T).length,
      minP: r6(Math.min(...ps)), ksOfPvalues: ksUniform(ps) };
    log('battery', name, JSON.stringify(summary[name]));
  });
  results.battery = { drawsPerMax: NDRAW, maxRange: '2..30', tests: 'freq chi2 (df m-1); non-overlapping serial pairs chi2 (df m^2-1); lag-1 Pearson z; Wald-Wolfowitz runs on [2r<m]; Knuth gap test on r==0', summary, rows: battery };
}

// ---------------------------------------------------------------- 4. birthday spacings on rand(2^24) (top 24 bits)
{
  const reps = QUICK ? 60 : 400, out = {};
  Object.keys(VARIANTS).forEach((name, gi) => {
    const rnd = VARIANTS[name](BASE_SEED + 7 + gi);
    out[name] = birthdaySpacings(() => rnd(16777216), reps);
  });
  const raw = lcgRaw(BASE_SEED + 99);
  out.control_lcg_low24_bits = birthdaySpacings(() => raw() & 0xffffff, reps);
  results.birthdaySpacings = { birthdays: 1024, days: '2^24', lambda: 16, reps, byGenerator: out };
  log('birthday', JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [v.meanJ, v.p, v.pTotal]]))));
}

// ---------------------------------------------------------------- 5. inter-seed (adjacent seed) correlation: rand_k(s) vs rand_k(s+delta)
{
  const N = QUICK ? 4000 : 40000, S0 = 4301, K = 8, MAXES = [2, 4, 10, 30];
  const DELTAS = [1, 2, 8, 45, 997, 2654435761, 2246822519];
  const thetas = {};
  for (const d of DELTAS) { const M = (1n << 32n) - 1n; let p = BigInt(d) & M; const th = []; for (let k = 1; k <= K; k++) { p = (p * BigInt(A_LCG)) & M; th.push(r6(Number(p) / TWO32)); } thetas[d] = th; }
  const out = {}, summary = {};
  for (const name of ['production_lcg', 'lcg_hashed_seed', 'splitmix32', 'xoshiro128ss', 'pcg32']) {
    out[name] = {}; const ps = [], cells = [];
    for (const d of DELTAS) {
      const tabs = MAXES.map(m => Array.from({ length: K }, () => new Float64Array(m * m))), eq = MAXES.map(() => new Float64Array(K));
      for (let j = 0; j < N; j++) {
        const s = S0 + j;
        // all MAXES read the same k-th raw draw: use a fresh stream per max (same seed => same raw draws)
        MAXES.forEach((m, mi) => {
          const ra = VARIANTS[name](s), rb = VARIANTS[name]((s + d) >>> 0);
          for (let k = 0; k < K; k++) { const x = ra(m), y = rb(m); tabs[mi][k][x * m + y]++; if (x === y) eq[mi][k]++; }
        });
      }
      out[name][d] = MAXES.map((m, mi) => ({ max: m, perDraw: tabs[mi].map((tab, k) => {
        const row = new Float64Array(m), col = new Float64Array(m);
        for (let x = 0; x < m; x++) for (let y = 0; y < m; y++) { row[x] += tab[x * m + y]; col[y] += tab[x * m + y]; }
        let chi = 0; for (let x = 0; x < m; x++) for (let y = 0; y < m; y++) { const e = (row[x] * col[y]) / N; if (e > 0) chi += (tab[x * m + y] - e) ** 2 / e; }
        const p = chi2sf(chi, (m - 1) * (m - 1)); ps.push(p); cells.push({ delta: d, max: m, k: k + 1, pEqual: r6(eq[mi][k] / N), p: r6(p) });
        return { k: k + 1, pEqual: r6(eq[mi][k] / N), chi: r6(chi), p: r6(p) };
      }) }));
    }
    const bonf = 0.01 / ps.length, failing = cells.filter(c => c.p < bonf);
    const byDelta = {}; for (const c of failing) byDelta[c.delta] = (byDelta[c.delta] || 0) + 1;
    summary[name] = { tests: ps.length, below0p001: ps.filter(p => p < 0.001).length, bonferroni0p01Threshold: r6(bonf), bonferroniFails: failing.length,
      bonferroniFailsByDelta: byDelta, minP: r6(Math.min(...ps)), failingCellsFirst40: failing.slice(0, 40) };
    log('interSeed', name, JSON.stringify(summary[name]));
  }
  results.interSeed = { pairsPerTest: N, seedStart: S0, draws: K, maxes: MAXES, deltas: DELTAS, lcgShiftTheta_k: thetas,
    note: 'For the LCG, x_k(s+d) = x_k(s) + d*a^k mod 2^32 exactly, so u_k(s+d) = u_k(s) + theta_k (mod 1); theta_k listed per delta.',
    summary, detail: out };
}

// ---------------------------------------------------------------- 6. board-level similarity of generateBoard for nearby seeds
const sig = b => (b ? b.n + ':' + JSON.stringify(b.arrows) : null);
function similarity(a, b) {
  if (!a || !b) return null;
  const sa = new Set(a.arrows.map(p => p.join(','))); let shared = 0; for (const p of b.arrows) if (sa.has(p.join(','))) shared++;
  return { shared: shared / Math.max(a.arrows.length, b.arrows.length), first: a.arrows[0].join(',') === b.arrows[0].join(','), same: sig(a) === sig(b) };
}
function summarize(list) {
  const v = list.filter(Boolean), n = v.length;
  return { pairs: n, meanSharedArrowFraction: r6(v.reduce((s, x) => s + x.shared, 0) / n), firstArrowEqual: r6(v.filter(x => x.first).length / n),
    pairsSharingHalfOrMore: r6(v.filter(x => x.shared >= 0.5).length / n), identicalBoards: v.filter(x => x.same).length };
}
{
  const N = QUICK ? 150 : 1500;
  const CFGS = {
    choose_tier4_cascade: { width: 10, height: 10, count: 13, maxLength: 7, template: 'cascade', budget: 360, cache: false },
    choose_tier3_cascade: { width: 9, height: 9, count: 11, maxLength: 6, template: 'cascade', budget: 360, cache: false },
    batchLab_10x10_c13: { width: 10, height: 10, count: 13, template: 'cascade', cache: false },
    silhouette_heart_t2: { width: 9, height: 9, count: 8, mask: 'heart', maxLength: 6, template: 'cascade', budget: 480, cache: false }
  };
  const out = {};
  for (const [cname, cfg] of Object.entries(CFGS)) {
    const memo = new Map(), gen = s => { s >>>= 0; if (!memo.has(s)) memo.set(s, G.generateBoard(s, cfg)); return memo.get(s); };
    const pairsFor = f => { const l = []; for (let j = 0; j < N; j++) l.push(similarity(...f(4301 + j))); return summarize(l); };
    out[cname] = {
      delta1: pairsFor(s => [gen(s), gen(s + 1)]),
      delta8: pairsFor(s => [gen(s), gen(s + 8)]),
      delta7919_control: pairsFor(s => [gen(s), gen(s + 7919)]),
      hashedSeed_delta1: pairsFor(s => [gen(fmix32(s)), gen(fmix32(s + 1))])
    };
    const sigs = new Map(); let gens = 0; for (const [s, b] of memo) if (b) { gens++; const k = sig(b); sigs.set(k, (sigs.get(k) || 0) + 1); }
    out[cname].distinctBoards = { generated: gens, distinct: sigs.size };
    log('boardSim', cname, JSON.stringify(out[cname]));
  }
  results.boardSimilarity = { pairs: N, seedStart: 4301, configs: CFGS, byConfig: out };
}

// ---------------------------------------------------------------- 7. realistic in-game streams via Workshop.choose (game.js getBoard formulas)
{
  const N = QUICK ? 25 : 200, START = 12;
  const backupOf = i => { const l = LEVELS[i % LEVELS.length]; return E.compile(l.n, l.paths); };
  const modes = {
    // game.js:363-372: family/tier per mode; seed = index + 4301
    flow: i => ({ tier: Math.min(4, 1 + Math.floor(i / 4)), family: i % 4 === 3 ? 'relaxing' : 'cascade' }),
    timeattack: i => ({ tier: Math.min(3, 1 + Math.floor(i / 3)), family: 'cascade' }),
    mastermind: () => ({ tier: 4, family: 'masterpiece' })
  };
  const out = {};
  for (const [mode, f] of Object.entries(modes)) {
    const boards = new Map(), hashed = new Map();
    const get = (i, h) => { const map = h ? hashed : boards; if (!map.has(i)) { const { tier, family } = f(i); const seed = h ? fmix32(i + 4301) : i + 4301; map.set(i, W.choose(seed, tier, family, backupOf(i)).board); } return map.get(i); };
    const adj = [], adjH = [], far = [];
    for (let i = START; i < START + N; i++) {
      if (mode === 'flow' && (i % 4 === 3 || (i + 1) % 4 === 3)) continue; // only compare equal configs
      adj.push(similarity(get(i), get(i + 1)));
      adjH.push(similarity(get(i, true), get(i + 1, true)));
    }
    const idx = [...boards.keys()].filter(i => mode !== 'flow' || i % 4 !== 3);
    for (let t = 0; t < idx.length; t++) { const a = idx[t], b = idx[(t + Math.floor(idx.length / 2)) % idx.length]; if (Math.abs(a - b) > 8) far.push(similarity(get(a), get(b))); }
    out[mode] = { adjacentIndex: summarize(adj), farIndexControl: summarize(far), adjacentIndex_hashedSeed: summarize(adjH) };
    log('choose', mode, JSON.stringify(out[mode]));
  }
  // determinism of Workshop.choose for identical args (cross-mode identical boards are then by construction)
  G.clearCandidateCache();
  const a1 = sig(W.choose(8 + 4301, 3, 'cascade', backupOf(8)).board); G.clearCandidateCache();
  const a2 = sig(W.choose(8 + 4301, 3, 'cascade', backupOf(8)).board);
  results.inGameStreams = { indexStart: START, perMode: N, byMode: out, chooseDeterministicForSameArgs: a1 === a2 };
}

// ---------------------------------------------------------------- 8. seed derivation & collisions (exact enumeration)
{
  const R = 100000, FAM = W.families;
  const key = (i, tier, fam) => `${i + 4301}|${tier}|${fam}`;
  const tuples = new Map(); const add = (k, label) => { if (!tuples.has(k)) tuples.set(k, new Set()); tuples.get(k).add(label); };
  for (let i = 0; i < 1000; i++) {
    add(key(i, Math.min(4, 1 + Math.floor(i / 4)), i % 4 === 3 ? 'relaxing' : 'cascade'), 'flow#' + i);
    add(key(i, Math.min(3, 1 + Math.floor(i / 3)), 'cascade'), 'timeattack#' + i);
    add(key(i, 4, 'masterpiece'), 'mastermind#' + i);
    for (const t of [1, 2, 3, 4]) add(key(i, t, FAM[i % FAM.length]), `endless(t${t})#` + i);
  }
  const shared = [...tuples.values()].filter(s => new Set([...s].map(x => x.split('#')[0])).size > 1).map(s => [...s]);
  const pairCount = {}; for (const s of shared) { const modesIn = [...new Set(s.map(x => x.split('#')[0]))].sort().join(' = '); pairCount[modesIn] = (pairCount[modesIn] || 0) + 1; }
  // candidate-seed arithmetic in Workshop.choose / chooseExpert
  const minDelta = (mult, span) => { let best = Infinity, at = 0; for (let d = 1; d <= span; d++) { const v = Number((BigInt(d) * BigInt(mult)) % (1n << 32n)); const m = Math.min(v, 2 ** 32 - v); if (m < best) { best = m; at = d; } } return { minIndexDistance: best, candidateOffset: at }; };
  const chooseSet = new Set(); for (let i = 0; i < R; i++) for (let c = 0; c < 6; c++) chooseSet.add((i + 4301 + Math.imul(c, 2654435761)) >>> 0);
  let expertHits = 0; for (let i = 0; i < R; i++) for (let c = 0; c < 10; c++) if (chooseSet.has((i + 8801 + Math.imul(c + 1, 2246822519)) >>> 0)) expertHits++;
  // daily: game.js:231 dailyIndex = floor(epochDay) % LEVELS.length; board = LEVELS[index] (stream() false)
  const dayIdx = d => Math.floor(Date.parse(d + 'T00:00:00Z') / 86400000) % LEVELS.length;
  const dates = []; for (let t = Date.parse('2026-01-01T00:00:00Z'); t <= Date.parse('2035-12-31T00:00:00Z'); t += 86400000) dates.push(new Date(t).toISOString().slice(0, 10));
  const byIdx = new Map(); for (const d of dates) { const k = dayIdx(d); if (!byIdx.has(k)) byIdx.set(k, []); byIdx.get(k).push(d); }
  const today = '2026-11-28', ti = dayIdx(today), next = (byIdx.get(ti) || []).find(d => d > today) || null;
  // batch lab overlap (studio.js:205 s = seed + i; game.js:1359 seed = index + 500, batch 6)
  const lab0 = Studio.runBatchLab({ seed: 0 + 500, width: 10, height: 10, count: 13, template: 'cascade', batch: 6 });
  const lab1 = Studio.runBatchLab({ seed: 1 + 500, width: 10, height: 10, count: 13, template: 'cascade', batch: 6 });
  const s0 = new Map(lab0.accepted.map(x => [x.seed, sig(x.board)])); let labShared = 0, labSharedIdentical = 0;
  for (const x of lab1.accepted) if (s0.has(x.seed)) { labShared++; if (s0.get(x.seed) === sig(x.board)) labSharedIdentical++; }
  // shipped LEVELS duplicates (exact and under D4 symmetry + arrow order)
  const canon = (n, paths) => { let best = null; for (let t = 0; t < 8; t++) { const tr = c => { let x = c % n, y = Math.floor(c / n); if (t & 4) x = n - 1 - x; for (let r = 0; r < (t & 3); r++) [x, y] = [n - 1 - y, x]; return y * n + x; }; const k = n + ':' + paths.map(p => p.map(tr).join(',')).sort().join('|'); if (best === null || k < best) best = k; } return best; };
  const exact = new Set(LEVELS.map(l => l.n + ':' + JSON.stringify(l.paths))), sym = new Set(LEVELS.map(l => canon(l.n, l.paths)));
  // seed truncation: generator uses seed>>>0
  const trunc = { neg1_vs_2pow32m1: sig(G.generateBoard(-1, { width: 8, height: 8, count: 8, cache: false })) === sig(G.generateBoard(4294967295, { width: 8, height: 8, count: 8, cache: false })) };
  results.seeding = {
    derivations: {
      'game.js:358 art': 'Workshop.silhouette(index + 123, shapes[index % 9], 6 + index % 5, tier)',
      'game.js:362 expert': 'Workshop.chooseExpert(index + 8801, index, backup) -> candidates (seed + imul(i+1, 2246822519))>>>0, i<10 (workshop.js:309)',
      'game.js:372 flow/endless/timeattack/mastermind': 'Workshop.choose(index + 4301, tier, family, backup) -> candidates (seed + imul(i, 2654435761))>>>0, i<6 (workshop.js:164)',
      'workshop.js:176/320 mutate': 'seed ^ 0x9e3779b9 (choose) / seed ^ 0x517cc1b7 (expert)',
      'game.js:1319 text studio': 'generateTextPuzzle(text, index + 707) -> (seed + retry*997)>>>0, retry<8 (generator.js:503)',
      'game.js:1359 batch lab': 'runBatchLab({seed: index + 500, batch: 6}) -> seed + i (studio.js:205)',
      'game.js:231 daily': 'floor(epochMs/86400000) % 1000 -> LEVELS[index] (no generation; game.js:361 stream() false)'
    },
    crossModeIdenticalChooseArgs_index0to999: { sharedTuples: shared.length, byModes: pairCount,
      flowTimeattackShared: shared.filter(s => s.some(x => x.startsWith('flow#')) && s.some(x => x.startsWith('timeattack#'))),
      examples: shared.slice(0, 6), note: 'endless tier is adaptive (game.js:404-414; default adaptive.tier 1 at game.js:35); endless family assumes recentFamilies=[]' },
    chooseCandidateCollision: minDelta(2654435761, 5), expertCandidateCollision: minDelta(2246822519, 9),
    expertVsChooseCandidateSeedHits_index0to99999: expertHits,
    daily: { dates: dates.length, distinctIndices: byIdx.size, periodDays: LEVELS.length, todayIndex: ti, nextDateSameBoard: next, dailyEqualsClassicLevelIndex: true },
    batchLab_index0_vs_1: { acceptedIdx0: lab0.accepted.length, acceptedIdx1: lab1.accepted.length, sharedSeeds: labShared, sharedSeedsIdenticalBoards: labSharedIdentical },
    shippedLevels: { count: LEVELS.length, distinctExact: exact.size, distinctUnderD4AndArrowOrder: sym.size },
    seedTruncation: trunc
  };
  log('seeding', JSON.stringify({ shared: shared.length, pairCount, choose: results.seeding.chooseCandidateCollision, expert: results.seeding.expertCandidateCollision, expertHits, daily: results.seeding.daily, lab: results.seeding.batchLab_index0_vs_1, levels: results.seeding.shippedLevels, trunc }));
}

// ---------------------------------------------------------------- 9. cache-key collision (generator.js:112 'arr:' + mask.length)
{
  const n = 8, A = G.maskCells(n, n, 'steps'), B = A.map(c => Math.floor(c / n) * n + (n - 1 - (c % n)));
  const setB = new Set(B), cfgA = { width: n, height: n, count: 6, mask: A }, cfgB = { width: n, height: n, count: 6, mask: B };
  G.clearCandidateCache();
  const bA = G.generateBoard(77, cfgA), bB = G.generateBoard(77, cfgB), bBfresh = G.generateBoard(77, { ...cfgB, cache: false });
  const outside = bB ? bB.arrows.flat().filter(c => !setB.has(c)).length : null;
  results.cacheKeyCollision = { masksDiffer: JSON.stringify([...A].sort()) !== JSON.stringify([...B].sort()), sameLength: A.length === B.length,
    secondCallReturnedFirstBoard: bA === bB, cellsOutsideMaskB: outside, uncachedBoardInsideMaskB: bBfresh ? bBfresh.arrows.flat().every(c => setB.has(c)) : null };
  G.clearCandidateCache();
  log('cacheKey', JSON.stringify(results.cacheKeyCollision));
}

// ---------------------------------------------------------------- 10. are levels.js seeds reproducible by the runtime generator (VERSION=2)?
{
  const templatesP = i => (i < 40 ? ['breather', 'cascade', 'gateway'] : ['cascade', 'gateway', 'knot', 'maze', 'spiral']);
  const templatesO = ['cascade', 'gateway', 'knot', 'maze', 'spiral', 'symphony'];
  let polishCand = 0, polishMatch = 0, optCand = 0, optMatch = 0, other = 0, noSeed = 0;
  LEVELS.forEach((lv, i) => {
    if (lv.seed == null) { noSeed++; return; }
    const target = lv.n + ':' + JSON.stringify(lv.paths);
    const a = (lv.seed - ((i + 1) * 314159 + 900001)) / 104729;
    if (Number.isInteger(a) && a >= 0 && a < 48) {
      polishCand++;
      const n = i < 10 ? 7 : i < 35 ? 9 : 10, count = lv.paths.length;
      const b = G.generateBoard(lv.seed, { width: n, height: n, count, maxLength: i < 40 ? 4 : 5, template: templatesP(i)[(i + a) % templatesP(i).length], budget: 600, cache: false });
      if (sig(b) === target) polishMatch++;
      return;
    }
    const t = (lv.seed - ((i + 1) * 161803 + 700001)) / 265443;
    if (Number.isInteger(t) && t >= 0 && t < 36) {
      optCand++;
      const tpl = t % 5 === 0 ? 'breather' : templatesO[(i + t) % templatesO.length];
      for (const maxLength of [4, 5, 6, 7]) {
        const b = G.generateBoard(lv.seed, { width: lv.n, height: lv.n, count: lv.paths.length, maxLength, bendBias: 'balanced', template: tpl, budget: Math.max(560, lv.paths.length * 26), cache: false });
        if (sig(b) === target) { optMatch++; break; }
      }
      return;
    }
    other++;
  });
  results.levelsSeedReproduction = {
    note: 'Seed formulas from tools/polish-curriculum.cjs:74 and tools/optimize-layouts.cjs:62; configs reconstructed from those files; maxLength for optimize-layouts tried in {4,5,6,7}.',
    polishCurriculum: { recordsMatchingSeedFormula: polishCand, regeneratedIdentically: polishMatch },
    optimizeLayouts: { recordsMatchingSeedFormula: optCand, regeneratedIdentically: optMatch },
    otherSeedProvenance: other, recordsWithoutSeed: noSeed
  };
  log('levelsRepro', JSON.stringify(results.levelsSeedReproduction));
}

results.meta.runtimeSec = r6((performance.now() - T0) / 1000);
log('runtimeSec', results.meta.runtimeSec);
if (!QUICK) { fs.writeFileSync(OUT, JSON.stringify(results, null, 1) + '\n'); log('wrote', path.relative(ROOT, OUT)); }
