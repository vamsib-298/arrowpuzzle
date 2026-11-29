'use strict';
/**
 * R002-06 — independent verification of the escape curve and the recoil spring.
 * Pure numerics; does not touch production code. Writes results_r002_06_motion.json.
 *
 * A. Quartic escape s(u) = 2u^3 - u^4: exact derivatives, endpoint conditions, physical units.
 * B. Jerk metrics: reproduces the cycle-1 "-92.4%" with its exact finite-difference definition,
 *    shows its grid dependence, and replaces it with analytical / distributional definitions.
 * C. Minimum-jerk and minimum-snap profiles under explicit boundary conditions
 *    (solved as linear systems, then checked against the Euler-Lagrange optimality condition).
 * D. Frame scheduling: 30/60/90/120 Hz, jitter, long stalls, interruption — time-based sampling.
 * E. Recoil spring: CSS keyframes (linear between 7 stops) vs the analytical damped oscillator.
 * F. Integrators: stability bounds and correctly configured fixed-substep integration vs analytic.
 */
const fs = require('node:fs');
const path = require('node:path');

// ---------- small exact helpers ----------
const polyEval = (c, u) => c.reduce((acc, a, k) => acc + a * u ** k, 0);
const polyDer = c => (c.length > 1 ? c.slice(1).map((a, k) => a * (k + 1)) : [0]);
const polyMul = (a, b) => { const r = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { r[i + j] += x * y; })); return r; };
const polyInt01 = c => c.reduce((acc, a, k) => acc + a / (k + 1), 0);
const l2 = c => polyInt01(polyMul(c, c));
function solveLinear(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
// Polynomial of degree `deg` matching derivative conditions [{u, d, value}].
function fitPoly(deg, conds) {
  const A = conds.map(({ u, d }) => Array.from({ length: deg + 1 }, (_, k) => {
    if (k < d) return 0;
    let f = 1; for (let j = 0; j < d; j++) f *= (k - j);
    return f * u ** (k - d);
  }));
  return solveLinear(A, conds.map(c => c.value));
}
const round = (x, p = 6) => Number(x.toFixed(p));
const derivs = (c, n) => { const out = [c]; for (let i = 0; i < n; i++) out.push(polyDer(out.at(-1))); return out; };

// ---------- A. quartic ----------
const quartic = [0, 0, 0, 2, -1];
const [qs, qv, qa, qj] = derivs(quartic, 3);
const A = {
  coefficients: 's(u) = 2u^3 - u^4',
  s0: polyEval(qs, 0), s1: polyEval(qs, 1),
  v0: polyEval(qv, 0), v1: polyEval(qv, 1),
  a0: polyEval(qa, 0), a1: polyEval(qa, 1),
  j0: polyEval(qj, 0), j1: polyEval(qj, 1),
  peakAcceleration: { u: 0.5, value: polyEval(qa, 0.5) },
  monotone: Array.from({ length: 1001 }, (_, i) => polyEval(qv, i / 1000)).every(v => v >= 0),
  uniqueness: 'With s(0)=s\'(0)=s\'\'(0)=0 a quartic is a3 u^3 + a4 u^4; s(1)=1 and s\'\'(1)=0 force a3=2, a4=-1.',
  uniquenessSolve: fitPoly(4, [{ u: 0, d: 0, value: 0 }, { u: 0, d: 1, value: 0 }, { u: 0, d: 2, value: 0 }, { u: 1, d: 0, value: 1 }, { u: 1, d: 2, value: 0 }]).map(x => round(x, 12)),
  physicalUnits: (() => {
    const T = 0.36; // seconds, game.js startFlight: (now - start) / 360
    const examples = [];
    // distance D = span()*2 + unit*pts.length in SVG user units; typical values from a 9x9 board.
    for (const D of [600, 900, 1400]) {
      examples.push({ distanceUserUnits: D, exitSpeedUnitsPerS: round(2 * D / T, 1), peakAccelUnitsPerS2: round(3 * D / T ** 2, 1), startJerkUnitsPerS3: round(12 * D / T ** 3, 0) });
    }
    return { T, formulas: 'x(t)=D s(t/T); v=(D/T)s\'; a=(D/T^2)s\'\'; j=(D/T^3)s\'\'\'', examples };
  })()
};

// ---------- B. jerk metrics ----------
// B1: the exact cycle-1 definition (EXP-06A): central differences, one-sided ends, N samples.
function exp06JerkL2(sFn, N) {
  const dt = 1 / N, s = new Float64Array(N + 1), v = new Float64Array(N + 1), a = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) s[i] = sFn(i * dt);
  for (let i = 1; i < N; i++) v[i] = (s[i + 1] - s[i - 1]) / (2 * dt);
  v[0] = (s[1] - s[0]) / dt; v[N] = (s[N] - s[N - 1]) / dt;
  for (let i = 1; i < N; i++) a[i] = (v[i + 1] - v[i - 1]) / (2 * dt);
  a[0] = (v[1] - v[0]) / dt; a[N] = (v[N] - v[N - 1]) / dt;
  let jerkL2 = 0, interior = 0;
  for (let i = 1; i < N; i++) {
    const j = (a[i + 1] - a[i - 1]) / (2 * dt);
    jerkL2 += j * j * dt;
    if (i >= 3 && i <= N - 3) interior += j * j * dt;
  }
  return { jerkL2, interiorOnly: interior };
}
const fU2 = u => u * u, fQ = u => u * u * u * (2 - u);
const gridStudy = [100, 1000, 10000].map(N => {
  const a = exp06JerkL2(fU2, N), b = exp06JerkL2(fQ, N);
  return { N, u2_jerkL2: round(a.jerkL2, 2), quartic_jerkL2: round(b.jerkL2, 2), reductionPct: round(100 * (1 - b.jerkL2 / a.jerkL2), 1), u2_interiorOnly: round(a.interiorOnly, 4), quartic_interiorOnly: round(b.interiorOnly, 3) };
});
// B2: analytical interior jerk energy on (0,1).
const analyticJerk = { u2: l2(derivs([0, 0, 1], 3)[3]), quartic: l2(qj), flashHogan: l2(derivs([0, 0, 0, 10, -15, 6], 3)[3]), cubic: l2(derivs([0, 0, 0, 1], 3)[3]) };
// B3: physically honest view — the object is at rest before launch (s=0 for u<0) and leaves at
// constant velocity afterwards. Then acceleration jumps are jerk impulses (Dirac deltas).
const accelJumps = {
  u2: { atStart: 2 - 0, atEnd: 0 - 2, jerkL2: 'infinite (two Dirac impulses)' },
  quartic: { atStart: polyEval(qa, 0), atEnd: polyEval(qa, 1), jerkL2: round(analyticJerk.quartic, 6) }
};
// B4: what the screen shows — per-frame third differences of displayed position at 60 Hz and
// 120 Hz, padded with rest frames before launch and constant-velocity frames after it.
function frameJerk(sFn, hz, T = 0.36) {
  const dt = 1 / hz, frames = [];
  for (let t = -4 * dt; t <= T + 4 * dt + 1e-12; t += dt) {
    const u = t / T;
    frames.push(u <= 0 ? 0 : u >= 1 ? 1 + 2 * (u - 1) : sFn(u));
  }
  let max = 0, sumSq = 0;
  for (let i = 3; i < frames.length; i++) {
    const j = (frames[i] - 3 * frames[i - 1] + 3 * frames[i - 2] - frames[i - 3]) / dt ** 3;
    max = Math.max(max, Math.abs(j)); sumSq += j * j * dt;
  }
  return { maxAbsJerkPerS3: round(max, 1), jerkEnergy: round(sumSq, 1) };
}
const frameSampled = [60, 120].map(hz => ({ hz, u2: frameJerk(fU2, hz), quartic: frameJerk(fQ, hz) }));

