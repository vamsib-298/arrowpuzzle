'use strict';
// R002-04J: robust geometric predicates and touch-target correctness (touch.js + its game.js callers).
// Reproduce:
//   node research\r002\r002_04j_touch.cjs                  full run: all 1,000 LEVELS, 4 CSS px grid (assist on), 6 CSS px grid (assist off)
//   node research\r002\r002_04j_touch.cjs --quick          smoke run: every 50th level (20 levels); JSON not written
//   node research\r002\r002_04j_touch.cjs --browser        headless Edge cross-check of the layout/touch model; merges into the JSON
//   node research\r002\r002_04j_touch.cjs --head-clearance can a tap inside one head triangle reach another arrow? merges into the JSON
// Deterministic: every random stream is splitmix32 with a fixed seed. Research only; never imported by production.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '../..');
const ASSETS = path.join(ROOT, 'app/src/main/assets');
const OUT = path.join(__dirname, 'results_r002_04j_touch.json');
const TOUCH_SRC = fs.readFileSync(path.join(ASSETS, 'touch.js'), 'utf8');
const T = require(path.join(ASSETS, 'touch.js'));
const E = require(path.join(ASSETS, 'engine.js'));
const M = require(path.join(ASSETS, 'mechanics.js'));
const { LEVELS, randomSpec, splitmix32 } = require('./r002_02_proof_audit.cjs');

const args = process.argv.slice(2);
const QUICK = args.includes('--quick');
const argNum = (k, d) => { const i = args.indexOf(k); return i >= 0 ? Number(args[i + 1]) : d; };
const LEVEL_IDS = LEVELS.map((_, i) => i).filter(i => !QUICK || i % 50 === 0);
const GRID_STEP_ON = argNum('--grid-step', 4);
const GRID_STEP_OFF = argNum('--grid-step-off', 6);

// ---------------------------------------------------------------------------------------------
// Game geometry replicas (game.js is a browser script, so the formulas are copied and cited)
// ---------------------------------------------------------------------------------------------
const UNIT = 28, PAD = 15;                                                   // game.js:3
const span = n => (n - 1) * UNIT + 2 * PAD;                                  // game.js:494
const point = (n, c) => [PAD + (c % n) * UNIT, PAD + Math.floor(c / n) * UNIT]; // game.js:549
function head(p) {                                                           // game.js:550-554 (verbatim)
  const h = p.at(-1), a = p.at(-2), dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const vx = dx / len, vy = dy / len;
  return [[h[0] - vx * 7 - vy * 5, h[1] - vy * 7 + vx * 5], h, [h[0] - vx * 7 + vy * 5, h[1] - vy * 7 - vx * 5]];
}
function arrowVisualPts(board, state, id) {                                  // game.js:559-574
  let pts = board.arrows[id].map(c => point(board.n, c));
  if (board.rules !== 2) return pts;
  if (state.reversed && state.reversed[id]) pts = pts.slice().reverse();
  const turns = (state.turns && state.turns[id]) || 0;
  if (turns) {
    const h = pts.at(-1), p = pts.at(-2);
    let dx = h[0] - p[0], dy = h[1] - p[1];
    for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
    pts = [...pts, [h[0] + dx * 0.25, h[1] + dy * 0.25]];
  }
  return pts;
}
function buildGameIndex(board, state) {                                      // game.js:1568-1583 getTouchIndex
  const specs = [];
  for (let i = 0; i < board.arrows.length; i++) {
    if (!state.live[i]) continue;
    const pts = arrowVisualPts(board, state, i);
    specs.push({ id: i, lines: [pts], headTri: head(pts) });
  }
  return T.buildIndex(specs, { pad: PAD, gap: UNIT });
}
function tolerances(scale, assist) {                                         // game.js:1585-1593 resolveTouch
  const cellCss = UNIT * scale;
  const tolCss = assist ? Math.max(12.5, Math.min(18, cellCss * 0.62)) : Math.max(8.5, Math.min(11, cellCss * 0.45));
  const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));
  return { cellCss, tolCss, gapCss, tol: tolCss / scale, gap: gapCss / scale };
}

// Phone layout model. style.css:1 `*{box-sizing:border-box}`, :16 `main{width:min(100%,540px)}`, :22 `main{padding:12px 14px 18px}`,
// :32 `#stage{border:1px solid}`, :33 `#board{width:100%;height:min(51svh,480px);min-height:200px}`; index.html:30 square viewBox,
// default preserveAspectRatio (xMidYMid meet) => CSS px per SVG user unit = min(boardW, boardH) * cam.z / span(n).
const VIEW = { width: 412, height: 915, dpr: 2.625 };
const BOARD_W = Math.min(VIEW.width, 540) - 2 * 14 - 2 * 1;
const BOARD_H = Math.max(200, Math.min(0.51 * VIEW.height, 480));
const BOX = Math.min(BOARD_W, BOARD_H);
const BOARD_LEFT = (VIEW.width - Math.min(VIEW.width, 540)) / 2 + 14 + 1;
const scaleFor = (n, z = 1) => BOX * z / span(n);

// ---------------------------------------------------------------------------------------------
// Predicates: legacy (pre-R002-04J) float, guarded float, filtered float, exact (BigInt rationals)
// ---------------------------------------------------------------------------------------------
function legacyPointInTriangle(px, py, a, b, c) {                             // touch.js:9-16 at c7cf9c8 (verbatim)
  const d1 = (px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1]);
  const d2 = (px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1]);
  const d3 = (px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1]);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}
