'use strict';
/**
 * R002-04L — Rules-2 bounded planning as SAT (planning-as-satisfiability, Kautz & Selman 1992) with an
 * in-script CDCL solver (2-watched literals, 1-UIP learning, VSIDS, phase saving, Luby restarts).
 * Isolated research script: it only reads production modules; production never imports it.
 *
 * Reproduce:
 *   node .work\swarm\slot.cjs cpu --tag A04L --timeout 40 -- node research\r002\r002_04l_sat.cjs
 *   (quick smoke run: node research\r002\r002_04l_sat.cjs --quick  -> does not write the results JSON)
 *
 * Parts
 *   S  CDCL self-test against brute force on random 3-CNF.
 *   A  Studio rules-2 levels (studio.js ADVENTURE_CHAPTERS): SAT optimum vs reference BFS vs production A*.
 *   B  Random small rules-2 specs (randomSpec from r002_02_proof_audit.cjs): same validation + UNSAT at T*-1
 *      + orientation/topological-sort oracle.
 *   C  Larger random rules-2 specs: benchmark SAT vs production Mechanics.solveAStar (time, heap, states).
 *   D  Formula size growth with T.
 *   E  Rules-1: topological sort facts on the 1,000 shipped LEVELS (forced moves / unique orders).
 */
const fs = require('node:fs');
const path = require('node:path');
const v8 = require('node:v8');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
v8.setFlagsFromString('--expose_gc');
let gc = null;
try { gc = vm.runInNewContext('gc'); } catch (_) { gc = null; }

const E = require('../../app/src/main/assets/engine.js');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');
const { referenceModel, randomSpec, splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const QUICK = process.argv.includes('--quick');
const OUT = path.resolve(__dirname, 'results_r002_04l_sat.json');
const pick = (rnd, k) => Math.floor(rnd() * k);
const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const round = (x, d = 3) => (x === null || x === undefined || !Number.isFinite(x)) ? x : Math.round(x * 10 ** d) / 10 ** d;
const heapNow = () => process.memoryUsage().heapUsed;

// =============================================================================================
// CDCL SAT solver. Literal encoding: variable v (1..n) -> 2v (positive) / 2v+1 (negative).
// Input clauses use DIMACS integers (+v / -v).
// =============================================================================================
function luby(i) {
  let size = 1, seq = 0;
  while (size < i + 1) { seq++; size = 2 * size + 1; }
  let x = i;
  while (size - 1 !== x) { size = (size - 1) >> 1; seq--; x = x % size; }
  return 2 ** seq;
}

function cdcl(nVars, clauses, opts = {}) {
  const maxConflicts = opts.maxConflicts || Infinity;
  const val = new Int8Array(nVars + 1), level = new Int32Array(nVars + 1), reason = new Int32Array(nVars + 1).fill(-1);
  const polarity = new Int8Array(nVars + 1).fill(-1), act = new Float64Array(nVars + 1), seen = new Uint8Array(nVars + 1);
  const watches = Array.from({ length: 2 * nVars + 2 }, () => []);
  const db = [];
  const trail = new Int32Array(nVars + 1);
  let tsz = 0, qhead = 0, varInc = 1;
  const lim = [];
  const st = { decisions: 0, conflicts: 0, propagations: 0, learned: 0, learnedLits: 0, restarts: 0, originalClauses: 0, originalLits: 0 };
  const heap = [], hpos = new Int32Array(nVars + 1).fill(-1);
  const better = (a, b) => act[a] > act[b];
  function up(i) {
    const v = heap[i];
    while (i > 0) { const p = (i - 1) >> 1; if (!better(v, heap[p])) break; heap[i] = heap[p]; hpos[heap[i]] = i; i = p; }
    heap[i] = v; hpos[v] = i;
  }
  function down(i) {
    const v = heap[i], len = heap.length;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= len) break;
      if (c + 1 < len && better(heap[c + 1], heap[c])) c++;
      if (!better(heap[c], v)) break;
      heap[i] = heap[c]; hpos[heap[i]] = i; i = c;
    }
    heap[i] = v; hpos[v] = i;
  }
  const hinsert = v => { if (hpos[v] >= 0) return; heap.push(v); hpos[v] = heap.length - 1; up(heap.length - 1); };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    hpos[top] = -1;
    if (heap.length) { heap[0] = last; hpos[last] = 0; down(0); }
    return top;
  };
  const lv = l => { const x = val[l >> 1]; return (l & 1) ? -x : x; };
  const enqueue = (l, r) => { const v = l >> 1; val[v] = (l & 1) ? -1 : 1; level[v] = lim.length; reason[v] = r; trail[tsz++] = l; };
  function bump(v) {
    act[v] += varInc;
    if (act[v] > 1e100) { for (let i = 1; i <= nVars; i++) act[i] *= 1e-100; varInc *= 1e-100; }
    if (hpos[v] >= 0) up(hpos[v]);
  }
  const attach = ci => { const c = db[ci]; watches[c[0]].push(ci); watches[c[1]].push(ci); };
  function propagate() {
    while (qhead < tsz) {
      const fl = trail[qhead++] ^ 1; // literal that just became false
      st.propagations++;
      const ws = watches[fl];
      let i = 0, j = 0;
      while (i < ws.length) {
        const ci = ws[i++], c = db[ci];
        if (c[0] === fl) { c[0] = c[1]; c[1] = fl; }
        if (lv(c[0]) === 1) { ws[j++] = ci; continue; }
        let moved = false;
        for (let k = 2; k < c.length; k++) {
          if (lv(c[k]) !== -1) { c[1] = c[k]; c[k] = fl; watches[c[1]].push(ci); moved = true; break; }
        }
        if (moved) continue;
        ws[j++] = ci;
        if (lv(c[0]) === -1) {
          while (i < ws.length) ws[j++] = ws[i++];
          ws.length = j; qhead = tsz;
          return ci;
        }
        enqueue(c[0], ci);
      }
      ws.length = j;
    }
    return -1;
  }
  function cancelUntil(lvl) {
    if (lim.length <= lvl) return;
    const stop = lim[lvl];
    for (let i = tsz - 1; i >= stop; i--) { const v = trail[i] >> 1; polarity[v] = val[v]; val[v] = 0; reason[v] = -1; hinsert(v); }
    tsz = stop; qhead = stop; lim.length = lvl;
  }
  function analyze(confl) {
    const learnt = [0], cur = lim.length;
    let pathC = 0, p = -1, idx = tsz - 1, ci = confl;
    do {
      const c = db[ci];
      for (let k = (p === -1 ? 0 : 1); k < c.length; k++) {
        const q = c[k], v = q >> 1;
        if (!seen[v] && level[v] > 0) {
          seen[v] = 1; bump(v);
          if (level[v] >= cur) pathC++; else learnt.push(q);
        }
      }
      while (!seen[trail[idx] >> 1]) idx--;
      p = trail[idx--]; ci = reason[p >> 1]; seen[p >> 1] = 0; pathC--;
    } while (pathC > 0);
    learnt[0] = p ^ 1;
    let bt = 0, maxI = 1;
    for (let i = 1; i < learnt.length; i++) { const l = level[learnt[i] >> 1]; if (l > bt) { bt = l; maxI = i; } }
    if (learnt.length > 1) { const t = learnt[1]; learnt[1] = learnt[maxI]; learnt[maxI] = t; }
    for (let i = 1; i < learnt.length; i++) seen[learnt[i] >> 1] = 0;
    return { learnt, bt };
  }
  // load
  const units = [];
  let ok = true;
  for (const raw of clauses) {
    const set = new Set();
    let taut = false;
    for (const x of raw) { const L = x > 0 ? 2 * x : -2 * x + 1; if (set.has(L ^ 1)) { taut = true; break; } set.add(L); }
    if (taut) continue;
    st.originalClauses++; st.originalLits += set.size;
    if (set.size === 0) { ok = false; continue; }
    if (set.size === 1) { units.push([...set][0]); continue; }
    db.push(Int32Array.from(set)); attach(db.length - 1);
  }
  for (const u of units) { if (!ok) break; if (lv(u) === -1) ok = false; else if (lv(u) === 0) enqueue(u, -1); }
  if (ok && propagate() !== -1) ok = false;
  if (!ok) return { sat: false, stats: st };
  for (let v = 1; v <= nVars; v++) if (!val[v]) hinsert(v);
  let lubyIdx = 0, budget = luby(0) * 64, here = 0;
  for (;;) {
    const confl = propagate();
    if (confl >= 0) {
      st.conflicts++; here++;
      if (lim.length === 0) return { sat: false, stats: st };
      const { learnt, bt } = analyze(confl);
      cancelUntil(bt);
      if (learnt.length === 1) enqueue(learnt[0], -1);
      else { db.push(Int32Array.from(learnt)); attach(db.length - 1); enqueue(learnt[0], db.length - 1); st.learned++; st.learnedLits += learnt.length; }
      varInc /= 0.95;
      if (st.conflicts >= maxConflicts) return { sat: null, stats: st };
    } else {
      if (here >= budget) { cancelUntil(0); st.restarts++; here = 0; budget = luby(++lubyIdx) * 64; continue; }
      let v = 0;
      while (heap.length) { const c = hpop(); if (!val[c]) { v = c; break; } }
      if (!v) {
        const model = new Uint8Array(nVars + 1);
        for (let k = 1; k <= nVars; k++) model[k] = val[k] === 1 ? 1 : 0;
        return { sat: true, model, stats: st };
      }
      st.decisions++; lim.push(tsz); enqueue(2 * v + (polarity[v] === 1 ? 0 : 1), -1);
    }
  }
}