// ---------- C. minimum-jerk / minimum-snap under explicit boundary conditions ----------
const at = (u, d, value) => ({ u, d, value });
const profiles = {};
// Euler-Lagrange: min ∫(s''')^2 with 6 boundary conditions -> quintic; min ∫(s'''')^2 with 8 -> degree 7.
profiles.minJerk_restStart_exitV2_exitA0 = fitPoly(5, [at(0, 0, 0), at(0, 1, 0), at(0, 2, 0), at(1, 0, 1), at(1, 1, 2), at(1, 2, 0)]);
profiles.minJerk_restToRest_FlashHogan = fitPoly(5, [at(0, 0, 0), at(0, 1, 0), at(0, 2, 0), at(1, 0, 1), at(1, 1, 0), at(1, 2, 0)]);
// Free terminal velocity and acceleration: natural conditions s'''(1)=0, s''''(1)=0.
profiles.minJerk_restStart_freeExit = fitPoly(5, [at(0, 0, 0), at(0, 1, 0), at(0, 2, 0), at(1, 0, 1), at(1, 3, 0), at(1, 4, 0)]);
// Free terminal velocity, zero terminal acceleration: natural condition s''''(1)=0.
profiles.minJerk_restStart_freeExitV_exitA0 = fitPoly(5, [at(0, 0, 0), at(0, 1, 0), at(0, 2, 0), at(1, 0, 1), at(1, 2, 0), at(1, 4, 0)]);
profiles.minSnap_restStart_exitV2_exitA0_exitJ0 = fitPoly(7, [at(0, 0, 0), at(0, 1, 0), at(0, 2, 0), at(0, 3, 0), at(1, 0, 1), at(1, 1, 2), at(1, 2, 0), at(1, 3, 0)]);
const profileTable = Object.entries(profiles).map(([name, c]) => {
  const [s, v, a, j, sn] = derivs(c, 4);
  const coeffs = c.map(x => round(x, 9));
  let monotone = true, peakA = 0;
  for (let i = 0; i <= 2000; i++) { const u = i / 2000; if (polyEval(v, u) < -1e-12) monotone = false; peakA = Math.max(peakA, Math.abs(polyEval(a, u))); }
  return { name, coeffs, v1: round(polyEval(v, 1), 6), a1: round(polyEval(a, 1), 6), j0: round(polyEval(j, 0), 4), jerkL2: round(l2(j), 6), snapL2: round(l2(sn), 6), peakAccel: round(peakA, 4), monotone };
});
// Optimality check: among random quintic perturbations that keep the 6 conditions, jerk only rises.
const optimality = (() => {
  // Any admissible perturbation of a quintic with 6 fixed conditions is zero; check degree-7 perturbations instead.
  const base = profiles.minJerk_restStart_exitV2_exitA0.concat([0, 0]);
  const basis = u => u ** 3 * (1 - u) ** 3; // vanishes with s, s', s'' at both ends
  // Expand q(u) = u^3 (1-u)^3 = u^3 - 3u^4 + 3u^5 - u^6
  const q = [0, 0, 0, 1, -3, 3, -1, 0];
  let lower = 0;
  for (const eps of [-0.5, -0.1, -0.01, 0.01, 0.1, 0.5]) {
    const c = base.map((x, k) => x + eps * q[k]);
    if (l2(derivs(c, 3)[3]) < l2(derivs(base, 3)[3]) - 1e-12) lower++;
  }
  return { perturbationsTested: 6, foundLowerJerk: lower, perturbationVanishesAtEnds: [basis(0), basis(1)] };
})();