function decide(s1, s2, s3, guard) {
  const hasNeg = s1 < 0 || s2 < 0 || s3 < 0, hasPos = s1 > 0 || s2 > 0 || s3 > 0;
  if (guard && !hasNeg && !hasPos) return false;
  return !(hasNeg && hasPos);
}
const guardedPointInTriangle = (px, py, a, b, c) => decide(
  Math.sign((px - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (py - b[1])),
  Math.sign((px - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (py - c[1])),
  Math.sign((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])), true);

// O(p; u, w) = (px - wx) * (uy - wy) - (ux - wx) * (py - wy); touch.js uses d1 = O(p;a,b), d2 = O(p;b,c), d3 = O(p;c,a).
// This is Shewchuk's orient2d(pa=p, pb=u, pc=w) with the identical operation order, so its stage-A error bound applies.
const EPS = 2 ** -53;
const CCW_ERRBOUND_A = (3 + 16 * EPS) * EPS;                                 // predicates.c:671
function filteredOrient(px, py, ux, uy, wx, wy) {
  const l = (px - wx) * (uy - wy), r = (ux - wx) * (py - wy), det = l - r;
  let sum;
  if (l > 0) { if (r <= 0) return { det, certain: true }; sum = l + r; }
  else if (l < 0) { if (r >= 0) return { det, certain: true }; sum = -l - r; }
  else return { det, certain: true };
  const bound = CCW_ERRBOUND_A * sum;
  return { det, certain: det >= bound || -det >= bound };
}
const dv = new DataView(new ArrayBuffer(8));
function decompose(x) { // x = m * 2^e exactly
  if (!Number.isFinite(x)) throw Error('non-finite coordinate');
  if (x === 0) return null;
  dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4), expBits = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo), e;
  if (expBits === 0) e = -1074; else { mant |= 1n << 52n; e = expBits - 1075; }
  return { m: (hi >>> 31) ? -mant : mant, e };
}
function exactOrientSign(px, py, ux, uy, wx, wy) {
  const parts = [px, py, ux, uy, wx, wy].map(decompose);
  let emin = Infinity;
  for (const q of parts) if (q && q.e < emin) emin = q.e;
  const [P0, P1, U0, U1, W0, W1] = parts.map(q => (q ? q.m << BigInt(q.e - emin) : 0n));
  const d = (P0 - W0) * (U1 - W1) - (U0 - W0) * (P1 - W1);
  return d > 0n ? 1 : d < 0n ? -1 : 0;
}
const exactSigns = (px, py, a, b, c) => [
  exactOrientSign(px, py, a[0], a[1], b[0], b[1]),
  exactOrientSign(px, py, b[0], b[1], c[0], c[1]),
  exactOrientSign(px, py, c[0], c[1], a[0], a[1])];

// Which semantics does the production touch.js have right now? (legacy: all-zero => inside; guarded: all-zero => not inside)
const PROD_TRI_DEGENERATE = T.arrowHeadTriangle([43, 15], [43, 15], 7, 5);
const PROD_GUARD = T.triangleDistance(1000, -1000, ...PROD_TRI_DEGENERATE) !== 0;

// Build a sandboxed copy of production touch.js with pointInTriangle swapped and an observation hook in pickIndexed.
const PIT_RE = /function pointInTriangle\(px, py, a, b, c\) \{[\s\S]*?\r?\n {2}\}\r?\n/;
const PROD_PIT_SRC = (TOUCH_SRC.match(PIT_RE) || [''])[0].replace(/\r/g, '');
function touchVariant(pit, hook = null) {
  assert.ok(PIT_RE.test(TOUCH_SRC), 'pointInTriangle located in touch.js');
  let src = TOUCH_SRC.replace(PIT_RE, 'function pointInTriangle(px, py, a, b, c) { return __pit(px, py, a, b, c); }\n');
  const anchor = 'const top = hits[0];';
  assert.ok(src.includes(anchor), 'pickIndexed anchor located');
  src = src.replace(anchor, anchor + ' if (__hook) __hook(hits, tolerance, gap);');
  const ctx = { module: { exports: null }, __pit: pit, __hook: hook };
  vm.runInNewContext(src, ctx, { filename: 'touch.variant.js' });
  return ctx.module.exports;
}
const exactPIT = (px, py, a, b, c) => { const s = exactSigns(px, py, a, b, c); return decide(s[0], s[1], s[2], PROD_GUARD); };
const LEGACY = touchVariant(legacyPointInTriangle);
const GUARDED = touchVariant(guardedPointInTriangle);
const EXACT = touchVariant(exactPIT);

// Instrumented float predicate: returns exactly the production decision, audits each orientation with the
// Shewchuk stage-A filter, and resolves uncertain (or 1-in-AUDIT_EVERY certain) orientations exactly.
const AUDIT_EVERY = 997;
const istats = { calls: 0, orientations: 0, uncertainOrientations: 0, exactChecked: 0, signDisagreements: 0,
  decisionDisagreements: 0, allZeroFloat: 0, filterAuditChecked: 0, filterAuditViolations: 0 };
