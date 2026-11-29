'use strict';
/**
 * C006-05 Touch Selection & C006-09 Motion Kinematics Comparative Benchmark
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const Engine = require('../../app/src/main/assets/engine.js');
const Touch = require('../../app/src/main/assets/touch.js');

const src = fs.readFileSync(path.resolve(__dirname, '../../app/src/main/assets/levels.js'), 'utf8');
const LEVELS = vm.runInNewContext(src + '; LEVELS;');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussian(rng) {
  const u1 = Math.max(1e-9, rng()), u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const unit = 28, pad = 15;
function arrowPts(board, id) {
  return board.arrows[id].map(c => [pad + (c % board.n) * unit, pad + Math.floor(c / board.n) * unit]);
}

function skeinPick(cellX, cellY, board, live, legalityFirst = true) {
  const n = board.n;
  const tolSq = 1.3 * 1.3;
  let bestId = -1, bestObstructed = true, bestDistSq = Infinity;
  for (let id = 0; id < board.arrows.length; id++) {
    if (!live[id]) continue;
    const p = board.arrows[id];
    const h = p[p.length - 1], pr = p[p.length - 2];
    const hx = h % n, hy = Math.floor(h / n);
    const dx = hx - (pr % n), dy = hy - Math.floor(pr / n);
    const tx = hx + 0.5 + dx * 0.3;
    const ty = hy + 0.5 + dy * 0.3;
    const d2 = (tx - cellX) * (tx - cellX) + (ty - cellY) * (ty - cellY);
    if (d2 > tolSq) continue;
    const obs = legalityFirst ? (board.blockers[id].some(b => live[b])) : false;
    if (bestId === -1 || (obs !== bestObstructed ? !obs : d2 < bestDistSq)) {
      bestId = id; bestObstructed = obs; bestDistSq = d2;
    }
  }
  return bestId;
}

const sampleIndices = Array.from({ length: 100 }, (_, i) => i * 10);
const viewports = [
  { name: '320w', vw: 320, vh: 568, sigmaCss: 5.5 },
  { name: '390w', vw: 390, vh: 800, sigmaCss: 5.5 },
  { name: '800w', vw: 800, vh: 1280, sigmaCss: 5.5 }
];

const touchResults = {};
for (const vp of viewports) {
  const rng = mulberry32(424242 + vp.vw);
  const tallies = {
    totalTaps: 0,
    intendedBlockedTaps: 0,
    skeinLegalityFirst: { correct: 0, wrong: 0, missed: 0, hijackedBlockedToLegal: 0 },
    headCenterGeometryOnly: { correct: 0, wrong: 0, missed: 0 },
    atlasIndexed: { correct: 0, wrong: 0, ambiguousSafe: 0, missed: 0, wrongLifeCost: 0 }
  };

  for (const li of sampleIndices) {
    const lv = LEVELS[li];
    const board = Engine.compile(lv.n, lv.paths);
    const live = board.arrows.map(() => true);
    const sp = (board.n - 1) * unit + 2 * pad;
    const stageW = Math.min(vp.vw, 540) - 30;
    const stageH = Math.min(vp.vh * 0.51, 480);
    const box = Math.min(stageW, stageH);
    const scale = box / sp;
    const cellCss = unit * scale;
    const tolCss = Math.max(12.5, Math.min(18, cellCss * 0.62));
    const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));

    const specs = board.arrows.map((_, id) => ({ id, lines: [arrowPts(board, id)] }));
    const idx = Touch.buildIndex(specs, { pad, gap: unit });

    for (let id = 0; id < board.arrows.length; id++) {
      const pts = arrowPts(board, id);
      const isIntendedBlocked = board.blockers[id].some(b => live[b]);
      const targets = [pts[pts.length - 1], pts[Math.floor(pts.length / 2)]];
      for (const basePt of targets) {
        for (let k = 0; k < 4; k++) {
          const jx = (gaussian(rng) * vp.sigmaCss) / scale;
          const jy = (gaussian(rng) * vp.sigmaCss) / scale;
          const sx = basePt[0] + jx, sy = basePt[1] + jy;
          const cellX = (sx - pad) / unit + 0.5;
          const cellY = (sy - pad) / unit + 0.5;

          tallies.totalTaps++;
          if (isIntendedBlocked) tallies.intendedBlockedTaps++;

          const sk = skeinPick(cellX, cellY, board, live, true);
          if (sk === id) tallies.skeinLegalityFirst.correct++;
          else if (sk === -1) tallies.skeinLegalityFirst.missed++;
          else {
            tallies.skeinLegalityFirst.wrong++;
            if (isIntendedBlocked && !board.blockers[sk].some(b => live[b])) {
              tallies.skeinLegalityFirst.hijackedBlockedToLegal++;
            }
          }

          const hc = skeinPick(cellX, cellY, board, live, false);
          if (hc === id) tallies.headCenterGeometryOnly.correct++;
          else if (hc === -1) tallies.headCenterGeometryOnly.missed++;
          else tallies.headCenterGeometryOnly.wrong++;

          const at = Touch.pickIndexed(sx, sy, idx, tolCss / scale, gapCss / scale, { scale, headBias: 0.84 });
          if (at.id === id) tallies.atlasIndexed.correct++;
          else if (at.id === -2) tallies.atlasIndexed.ambiguousSafe++;
          else if (at.id === -1) tallies.atlasIndexed.missed++;
          else {
            tallies.atlasIndexed.wrong++;
            if (board.blockers[at.id].some(b => live[b])) tallies.atlasIndexed.wrongLifeCost++;
          }
        }
      }
    }
  }
  const pctOf = (v, d) => Number((100 * v / Math.max(1, d)).toFixed(2));
  touchResults[vp.name] = {
    totalTaps: tallies.totalTaps,
    intendedBlockedTaps: tallies.intendedBlockedTaps,
    skeinLegalityFirst: {
      correctPct: pctOf(tallies.skeinLegalityFirst.correct, tallies.totalTaps),
      wrongPct: pctOf(tallies.skeinLegalityFirst.wrong, tallies.totalTaps),
      missedPct: pctOf(tallies.skeinLegalityFirst.missed, tallies.totalTaps),
      hijackedBlockedToLegalCount: tallies.skeinLegalityFirst.hijackedBlockedToLegal,
      hijackedBlockedPct: pctOf(tallies.skeinLegalityFirst.hijackedBlockedToLegal, tallies.intendedBlockedTaps)
    },
    headCenterGeometryOnly: {
      correctPct: pctOf(tallies.headCenterGeometryOnly.correct, tallies.totalTaps),
      wrongPct: pctOf(tallies.headCenterGeometryOnly.wrong, tallies.totalTaps),
      missedPct: pctOf(tallies.headCenterGeometryOnly.missed, tallies.totalTaps)
    },
    atlasIndexed: {
      correctPct: pctOf(tallies.atlasIndexed.correct, tallies.totalTaps),
      wrongPct: pctOf(tallies.atlasIndexed.wrong, tallies.totalTaps),
      wrongLifeCostPct: pctOf(tallies.atlasIndexed.wrongLifeCost, tallies.totalTaps),
      ambiguousSafePct: pctOf(tallies.atlasIndexed.ambiguousSafe, tallies.totalTaps),
      missedPct: pctOf(tallies.atlasIndexed.missed, tallies.totalTaps)
    }
  };
}

function kinematicsMetrics(fn, name) {
  const N = 1000, du = 1 / N;
  const s = Array.from({ length: N + 1 }, (_, i) => fn(i * du));
  const v = [], a = [], j = [];
  for (let i = 1; i < N; i++) v.push((s[i + 1] - s[i - 1]) / (2 * du));
  for (let i = 1; i < v.length - 1; i++) a.push((v[i + 1] - v[i - 1]) / (2 * du));
  for (let i = 1; i < a.length - 1; i++) j.push((a[i + 1] - a[i - 1]) / (2 * du));
  const l2Jerk = j.reduce((acc, x) => acc + x * x * du, 0);
  return {
    name,
    v0: Number(v[0].toFixed(4)),
    a0: Number(a[0].toFixed(4)),
    vEnd: Number(v[v.length - 1].toFixed(4)),
    aEnd: Number(a[a.length - 1].toFixed(4)),
    maxAccel: Number(Math.max(...a.map(Math.abs)).toFixed(4)),
    l2JerkEnergy: Number(l2Jerk.toFixed(2))
  };
}

function simulateClockDrift(targetMs, actualFrameMs) {
  const steps = Math.ceil(targetMs / 16);
  const skeinRealDurationMs = steps * Math.max(16, actualFrameMs);
  const atlasRealDurationMs = Math.ceil(targetMs / actualFrameMs) * actualFrameMs;
  return { targetMs, actualFrameMs, skeinRealDurationMs, skeinStretchPct: Number((100 * (skeinRealDurationMs - targetMs) / targetMs).toFixed(1)), atlasRealDurationMs };
}

const motionComparison = {
  curves: [
    kinematicsMetrics(u => u * u * u, 'Skein cubic u^3'),
    kinematicsMetrics(u => u * u * u * (2 - u), 'Arrow Atlas quartic 2u^3 - u^4'),
    kinematicsMetrics(u => u * u, 'Quadratic u^2 (baseline)')
  ],
  frameDrift: [
    simulateClockDrift(360, 8.33),
    simulateClockDrift(360, 16.67),
    simulateClockDrift(360, 33.33),
    simulateClockDrift(360, 50.0)
  ]
};

const out = { timestamp: new Date().toISOString(), touchComparison: touchResults, motionComparison };
const outPath = path.join(__dirname, 'results_touch_motion.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out, null, 2));