const modelSatisfies = (clauses, model) => clauses.every(c => c.some(x => x > 0 ? model[x] === 1 : model[-x] === 0));

// =============================================================================================
// Rules-2 geometry: for every arrow and every reachable orientation (turns t in 0..3 if rotating,
// reversed r in {0,1} if reversible), walk the exit ray once and collect the arrows whose liveness can
// block it. Written from the rules (coordinates + owner map), not from mechanics.js internals.
// =============================================================================================
function geometry(spec) {
  const { n, paths } = spec, A = paths.length;
  const owner = new Map();
  paths.forEach((p, i) => p.forEach(c => owner.set(c, i)));
  const groupOf = paths.map((_, i) => [i]);
  for (const g of spec.links || []) for (const i of g) groupOf[i] = g.slice().sort((a, b) => a - b);
  const keysOf = paths.map(() => []);
  for (const [a, k] of spec.locks || []) keysOf[a].push(k);
  const rot = new Set(spec.rotating || []), rev = new Set(spec.reversible || []);
  const mate = new Map();
  for (const [a, b] of spec.portals || []) { mate.set(a, b); mate.set(b, a); }
  const gateKey = new Map((spec.gates || []).map(([c, k]) => [c, k]));
  const orient = [];
  for (let i = 0; i < A; i++) {
    const list = [];
    for (const r of rev.has(i) ? [0, 1] : [0]) {
      for (let t = 0; t < (rot.has(i) ? 4 : 1); t++) {
        const p = paths[i], head = r ? p[0] : p[p.length - 1], prev = r ? p[1] : p[p.length - 2];
        let dx = head % n - prev % n, dy = Math.floor(head / n) - Math.floor(prev / n);
        for (let k = 0; k < t; k++) [dx, dy] = [-dy, dx];
        let x = head % n, y = Math.floor(head / n);
        const landed = new Set(), B = new Set(keysOf[i]);
        let blocked = false;
        for (;;) {
          x += dx; y += dy;
          if (x < 0 || y < 0 || x >= n || y >= n) break;
          let c = y * n + x;
          if (landed.has(c)) { blocked = true; break; } // portal cycle: never clear
          landed.add(c);
          const o = owner.has(c) ? owner.get(c) : -1;
          if (o === i) { blocked = true; break; }        // own body: never clear
          if (o >= 0 && !groupOf[i].includes(o)) B.add(o);
          if (gateKey.has(c)) B.add(gateKey.get(c));
          if (mate.has(c)) { c = mate.get(c); x = c % n; y = Math.floor(c / n); }
        }
        list.push({ t, r, blocked, B: [...B].sort((a, b) => a - b), cost: t + r });
      }
    }
    orient.push(list);
  }
  const groups = [...new Set(groupOf.map(g => g.join(',')))].map(s => s.split(',').map(Number));
  const gidx = new Int32Array(A);
  groups.forEach((g, k) => g.forEach(i => { gidx[i] = k; }));
  return { A, groups, gidx, rot, rev, orient };
}