let callMismatch = false;
function instrumentedPIT(px, py, a, b, c) {
  istats.calls++;
  const o = [filteredOrient(px, py, a[0], a[1], b[0], b[1]), filteredOrient(px, py, b[0], b[1], c[0], c[1]),
    filteredOrient(px, py, c[0], c[1], a[0], a[1])];
  const fsg = o.map(v => Math.sign(v.det));
  const decision = decide(fsg[0], fsg[1], fsg[2], PROD_GUARD);
  istats.orientations += 3;
  if (fsg[0] === 0 && fsg[1] === 0 && fsg[2] === 0) istats.allZeroFloat++;
  const uncertain = o.some(v => !v.certain);
  const audit = !uncertain && istats.calls % AUDIT_EVERY === 0;
  if (uncertain || audit) {
    const es = exactSigns(px, py, a, b, c);
    if (uncertain) { istats.uncertainOrientations += o.filter(v => !v.certain).length; istats.exactChecked++; }
    for (let k = 0; k < 3; k++) {
      if (es[k] !== fsg[k]) {
        if (audit) istats.filterAuditViolations++; else istats.signDisagreements++;
      }
    }
    if (audit) istats.filterAuditChecked++;
    if (decide(es[0], es[1], es[2], PROD_GUARD) !== decision) { istats.decisionDisagreements++; callMismatch = true; }
  }
  return decision;
}
let lastHits = null;
const INSTR = touchVariant(instrumentedPIT, hits => { lastHits = hits; });

// Floating-point stepping by k representable doubles (k > 0 towards +Infinity).
const f64 = new Float64Array(1), i64 = new BigInt64Array(f64.buffer);
function stepUlp(x, k) {
  if (!k) return x;
  assert.ok(x !== 0);
  f64[0] = x;
  i64[0] += BigInt(x > 0 ? k : -k);
  return f64[0];
}

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function gitHead() {
  try { return require('node:child_process').execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim(); } catch { return 'unknown'; }
}

// ---------------------------------------------------------------------------------------------
// Section A: contract and scales
// ---------------------------------------------------------------------------------------------
function sectionContract() {
  const perN = {};
  for (let n = 5; n <= 15; n++) {
    const s = scaleFor(n), on = tolerances(s, true), off = tolerances(s, false);
    perN[n] = { spanSvg: span(n), cssPerSvgUnit: +s.toFixed(4), cellCss: +on.cellCss.toFixed(2), cellDevicePx: +(on.cellCss * VIEW.dpr).toFixed(1),
      assistOn: { tolCss: +on.tolCss.toFixed(2), gapCss: +on.gapCss.toFixed(2), tolSvg: +on.tol.toFixed(3), gapSvg: +on.gap.toFixed(3) },
      assistOff: { tolCss: +off.tolCss.toFixed(2), gapCss: +off.gapCss.toFixed(2), tolSvg: +off.tol.toFixed(3), gapSvg: +off.gap.toFixed(3) },
      headTriangleCss: { lengthAlongArrow: +(7 * s).toFixed(2), width: +(10 * s).toFixed(2) } };
  }
  return {
    coordinateUnits: 'SVG user units of #board viewBox (1 cell = unit = 28 units, pad = 15). Tolerance and gap are passed in SVG units (CSS px / scale); distanceCss/marginCss outputs are CSS px (raw * scale).',
    viewport: VIEW, boardCssWidth: BOARD_W, boardCssHeight: BOARD_H, squareDrawingBoxCss: BOX, boardLeftCss: BOARD_LEFT,
    headTriangleSvg: 'tip at head point, base 7 units behind it, half-width 5 units (game.js:550-554 head())',
    perN
  };
}