// ---------- D. frame scheduling (game.js startFlight semantics) ----------
// frac = min(1, (now - start)/360); ghost removed and terminal() called on the first frame with frac >= 1.
function simulateFlight(frameTimes) {
  const start = frameTimes[0];
  let completedAt = null, samples = 0, maxErr = 0;
  for (const now of frameTimes.slice(1)) {
    const frac = Math.min(1, (now - start) / 360);
    const ease = frac * frac * frac * (2 - frac);
    maxErr = Math.max(maxErr, Math.abs(ease - fQ(frac)));
    samples++;
    if (frac >= 1) { completedAt = now - start; break; }
  }
  return { samples, completedAtMs: completedAt === null ? null : round(completedAt, 2), overshootMs: completedAt === null ? null : round(completedAt - 360, 2), maxPositionErrorVsCurve: maxErr };
}
function schedule(hz, ms = 2000, jitter = 0, stallAt = -1, stallMs = 0, seed = 7) {
  let x = seed; const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const out = [0]; let t = 0;
  while (t < ms) {
    let step = 1000 / hz + (jitter ? (rnd() - 0.5) * 2 * jitter : 0);
    if (stallAt >= 0 && t <= stallAt && t + step > stallAt) step += stallMs;
    t += Math.max(1, step); out.push(t);
  }
  return out;
}
const frameStudy = {
  hz30: simulateFlight(schedule(30)), hz60: simulateFlight(schedule(60)), hz90: simulateFlight(schedule(90)), hz120: simulateFlight(schedule(120)),
  hz60_jitter4ms: simulateFlight(schedule(60, 2000, 4)),
  stall250msMidFlight: simulateFlight(schedule(60, 2000, 0, 150, 250)),
  stall1000msMidFlight: simulateFlight(schedule(60, 3000, 0, 100, 1000)),
  note: 'Position is a pure function of elapsed wall time, so there is no accumulated integration error; a stall only skips samples. Completion latency is bounded by one frame interval (or the stall).'
};