// =============================================================================================
// Bounded planning encoding (horizon T, states 0..T, one action per step, optional no-op so that
// "SAT at T" <=> "a plan of length <= T exists").
//   state vars  L[t][i] live, R0/R1[t][i] rotation bits (rotating arrows only), V[t][i] reversed (reversible only)
//   action vars Esc[t][g] (one per linked group), Rot[t][i], Rev[t][i], Nop[t]
// =============================================================================================
function encode(geo, T, { noop = true, canon = false, counter = false } = {}) {
  let nv = 0;
  const nvar = () => ++nv;
  const C = [];
  const { A, groups, gidx, rot, rev, orient } = geo;
  const L = [], R0 = [], R1 = [], V = [];
  for (let t = 0; t <= T; t++) {
    L.push(Array.from({ length: A }, () => nvar()));
    R0.push(Array.from({ length: A }, (_, i) => rot.has(i) ? nvar() : 0));
    R1.push(Array.from({ length: A }, (_, i) => rot.has(i) ? nvar() : 0));
    V.push(Array.from({ length: A }, (_, i) => rev.has(i) ? nvar() : 0));
  }
  const Esc = [], Rot = [], Rev = [], Nop = [];
  for (let t = 0; t < T; t++) {
    Esc.push(groups.map(() => nvar()));
    Rot.push(Array.from({ length: A }, (_, i) => rot.has(i) ? nvar() : 0));
    Rev.push(Array.from({ length: A }, (_, i) => rev.has(i) ? nvar() : 0));
    Nop.push(noop ? nvar() : 0);
  }
  for (let i = 0; i < A; i++) {                       // initial state
    C.push([L[0][i]]);
    if (rot.has(i)) C.push([-R0[0][i]], [-R1[0][i]]);
    if (rev.has(i)) C.push([-V[0][i]]);
  }
  for (let i = 0; i < A; i++) C.push([-L[T][i]]);      // goal: board empty
  if (counter) {
    // Optional redundant cardinality layer (sequential counter, full equivalence): S[t][c] <-> at least c
    // linked groups are dead at time t. Linked across time: the dead count rises by at most one per step and
    // only through an escape. Lets unit propagation refute "G escapes in fewer than G steps" (a pigeonhole
    // pattern that is hard for plain resolution).
    const G = groups.length, S = [];
    for (let t = 0; t <= T; t++) {
      let prev = null;
      for (let k = 0; k < G; k++) {
        const cur = [0], live = L[t][groups[k][0]];
        for (let c = 1; c <= k + 1; c++) {
          const sv = nvar(); cur.push(sv);
          const a = (prev && c <= k) ? prev[c] : 0;   // S_{k-1,c} (0 = false)
          const b = c === 1 ? 0 : prev[c - 1];         // S_{k-1,c-1} (0 here = true)
          C.push(a ? [-sv, a, -live] : [-sv, -live]);
          if (b) C.push(a ? [-sv, a, b] : [-sv, b]);
          if (a) C.push([-a, sv]);
          C.push(b ? [live, -b, sv] : [live, sv]);
        }
        prev = cur;
      }
      S.push(prev);
    }
    for (let t = 1; t <= T; t++) {
      for (let c = 1; c <= G; c++) {
        if (c >= 2) C.push([-S[t][c], S[t - 1][c - 1]]);
        C.push([-S[t][c], S[t - 1][c], ...Esc[t - 1]]);
      }
    }
  }
  for (let t = 0; t < T; t++) {
    const acts = [...Esc[t], ...Rot[t].filter(Boolean), ...Rev[t].filter(Boolean)];
    if (noop) acts.push(Nop[t]);
    C.push(acts.slice());                                       // at least one action
    for (let a = 0; a < acts.length; a++) for (let b = a + 1; b < acts.length; b++) C.push([-acts[a], -acts[b]]); // at most one
    if (noop && t + 1 < T) C.push([-Nop[t], Nop[t + 1]]);       // no-ops only at the end (symmetry breaking)
    groups.forEach((g, k) => {
      const e = Esc[t][k];
      for (const i of g) {
        C.push([-e, L[t][i]]);                 // precondition: live
        C.push([-e, -L[t + 1][i]]);            // effect: removed
        C.push([-L[t + 1][i], L[t][i]]);       // never resurrected
        C.push([-L[t][i], L[t + 1][i], e]);    // explanatory frame: only an escape removes
        for (const o of orient[i]) {           // ray clearance precondition per orientation
          const base = [-e];
          if (rot.has(i)) { base.push((o.t & 1) ? -R0[t][i] : R0[t][i]); base.push((o.t & 2) ? -R1[t][i] : R1[t][i]); }
          if (rev.has(i)) base.push(o.r ? -V[t][i] : V[t][i]);
          if (o.blocked) C.push(base);
          else for (const b of o.B) C.push([...base, -L[t][b]]);
        }
      }
    });
    for (let i = 0; i < A; i++) {
      const e = Esc[t][gidx[i]];
      if (rot.has(i)) {
        const u = Rot[t][i], a = R0[t][i], b = R1[t][i], a2 = R0[t + 1][i], b2 = R1[t + 1][i];
        C.push([-u, L[t][i]]);
        C.push([-u, -a, -a2], [-u, a, a2]);                                                 // a' = not a
        C.push([-u, b, a, -b2], [-u, b, -a, b2], [-u, -b, a, b2], [-u, -b, -a, -b2]);       // b' = b xor a
        C.push([-e, -a2], [-e, -b2]);                                                       // escape resets turns
        C.push([u, e, -a, a2], [u, e, a, -a2], [u, e, -b, b2], [u, e, b, -b2]);             // frame
      }
      if (rev.has(i)) {
        const u = Rev[t][i], v = V[t][i], v2 = V[t + 1][i];
        C.push([-u, L[t][i]], [-u, -v, -v2], [-u, v, v2], [-e, -v2], [u, e, -v, v2], [u, e, v, -v2]);
      }
    }
    if (canon) {
      // Optional canonical-form constraint (sound for optimal T, see report): a rotate/reverse of arrow i
      // must be followed directly by another rotate/reverse of a member of i's group or by that group's escape.
      for (let i = 0; i < A; i++) {
        const g = gidx[i], follow = [];
        if (t + 1 < T) {
          follow.push(Esc[t + 1][g]);
          for (const j of groups[g]) { if (Rot[t + 1][j]) follow.push(Rot[t + 1][j]); if (Rev[t + 1][j]) follow.push(Rev[t + 1][j]); }
        }
        if (Rot[t][i]) C.push([-Rot[t][i], ...follow]);
        if (Rev[t][i]) C.push([-Rev[t][i], ...follow]);
      }
    }
  }
  function decode(model) {
    const plan = [];
    for (let t = 0; t < T; t++) {
      const on = [];
      groups.forEach((g, k) => { if (model[Esc[t][k]]) on.push({ type: 'escape', id: g[0] }); });
      for (let i = 0; i < A; i++) {
        if (Rot[t][i] && model[Rot[t][i]]) on.push({ type: 'rotate', id: i });
        if (Rev[t][i] && model[Rev[t][i]]) on.push({ type: 'reverse', id: i });
      }
      const nop = noop && model[Nop[t]];
      if (on.length + (nop ? 1 : 0) !== 1) throw Error('decode: not exactly one action at step ' + t);
      if (on.length) plan.push(on[0]);
    }
    return plan;
  }
  const lits = C.reduce((s, c) => s + c.length, 0);
  return { nVars: nv, clauses: C, lits, decode };
}