// ---------------------------------------------------------------------------------------------
// Section B: degenerate input and reachability
// ---------------------------------------------------------------------------------------------
function demoDegenerate(Tv) {
  const tri = Tv.arrowHeadTriangle([43, 15], [43, 15], 7, 5);
  const idx = Tv.buildIndex([{ id: 20, lines: [[[15, 15], [71, 15], [71, 15]]] }, { id: 21, lines: [[[15, 43], [71, 43]]] }], { pad: 15, gap: 28 });
  const pick = Tv.pickIndexed(40, 30, idx, 16, 4, { scale: 1 });
  return {
    triangle: tri,
    distanceFrom_1000_m1000: Tv.triangleDistance(1000, -1000, ...tri),
    distanceFrom_43_15: Tv.triangleDistance(43, 15, ...tri),
    collinearTriangleDistanceFrom_30_0: Tv.triangleDistance(30, 0, [0, 0], [10, 0], [20, 0]),
    pickAt_40_30: { id: pick.id, distanceCss: pick.distanceCss, candidates: pick.candidates }
  };
}
function sectionDegenerate() {
  const rejects = {};
  for (const [label, n, paths] of [['length1', 5, [[0]]], ['repeatedCell', 5, [[0, 0]]], ['repeatedTail', 5, [[0, 1, 1]]],
    ['nonAdjacent', 5, [[0, 2]]], ['rowWrap', 5, [[4, 5]]]]) {
    try { E.compile(n, paths); rejects[label] = 'ACCEPTED'; } catch (e) { rejects[label] = 'throws: ' + e.message; }
  }
  // Rules-1: every shipped level, all arrows.
  let r1Arrows = 0, r1Min = Infinity, r1Zero = 0;
  for (const lvl of LEVELS) {
    const board = E.compile(lvl.n, lvl.paths), state = { live: board.arrows.map(() => true) };
    for (let id = 0; id < board.arrows.length; id++) {
      const pts = arrowVisualPts(board, state, id), h = pts.at(-1), a = pts.at(-2), L = Math.hypot(h[0] - a[0], h[1] - a[1]);
      r1Arrows++; r1Min = Math.min(r1Min, L); if (L === 0) r1Zero++;
      const tri = head(pts), area2 = (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1]);
      if (area2 === 0) r1Zero++;
    }
  }
  // Rules-2: Studio adventure specs + 3,000 random specs; every (reversed, turns) combination the mechanics allow.
  const Studio = require(path.join(ASSETS, 'studio.js'));
  const specs = Studio.ADVENTURE_CHAPTERS.flatMap(ch => ch.levels).filter(l => l.rules === 2);
  const studioCount = specs.length;
  const rnd = splitmix32(0x04a1);
  for (let i = 0; i < 3000; i++) { const s = randomSpec(rnd, 2, 6, [4, 5, 6]); if (s) specs.push(s); }
  let r2Specs = 0, r2Rejected = 0, r2Configs = 0, r2Min = Infinity, r2Zero = 0, r2MinTri = Infinity;
  for (const spec of specs) {
    let mech;
    try { mech = M.compile(spec); } catch { r2Rejected++; continue; }
    r2Specs++;
    const board = { rules: 2, n: spec.n, arrows: mech.board.arrows };
    const count = board.arrows.length;
    for (let id = 0; id < count; id++) {
      const revs = (spec.reversible || []).includes(id) ? [false, true] : [false];
      const turnsList = (spec.rotating || []).includes(id) ? [0, 1, 2, 3] : [0];
      for (const rev of revs) for (const t of turnsList) {
        const state = { live: Array(count).fill(true), reversed: Array(count).fill(false), turns: Array(count).fill(0) };
        state.reversed[id] = rev; state.turns[id] = t;
        const pts = arrowVisualPts(board, state, id), h = pts.at(-1), a = pts.at(-2), L = Math.hypot(h[0] - a[0], h[1] - a[1]);
        const tri = head(pts), area2 = Math.abs((tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[2][0] - tri[0][0]) * (tri[1][1] - tri[0][1]));
        r2Configs++; r2Min = Math.min(r2Min, L); r2MinTri = Math.min(r2MinTri, area2 / 2); if (L === 0 || area2 === 0) r2Zero++;
      }
    }
  }
  return {
    productionGuardPresent: PROD_GUARD,
    productionPointInTriangleSource: PROD_PIT_SRC,
    engineCompileRejects: rejects,
    rules1: { levels: LEVELS.length, arrows: r1Arrows, minHeadSegmentSvg: r1Min, zeroLengthOrZeroAreaHeads: r1Zero },
    rules2: { studioSpecs: studioCount, randomSpecsGenerated: specs.length - studioCount, compiled: r2Specs, rejectedByCompile: r2Rejected,
      arrowConfigurations: r2Configs, minHeadSegmentSvg: r2Min, minHeadTriangleAreaSvg: r2MinTri, zeroLengthOrZeroAreaHeads: r2Zero },
    demo: { production: demoDegenerate(T), legacyPredicate: demoDegenerate(LEGACY), guardedPredicate: demoDegenerate(GUARDED) }
  };
}

