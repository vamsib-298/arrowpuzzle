'use strict';
/**
 * EXP-08 (HCI Touch Precision: Bayesian Dual-Gaussian Posterior [Bi & Zhai 2013] vs Linear Margin)
 * EXP-09 (Control Theory & Psychometrics: Current EMA vs NIS-Gated 1D Kalman vs Glicko-2 vs Hysteresis PID)
 * EXP-10 (Game Economics & CRDT Invariants: 365-Day Markov Economy + CRDT Commutativity/Associativity/Idempotency)
 * Isolated laboratory experiment — does NOT modify production code.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../../app/src/main/assets/engine.js');
const D = require('../../app/src/main/assets/dna.js');
const T = require('../../app/src/main/assets/touch.js');
const S = require('../../app/src/main/assets/services.js');
const G = require('../../app/src/main/assets/generator.js');

const ctx = {};
vm.runInNewContext(
  fs.readFileSync(path.resolve(__dirname, '../../app/src/main/assets/levels.js'), 'utf8') + '\nthis.LEVELS = LEVELS;',
  ctx
);
const LEVELS = ctx.LEVELS;

// =========================================================================
// EXP-08: Bayesian Gaussian Posterior Touch Arbitration (Bi & Zhai 2013) vs Current Touch.pickIndexed
// =========================================================================
function buildBoardTouchIndex(b, unit = 28, pad = 15) {
  const pt = c => [pad + (c % b.n) * unit, pad + Math.floor(c / b.n) * unit];
  const specs = b.arrows.map((p, id) => {
    const pts = p.map(pt);
    return { id, lines: [pts], headTri: T.arrowHeadTriangle(pts.at(-1), pts.at(-2), 7, 5) };
  });
  return { index: T.buildIndex(specs, { pad, gap: unit }), specs };
}

function pickBayesian(x, y, index, tolerance, sigmaSvg, { scale = 1, headBias = 0.84, minPosterior = 0.78 } = {}) {
  const pad = index.pad, cell = index.gap;
  const minBx = Math.floor((x - tolerance - pad) / cell);
  const maxBx = Math.floor((x + tolerance - pad) / cell);
  const minBy = Math.floor((y - tolerance - pad) / cell);
  const maxBy = Math.floor((y + tolerance - pad) / cell);
  const seen = new Set();
  const hits = [];
  const inv2Sig2 = 1 / (2 * sigmaSvg * sigmaSvg);

  for (let by = minBy; by <= maxBy; by++) {
    for (let bx = minBx; bx <= maxBx; bx++) {
      const list = index.buckets.get(bx + ',' + by);
      if (!list) continue;
      for (const itemIdx of list) {
        if (seen.has(itemIdx)) continue;
        seen.add(itemIdx);
        const item = index.items[itemIdx];
        const [minX, minY, maxX, maxY] = item.bbox;
        if (x < minX - tolerance || x > maxX + tolerance || y < minY - tolerance || y > maxY + tolerance) continue;
        let shaftDist = Infinity;
        for (const p of item.lines) for (let i = 1; i < p.length; i++) shaftDist = Math.min(shaftDist, T.segment(x, y, p[i - 1], p[i]));
        const headDist = item.headTri ? T.triangleDistance(x, y, item.headTri[0], item.headTri[1], item.headTri[2]) : Infinity;
        const rawDist = Math.min(shaftDist, headDist);
        if (rawDist > tolerance) continue;
        const effDist = headDist === 0 ? 0 : Math.min(shaftDist, headDist * headBias);
        hits.push({ id: item.id, effDist, rawDist, headDist, logLik: -(effDist * effDist) * inv2Sig2 });
      }
    }
  }
  if (!hits.length) return -1;
  hits.sort((a, b) => a.effDist - b.effDist || a.rawDist - b.rawDist);
  if (hits.length === 1) return hits[0].id;
  const maxL = hits[0].logLik;
  let sumExp = 0;
  for (const h of hits) sumExp += Math.exp(h.logLik - maxL);
  const posterior = 1 / sumExp;
  const clearHeadWin = hits[0].headDist === 0 && hits[1].headDist > sigmaSvg * 0.45;
  return (!clearHeadWin && posterior < minPosterior) ? -2 : hits[0].id;
}

function runTouchExperiment(viewportW, levelIndices) {
  const unit = 28, pad = 15;
  const rnd = G.random(20261128 + viewportW);
  // Box-Muller Gaussian finger noise (FFitts law dual-Gaussian, sigma = 7 CSS px)
  const randn = () => {
    const u1 = Math.max(1e-7, (rnd(1000000) + 1) / 1000001);
    const u2 = rnd(1000000) / 1000000;
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  const sigmaCss = 6.5;
  const stats = {
    linear_current: { intended: 0, wrong: 0, ambiguous: 0, miss: 0, total: 0 },
    bayesian_p78:   { intended: 0, wrong: 0, ambiguous: 0, miss: 0, total: 0 },
    bayesian_p85:   { intended: 0, wrong: 0, ambiguous: 0, miss: 0, total: 0 }
  };

  for (const idx of levelIndices) {
    const lvl = LEVELS[idx];
    const b = E.compile(lvl.n, lvl.paths);
    const span = 2 * pad + (b.n - 1) * unit;
    const stageW = Math.min(viewportW, 540) - 30;
    const stageH = Math.min(478, Math.max(200, 800 * 0.51 - 2));
    const scale = Math.min(stageW, stageH) / span;
    const cellCss = unit * scale;
    const tolCss = Math.max(12.5, Math.min(18, cellCss * 0.62));
    const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));
    const { index, specs } = buildBoardTouchIndex(b, unit, pad);

    for (const sp of specs) {
      const pts = sp.lines[0];
      const targets = [pts[pts.length - 1], pts[Math.floor(pts.length / 2)]];
      for (const [tx, ty] of targets) {
        for (let trial = 0; trial < 4; trial++) {
          const nx = tx + (randn() * sigmaCss) / scale;
          const ny = ty + (randn() * sigmaCss) / scale;
          const rLin = T.pickIndexed(nx, ny, index, tolCss / scale, gapCss / scale, { scale, headBias: 0.84 }).id;
          const rB78 = pickBayesian(nx, ny, index, tolCss / scale, sigmaCss / scale, { scale, headBias: 0.84, minPosterior: 0.78 });
          const rB85 = pickBayesian(nx, ny, index, tolCss / scale, sigmaCss / scale, { scale, headBias: 0.84, minPosterior: 0.85 });

          for (const [k, res] of [['linear_current', rLin], ['bayesian_p78', rB78], ['bayesian_p85', rB85]]) {
            const st = stats[k];
            st.total++;
            if (res === sp.id) st.intended++;
            else if (res === -2) st.ambiguous++;
            else if (res === -1) st.miss++;
            else st.wrong++;
          }
        }
      }
    }
  }
  const fmt = s => ({
    total: s.total,
    intendedRate: Number((s.intended / s.total).toFixed(4)),
    wrongArrowRate: Number((s.wrong / s.total).toFixed(4)),
    ambiguousRate: Number((s.ambiguous / s.total).toFixed(4)),
    missRate: Number((s.miss / s.total).toFixed(4))
  });
  return { viewportW, linear_current: fmt(stats.linear_current), bayesian_p78: fmt(stats.bayesian_p78), bayesian_p85: fmt(stats.bayesian_p85) };
}

const stratifiedIdx = Array.from({ length: 100 }, (_, i) => Math.min(999, i * 10));
const exp08 = [
  runTouchExperiment(320, stratifiedIdx),
  runTouchExperiment(360, stratifiedIdx),
  runTouchExperiment(390, stratifiedIdx)
];

// =========================================================================
// EXP-09: Control Theory & Psychometric Adaptive Difficulty Controllers
// Compare: Current EMA vs 1D NIS-Gated Kalman vs Glicko-2 vs Hysteresis PID
// =========================================================================
function perfFromOutcome(o) {
  if (!o.won) return 0.05;
  return Math.max(0.08, Math.min(1, 1.0 - o.mistakes * 0.26 - Math.min(2, o.hints) * 0.16 - Math.min(2, o.retries) * 0.22));
}

function runController(name, stepFn, initFn, cohortFn, steps = 30) {
  let st = initFn();
  const tiers = [], skills = [];
  let oscillations = 0, prevDelta = 0;
  for (let i = 0; i < steps; i++) {
    const out = cohortFn(i, st.tier);
    const prevTier = st.tier;
    st = stepFn(st, out);
    tiers.push(st.tier);
    skills.push(Number(st.skill.toFixed(3)));
    const d = st.tier - prevTier;
    if (d !== 0 && prevDelta !== 0 && Math.sign(d) !== Math.sign(prevDelta)) oscillations++;
    if (d !== 0) prevDelta = d;
  }
  return {
    controller: name,
    meanTier: Number((tiers.reduce((a, b) => a + b, 0) / tiers.length).toFixed(2)),
    finalTier: tiers.at(-1),
    oscillations,
    tierHistory: tiers
  };
}

// 1. Current EMA (PuzzleDNA.evaluateSkillStep)
const emaCtrl = {
  init: () => ({ skill: 1.0, confidence: 0.35, tier: 1, recoveryPending: false, lastPerf: 0.5, recentFamilies: [] }),
  step: (st, out) => D.evaluateSkillStep(st, { ...out, personalize: true })
};

// 2. 1D Scalar Kalman Filter with Normalized Innovation Squared (NIS) Adaptive Process Noise
const kalmanCtrl = {
  init: () => ({ skill: 1.0, P: 0.64, tier: 1, recoveryPending: false }),
  step: (st, out) => {
    const z = perfFromOutcome(out) * 4.0;
    const R = (!out.won || out.mistakes >= 2) ? 0.45 : 0.36;
    // Innovation & adaptive Q when NIS > 2.5 (regime shift detection!)
    const nu = z - st.skill;
    const S_base = st.P + 0.06 + R;
    const nis = (nu * nu) / S_base;
    const Q = nis > 2.5 ? 0.28 : 0.05;
    const P_pred = st.P + Q;
    const K = P_pred / (P_pred + R);
    const nextSkill = Math.max(0, Math.min(4, st.skill + K * nu));
    const nextP = (1 - K) * P_pred;
    const rec = !out.won || out.mistakes >= 2 || out.retries >= 1 || out.hints >= 2;
    let nextTier = st.tier;
    if (rec || nextSkill <= st.tier - 0.45) nextTier = Math.max(0, st.tier - 1);
    else if (perfFromOutcome(out) >= 0.78 && out.mistakes === 0 && out.retries === 0 && nextSkill >= st.tier + 0.55) nextTier = Math.min(4, st.tier + 1);
    return { skill: nextSkill, P: nextP, tier: nextTier, recoveryPending: rec };
  }
};

// 3. Glicko-2 inspired Skill + RD + Volatility Estimator (Glickman 1999/2012)
const glickoCtrl = {
  init: () => ({ skill: 1.0, mu: 0.0, phi: 1.2, sigma: 0.06, tier: 1, recoveryPending: false }),
  step: (st, out) => {
    const s = perfFromOutcome(out); // continuous outcome in [0, 1]
    const oppMu = (st.tier - 2) * 0.85;
    const oppPhi = 0.5;
    const g = 1 / Math.sqrt(1 + (3 * oppPhi * oppPhi) / (Math.PI * Math.PI));
    const E_val = 1 / (1 + Math.exp(-g * (st.mu - oppMu)));
    const v = 1 / (g * g * E_val * (1 - E_val) + 1e-6);
    const phiStar = Math.hypot(st.phi, st.sigma);
    const nextPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
    const nextMu = Math.max(-2.4, Math.min(2.4, st.mu + nextPhi * nextPhi * g * (s - E_val)));
    const nextSkill = Math.max(0, Math.min(4, 2.0 + nextMu * 0.95));
    const rec = !out.won || out.mistakes >= 2 || out.retries >= 1 || out.hints >= 2;
    let nextTier = st.tier;
    if (rec || nextSkill <= st.tier - 0.5) nextTier = Math.max(0, st.tier - 1);
    else if (s >= 0.78 && out.mistakes === 0 && out.retries === 0 && nextSkill >= st.tier + 0.55) nextTier = Math.min(4, st.tier + 1);
    return { skill: nextSkill, mu: nextMu, phi: Math.max(0.28, Math.min(1.5, nextPhi)), sigma: st.sigma, tier: nextTier, recoveryPending: rec };
  }
};

// 4. Discrete Hysteresis PID Controller with Anti-Windup
const pidCtrl = {
  init: () => ({ skill: 1.0, integral: 0, prevErr: 0, tier: 1, recoveryPending: false }),
  step: (st, out) => {
    const targetPerf = 0.72; // target flow-channel success score
    const p = perfFromOutcome(out);
    const err = p - targetPerf;
    const integral = Math.max(-1.5, Math.min(1.5, st.integral * 0.85 + err));
    const deriv = err - st.prevErr;
    const u = 0.9 * err + 0.25 * integral + 0.15 * deriv;
    const nextSkill = Math.max(0, Math.min(4, st.skill + u));
    const rec = !out.won || out.mistakes >= 2 || out.retries >= 1 || out.hints >= 2;
    let nextTier = st.tier;
    if (rec || nextSkill <= st.tier - 0.5) nextTier = Math.max(0, st.tier - 1);
    else if (p >= 0.78 && out.mistakes === 0 && out.retries === 0 && nextSkill >= st.tier + 0.55) nextTier = Math.min(4, st.tier + 1);
    return { skill: nextSkill, integral, prevErr: err, tier: nextTier, recoveryPending: rec };
  }
};

const cohorts = {
  beginner: i => ({ won: i % 3 !== 2, mistakes: i % 2 === 0 ? 2 : 1, hints: i % 2, retries: i % 3 === 2 ? 1 : 0 }),
  expert: i => ({ won: true, mistakes: i === 15 ? 1 : 0, hints: 0, retries: 0 }),
  inconsistent: i => (i % 4 < 2 ? { won: true, mistakes: 0, hints: 0, retries: 0 } : { won: i % 4 === 2, mistakes: 2, hints: 1, retries: i % 4 === 3 ? 1 : 0 }),
  improving: i => (i < 10 ? { won: i % 2 === 0, mistakes: 2, hints: 1, retries: 0 } : { won: true, mistakes: i < 15 ? 1 : 0, hints: 0, retries: 0 }),
  playstyle_shift: i => (i < 14 ? { won: true, mistakes: 0, hints: 0, retries: 0 } : { won: true, mistakes: 1, hints: 1, retries: 0 })
};

const exp09 = {};
for (const [cName, cFn] of Object.entries(cohorts)) {
  exp09[cName] = [
    runController('current_ema', emaCtrl.step, emaCtrl.init, cFn),
    runController('kalman_nis', kalmanCtrl.step, kalmanCtrl.init, cFn),
    runController('glicko2', glickoCtrl.step, glickoCtrl.init, cFn),
    runController('pid_antiwindup', pidCtrl.step, pidCtrl.init, cFn)
  ].map(r => ({ controller: r.controller, meanTier: r.meanTier, finalTier: r.finalTier, oscillations: r.oscillations }));
}

// =========================================================================
// EXP-10: Game Economy Markov Simulation + Formal CRDT Law Verification
// =========================================================================
// 10A. Formal CRDT Property Test on AtlasServices.mergeEntitlements (Commutativity, Associativity, Idempotency)
const crdtTests = (() => {
  let commFailures = 0, assocFailures = 0, idemFailures = 0;
  let sampleFailure = null;
  const rnd = G.random(9991);
  const skus = ['remove_ads', 'theme_bundle', 'founder_pass'];
  const states = ['owned', 'refunded', 'revoked'];
  const genEnt = () => {
    const owned = {};
    for (const sku of skus) {
      if (rnd(2)) {
        owned[sku] = { sku, txnId: 't' + rnd(50), state: states[rnd(3)], updatedAt: 1000 + rnd(500) };
      }
    }
    return { adFree: false, owned, pendingTxns: {}, restoredAt: rnd(1000) };
  };
  for (let i = 0; i < 200; i++) {
    const a = genEnt(), b = genEnt(), c = genEnt();
    const ab = S.mergeEntitlements(a, b);
    const ba = S.mergeEntitlements(b, a);
    if (JSON.stringify(ab) !== JSON.stringify(ba)) {
      commFailures++;
      if (!sampleFailure) sampleFailure = { a: a.owned, b: b.owned, mergeAB: ab.owned, mergeBA: ba.owned };
    }
    const ab_c = S.mergeEntitlements(ab, c);
    const a_bc = S.mergeEntitlements(a, S.mergeEntitlements(b, c));
    if (JSON.stringify(ab_c) !== JSON.stringify(a_bc)) assocFailures++;
    const aa = S.mergeEntitlements(a, a);
    if (JSON.stringify(aa.owned) !== JSON.stringify(a.owned)) idemFailures++;
  }
  return { trials: 200, commutativityFailures: commFailures, associativityFailures: assocFailures, idempotencyFailures: idemFailures, counterexample: sampleFailure };
})();

// 10B. 365-Day Discrete-Time Economy & Fairness Invariant Simulation
function simulateEconomy365() {
  const archetypes = [
    { name: 'free_no_ads_casual', sessionsPerWeek: 4, boardsPerSession: 3, adOptIn: false, buyRemoveAdsDay: null },
    { name: 'free_ad_supported_regular', sessionsPerWeek: 6, boardsPerSession: 5, adOptIn: true, buyRemoveAdsDay: null },
    { name: 'converted_adfree_day14', sessionsPerWeek: 6, boardsPerSession: 6, adOptIn: true, buyRemoveAdsDay: 14 },
    { name: 'hardcore_daily_free', sessionsPerWeek: 7, boardsPerSession: 10, adOptIn: false, buyRemoveAdsDay: null }
  ];
  const rows = [];
  for (const arch of archetypes) {
    const book = { entitlements: { adFree: false, owned: {}, pendingTxns: {}, restoredAt: 0 } };
    const pm = S.createPurchaseStateMachine(book);
    const ad = S.createAdAdapter({ cooldownMs: 180000, maxPerHour: 4 });
    ad.setConsent(arch.adOptIn ? 'non_personalized' : 'denied');
    let xp = 0, wins = 0, interstitialsShown = 0, interstitialsBlocked = 0;
    const ledger = new Set();
    let clockMs = 1700000000000;
    for (let day = 1; day <= 365; day++) {
      if (arch.buyRemoveAdsDay === day) {
        pm.commitPurchase('remove_ads', 'txn-day14', 'tok');
        ad.setAdFree(book.entitlements.adFree);
      }
      if ((day % 7) < arch.sessionsPerWeek) {
        // Daily board (+40 XP + 15 win XP)
        const dk = 'daily:' + day;
        if (!ledger.has(dk)) { ledger.add(dk); xp += 40; }
        for (let b = 0; b < arch.boardsPerSession; b++) {
          wins++;
          const wk = 'win:' + wins;
          if (!ledger.has(wk)) { ledger.add(wk); xp += 15; }
          clockMs += 110000; // ~110s per board
          const res = ad.recordInterstitial('level_complete', clockMs);
          if (res.shown) interstitialsShown++;
          else interstitialsBlocked++;
        }
      }
      clockMs += 86400000;
    }
    rows.push({
      archetype: arch.name,
      days: 365,
      totalWins: wins,
      finalXp: xp,
      xpInflationUnbounded: true,
      interstitialsShown,
      interstitialsPerActiveSession: Number((interstitialsShown / Math.max(1, (365 * arch.sessionsPerWeek) / 7)).toFixed(2)),
      nonCoercivePlayPreserved: wins > 0 && (arch.adOptIn || interstitialsShown === 0),
      adFreeEnforcedPostPurchase: arch.buyRemoveAdsDay === null ? null : book.entitlements.adFree
    });
  }
  return rows;
}

const out = {
  exp08_touch_bayesian_vs_linear: exp08,
  exp09_adaptive_controllers: exp09,
  exp10_crdt_verification: crdtTests,
  exp10_economy_365d: simulateEconomy365()
};
fs.writeFileSync(path.join(__dirname, 'results_exp08_exp10.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