// ---------- E. recoil spring: CSS keyframes vs analytical oscillator ----------
const wn = 34, zeta = 0.55, wd = wn * Math.sqrt(1 - zeta * zeta);
const xs = t => Math.exp(-zeta * wn * t) * Math.sin(wd * t);
const tPeak = Math.atan(wd / (zeta * wn)) / wd;
const xPeak = xs(tPeak);
const durationS = 0.22;
const cssStops = [[0, 0], [0.16, 1], [0.36, 0.45], [0.54, -0.06], [0.68, -0.13], [0.84, -0.03], [1, 0]];
const cssAt = p => { for (let i = 1; i < cssStops.length; i++) { const [p0, y0] = cssStops[i - 1], [p1, y1] = cssStops[i]; if (p <= p1) return y0 + (y1 - y0) * (p - p0) / (p1 - p0); } return 0; };
const analyticNorm = p => xs(p * durationS) / xPeak;
const stopCheck = cssStops.map(([p, y]) => ({ pct: p * 100, css: y, analytic: round(analyticNorm(p), 4), diff: round(y - analyticNorm(p), 4) }));
let maxDev = 0, maxDevAt = 0;
for (let i = 0; i <= 2200; i++) { const p = i / 2200, d = Math.abs(cssAt(p) - analyticNorm(p)); if (d > maxDev) { maxDev = d; maxDevAt = p; } }
// How many uniformly-timed linear() stops would keep the deviation under 0.05 of amplitude (0.3 px at 6 px)?
function maxDevUniform(k) { let m = 0; for (let i = 0; i <= 2200; i++) { const p = i / 2200, seg = Math.min(k - 1, Math.floor(p * (k - 1))); const p0 = seg / (k - 1), p1 = (seg + 1) / (k - 1); const y = analyticNorm(p0) + (analyticNorm(p1) - analyticNorm(p0)) * (p - p0) / (p1 - p0); m = Math.max(m, Math.abs(y - analyticNorm(p))); } return m; }
const uniformStops = [7, 9, 12, 16, 24].map(k => ({ stops: k, maxDeviationFracOfPeak: round(maxDevUniform(k), 4), maxDeviationPxAt6px: round(6 * maxDevUniform(k), 3) }));
const recoil = {
  model: 'x\'\' + 2 zeta wn x\' + wn^2 x = 0, x(0)=0, x\'(0)=v0; x(t) = (v0/wd) e^(-zeta wn t) sin(wd t)',
  wn, zeta, wd: round(wd, 4), tPeakMs: round(tPeak * 1000, 3), tPeakPctOf220ms: round(100 * tPeak / durationS, 2),
  endResidualFracOfPeak: round(analyticNorm(1), 5),
  stopCheck, cssMaxDeviationFracOfPeak: round(maxDev, 4), cssMaxDeviationPxAt6px: round(6 * maxDev, 3), cssMaxDeviationAtPct: round(100 * maxDevAt, 1),
  uniformStops,
  continuity: 'CSS keyframes with animation-timing-function linear give a C0 piecewise-linear path: velocity jumps at each stop.'
};