function satCall(geo, T, maxConflicts, encOpts = {}) {
  const t0 = performance.now();
  const enc = encode(geo, T, encOpts);
  const t1 = performance.now();
  const r = cdcl(enc.nVars, enc.clauses, { maxConflicts });
  const t2 = performance.now();
  let plan = null;
  if (r.sat === true) {
    if (!modelSatisfies(enc.clauses, r.model)) throw Error('CDCL model does not satisfy the formula');
    plan = enc.decode(r.model);
  }
  return {
    T, sat: r.sat, vars: enc.nVars, clauses: enc.clauses.length, lits: enc.lits,
    conflicts: r.stats.conflicts, decisions: r.stats.decisions, learned: r.stats.learned, learnedLits: r.stats.learnedLits,
    encodeMs: t1 - t0, solveMs: t2 - t1, plan
  };
}

// Decide solvability once at the completeness bound U, then find T* by increasing T from G-1.
function satOptimal(spec, maxConflicts = 200000, encOpts = {}) {
  const t0 = performance.now();
  const geo = geometry(spec);
  const G = geo.groups.length, U = G + 3 * geo.rot.size + geo.rev.size;
  const calls = [];
  const atU = satCall(geo, U, maxConflicts, encOpts);
  calls.push({ ...atU, plan: undefined, role: 'bound' });
  let Tstar = null, plan = null, status;
  if (atU.sat === false) status = 'deadlock';
  else if (atU.sat === null) status = 'unknown';
  else {
    status = 'solved';
    for (let T = Math.max(0, G - 1); T <= U; T++) {
      const r = T === U ? atU : satCall(geo, T, maxConflicts, encOpts);
      if (T !== U) calls.push({ ...r, plan: undefined, role: 'search' });
      if (r.sat === null) { status = 'unknown'; break; }
      if (r.sat) { Tstar = T; plan = r.plan; break; }
    }
  }
  const unsatBelow = Tstar !== null ? calls.find(c => c.T === Tstar - 1) : null;
  return {
    status, Tstar, plan, G, U, geo,
    unsatAtTminus1: Tstar === null ? null : (Tstar === 0 ? true : (unsatBelow ? unsatBelow.sat === false : null)),
    calls, ms: performance.now() - t0,
    maxVars: Math.max(...calls.map(c => c.vars)), maxClauses: Math.max(...calls.map(c => c.clauses)),
    maxDbLits: Math.max(...calls.map(c => c.lits + c.learnedLits)),
    conflicts: calls.reduce((s, c) => s + c.conflicts, 0)
  };
}

// Structural oracle: optimal length = G + min over orientation choices of sum(cost) such that the
// group-level blocker graph (b -> group(i) for b in B(i, o_i)) is acyclic and no chosen orientation is
// statically blocked. Brute force over orientations + Kahn topological sort.
function orientationOracle(geo, cap = 1 << 16) {
  const { A, groups, gidx, orient } = geo, G = groups.length;
  let combos = 1;
  for (const l of orient) combos *= l.length;
  if (combos > cap) return { value: null, combos };
  let best = Infinity;
  const choice = new Int32Array(A);
  for (let code = 0; code < combos; code++) {
    let x = code, cost = 0, okStatic = true;
    for (let i = 0; i < A; i++) {
      const k = orient[i].length; choice[i] = x % k; x = Math.floor(x / k);
      const o = orient[i][choice[i]]; cost += o.cost; if (o.blocked) okStatic = false;
    }
    if (!okStatic || cost >= best) continue;
    const indeg = new Int32Array(G), out = Array.from({ length: G }, () => []);
    let loop = false;
    for (let i = 0; i < A && !loop; i++) {
      for (const b of orient[i][choice[i]].B) {
        if (gidx[b] === gidx[i]) { loop = true; break; }
        out[gidx[b]].push(gidx[i]); indeg[gidx[i]]++;
      }
    }
    if (loop) continue;
    const q = [];
    for (let g = 0; g < G; g++) if (!indeg[g]) q.push(g);
    for (let h = 0; h < q.length; h++) for (const w of out[q[h]]) if (--indeg[w] === 0) q.push(w);
    if (q.length === G) best = cost;
  }
  return { value: best === Infinity ? -1 : G + best, combos };
}

