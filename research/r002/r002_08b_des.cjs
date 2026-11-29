'use strict';
/**
 * R002-08b (agent E08-DES): discrete-event simulation + Monte Carlo + renewal-reward model of the REAL
 * Arrow Atlas resource system (XP ledger, achievements, lives, hints, daily, entitlements, ad cadence).
 * Research only. Production files are read (and the XP functions are executed from game.js source text in a
 * vm sandbox), never modified.
 *
 * Reproduce (full):  node .work\swarm\slot.cjs cpu --tag E08-DES -- node research\r002\r002_08b_des.cjs
 * Smoke test:        node research\r002\r002_08b_des.cjs --quick
 * Output: research\r002\results_r002_08b_des.json (or ..._quick.json with --quick)
 *
 * Every behaviour parameter below (session rate, think time, mistake rate, ...) is an ASSUMPTION, not a
 * measurement. Only the reward amounts, life counts, ad cooldown/cap and key structure come from code.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');
const ASSETS = path.join(ROOT, 'app', 'src', 'main', 'assets');
const QUICK = process.argv.includes('--quick');
const realNow = () => Number(process.hrtime.bigint() / 1000000n);
const T_START = realNow();

const E = require(path.join(ASSETS, 'engine.js'));
const M = require(path.join(ASSETS, 'mechanics.js'));
const S = require(path.join(ASSETS, 'services.js'));
const D = require(path.join(ASSETS, 'dna.js'));
const W = require(path.join(ASSETS, 'workshop.js'));
const ST = require(path.join(ASSETS, 'studio.js'));
const { LEVELS } = require('./r002_02_proof_audit.cjs');

const rel = f => path.relative(ROOT, f).split(path.sep).join('\\');
const srcCache = new Map();
function src(name) {
  if (!srcCache.has(name)) srcCache.set(name, fs.readFileSync(path.join(ASSETS, name), 'utf8'));
  return srcCache.get(name);
}
function grepLines(name, re) {
  const out = [];
  src(name).split(/\r?\n/).forEach((l, i) => { if (re.test(l)) out.push({ at: 'app\\src\\main\\assets\\' + name + ':' + (i + 1), code: l.trim().slice(0, 240) }); });
  return out;
}

// ---------------------------------------------------------------- PRNG / stats helpers
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (a, b) => (Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x632BE5AB, 0xC2B2AE35)) >>> 0;
function normal(rnd) { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); }
function lognormMean(rnd, mean, sigma) { return mean * Math.exp(sigma * normal(rnd) - sigma * sigma / 2); }
function poisson(rnd, lam) {
  if (lam <= 0) return 0;
  if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * normal(rnd)));
  const L = Math.exp(-lam); let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const r4 = x => (x === null || x === undefined || !Number.isFinite(x) ? x : Math.round(x * 1e4) / 1e4);
function summarize(xs) {
  const v = xs.filter(Number.isFinite);
  const n = v.length;
  if (!n) return { n: 0 };
  const mean = v.reduce((s, x) => s + x, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  const se = sd / Math.sqrt(n);
  const s = v.slice().sort((a, b) => a - b);
  return { n, mean: r4(mean), se: r4(se), ci95: [r4(mean - 1.96 * se), r4(mean + 1.96 * se)], p10: r4(quantile(s, 0.1)), p50: r4(quantile(s, 0.5)), p90: r4(quantile(s, 0.9)), min: r4(s[0]), max: r4(s[n - 1]) };
}
// Renewal-reward ratio estimator sum(X)/sum(T) over i.i.d. trajectories with delta-method standard error.
function ratioEstimate(X, T) {
  const n = X.length, sx = X.reduce((a, b) => a + b, 0), st = T.reduce((a, b) => a + b, 0);
  const R = st ? sx / st : NaN, mt = st / n;
  let v = 0;
  for (let i = 0; i < n; i++) v += (X[i] - R * T[i]) ** 2;
  const se = n > 1 && mt ? Math.sqrt(v / (n - 1) / n) / mt : NaN;
  return { ratio: r4(R), se: r4(se), ci95: [r4(R - 1.96 * se), r4(R + 1.96 * se)] };
}

// ---------------------------------------------------------------- 1. resource inventory from code
function inventory() {
  const g = 'game.js', s = 'services.js';
  const items = {
    xp_store: grepLines(g, /^\s*xp: 0,$/),
    xp_grantReward: grepLines(g, /^function grantReward|book\.ledger\[txnId\] = |book\.xp \+= xpAmount|if \(!txnId \|\| book\.ledger\[txnId\]\) return false/),
    xp_sources: grepLines(g, /grantReward\('(win|daily|shape|ach)/),
    xp_achievements: grepLines(g, /^\s*\{ id: '[a-z_0-9]+', name: /),
    xp_mergeRecompute: grepLines(s, /base\.xp = Object\.values\(base\.ledger\)/),
    xp_sinks_any_decrement: grepLines(g, /book\.xp\s*(-=|=\s*[^=])/),
    lives_initial: [...grepLines('engine.js', /lives:3,mode/), ...grepLines('mechanics.js', /^\s*lives: 3,$/)],
    lives_decrement: [...grepLines('engine.js', /next\.lives=Math\.max\(0,next\.lives-1\)/), ...grepLines('mechanics.js', /lives: Math\.max\(0, cur\.lives - 1\)/)],
    lives_restore_undo_restart: [...grepLines('engine.js', /type==='restart'|next\.lives=last\.lives/), ...grepLines('mechanics.js', /uiFromRaw\(puzzle\.initial, 3,|cur = \{ \.\.\.last\.snapshot/)],
    lives_unlimited_modes: [...grepLines(g, /function unlimited\(\)|'∞  Unlimited'/), ...grepLines('engine.js', /\['zen','flow'\]\.includes\(s\.mode\)/)],
    out_of_lives_panel: grepLines(g, /panel\('Out of lives'|\['Undo last attempt', undo\]|\['Retry puzzle', restart\]|\['Continue in Zen mode'/),
    hints: grepLines(g, /^by\('hint'\)\.onclick|boardHints\+\+|if \(sheet\.open \|\| Engine\.status\(state\) !== 'playing'\) return;$|book\.mastery\.hintsUsed\+\+/),
    daily: grepLines(g, /function dailyIndex|function today|grantReward\('daily:'|book\.dailyDates\.push|function key\(\)/),
    entitlements_catalog: grepLines(s, /remove_ads: \{|theme_bundle: \{|founder_pass: \{|const adFreeOf|function hasThemeEntitlement/),
    theme_picker_ungated: grepLines(g, /for \(const \[v, name\] of Object\.entries\(themes\)\)|select\.onchange = \(\) => \{ book\.prefs\.theme/),
    ads_adapter: grepLines(s, /function createAdAdapter|if \(impressions\.length >= maxPerHour\)|now - impressions\.at\(-1\) < cooldownMs|boundary !== 'level_complete'|const impressions = \[\]|requestRewarded\(txnId/),
    ads_game_wiring: grepLines(g, /adAdapter/),
    mastery_gate: grepLines(g, /if \(firstWin && book\.analytics !== false && book\.prefs\.analytics\)|\['analytics', 'Local mastery stats'\]/)
  };
  const count = (name, re) => (src(name).match(re) || []).length;
  const absent = {
    recordInterstitial_calls_in_game_js: count('game.js', /recordInterstitial\s*\(/g),
    requestRewarded_calls_in_game_js: count('game.js', /requestRewarded\s*\(/g),
    hasThemeEntitlement_calls_in_game_js: count('game.js', /hasThemeEntitlement\s*\(/g),
    coin_or_gem_or_energy_words_in_game_js: count('game.js', /\b(coins?|gems?|energy|currency|wallet)\b/gi),
    streak_words_in_game_js: count('game.js', /streak/gi),
    boardHints_comparisons_in_game_js: count('game.js', /boardHints\s*(<|>|<=|>=|===|!==)\s*\d/g),
    xp_spend_or_decrement_in_game_js: count('game.js', /book\.xp\s*-=/g),
    lives_field_in_profile_defaults: /\blives\b/.test(src('game.js').slice(src('game.js').indexOf('const defaults'), src('game.js').indexOf('const ACHIEVEMENTS'))) ? 1 : 0
  };
  return { items, absent };
}

// ---------------------------------------------------------------- 2. zero-credit lockout proof checks
function kahnAcyclic(b) {
  const n = b.arrows.length, indeg = new Int32Array(n);
  for (let u = 0; u < n; u++) for (const v of b.unlocks[u]) indeg[v]++;
  const q = []; for (let u = 0; u < n; u++) if (!indeg[u]) q.push(u);
  let seen = 0;
  while (q.length) { const u = q.pop(); seen++; for (const v of b.unlocks[u]) if (--indeg[v] === 0) q.push(v); }
  return seen === n;
}
const ADV = ST.ADVENTURE_CHAPTERS.flatMap(c => c.levels);
function lockoutProof(boards) {
  const r = { boards: boards.length, acyclicBlockerGraph: 0, hintPolicySolves: 0, initiallyBlockedArrowsTested: 0, lostReached: 0, undoFromLostPlayable: 0, undoRestoresOneLife: 0, restartFromLostPlayable: 0, restartRestoresThreeLives: 0, zenNeverLoses: 0, zenAttemptsTested: 0, hintAvailableAfterRestart: 0, failures: [] };
  boards.forEach((b, i) => {
    if (kahnAcyclic(b)) r.acyclicBlockerGraph++; else r.failures.push({ board: i, kind: 'cyclic' });
    let s = E.initial(b, 'classic'), guard = 0;
    while (E.status(s) === 'playing' && guard++ < 200) {
      const id = E.hint(b, s); if (id < 0) break;
      s = E.dispatch(b, s, { seq: s.serial + 1, type: 'attempt', id }).state;
    }
    if (E.status(s) === 'won') r.hintPolicySolves++; else r.failures.push({ board: i, kind: 'hint_policy_stuck' });
    const s0 = E.initial(b, 'classic');
    const blocked = b.arrows.map((_, id) => id).filter(id => b.blockers[id].some(x => s0.live[x]));
    for (const id of blocked) {
      r.initiallyBlockedArrowsTested++;
      let s1 = s0;
      for (let k = 0; k < 3; k++) s1 = E.dispatch(b, s1, { seq: s1.serial + 1, type: 'attempt', id }).state;
      if (E.status(s1) !== 'lost') { r.failures.push({ board: i, id, kind: 'not_lost_after_3' }); continue; }
      r.lostReached++;
      const u = E.dispatch(b, s1, { seq: s1.serial + 1, type: 'undo' });
      if (u.event === 'undone' && E.status(u.state) === 'playing') r.undoFromLostPlayable++;
      if (u.state.lives === 1) r.undoRestoresOneLife++;
      const rs = E.dispatch(b, s1, { seq: s1.serial + 1, type: 'restart' });
      if (rs.event === 'restarted' && E.status(rs.state) === 'playing') r.restartFromLostPlayable++;
      if (rs.state.lives === 3) r.restartRestoresThreeLives++;
      if (E.hint(b, rs.state) >= 0) r.hintAvailableAfterRestart++;
      let z = E.initial(b, 'zen');
      for (let k = 0; k < 10; k++) { z = E.dispatch(b, z, { seq: z.serial + 1, type: 'attempt', id }).state; r.zenAttemptsTested++; }
      if (z.lives === 3 && E.status(z) === 'playing') r.zenNeverLoses++;
    }
  });
  // Rules-2 adventure levels through the real Mechanics session.
  const adv = { levels: 0, rules2: 0, hintPolicySolves: 0, lostReached: 0, undoFromLostPlayable: 0, restartFromLostPlayable: 0, unlimitedNeverLoses: 0, noBlockedArrowAtStart: 0 };
  for (const lv of ADV) {
    adv.levels++;
    if ((lv.rules || 1) !== 2) continue;
    adv.rules2++;
    const pz = M.compile(lv);
    let ses = M.createSession(pz, false), g = 0;
    while (ses.getState().live.includes(true) && g++ < 200) {
      const h = ses.hint(); if (h.id < 0) break;
      ses.dispatch({ seq: ses.getState().serial + 1, type: h.type === 'escape' ? 'attempt' : h.type, id: h.id });
    }
    if (!ses.getState().live.includes(true)) adv.hintPolicySolves++;
    // find an arrow that is blocked at the start
    let found = -1;
    for (let id = 0; id < pz.count && found < 0; id++) {
      const t = M.createSession(pz, false);
      if (t.dispatch({ seq: 1, type: 'attempt', id }).event === 'blocked') found = id;
    }
    if (found < 0) { adv.noBlockedArrowAtStart++; continue; }
    const t = M.createSession(pz, false);
    for (let k = 0; k < 3; k++) t.dispatch({ seq: t.getState().serial + 1, type: 'attempt', id: found });
    if (t.getState().lives === 0) adv.lostReached++;
    if (t.dispatch({ seq: t.getState().serial + 1, type: 'undo' }).event === 'undone' && t.getState().lives > 0) adv.undoFromLostPlayable++;
    for (let k = 0; k < 2; k++) t.dispatch({ seq: t.getState().serial + 1, type: 'attempt', id: found });
    if (t.dispatch({ seq: t.getState().serial + 1, type: 'restart' }).event === 'restarted' && t.getState().lives === 3) adv.restartFromLostPlayable++;
    const zz = M.createSession(pz, true);
    for (let k = 0; k < 10; k++) zz.dispatch({ seq: zz.getState().serial + 1, type: 'attempt', id: found });
    if (zz.getState().lives === 3) adv.unlimitedNeverLoses++;
  }
  r.adventure = adv;
  return r;
}

// ---------------------------------------------------------------- 3. real XP functions from game.js in a vm sandbox
function extractBlock(code, marker) {
  const start = code.indexOf(marker);
  if (start < 0) throw Error('marker not found: ' + marker);
  let from = start + marker.length - 1;
  if (marker.startsWith('function')) {
    // skip the parameter list (it may contain default values such as `meta = {}`)
    let p = 0;
    for (let j = code.indexOf('(', start); j < code.length; j++) { if (code[j] === '(') p++; else if (code[j] === ')' && --p === 0) { from = j; break; } }
  }
  const open = code.indexOf(marker.trim().endsWith('[') ? '[' : '{', from);
  const openCh = code[open], closeCh = openCh === '[' ? ']' : '}';
  let depth = 0, i = open, quote = null;
  for (; i < code.length; i++) {
    const c = code[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '\'' || c === '"' || c === '`') { quote = c; continue; }
    if (c === openCh) depth++;
    else if (c === closeCh && --depth === 0) break;
  }
  let end = i + 1;
  if (code[end] === ';') end++;
  const line = code.slice(0, start).split('\n').length, endLine = code.slice(0, end).split('\n').length;
  return { text: code.slice(start, end), at: 'app\\src\\main\\assets\\game.js:' + line + '-' + endLine };
}
const GAME_PIECES = ['const defaults = {', 'const ACHIEVEMENTS = [', 'function grantReward(', 'function checkAchievements(', 'function save('];
function buildSandbox() {
  const code = src('game.js');
  const pieces = GAME_PIECES.map(m => extractBlock(code, m));
  const clock = { now: 0 };
  const ctx = {
    Engine: E, Generator: require(path.join(ASSETS, 'generator.js')), Date: { now: () => clock.now },
    persist() { ctx.__persistCalls++; }, __persistCalls: 0,
    boardSignature: () => 'sim',
    today: () => new globalThis.Date(clock.now).toISOString().slice(0, 10),
    book: null, board: null, state: null, sessionKey: '', index: 0, activeDna: null, activeShapeName: '', activeCampaignId: null,
    boardHints: 0, boardRetries: 0, endlessTier: 1, highestQuarter: 0, cam: { z: 1, x: 0, y: 0 }, timeLeft: 90
  };
  vm.createContext(ctx);
  vm.runInContext(pieces.map(p => p.text).join('\n'), ctx, { filename: 'game.js-extract' });
  const realGrant = ctx.grantReward;
  const freshBook = () => vm.runInContext('JSON.parse(JSON.stringify(defaults))', ctx);
  const achievements = vm.runInContext('ACHIEVEMENTS.map(a => ({ id: a.id, xp: a.xp }))', ctx);
  return { ctx, clock, realGrant, freshBook, achievements, pieces: pieces.map(p => ({ at: p.at, chars: p.text.length })) };
}

// ---------------------------------------------------------------- board catalogue (real boards)
const CLASSIC = [];
function classicInfo(i) {
  if (!CLASSIC[i]) {
    const L = LEVELS[i]; const b = E.compile(L.n, L.paths); const d = D.extract(b);
    CLASSIC[i] = { rules: 1, b, dna: { depth: d.depth, bends: { total: d.bends.total } } };
  }
  return CLASSIC[i];
}
const ART = [];
function artInfo(i) {
  if (!ART[i]) {
    const shape = W.shapes[i % W.shapes.length];
    const cand = W.silhouette(i + 123, shape, 6 + (i % 5), Math.min(4, 1 + Math.floor(i / 4)));
    const b = W.valid(cand) ? cand : classicInfo(i % LEVELS.length).b;
    const d = D.extract(b);
    ART[i] = { rules: 1, b, dna: { depth: d.depth, bends: { total: d.bends.total } }, shape };
  }
  return ART[i];
}
const ADVI = [];
function advInfo(i) {
  if (!ADVI[i]) {
    const lv = ADV[i];
    if ((lv.rules || 1) === 2) { const pz = M.compile(lv); ADVI[i] = { rules: 2, pz, dna: null, count: pz.count }; }
    else { const b = E.compile(lv.n, lv.paths); const d = D.extract(b); ADVI[i] = { rules: 1, b, dna: { depth: d.depth, bends: { total: d.bends.total } } }; }
  }
  return ADVI[i];
}
// ASSUMPTION: endless boards are stood in by shipped classic boards (real Workshop.choose output depends on the
// adaptive state and is not needed for the economy: every new endless win is worth the same 15 XP).
const endlessInfo = i => classicInfo((i * 7 + 3) % LEVELS.length);
const dailyIndexOf = date => Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000) % LEVELS.length; // game.js:231
const utcDate = t => new Date(t).toISOString().slice(0, 10);

// ---------------------------------------------------------------- 4. the discrete-event simulator
const BASE = Object.freeze({
  days: 30,
  sessionsPerDay: 2.0, // ASSUMPTION Poisson mean sessions per local day
  sessionMin: 12, // ASSUMPTION mean planned session length (lognormal, sigma 0.6)
  secPerArrow: 6, // ASSUMPTION mean think time per action (lognormal, sigma 0.5)
  mistakeP: 0.06, // ASSUMPTION P(an unhinted action taps a blocked arrow | one exists)
  undoProb: 0.10, // ASSUMPTION P(immediately undo a blocked tap)
  hintsPerBoard: 0.5, // ASSUMPTION Poisson mean hints requested per board load
  dailyProb: 0.6, // ASSUMPTION P(play the Daily first in a session if today's Daily not yet credited)
  coldStartProb: 0.5, // ASSUMPTION P(a session starts a new app process => new in-memory ad adapter)
  lossQuitProb: 0.15, // ASSUMPTION response to "Out of lives": quit session
  lossZenProb: 0.10, // ASSUMPTION response: "Continue in Zen mode"
  lossUndoProb: 0.30, // ASSUMPTION response: "Undo last attempt" (rest: "Retry puzzle")
  replayProb: 0.05, // ASSUMPTION P("Play again" after a win) -> exercises duplicate grants
  modeMix: { classic: 0.75, endless: 0.10, art: 0.10, adventure: 0.05 }, // ASSUMPTION
  tzOffsetMin: 330, // ASSUMPTION player clock UTC+05:30 (Daily uses the UTC date, game.js:229-231)
  wakeFromMin: 7 * 60, wakeToMin: 23 * 60 + 30, // ASSUMPTION sessions start uniformly in local 07:00-23:30
  analytics: true, // game.js default prefs.analytics: true
  adConsent: 'non_personalized', // hypothetical: ads allowed
  wireAds: true // HYPOTHETICAL wiring of recordInterstitial at level_complete (no call site exists in game.js)
});

function makeSim(SB) {
  const { ctx, clock, realGrant, freshBook, achievements } = SB;
  const achIds = achievements.map(a => a.id);

  return function simulateTrajectory(P, seed, detail = false) {
    const rnd = mulberry32(seed);
    const book = freshBook();
    book.prefs.analytics = P.analytics;
    ctx.book = book;
    const inv = { grantCalls: 0, grantsOk: 0, duplicateRejected: 0, xpDeltaMismatch: 0, grantedTwice: 0, livesOutOfRange: 0, zenLifeLost: 0, lockouts: 0, lostStatesChecked: 0, fullChecks: 0, xpNeLedgerSum: 0, achNeLedger: 0, winsNeLedger: 0, dailyNeLedger: 0, shapesNeLedger: 0, mergeXpMismatch: 0, mergeNotIdempotent: 0, xpDecreased: 0, dailyCreditNotBoardDate: 0, actionCapHit: 0, rules2DeadEnds: 0 };
    const grantedOk = new Set();
    ctx.grantReward = function (txnId, xp, meta) {
      inv.grantCalls++;
      const before = book.xp, had = Object.hasOwn(book.ledger, txnId);
      const ok = realGrant(txnId, xp, meta);
      if (ok) {
        inv.grantsOk++;
        if (had || grantedOk.has(txnId)) inv.grantedTwice++;
        grantedOk.add(txnId);
        if (book.xp !== before + xp) inv.xpDeltaMismatch++;
      } else {
        inv.duplicateRejected++;
        if (book.xp !== before) inv.xpDeltaMismatch++;
      }
      return ok;
    };
    const L0 = Date.UTC(2026, 0, 5) - P.tzOffsetMin * 60000; // local midnight of day 0, in UTC ms
    const progress = { classic: { index: 0, st: null }, zen: { index: 0, st: null }, endless: { index: 0, st: null }, art: { index: 0, st: null }, adventure: { index: 0, st: null }, daily: {} };
    let adventureDone = false, classicDone = false;
    let adapter = null;
    const adTimes = [];
    const m = { playMs: 0, sessions: 0, boardsLoaded: 0, livesBoardsLoaded: 0, wins: 0, outOfLives: 0, outOfLivesPanels: 0, mistakes: 0, hints: 0, undos: 0, retries: 0, zenSwitches: 0, quitsOnLoss: 0, coldStarts: 0, dailyWins: 0, dailyMidnightCross: 0, replays: 0 };
    const achAt = {};
    const xpByDay = [];
    let lastXp = 0;

    function lives(st) {
      if (!Number.isInteger(st.lives) || st.lives < 0 || st.lives > 3) inv.livesOutOfRange++;
    }
    function callSave(mode, key, idx, info, st, shapeName) {
      book.mode = mode;
      ctx.board = { rules: info.rules, arrows: info.rules === 2 ? new Array(info.count) : info.b.arrows };
      ctx.state = { live: st.live, history: st.history || [], paused: false, lives: st.lives };
      ctx.sessionKey = key; ctx.index = idx; ctx.activeDna = info.dna; ctx.activeShapeName = shapeName || '';
      const before = new Set(Object.keys(book.achievements));
      const dailyBefore = new Set(book.dailyDates);
      ctx.save();
      for (const a of achIds) if (!before.has(a) && book.achievements[a]) achAt[a] = { day: Math.floor((clock.now - L0) / 86400000), playMin: r4(m.playMs / 60000), wins: m.wins };
      if (mode === 'daily') {
        for (const d of book.dailyDates) if (!dailyBefore.has(d) && 'daily/' + d !== key) inv.dailyCreditNotBoardDate++;
      }
    }
    function think() { const dt = lognormMean(rnd, P.secPerArrow * 1000, 0.5); clock.now += dt; m.playMs += dt; }
    function spend(ms) { clock.now += ms; m.playMs += ms; }

    // Plays (or resumes) one board. Returns { result: 'won'|'quit'|'zen'|'timeout' }.
    function playBoard(mode, sessionEnd) {
      const loadDate = utcDate(clock.now);
      const key = mode === 'daily' ? 'daily/' + loadDate : mode;
      const idx = mode === 'daily' ? dailyIndexOf(loadDate) : progress[mode].index;
      const info = mode === 'daily' || mode === 'classic' || mode === 'zen' ? classicInfo(idx % LEVELS.length)
        : mode === 'art' ? artInfo(idx) : mode === 'adventure' ? advInfo(idx) : endlessInfo(idx);
      const shapeName = mode === 'art' ? info.shape : '';
      const unlimited = mode === 'zen';
      const slot = mode === 'daily' ? (progress.daily[key] || (progress.daily[key] = { index: idx, st: null })) : progress[mode];
      m.boardsLoaded++; if (!unlimited) m.livesBoardsLoaded++;
      let hintsLeft = poisson(rnd, P.hintsPerBoard);      if (info.rules === 2) return playRules2(mode, key, idx, info, slot, sessionEnd);
      const b = info.b;
      let st = slot.st || E.initial(b, unlimited ? 'zen' : mode);
      const go = (type, id) => { const r = E.dispatch(b, st, { seq: st.serial + 1, type, id }); st = r.state; lives(st); if (unlimited && st.lives !== 3) inv.zenLifeLost++; return r; };
      let guard = 0;
      while (true) {
        if (++guard > 5000) { inv.actionCapHit++; slot.st = st; return { result: 'quit' }; }
        const status = E.status(st);
        if (status === 'won') break;
        if (status === 'lost') {
          inv.lostStatesChecked++;
          const canUndo = E.dispatch(b, st, { seq: st.serial + 1, type: 'undo' }).event === 'undone';
          const canRestart = E.dispatch(b, st, { seq: st.serial + 1, type: 'restart' }).event === 'restarted';
          if (!canUndo && !canRestart) inv.lockouts++;
          if (!slot.lostCounted) { m.outOfLives++; slot.lostCounted = true; }
          m.outOfLivesPanels++;
          const u = rnd();
          if (u < P.lossQuitProb) { m.quitsOnLoss++; slot.st = st; return { result: 'quit' }; }
          if (u < P.lossQuitProb + P.lossZenProb) {
            m.zenSwitches++; slot.st = st;
            progress.zen.index = idx % LEVELS.length; progress.zen.st = null; // game.js:1057 load(index) in Zen
            return { result: 'zen' };
          }
          if (u < P.lossQuitProb + P.lossZenProb + P.lossUndoProb) { go('undo'); m.undos++; spend(1500); }
          else { go('restart'); m.retries++; ctx.boardRetries++; spend(2000); hintsLeft = poisson(rnd, P.hintsPerBoard); }
          slot.lostCounted = false;
          continue;
        }
        if (clock.now >= sessionEnd) { slot.st = st; return { result: 'timeout' }; }
        const live = st.live;
        let remaining = 0; for (const x of live) if (x) remaining++;
        if (hintsLeft > 0 && rnd() < hintsLeft / remaining) {
          hintsLeft--; m.hints++; spend(3000);
          const id = E.hint(b, st);
          think(); go('attempt', id);
          continue;
        }
        if (rnd() < P.mistakeP) {
          const blocked = [];
          for (let id = 0; id < live.length; id++) if (live[id] && b.blockers[id].some(x => live[x])) blocked.push(id);
          if (blocked.length) {
            think(); spend(1500);
            const r = go('attempt', blocked[Math.floor(rnd() * blocked.length)]);
            if (r.event === 'blocked') m.mistakes++;
            if (E.status(st) === 'playing' && rnd() < P.undoProb) { go('undo'); m.undos++; spend(1500); }
            continue;
          }
        }
        const free = [];
        for (let id = 0; id < live.length; id++) if (live[id] && b.blockers[id].every(x => !live[x])) free.push(id);
        if (!free.length) { inv.lockouts++; slot.st = st; return { result: 'quit' }; }
        think(); go('attempt', free[Math.floor(rnd() * free.length)]);
      }
      return onWin(mode, key, idx, info, slot, st, shapeName, loadDate);
    }

    function playRules2(mode, key, idx, info, slot, sessionEnd) {
      let ses = slot.st || M.createSession(info.pz, false);
      slot.st = ses;
      let hintsLeft = poisson(rnd, P.hintsPerBoard), guard = 0;
      const go = (type, id) => { const r = ses.dispatch({ seq: ses.getState().serial + 1, type, id }); lives(ses.getState()); return r; };
      while (true) {
        if (++guard > 3000) { inv.actionCapHit++; return { result: 'quit' }; }
        const st = ses.getState();
        if (!st.live.includes(true)) break;
        if (st.lives === 0) {
          inv.lostStatesChecked++;
          if (!(st.history.length > 0 && !st.paused)) inv.lockouts++;
          if (!slot.lostCounted) { m.outOfLives++; slot.lostCounted = true; }
          m.outOfLivesPanels++;
          const u = rnd();
          if (u < P.lossQuitProb) { m.quitsOnLoss++; return { result: 'quit' }; }
          if (u < P.lossQuitProb + P.lossZenProb) { m.zenSwitches++; progress.zen.index = idx % LEVELS.length; progress.zen.st = null; return { result: 'zen' }; }
          if (u < P.lossQuitProb + P.lossZenProb + P.lossUndoProb) { go('undo'); m.undos++; spend(1500); }
          else { go('restart'); m.retries++; spend(2000); }
          slot.lostCounted = false;
          continue;
        }
        if (clock.now >= sessionEnd) return { result: 'timeout' };
        const h = ses.hint();
        if (h.id < 0) { inv.rules2DeadEnds++; go('restart'); m.retries++; spend(2000); continue; }
        if (hintsLeft > 0 && rnd() < 0.5) { hintsLeft--; m.hints++; spend(3000); }
        else if (rnd() < P.mistakeP) {
          const others = st.live.map((x, i) => (x && i !== h.id ? i : -1)).filter(i => i >= 0);
          if (others.length) {
            think(); spend(1500);
            const r = go('attempt', others[Math.floor(rnd() * others.length)]);
            if (r.event === 'blocked') { m.mistakes++; if (ses.getState().lives > 0 && rnd() < P.undoProb) { go('undo'); m.undos++; spend(1500); } }
            continue;
          }
        }
        think(); go(h.type === 'escape' ? 'attempt' : h.type, h.id);
      }
      return onWin(mode, key, idx, info, slot, ses.getState(), '', utcDate(clock.now));
    }

    function onWin(mode, key, idx, info, slot, st, shapeName, loadDate) {
      m.wins++;
      if (mode === 'daily') { m.dailyWins++; if (utcDate(clock.now) !== loadDate) m.dailyMidnightCross++; }
      callSave(mode, key, idx, info, st, shapeName);
      const extra = rnd() < 0.5 ? 1 : 0; // pause/back/visibility saves after a win (game.js:1072-1077, 1543)
      for (let k = 0; k < extra; k++) callSave(mode, key, idx, info, st, shapeName);
      if (rnd() < P.replayProb) { m.replays++; spend(info.rules === 2 ? 4000 : info.b.arrows.length * 1500); callSave(mode, key, idx, info, st, shapeName); }
      if (P.wireAds && adapter && adapter.recordInterstitial('level_complete', clock.now).shown) adTimes.push(clock.now);
      spend(4000); // panel + next load
      slot.st = null;
      if (mode === 'daily') return { result: 'won' };
      if (mode === 'adventure') { if (idx >= ADV.length - 1) { adventureDone = true; return { result: 'exhausted' }; } }
      if (mode === 'classic' && idx >= LEVELS.length - 1) { classicDone = true; return { result: 'exhausted' }; }
      slot.index = idx + 1;
      return { result: 'won' };
    }

    function pickMode() {
      const u = rnd(), mm = P.modeMix;
      let mode = u < mm.classic ? 'classic' : u < mm.classic + mm.endless ? 'endless' : u < mm.classic + mm.endless + mm.art ? 'art' : 'adventure';
      if (mode === 'adventure' && adventureDone) mode = 'classic';
      if (mode === 'classic' && classicDone) mode = 'endless';
      return mode;
    }

    function runSession(start, durMs) {
      clock.now = start; m.sessions++;
      const end = start + durMs;
      if (!adapter || rnd() < P.coldStartProb) {
        adapter = S.createAdAdapter(); // game.js:244 creates one adapter per page load (defaults 180000 ms / 4 per hour)
        adapter.setConsent(P.adConsent);
        m.coldStarts++;
      }
      ctx.boardRetries = 0;
      const today = utcDate(clock.now);
      if (!book.dailyDates.includes(today) && rnd() < P.dailyProb) {
        const r = playBoard('daily', end);
        if (r.result === 'quit' || r.result === 'timeout') return;
        if (r.result === 'zen') return zenLoop(end);
      }
      let mode = pickMode();
      while (clock.now < end) {
        const r = playBoard(mode, end);
        if (r.result === 'quit' || r.result === 'timeout') return;
        if (r.result === 'zen') return zenLoop(end);
        if (r.result === 'exhausted') mode = pickMode();
      }
    }
    function zenLoop(end) {
      while (clock.now < end) {
        const r = playBoard('zen', end);
        if (r.result !== 'won') return;
      }
    }
    function fullCheck() {
      inv.fullChecks++;
      const L = book.ledger, keys = Object.keys(L);
      const sum = keys.reduce((s, k) => s + (Number.isInteger(L[k].xp) && L[k].xp > 0 ? L[k].xp : 0), 0);
      if (sum !== book.xp) inv.xpNeLedgerSum++;
      const pref = p => new Set(keys.filter(k => k.startsWith(p)).map(k => k.slice(p.length)));
      const eq = (a, b) => a.size === b.size && [...a].every(x => b.has(x));
      if (!eq(pref('ach:'), new Set(Object.keys(book.achievements)))) inv.achNeLedger++;
      if (!eq(pref('win:'), new Set(Object.keys(book.wins)))) inv.winsNeLedger++;
      const dd = new Set(book.dailyDates);
      if (dd.size !== book.dailyDates.length || !eq(pref('daily:'), dd)) inv.dailyNeLedger++;
      if (!eq(pref('shape:'), new Set(Object.keys(book.silhouettes)))) inv.shapesNeLedger++;
      if (book.xp < lastXp) inv.xpDecreased++;
      lastXp = book.xp;
    }

    let prevEnd = -Infinity;
    for (let d = 0; d < P.days; d++) {
      const n = poisson(rnd, P.sessionsPerDay);
      const starts = Array.from({ length: n }, () => P.wakeFromMin + rnd() * (P.wakeToMin - P.wakeFromMin)).sort((a, b) => a - b);
      for (const sm of starts) {
        const start = Math.max(L0 + d * 86400000 + sm * 60000, prevEnd + 60000);
        const dur = lognormMean(rnd, P.sessionMin * 60000, 0.6);
        runSession(start, dur);
        prevEnd = clock.now;
      }
      if (d % 7 === 6 || d === P.days - 1) fullCheck(); // weekly + final full ledger audit (per-grant checks run always)
      xpByDay.push(book.xp);
    }
    const merged = S.mergeProfiles(book, {});
    if (merged.xp !== book.xp) inv.mergeXpMismatch++;
    const self = S.mergeProfiles(book, book);
    if (self.xp !== book.xp || Object.keys(self.ledger).length !== Object.keys(book.ledger).length) inv.mergeNotIdempotent++;

    // ad exposure (hypothetical wiring) - rolling 60 min windows across sessions
    let maxRolling = 0, over4 = 0;
    for (let i = 0, j = 0; i < adTimes.length; i++) {
      while (adTimes[i] - adTimes[j] > 3600000) j++;
      const c = i - j + 1;
      if (c > maxRolling) maxRolling = c;
      if (c > 4) over4++;
    }
    const playHours = m.playMs / 3600000;
    const out = {
      xpByDay, xpFinal: book.xp, playHours, wins: m.wins, distinctWins: Object.keys(book.wins).length, sessions: m.sessions,
      boardsLoaded: m.boardsLoaded, livesBoardsLoaded: m.livesBoardsLoaded, outOfLives: m.outOfLives, outOfLivesPanels: m.outOfLivesPanels,
      mistakes: m.mistakes, hints: m.hints, undos: m.undos, retries: m.retries, zenSwitches: m.zenSwitches, quitsOnLoss: m.quitsOnLoss,
      dailyWins: m.dailyWins, dailyDates: book.dailyDates.length, dailyMidnightCross: m.dailyMidnightCross, replays: m.replays,
      coldStarts: m.coldStarts, ads: adTimes.length, adsMaxRollingHour: maxRolling, adsOverCapWindows: over4,
      achAt, achievementsCount: Object.keys(book.achievements).length, inv
    };
    if (detail) out.ledgerSize = Object.keys(book.ledger).length;
    return out;
  };
}

function runScenario(sim, P, n, seed) {
  const T = [];
  for (let i = 0; i < n; i++) T.push(sim(P, mix(seed, i)));
  return T;
}
function aggregate(T, P, SB) {
  const days = P.days;
  const xpQuant = [1, 7, 14, 30].filter(d => d <= days).map(d => ({ day: d, ...summarize(T.map(t => t.xpByDay[d - 1])) }));
  const ach = {};
  for (const a of SB.achievements) {
    const reached = T.filter(t => t.achAt[a.id]);
    const dayArr = T.map(t => (t.achAt[a.id] ? t.achAt[a.id].day + 1 : Infinity)).sort((x, y) => x - y);
    const minArr = T.map(t => (t.achAt[a.id] ? t.achAt[a.id].playMin : Infinity)).sort((x, y) => x - y);
    const q = (arr, p) => { const v = quantile(arr, p); return Number.isFinite(v) ? r4(v) : '>horizon'; };
    const pr = reached.length / T.length;
    ach[a.id] = {
      xp: a.xp, reachedFraction: r4(pr), reachedSE: r4(Math.sqrt(pr * (1 - pr) / T.length)),
      dayP10: q(dayArr, 0.1), dayP50: q(dayArr, 0.5), dayP90: q(dayArr, 0.9),
      playMinP10: q(minArr, 0.1), playMinP50: q(minArr, 0.5), playMinP90: q(minArr, 0.9)
    };
  }
  const invTotals = {};
  for (const t of T) for (const [k, v] of Object.entries(t.inv)) invTotals[k] = (invTotals[k] || 0) + v;
  const sumv = k => T.reduce((s, t) => s + t[k], 0);
  return {
    trajectories: T.length,
    xpByDay: xpQuant,
    xpPerPlayHour_renewalReward: ratioEstimate(T.map(t => t.xpFinal), T.map(t => t.playHours)),
    xpPerCalendarDay: summarize(T.map(t => t.xpFinal / days)),
    playHoursTotal: summarize(T.map(t => t.playHours)),
    winsTotal: summarize(T.map(t => t.wins)),
    achievements: ach,
    achievementsCount: summarize(T.map(t => t.achievementsCount)),
    outOfLives: {
      perTrajectory: summarize(T.map(t => t.outOfLives)),
      per100LivesBoards_ratio: ratioEstimate(T.map(t => 100 * t.outOfLives), T.map(t => t.livesBoardsLoaded)),
      perPlayHour_ratio: ratioEstimate(T.map(t => t.outOfLives), T.map(t => t.playHours)),
      fractionOfPlayersEverOutOfLives: r4(T.filter(t => t.outOfLives > 0).length / T.length),
      responses: { quit: sumv('quitsOnLoss'), zen: sumv('zenSwitches') }
    },
    lockout: { lostStatesChecked: invTotals.lostStatesChecked, lockouts: invTotals.lockouts, actionCapHit: invTotals.actionCapHit, rules2DeadEndsResolvedByRestart: invTotals.rules2DeadEnds },
    daily: {
      dailyWins: sumv('dailyWins'), dailyDatesCredited: sumv('dailyDates'), boardsFinishedAfterUtcMidnight: sumv('dailyMidnightCross'),
      creditedToWrongDate: invTotals.dailyCreditNotBoardDate,
      perPlayerPer30Days_wrongDate: r4(invTotals.dailyCreditNotBoardDate / T.length * (30 / days))
    },
    adsHypotheticalWiring: {
      perPlayHour_ratio: ratioEstimate(T.map(t => t.ads), T.map(t => t.playHours)),
      perSession_ratio: ratioEstimate(T.map(t => t.ads), T.map(t => t.sessions)),
      maxRollingHour: summarize(T.map(t => t.adsMaxRollingHour)),
      fractionOfPlayersWithRollingHourOver4: r4(T.filter(t => t.adsMaxRollingHour > 4).length / T.length),
      adsWhoseTrailingHourHasOver4: sumv('adsOverCapWindows'), adsTotal: sumv('ads'), coldStarts: sumv('coldStarts')
    },
    invariants: invTotals
  };
}

// ---------------------------------------------------------------- 5. sensitivity analysis
const SENS_PARAMS = [
  ['sessionsPerDay', 0.3, 6], ['sessionMin', 3, 40], ['secPerArrow', 2, 12], ['mistakeP', 0, 0.25], ['undoProb', 0, 0.8],
  ['hintsPerBoard', 0, 3], ['dailyProb', 0, 1], ['coldStartProb', 0, 1], ['lossQuitProb', 0, 0.5], ['lossZenProb', 0, 0.4]
];
const OUTPUTS = {
  xpFinal: t => t.xpFinal,
  achievementsCount: t => t.achievementsCount,
  outOfLivesPerPlayHour: t => (t.playHours > 0 ? t.outOfLives / t.playHours : 0),
  outOfLivesPer100Boards: t => (t.livesBoardsLoaded ? 100 * t.outOfLives / t.livesBoardsLoaded : 0),
  adsPerPlayHour: t => (t.playHours > 0 ? t.ads / t.playHours : 0),
  adsMaxRollingHour: t => t.adsMaxRollingHour,
  dailyDates: t => t.dailyDates
};
function evalPoint(sim, P, M_, seed) {
  const T = runScenario(sim, P, M_, seed);
  const out = {};
  for (const [k, f] of Object.entries(OUTPUTS)) out[k] = T.reduce((s, t) => s + f(t), 0) / T.length;
  const inv = {}; for (const t of T) for (const [k, v] of Object.entries(t.inv)) inv[k] = (inv[k] || 0) + v;
  return { out, inv };
}
const toParams = (base, u) => { const P = { ...base }; SENS_PARAMS.forEach(([k, lo, hi], i) => { P[k] = lo + (hi - lo) * u[i]; }); return P; };
function lhs(rnd, N, k) {
  const X = Array.from({ length: N }, () => new Array(k));
  for (let j = 0; j < k; j++) {
    const perm = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const r = Math.floor(rnd() * (i + 1)); [perm[i], perm[r]] = [perm[r], perm[i]]; }
    for (let i = 0; i < N; i++) X[i][j] = (perm[i] + rnd()) / N;
  }
  return X;
}
function rank(v) { const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]); const r = new Array(v.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; }
function pearson(a, b) { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return va && vb ? c / Math.sqrt(va * vb) : 0; }
function sobol(sim, base, N, M_, seed) {
  const rnd = mulberry32(seed), k = SENS_PARAMS.length;
  const A = lhs(rnd, N, k), B = lhs(rnd, N, k);
  const evalU = (u, s) => evalPoint(sim, toParams(base, u), M_, s).out;
  // Common random numbers: row r of A, B and every AB_i reuse the same trajectory seeds.
  const fA = A.map((u, r) => evalU(u, mix(seed, r)));
  const fB = B.map((u, r) => evalU(u, mix(seed, r)));
  const fAB = SENS_PARAMS.map((_, i) => A.map((u, r) => evalU(u.map((x, j) => (j === i ? B[r][i] : x)), mix(seed, r))));
  const res = {};
  for (const out of Object.keys(OUTPUTS)) {
    const ya = fA.map(o => o[out]), yb = fB.map(o => o[out]);
    const est = rows => {
      const all = [...rows.map(r => ya[r]), ...rows.map(r => yb[r])];
      const mu = all.reduce((s, x) => s + x, 0) / all.length;
      const V = all.reduce((s, x) => s + (x - mu) ** 2, 0) / (all.length - 1);
      return SENS_PARAMS.map((_, i) => {
        const yab = fAB[i].map(o => o[out]);
        let s1 = 0, st = 0;
        for (const r of rows) { s1 += yb[r] * (yab[r] - ya[r]); st += (ya[r] - yab[r]) ** 2; }
        return V > 0 ? [s1 / rows.length / V, st / rows.length / (2 * V)] : [0, 0];
      });
    };
    const rows = Array.from({ length: N }, (_, r) => r);
    const point = est(rows);
    const brnd = mulberry32(mix(seed, 777));
    const boots = Array.from({ length: 200 }, () => est(rows.map(() => Math.floor(brnd() * N))));
    const ci = (i, c) => { const v = boots.map(b => b[i][c]).sort((a, b) => a - b); return [r4(quantile(v, 0.025)), r4(quantile(v, 0.975))]; };
    // Spearman rank correlation over the 2N Latin-hypercube points (A and B).
    const U = [...A, ...B], Y = [...ya, ...yb], rY = rank(Y);
    res[out] = {};
    SENS_PARAMS.forEach(([name], i) => {
      res[out][name] = { S1: r4(point[i][0]), S1ci95: ci(i, 0), ST: r4(point[i][1]), STci95: ci(i, 1), spearman: r4(pearson(rank(U.map(u => u[i])), rY)) };
    });
    const allY = Y.slice().sort((a, b) => a - b);
    res[out].__outputRange = { min: r4(allY[0]), p50: r4(quantile(allY, 0.5)), max: r4(allY[allY.length - 1]) };
  }
  return { N, trajectoriesPerPoint: M_, modelEvaluations: N * (k + 2), trajectories: N * (k + 2) * M_, indices: res };
}
function oat(sim, base, M_, seed) {
  const b0 = evalPoint(sim, base, M_, seed).out;
  const res = { base: Object.fromEntries(Object.entries(b0).map(([k, v]) => [k, r4(v)])) };
  for (const [name, lo, hi] of SENS_PARAMS) {
    const L = evalPoint(sim, { ...base, [name]: lo }, M_, seed).out, H = evalPoint(sim, { ...base, [name]: hi }, M_, seed).out;
    res[name] = { lo, hi, delta: Object.fromEntries(Object.keys(OUTPUTS).map(k => [k, r4(H[k] - L[k])])), low: Object.fromEntries(Object.entries(L).map(([k, v]) => [k, r4(v)])), high: Object.fromEntries(Object.entries(H).map(([k, v]) => [k, r4(v)])) };
  }
  return res;
}

// ---------------------------------------------------------------- 6. closed-form validation (perfect classic player)
function perfectCheck(sim, SB) {
  // pm = 0, no daily, classic only: XP must be 15*W + achievements reached by the deterministic classic order.
  const P = { ...BASE, days: 7, mistakeP: 0, hintsPerBoard: 0, dailyProb: 0, replayProb: 0, modeMix: { classic: 1, endless: 0, art: 0, adventure: 0 }, wireAds: false };
  const res = { runs: 0, mismatches: 0, examples: [] };
  for (let i = 0; i < (QUICK ? 3 : 20); i++) {
    const t = sim(P, mix(4242, i));
    const W_ = t.wins; let deep = 0, bent = 0;
    for (let k = 0; k < W_; k++) { const d = classicInfo(k).dna; if (d.depth >= 4) deep++; if (d.bends.total >= 3) bent++; }
    const expected = 15 * W_ + (W_ >= 1 ? 25 : 0) + (W_ >= 10 ? 60 : 0) + (deep >= 5 ? 75 : 0) + (bent >= 5 ? 50 : 0);
    res.runs++;
    if (expected !== t.xpFinal || t.distinctWins !== W_) { res.mismatches++; if (res.examples.length < 3) res.examples.push({ W: W_, expected, got: t.xpFinal }); }
    else if (res.examples.length < 3) res.examples.push({ W: W_, expected, got: t.xpFinal });
  }
  let deep = 0, bent = 0, deep5 = -1, bent5 = -1;
  for (let k = 0; k < LEVELS.length && (deep5 < 0 || bent5 < 0); k++) { const d = classicInfo(k).dna; if (d.depth >= 4 && ++deep === 5) deep5 = k + 1; if (d.bends.total >= 3 && ++bent === 5) bent5 = k + 1; }
  res.classicBoardsNeededFor = { first_clear: 1, ten_clears: 10, deep_chain: deep5, bent_master: bent5 };
  return res;
}

// ---------------------------------------------------------------- 7. targeted deterministic probes
function probes(SB) {
  const { ctx, clock, realGrant, freshBook } = SB;
  const out = {};
  // P1: Daily finished after UTC midnight (no visibility change): which date gets the 40 XP daily credit?
  const book = freshBook(); ctx.book = book; ctx.grantReward = realGrant;
  const d1 = '2026-11-27', d2 = '2026-11-28';
  const info = classicInfo(dailyIndexOf(d1));
  const won = { live: info.b.arrows.map(() => false), history: [], paused: false, lives: 3 };
  book.mode = 'daily'; ctx.board = { rules: 1, arrows: info.b.arrows }; ctx.state = won; ctx.sessionKey = 'daily/' + d1; ctx.index = dailyIndexOf(d1); ctx.activeDna = info.dna; ctx.activeShapeName = '';
  clock.now = Date.parse(d2 + 'T00:01:00Z');
  ctx.save();
  const afterFirst = { xp: book.xp, ledgerKeys: Object.keys(book.ledger), dailyDates: book.dailyDates.slice() };
  const info2 = classicInfo(dailyIndexOf(d2));
  ctx.board = { rules: 1, arrows: info2.b.arrows }; ctx.state = { live: info2.b.arrows.map(() => false), history: [], paused: false, lives: 3 }; ctx.sessionKey = 'daily/' + d2; ctx.index = dailyIndexOf(d2); ctx.activeDna = info2.dna;
  clock.now = Date.parse(d2 + 'T10:00:00Z');
  ctx.save();
  out.dailyAcrossUtcMidnight = {
    scenario: 'Daily ' + d1 + ' board loaded before 00:00 UTC, finished 00:01 UTC ' + d2 + '; later the ' + d2 + ' Daily is won.',
    afterFirstWin: afterFirst,
    afterSecondWin: { xp: book.xp, ledgerKeys: Object.keys(book.ledger), dailyDates: book.dailyDates.slice() },
    expectedIfCreditedToBoardDate: { dailyDates: [d1, d2], xp: 15 + 40 + 25 + 15 + 40 }
  };
  // P2: analytics (Local mastery stats) off => deep_chain / bent_master can never unlock.
  const b2 = freshBook(); b2.prefs.analytics = false; ctx.book = b2;
  for (let k = 0; k < 60; k++) {
    const ci = classicInfo(k);
    b2.mode = 'classic'; ctx.board = { rules: 1, arrows: ci.b.arrows }; ctx.state = { live: ci.b.arrows.map(() => false), history: [], paused: false, lives: 3 };
    ctx.sessionKey = 'classic'; ctx.index = k; ctx.activeDna = ci.dna; clock.now += 60000; ctx.save();
  }
  const b3 = freshBook(); ctx.book = b3;
  for (let k = 0; k < 60; k++) {
    const ci = classicInfo(k);
    b3.mode = 'classic'; ctx.board = { rules: 1, arrows: ci.b.arrows }; ctx.state = { live: ci.b.arrows.map(() => false), history: [], paused: false, lives: 3 };
    ctx.sessionKey = 'classic'; ctx.index = k; ctx.activeDna = ci.dna; clock.now += 60000; ctx.save();
  }
  out.analyticsOffAfter60ClassicWins = { analyticsOn: { xp: b3.xp, achievements: Object.keys(b3.achievements).sort(), mastery: b3.mastery }, analyticsOff: { xp: b2.xp, achievements: Object.keys(b2.achievements).sort(), mastery: b2.mastery } };
  // P3: theme_bundle purchase changes no observable game.js state (themes are never gated).
  const book4 = { entitlements: undefined };
  const pm = S.createPurchaseStateMachine(book4);
  const before = pm.hasThemeEntitlement();
  pm.startPending('theme_bundle', 'tb-1'); pm.commitPurchase('theme_bundle', 'tb-1', 'sandbox-ok');
  out.themeBundle = { hasThemeEntitlementBefore: before, hasThemeEntitlementAfter: pm.hasThemeEntitlement(), adFreeAfter: book4.entitlements.adFree, themesSelectableWithoutEntitlement: Object.keys(vm.runInNewContext(extractBlock(src('game.js'), 'const themes = {').text.replace('const themes =', '(').replace(/;\s*$/, '') + ')')).length, hasThemeEntitlementCallSitesInGameJs: (src('game.js').match(/hasThemeEntitlement\s*\(/g) || []).length };
  // P4: ad adapter is in-memory per page load: a new adapter after a cold start forgets the hourly cap.
  const a1 = S.createAdAdapter(); a1.setConsent('non_personalized');
  const shown = [];
  let t = 0;
  for (const dt of [0, 180000, 180000, 180000]) { t += dt; if (a1.recordInterstitial('level_complete', t).shown) shown.push(t); }
  const capBefore = a1.canShowInterstitial('level_complete', t + 180000).reason || 'allowed';
  const a2 = S.createAdAdapter(); a2.setConsent('non_personalized');
  for (const dt of [180000, 180000, 180000, 180000]) { t += dt; if (a2.recordInterstitial('level_complete', t).shown) shown.push(t); }
  out.adCapAcrossProcessRestart = { shownAtMin: shown.map(x => x / 60000), sameAdapterFifthAt12min: capBefore, adsWithin21min: shown.length };
  return out;
}

// ---------------------------------------------------------------- main
function main() {
  const result = { label: QUICK ? 'quick' : 'full', node: process.version, generatedBy: 'research\\r002\\r002_08b_des.cjs', seeds: {} };
  result.inventory = inventory();
  let t = realNow();
  const classicBoards = LEVELS.map((_, i) => classicInfo(i).b);
  result.catalogueMs = realNow() - t;
  t = realNow();
  result.lockoutProof = lockoutProof(classicBoards);
  result.lockoutProof.ms = realNow() - t;
  const SB = buildSandbox();
  result.sandbox = { extractedFromGameJs: SB.pieces, achievements: SB.achievements };
  const sim = makeSim(SB);
  result.perfectPlayerClosedForm = perfectCheck(sim, SB);
  result.probes = probes(SB);

  const scen = {
    base: [BASE, QUICK ? 20 : 120],
    casual: [{ ...BASE, sessionsPerDay: 0.7, sessionMin: 8, secPerArrow: 8, mistakeP: 0.10, dailyProb: 0.4 }, QUICK ? 10 : 120],
    heavy: [{ ...BASE, sessionsPerDay: 4, sessionMin: 30, secPerArrow: 4, mistakeP: 0.04, dailyProb: 0.9 }, QUICK ? 6 : 16],
    mistakeProne: [{ ...BASE, mistakeP: 0.2, undoProb: 0, hintsPerBoard: 1 }, QUICK ? 10 : 80],
    analyticsOff: [{ ...BASE, analytics: false }, QUICK ? 10 : 40],
    tzUtcMinus5: [{ ...BASE, tzOffsetMin: -300 }, QUICK ? 10 : 100],
    tzUtc: [{ ...BASE, tzOffsetMin: 0 }, QUICK ? 10 : 60],
    adConsentDenied: [{ ...BASE, adConsent: 'denied' }, QUICK ? 5 : 20],
    allColdStarts: [{ ...BASE, coldStartProb: 1, sessionsPerDay: 4, sessionMin: 10 }, QUICK ? 10 : 40]
  };
  result.assumptions = { BASE, note: 'All behaviour parameters are assumptions (not telemetry). Reward constants, lives, ad cooldown/cap and win/daily key structure are the real code paths.' };
  result.scenarios = {};
  let si = 0;
  for (const [name, [P, n]] of Object.entries(scen)) {
    const seed = 0xE08 + 1000 * (++si);
    result.seeds[name] = seed;
    t = realNow();
    const T = runScenario(sim, P, n, seed);
    result.scenarios[name] = { params: Object.fromEntries(Object.entries(P).filter(([k, v]) => BASE[k] !== v)), ...aggregate(T, P, SB), ms: realNow() - t };
    console.error('[E08-DES] scenario', name, 'n=' + n, (realNow() - t) + ' ms');
  }
  const SBASE = { ...BASE, days: 7 };
  t = realNow();
  result.seeds.oat = 9001;
  result.oat = { horizonDays: SBASE.days, trajectoriesPerPoint: QUICK ? 4 : 16, ...oat(sim, SBASE, QUICK ? 4 : 16, 9001) };
  result.oat.ms = realNow() - t;
  console.error('[E08-DES] OAT', result.oat.ms + ' ms');
  t = realNow();
  result.seeds.sobol = 9002;
  result.sobol = { horizonDays: SBASE.days, method: 'Saltelli (2010) first-order estimator, Jansen (1999) total-effect estimator, LHS base matrices, 200 bootstrap resamples', ...sobol(sim, SBASE, QUICK ? 8 : 24, QUICK ? 2 : 2, 9002) };
  result.sobol.ms = realNow() - t;
  console.error('[E08-DES] Sobol', result.sobol.ms + ' ms');
  result.totalMs = realNow() - T_START;
  const file = path.join(__dirname, QUICK ? 'results_r002_08b_des_quick.json' : 'results_r002_08b_des.json');
  fs.writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
  const b = result.scenarios.base;
  const invSum = Object.values(result.scenarios).reduce((acc, s) => { for (const k of ['xpDeltaMismatch', 'grantedTwice', 'xpNeLedgerSum', 'achNeLedger', 'winsNeLedger', 'dailyNeLedger', 'shapesNeLedger', 'mergeXpMismatch', 'mergeNotIdempotent', 'xpDecreased', 'livesOutOfRange', 'zenLifeLost', 'lockouts', 'dailyCreditNotBoardDate', 'duplicateRejected', 'grantsOk']) acc[k] = (acc[k] || 0) + (s.invariants[k] || 0); return acc; }, {});
  console.log(JSON.stringify({
    file: rel(file), totalMs: result.totalMs,
    lockoutProof: { boards: result.lockoutProof.boards, acyclic: result.lockoutProof.acyclicBlockerGraph, lostReached: result.lockoutProof.lostReached, undoOk: result.lockoutProof.undoFromLostPlayable, restartOk: result.lockoutProof.restartFromLostPlayable, zenNeverLoses: result.lockoutProof.zenNeverLoses, failures: result.lockoutProof.failures.length, adventure: result.lockoutProof.adventure },
    perfect: { runs: result.perfectPlayerClosedForm.runs, mismatches: result.perfectPlayerClosedForm.mismatches, need: result.perfectPlayerClosedForm.classicBoardsNeededFor },
    base: { xpDay30: b.xpByDay.find(x => x.day === 30) || b.xpByDay.at(-1), xpPerPlayHour: b.xpPerPlayHour_renewalReward, outOfLivesPer100: b.outOfLives.per100LivesBoards_ratio, adsPerPlayHour: b.adsHypotheticalWiring.perPlayHour_ratio, adsMaxRollingHour: b.adsHypotheticalWiring.maxRollingHour },
    invariantTotalsAllScenarios: invSum,
    absent: result.inventory.absent
  }, null, 1));
}
main();
