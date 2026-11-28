'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const T = require('../app/src/main/assets/touch.js');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');

const src = fs.readFileSync(path.resolve(__dirname, '../app/src/main/assets/levels.js'), 'utf8');
const LEVELS = vm.runInNewContext(src + '; LEVELS;');

const GAP = 28;
const PAD = 15;
const HEAD = 7.0;

function pt(n, c) {
  return [PAD + (c % n) * GAP, PAD + Math.floor(c / n) * GAP];
}

function boardSpan(n) {
  return 2 * PAD + (n - 1) * GAP;
}

// Effective SVG scale on mobile portrait viewports matching updated CSS min(100vw, 540px) - 30px & 51svh cap
function effectiveScale(n, vw = 390, vh = 800, zoom = 1) {
  const stageW = Math.min(vw, 540) - 30;
  const stageH = Math.min(vh * 0.51, 480) - 2;
  const box = Math.min(stageW, stageH);
  return (box * zoom) / boardSpan(n);
}

function buildTraces(n, paths) {
  return paths.map((p, id) => {
    const pts = p.map(c => pt(n, c));
    return [id, [pts]];
  });
}

function buildArrowSpecs(n, paths, strokeSvg = 4.6) {
  return paths.map((p, id) => {
    const pts = p.map(c => pt(n, c));
    const head = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    const dx = Math.sign(head[0] - prev[0]);
    const dy = Math.sign(head[1] - prev[1]);
    return { id, lines: [pts], head, dir: [dx, dy], headRadius: HEAD, stroke: strokeSvg };
  });
}

// Deterministic pseudo-RNG (Mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateSample(levelsSlice, vw = 390, vh = 800, assist = true) {
  const rand = rng(20261128);
  let totalTaps = 0;
  let intendedHits = 0;
  let wrongArrowHits = 0;
  let ambiguousRejects = 0;
  let missRejects = 0;
  let gridSamples = 0;
  let gridAmbiguous = 0;
  let gridActive = 0;

  const rCssList = [4, 8, 11, 14]; // Realistic thumb/finger tap imprecision (0.25x..0.85x dense cell pitch in CSS px)

  for (let li = 0; li < levelsSlice.length; li++) {
    const lvl = levelsSlice[li];
    const n = lvl.n;
    const scale = effectiveScale(n, vw, vh, 1);
    const cellCss = GAP * scale;
    const tolCss = assist ? Math.max(12.5, Math.min(18, cellCss * 0.62)) : Math.max(8.5, Math.min(11, cellCss * 0.45));
    const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));
    const tolSvg = tolCss / scale;
    const gapSvg = gapCss / scale;
    const traces = buildTraces(n, lvl.paths);
    const specs = buildArrowSpecs(n, lvl.paths);
    const index = typeof T.buildIndex === 'function' ? T.buildIndex(specs, { n, pad: PAD, gap: GAP, headLen: HEAD, halfWing: 5 }) : null;

    for (let aid = 0; aid < lvl.paths.length; aid++) {
      const pts = traces[aid][1][0];
      // Sample 2 realistic tap targets per arrow: shaft midpoint and arrowhead tip
      const head = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const midSeg = Math.floor((pts.length - 1) / 2);
      const midPt = [(pts[midSeg][0] + pts[midSeg + 1][0]) / 2, (pts[midSeg][1] + pts[midSeg + 1][1]) / 2];
      const tipTarget = [head[0] - Math.sign(head[0] - prev[0]) * 2.5, head[1] - Math.sign(head[1] - prev[1]) * 2.5];

      for (const anchor of [midPt, tipTarget]) {
        for (const rCss of rCssList) {
          const theta = rand() * Math.PI * 2;
          const rSvg = rCss / scale;
          const x = anchor[0] + Math.cos(theta) * rSvg;
          const y = anchor[1] + Math.sin(theta) * rSvg;
          const hit = index && typeof T.pickIndexed === 'function'
            ? T.pickIndexed(x, y, index, tolSvg, gapSvg, { scale, headBias: 0.84 }).id
            : T.pick(x, y, traces, tolSvg, gapSvg);
          totalTaps++;
          if (hit === aid) intendedHits++;
          else if (hit === -2) ambiguousRejects++;
          else if (hit === -1) missRejects++;
          else wrongArrowHits++;
        }
      }
    }

    // Spatial ambiguity grid scan across board interior
    const span = boardSpan(n);
    const step = span / 18;
    for (let gx = PAD; gx <= span - PAD; gx += step) {
      for (let gy = PAD; gy <= span - PAD; gy += step) {
        const hit = index && typeof T.pickIndexed === 'function'
          ? T.pickIndexed(gx, gy, index, tolSvg, gapSvg, { scale, headBias: 0.84 }).id
          : T.pick(gx, gy, traces, tolSvg, gapSvg);
        gridSamples++;
        if (hit !== -1) gridActive++;
        if (hit === -2) gridAmbiguous++;
      }
    }
  }

  return {
    viewportWidthPx: vw,
    levelsTested: levelsSlice.length,
    totalTaps,
    intendedHitRate: Number((intendedHits / totalTaps).toFixed(4)),
    wrongArrowRate: Number((wrongArrowHits / totalTaps).toFixed(4)),
    ambiguousRejectRate: Number((ambiguousRejects / totalTaps).toFixed(4)),
    missRejectRate: Number((missRejects / totalTaps).toFixed(4)),
    stageAmbiguousFraction: Number((gridAmbiguous / Math.max(1, gridActive)).toFixed(4))
  };
}

function run() {
  const sample = [];
  for (let i = 0; i < LEVELS.length; i += 5) sample.push(LEVELS[i]); // Stratified 200 levels
  const sliceBeginner = LEVELS.slice(0, 100);
  const sliceMid = LEVELS.slice(100, 600).filter((_, i) => i % 5 === 0);
  const sliceExpert = LEVELS.slice(600, 1000).filter((_, i) => i % 4 === 0);

  const report = {
    hasIndexedHeadTouch: typeof T.buildIndex === 'function' && typeof T.pickIndexed === 'function',
    allStratified200_390w: simulateSample(sample, 390, 800, true),
    beginner100_360w: simulateSample(sliceBeginner, 360, 780, true),
    mid100_390w: simulateSample(sliceMid, 390, 800, true),
    expert100_390w: simulateSample(sliceExpert, 390, 800, true),
    allStratified200_320w: simulateSample(sample, 320, 640, true)
  };
  console.log(JSON.stringify(report, null, 2));
}

if (require.main === module) run();
module.exports = { simulateSample, effectiveScale };