function refBFS(spec, cap = 400000) {
  const ref = referenceModel(spec);
  const dist = new Map([[ref.canon(ref.initial), 0]]), q = [ref.initial];
  for (let i = 0; i < q.length; i++) {
    const s = q[i], d = dist.get(ref.canon(s));
    if (!s.live.includes(true)) return { d, states: dist.size };
    for (const e of ref.successors(s)) {
      const k = ref.canon(e.s);
      if (!dist.has(k)) { if (dist.size >= cap) return { d: null, capped: true, states: dist.size }; dist.set(k, d + 1); q.push(e.s); }
    }
  }
  return { d: -1, states: dist.size };
}

function replayRef(spec, plan) {
  const ref = referenceModel(spec);
  let s = ref.initial;
  for (const a of plan) {
    const e = ref.successors(s).find(x => x.type === a.type && x.id === a.id);
    if (!e) return false;
    s = e.s;
  }
  return !s.live.includes(true);
}
function replayProd(spec, plan) {
  const P = M.compile(spec);
  let s = P.initial;
  for (const a of plan) { s = P.step(s, a); if (!s) return false; }
  return s.live === 0;
}
function prodAStar(spec, limit) {
  const P = M.compile(spec);
  if (gc) gc();
  const h0 = heapNow(), t0 = performance.now();
  const r = M.solveAStar(P, limit);
  const ms = performance.now() - t0, dh = heapNow() - h0;
  return { status: r.status, len: r.status === 'solved' ? r.actions.length : null, visited: r.visited, ms, heapDelta: dh };
}
function tryCompile(spec) { try { M.compile(spec); return true; } catch (_) { return false; } }

// =============================================================================================
// Part S — CDCL self-test vs brute force on random 3-CNF near the phase transition
// =============================================================================================
function partS() {
  const rnd = splitmix32(0xA04);
  const N = QUICK ? 60 : 400;
  let agree = 0, sat = 0, unsat = 0, bad = [];
  for (let k = 0; k < N; k++) {
    const nv = 8 + pick(rnd, 5), m = Math.round(nv * (3.8 + rnd()));
    const cls = Array.from({ length: m }, () => {
      const c = new Set();
      while (c.size < 3) c.add(1 + pick(rnd, nv));
      return [...c].map(v => rnd() < 0.5 ? v : -v);
    });
    let brute = false;
    for (let a = 0; a < (1 << nv) && !brute; a++) {
      const model = new Uint8Array(nv + 1);
      for (let v = 1; v <= nv; v++) model[v] = (a >> (v - 1)) & 1;
      if (modelSatisfies(cls, model)) brute = true;
    }
    const r = cdcl(nv, cls);
    const okModel = r.sat ? modelSatisfies(cls, r.model) : true;
    if (r.sat === brute && okModel) agree++; else bad.push(k);
    if (brute) sat++; else unsat++;
  }
  return { instances: N, agree, sat, unsat, disagreements: bad };
}

// =============================================================================================
// Part A — Studio rules-2 levels
// =============================================================================================
function partA() {
  const levels = [];
  for (const ch of Studio.ADVENTURE_CHAPTERS) for (const lv of ch.levels) if (lv.rules === 2) levels.push(lv);
  const rows = [];
  for (const lv of levels) {
    const spec = { ...lv };
    const bfs = refBFS(spec);
    const sat = satOptimal(spec);
    const reps = QUICK ? 3 : 10;
    const satMs = [], astMs = [];
    let ast = null;
    for (let k = 0; k < reps; k++) { const t0 = performance.now(); satOptimal(spec); satMs.push(performance.now() - t0); }
    for (let k = 0; k < reps * 4; k++) { ast = prodAStar(spec, 20000); astMs.push(ast.ms); }
    const oracle = orientationOracle(sat.geo);
    rows.push({
      name: lv.name, arrows: spec.paths.length, groups: sat.G, U: sat.U,
      bfsOptimal: bfs.d, astarLen: ast.len, astarVisited: ast.visited, satTstar: sat.Tstar, oracle: oracle.value,
      unsatAtTminus1: sat.unsatAtTminus1,
      replayRef: sat.plan ? replayRef(spec, sat.plan) : null, replayProd: sat.plan ? replayProd(spec, sat.plan) : null,
      plan: sat.plan ? sat.plan.map(a => ({ escape: 'e', rotate: 'r', reverse: 'f' })[a.type] + a.id).join(' ') : null,
      satCalls: sat.calls.length, satMaxVars: sat.maxVars, satMaxClauses: sat.maxClauses,
      satMedianMs: round(median(satMs), 4), astarMedianMs: round(median(astMs), 4)
    });
  }
  const allMatch = rows.every(r => r.bfsOptimal === r.satTstar && r.astarLen === r.satTstar && r.oracle === r.satTstar && r.unsatAtTminus1 === true && r.replayRef && r.replayProd);
  return { levels: rows.length, allMatch, rows };
}