// ---------- F. integrators ----------
const v0 = 320, analytic = t => (v0 / wd) * xs(t);
function integrate(method, frameDt, duration = 0.22, substep = 0) {
  let x = 0, v = v0, t = 0, maxErr = 0;
  const acc = (x1, v1) => -2 * zeta * wn * v1 - wn * wn * x1;
  const stepOnce = h => {
    if (method === 'euler') { const a = acc(x, v); x += h * v; v += h * a; }
    else if (method === 'semiImplicit') { v += h * acc(x, v); x += h * v; }
    else {
      const k1x = v, k1v = acc(x, v), k2x = v + 0.5 * h * k1v, k2v = acc(x + 0.5 * h * k1x, v + 0.5 * h * k1v);
      const k3x = v + 0.5 * h * k2v, k3v = acc(x + 0.5 * h * k2x, v + 0.5 * h * k2v), k4x = v + h * k3v, k4v = acc(x + h * k3x, v + h * k3v);
      x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x); v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    }
  };
  let steps = 0;
  while (t < duration - 1e-12) {
    if (substep) { let left = frameDt; while (left > 1e-12) { const h = Math.min(substep, left); stepOnce(h); left -= h; steps++; } }
    else { stepOnce(frameDt); steps++; }
    t += frameDt;
    maxErr = Math.max(maxErr, Math.abs(x - analytic(t)));
  }
  return { maxErrPx: round(maxErr, 5), steps };
}
const peakPx = analytic(tPeak);
const integratorStudy = [120, 60, 30, 15].map(hz => {
  const dt = 1 / hz;
  return {
    hz, dtMs: round(dt * 1000, 2),
    eulerFrameStep: integrate('euler', dt), semiImplicitFrameStep: integrate('semiImplicit', dt), rk4FrameStep: integrate('rk4', dt),
    euler_1msSubsteps: integrate('euler', dt, 0.22, 0.001), semiImplicit_2msSubsteps: integrate('semiImplicit', dt, 0.22, 0.002), rk4_8msSubsteps: integrate('rk4', dt, 0.22, 0.008)
  };
});
const stability = {
  eigenvalues: `-zeta wn ± i wd = ${round(-zeta * wn, 3)} ± ${round(wd, 3)}i`,
  explicitEulerMaxDtMs: round(1000 * 2 * zeta / wn, 3),
  semiImplicitEulerMaxDtMs: (() => { // largest h with spectral radius <= 1 for the semi-implicit map
    const rho = h => {
      // (x, v) -> v1 = v + h(-2 zeta wn v - wn^2 x), x1 = x + h v1
      const m11 = 1 - h * h * wn * wn, m12 = h * (1 - 2 * zeta * wn * h), m21 = -h * wn * wn, m22 = 1 - 2 * zeta * wn * h;
      const tr = m11 + m22, det = m11 * m22 - m12 * m21, disc = tr * tr / 4 - det;
      if (disc >= 0) return Math.max(Math.abs(tr / 2 + Math.sqrt(disc)), Math.abs(tr / 2 - Math.sqrt(disc)));
      return Math.sqrt(det);
    };
    let h = 0.0001; while (rho(h + 0.0001) <= 1 + 1e-12 && h < 1) h += 0.0001; return round(h * 1000, 2);
  })(),
  rk4MaxDtMs: (() => { // |R(z)| <= 1 with R(z)=1+z+z^2/2+z^3/6+z^4/24, z = h * lambda
    const lr = -zeta * wn, li = wd;
    const absR = h => { let re = 1, im = 0, pr = 1, pi = 0; for (let k = 1; k <= 4; k++) { const zr = h * lr / k, zi = h * li / k; const nr = pr * zr - pi * zi, ni = pr * zi + pi * zr; pr = nr; pi = ni; re += pr; im += pi; } return Math.hypot(re, im); };
    let h = 0.0001; while (absR(h + 0.0001) <= 1 + 1e-12 && h < 1) h += 0.0001; return round(h * 1000, 2);
  })(),
  peakDisplacementPx: round(peakPx, 3)
};

const result = { generatedAt: new Date().toISOString(), node: process.version, A_quartic: A, B_jerk: { exp06GridStudy: gridStudy, analyticInteriorJerkL2: Object.fromEntries(Object.entries(analyticJerk).map(([k, v]) => [k, round(v, 6)])), accelerationJumps: accelJumps, frameSampled }, C_profiles: { profileTable, optimality }, D_frames: frameStudy, E_recoil: recoil, F_integrators: { stability, integratorStudy } };
const out = path.join(__dirname, 'results_r002_06_motion.json');
fs.writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