// ---------------------------------------------------------------------------------------------
// Section C: near-degenerate points at real scales, float vs exact
// ---------------------------------------------------------------------------------------------
function sectionNearDegenerate() {
  const ZOOMS = [1, 2, 3.5], K = QUICK ? 4 : 1, MAXSTEP = 4;
  const res = { levels: 0, triangles: 0, points: 0, orientationEvaluations: 0, orientationSignDisagreements: 0,
    filterUncertainOrientations: 0, containmentDisagreements: 0, pickIdDifferences: 0, pickAmbiguousFlagDifferences: 0,
    byFamily: {}, examples: [] };
  for (const li of LEVEL_IDS) {
    const lvl = LEVELS[li], board = E.compile(lvl.n, lvl.paths), state = { live: board.arrows.map(() => true) };
    const index = buildGameIndex(board, state), sp = span(board.n);
    const rnd = splitmix32(0x4a0000 + li);
    res.levels++;
    for (const z of ZOOMS) {
      const scale = scaleFor(board.n, z), { tol, gap } = tolerances(scale, true);
      const lim = sp * (1 - 1 / z) / 2, len = sp / z;
      const vbX = (sp - len) / 2 + (rnd() * 2 - 1) * lim, vbY = (sp - len) / 2 + (rnd() * 2 - 1) * lim;
      // Screen CTM model: client = left + (svg - vb) * scale; local() applies the inverse matrix (a' = 1/a, e' = -e/a).
      const ctmE = BOARD_LEFT - vbX * scale, ctmF = 100 - vbY * scale, ia = 1 / scale, ie = -ctmE / scale, iF = -ctmF / scale;
      for (let id = 0; id < board.arrows.length; id++) {
        const tri = head(arrowVisualPts(board, state, id));
        res.triangles++;
        for (const [u, w] of [[0, 1], [1, 2], [2, 0]]) {
          for (let k = 0; k < K; k++) {
            const t = rnd(), qx = tri[u][0] + t * (tri[w][0] - tri[u][0]), qy = tri[u][1] + t * (tri[w][1] - tri[u][1]);
            const s1 = Math.floor(rnd() * (2 * MAXSTEP + 1)) - MAXSTEP, s2 = Math.floor(rnd() * (2 * MAXSTEP + 1)) - MAXSTEP;
            const cx = ctmE + qx * scale, cy = ctmF + qy * scale;
            const fams = {
              direct: [stepUlp(qx, s1), stepUlp(qy, s2)],
              viaClientCoords: [stepUlp(cx, s1) * ia + ie, stepUlp(cy, s2) * ia + iF]
            };
            for (const [fam, [px, py]] of Object.entries(fams)) {
              const fb = res.byFamily[fam] || (res.byFamily[fam] = { points: 0, signDisagreements: 0, containmentDisagreements: 0, pickIdDifferences: 0 });
              res.points++; fb.points++;
              const o = [filteredOrient(px, py, tri[0][0], tri[0][1], tri[1][0], tri[1][1]),
                filteredOrient(px, py, tri[1][0], tri[1][1], tri[2][0], tri[2][1]),
                filteredOrient(px, py, tri[2][0], tri[2][1], tri[0][0], tri[0][1])];
              const es = exactSigns(px, py, tri[0], tri[1], tri[2]);
              const fsg = o.map(v => Math.sign(v.det));
              res.orientationEvaluations += 3;
              for (let q = 0; q < 3; q++) {
                if (!o[q].certain) res.filterUncertainOrientations++;
                if (fsg[q] !== es[q]) {
                  res.orientationSignDisagreements++; fb.signDisagreements++;
                  assert.ok(!o[q].certain, 'a sign disagreement must be flagged uncertain by the Shewchuk stage-A filter');
                }
              }
              const fIn = decide(fsg[0], fsg[1], fsg[2], PROD_GUARD), eIn = decide(es[0], es[1], es[2], PROD_GUARD);
              if (fIn !== eIn) { res.containmentDisagreements++; fb.containmentDisagreements++; }
              const pf = T.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 });
              const pe = EXACT.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 });
              if (pf.ambiguous !== pe.ambiguous) res.pickAmbiguousFlagDifferences++;
              if (pf.id !== pe.id) {
                res.pickIdDifferences++; fb.pickIdDifferences++;
                if (res.examples.length < 12) res.examples.push({ level: li, n: board.n, zoom: z, arrow: id, edge: [u, w], family: fam,
                  px, py, floatSigns: fsg, exactSigns: es, floatPick: { id: pf.id, candidates: pf.candidates }, exactPick: { id: pe.id, candidates: pe.candidates } });
              } else if (fIn !== eIn && res.examples.length < 12) {
                res.examples.push({ level: li, n: board.n, zoom: z, arrow: id, edge: [u, w], family: fam, px, py,
                  floatSigns: fsg, exactSigns: es, note: 'containment differs, pick id identical', pickId: pf.id });
              }
            }
          }
        }
      }
    }
  }
  return res;
}

// ---------------------------------------------------------------------------------------------
// Section D: tap ambiguity on a CSS px grid, all levels, phone viewport, cam.z = 1
// ---------------------------------------------------------------------------------------------
const AUDIT_FRACTION = 0.02;
function sectionGrid(assist, step) {
  const tot = { points: 0, zero: 0, one: 0, twoPlus: 0, threePlus: 0, outcome: { miss: 0, single: 0, clearHeadWin: 0, marginOverGap: 0, secondBeyond92pctTol: 0, ambiguousMinus2: 0 },
    resolvedToNonNearestRaw: 0, exactPickChecks: 0, exactPickIdDifferences: 0, prodEquivalenceChecked: 0, prodEquivalenceMismatches: 0, legacyPredicateMismatches: 0 };
  const byN = {}, perLevel = [];
  const eqRnd = splitmix32(0x4a1d + (assist ? 1 : 0));
  for (const li of LEVEL_IDS) {
    const lvl = LEVELS[li], board = E.compile(lvl.n, lvl.paths), state = { live: board.arrows.map(() => true) };
    const index = buildGameIndex(board, state), scale = scaleFor(board.n), { tol, gap } = tolerances(scale, assist);
    const L = { points: 0, zero: 0, one: 0, twoPlus: 0, ambiguous: 0 };
    const cells = Math.floor(BOX / step);
    for (let j = 0; j < cells; j++) {
      const py = ((j + 0.5) * step) / scale;
      for (let i = 0; i < cells; i++) {
        const px = ((i + 0.5) * step) / scale;
        // Production result for every point; the instrumented copy (same decisions + predicate audit + hit list)
        // runs on every 2+ candidate point and on a deterministic AUDIT_FRACTION subsample of the rest.
        const r = T.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 });
        L.points++;
        const nc = r.candidates.length;
        if (nc >= 2 || eqRnd() < AUDIT_FRACTION) {
          lastHits = null; callMismatch = false;
          const ri = INSTR.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 });
          tot.prodEquivalenceChecked++;
          if (JSON.stringify(ri) !== JSON.stringify(r)) tot.prodEquivalenceMismatches++;
          if (JSON.stringify(LEGACY.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 })) !== JSON.stringify(r)) tot.legacyPredicateMismatches++;
          if (callMismatch) {
            tot.exactPickChecks++;
            if (EXACT.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 }).id !== r.id) tot.exactPickIdDifferences++;
          }
        }
        if (nc === 0) { L.zero++; tot.outcome.miss++; assert.equal(r.id, -1); continue; }
        if (nc === 1) { L.one++; tot.outcome.single++; assert.ok(r.id >= 0); continue; }
        const nh = lastHits.length;
        L.twoPlus++; if (nh >= 3) tot.threePlus++;
        const top = lastHits[0], second = lastHits[1];
        const clear = top.headDist === 0 && second.headDist > gap * 0.65;
        const margin = second.distance - top.distance;
        const amb = !clear && margin <= gap && second.rawDist <= tol * 0.92;
        assert.equal(amb, r.ambiguous, 'replicated ambiguity rule matches production');
        if (amb) { L.ambiguous++; tot.outcome.ambiguousMinus2++; }
        else if (clear) tot.outcome.clearHeadWin++;
        else if (margin > gap) tot.outcome.marginOverGap++;
        else tot.outcome.secondBeyond92pctTol++;
        if (!amb) {
          let rawBest = lastHits[0];
          for (const h of lastHits) if (h.rawDist < rawBest.rawDist) rawBest = h;
          if (rawBest.id !== top.id && rawBest.rawDist < top.rawDist) tot.resolvedToNonNearestRaw++;
        }
      }
    }
    tot.points += L.points; tot.zero += L.zero; tot.one += L.one; tot.twoPlus += L.twoPlus;
    const b = byN[board.n] || (byN[board.n] = { levels: 0, points: 0, zero: 0, one: 0, twoPlus: 0, ambiguous: 0 });
    b.levels++; b.points += L.points; b.zero += L.zero; b.one += L.one; b.twoPlus += L.twoPlus; b.ambiguous += L.ambiguous;
    perLevel.push([li, board.n, board.arrows.length, L.points, L.zero, L.one, L.twoPlus, L.ambiguous]);
  }
  const frac = v => +(v / tot.points).toFixed(6);
  const ambFrac = perLevel.map(r => r[7] / r[3]).sort((a, b) => a - b);
  const q = p => +ambFrac[Math.min(ambFrac.length - 1, Math.floor(p * ambFrac.length))].toFixed(5);
  return { assist, gridStepCss: step, levels: perLevel.length, ...tot,
    fractions: { zero: frac(tot.zero), one: frac(tot.one), twoPlus: frac(tot.twoPlus), ambiguousMinus2: frac(tot.outcome.ambiguousMinus2),
      ambiguousGivenTwoPlus: +(tot.outcome.ambiguousMinus2 / Math.max(1, tot.twoPlus)).toFixed(5) },
    perLevelAmbiguousFraction: { min: q(0), p50: q(0.5), p90: q(0.9), max: +ambFrac.at(-1).toFixed(5) },
    byN, perLevelColumns: ['level', 'n', 'arrows', 'points', 'zero', 'one', 'twoPlus', 'ambiguousMinus2'], perLevel };
}