// =============================================================================================
// Part B — random small specs (exhaustive reference BFS per spec)
// =============================================================================================
function partB() {
  const rnd = splitmix32(0x04C0FFEE);
  const N = QUICK ? 60 : 600;
  const r = { generated: 0, nullSpecs: 0, compileRejected: 0, checked: 0, solvable: 0, deadlocked: 0,
    tstarEqualsBfs: 0, tstarEqualsAStar: 0, tstarEqualsOracle: 0, unsatAtTminus1: 0, replayRefOk: 0, replayProdOk: 0,
    deadlockAgree: 0, canonAgree: 0, canonDisagree: 0, enhAgree: 0, enhDisagree: 0, oracleSkipped: 0, bfsCapped: 0, satUnknown: 0, astarBudget: 0,
    withRotOrRev: 0, withoutRotOrRev: 0, noRotRevTstarEqualsG: 0, tstarWithinU: 0, mismatches: [] };
  const astMs = [], satMs = [], satCanonMs = [], satEnhMs = [];
  for (let k = 0; k < N; k++) {
    const spec = randomSpec(rnd, 2, 6, [4, 5]);
    r.generated++;
    if (!spec) { r.nullSpecs++; continue; }
    if (!tryCompile(spec)) { r.compileRejected++; continue; }
    r.checked++;
    const bfs = refBFS(spec);
    if (bfs.d === null) { r.bfsCapped++; continue; }
    const sat = satOptimal(spec); satMs.push(sat.ms);
    const satC = satOptimal(spec, 200000, { canon: true }); satCanonMs.push(satC.ms);
    if (satC.status === sat.status && satC.Tstar === sat.Tstar && (!satC.plan || (replayRef(spec, satC.plan) && replayProd(spec, satC.plan)))) r.canonAgree++; else r.canonDisagree++;
    const satE = satOptimal(spec, 200000, { canon: true, counter: true }); satEnhMs.push(satE.ms);
    if (satE.status === sat.status && satE.Tstar === sat.Tstar && satE.unsatAtTminus1 === sat.unsatAtTminus1 && (!satE.plan || (replayRef(spec, satE.plan) && replayProd(spec, satE.plan)))) r.enhAgree++; else r.enhDisagree++;
    const ast = prodAStar(spec, 1000000); astMs.push(ast.ms);
    if (ast.status === 'budget') r.astarBudget++;
    if (sat.status === 'unknown') { r.satUnknown++; continue; }
    const oracle = orientationOracle(sat.geo);
    if (oracle.value === null) r.oracleSkipped++;
    const hasRR = sat.geo.rot.size + sat.geo.rev.size > 0;
    if (hasRR) r.withRotOrRev++; else r.withoutRotOrRev++;
    const bad = [];
    if (bfs.d === -1) {
      r.deadlocked++;
      if (sat.status === 'deadlock' && ast.status === 'deadlock' && (oracle.value === null || oracle.value === -1)) r.deadlockAgree++;
      else bad.push('deadlock-disagree');
    } else {
      r.solvable++;
      if (sat.Tstar === bfs.d) r.tstarEqualsBfs++; else bad.push('bfs');
      if (ast.len === sat.Tstar) r.tstarEqualsAStar++; else bad.push('astar');
      if (oracle.value === sat.Tstar) r.tstarEqualsOracle++; else if (oracle.value !== null) bad.push('oracle');
      if (sat.unsatAtTminus1 === true) r.unsatAtTminus1++; else bad.push('unsat-1');
      if (sat.plan && replayRef(spec, sat.plan)) r.replayRefOk++; else bad.push('replay-ref');
      if (sat.plan && replayProd(spec, sat.plan)) r.replayProdOk++; else bad.push('replay-prod');
      if (sat.Tstar <= sat.U) r.tstarWithinU++;
      if (!hasRR && sat.Tstar === sat.G) r.noRotRevTstarEqualsG++;
    }
    if (bad.length && r.mismatches.length < 20) r.mismatches.push({ k, bad, spec, bfs: bfs.d, sat: sat.Tstar, astar: ast.len, oracle: oracle.value });
  }
  r.astarMedianMs = round(median(astMs), 4); r.satMedianMs = round(median(satMs), 4); r.satCanonMedianMs = round(median(satCanonMs), 4); r.satEnhMedianMs = round(median(satEnhMs), 4);
  r.astarTotalMs = round(astMs.reduce((s, x) => s + x, 0), 1); r.satTotalMs = round(satMs.reduce((s, x) => s + x, 0), 1);
  return r;
}

