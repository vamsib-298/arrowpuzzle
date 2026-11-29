'use strict';
/**
 * R002-04E Graph canonicalization and symmetry reduction (agent A04E). Research only; reads production modules.
 *
 * Part 1: the 8 D4 transforms of an n x n grid applied to every shipped rules-1 level; canonical form =
 *         lexicographically smallest encoding; exact / symmetric / symmetric+translation duplicates; stabilisers.
 * Part 2: blocker DAG (engine.js compile: edge b -> i iff b in blockers[i]) isomorphism classes via 1-WL colour
 *         refinement + exact backtracking isomorphism on every WL-hash collision; compared with dna.js
 *         structuralSignature; the Studio Lab consumer (studio.js runBatchLab via game.js 'lab' tab) is simulated.
 * Part 3: rules-2 automorphism groups (D4 elements mapping the puzzle to itself, incl. locks/links/rotating/
 *         reversible/portals/gates/mask) and measured savings of orbit-reduced exhaustive search and A*.
 *
 * Reproduce: node .work\swarm\slot.cjs cpu --tag A04E -- node research\r002\r002_04e_canonical.cjs
 * Quick smoke: $env:A04E_QUICK='1'; node research\r002\r002_04e_canonical.cjs   (does not write the JSON)
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const ASSETS = path.resolve(__dirname, '../../app/src/main/assets');
const E = require(path.join(ASSETS, 'engine.js'));
const M = require(path.join(ASSETS, 'mechanics.js'));
const D = require(path.join(ASSETS, 'dna.js'));
const G = require(path.join(ASSETS, 'generator.js'));
const Studio = require(path.join(ASSETS, 'studio.js'));
const { referenceModel, randomSpec, splitmix32, LEVELS } = require('./r002_02_proof_audit.cjs');

const QUICK = process.env.A04E_QUICK === '1';
const num = (a, b) => a - b;
const pairs = m => m * (m - 1) / 2;

// ---------------------------------------------------------------------------------------------
// D4 on an n x n grid, cell c = y*n + x, y grows downward (screen coordinates, as in engine.js)
// ---------------------------------------------------------------------------------------------
const D4 = [
  { name: 'id', reflect: false, f: (x, y) => [x, y] },
  { name: 'rot90cw', reflect: false, f: (x, y, n) => [n - 1 - y, x] },
  { name: 'rot180', reflect: false, f: (x, y, n) => [n - 1 - x, n - 1 - y] },
  { name: 'rot270cw', reflect: false, f: (x, y, n) => [y, n - 1 - x] },
  { name: 'mirrorX', reflect: true, f: (x, y, n) => [n - 1 - x, y] },
  { name: 'mirrorY', reflect: true, f: (x, y, n) => [x, n - 1 - y] },
  { name: 'transpose', reflect: true, f: (x, y) => [y, x] },
  { name: 'antiTranspose', reflect: true, f: (x, y, n) => [n - 1 - y, n - 1 - x] }
];
const mapCell = (g, n, c) => { const [x, y] = g.f(c % n, Math.floor(c / n), n); return y * n + x; };
const mapPaths = (g, n, paths) => paths.map(p => p.map(c => mapCell(g, n, c)));

function d4GroupCheck(n) {
  const tabs = D4.map(g => Array.from({ length: n * n }, (_, c) => mapCell(g, n, c)));
  const idx = new Map(tabs.map((t, i) => [t.join(','), i]));
  let closed = true;
  for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if (!idx.has(tabs[b].map(c => tabs[a][c]).join(','))) closed = false;
  return { n, distinct: idx.size === 8, closed, bijective: tabs.every(t => new Set(t).size === n * n) };
}

const pad = c => String(c).padStart(4, '0');
// Arrow order is a label, not content: encode the sorted multiset of tail->head cell sequences.
const encPaths = (n, paths) => n + ':' + paths.map(p => p.map(pad).join('.')).sort().join('|');
function translateToOrigin(n, paths) {
  let mx = Infinity, my = Infinity;
  for (const p of paths) for (const c of p) { mx = Math.min(mx, c % n); my = Math.min(my, Math.floor(c / n)); }
  return paths.map(p => p.map(c => (Math.floor(c / n) - my) * n + (c % n - mx)));
}
const sameBlockers = (a, b) => a.blockers.length === b.blockers.length &&
  a.blockers.every((ids, i) => ids.length === b.blockers[i].length && ids.every(x => b.blockers[i].includes(x)));

function groupsOf(keys) {
  const m = new Map();
  keys.forEach((k, i) => { if (!m.has(k)) m.set(k, []); m.get(k).push(i); });
  return [...m.values()].filter(g => g.length > 1);
}

function part1() {
  const t0 = performance.now();
  const groupChecks = [];
  for (let n = 2; n <= 16; n++) groupChecks.push(d4GroupCheck(n));
  const exactOrdered = [], exactSet = [], canon = [], canonT = [];
  let invChecks = 0, invFail = 0, trChecks = 0, trFail = 0;
  const stabHist = {}, selfSymmetric = [];
  LEVELS.forEach((L, i) => {
    const n = L.n, P = L.paths, base = E.compile(n, P);
    const encs = D4.map(g => {
      const Q = mapPaths(g, n, P);
      invChecks++;
      if (!sameBlockers(base, E.compile(n, Q))) invFail++;
      return { enc: encPaths(n, Q), encT: encPaths(n, translateToOrigin(n, Q)) };
    });
    trChecks++;
    if (!sameBlockers(base, E.compile(n, translateToOrigin(n, P)))) trFail++;
    exactOrdered.push(n + ':' + JSON.stringify(P));
    exactSet.push(encs[0].enc);
    canon.push(encs.map(e => e.enc).sort()[0]);
    canonT.push(encs.map(e => e.encT).sort()[0]);
    const stab = D4.filter((g, k) => encs[k].enc === encs[0].enc).map(g => g.name);
    stabHist[stab.length] = (stabHist[stab.length] || 0) + 1;
    if (stab.length > 1) selfSymmetric.push({ index: i, id: L.id, n, arrows: P.length, stabiliser: stab });
  });
  const label = g => g.map(i => ({ index: i, id: LEVELS[i].id }));
  const gExactOrdered = groupsOf(exactOrdered), gExact = groupsOf(exactSet), gCanon = groupsOf(canon), gCanonT = groupsOf(canonT);
  const exactPairs = new Set();
  for (const g of gExact) for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) exactPairs.add(g[a] + ',' + g[b]);
  let symOnlyPairs = 0;
  for (const g of gCanon) for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) if (!exactPairs.has(g[a] + ',' + g[b])) symOnlyPairs++;
  const boardHashes = new Set(LEVELS.map(L => L.boardHash));
  return {
    levels: LEVELS.length,
    d4GroupChecks_n2to16: { allDistinct: groupChecks.every(c => c.distinct), allClosed: groupChecks.every(c => c.closed), allBijective: groupChecks.every(c => c.bijective) },
    blockerRelationInvariance: { d4Compiles: invChecks, failures: invFail, translationCompiles: trChecks, translationFailures: trFail },
    distinct: { orderedPaths: new Set(exactOrdered).size, pathSets: new Set(exactSet).size, d4Canonical: new Set(canon).size, d4PlusTranslationCanonical: new Set(canonT).size, boardHash: boardHashes.size },
    exactDuplicateGroupsOrdered: gExactOrdered.map(label),
    exactDuplicateGroupsPathSet: gExact.map(label),
    d4DuplicateGroups: gCanon.map(label),
    d4SymmetricOnlyPairs: symOnlyPairs,
    d4PlusTranslationDuplicateGroups: gCanonT.map(label),
    stabiliserSizeHistogram: stabHist,
    selfSymmetricLevels: selfSymmetric,
    canonicalExamples: [0, 999].map(i => ({ index: i, id: LEVELS[i].id, canonical: canon[i] })),
    ms: Number((performance.now() - t0).toFixed(1))
  };
}

// ---------------------------------------------------------------------------------------------
// Part 2 — blocker DAG isomorphism
// ---------------------------------------------------------------------------------------------
function dagFromBoard(board) {
  const k = board.arrows.length, adj = new Uint8Array(k * k);
  const out = board.unlocks.map(a => a.slice()), inn = board.blockers.map(a => a.slice());
  for (let u = 0; u < k; u++) for (const v of out[u]) adj[u * k + v] = 1;
  return { k, out, inn, adj };
}
function hasseOf(dag) {
  const { k, out } = dag, indeg = dag.inn.map(a => a.length), order = [];
  for (let u = 0; u < k; u++) if (!indeg[u]) order.push(u);
  for (let i = 0; i < order.length; i++) for (const v of out[order[i]]) if (--indeg[v] === 0) order.push(v);
  if (order.length !== k) return null;
  const reach = new Uint8Array(k * k);
  for (let i = k - 1; i >= 0; i--) {
    const u = order[i];
    for (const v of out[u]) { reach[u * k + v] = 1; for (let w = 0; w < k; w++) if (reach[v * k + w]) reach[u * k + w] = 1; }
  }
  const hOut = out.map((vs, u) => vs.filter(v => !vs.some(w => w !== v && reach[w * k + v])));
  const hIn = Array.from({ length: k }, () => []), adj = new Uint8Array(k * k);
  hOut.forEach((vs, u) => vs.forEach(v => { hIn[v].push(u); adj[u * k + v] = 1; }));
  return { k, out: hOut, inn: hIn, adj, edges: hOut.reduce((s, a) => s + a.length, 0) };
}

const wlIntern = new Map();
const intern = s => { let v = wlIntern.get(s); if (v === undefined) { v = wlIntern.size; wlIntern.set(s, v); } return v; };
// 1-dimensional Weisfeiler-Lehman colour refinement for directed graphs; colours come from one global
// dictionary so equal colours mean equal refinement histories across graphs.
function wl(dag) {
  const { k, out, inn } = dag;
  let col = Array.from({ length: k }, (_, u) => intern('0#' + inn[u].length + ':' + out[u].length));
  let classes = new Set(col).size, it;
  for (it = 1; it <= k + 1; it++) {
    const nx = col.map((c, u) => intern(it + '#' + c + '|' + out[u].map(v => col[v]).sort(num).join(',') + '|' + inn[u].map(v => col[v]).sort(num).join(',')));
    const nc = new Set(nx).size;
    col = nx;
    if (nc === classes) break;
    classes = nc;
  }
  return { col, hash: k + '/' + it + '/' + col.slice().sort(num).join(','), rounds: it, classes };
}

// Exact isomorphism A -> B by backtracking restricted to equal final WL colours. Returns a verified map.
function isomorphic(A, colA, B, colB, budget = 5e6) {
  const k = A.k;
  if (B.k !== k) return { iso: false, steps: 0, exceeded: false };
  const size = new Map();
  for (const c of colA) size.set(c, (size.get(c) || 0) + 1);
  const order = [], placed = new Uint8Array(k);
  for (let s = 0; s < k; s++) {
    let best = -1, bestScore = -Infinity;
    for (let u = 0; u < k; u++) if (!placed[u]) {
      let conn = 0;
      for (const w of order) conn += A.adj[u * k + w] + A.adj[w * k + u];
      const score = conn * 1000 - size.get(colA[u]);
      if (score > bestScore) { bestScore = score; best = u; }
    }
    placed[best] = 1; order.push(best);
  }
  const cand = order.map(u => { const c = []; for (let v = 0; v < k; v++) if (colB[v] === colA[u]) c.push(v); return c; });
  const f = new Int32Array(k).fill(-1), used = new Uint8Array(k);
  let steps = 0, exceeded = false;
  function rec(pos) {
    if (pos === k) return true;
    if (++steps > budget) { exceeded = true; return false; }
    const u = order[pos];
    for (const v of cand[pos]) {
      if (used[v]) continue;
      let ok = true;
      for (let p = 0; p < pos && ok; p++) {
        const w = order[p], fw = f[w];
        if (A.adj[u * k + w] !== B.adj[v * k + fw] || A.adj[w * k + u] !== B.adj[fw * k + v]) ok = false;
      }
      if (!ok) continue;
      f[u] = v; used[v] = 1;
      if (rec(pos + 1)) return true;
      f[u] = -1; used[v] = 0;
      if (exceeded) return false;
    }
    return false;
  }
  const iso = rec(0);
  let verified = null;
  if (iso) {
    verified = new Set(f).size === k;
    for (let u = 0; u < k && verified; u++) for (let v = 0; v < k; v++) if (A.adj[u * k + v] !== B.adj[f[u] * k + f[v]]) { verified = false; break; }
  }
  return { iso, steps, exceeded, verified };
}

function isoClasses(items, key = 'dag', wlKey = 'wl') {
  const buckets = new Map(), classes = [];
  let isoChecks = 0, isoPositive = 0, budgetExceeded = 0, verifyFail = 0, maxSteps = 0;
  items.forEach((it, i) => {
    const h = it[wlKey].hash;
    if (!buckets.has(h)) buckets.set(h, []);
    const b = buckets.get(h);
    let cls = -1;
    for (const c of b) {
      const r = items[classes[c].rep];
      const res = isomorphic(r[key], r[wlKey].col, it[key], it[wlKey].col);
      isoChecks++; maxSteps = Math.max(maxSteps, res.steps);
      if (res.exceeded) budgetExceeded++;
      if (res.iso) { isoPositive++; if (!res.verified) verifyFail++; cls = c; break; }
    }
    if (cls < 0) { cls = classes.length; classes.push({ rep: i, members: [] }); b.push(cls); }
    classes[cls].members.push(i);
    it[key + 'Class'] = cls;
  });
  return {
    classes, isoChecks, isoPositive, budgetExceeded, verifyFail, maxSteps,
    wlBuckets: buckets.size,
    wlBucketsWithSeveralIsoClasses: [...buckets.values()].filter(b => b.length > 1).length
  };
}

function permuteBoardPaths(paths, rnd) {
  const perm = paths.map((_, i) => i);
  for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  return perm.map(i => paths[i]);
}

function signatureVsIso(items, label) {
  const sigGroups = new Map();
  items.forEach((it, i) => { if (!sigGroups.has(it.sig)) sigGroups.set(it.sig, []); sigGroups.get(it.sig).push(i); });
  let samePairs = 0, falsePairs = 0, sigsWithFalse = 0;
  const falseExamples = [];
  for (const [sig, g] of sigGroups) {
    if (g.length < 2) continue;
    samePairs += pairs(g.length);
    const byCls = new Map();
    for (const i of g) byCls.set(items[i].dagClass, (byCls.get(items[i].dagClass) || 0) + 1);
    const isoPairs = [...byCls.values()].reduce((s, m) => s + pairs(m), 0);
    if (isoPairs < pairs(g.length)) {
      sigsWithFalse++; falsePairs += pairs(g.length) - isoPairs;
      if (falseExamples.length < 12) falseExamples.push({ signature: sig, members: g.map(label), isoClassesInGroup: byCls.size });
    }
  }
  return { distinctSignatures: sigGroups.size, signatureGroupsWithRepeats: [...sigGroups.values()].filter(g => g.length > 1).length, sameSignaturePairs: samePairs, falseCollisionPairs: falsePairs, signaturesWithFalseCollisions: sigsWithFalse, falseExamples };
}

function isoWithDifferentSig(items, classes, label) {
  let classesWithSeveralSigs = 0, pairsDiffSig = 0;
  const examples = [];
  for (const c of classes) {
    if (c.members.length < 2) continue;
    const bySig = new Map();
    for (const i of c.members) bySig.set(items[i].sig, (bySig.get(items[i].sig) || 0) + 1);
    if (bySig.size > 1) {
      classesWithSeveralSigs++;
      pairsDiffSig += pairs(c.members.length) - [...bySig.values()].reduce((s, m) => s + pairs(m), 0);
      if (examples.length < 5) examples.push(c.members.map(label));
    }
  }
  return { classesWithSeveralSigs, pairsDiffSig, examples };
}

function labSimulation() {
  // game.js 'lab' tab: Studio.runBatchLab({ seed: index + 500, width: 10, height: 10, count: 13, template: 'cascade', batch: 6 })
  const t0 = performance.now();
  const indices = QUICK ? 60 : 1000, batch = 6, template = 'cascade';
  const cfg = { width: 10, height: 10, count: 13, template, mask: 'rectangle' };
  const bySeed = new Map(), items = [];
  for (let s = 500; s < 500 + indices + batch - 1; s++) {
    const trace = {};
    const b = G.generateBoard(s, cfg, trace);
    if (!b) { bySeed.set(s, null); continue; }
    const q = D.scoreQuality(b, template, null);
    const familyMatch = q.personality.primary.toLowerCase() === template || q.personality.traits.some(t => t.toLowerCase() === template) ? 1 : 0.25;
    const dag = dagFromBoard(b);
    const it = { seed: s, sub: q.subscores, familyMatch, sig: q.dna.structuralSignature, dag, wl: wl(dag), personality: q.personality.primary, depth: q.dna.depth, cleanupRatio: Number(q.dna.endgame.cleanupRatio.toFixed(2)), pacing: Number(q.pacing.pacingScore.toFixed(2)) };
    bySeed.set(s, it); items.push(it);
  }
  const genMs = performance.now() - t0;
  const iso = isoClasses(items);
  const quality = (sub, fam, nov) => Number(Math.max(0, Math.min(1,
    0.28 * sub.complexity + 0.22 * sub.unlockAndEndgamePacing + 0.20 * sub.spacingAndTouch + 0.14 * sub.visualClarity + 0.08 * nov + 0.08 * fam)).toFixed(4));
  function simulate(index, keyOf) {
    const seen = new Set(), accepted = [];
    for (let i = 0; i < batch; i++) {
      const it = bySeed.get(index + 500 + i);
      if (!it) continue;
      const nov = Number((seen.has(keyOf(it)) ? 0.15 : 1).toFixed(4));
      seen.add(keyOf(it));
      accepted.push({ seed: it.seed, quality: Number(quality(it.sub, it.familyMatch, nov).toFixed(3)), personality: it.personality, depth: it.depth });
    }
    accepted.sort((a, b) => b.quality - a.quality);
    return { accepted, uniqueStructures: seen.size };
  }
  // Fidelity: the simulation (signature novelty) must reproduce the real Studio.runBatchLab output.
  const fidelityIdx = QUICK ? [0, 7] : [0, 1, 37, 250, 500, 998, 999];
  let fidelityMismatch = 0;
  const fidelity = fidelityIdx.map(index => {
    const real = Studio.runBatchLab({ seed: index + 500, width: 10, height: 10, count: 13, template, batch });
    const sim = simulate(index, it => it.sig);
    const same = real.uniqueStructures === sim.uniqueStructures && real.accepted.length === sim.accepted.length &&
      real.accepted.every((a, j) => a.seed === sim.accepted[j].seed && a.quality === sim.accepted[j].quality);
    if (!same) fidelityMismatch++;
    return { index, same, realUnique: real.uniqueStructures, simUnique: sim.uniqueStructures };
  });
  let uniqueDiffers = 0, top4Differs = 0, top4QDiffers = 0, windowsWithSigCollision = 0, windowsWithIsoRepeat = 0;
  const examples = [];
  for (let index = 0; index < indices; index++) {
    const a = simulate(index, it => it.sig), b = simulate(index, it => 'c' + it.dagClass);
    if (a.uniqueStructures < a.accepted.length) windowsWithSigCollision++;
    if (b.uniqueStructures < b.accepted.length) windowsWithIsoRepeat++;
    const show = r => r.accepted.slice(0, 4).map(x => 'Seed ' + x.seed + ' · ' + x.personality + ' · Depth ' + x.depth + ' · Q=' + x.quality).join(' / ');
    const d1 = a.uniqueStructures !== b.uniqueStructures;
    const d2 = a.accepted.slice(0, 4).map(x => x.seed).join() !== b.accepted.slice(0, 4).map(x => x.seed).join();
    const d3 = show(a) !== show(b);
    if (d1) uniqueDiffers++;
    if (d2) top4Differs++;
    if (d3) top4QDiffers++;
    if ((d1 || d3) && examples.length < 8) examples.push({ index, signatureUnique: a.uniqueStructures, isoUnique: b.uniqueStructures, signatureShown: show(a), isoShown: show(b) });
  }
  const label = i => ({ seed: items[i].seed });
  const sameWindowSigPairs = [];
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length && items[b].seed - items[a].seed < batch; b++)
    if (items[a].sig === items[b].sig) sameWindowSigPairs.push({ seeds: [items[a].seed, items[b].seed], dagIsomorphic: items[a].dagClass === items[b].dagClass });
  return {
    indicesSimulated: indices, seeds: [500, 500 + indices + batch - 2], boardsGenerated: items.length, generatorNull: [...bySeed.values()].filter(v => !v).length,
    fidelityChecks: fidelity, fidelityMismatch, sameWindowSigPairs,
    isoClasses: iso.classes.length, wlBuckets: iso.wlBuckets, wlBucketsWithSeveralIsoClasses: iso.wlBucketsWithSeveralIsoClasses,
    isoChecks: iso.isoChecks, isoBudgetExceeded: iso.budgetExceeded, isoVerifyFail: iso.verifyFail,
    signatureVsIso: signatureVsIso(items, label),
    isoWithDifferentSignature: isoWithDifferentSig(items, iso.classes, label),
    windows: { withSignatureRepeat: windowsWithSigCollision, withIsoRepeat: windowsWithIsoRepeat, uniqueStructuresDiffers: uniqueDiffers, top4SeedOrderDiffers: top4Differs, top4DisplayedTextDiffers: top4QDiffers },
    examples,
    genMs: Number(genMs.toFixed(1)), ms: Number((performance.now() - t0).toFixed(1))
  };
}

function part2() {
  const t0 = performance.now();
  const items = LEVELS.map((L, i) => {
    const board = E.compile(L.n, L.paths);
    const dag = dagFromBoard(board);
    const hasse = hasseOf(dag);
    return { index: i, id: L.id, n: L.n, board, dag, wl: wl(dag), hasse, hasseWl: hasse ? wl(hasse) : null, sig: D.extract(board).structuralSignature };
  });
  const label = i => ({ index: i, id: LEVELS[i].id, arrows: items[i].dag.k });
  const iso = isoClasses(items);
  const hasseItems = items.filter(it => it.hasse);
  const isoH = isoClasses(hasseItems, 'hasse', 'hasseWl');
  // Invariance self-tests: random arrow relabelling must keep WL hash, signature and be found isomorphic;
  // D4 transforms (rot90cw, mirrorX) must keep the signature (they preserve the blocker relation exactly).
  const rnd = splitmix32(0xA04E);
  let relabelChecks = 0, relabelWlDiff = 0, relabelSigDiff = 0, relabelIsoFail = 0, d4SigChecks = 0, d4SigDiff = 0;
  const step = QUICK ? 50 : 1;
  for (let i = 0; i < items.length; i += step) {
    const L = LEVELS[i], it = items[i];
    const b2 = E.compile(L.n, permuteBoardPaths(L.paths, rnd));
    const d2 = dagFromBoard(b2), w2 = wl(d2);
    relabelChecks++;
    if (w2.hash !== it.wl.hash) relabelWlDiff++;
    if (D.extract(b2).structuralSignature !== it.sig) relabelSigDiff++;
    const r = isomorphic(it.dag, it.wl.col, d2, w2.col);
    if (!r.iso || !r.verified) relabelIsoFail++;
    for (const g of [D4[1], D4[4]]) {
      d4SigChecks++;
      if (D.extract(E.compile(L.n, mapPaths(g, L.n, L.paths))).structuralSignature !== it.sig) d4SigDiff++;
    }
  }
  const nonSingleton = iso.classes.filter(c => c.members.length > 1).map(c => c.members.map(label));
  const nonSingletonH = isoH.classes.filter(c => c.members.length > 1);
  const wlRounds = items.map(it => it.wl.rounds);
  const wlDiscrete = items.filter(it => it.wl.classes === it.dag.k).length;
  const res = {
    levels: items.length,
    relation: 'edge b -> i iff b in engine.compile(...).blockers[i] (every arrow on i\'s exit ray, not only the first)',
    blockerDag: {
      isoClasses: iso.classes.length, wlBuckets: iso.wlBuckets, wlBucketsWithSeveralIsoClasses: iso.wlBucketsWithSeveralIsoClasses,
      isoChecks: iso.isoChecks, isoPositive: iso.isoPositive, isoBudgetExceeded: iso.budgetExceeded, isoVerifyFail: iso.verifyFail, maxBacktrackSteps: iso.maxSteps,
      wlMaxRounds: Math.max(...wlRounds), wlDiscretePartitionLevels: wlDiscrete,
      levelsInNonSingletonClasses: nonSingleton.reduce((s, c) => s + c.length, 0), nonSingletonClasses: nonSingleton
    },
    hasseDiagram: {
      levelsAcyclic: hasseItems.length, isoClasses: isoH.classes.length, wlBucketsWithSeveralIsoClasses: isoH.wlBucketsWithSeveralIsoClasses,
      isoBudgetExceeded: isoH.budgetExceeded, isoVerifyFail: isoH.verifyFail,
      nonSingletonClasses: nonSingletonH.map(c => c.members.map(j => ({ index: hasseItems[j].index, id: hasseItems[j].id }))),
      redundantBlockerEdgesTotal: items.reduce((s, it) => s + it.dag.out.reduce((a, v) => a + v.length, 0) - (it.hasse ? it.hasse.edges : 0), 0),
      blockerEdgesTotal: items.reduce((s, it) => s + it.dag.out.reduce((a, v) => a + v.length, 0), 0)
    },
    signatureVsIso: signatureVsIso(items, label),
    isoWithDifferentSignature: isoWithDifferentSig(items, iso.classes, label),
    invarianceSelfTests: { relabelChecks, relabelWlDiff, relabelSigDiff, relabelIsoFail, d4SigChecks, d4SigDiff },
    ms: 0
  };
  res.ms = Number((performance.now() - t0).toFixed(1));
  res.studioLab = labSimulation();
  return res;
}

// ---------------------------------------------------------------------------------------------
// Part 3 — rules-2 automorphisms and symmetry-reduced search
// ---------------------------------------------------------------------------------------------
function specAutomorphisms(spec) {
  const n = spec.n, P = spec.paths, A = P.length;
  const byKey = new Map(P.map((p, i) => [p.join('.'), i]));
  const sortedSet = xs => xs.slice().sort().join(';');
  const rotating = spec.rotating || [], reversible = spec.reversible || [];
  const out = [];
  for (const g of D4) {
    const pi = new Array(A);
    let ok = true;
    for (let i = 0; i < A && ok; i++) {
      const j = byKey.get(P[i].map(c => mapCell(g, n, c)).join('.'));
      if (j === undefined) ok = false; else pi[i] = j;
    }
    if (!ok) continue;
    const m = c => mapCell(g, n, c);
    const checks = [
      [rotating.map(String), rotating.map(i => String(pi[i]))],
      [reversible.map(String), reversible.map(i => String(pi[i]))],
      [(spec.locks || []).map(([a, k]) => a + '>' + k), (spec.locks || []).map(([a, k]) => pi[a] + '>' + pi[k])],
      [(spec.links || []).map(gr => gr.slice().sort(num).join(',')), (spec.links || []).map(gr => gr.map(i => pi[i]).sort(num).join(','))],
      [(spec.portals || []).map(([a, b]) => [a, b].sort(num).join('-')), (spec.portals || []).map(([a, b]) => [m(a), m(b)].sort(num).join('-'))],
      [(spec.gates || []).map(([c, k]) => c + '@' + k), (spec.gates || []).map(([c, k]) => m(c) + '@' + pi[k])],
      [(spec.mask || []).map(String), (spec.mask || []).map(c => String(m(c)))]
    ];
    if (checks.every(([a, b]) => sortedSet(a) === sortedSet(b))) out.push({ name: g.name, reflect: g.reflect, pi, moveSafe: !(g.reflect && rotating.length) });
  }
  return out;
}

const stateKey = s => s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');
function mapProdState(s, aut, A) {
  let live = 0;
  const turns = new Array(A), reversed = new Array(A);
  for (let i = 0; i < A; i++) {
    const j = aut.pi[i];
    if (s.live & (1 << i)) live |= 1 << j;
    turns[j] = aut.reflect ? (4 - s.turns[i]) % 4 : s.turns[i];
    reversed[j] = Boolean(s.reversed && s.reversed[i]);
  }
  return { live, turns, reversed };
}
const ACTIONS = ['escape', 'rotate', 'reverse'];
function prodSuccessors(puzzle, s) {
  const out = [];
  if (!s.live) return out;
  for (let id = 0; id < puzzle.count; id++) for (const type of ACTIONS) {
    const ns = puzzle.step(s, { type, id });
    if (ns) out.push({ type, id, s: ns });
  }
  return out;
}
function enumerateProd(puzzle, cap = 400000) {
  const states = new Map([[stateKey(puzzle.initial), puzzle.initial]]), q = [puzzle.initial];
  let truncated = false, solvable = false;
  for (let i = 0; i < q.length; i++) {
    if (!q[i].live) solvable = true;
    for (const e of prodSuccessors(puzzle, q[i])) {
      const k = stateKey(e.s);
      if (!states.has(k)) { if (states.size >= cap) { truncated = true; continue; } states.set(k, e.s); q.push(e.s); }
    }
  }
  return { states, truncated, solvable };
}
// Checks that aut maps the production move graph onto itself: succ(g s) == g succ(s) as labelled key sets.
function verifyAutProd(puzzle, states, aut) {
  let bad = 0;
  for (const s of states.values()) {
    const gs = mapProdState(s, aut, puzzle.count);
    const want = new Set(prodSuccessors(puzzle, s).map(e => e.type + '>' + stateKey(mapProdState(e.s, aut, puzzle.count))));
    const got = new Set(prodSuccessors(puzzle, gs).map(e => e.type + '>' + stateKey(e.s)));
    if (want.size !== got.size || [...want].some(x => !got.has(x))) bad++;
  }
  return bad;
}
// Same check on the independent R002-02 reference model (boolean live arrays, turns, rev).
function verifyAutRef(spec, aut, cap = 200000) {
  const ref = referenceModel(spec), A = ref.A;
  const mapRef = s => {
    const live = new Array(A), turns = new Array(A), rev = new Array(A);
    for (let i = 0; i < A; i++) { const j = aut.pi[i]; live[j] = s.live[i]; turns[j] = aut.reflect ? (4 - s.turns[i]) % 4 : s.turns[i]; rev[j] = s.rev[i]; }
    return { live, turns, rev };
  };
  const seen = new Map([[ref.canon(ref.initial), ref.initial]]), q = [ref.initial];
  let bad = 0;
  for (let i = 0; i < q.length && seen.size < cap; i++) {
    const s = q[i], succ = ref.successors(s);
    const want = new Set(succ.map(e => e.type + '>' + ref.canon(mapRef(e.s))));
    const got = new Set(ref.successors(mapRef(s)).map(e => e.type + '>' + ref.canon(e.s)));
    if (want.size !== got.size || [...want].some(x => !got.has(x))) bad++;
    for (const e of succ) { const k = ref.canon(e.s); if (!seen.has(k)) { seen.set(k, e.s); q.push(e.s); } }
  }
  return { refStates: seen.size, bad };
}

// Production solveAStar (mechanics.js) copied line-for-line, with the closed-set key replaced by an orbit key.
function solveAStarSym(puzzle, auts, limit = 400000) {
  const keyOf = auts.length <= 1 ? stateKey : s => {
    let best = null;
    for (const a of auts) { const k = stateKey(mapProdState(s, a, puzzle.count)); if (best === null || k < best) best = k; }
    return best;
  };
  const reps = [], seenRep = new Set();
  for (let i = 0; i < puzzle.count; i++) { const r = Math.min(...puzzle.group[i]); if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); } }
  const heuristic = s => {
    if (!s.live) return 0;
    let groups = 0, anyEscape = false;
    for (const r of reps) if (s.live & (1 << r)) {
      groups++;
      if (!anyEscape && puzzle.group[r].every(m => puzzle.clear(s, m, puzzle.group[r]))) anyEscape = true;
    }
    return groups + (anyEscape ? 0 : 1);
  };
  const nodes = [{ state: puzzle.initial, g: 0, f: heuristic(puzzle.initial), parent: -1, action: null }];
  const bestG = new Map([[keyOf(puzzle.initial), 0]]);
  const heap = [0];
  const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g);
  const push = v => { let i = heap.length; heap.push(v); while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0; const len = heap.length;
      for (;;) { const l = 2 * i + 1, r = l + 1; let b = i; if (l < len && less(heap[l], heap[b])) b = l; if (r < len && less(heap[r], heap[b])) b = r; if (b === i) break; [heap[i], heap[b]] = [heap[b], heap[i]]; i = b; }
    }
    return top;
  };
  while (heap.length) {
    const idx = pop(), cur = nodes[idx];
    if (cur.g > bestG.get(keyOf(cur.state))) continue;
    if (!cur.state.live) {
      const actions = [];
      for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
      actions.reverse();
      const end = actions.reduce((s, a) => s && puzzle.step(s, a), puzzle.initial);
      return { status: 'solved', actions, visited: bestG.size, replayOk: Boolean(end) && !end.live };
    }
    for (let id = 0; id < puzzle.count; id++) {
      if (!(cur.state.live & (1 << id))) continue;
      const rep = Math.min(...puzzle.group[id]);
      for (const type of ACTIONS) {
        if (type === 'escape' && id !== rep) continue;
        const action = { type, id }, next = puzzle.step(cur.state, action);
        if (!next) continue;
        const k = keyOf(next), ng = cur.g + 1;
        if (ng < (bestG.get(k) ?? Infinity)) {
          if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
          bestG.set(k, ng);
          const ni = nodes.length;
          nodes.push({ state: next, g: ng, f: ng + heuristic(next), parent: idx, action });
          push(ni);
        }
      }
    }
  }
  return { status: 'deadlock', visited: bestG.size };
}

function analyseSpec(spec, opts = {}) {
  let puzzle;
  try { puzzle = M.compile(spec); } catch (e) { return { compileError: String(e.message) }; }
  const auts = specAutomorphisms(spec), safe = auts.filter(a => a.moveSafe);
  const r = { arrows: puzzle.count, n: spec.n, geomGroup: auts.map(a => a.name), moveGroup: safe.map(a => a.name) };
  const full = opts.full || safe.length > 1;
  let t = performance.now();
  const prodA = M.solveAStar(puzzle, 400000);
  r.prodAStarMs = performance.now() - t;
  r.prodAStar = { status: prodA.status, len: prodA.actions ? prodA.actions.length : null, visited: prodA.visited };
  if (!full && !opts.enumerate) return r;
  const en = enumerateProd(puzzle);
  r.states = en.states.size; r.truncated = en.truncated; r.solvable = en.solvable;
  const orbitKeys = new Set();
  for (const s of en.states.values()) {
    let best = null;
    for (const a of safe) { const k = stateKey(mapProdState(s, a, puzzle.count)); if (best === null || k < best) best = k; }
    orbitKeys.add(best);
  }
  r.orbits = orbitKeys.size;
  if (!full) return r;
  r.autViolationsProd = Object.fromEntries(auts.map(a => [a.name, verifyAutProd(puzzle, en.states, a)]));
  r.autViolationsRef = Object.fromEntries(auts.map(a => [a.name, verifyAutRef(spec, a).bad]));
  t = performance.now();
  const symA = solveAStarSym(puzzle, safe);
  r.symAStarMs = performance.now() - t;
  r.symAStar = { status: symA.status, len: symA.actions ? symA.actions.length : null, visited: symA.visited, replayOk: symA.replayOk };
  // Same copied A* with the identity only: isolates canonicalisation cost from copy-vs-production code differences.
  t = performance.now();
  const idA = solveAStarSym(puzzle, safe.slice(0, 1));
  r.copyAStarMs = performance.now() - t;
  r.copyAStar = { status: idA.status, len: idA.actions ? idA.actions.length : null, visited: idA.visited };
  return r;
}

// Build a spec that is invariant under g by pairing each kept arrow with its image (base must be compile-valid-ish).
function symmetrize(base, g) {
  const n = base.n, used = new Set(), paths = [], img = new Map();
  const m = c => mapCell(g, n, c);
  base.paths.forEach((p, i) => {
    const q = p.map(m), pc = new Set(p);
    if (q.some(c => pc.has(c)) || p.some(c => used.has(c)) || q.some(c => used.has(c))) return;
    p.forEach(c => used.add(c)); q.forEach(c => used.add(c));
    img.set(i, [paths.length, paths.length + 1]); paths.push(p.slice(), q);
  });
  if (paths.length < 2) return null;
  const spec = { rules: 2, n, paths };
  const both = ids => [...new Set((ids || []).filter(i => img.has(i)).flatMap(i => img.get(i)))];
  if (base.rotating && !g.reflect) { const r = both(base.rotating); if (r.length) spec.rotating = r; }
  if (base.reversible) { const r = both(base.reversible); if (r.length) spec.reversible = r; }
  const locks = [];
  for (const [a, k] of base.locks || []) if (img.has(a) && img.has(k) && a !== k) { locks.push([img.get(a)[0], img.get(k)[0]], [img.get(a)[1], img.get(k)[1]]); }
  if (locks.length) spec.locks = locks;
  const links = [];
  for (const gr of base.links || []) if (gr.every(i => img.has(i)) && new Set(gr).size === gr.length) { links.push(gr.map(i => img.get(i)[0]), gr.map(i => img.get(i)[1])); }
  if (links.length) spec.links = links;
  const portals = [];
  for (const [a, b] of base.portals || []) {
    const ga = m(a), gb = m(b), cells = new Set([a, b, ga, gb]);
    if ([...cells].some(c => used.has(c))) continue;
    if (cells.size === 4) { portals.push([a, b], [ga, gb]); cells.forEach(c => used.add(c)); }
    else if (cells.size === 2 && ga === b) { portals.push([a, b]); cells.forEach(c => used.add(c)); }
  }
  if (portals.length) spec.portals = portals;
  const gates = [];
  for (const [c, k] of base.gates || []) {
    const gc = m(c);
    if (!img.has(k) || gc === c || used.has(c) || used.has(gc)) continue;
    gates.push([c, img.get(k)[0]], [gc, img.get(k)[1]]); used.add(c); used.add(gc);
  }
  if (gates.length) spec.gates = gates;
  return spec;
}

function aggregate(rows) {
  const ok = rows.filter(r => !r.compileError);
  const nontriv = ok.filter(r => r.moveGroup.length > 1);
  const sum = (xs, f) => xs.reduce((s, r) => s + (f(r) || 0), 0);
  const withStates = ok.filter(r => r.states !== undefined);
  const groupHist = {};
  for (const r of ok) { const k = r.moveGroup.length + (r.geomGroup.length !== r.moveGroup.length ? '(geom' + r.geomGroup.length + ')' : ''); groupHist[k] = (groupHist[k] || 0) + 1; }
  const prodVisitedAll = sum(ok, r => r.prodAStar.visited);
  const prodVisitedNontriv = sum(nontriv, r => r.prodAStar.visited);
  const symVisitedNontriv = sum(nontriv, r => r.symAStar && r.symAStar.visited);
  return {
    specs: rows.length, compiled: ok.length, compileErrors: rows.length - ok.length,
    moveGroupSizeHistogram: groupHist,
    nontrivialMoveGroup: nontriv.length,
    nontrivialFraction: Number((nontriv.length / Math.max(1, ok.length)).toFixed(5)),
    reflectionsDroppedForRotatingArrows: ok.filter(r => r.geomGroup.length !== r.moveGroup.length).length,
    exhaustive: withStates.length ? {
      specsEnumerated: withStates.length, truncated: withStates.filter(r => r.truncated).length,
      states: sum(withStates, r => r.states), orbits: sum(withStates, r => r.orbits),
      saving: Number((1 - sum(withStates, r => r.orbits) / Math.max(1, sum(withStates, r => r.states))).toFixed(5))
    } : null,
    aStar: {
      prodVisitedAll, prodVisitedNontrivial: prodVisitedNontriv, symVisitedNontrivial: symVisitedNontriv,
      savedVisited: prodVisitedNontriv - symVisitedNontriv,
      savingOverAll: Number(((prodVisitedNontriv - symVisitedNontriv) / Math.max(1, prodVisitedAll)).toFixed(5)),
      savingOnNontrivial: Number(((prodVisitedNontriv - symVisitedNontriv) / Math.max(1, prodVisitedNontriv)).toFixed(5)),
      prodMsNontrivial: Number(sum(nontriv, r => r.prodAStarMs).toFixed(1)), symMsNontrivial: Number(sum(nontriv, r => r.symAStarMs).toFixed(1)),
      prodMsAll: Number(sum(ok, r => r.prodAStarMs).toFixed(1)),
      copyIdentityMsNontrivial: Number(sum(nontriv, r => r.copyAStarMs).toFixed(1)),
      copyIdentityVisitedMismatch: nontriv.filter(r => r.copyAStar && (r.copyAStar.visited !== r.prodAStar.visited || r.copyAStar.len !== r.prodAStar.len)).length,
      lenMismatch: nontriv.filter(r => r.symAStar && r.symAStar.len !== r.prodAStar.len).length,
      statusMismatch: nontriv.filter(r => r.symAStar && r.symAStar.status !== r.prodAStar.status).length,
      replayFail: nontriv.filter(r => r.symAStar && r.symAStar.status === 'solved' && !r.symAStar.replayOk).length
    },
    autViolations: {
      prodMoveSafe: sum(nontriv, r => r.moveGroup.reduce((s, g) => s + r.autViolationsProd[g], 0)),
      refMoveSafe: sum(nontriv, r => r.moveGroup.reduce((s, g) => s + r.autViolationsRef[g], 0))
    }
  };
}

function part3() {
  const t0 = performance.now();
  const studioLevels = Studio.ADVENTURE_CHAPTERS.filter(ch => ch.rules === 2).flatMap(ch => ch.levels).filter(l => l.rules === 2);
  const studio = studioLevels.map(l => {
    const spec = { rules: 2, n: l.n, paths: l.paths, locks: l.locks, links: l.links, rotating: l.rotating, reversible: l.reversible, portals: l.portals, gates: l.gates, mask: l.mask };
    for (const k of Object.keys(spec)) if (spec[k] === undefined) delete spec[k];
    const r = analyseSpec(spec, { full: true });
    r.name = l.name;
    r.maxSaving = Number((1 - 1 / r.moveGroup.length).toFixed(4));
    r.exhaustiveSaving = Number((1 - r.orbits / r.states).toFixed(4));
    delete r.prodAStarMs; delete r.symAStarMs; delete r.copyAStarMs;
    return r;
  });
  const runRandom = (count, seed, minA, spread, sizes) => {
    const rnd = splitmix32(seed), rows = [];
    for (let t = 0; t < count; t++) { const spec = randomSpec(rnd, minA, spread, sizes); if (spec) rows.push(Object.assign(analyseSpec(spec, { enumerate: true }), { trial: t })); }
    return rows;
  };
  const small = runRandom(QUICK ? 300 : 4000, 0xA04E01, 2, 6, [4, 5]);
  const medium = runRandom(QUICK ? 30 : 300, 0xA04E02, 8, 7, [6, 7]);
  const nontrivialExamples = [...small, ...medium].filter(r => !r.compileError && r.moveGroup.length > 1).slice(0, 10)
    .map(r => ({ trial: r.trial, arrows: r.arrows, n: r.n, moveGroup: r.moveGroup, states: r.states, orbits: r.orbits, prodVisited: r.prodAStar.visited, symVisited: r.symAStar.visited }));
  // Positive controls: deliberately symmetric puzzles (rot180 and mirrorX images of random halves).
  const controls = {};
  for (const [gName, seed] of [['rot180', 0xA04E03], ['mirrorX', 0xA04E04]]) {
    const g = D4.find(x => x.name === gName), rnd = splitmix32(seed), rows = [];
    for (let t = 0; t < (QUICK ? 40 : 300); t++) {
      const base = randomSpec(rnd, 2, 3, [5, 6]);
      const spec = base && symmetrize(base, g);
      if (!spec) continue;
      const r = analyseSpec(spec, { enumerate: true });
      if (!r.compileError && !r.moveGroup.includes(gName)) r.controlMissingG = true;
      rows.push(r);
    }
    controls[gName] = Object.assign(aggregate(rows), { controlMissingG: rows.filter(r => r.controlMissingG).length });
  }
  // Negative control: a reflection-symmetric layout with rotating arrows (reflection must NOT be a move automorphism).
  const chiral = (() => {
    const spec = { rules: 2, n: 5, paths: [[5, 6], [9, 8], [20, 21], [24, 23]], rotating: [0, 1] };
    const puzzle = M.compile(spec), auts = specAutomorphisms(spec), en = enumerateProd(puzzle);
    const mx = { name: 'mirrorX', reflect: true, pi: null };
    const byKey = new Map(spec.paths.map((p, i) => [p.join('.'), i]));
    mx.pi = spec.paths.map(p => byKey.get(p.map(c => mapCell(D4[4], 5, c)).join('.')));
    return { spec, geomGroup: auts.map(a => a.name), moveGroup: auts.filter(a => a.moveSafe).map(a => a.name), mirrorXPermutation: mx.pi, states: en.states.size, mirrorXViolationsProd: verifyAutProd(puzzle, en.states, mx), mirrorXViolationsRef: verifyAutRef(spec, mx).bad };
  })();
  return {
    studioRules2Levels: studio.length, studio,
    randomSmall: Object.assign({ generator: 'randomSpec(rnd, 2, 6, [4, 5]) seed 0xA04E01' }, aggregate(small)),
    randomMedium: Object.assign({ generator: 'randomSpec(rnd, 8, 7, [6, 7]) seed 0xA04E02' }, aggregate(medium)),
    nontrivialExamples, controls, chiralNegativeControl: chiral,
    ms: Number((performance.now() - t0).toFixed(1))
  };
}

const t0 = performance.now();
const result = { agent: 'A04E', generatedAt: new Date().toISOString(), node: process.version, quick: QUICK };
result.part1 = part1();
console.log('part1 done', result.part1.ms, 'ms');
result.part2 = part2();
console.log('part2 done', result.part2.ms, 'ms + lab', result.part2.studioLab.ms, 'ms');
result.part3 = part3();
console.log('part3 done', result.part3.ms, 'ms');
result.totalMs = Number((performance.now() - t0).toFixed(1));
const brief = {
  part1: { distinct: result.part1.distinct, invariance: result.part1.blockerRelationInvariance, d4Groups: result.part1.d4DuplicateGroups.length, trGroups: result.part1.d4PlusTranslationDuplicateGroups.length, stab: result.part1.stabiliserSizeHistogram },
  part2: { dag: Object.assign({}, result.part2.blockerDag, { nonSingletonClasses: result.part2.blockerDag.nonSingletonClasses.length }), hasse: { isoClasses: result.part2.hasseDiagram.isoClasses, nonSingleton: result.part2.hasseDiagram.nonSingletonClasses.length }, sig: result.part2.signatureVsIso, inv: result.part2.isoWithDifferentSignature, self: result.part2.invarianceSelfTests, lab: Object.assign({}, result.part2.studioLab, { examples: result.part2.studioLab.examples.length, fidelityChecks: undefined }) },
  part3: { studio: result.part3.studio.map(r => [r.name, r.moveGroup.join('+'), r.states, r.orbits, r.prodAStar.visited, r.symAStar.visited]), small: result.part3.randomSmall, medium: result.part3.randomMedium, controls: result.part3.controls, chiral: result.part3.chiralNegativeControl }
};
console.log(JSON.stringify(brief, null, 1));
console.log('totalMs', result.totalMs);
if (!QUICK) fs.writeFileSync(path.join(__dirname, 'results_r002_04e_canonical.json'), JSON.stringify(result, null, 2));
