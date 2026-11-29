'use strict';
/**
 * R002-02 Mathematical proof audit — exhaustive small-state verification.
 * Isolated research script; it only reads production modules.
 *
 * Part A (rules 2): an independent reference model written from docs/game-design/RULES.md is used to
 * enumerate the full reachable state graph of random small puzzles. Production Mechanics.step, solve,
 * solveAStar, createSession().hint and analyzeSolvability are compared against exact distances h*.
 * Part B (rules 1): random small boards are checked against brute-force order theory (order ideals,
 * antichains, chains, cover relations, CPM slack, hint ranking).
 * Part C: the 1,000 shipped levels are cross-checked with independent algorithms (Floyd-Warshall closure,
 * Kuhn matching, memoised longest paths, coordinate ray geometry).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const E = require('../../app/src/main/assets/engine.js');
const M = require('../../app/src/main/assets/mechanics.js');
const DNA = require('../../app/src/main/assets/dna.js');

const ctx = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
const LEVELS = ctx.LEVELS;

function splitmix32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
}
const pick = (rnd, k) => Math.floor(rnd() * k);

// ---------------------------------------------------------------------------------------------
// Part A — independent rules-2 reference model (coordinates, no owner index, canonical states)
// ---------------------------------------------------------------------------------------------
function referenceModel(spec) {
  const { n, paths } = spec;
  const A = paths.length;
  const xy = c => [c % n, Math.floor(c / n)];
  const cellsOf = paths.map(p => new Set(p));
  const keysOf = paths.map(() => []);
  for (const [a, k] of spec.locks || []) keysOf[a].push(k);
  const groupOf = paths.map((_, i) => [i]);
  for (const g of spec.links || []) for (const i of g) groupOf[i] = g.slice().sort((a, b) => a - b);
  const rot = new Set(spec.rotating || []), rev = new Set(spec.reversible || []);
  const portalMate = new Map();
  for (const [a, b] of spec.portals || []) { portalMate.set(a, b); portalMate.set(b, a); }
  const gateKey = new Map((spec.gates || []).map(([c, k]) => [c, k]));
  // canonical state: live as sorted array, orientation only for live arrows
  const canon = s => s.live.map((l, i) => l ? i + ':' + s.turns[i] + (s.rev[i] ? 'r' : 'f') : '-').join(',');
  const initial = { live: paths.map(() => true), turns: paths.map(() => 0), rev: paths.map(() => false) };
  function direction(s, i) {
    const p = paths[i];
    const head = s.rev[i] ? p[0] : p[p.length - 1], prev = s.rev[i] ? p[1] : p[p.length - 2];
    const [hx, hy] = xy(head), [px, py] = xy(prev);
    let dx = hx - px, dy = hy - py;
    for (let t = 0; t < s.turns[i]; t++) { const ndx = -dy, ndy = dx; dx = ndx; dy = ndy; } // clockwise on a y-down screen
    return { hx, hy, dx, dy };
  }
  function rayClear(s, i, members) {
    for (const k of keysOf[i]) if (s.live[k]) return false;
    let { hx: x, hy: y, dx, dy } = direction(s, i);
    const landed = new Set();
    for (;;) {
      x += dx; y += dy;
      if (x < 0 || y < 0 || x >= n || y >= n) return true;
      let c = y * n + x;
      if (landed.has(c)) return false;
      landed.add(c);
      if (cellsOf[i].has(c)) return false;
      for (let j = 0; j < A; j++) if (j !== i && s.live[j] && !members.includes(j) && cellsOf[j].has(c)) return false;
      if (gateKey.has(c) && s.live[gateKey.get(c)]) return false;
      if (portalMate.has(c)) { c = portalMate.get(c); [x, y] = xy(c); }
    }
  }
  function successors(s) {
    const out = [];
    for (let i = 0; i < A; i++) {
      if (!s.live[i]) continue;
      if (rot.has(i)) { const t = s.turns.slice(); t[i] = (t[i] + 1) % 4; out.push({ type: 'rotate', id: i, s: { live: s.live, turns: t, rev: s.rev } }); }
      if (rev.has(i)) { const r = s.rev.slice(); r[i] = !r[i]; out.push({ type: 'reverse', id: i, s: { live: s.live, turns: s.turns, rev: r } }); }
      const g = groupOf[i];
      if (g.every(m => rayClear(s, m, g))) {
        const live = s.live.slice(); for (const m of g) live[m] = false;
        out.push({ type: 'escape', id: i, s: { live, turns: s.turns, rev: s.rev } });
      }
    }
    return out;
  }
  return { A, initial, canon, successors, groupOf, rayClear };
}

function randomSpec(rnd, minArrows = 2, spread = 6, sizes = [4, 5]) {
  const n = sizes[pick(rnd, sizes.length)];
  const target = minArrows + pick(rnd, spread);
  const used = new Set(), paths = [];
  for (let tries = 0; paths.length < target && tries < 200; tries++) {
    const len = 2 + pick(rnd, 3);
    let c = pick(rnd, n * n);
    if (used.has(c)) continue;
    const p = [c], local = new Set([c]);
    for (let k = 1; k < len; k++) {
      const x = c % n, y = Math.floor(c / n);
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy])
        .filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n).map(([a, b]) => b * n + a)
        .filter(q => !used.has(q) && !local.has(q));
      if (!opts.length) break;
      c = opts[pick(rnd, opts.length)]; p.push(c); local.add(c);
    }
    if (p.length < 2) continue;
    p.forEach(q => used.add(q)); paths.push(p);
  }
  const A = paths.length;
  const spec = { rules: 2, n, paths };
  if (A < 2) return null;
  const empties = []; for (let c = 0; c < n * n; c++) if (!used.has(c)) empties.push(c);
  const take = () => empties.splice(pick(rnd, empties.length), 1)[0];
  if (rnd() < 0.5) spec.rotating = [...new Set(Array.from({ length: 1 + pick(rnd, 2) }, () => pick(rnd, A)))];
  if (rnd() < 0.4) spec.reversible = [...new Set(Array.from({ length: 1 + pick(rnd, 2) }, () => pick(rnd, A)))];
  if (rnd() < 0.4) { const a = pick(rnd, A), k = pick(rnd, A); if (a !== k) spec.locks = [[a, k]]; }
  if (rnd() < 0.4 && A >= 3) { const a = pick(rnd, A); let b = pick(rnd, A); if (a !== b) spec.links = [[a, b]]; }
  if (rnd() < 0.35 && empties.length >= 2) spec.portals = [[take(), take()]];
  if (rnd() < 0.35 && empties.length >= 1) spec.gates = [[take(), pick(rnd, A)]];
  return spec;
}

// The admissible heuristic exactly as implemented in mechanics.js solveAStar (copied as the formula under test).
function productionHeuristic(puzzle, s) {
  if (!s.live) return 0;
  const reps = [...new Set(puzzle.group.map(g => Math.min(...g)))];
  let groups = 0, anyEscape = false;
  for (const r of reps) if (s.live & (1 << r)) {
    groups++;
    if (!anyEscape && puzzle.group[r].every(m => puzzle.clear(s, m, puzzle.group[r]))) anyEscape = true;
  }
  return groups + (anyEscape ? 0 : 1);
}

function partA(trials, seed) {
  const rnd = splitmix32(seed);
  const r = {
    trialsRequested: trials, compiled: 0, compileRejected: 0, statesChecked: 0, edgesChecked: 0,
    transitionMismatches: 0, hashCollisions: 0, hashSplits: 0,
    admissibilityViolations: 0, consistencyViolations: 0, maxHeuristicGap: 0,
    aStarRuns: 0, aStarNonOptimal: 0, aStarStatusMismatch: 0, bfsRuns: 0, bfsNonOptimal: 0,
    solvableInitial: 0, unsolvableInitial: 0, deadEndsInSolvableRoots: 0,
    greedyEscapeUnsafe: 0, symmetryEscapeMismatch: 0, removalMonotoneViolations: 0,
    hintRuns: 0, hintInvalid: 0, hintUnsafe: 0, hintNonOptimalWhenNoEscape: 0, hintNone: 0,
    analyzeTruncatedFalseDeadEnds: 0, analyzeTruncatedCases: 0, analyzeExhaustiveDeadEndMismatch: 0,
    mutation_popCountAdmissibilityViolations: 0, mutation_keyWithoutReverseCollisions: 0,
    withMechanic: { rotating: 0, reversible: 0, locks: 0, links: 0, portals: 0, gates: 0 },
    largestStateSpace: 0, examples: {}
  };
  for (let t = 0; t < trials; t++) {
    const spec = randomSpec(rnd);
    if (!spec) { r.compileRejected++; continue; }
    let puzzle;
    try { puzzle = M.compile(spec); } catch { r.compileRejected++; continue; }
    r.compiled++;
    for (const k of Object.keys(r.withMechanic)) if (spec[k]?.length) r.withMechanic[k]++;
    const ref = referenceModel(spec);
    // Enumerate reference reachable graph.
    const states = new Map(), edges = new Map(), order = [];
    const k0 = ref.canon(ref.initial); states.set(k0, ref.initial); order.push(k0);
    for (let i = 0; i < order.length; i++) {
      const s = states.get(order[i]), outs = [];
      for (const e of ref.successors(s)) {
        const k = ref.canon(e.s); outs.push({ type: e.type, id: e.id, k });
        if (!states.has(k)) { states.set(k, e.s); order.push(k); }
      }
      edges.set(order[i], outs);
    }
    r.largestStateSpace = Math.max(r.largestStateSpace, states.size);
    // Exact distance-to-goal by reverse BFS.
    const preds = new Map(); for (const k of order) preds.set(k, []);
    for (const [k, outs] of edges) for (const e of outs) preds.get(e.k).push(k);
    const hstar = new Map(), q = [];
    for (const [k, s] of states) if (!s.live.includes(true)) { hstar.set(k, 0); q.push(k); }
    for (let i = 0; i < q.length; i++) for (const p of preds.get(q[i])) if (!hstar.has(p)) { hstar.set(p, hstar.get(q[i]) + 1); q.push(p); }
    const H = k => hstar.has(k) ? hstar.get(k) : Infinity;
    const toRaw = s => {
      let live = 0; s.live.forEach((l, i) => { if (l) live |= 1 << i; });
      return { live, turns: s.turns.map((v, i) => s.live[i] ? v : 0), reversed: s.rev.map((v, i) => s.live[i] ? v : false) };
    };
    const rawCanon = raw => ref.canon({ live: Array.from({ length: ref.A }, (_, i) => Boolean(raw.live & (1 << i))), turns: raw.turns, rev: raw.reversed.map(Boolean) });
    const initSolvable = H(k0) < Infinity;
    initSolvable ? r.solvableInitial++ : r.unsolvableInitial++;
    const keyToCanon = new Map(), mutKey = new Map();
    for (const [k, s] of states) {
      r.statesChecked++;
      const raw = toRaw(s);
      // Mutation sensitivity: the pre-cycle-1 popCount heuristic and a key that drops reversal bits.
      let pc = 0; for (let x = raw.live; x; x &= x - 1) pc++;
      if (pc > H(k)) r.mutation_popCountAdmissibilityViolations++;
      const mk = raw.live + '/' + raw.turns.join('');
      if (mutKey.has(mk) && mutKey.get(mk) !== k) r.mutation_keyWithoutReverseCollisions++; else mutKey.set(mk, k);
      // Hash correctness: production stateKey must be injective on canonical states and stable.
      const pk = rawCanon(raw) === k ? (raw.live + '/' + raw.turns.join('') + '/' + raw.reversed.map(v => v ? 1 : 0).join('')) : null;
      if (pk === null) r.hashSplits++;
      else if (keyToCanon.has(pk) && keyToCanon.get(pk) !== k) r.hashCollisions++;
      else keyToCanon.set(pk, k);
      // Transition bisimulation: production successor multiset == reference successor multiset.
      const refOut = edges.get(k).map(e => e.type + e.id + '>' + e.k).sort();
      const prodOut = [];
      for (let id = 0; id < ref.A; id++) for (const type of ['escape', 'rotate', 'reverse']) {
        const ns = puzzle.step(raw, { type, id });
        if (ns) prodOut.push(type + id + '>' + rawCanon(ns));
      }
      prodOut.sort();
      if (refOut.join('|') !== prodOut.join('|')) {
        r.transitionMismatches++;
        if (!r.examples.transition) r.examples.transition = { spec, state: k, refOut, prodOut };
      }
      r.edgesChecked += refOut.length;
      // Admissibility & consistency of the production heuristic against exact h*.
      const h = productionHeuristic(puzzle, raw), hs = H(k);
      if (h > hs) { r.admissibilityViolations++; if (!r.examples.admissibility) r.examples.admissibility = { spec, state: k, h, hs }; }
      if (hs < Infinity) r.maxHeuristicGap = Math.max(r.maxHeuristicGap, hs - h);
      for (const e of edges.get(k)) {
        const h2 = productionHeuristic(puzzle, toRaw(states.get(e.k)));
        if (h > 1 + h2) { r.consistencyViolations++; if (!r.examples.consistency) r.examples.consistency = { spec, from: k, to: e.k, h, h2 }; }
      }
      // Dead-end theorem: from a solvable root every reachable state stays solvable.
      if (initSolvable && hs === Infinity) { r.deadEndsInSolvableRoots++; if (!r.examples.deadEnd) r.examples.deadEnd = { spec, state: k }; }
      // Greedy-escape safety lemma and linked-group symmetry lemma.
      if (hs < Infinity) for (const e of edges.get(k)) if (e.type === 'escape' && H(e.k) === Infinity) r.greedyEscapeUnsafe++;
      for (let id = 0; id < ref.A; id++) if (s.live[id] && puzzle.group[id].length > 1) {
        const rep = Math.min(...puzzle.group[id]);
        const a = puzzle.step(raw, { type: 'escape', id }), b = puzzle.step(raw, { type: 'escape', id: rep });
        if (JSON.stringify(a) !== JSON.stringify(b)) r.symmetryEscapeMismatch++;
      }
      // Removal monotonicity: deleting any other live arrow never turns a valid escape invalid.
      for (const e of edges.get(k)) if (e.type === 'escape') {
        for (let x = 0; x < ref.A; x++) if (s.live[x] && !puzzle.group[e.id].includes(x)) {
          const reduced = { live: raw.live & ~(1 << x), turns: raw.turns.slice(), reversed: raw.reversed.slice() };
          reduced.turns[x] = 0; reduced.reversed[x] = false;
          if (!puzzle.step(reduced, { type: 'escape', id: e.id })) r.removalMonotoneViolations++;
        }
      }
      // Production A* and BFS from this exact state (exhaustive for small spaces, otherwise every 7th state).
      if (states.size <= 1500 || r.statesChecked % 7 === 0) {
        const from = Object.assign(Object.create(Object.getPrototypeOf(puzzle)), puzzle, { initial: raw });
        const a = M.solveAStar(from, 200000); r.aStarRuns++;
        if ((a.status === 'solved') !== (hs < Infinity)) r.aStarStatusMismatch++;
        else if (a.status === 'solved' && a.actions.length !== hs) { r.aStarNonOptimal++; if (!r.examples.aStar) r.examples.aStar = { spec, state: k, got: a.actions.length, hs }; }
        const b = M.solve(from, 200000); r.bfsRuns++;
        if (b.status === 'solved' && b.actions.length !== hs) r.bfsNonOptimal++;
      }
      // Session hint: valid, never unsafe, and optimal-first-step when no immediate escape exists.
      if (s.live.includes(true) && hs < Infinity) {
        const sess = M.createSession(puzzle, true);
        const st = sess.getState();
        Object.assign(st, { live: s.live.slice(), turns: raw.turns.slice(), reversed: raw.reversed.slice() });
        const hint = sess.hint(); r.hintRuns++;
        if (hint.id < 0) { r.hintNone++; continue; }
        const ns = puzzle.step(raw, { type: hint.type, id: hint.id });
        if (!ns) { r.hintInvalid++; continue; }
        const hk = rawCanon(ns);
        if (H(hk) === Infinity) r.hintUnsafe++;
        const hasEscape = edges.get(k).some(e => e.type === 'escape');
        if (!hasEscape && H(hk) !== hs - 1) r.hintNonOptimalWhenNoEscape++;
      }
    }
    // analyzeSolvability: exhaustive agreement, and the truncated-frontier behaviour.
    if (initSolvable) {
      const full = M.analyzeSolvability(puzzle, 1e6);
      const trueDead = [...states.keys()].filter(k => H(k) === Infinity).length;
      if (full.deadEndCount !== trueDead) r.analyzeExhaustiveDeadEndMismatch++;
      if (states.size > 6) {
        const limit = Math.max(3, Math.floor(states.size / 2));
        const cut = M.analyzeSolvability(puzzle, limit);
        r.analyzeTruncatedCases++;
        if (cut.truncated !== true) r.analyzeTruncatedFlagMissing = (r.analyzeTruncatedFlagMissing || 0) + 1;
        if (cut.deadEndCount > trueDead) r.analyzeTruncatedOverCount = (r.analyzeTruncatedOverCount || 0) + 1;
        if (cut.deadEndCount > 0 && trueDead === 0) {
          r.analyzeTruncatedFalseDeadEnds++;
          if (!r.examples.truncation) r.examples.truncation = { spec, reachable: states.size, limit, reported: cut };
        }
      }
    } else {
      const full = M.analyzeSolvability(puzzle, 1e6);
      r.analyzeUnsolvableCases = (r.analyzeUnsolvableCases || 0) + 1;
      if (full.deadEndCount !== states.size || full.truncated) r.analyzeUnsolvableDeadEndMismatch = (r.analyzeUnsolvableDeadEndMismatch || 0) + 1;
    }
  }
  return r;
}

// ---------------------------------------------------------------------------------------------
// Part B — rules 1 order theory on random small boards (brute force)
// ---------------------------------------------------------------------------------------------
function geometricBlockers(n, paths) {
  // v is blocked by u iff a cell of u lies strictly ahead of v's head on v's exit line (pure coordinates).
  return paths.map((p, v) => {
    const [hx, hy] = [p.at(-1) % n, Math.floor(p.at(-1) / n)], [px, py] = [p.at(-2) % n, Math.floor(p.at(-2) / n)];
    const dx = hx - px, dy = hy - py, out = new Set();
    paths.forEach((q, u) => { if (u !== v) for (const c of q) { const x = c % n - hx, y = Math.floor(c / n) - hy; if (x * dy === y * dx && x * dx + y * dy > 0) out.add(u); } });
    return out;
  });
}
function randomBoard(rnd) {
  const n = 4 + pick(rnd, 3), target = 3 + pick(rnd, 10);
  const used = new Set(), paths = [];
  for (let tries = 0; paths.length < target && tries < 400; tries++) {
    const len = 2 + pick(rnd, 3); let c = pick(rnd, n * n);
    if (used.has(c)) continue;
    const p = [c], local = new Set([c]);
    for (let k = 1; k < len; k++) {
      const x = c % n, y = Math.floor(c / n);
      const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => a >= 0 && b >= 0 && a < n && b < n).map(([a, b]) => b * n + a).filter(q => !used.has(q) && !local.has(q));
      if (!opts.length) break; c = opts[pick(rnd, opts.length)]; p.push(c); local.add(c);
    }
    if (p.length < 2) continue;
    try { E.compile(n, [...paths, p]); } catch { continue; }
    p.forEach(q => used.add(q)); paths.push(p);
  }
  return paths.length >= 2 ? { n, paths } : null;
}
function closureMatrix(A, blockers) {
  // less[u][v] = u must leave before v (u blocks v, transitively). Floyd-Warshall.
  const less = Array.from({ length: A }, () => new Uint8Array(A));
  blockers.forEach((bs, v) => bs.forEach(u => { less[u][v] = 1; }));
  for (let k = 0; k < A; k++) for (let i = 0; i < A; i++) if (less[i][k]) for (let j = 0; j < A; j++) if (less[k][j]) less[i][j] = 1;
  return less;
}
function bruteOrder(A, blockers) {
  const less = closureMatrix(A, blockers);
  const acyclic = less.every((row, i) => !row[i]);
  let ideals = 0, width = 0;
  for (let mask = 0; mask < (1 << A); mask++) {
    let down = true, anti = true;
    for (let v = 0; v < A && (down || anti); v++) if (mask & (1 << v)) {
      for (const u of blockers[v]) if (!(mask & (1 << u))) down = false;
      for (let w = 0; w < A; w++) if (w !== v && (mask & (1 << w)) && (less[v][w] || less[w][v])) anti = false;
    }
    if (down) ideals++;
    if (anti) width = Math.max(width, popcount(mask));
  }
  // longest chain ending at v (es, in edges) and starting at v (tail) by memoised DFS on the closure-free relation
  const es = new Array(A).fill(-1), tail = new Array(A).fill(-1);
  const endAt = v => es[v] >= 0 ? es[v] : (es[v] = Math.max(0, ...[...blockers[v]].map(u => endAt(u) + 1)));
  const succ = Array.from({ length: A }, () => []); blockers.forEach((bs, v) => bs.forEach(u => succ[u].push(v)));
  const from = u => tail[u] >= 0 ? tail[u] : (tail[u] = Math.max(0, ...succ[u].map(v => from(v) + 1)));
  let covers = 0;
  for (let u = 0; u < A; u++) for (const v of succ[u]) { let cover = true; for (let w = 0; w < A; w++) if (less[u][w] && less[w][v]) cover = false; if (cover) covers++; }
  let height = 0, critical = 0, slack = 0;
  if (acyclic) {
    for (let v = 0; v < A; v++) { endAt(v); from(v); }
    const L = Math.max(...es.map((e, v) => e + tail[v]));
    height = L + 1;
    for (let v = 0; v < A; v++) { const sl = L - es[v] - tail[v]; slack += sl; if (sl === 0) critical++; }
  }
  return { acyclic, ideals, width, covers, height, critical, meanSlack: Number((slack / A).toFixed(4)), less, succ };
}
function popcount(x) { let c = 0; while (x) { x &= x - 1; c++; } return c; }

function partB(trials, seed) {
  const rnd = splitmix32(seed);
  const r = { boards: 0, acyclic: 0, cyclic: 0, maxArrows: 0, blockerRelationMismatch: 0, solvableMismatch: 0,
    reachableVsIdealsMismatch: 0, deadEndsOnAcyclic: 0, deadEndsOnCyclicBoards: 0, widthMismatch: 0, heightMismatch: 0, coverMismatch: 0,
    criticalMismatch: 0, slackMismatch: 0, hintStatesChecked: 0, hintNotFree: 0, hintRankMismatch: 0, mutation_lowestFreeIdHintMismatch: 0, linearExtensionChecks: 0,
    linearExtensionMismatch: 0, examples: {} };
  for (let t = 0; t < trials; t++) {
    const b = randomBoard(rnd); if (!b) continue;
    const board = E.compile(b.n, b.paths), A = board.arrows.length;
    r.boards++; r.maxArrows = Math.max(r.maxArrows, A);
    const geo = geometricBlockers(b.n, b.paths);
    if (board.blockers.some((bs, v) => bs.length !== geo[v].size || bs.some(u => !geo[v].has(u)))) r.blockerRelationMismatch++;
    const bf = bruteOrder(A, board.blockers.map(x => new Set(x)));
    const sol = E.solve(board);
    if (sol.solved !== bf.acyclic) r.solvableMismatch++;
    bf.acyclic ? r.acyclic++ : r.cyclic++;
    // Reachable live-sets via production dispatch (zen: blocked taps are free).
    const start = E.initial(board, 'zen'), seen = new Map([[start.live.join(), start]]), q = [start];
    for (let i = 0; i < q.length; i++) for (let id = 0; id < A; id++) {
      const res = E.dispatch(board, q[i], { type: 'attempt', id, seq: q[i].serial + 1 });
      if (res.event !== 'removed') continue;
      const key = res.state.live.join();
      if (!seen.has(key)) { seen.set(key, res.state); q.push(res.state); }
    }
    if (bf.acyclic && seen.size !== bf.ideals) { r.reachableVsIdealsMismatch++; if (!r.examples.ideals) r.examples.ideals = { b, reachable: seen.size, ideals: bf.ideals }; }
    for (const s of seen.values()) {
      const empty = !s.live.includes(true);
      const free = s.live.some((l, i) => l && board.blockers[i].every(u => !s.live[u]));
      if (!empty && !free) bf.acyclic ? r.deadEndsOnAcyclic++ : r.deadEndsOnCyclicBoards++;
    }
    if (!bf.acyclic) continue;
    const poset = DNA.extract(board).poset;
    if (poset.width !== bf.width) { r.widthMismatch++; if (!r.examples.width) r.examples.width = { b, got: poset.width, want: bf.width }; }
    if (poset.height !== bf.height) r.heightMismatch++;
    if (poset.hasseCoverEdges !== bf.covers) { r.coverMismatch++; if (!r.examples.cover) r.examples.cover = { b, got: poset.hasseCoverEdges, want: bf.covers }; }
    if (poset.criticalNodes !== bf.critical) r.criticalMismatch++;
    if (poset.meanSlack !== bf.meanSlack) r.slackMismatch++;
    // Hint ranking spec: free arrow maximising (single-blocker unlocks, longest live dependent chain), lowest id on ties.
    for (const s of seen.values()) {
      if (!s.live.includes(true)) continue;
      r.hintStatesChecked++;
      const h = E.explainHint(board, s);
      if (h.id < 0 || !s.live[h.id] || board.blockers[h.id].some(u => s.live[u])) { r.hintNotFree++; continue; }
      const memo = new Map();
      const chain = u => memo.has(u) ? memo.get(u) : (memo.set(u, 1 + Math.max(0, ...bf.succ[u].filter(v => s.live[v]).map(chain))), memo.get(u));
      let best = -1, bu = -1, bh = -1;
      for (let id = 0; id < A; id++) if (s.live[id] && board.blockers[id].every(u => !s.live[u])) {
        const un = bf.succ[id].filter(v => s.live[v] && board.blockers[v].every(u => u === id || !s.live[u])).length, ch = chain(id);
        if (un > bu || (un === bu && ch > bh)) { best = id; bu = un; bh = ch; }
      }
      if (best !== h.id) { r.hintRankMismatch++; if (!r.examples.hint) r.examples.hint = { b, live: s.live, got: h.id, want: best }; }
      const lowest = s.live.findIndex((l, i) => l && board.blockers[i].every(u => !s.live[u]));
      if (lowest !== best) r.mutation_lowestFreeIdHintMismatch++;
    }
    // Linear extensions: subset DP (method used by EXP-01) versus permutation enumeration.
    if (A <= 8) {
      r.linearExtensionChecks++;
      const need = board.blockers.map(bs => bs.reduce((m, u) => m | (1 << u), 0));
      const dp = new Float64Array(1 << A); dp[0] = 1;
      for (let m = 0; m < (1 << A); m++) if (dp[m]) for (let v = 0; v < A; v++) if (!(m & (1 << v)) && (need[v] & m) === need[v]) dp[m | (1 << v)] += dp[m];
      let brute = 0;
      const perm = (used, removed) => { if (used === A) { brute++; return; } for (let v = 0; v < A; v++) if (!(removed & (1 << v)) && (need[v] & removed) === need[v]) perm(used + 1, removed | (1 << v)); };
      perm(0, 0);
      if (brute !== dp[(1 << A) - 1]) r.linearExtensionMismatch++;
    }
  }
  return r;
}

// ---------------------------------------------------------------------------------------------
// Part C — shipped levels with independent algorithms
// ---------------------------------------------------------------------------------------------
function partC() {
  const r = { levels: LEVELS.length, rules1: 0, posetChecked: 0, blockerRelationMismatch: 0, solvedMismatch: 0, certifiedSolutionInvalid: 0,
    widthMismatch: 0, heightMismatch: 0, coverMismatch: 0, criticalMismatch: 0, slackMismatch: 0, skippedOver128: 0, maxArrows: 0, ms: 0 };
  const t0 = performance.now();
  for (const L of LEVELS) {
    if (L.rules !== 1) continue;
    r.rules1++;
    const board = E.compile(L.n, L.paths), A = board.arrows.length;
    r.maxArrows = Math.max(r.maxArrows, A);
    const geo = geometricBlockers(L.n, L.paths);
    if (board.blockers.some((bs, v) => bs.length !== geo[v].size || bs.some(u => !geo[v].has(u)))) r.blockerRelationMismatch++;
    const sol = E.solve(board);
    if (!sol.solved) r.solvedMismatch++;
    if (Array.isArray(L.solution) && !E.verifyOrder(board, L.solution)) r.certifiedSolutionInvalid++;
    if (A > 128) { r.skippedOver128++; continue; }
    const less = closureMatrix(A, board.blockers);
    // Kuhn's augmenting-path matching on the comparability bipartite graph (independent of Hopcroft-Karp).
    const matchR = new Int32Array(A).fill(-1);
    const tryKuhn = (u, vis) => { for (let v = 0; v < A; v++) if (less[u][v] && !vis[v]) { vis[v] = 1; if (matchR[v] < 0 || tryKuhn(matchR[v], vis)) { matchR[v] = u; return true; } } return false; };
    let mm = 0; for (let u = 0; u < A; u++) if (tryKuhn(u, new Uint8Array(A))) mm++;
    let covers = 0; for (let u = 0; u < A; u++) for (const v of board.unlocks[u]) { let c = true; for (let w = 0; w < A && c; w++) if (less[u][w] && less[w][v]) c = false; if (c) covers++; }
    const es = new Array(A).fill(-1), tl = new Array(A).fill(-1);
    const endAt = v => es[v] >= 0 ? es[v] : (es[v] = Math.max(0, ...board.blockers[v].map(u => endAt(u) + 1)));
    const from = u => tl[u] >= 0 ? tl[u] : (tl[u] = Math.max(0, ...board.unlocks[u].map(v => from(v) + 1)));
    for (let v = 0; v < A; v++) { endAt(v); from(v); }
    const Lmax = Math.max(...es.map((e, v) => e + tl[v]));
    let crit = 0, slack = 0; for (let v = 0; v < A; v++) { const s = Lmax - es[v] - tl[v]; slack += s; if (!s) crit++; }
    const p = DNA.extract(board).poset;
    r.posetChecked++;
    if (p.width !== A - mm) r.widthMismatch++;
    if (p.height !== Lmax + 1) r.heightMismatch++;
    if (p.hasseCoverEdges !== covers) r.coverMismatch++;
    if (p.criticalNodes !== crit) r.criticalMismatch++;
    if (p.meanSlack !== Number((slack / A).toFixed(4))) r.slackMismatch++;
  }
  r.ms = Number((performance.now() - t0).toFixed(1));
  return r;
}

// Part A2 — medium rules-2 puzzles: production A* and BFS versus the reference model from the initial state.
function partA2(trials, seed) {
  const rnd = splitmix32(seed);
  const r = { trials, compiled: 0, solvable: 0, unsolvable: 0, maxArrows: 0, maxReachable: 0, aStarLenMismatch: 0, bfsLenMismatch: 0,
    statusMismatch: 0, aStarVisited: 0, bfsVisited: 0, aStarMs: 0, bfsMs: 0, refMs: 0 };
  for (let t = 0; t < trials; t++) {
    const spec = randomSpec(rnd, 8, 7, [6, 7]);
    if (!spec) continue;
    let puzzle; try { puzzle = M.compile(spec); } catch { continue; }
    r.compiled++; r.maxArrows = Math.max(r.maxArrows, puzzle.count);
    const ref = referenceModel(spec);
    let t1 = performance.now();
    const dist = new Map([[ref.canon(ref.initial), 0]]), q = [ref.initial]; let goal = -1;
    for (let i = 0; i < q.length && goal < 0; i++) {
      const d = dist.get(ref.canon(q[i]));
      if (!q[i].live.includes(true)) { goal = d; break; }
      for (const e of ref.successors(q[i])) { const k = ref.canon(e.s); if (!dist.has(k)) { dist.set(k, d + 1); q.push(e.s); } }
    }
    r.refMs += performance.now() - t1; r.maxReachable = Math.max(r.maxReachable, dist.size);
    t1 = performance.now(); const a = M.solveAStar(puzzle, 400000); r.aStarMs += performance.now() - t1;
    t1 = performance.now(); const b = M.solve(puzzle, 400000); r.bfsMs += performance.now() - t1;
    r.aStarVisited += a.visited; r.bfsVisited += b.visited;
    goal >= 0 ? r.solvable++ : r.unsolvable++;
    if ((a.status === 'solved') !== (goal >= 0) || (b.status === 'solved') !== (goal >= 0)) r.statusMismatch++;
    if (a.status === 'solved' && a.actions.length !== goal) r.aStarLenMismatch++;
    if (b.status === 'solved' && b.actions.length !== goal) r.bfsLenMismatch++;
  }
  for (const k of ['aStarMs', 'bfsMs', 'refMs']) r[k] = Number(r[k].toFixed(1));
  return r;
}

module.exports = { referenceModel, randomSpec, splitmix32, productionHeuristic, LEVELS };
if (require.main !== module) return;

const t0 = performance.now();
const result = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  partA_rules2: partA(Number(process.env.R2_TRIALS || 1500), 0xA11CE),
  partA2_rules2_medium: partA2(Number(process.env.R2M_TRIALS || 300), 0xC0FFEE),
  partB_rules1: partB(Number(process.env.R1_TRIALS || 1500), 0xB0B),
  partC_levels: partC()
};
result.totalMs = Number((performance.now() - t0).toFixed(1));
fs.writeFileSync(path.join(__dirname, 'results_r002_02_proof_audit.json'), JSON.stringify(result, null, 2));
const brief = JSON.parse(JSON.stringify(result));
for (const part of ['partA_rules2', 'partB_rules1']) brief[part].examples = Object.keys(brief[part].examples);
console.log(JSON.stringify(brief, null, 1));