// ---------------------------------------------------------------------------------------------
// Optional browser cross-check (run via: node .work\swarm\slot.cjs browser --tag A04J -- node research\r002\r002_04j_touch.cjs --browser)
// ---------------------------------------------------------------------------------------------
async function browserCheck() {
  const { launch } = require('../lib/cdp.cjs');
  const page = await launch({ width: VIEW.width, height: VIEW.height, scale: VIEW.dpr, mobile: true,
    initScript: "localStorage.removeItem('arrow-atlas-1');localStorage.removeItem('arrow-atlas-1.previous');" });
  const out = { viewport: VIEW, levels: [] };
  try {
    await page.wait('typeof state !== "undefined" && typeof resolveTouch === "function" && document.querySelectorAll("svg g[role=button]").length > 0', 250);
    for (const li of [0, 1, 500, 999, LEVELS.findIndex(l => l.n === 15)]) {
      for (const assist of [true, false]) {
        const data = await page.js(`(() => {
          if (sheet.open) sheet.close();
          book.mode = 'classic'; book.prefs.assist = ${assist}; load(${li});
          const m = svg.getScreenCTM(), r = svg.getBoundingClientRect(), pts = [];
          const s = Math.min(r.width, r.height), x0 = r.left + (r.width - s) / 2, y0 = r.top + (r.height - s) / 2;
          for (let y = y0 + 1.5; y < y0 + s; y += 5) for (let x = x0 + 1.5; x < x0 + s; x += 5) {
            const p = local(x, y), h = resolveTouch(x, y);
            pts.push([x, y, p.x, p.y, h.id]);
          }
          return { n: board.n, arrows: board.arrows.map(a => Array.from(a)), ctm: [m.a, m.b, m.c, m.d, m.e, m.f],
            rect: [r.left, r.top, r.width, r.height], dpr: devicePixelRatio, innerWidth, innerHeight, camZ: cam.z, pts };
        })()`);
        const lvl = LEVELS[li], sameBoard = data.n === lvl.n && JSON.stringify(data.arrows) === JSON.stringify(lvl.paths);
        const board = E.compile(data.n, data.arrows), state = { live: board.arrows.map(() => true) };
        const index = buildGameIndex(board, state), scale = data.ctm[0], { tol, gap } = tolerances(scale, assist);
        let same = 0, diff = 0, maxModelErr = 0;
        const examples = [];
        for (const [x, y, px, py, id] of data.pts) {
          const nid = T.pickIndexed(px, py, index, tol, gap, { scale, headBias: 0.84 }).id;
          if (nid === id) same++; else { diff++; if (examples.length < 5) examples.push({ x, y, px, py, browserId: id, nodeId: nid }); }
          const mx = (x - data.ctm[4]) / scaleFor(data.n), my = (y - data.ctm[5]) / scaleFor(data.n);
          maxModelErr = Math.max(maxModelErr, Math.abs(mx - px), Math.abs(my - py));
        }
        out.levels.push({ level: li, assist, n: data.n, sameBoardAsLEVELS: sameBoard, browserScale: scale, modelScale: scaleFor(data.n),
          rect: data.rect, ctm: data.ctm, dpr: data.dpr, inner: [data.innerWidth, data.innerHeight], camZ: data.camZ,
          gridPoints: data.pts.length, idAgree: same, idDisagree: diff, maxModelSvgError: maxModelErr, examples });
      }
    }
    out.pageErrors = page.errors.slice(0, 10);
  } finally {
    await page.close();
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Optional head clearance (node research\r002\r002_04j_touch.cjs --head-clearance): can a tap inside arrow A's head
// triangle (headDist 0, the only way clearHeadWin can fire) be within tolerance of any other arrow B?
// clearance(A, B) = min over p in headTri(A) of rawDist_B(p) = min(dist(headTri(A), polyline(B)), dist(headTri(A), headTri(B))).
// All game coordinates here are small integers, so the float orientation tests below are exact.
// ---------------------------------------------------------------------------------------------
function ptSeg(p, a, b) { return T.segment(p[0], p[1], a, b); }
const orient = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
function segsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4 && o1 * o2 <= 0 && o3 * o4 <= 0) return true;
  return (o1 === 0 && ptSeg(c, a, b) === 0) || (o2 === 0 && ptSeg(d, a, b) === 0) || (o3 === 0 && ptSeg(a, c, d) === 0) || (o4 === 0 && ptSeg(b, c, d) === 0);
}
const segSeg = (a, b, c, d) => segsIntersect(a, b, c, d) ? 0 : Math.min(ptSeg(a, c, d), ptSeg(b, c, d), ptSeg(c, a, b), ptSeg(d, a, b));
const inTri = (p, t) => T.triangleDistance(p[0], p[1], t[0], t[1], t[2]) === 0;
function triSeg(t, a, b) {
  if (inTri(a, t) || inTri(b, t)) return 0;
  return Math.min(segSeg(t[0], t[1], a, b), segSeg(t[1], t[2], a, b), segSeg(t[2], t[0], a, b));
}
function triTri(t, u) {
  if (t.some(p => inTri(p, u)) || u.some(p => inTri(p, t))) return 0;
  let d = Infinity;
  for (let i = 0; i < 3; i++) d = Math.min(d, triSeg(t, u[i], u[(i + 1) % 3]));
  return d;
}
function clearance(triA, ptsB, triB) {
  let d = triTri(triA, triB);
  for (let i = 1; i < ptsB.length; i++) d = Math.min(d, triSeg(triA, ptsB[i - 1], ptsB[i]));
  return d;
}
function sectionHeadClearance() {
  const maxTol = n => Math.max(tolerances(scaleFor(n), true).tol, tolerances(scaleFor(n), false).tol);
  const r1 = { levels: 0, arrowPairs: 0, minClearanceSvg: Infinity, at: null, pairsWithinTolerance: 0, minSlackSvg: Infinity };
  for (let li = 0; li < LEVELS.length; li++) {
    const lvl = LEVELS[li], board = E.compile(lvl.n, lvl.paths), state = { live: board.arrows.map(() => true) };
    const pts = board.arrows.map((_, id) => arrowVisualPts(board, state, id)), tris = pts.map(head), tol = maxTol(board.n);
    r1.levels++;
    for (let a = 0; a < pts.length; a++) for (let b = 0; b < pts.length; b++) {
      if (a === b) continue;
      const d = clearance(tris[a], pts[b], tris[b]);
      r1.arrowPairs++;
      if (d < r1.minClearanceSvg) { r1.minClearanceSvg = d; r1.at = { level: li, n: board.n, a, b }; }
      if (d <= tol) r1.pairsWithinTolerance++;
      r1.minSlackSvg = Math.min(r1.minSlackSvg, d - tol);
    }
  }
  // Rules-2: Studio specs + the same 3,000 random specs as section B; every (reversed, turns) state of A against every state of B.
  const Studio = require(path.join(ASSETS, 'studio.js'));
  const specs = Studio.ADVENTURE_CHAPTERS.flatMap(ch => ch.levels).filter(l => l.rules === 2);
  const rnd = splitmix32(0x04a1);
  for (let i = 0; i < 3000; i++) { const s = randomSpec(rnd, 2, 6, [4, 5, 6]); if (s) specs.push(s); }
  const r2 = { specs: 0, configPairs: 0, minClearanceSvg: Infinity, at: null, pairsWithinTolerance: 0, minSlackSvg: Infinity };
  for (const spec of specs) {
    let mech;
    try { mech = M.compile(spec); } catch { continue; }
    r2.specs++;
    const board = { rules: 2, n: spec.n, arrows: mech.board.arrows }, count = board.arrows.length, tol = maxTol(spec.n);
    const configs = board.arrows.map((_, id) => {
      const out = [];
      for (const rev of (spec.reversible || []).includes(id) ? [false, true] : [false]) {
        for (const t of (spec.rotating || []).includes(id) ? [0, 1, 2, 3] : [0]) {
          const state = { live: Array(count).fill(true), reversed: Array(count).fill(false), turns: Array(count).fill(0) };
          state.reversed[id] = rev; state.turns[id] = t;
          const p = arrowVisualPts(board, state, id);
          out.push({ pts: p, tri: head(p), rev, turns: t });
        }
      }
      return out;
    });
    for (let a = 0; a < count; a++) for (let b = 0; b < count; b++) {
      if (a === b) continue;
      for (const ca of configs[a]) for (const cb of configs[b]) {
        const d = clearance(ca.tri, cb.pts, cb.tri);
        r2.configPairs++;
        if (d < r2.minClearanceSvg) { r2.minClearanceSvg = d; r2.at = { n: spec.n, a, b, aState: [ca.rev, ca.turns], bState: [cb.rev, cb.turns] }; }
        if (d <= tol) r2.pairsWithinTolerance++;
        r2.minSlackSvg = Math.min(r2.minSlackSvg, d - tol);
      }
    }
  }
  const tolByN = {};
  for (let n = 4; n <= 15; n++) tolByN[n] = +maxTol(n).toFixed(3);
  return { maxToleranceSvgByN_camZ1: tolByN, rules1: r1, rules2: r2,
    note: 'cam.z >= 1 only shrinks the SVG-unit tolerance (tolCss is capped, scale grows), so cam.z = 1 is the worst case.' };
}

