'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../app/src/main/assets/engine.js');
const D = require('../app/src/main/assets/dna.js');

const ctx = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;', ctx);
const LEVELS = ctx.LEVELS;

const viewports = [
  { name: '320w', width: 320, height: 640, dpr: 2, safeTopPx: 0, safeBottomPx: 0 },
  { name: '360w', width: 360, height: 780, dpr: 3, safeTopPx: 24, safeBottomPx: 24 },
  { name: '390w', width: 390, height: 800, dpr: 3, safeTopPx: 24, safeBottomPx: 24 },
  { name: '412w_emu', width: 412, height: 915, dpr: 2.625, safeTopPx: 24, safeBottomPx: 24 },
  { name: '480w', width: 480, height: 854, dpr: 2, safeTopPx: 24, safeBottomPx: 24 },
  { name: '768w_tablet', width: 768, height: 1024, dpr: 2, safeTopPx: 24, safeBottomPx: 24 }
];

const reports = [];
const riskCounts = { low: 0, medium: 0, high: 0 };
const deviceRiskCounts = { low: 0, medium: 0, high: 0 };
const bandSummary = {
  '1-100': { legacyRisk: { low: 0, medium: 0, high: 0 }, deviceRisk: { low: 0, medium: 0, high: 0 }, legacyZoom: 0, deviceZoom: 0 },
  '101-600': { legacyRisk: { low: 0, medium: 0, high: 0 }, deviceRisk: { low: 0, medium: 0, high: 0 }, legacyZoom: 0, deviceZoom: 0 },
  '601-1000': { legacyRisk: { low: 0, medium: 0, high: 0 }, deviceRisk: { low: 0, medium: 0, high: 0 }, legacyZoom: 0, deviceZoom: 0 }
};
let requiresZoomCount = 0;
let deviceRequiresZoomCount = 0;
let unusableCrampedCount = 0;

for (let i = 0; i < LEVELS.length; i++) {
  const lvl = LEVELS[i];
  const b = E.compile(lvl.n, lvl.paths);
  const diag = D.diagnoseUsability(b, viewports[2]); // 390w phone reference
  riskCounts[diag.riskBand]++;
  deviceRiskCounts[diag.device.riskBand]++;
  if (diag.requiresZoomAt390px) requiresZoomCount++;
  if (diag.device.requiresZoom) deviceRequiresZoomCount++;
  if (diag.device.riskBand === 'high' && !diag.device.denseExpertIntent) unusableCrampedCount++;
  const bandKey = i < 100 ? '1-100' : i < 600 ? '101-600' : '601-1000';
  bandSummary[bandKey].legacyRisk[diag.riskBand]++;
  bandSummary[bandKey].deviceRisk[diag.device.riskBand]++;
  if (diag.requiresZoomAt390px) bandSummary[bandKey].legacyZoom++;
  if (diag.device.requiresZoom) bandSummary[bandKey].deviceZoom++;
  reports.push({ id: lvl.id, family: lvl.family, ...diag });
}

const deviceViewportMatrix = viewports.map(vp => {
  const ds = LEVELS.map(l => D.diagnoseUsability(E.compile(l.n, l.paths), vp).device);
  const devRisk = { low: 0, medium: 0, high: 0 };
  let sumCell = 0, sumGap = 0, sumTipGap = 0, sumAmbig = 0, sumMinZoom = 0, zoomCnt = 0;
  for (const d of ds) {
    devRisk[d.riskBand]++;
    sumCell += d.renderedCellCssPx;
    sumGap += d.renderedGapCssPx;
    sumTipGap += d.minTipGapCssPx;
    sumAmbig += d.ambiguousTouchRatio;
    sumMinZoom += d.minPracticalZoom;
    if (d.requiresZoom) zoomCnt++;
  }
  const cnt = ds.length;
  return {
    viewport: vp.name,
    widthCss: vp.width,
    dpr: vp.dpr,
    avgCellCssPx: Number((sumCell / cnt).toFixed(2)),
    minCellCssPx: Math.min(...ds.map(d => d.renderedCellCssPx)),
    avgStrokeToEdgeGapCssPx: Number((sumGap / cnt).toFixed(2)),
    avgTipGapCssPx: Number((sumTipGap / cnt).toFixed(2)),
    avgAmbiguousTouchRatio: Number((sumAmbig / cnt).toFixed(3)),
    avgMinPracticalZoom: Number((sumMinZoom / cnt).toFixed(2)),
    requiresZoomCount: zoomCnt,
    deviceRiskCounts: devRisk
  };
});

const minCellPx = Math.min(...reports.map(r => r.cellSizePx));
const maxClutter = Math.max(...reports.map(r => r.clutterScore));
const avgClutter = Number((reports.reduce((s, r) => s + r.clutterScore, 0) / reports.length).toFixed(3));
const avgDeviceClutter = Number((reports.reduce((s, r) => s + r.device.clutterScore, 0) / reports.length).toFixed(3));
const flagged = reports.filter(r => r.device.riskBand === 'high' && !r.device.denseExpertIntent).slice(0, 20);

const out = {
  totalAudited: LEVELS.length,
  viewportWidthPx: 390,
  riskCounts,
  requiresZoomAt390pxCount: requiresZoomCount,
  minCellSizePx: minCellPx,
  maxClutterScore: maxClutter,
  avgClutterScore: avgClutter,
  deviceAware390w: {
    riskCounts: deviceRiskCounts,
    requiresZoomCount: deviceRequiresZoomCount,
    denseExpertIntentCount: reports.filter(r => r.device.denseExpertIntent).length,
    unusableCrampedCount,
    avgDeviceClutterScore: avgDeviceClutter,
    avgRenderedCellCssPx: Number((reports.reduce((s, r) => s + r.device.renderedCellCssPx, 0) / reports.length).toFixed(2))
  },
  bandSummary,
  deviceViewportMatrix,
  sampleFlaggedBoards: flagged
};

const customOut = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../docs/analytics/USABILITY_DIAGNOSTICS.json');
fs.mkdirSync(path.dirname(customOut), { recursive: true });
fs.writeFileSync(customOut, JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  totalAudited: out.totalAudited,
  legacyRiskCounts: out.riskCounts,
  legacyRequiresZoom: out.requiresZoomAt390pxCount,
  avgClutterScore: out.avgClutterScore,
  deviceRiskCounts: out.deviceAware390w.riskCounts,
  deviceRequiresZoom: out.deviceAware390w.requiresZoomCount,
  unusableCrampedCount: out.deviceAware390w.unusableCrampedCount,
  avgDeviceClutterScore: out.deviceAware390w.avgDeviceClutterScore,
  bandSummary: out.bandSummary
}, null, 2));