// =============================================================================================
// Part C — larger specs: benchmark vs production A*
// =============================================================================================
function stressSpec(rnd) {
  const s = randomSpec(rnd, 9, 7, [7, 8]);
  if (!s) return null;
  const A = s.paths.length;
  s.rotating = []; s.reversible = [];
  for (let i = 0; i < A; i++) { if (rnd() < 0.35) s.rotating.push(i); if (rnd() < 0.25) s.reversible.push(i); }
  if (!s.rotating.length) delete s.rotating;
  if (!s.reversible.length) delete s.reversible;
  return s;
}
function partC() {
  const rnd = splitmix32(0x5A7B0);
  const target = QUICK ? 6 : 20;
  const MAXC = 50000; // conflict cap per SAT call; a capped call is reported as status 'unknown'
  const ASTAR_LIMIT = 50000; // production Workshop decode budget (workshop.js); Studio solver tab uses 20000
  const rows = [];
  let tries = 0;
  while (rows.length < target && tries < target * 20) {
    tries++;
    const spec = stressSpec(rnd);
    if (!spec || spec.paths.length > 18 || !tryCompile(spec)) continue;
    if (gc) gc();
    const h0 = heapNow();
    const sat = satOptimal(spec, MAXC);
    const satHeap = heapNow() - h0;
    const satC = satOptimal(spec, MAXC, { canon: true });
    const satE = satOptimal(spec, MAXC, { canon: true, counter: true });
    const ast = prodAStar(spec, ASTAR_LIMIT);
    const row = {
      arrows: spec.paths.length, n: spec.n, groups: sat.G, rotating: sat.geo.rot.size, reversible: sat.geo.rev.size,
      locks: (spec.locks || []).length, links: (spec.links || []).length, portals: (spec.portals || []).length, gates: (spec.gates || []).length,
      stateSpaceUpper: 2 ** spec.paths.length * 4 ** sat.geo.rot.size * 2 ** sat.geo.rev.size,
      satStatus: sat.status, satTstar: sat.Tstar, U: sat.U, satMs: round(sat.ms, 2), satCalls: sat.calls.length,
      satConflicts: sat.conflicts, satMaxVars: sat.maxVars, satMaxClauses: sat.maxClauses, satMaxDbLits: sat.maxDbLits, satHeapDelta: satHeap,
      unsatAtTminus1: sat.unsatAtTminus1,
      canonStatus: satC.status, canonTstar: satC.Tstar, canonMs: round(satC.ms, 2), canonConflicts: satC.conflicts, canonUnsatAtTminus1: satC.unsatAtTminus1,
      canonReplayOk: satC.plan ? (replayRef(spec, satC.plan) && replayProd(spec, satC.plan)) : null,
      enhStatus: satE.status, enhTstar: satE.Tstar, enhMs: round(satE.ms, 2), enhConflicts: satE.conflicts, enhUnsatAtTminus1: satE.unsatAtTminus1, enhMaxVars: satE.maxVars, enhMaxClauses: satE.maxClauses,
      enhReplayOk: satE.plan ? (replayRef(spec, satE.plan) && replayProd(spec, satE.plan)) : null,
      astarStatus: ast.status, astarLen: ast.len, astarVisited: ast.visited, astarMs: round(ast.ms, 2), astarHeapDelta: ast.heapDelta,
      astarBudgetAt20000: ast.status === 'budget' || ast.visited > 20000, astarBudgetAt50000: ast.status === 'budget' || ast.visited > 50000
    };
    if (sat.plan) { row.replayRef = replayRef(spec, sat.plan); row.replayProd = replayProd(spec, sat.plan); }
    const to = performance.now();
    const oracle = orientationOracle(sat.geo, 1 << 20);
    row.oracleMs = round(performance.now() - to, 2);
    row.oracle = oracle.value; row.oracleCombos = oracle.combos;
    row.satCallsDetail = sat.calls.map(c => ({ T: c.T, role: c.role, sat: c.sat, vars: c.vars, clauses: c.clauses, conflicts: c.conflicts, ms: round(c.encodeMs + c.solveMs, 1) }));
    row.agree = (sat.status === 'solved' && ast.status === 'solved') ? sat.Tstar === ast.len
      : (sat.status === 'deadlock' && ast.status === 'deadlock') ? true : null;
    row.spec = spec;
    rows.push(row);
    console.log(`C#${rows.length} A=${row.arrows} G=${row.groups} rot=${row.rotating} rev=${row.reversible} sat=${row.satStatus} T*=${row.satTstar} U=${row.U} satMs=${row.satMs} canonMs=${row.canonMs} enh=${row.enhStatus}/${row.enhTstar}/${row.enhMs}ms astar=${row.astarStatus}/${row.astarLen} visited=${row.astarVisited} astarMs=${row.astarMs} oracle=${row.oracle} calls=` + row.satCallsDetail.map(c => c.T + (c.sat === true ? 'S' : c.sat === false ? 'U' : '?') + ':' + c.conflicts + 'c/' + c.ms + 'ms').join(','));
  }
  const solved = rows.filter(r => r.satStatus === 'solved'), dead = rows.filter(r => r.satStatus === 'deadlock');
  const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);
  const summary = {
    specs: rows.length, tries, solved: solved.length, deadlock: dead.length, unknown: rows.filter(r => r.satStatus === 'unknown').length,
    disagreements: rows.filter(r => r.agree === false).length,
    astarBudget: rows.filter(r => r.astarStatus === 'budget').length,
    astarBudgetAt20000: rows.filter(r => r.astarBudgetAt20000).length, astarBudgetAt50000: rows.filter(r => r.astarBudgetAt50000).length,
    replayRefFail: solved.filter(r => r.replayRef === false).length, replayProdFail: solved.filter(r => r.replayProd === false).length,
    unsatAtTminus1Fail: solved.filter(r => r.unsatAtTminus1 !== true).length,
    oracleMismatch: rows.filter(r => r.oracle !== null && ((r.satStatus === 'solved' && r.oracle !== r.satTstar) || (r.satStatus === 'deadlock' && r.oracle !== -1))).length,
    solvedSatMedianMs: round(median(solved.map(r => r.satMs)), 2), solvedAstarMedianMs: round(median(solved.map(r => r.astarMs)), 2),
    deadSatMedianMs: round(median(dead.map(r => r.satMs)), 2), deadAstarMedianMs: round(median(dead.map(r => r.astarMs)), 2),
    solvedSatTotalMs: round(sum(solved, r => r.satMs), 1), solvedAstarTotalMs: round(sum(solved, r => r.astarMs), 1),
    deadSatTotalMs: round(sum(dead, r => r.satMs), 1), deadAstarTotalMs: round(sum(dead, r => r.astarMs), 1),
    satFasterCount: rows.filter(r => r.satMs < r.astarMs).length,
    canonDisagree: rows.filter(r => r.canonStatus !== r.satStatus || r.canonTstar !== r.satTstar || r.canonReplayOk === false).length,
    canonUnknown: rows.filter(r => r.canonStatus === 'unknown').length,
    enhDisagreeWithBase: rows.filter(r => r.satStatus !== 'unknown' && r.enhStatus !== 'unknown' && (r.enhStatus !== r.satStatus || r.enhTstar !== r.satTstar)).length,
    enhReplayFail: rows.filter(r => r.enhReplayOk === false).length, enhUnknown: rows.filter(r => r.enhStatus === 'unknown').length,
    enhUnsatAtTminus1Fail: rows.filter(r => r.enhStatus === 'solved' && r.enhUnsatAtTminus1 !== true).length,
    enhAgreeAstar: rows.filter(r => r.astarStatus !== 'budget' && r.enhStatus !== 'unknown' && r.enhStatus === r.astarStatus && r.enhTstar === r.astarLen).length,
    enhAgreeOracle: rows.filter(r => r.oracle !== null && r.enhStatus !== 'unknown' && r.oracle === (r.enhStatus === 'deadlock' ? -1 : r.enhTstar)).length,
    solvedEnhMedianMs: round(median(solved.map(r => r.enhMs)), 2), deadEnhMedianMs: round(median(dead.map(r => r.enhMs)), 2),
    solvedEnhTotalMs: round(sum(solved, r => r.enhMs), 1), enhFasterThanAstarCount: rows.filter(r => r.enhMs < r.astarMs).length,
    solvedEnhFasterThanAstar: solved.filter(r => r.enhMs < r.astarMs).length,
    solvedCanonMedianMs: round(median(solved.map(r => r.canonMs)), 2), deadCanonMedianMs: round(median(dead.map(r => r.canonMs)), 2),
    solvedCanonTotalMs: round(sum(solved, r => r.canonMs), 1), canonFasterThanAstarCount: rows.filter(r => r.canonMs < r.astarMs).length,
    oracleMedianMs: round(median(rows.filter(r => r.oracle !== null).map(r => r.oracleMs)), 2), oracleMaxMs: Math.max(...rows.filter(r => r.oracle !== null).map(r => r.oracleMs)),
    oracleSkipped: rows.filter(r => r.oracle === null).length,
    solvedAstarMedianVisited: median(solved.map(r => r.astarVisited)), deadAstarMedianVisited: median(dead.map(r => r.astarVisited)),
    maxSatVars: Math.max(...rows.map(r => r.satMaxVars)), maxSatClauses: Math.max(...rows.map(r => r.satMaxClauses)),
    medianSatHeapDelta: median(rows.map(r => r.satHeapDelta)), medianAstarHeapDelta: median(rows.map(r => r.astarHeapDelta)),
    maxSatHeapDelta: Math.max(...rows.map(r => r.satHeapDelta)), maxAstarHeapDelta: Math.max(...rows.map(r => r.astarHeapDelta))
  };
  return { astarLimit: ASTAR_LIMIT, summary, rows };
}