async function main() {
  const t0 = Date.now();
  if (args.includes('--head-clearance')) {
    const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    prev.headClearance = { generatedAt: new Date().toISOString(), command: 'node research\\r002\\r002_04j_touch.cjs --head-clearance', ...sectionHeadClearance() };
    prev.headClearance.ms = Date.now() - t0;
    fs.writeFileSync(OUT, JSON.stringify(prev, null, 2) + '\n');
    console.log(JSON.stringify(prev.headClearance));
    return;
  }
  if (args.includes('--browser')) {
    const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
    prev.browserCheck = { generatedAt: new Date().toISOString(), command: 'node research\\r002\\r002_04j_touch.cjs --browser', ...(await browserCheck()) };
    fs.writeFileSync(OUT, JSON.stringify(prev, null, 2) + '\n');
    console.log(JSON.stringify(prev.browserCheck.levels.map(l => ({ level: l.level, assist: l.assist, n: l.n, same: l.sameBoardAsLEVELS, browserScale: +l.browserScale.toFixed(5),
      modelScale: +l.modelScale.toFixed(5), pts: l.gridPoints, agree: l.idAgree, disagree: l.idDisagree, maxModelErr: l.maxModelSvgError }))));
    console.log('errors', JSON.stringify(prev.browserCheck.pageErrors), 'ms', Date.now() - t0);
    return;
  }
  const result = {
    generatedAt: new Date().toISOString(),
    command: 'node research\\r002\\r002_04j_touch.cjs ' + args.join(' '),
    node: process.version, gitHead: gitHead(), touchJsSha256: sha256(path.join(ASSETS, 'touch.js')),
    params: { quick: QUICK, levels: LEVEL_IDS.length, gridStepAssistOn: GRID_STEP_ON, gridStepAssistOff: GRID_STEP_OFF, ccwErrboundA: CCW_ERRBOUND_A },
    contract: sectionContract()
  };
  let t = Date.now();
  result.degenerate = sectionDegenerate(); result.degenerate.ms = Date.now() - t;
  console.log('degenerate', JSON.stringify({ guard: PROD_GUARD, rejects: result.degenerate.engineCompileRejects, r1: result.degenerate.rules1, r2: result.degenerate.rules2,
    prodDemo: result.degenerate.demo.production }));
  t = Date.now();
  result.nearDegenerate = sectionNearDegenerate(); result.nearDegenerate.ms = Date.now() - t;
  const nd = result.nearDegenerate;
  console.log('nearDegenerate', JSON.stringify({ points: nd.points, orient: nd.orientationEvaluations, uncertain: nd.filterUncertainOrientations, signDis: nd.orientationSignDisagreements,
    containDis: nd.containmentDisagreements, pickIdDiff: nd.pickIdDifferences, ambFlagDiff: nd.pickAmbiguousFlagDifferences, byFamily: nd.byFamily, ms: nd.ms }));
  for (const [assist, step] of [[true, GRID_STEP_ON], [false, GRID_STEP_OFF]]) {
    t = Date.now();
    const before = { ...istats };
    const g = sectionGrid(assist, step);
    g.predicateStats = Object.fromEntries(Object.entries(istats).map(([k, v]) => [k, v - before[k]]));
    g.ms = Date.now() - t;
    result[assist ? 'gridAssistOn' : 'gridAssistOff'] = g;
    console.log('grid', JSON.stringify({ assist, step, levels: g.levels, points: g.points, zero: g.zero, one: g.one, twoPlus: g.twoPlus, threePlus: g.threePlus, outcome: g.outcome,
      fractions: g.fractions, perLevel: g.perLevelAmbiguousFraction, nonNearest: g.resolvedToNonNearestRaw, exactPickChecks: g.exactPickChecks, exactPickIdDiff: g.exactPickIdDifferences,
      prodEq: [g.prodEquivalenceChecked, g.prodEquivalenceMismatches, g.legacyPredicateMismatches], predicate: g.predicateStats, ms: g.ms }));
  }
  if (fs.existsSync(OUT)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
      if (prev.browserCheck) result.browserCheck = prev.browserCheck;
      if (prev.headClearance) result.headClearance = prev.headClearance;
    } catch {}
  }
  result.totalMs = Date.now() - t0;
  if (!QUICK) fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log(QUICK ? 'quick run: JSON not written' : 'wrote ' + path.relative(ROOT, OUT), 'totalMs', result.totalMs);
}

main().catch(e => { console.error(e); process.exit(1); });
