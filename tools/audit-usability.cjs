'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');

const ctx = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
const LEVELS = ctx.LEVELS;

const reports = [];
const riskCounts = { low: 0, medium: 0, high: 0 };
let requiresZoomCount = 0;

for (const lvl of LEVELS) {
  const b = E.compile(lvl.n, lvl.paths);
  const diag = D.diagnoseUsability(b, 390);
  riskCounts[diag.riskBand]++;
  if (diag.requiresZoomAt390px) requiresZoomCount++;
  reports.push({ id: lvl.id, family: lvl.family, ...diag });
}

const minCellPx = Math.min(...reports.map(r => r.cellSizePx));
const maxClutter = Math.max(...reports.map(r => r.clutterScore));
const avgClutter = Number((reports.reduce((s, r) => s + r.clutterScore, 0) / reports.length).toFixed(3));
const flagged = reports.filter(r => r.riskBand === 'high' || r.requiresZoomAt390px).slice(0, 20);

const out = {
  totalAudited: LEVELS.length,
  viewportWidthPx: 390,
  riskCounts,
  requiresZoomAt390pxCount: requiresZoomCount,
  minCellSizePx: minCellPx,
  maxClutterScore: maxClutter,
  avgClutterScore: avgClutter,
  sampleFlaggedBoards: flagged
};

const outPath = path.resolve(__dirname, '../docs/analytics/USABILITY_DIAGNOSTICS.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ totalAudited: out.totalAudited, riskCounts: out.riskCounts, requiresZoomAt390pxCount: out.requiresZoomAt390pxCount, avgClutterScore: out.avgClutterScore }));