// =============================================================================================
// Part D — formula growth with T (one fixed spec: the solved Part C spec with the largest U)
// =============================================================================================
function partD(cRows) {
  const cand = cRows.filter(r => r.satStatus === 'solved').sort((a, b) => b.U - a.U)[0] || cRows[0];
  if (!cand) return null;
  const geo = geometry(cand.spec);
  const rows = [];
  for (let T = 1; T <= Math.max(cand.U, 2); T++) {
    const enc = encode(geo, T), enh = encode(geo, T, { canon: true, counter: true });
    rows.push({ T, vars: enc.nVars, clauses: enc.clauses.length, lits: enc.lits, enhVars: enh.nVars, enhClauses: enh.clauses.length, enhLits: enh.lits });
  }
  const dv = rows.length > 1 ? rows[1].vars - rows[0].vars : null, dc = rows.length > 1 ? rows[1].clauses - rows[0].clauses : null;
  const linear = rows.every((r, i) => i === 0 || (r.vars - rows[i - 1].vars === dv && r.clauses - rows[i - 1].clauses === dc));
  const A = geo.A, S = A + 2 * geo.rot.size + geo.rev.size, K = geo.groups.length + geo.rot.size + geo.rev.size + 1;
  return { spec: { arrows: A, groups: geo.groups.length, rotating: geo.rot.size, reversible: geo.rev.size, Tstar: cand.satTstar, U: cand.U },
    stateVarsPerStep: S, actionVarsPerStep: K, varsPerStep: dv, clausesPerStep: dc, exactlyLinearInT: linear, rows };
}

// =============================================================================================
// Part E — rules-1: Kahn topological sort = unit propagation on a Horn formula; forced moves
// =============================================================================================
function partE() {
  const r = { levels: LEVELS.length, rules1: 0, solvedByKahn: 0, uniqueOrder: 0, forcedMovesTotal: 0, arrowsTotal: 0,
    levelsWithAnyForced: 0, initiallyFreeMedian: null, forcedFractionMedian: null, maxForced: 0, ms: 0 };
  const t0 = performance.now();
  const free = [], frac = [];
  for (const L of LEVELS) {
    if (L.rules !== 1) continue;
    r.rules1++;
    const b = E.compile(L.n, L.paths), A = b.arrows.length;
    const sol = E.solve(b);
    if (sol.solved) r.solvedByKahn++;
    // reach[i] = bitmask of arrows that must leave before i (transitive closure of blockers)
    const before = b.blockers.map(ids => ids.reduce((m, j) => m | (1 << j), 0));
    for (const i of sol.order) for (const j of b.blockers[i]) before[i] |= before[j];
    let forced = 0;
    for (let i = 0; i < A; i++) {
      let comparable = 0;
      for (let j = 0; j < A; j++) if (j !== i && (((before[i] >> j) & 1) || ((before[j] >> i) & 1))) comparable++;
      if (comparable === A - 1) forced++; // i sits at the same position in every valid removal order
    }
    if (forced === A) r.uniqueOrder++;
    if (forced > 0) r.levelsWithAnyForced++;
    r.forcedMovesTotal += forced; r.arrowsTotal += A; r.maxForced = Math.max(r.maxForced, forced);
    free.push(b.blockers.filter(x => !x.length).length); frac.push(forced / A);
  }
  r.initiallyFreeMedian = median(free); r.initiallyFreeMin = Math.min(...free);
  r.forcedFractionMedian = round(median(frac), 4);
  r.ms = round(performance.now() - t0, 1);
  return r;
}

// =============================================================================================
function main() {
  const t0 = performance.now();
  const out = { script: 'research/r002/r002_04l_sat.cjs', agent: 'A04L', quick: QUICK, node: process.version, gcExposed: Boolean(gc),
    command: 'node .work\\swarm\\slot.cjs cpu --tag A04L --timeout 40 -- node research\\r002\\r002_04l_sat.cjs' };
  const step = (name, fn) => { const s = performance.now(); const v = fn(); console.log(`[${name}] ${round(performance.now() - s, 0)} ms`); return v; };
  out.partS_cdclSelfTest = step('S', partS);
  console.log(JSON.stringify(out.partS_cdclSelfTest));
  out.partA_studio = step('A', partA);
  console.log(JSON.stringify({ levels: out.partA_studio.levels, allMatch: out.partA_studio.allMatch }));
  for (const row of out.partA_studio.rows) console.log(JSON.stringify(row));
  out.partB_randomSmall = step('B', partB);
  const { mismatches, ...bSummary } = out.partB_randomSmall;
  console.log(JSON.stringify(bSummary)); console.log('B mismatches: ' + mismatches.length);
  out.partC_stress = step('C', partC);
  console.log(JSON.stringify(out.partC_stress.summary));
  out.partD_growth = step('D', () => partD(out.partC_stress.rows));
  console.log(JSON.stringify({ ...out.partD_growth, rows: undefined }));
  out.partE_rules1 = step('E', partE);
  console.log(JSON.stringify(out.partE_rules1));
  out.totalMs = round(performance.now() - t0, 0);
  console.log('total ms ' + out.totalMs);
  if (!QUICK) { fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n'); console.log('wrote ' + path.relative(process.cwd(), OUT)); }
}
main();
