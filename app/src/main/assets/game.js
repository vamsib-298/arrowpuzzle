'use strict';
const by = id => document.getElementById(id), svg = by('board'), minimap = by('minimap'), sheet = by('sheet');
const storageKey = 'arrow-atlas-1', unit = 28, pad = 15;
const modes = {
  cube3d: '3D Cube',
  normal: 'Normal',
  zen: 'Zen',
  daily: 'Daily',
  endless: 'Endless',
  flow: 'Flow',
  expert: 'Expert',
  art: 'Silhouettes',
  adventure: 'Adventure',
  timeattack: 'Time Attack',
  mastermind: 'Mastermind',
  custom: 'My puzzle'
};
const themes = { light: 'Paper', night: 'Night', contrast: 'High contrast', neon: 'Neon', pastel: 'Pastel', nature: 'Nature' };
const defaults = {
  version: 2,
  rulesetVersion: 2,
  generatorVersion: Generator.version,
  guestId: 'guest-local',
  mode: 'normal',
  cube3dIntroduced: true,
  sessions: {},
  wins: {},
  ledger: {},
  achievements: {},
  xp: 0,
  silhouettes: {},
  dailyDates: [],
  tutorialDone: false,
  entitlements: { adFree: false, owned: {}, pendingTxns: {}, restoredAt: 0, txns: {} },
  reminders: { enabled: false, hour: 19, minute: 0, tzOffset: 0 },
  mastery: { solved: 0, mistakes: 0, ambiguities: 0, hintsUsed: 0, bentSolved: 0, deepSolved: 0 },
  adaptive: { skill: 1.0, confidence: 0.35, tier: 1, recoveryPending: false, lastPerf: 0.5, recentFamilies: [] },
  prefs: {
    theme: 'light',
    cubeSkin: 'auto',
    thick: false,
    assist: true,
    quiet: false,
    timed: false,
    ambient: false,
    haptic: false,
    reduced: false,
    fontScale: 'normal',
    personalize: true,
    analytics: true,
    adConsent: 'unknown'
  },
  schemaDigest: ''
};
const ACHIEVEMENTS = [
  { id: 'first_clear', name: 'First Exit', desc: 'Clear any puzzle.', xp: 25, check: b => Object.keys(b.wins).length >= 1 },
  { id: 'ten_clears', name: 'Wayfinder', desc: 'Clear 10 puzzles across any mode.', xp: 60, check: b => Object.keys(b.wins).length >= 10 },
  { id: 'deep_chain', name: 'Chain Thinker', desc: 'Solve 5 deep dependency puzzles (depth 4+).', xp: 75, check: b => b.mastery.deepSolved >= 5 },
  { id: 'bent_master', name: 'Corner Navigator', desc: 'Clear 5 multi-bend puzzles.', xp: 50, check: b => b.mastery.bentSolved >= 5 },
  { id: 'silhouette_3', name: 'Shape Collector', desc: 'Complete 3 unique Silhouette shapes.', xp: 80, check: b => Object.keys(b.silhouettes).length >= 3 },
  { id: 'daily_3', name: 'Steady Habit', desc: 'Complete 3 Daily challenges.', xp: 70, check: b => b.dailyDates.length >= 3 },
  { id: 'adv_1', name: 'Mechanic Explorer', desc: 'Clear an Adventure rules-2 chapter puzzle.', xp: 90, check: b => Object.keys(b.wins).some(k => k.startsWith('adventure/')) }
];
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const kernel = window.PuzzleKernel;

function startGame(board, mode) {
  if (board.isCube3D) return Cube3D.initialState(board, mode);
  if (board.rules === 2) {
    if (kernel && typeof kernel.startAdvanced === 'function') {
      const res = JSON.parse(kernel.startAdvanced(JSON.stringify(board.spec), mode));
      if (res.error) throw Error(res.error);
      return res;
    }
    const ms = Mechanics.createSession(board.mech, ['zen', 'flow'].includes(mode));
    board._mechSession = ms;
    return ms.getState();
  }
  if (kernel) {
    const res = JSON.parse(kernel.start(board.n, JSON.stringify(board.arrows), mode));
    if (res.error) throw Error(res.error);
    return res;
  }
  return Engine.initial(board, mode);
}

function dispatchGame(board, st, cmd) {
  if (board.isCube3D) return Cube3D.dispatch(board, st, cmd);
  if (board.rules === 2) {
    if (kernel && typeof kernel.moveAdvanced === 'function') {
      const res = JSON.parse(kernel.moveAdvanced(cmd.seq, cmd.type, Number.isInteger(cmd.id) ? cmd.id : -1));
      if (res.error) return { state: st, event: 'ignored', blocker: -1 };
      return res;
    }
    return board._mechSession.dispatch(cmd);
  }
  if (!kernel) return Engine.dispatch(board, st, cmd);
  const id = Number.isInteger(cmd.id) && cmd.id >= 0 && cmd.id < board.arrows.length ? cmd.id : -1;
  const res = JSON.parse(kernel.move(cmd.seq, cmd.type, id));
  if (res.error) return { state: st, event: 'ignored', blocker: -1 };
  return res;
}

function queryHint(board, st) {
  if (board.isCube3D) return Cube3D.explainHint(board, st);
  if (board.rules === 2) {
    if (kernel && typeof kernel.hintAdvanced === 'function') return JSON.parse(kernel.hintAdvanced());
    return board._mechSession.hint();
  }
  if (kernel) {
    if (typeof kernel.explainHint === 'function') return JSON.parse(kernel.explainHint());
    return { id: kernel.hint(), unlocks: [], reason: '' };
  }
  return Engine.explainHint(board, st);
}

let book, damaged = false, lastGood = null;
const computeSchemaDigest = ProfileJournal.checksum;

function migrateBook(data) {
  if (!record(data) || ![1, 2, 3].includes(data.version)) throw Error('Invalid save');
  if (typeof data.schemaDigest === 'string' && /^fnv1a-[0-9a-f]{8}$/.test(data.schemaDigest) && computeSchemaDigest(data) !== data.schemaDigest) {
    throw Error('Schema checksum mismatch');
  }
  const out = structuredClone(defaults);
  out.saveGeneration = data.saveGeneration || 0;
  out.rulesetVersion = Number.isInteger(data.rulesetVersion) && data.rulesetVersion > 0 ? data.rulesetVersion : 2;
  out.generatorVersion = Number.isInteger(data.generatorVersion) && data.generatorVersion > 0 ? data.generatorVersion : Generator.version;
  out.guestId = typeof data.guestId === 'string' && data.guestId.length >= 4 ? data.guestId : 'guest-' + Math.random().toString(36).slice(2, 10);
  out.sessions = record(data.sessions) ? data.sessions : {};
  out.wins = record(data.wins) ? data.wins : {};
  out.ledger = record(data.ledger) ? data.ledger : {};
  out.achievements = record(data.achievements) ? data.achievements : {};
  out.xp = Number.isInteger(data.xp) && data.xp >= 0 ? data.xp : 0;
  out.silhouettes = record(data.silhouettes) ? data.silhouettes : {};
  out.dailyDates = Array.isArray(data.dailyDates) ? data.dailyDates.filter(d => typeof d === 'string') : [];
  out.tutorialDone = Boolean(data.tutorialDone);
  if (record(data.entitlements)) {
    out.entitlements = typeof AtlasServices !== 'undefined'
      ? AtlasServices.mergeEntitlements(data.entitlements, {})
      : {
          adFree: Boolean(data.entitlements.adFree),
          owned: record(data.entitlements.owned) ? data.entitlements.owned : {},
          pendingTxns: record(data.entitlements.pendingTxns) ? data.entitlements.pendingTxns : {},
          restoredAt: Number.isFinite(data.entitlements.restoredAt) ? data.entitlements.restoredAt : 0,
          txns: record(data.entitlements.txns) ? data.entitlements.txns : {}
        };
  }
  if (record(data.reminders)) {
    const h = Number(data.reminders.hour), m = Number(data.reminders.minute);
    out.reminders = {
      enabled: Boolean(data.reminders.enabled),
      hour: Number.isInteger(h) && h >= 0 && h <= 23 ? h : 19,
      minute: Number.isInteger(m) && m >= 0 && m <= 59 ? m : 0,
      tzOffset: Number.isInteger(data.reminders.tzOffset) ? data.reminders.tzOffset : 0
    };
  }
  if (record(data.mastery)) {
    for (const k of Object.keys(out.mastery)) {
      if (Number.isInteger(data.mastery[k]) && data.mastery[k] >= 0) out.mastery[k] = data.mastery[k];
    }
  }
  if (record(data.adaptive)) {
    out.adaptive = {
      skill: Number.isFinite(data.adaptive.skill) ? Math.max(0, Math.min(4, data.adaptive.skill)) : 1.0,
      confidence: Number.isFinite(data.adaptive.confidence) ? Math.max(0.2, Math.min(0.9, data.adaptive.confidence)) : 0.35,
      tier: Number.isInteger(data.adaptive.tier) ? Math.max(0, Math.min(4, data.adaptive.tier)) : 1,
      recoveryPending: Boolean(data.adaptive.recoveryPending),
      lastPerf: Number.isFinite(data.adaptive.lastPerf) ? data.adaptive.lastPerf : 0.5,
      recentFamilies: Array.isArray(data.adaptive.recentFamilies) ? data.adaptive.recentFamilies.filter(x => typeof x === 'string').slice(0, 3) : []
    };
  }
  out.cube3dIntroduced = Boolean(data.cube3dIntroduced);
  if (!out.cube3dIntroduced) {
    out.mode = 'cube3d';
    out.cube3dIntroduced = true;
  } else {
    out.mode = Object.hasOwn(modes, data.mode) ? data.mode : 'normal';
  }
  // Keep the signed board and its commands together. Never replace an existing Normal run.
  for (const prefix of ['', 'timed/']) {
    const old = prefix + 'classic', next = prefix + 'normal';
    if (!out.sessions[next] && record(out.sessions[old])) {
      out.sessions[next] = {...out.sessions[old]};
      for (const win of Object.keys(out.wins)) {
        if (!win.startsWith(old + '/')) continue;
        const alias = next + win.slice(old.length);
        out.wins[alias] = out.wins[win];
        delete out.wins[win];
        if (out.ledger['win:' + win]) {
          out.ledger['win:' + alias] = out.ledger['win:' + win];
          delete out.ledger['win:' + win];
        }
      }
    }
  }
  if (record(data.prefs)) {
    for (const [name, value] of Object.entries(defaults.prefs)) {
      if (typeof data.prefs[name] === typeof value) out.prefs[name] = data.prefs[name];
    }
  }
  if (!Object.hasOwn(themes, out.prefs.theme)) out.prefs.theme = 'light';
  if (!['auto', 'snakes', 'jelly', 'trains', 'cyber', 'cables'].includes(out.prefs.cubeSkin)) out.prefs.cubeSkin = 'auto';
  if (!['normal', 'large', 'xlarge'].includes(out.prefs.fontScale)) out.prefs.fontScale = 'normal';
  if (!['unknown', 'personalized', 'non_personalized', 'denied'].includes(out.prefs.adConsent)) out.prefs.adConsent = 'unknown';
  if (data.custom) {
    try { out.custom = Workshop.decode(JSON.stringify(data.custom)); }
    catch { damaged = true; }
  }
  if (!['normal','cube3d','custom'].includes(out.mode)) {
    if (out.mode === 'timeattack') out.prefs.timed = true;
    out.mode = 'normal';
  }
  if (out.mode === 'custom' && !out.custom) { out.mode = 'normal'; damaged = true; }
  return out;
}

try {
  const recovered = ProfileJournal.recover(localStorage, storageKey);
  damaged = recovered.damaged;
  lastGood = recovered.current?.raw ?? null;
  book = recovered.current ? migrateBook(recovered.current.data) : structuredClone(defaults);
} catch {
  book = structuredClone(defaults);
  lastGood = null;
  damaged = true;
}

let board, state, index, sessionKey, mark = -1, selectedMech = -1, hintRay = -1, raf = 0, busy = false, cam, viewMessage = '', tone = null;
let combo = 0, activeVoices = 0, ambientSrc = null, masterGain = null, duckScale = 1, timerInterval = 0, timeLeft = 90, recoilId = -1, recoilDelta = [0, 0];
let breakthroughIds = new Set(), clearedRegions = new Set(), boardComps = [], cachedBoardKey = null, staticNodes = [], shapeCache = new Map();
let terminalSerial = -1, hintSerial = -1;
let campaignPrefetch = null, activeCampaignId = null;
let cubeViewport = null, activeCubeSkin = 'snakes';
function updateZoomLabel(z) {
  const fit = by('fit');
  fit.classList.toggle('zoomed', z > 1.15);
  fit.setAttribute('aria-label', 'Toggle board zoom, currently ' + Math.round(z * 100) + '%');
}
function ensureCubeViewport() {
  if (cubeViewport || typeof Cube3D === 'undefined') return cubeViewport;
  const canvas = by('cubeCanvas');
  if (!canvas) return null;
  cubeViewport = Cube3D.createViewport(canvas, {
    onTapPiece: id => actCube(id),
    onZoomChange: z => { updateZoomLabel(z); }
  });
  return cubeViewport;
}
let pendingFinale = false, clearConfetti = null, stopChime = null;
function cancelCelebration() {
  clearConfetti?.(); clearConfetti = null;
  stopChime?.(); stopChime = null;
  pendingFinale = false;
}
function motionAllowed() {
  return !book.prefs.reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function celebrateWin() {
  clearConfetti?.(); clearConfetti = null;
  stopChime?.(); stopChime = null;
  if (document.hidden) return;
  pendingFinale = true;
  if (book.prefs.haptic && window.DeviceFeedback?.haptic) DeviceFeedback.haptic('won');
  if (book.prefs.quiet) return;
  try {
    window.DeviceFeedback?.requestAudioFocus?.();
    const ctx = ensureAudio();
    ctx.resume().catch(() => {});
    stopChime = Celebration.chime(ctx, masterGain);
  } catch {}
}
const wavCache = new Map();
window._wavStatus = {};
window._renderStats = { drawn: 0, culled: 0 };
const flights = new Map(), cmdLog = [];
const pointers = new Map();
let gesture = null, lastTap = null, endlessTier = 1, boardHints = 0, boardRetries = 0, activeShapeName = '', activeDna = null;

function today() { return new Date().toISOString().slice(0, 10); }
function timed() { return book.prefs.timed || book.mode === 'timeattack'; }
function lessonActive() {
  return book.mode === 'normal' && index === 0 && !book.tutorialDone && board.arrows.length === 2;
}
function key() { if (book.prefs.timed) return 'timed/' + book.mode; return book.mode === 'daily' ? 'daily/' + today() : book.mode; }
function dailyIndex() { return Math.floor(Date.parse(today() + 'T00:00:00Z') / 86400000) % LEVELS.length; }
function adventureLevels() { return Studio.ADVENTURE_CHAPTERS.flatMap((c, ci) => c.levels.map((l, li) => ({ ...l, chapter: c, chapterIdx: ci, levelIdx: li }))); }

function persist() {
  try {
    lastGood = ProfileJournal.commit(localStorage, storageKey, book, lastGood);
  } catch {
    viewMessage = 'Device storage is unavailable. Progress will last for this session.';
    by('message').textContent = viewMessage;
  }
}

function allowSandbox() {
  try {
    if (window.DeviceFeedback || window.PuzzleKernel) {
      return window.DeviceFeedback?.isDebugBuild?.() === true;
    }
    // Only the loopback browser test harness can operate without a native bridge.
    return ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);
  } catch {
    return false;
  }
}
const sandboxEnabled = allowSandbox() && typeof AtlasServices !== 'undefined';
const purchaseMachine = sandboxEnabled ? AtlasServices.createPurchaseStateMachine(book) : null;
const adAdapter = sandboxEnabled ? AtlasServices.createAdAdapter() : null;
if (adAdapter) {
  adAdapter.setConsent(book.prefs.adConsent || 'unknown');
  adAdapter.setAdFree(Boolean(book.entitlements?.adFree));
}
if (sandboxEnabled) window.AtlasRuntimeServices = { purchaseMachine, adAdapter };
window.atlasReminderStatus = (granted, status) => {
  if (!granted && book.reminders.enabled) {
    book.reminders.enabled = false;
    DeviceFeedback?.cancelDailyReminder?.();
    persist();
    viewMessage = 'Notification permission was denied (' + status + '). Daily reminders stayed off.';
    by('message').textContent = viewMessage;
  }
};

function grantReward(txnId, xpAmount, meta = {}) {
  if (!txnId || book.ledger[txnId]) return false;
  book.ledger[txnId] = { ts: Date.now(), xp: xpAmount, ...meta };
  book.xp += xpAmount;
  return true;
}

function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (!book.achievements[a.id] && a.check(book)) {
      if (grantReward('ach:' + a.id, a.xp, { achievement: a.id })) {
        book.achievements[a.id] = Date.now();
      }
    }
  }
}

function boardSignature(b) { return ProfileJournal.signature(b); }

function save() {
  if (!board || !state) return;
  const attempts = board.rules === 2
    ? (state.history || []).map(a => ({ type: a.type, id: a.id }))
    : (state.history || []).map(a => a.id);
  book.sessions[sessionKey] = {
    index,
    ...(activeCampaignId ? { campaignId: activeCampaignId } : {}),
    boardSig: boardSignature(board),
    assists: {...assists},
    revealed: hintSerial === state.serial,
    attempts,
    cam,
    paused: state.paused,
    timeLeft: timed() ? timeLeft : undefined
  };
  if (book.mode === 'endless') {
    book.sessions[sessionKey].tier = endlessTier;
    book.sessions[sessionKey].hints = boardHints;
    book.sessions[sessionKey].retries = boardRetries;
  }
  if (Engine.status(state) === 'won') {
    if (book.mode === 'normal' && index === 0) book.tutorialDone = true;
    const winKey = sessionKey + '/' + index;
    const firstWin = !book.wins[winKey];
    book.wins[winKey] = true;
    grantReward('win:' + winKey, board.rules === 2 ? 30 : 15, { mode: book.mode, index });
    if (book.mode === 'daily') {
      const d = today();
      if (!book.dailyDates.includes(d)) book.dailyDates.push(d);
      grantReward('daily:' + d, 40, { date: d });
    }
    if (firstWin && book.mode === 'art' && activeShapeName) {
      book.silhouettes[activeShapeName] = (book.silhouettes[activeShapeName] || 0) + 1;
      grantReward('shape:' + activeShapeName, 35, { shape: activeShapeName });
    }
    if (firstWin && book.analytics !== false && book.prefs.analytics) {
      book.mastery.solved++;
      if (activeDna && activeDna.bends.total >= 3) book.mastery.bentSolved++;
      if (activeDna && activeDna.depth >= 4) book.mastery.deepSolved++;
    }
    checkAchievements();
  }
  persist();
}

function unlimited() { return ['zen', 'flow'].includes(book.mode); }
function stream() { return ['cube3d', 'endless', 'flow', 'expert', 'art', 'timeattack', 'mastermind'].includes(book.mode); }
function campaignMode() { return ['normal','zen'].includes(book.mode); }
function studioSeed(offset) {
  return ((campaignMode() && index >= Campaign.packaged ? Campaign.describe(index).seed : index) + offset) >>> 0;
}
function limitIndex() {
  if (book.mode === 'adventure') return adventureLevels().length - 1;
  if (stream()) return 2147483646;
  return book.mode === 'custom' ? 0 : LEVELS.length - 1;
}

function wrapRules2(spec) {
  const mech = Mechanics.compile(spec);
  return {
    rules: 2,
    n: spec.n,
    spec,
    mech,
    arrows: mech.board.arrows,
    blockers: mech.board.blockers,
    unlocks: mech.board.unlocks,
    name: spec.name || 'Adventure'
  };
}

function prefetchNext() {
  if (!campaignMode() || index < Campaign.packaged - 1 || typeof Worker === 'undefined') return;
  const spec = Campaign.describe(Campaign.next(index));
  const entry = { id: spec.id, controller: new AbortController(), board: null };
  campaignPrefetch = entry;
  Workshop.background.requestAsync(spec.seed, spec.config, { isActive: false, signal: entry.controller.signal }).then(result => {
    if (result.status === 'ok' && campaignPrefetch === entry) entry.board = result.board;
    if (result.status === 'error' || result.status === 'invalid') console.warn('Campaign prefetch:', result.error || result.status);
  });
}

function getBoard(warm) {
  activeShapeName = '';
  if (campaignMode() && index >= Campaign.packaged) {
    const spec = Campaign.describe(index);
    activeCampaignId = spec.id;
    return warm?.id === spec.id && warm.board ? warm.board : Campaign.generate(spec, LEVELS).board;
  }
  const level = book.mode === 'normal' ? Campaign.normalLevel(LEVELS,index) : LEVELS[index % LEVELS.length];
  const backup = Engine.compile(level.n, level.paths);
  if (book.mode === 'cube3d') {
    return Cube3D.getLevel(index, book.prefs.cubeSkin || 'auto');
  }
  if (book.mode === 'custom') {
    return book.custom.rules === 2 ? wrapRules2(book.custom) : Engine.compile(book.custom.n, book.custom.paths);
  }
  if (book.mode === 'adventure') {
    const adv = adventureLevels()[index % adventureLevels().length];
    return adv.rules === 2 ? wrapRules2(adv) : { ...Engine.compile(adv.n, adv.paths), name: adv.name, chapter: adv.chapter };
  }
  if (book.mode === 'art') {
    const shape = Workshop.shapes[index % Workshop.shapes.length];
    activeShapeName = shape;
    const cand = Workshop.silhouette(index + 123, shape, 6 + (index % 5), Math.min(4, 1 + Math.floor(index / 4)));
    return Workshop.valid(cand) ? cand : backup;
  }
  if (!stream()) return backup;
  if (book.mode === 'expert') return Workshop.chooseExpert(index + 8801, index, backup).board;
  const family = book.mode === 'flow' ? (index % 4 === 3 ? 'relaxing' : 'cascade')
    : book.mode === 'mastermind' ? 'masterpiece'
    : book.mode === 'timeattack' ? 'cascade'
    : book.mode === 'endless' ? PuzzleDNA.pickEndlessFamily(index, book.adaptive, Workshop.families)
    : Workshop.families[index % Workshop.families.length];
  const tier = book.mode === 'endless' ? endlessTier
    : book.mode === 'mastermind' ? 4
    : book.mode === 'timeattack' ? Math.min(3, 1 + Math.floor(index / 3))
    : Math.min(4, 1 + Math.floor(index / 4));
  return Workshop.choose(index + 4301, tier, family, backup).board;
}

function stopTimer() { clearInterval(timerInterval); timerInterval = 0; }
function startTimer() {
  stopTimer();
  if (!timed() || Engine.status(state) !== 'playing') return;
  if (timeLeft === 0) return;
  timerInterval = setInterval(() => {
    if (document.hidden || sheet.open || state.paused || Engine.status(state) !== 'playing') return;
    timeLeft = Math.max(0, timeLeft - 1);
    updateMetaBadge();
    if (timeLeft === 0) expired();
  }, 1000);
}
function expired() {
  stopTimer();
  save();
  panel('Time is up', 'Try this level again or play without a timer.', [
    ['Try again', restart],
    ['Play untimed', () => { book.prefs.timed = false; load(book.sessions[key()]?.index === index ? undefined : index); }],
    ['Change mode', chooseMode]
  ]);
}

let assists, rewardRequest = null, rewardSerial = 0;
const freshAssists = () => ({hints:2,undos:3});
function load(override, carry) {
  rewardRequest = null;
  clearGesture();
  stopMotion();
  stopTimer();
  sessionKey = key();
  const saved = book.sessions[sessionKey];
  assists = freshAssists();
  if (override === undefined && saved?.assists) {
    for (const k of Object.keys(assists)) {
      const v = saved.assists[k];
      if (Number.isInteger(v) && v >= 0 && v <= 5) assists[k] = v;
    }
  }
  index = override ?? (book.mode === 'daily' ? dailyIndex() : saved?.index ?? 0);
  if (!(campaignMode() ? Campaign.validIndex(index) : Number.isInteger(index) && index >= 0 && index <= limitIndex())) { index = 0; damaged = true; }
  if (book.mode === 'endless') {
    if (override !== undefined && state && Engine.status(state) === 'won' && override === saved?.index + 1 && book.prefs.personalize) {
      const fam = activeDna ? PuzzleDNA.classify(board, activeDna).primary : null;
      book.adaptive = PuzzleDNA.evaluateSkillStep(book.adaptive, {
        won: true,
        mistakes: 3 - state.lives,
        hints: boardHints,
        retries: boardRetries,
        personalize: true,
        family: fam
      });
      endlessTier = book.adaptive.tier;
    } else if (override === undefined && Number.isInteger(saved?.tier) && saved.tier >= 0 && saved.tier <= 4) {
      endlessTier = saved.tier;
    } else {
      endlessTier = Number.isInteger(book.adaptive?.tier) ? book.adaptive.tier : Math.min(4, 1 + Math.floor(index / 4));
    }
  }
  boardHints = override === undefined && Number.isInteger(saved?.hints) ? saved.hints : 0;
  boardRetries = override === undefined && Number.isInteger(saved?.retries) ? saved.retries : 0;
  lastTap = null;
  combo = 0;
  selectedMech = -1;
  hintRay = -1;
  recoilId = -1;
  terminalSerial = -1;
  hintSerial = -1;
  breakthroughIds.clear();
  clearedRegions.clear();
  shapeCache.clear();
  cachedBoardKey = null;
  const warm = campaignPrefetch;
  campaignPrefetch = null;
  warm?.controller.abort();
  activeCampaignId = null;
  const generated = campaignMode() && index >= Campaign.packaged;
  const compilePinned = (n, paths) => {
    const pinned = Engine.compile(n, paths);
    if (!Workshop.valid(pinned)) throw Error('Unsolvable saved board');
    return pinned;
  };
  let revisionOk = true;
  if (carry) {
    board = carry.board;
    activeCampaignId = carry.id;
  } else if (generated && saved?.index === index && saved.boardSig) {
    try {
      board = ProfileJournal.restoreStatic(saved.boardSig, compilePinned);
      activeCampaignId = saved.campaignId ?? Campaign.describe(index).id;
    } catch { revisionOk = false; damaged = true; board = getBoard(warm); }
  } else {
    board = getBoard(warm);
    if (!board.isCube3D && override === undefined && saved?.index === index) {
      try {
        board = ProfileJournal.resolveBoard(saved, board, compilePinned, spec => wrapRules2(Workshop.decode(JSON.stringify(spec))));
      } catch { revisionOk = false; damaged = true; }
    }
  }
  // Preserve the original geometry of a saved Cube when its difficulty band changes.
  if (board.isCube3D && override === undefined && saved?.boardSig && saved.boardSig !== boardSignature(board)) {
    try { board = Cube3D.restore(saved.boardSig, board); }
    catch { revisionOk = false; damaged = true; }
  }
  activeCubeSkin = board.isCube3D ? board.themeId : 'snakes';
  boardComps = (board.isCube3D || board.rules === 2) ? [] : Engine.components(board).filter(g => g.length >= 2);
  activeDna = (board.isCube3D || board.rules === 2) ? null : PuzzleDNA.extract(board);
  state = startGame(board, unlimited() ? 'zen' : book.mode);
  cam = { z: 1, x: 0, y: 0 };
  mark = -1;
  viewMessage = '';
  timeLeft = (override === undefined && Number.isInteger(saved?.timeLeft) && saved.timeLeft >= 0 && saved.timeLeft <= 90) ? saved.timeLeft : 90;
  cmdLog.length = 0;

  if (override === undefined && saved && revisionOk) {
    try {
      if (saved.index === index && Array.isArray(saved.attempts) && saved.attempts.length <= board.arrows.length * 4 + 6) {
        for (const item of saved.attempts) {
          const cmd = typeof item === 'number'
            ? { seq: state.serial + 1, type: 'attempt', id: item }
            : { seq: state.serial + 1, type: item.type, id: item.id };
          const r = dispatchGame(board, state, cmd);
          if (!['removed', 'blocked', 'rotated', 'reversed'].includes(r.event)) throw Error();
          state = r.state;
        }
        if (saved.cam && ['z', 'x', 'y'].every(k => Number.isFinite(saved.cam[k]))) cam = { ...saved.cam };
        if (saved.revealed) hintSerial = state.serial;
        if (saved.paused === true && !(timed() && timeLeft === 0)) command('pause');
      }
    } catch {
      state = startGame(board, unlimited() ? 'zen' : book.mode);
      damaged = true;
    }
  }
  if (board.isCube3D) ensureCubeViewport()?.setBoard(board, state, { themeId: activeCubeSkin, mixed: book.prefs.cubeSkin === 'auto', resetCamera: true });
  bound();
  if (damaged) { viewMessage = 'We recovered this puzzle after a damaged save.'; damaged = false; }
  save();
  render();
  startTimer();
  if (state.paused) showPause(); else terminal();
  prefetchNext();
}

function stopMotion() {
  cancelCelebration();
  cancelAnimationFrame(raf);
  for (const f of flights.values()) {
    f.shadow?.remove();
    f.headShadow?.remove();
    f.side?.remove();
    f.headSide?.remove();
    f.head?.remove();
    f.spec?.remove();
    f.ghost?.remove();
  }
  flights.clear();
  busy = false;
  raf = 0;
}

function bound() {
  cam.z = Math.max(1, Math.min(3.5, cam.z));
  const lim = span() * (1 - 1 / cam.z) / 2;
  cam.x = Math.max(-lim, Math.min(lim, cam.x));
  cam.y = Math.max(-lim, Math.min(lim, cam.y));
}
function span() { return (board.n - 1) * unit + 2 * pad; }
let mmActive = false;
function updateMinimap() {
  if (!minimap || !board || !state) return;
  const show = cam.z > 1.05;
  minimap.toggleAttribute('hidden', !show);
  minimap.style.display = show ? 'block' : 'none';
  if (!show) return;
  const sp = span(), len = sp / cam.z;
  const vx = (sp - len) / 2 + cam.x, vy = (sp - len) / 2 + cam.y;
  minimap.setAttribute('viewBox', `0 0 ${sp} ${sp}`);
  minimap.replaceChildren();
  const pal = activePalette(), cols = getBoardColors();
  const buckets = new Map();
  for (let id = 0; id < board.arrows.length; id++) {
    if (!state.live[id]) continue;
    const pts = arrowVisualPts(id);
    let seg = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length; i++) seg += ' L' + pts[i][0].toFixed(1) + ',' + pts[i][1].toFixed(1);
    const c = pal[cols[id] % pal.length].top;
    buckets.set(c, (buckets.get(c) || '') + seg + ' ');
  }
  for (const [stroke, d] of buckets.entries()) {
    minimap.append(svgEl('path', { d, class: 'mm-arrow', style: 'stroke:' + stroke }));
  }
  minimap.append(svgEl('rect', { x: vx, y: vy, width: len, height: len, class: 'mm-vp' }));
}
function panFromMinimap(e) {
  const rect = minimap.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  if (cam.z < 1.5) cam.z = 1.75;
  const fx = (e.clientX - rect.left) / rect.width - 0.5;
  const fy = (e.clientY - rect.top) / rect.height - 0.5;
  const sp = span();
  cam.x = fx * sp;
  cam.y = fy * sp;
  updateCamera();
}
if (minimap) {
  minimap.onpointerdown = e => { e.stopPropagation(); e.preventDefault(); mmActive = true; try { minimap.setPointerCapture?.(e.pointerId); } catch {} panFromMinimap(e); };
  minimap.onpointermove = e => { if (!mmActive) return; e.stopPropagation(); e.preventDefault(); panFromMinimap(e); };
  const stopMm = e => { if (!mmActive) return; e.stopPropagation(); mmActive = false; save(); };
  minimap.onpointerup = stopMm;
  minimap.onpointercancel = stopMm;
}
let lastCullCam = { x: 0, y: 0, z: 1 };
function updateCamera() {
  bound();
  const len = span() / cam.z;
  svg.setAttribute('viewBox', [(span() - len) / 2 + cam.x, (span() - len) / 2 + cam.y, len, len].join(' '));
  updateZoomLabel(cam.z);
  updateMinimap();
  if (board && (board.n >= 16 || cam.z > 1.05) && (Math.abs(cam.x - lastCullCam.x) + Math.abs(cam.y - lastCullCam.y) > unit || Math.abs(cam.z - lastCullCam.z) > 0.15)) {
    lastCullCam = { x: cam.x, y: cam.y, z: cam.z };
    drawBoard(true);
  }
}
const ARROW_PALETTES = {
  light: [
    { top: '#dc2646', mid: '#b01a35', side: '#7f1126', hi: '#ffe4e9' },
    { top: '#2563eb', mid: '#1d4ed8', side: '#16358f', hi: '#dbeafe' },
    { top: '#0d8a7e', mid: '#0a6c63', side: '#074842', hi: '#ccfbf1' },
    { top: '#b85d06', mid: '#924805', side: '#663103', hi: '#fef3c7' },
    { top: '#7c3aed', mid: '#6228c4', side: '#431a8d', hi: '#ede9fe' },
    { top: '#15803d', mid: '#11632f', side: '#0a431f', hi: '#dcfce7' },
    { top: '#be1884', mid: '#971268', side: '#690b47', hi: '#fce7f3' },
    { top: '#d9480f', mid: '#ac370a', side: '#762305', hi: '#ffedd5' }
  ],
  dark: [
    { top: '#22d3ee', mid: '#0ea5c0', side: '#0a6b7d', hi: '#ecfeff' },
    { top: '#ff6b8b', mid: '#d64566', side: '#91223d', hi: '#ffe4ea' },
    { top: '#fbbf24', mid: '#d1920c', side: '#8c5d04', hi: '#fef9c3' },
    { top: '#34d399', mid: '#1aa673', side: '#0c6b49', hi: '#d1fae5' },
    { top: '#b794f4', mid: '#8b62d9', side: '#583799', hi: '#ede9fe' },
    { top: '#fb923c', mid: '#d46a1a', side: '#8f4109', hi: '#ffedd5' },
    { top: '#60a5fa', mid: '#3678d9', side: '#1f4d99', hi: '#dbeafe' },
    { top: '#f472b6', mid: '#cc468b', side: '#8a2359', hi: '#fce7f3' }
  ]
};
let boardColors = [], boardColorsKey = '';
function activePalette() {
  return ['night', 'neon'].includes(book?.prefs?.theme) ? ARROW_PALETTES.dark : ARROW_PALETTES.light;
}
function getBoardColors() {
  const bKey = boardSignature(board);
  if (boardColorsKey === bKey && boardColors.length === board.arrows.length) return boardColors;
  boardColorsKey = bKey;
  const n = board.n, m = board.arrows.length, palLen = ARROW_PALETTES.light.length;
  const occ = new Map();
  for (let id = 0; id < m; id++) {
    for (const c of board.arrows[id]) occ.set(c, id);
  }
  const adj = Array.from({ length: m }, () => new Set());
  for (let id = 0; id < m; id++) {
    for (const b of (board.blockers?.[id] || [])) { adj[id].add(b); adj[b]?.add(id); }
    for (const u of (board.unlocks?.[id] || [])) { adj[id].add(u); adj[u]?.add(id); }
    for (const c of board.arrows[id]) {
      const r = Math.floor(c / n), col = c % n;
      for (const nb of [col > 0 ? c - 1 : -1, col + 1 < n ? c + 1 : -1, r > 0 ? c - n : -1, r + 1 < n ? c + n : -1]) {
        if (nb < 0) continue;
        const other = occ.get(nb);
        if (other !== undefined && other !== id) { adj[id].add(other); adj[other].add(id); }
      }
    }
  }
  const colors = new Array(m).fill(-1);
  const seed = (index * 5 + n) % palLen;
  for (let id = 0; id < m; id++) {
    const used = new Set();
    for (const nb of adj[id]) if (colors[nb] >= 0) used.add(colors[nb]);
    let chosen = (id * 3 + seed) % palLen;
    for (let k = 0; k < palLen; k++) {
      const cand = (chosen + k) % palLen;
      if (!used.has(cand)) { chosen = cand; break; }
    }
    colors[id] = chosen;
  }
  boardColors = colors;
  return colors;
}
function arrowPalette(id) {
  const pal = activePalette(), cols = getBoardColors();
  return pal[(cols[id] ?? id) % pal.length];
}

function point(c) { return [pad + (c % board.n) * unit, pad + Math.floor(c / board.n) * unit]; }
function head(p) {
  const h = p.at(-1), a = p.at(-2), dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const vx = dx / len, vy = dy / len;
  return [[h[0] - vx * 7.6 - vy * 5.4, h[1] - vy * 7.6 + vx * 5.4], h, [h[0] - vx * 7.6 + vy * 5.4, h[1] - vy * 7.6 - vx * 5.4]];
}
function headDartPts(p) {
  const h = p.at(-1), a = p.at(-2), dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy) || 1;
  const vx = dx / len, vy = dy / len;
  return [
    [h[0] - vx * 8.0 - vy * 5.5, h[1] - vy * 8.0 + vx * 5.5],
    h,
    [h[0] - vx * 8.0 + vy * 5.5, h[1] - vy * 8.0 - vx * 5.5],
    [h[0] - vx * 5.4, h[1] - vy * 5.4]
  ];
}
function headDartD(p) {
  const d = headDartPts(p);
  return 'M' + d.map(v => v[0].toFixed(2) + ',' + v[1].toFixed(2)).join(' L') + ' Z';
}
function shaftPts(p) {
  if (p.length < 2) return p;
  const h = p.at(-1), a = p.at(-2), dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy);
  if (len <= 7) return p;
  const trim = Math.min(5.2, len * 0.42);
  return [...p.slice(0, -1), [h[0] - (dx / len) * trim, h[1] - (dy / len) * trim]];
}
function path(p) { return 'M' + p.map(v => v[0].toFixed(2) + ',' + v[1].toFixed(2)).join(' L'); }
function shape(p) { return Touch.roundedPolyline(shaftPts(p), 7.5) + ' ' + path(head(p)); }
function specShape(p) { return Touch.roundedPolyline(shaftPts(p), 7.5); }
function svgEl(name, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; }

function arrowVisualPts(id) {
  let pts = board.arrows[id].map(point);
  if (board.rules !== 2) return pts;
  if (state.reversed && state.reversed[id]) pts = pts.slice().reverse();
  const turns = (state.turns && state.turns[id]) || 0;
  if (turns) {
    const h = pts.at(-1), p = pts.at(-2);
    let dx = h[0] - p[0], dy = h[1] - p[1];
    for (let i = 0; i < turns; i++) [dx, dy] = [-dy, dx];
    // Draw a crisp bent tip extension showing rotated exit orientation
    const ext = [h[0] + dx * 0.25, h[1] + dy * 0.25];
    pts = [...pts, ext];
  }
  return pts;
}

function label(id) {
  const p = board.arrows[id], a = p.at(-2), b = p.at(-1);
  const dir = b === a + board.n ? 'down' : b === a - board.n ? 'up' : b > a ? 'right' : 'left';
  return 'Arrow ' + (id + 1) + ', ' + dir + ', row ' + (Math.floor(b / board.n) + 1) + ', column ' + (b % board.n + 1);
}

function ensureStaticGrid() {
  const bKey = boardSignature(board);
  if (cachedBoardKey === bKey && staticNodes.length) return;
  cachedBoardKey = bKey;
  svg.replaceChildren();
  staticNodes = [];
  const slabPad = Math.min(11, pad * 0.72), sx = pad - slabPad, sy = pad - slabPad;
  const sw = (board.n - 1) * unit + slabPad * 2, rx = Math.min(14, unit * 0.5);
  const slabShadow = svgEl('rect', { x: sx + 1.5, y: sy + 6, width: sw, height: sw, rx, class: 'board-slab-shadow', 'aria-hidden': 'true' });
  const slabSide = svgEl('rect', { x: sx, y: sy + 4, width: sw, height: sw, rx, class: 'board-slab-side', 'aria-hidden': 'true' });
  const slabFace = svgEl('rect', { x: sx, y: sy, width: sw, height: sw, rx, class: 'board-slab-face', 'aria-hidden': 'true' });
  const slabWell = svgEl('rect', { x: sx + 1.5, y: sy + 1.5, width: sw - 3, height: sw - 3, rx: Math.max(4, rx - 1.5), class: 'board-well', 'aria-hidden': 'true' });
  svg.append(slabShadow, slabSide, slabFace, slabWell);
  staticNodes.push(slabShadow, slabSide, slabFace, slabWell);

  const maskSet = board.rules === 2 && board.spec.mask ? new Set(board.spec.mask) : null;
  if (board.n <= 18 && !maskSet) {
    let tileD = '';
    const x0 = sx + 1.5, x1 = sx + sw - 1.5;
    for (let i = 1; i < board.n; i++) {
      const p = pad + (i - 0.5) * unit;
      tileD += `M${x0.toFixed(1)},${p.toFixed(1)} H${x1.toFixed(1)} M${p.toFixed(1)},${x0.toFixed(1)} V${x1.toFixed(1)} `;
    }
    if (tileD) {
      const tileGrid = svgEl('path', { d: tileD, class: 'tile-grid', 'aria-hidden': 'true' });
      svg.append(tileGrid);
      staticNodes.push(tileGrid);
    }
  }
  let dotD = '', hiD = '';
  const hiSockets = board.n <= 28;
  for (let c = 0; c < board.n * board.n; c++) {
    if (maskSet && !maskSet.has(c)) continue;
    const [cx, cy] = point(c);
    dotD += 'M' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' h0.01 ';
    if (hiSockets) hiD += 'M' + cx.toFixed(1) + ',' + (cy + 0.9).toFixed(1) + ' h0.01 ';
  }
  if (hiSockets) {
    const dotsHi = svgEl('path', { d: hiD, class: 'dot-grid-hi', 'stroke-width': 2.6, 'aria-hidden': 'true' });
    svg.append(dotsHi);
    staticNodes.push(dotsHi);
  }
  const dots = svgEl('path', { d: dotD, class: 'dot-grid', 'stroke-width': 2.5, 'aria-hidden': 'true' });
  svg.append(dots);
  staticNodes.push(dots);
  if (board.rules === 2) {
    for (const [pi, pair] of (board.spec.portals || []).entries()) {
      for (const c of pair) {
        const [cx, cy] = point(c);
        const well = svgEl('circle', { cx, cy: cy + 0.8, r: 7.4, class: 'portal-well' });
        const ring = svgEl('circle', { cx, cy, r: 7, class: 'portal-ring' });
        const t = svgEl('text', { x: cx, y: cy, class: 'glyph' });
        t.textContent = String.fromCharCode(65 + pi);
        svg.append(well, ring, t);
        staticNodes.push(well, ring, t);
      }
    }
    for (const [c, keyId] of (board.spec.gates || [])) {
      const [cx, cy] = point(c);
      const side = svgEl('rect', { x: cx - 6, y: cy - 3.5, width: 12, height: 12, rx: 3, class: 'gate-side' });
      const box = svgEl('rect', { x: cx - 6, y: cy - 6, width: 12, height: 12, rx: 3, class: 'gate-box' });
      const t = svgEl('text', { x: cx, y: cy, class: 'glyph' });
      t.textContent = 'G' + (keyId + 1);
      svg.append(side, box, t);
      staticNodes.push(side, box, t);
    }
  }
}

function getArrowGeom(id) {
  const rev = board.rules === 2 && state.reversed && state.reversed[id] ? 1 : 0;
  const turns = board.rules === 2 && state.turns && state.turns[id] ? state.turns[id] : 0;
  const key = id + ':' + rev + ':' + turns;
  if (shapeCache.has(key)) return shapeCache.get(key);
  const pts = arrowVisualPts(id);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [px, py] of pts) {
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  const entry = {
    pts,
    d: shape(pts),
    headD: headDartD(pts),
    specD: specShape(pts),
    midPt: pts[Math.floor(pts.length / 2)],
    minX: minX - unit,
    minY: minY - unit,
    maxX: maxX + unit,
    maxY: maxY + unit
  };
  shapeCache.set(key, entry);
  return entry;
}

let touchIndex = null, touchIndexKey = '', previewId = -1, longPressTimer = null, longPressTriggered = false, panSettleUntil = 0;

function drawBoard(skipCamUpdate = false) {
  touchIndex = null;
  touchIndexKey = '';
  ensureStaticGrid();
  for (const el of [...svg.querySelectorAll('g[role=button], .ray-guide')]) el.remove();
  const sw = book.prefs.thick ? 5.1 : 3.9;
  const extrudeY = book.prefs.thick ? 3.5 : 2.9;
  const fast3D = board.n >= 32;

  if (hintRay >= 0 && state.live[hintRay]) {
    const pts = getArrowGeom(hintRay).pts, h = pts.at(-1), a = pts.at(-2);
    const dx = h[0] - a[0], dy = h[1] - a[1], len = Math.hypot(dx, dy) || 1;
    const end = [h[0] + (dx / len) * span(), h[1] + (dy / len) * span()];
    svg.append(svgEl('path', { d: 'M' + h[0] + ',' + h[1] + ' L' + end[0] + ',' + end[1], class: 'ray-guide' }));
  }

  const sp = span(), len = sp / cam.z;
  const cull = cam.z > 1.05 || board.n >= 16;
  const vx0 = (sp - len) / 2 + cam.x - unit, vy0 = (sp - len) / 2 + cam.y - unit;
  const vx1 = vx0 + len + unit * 2, vy1 = vy0 + len + unit * 2;
  let drawn = 0, culled = 0;

  state.live.forEach((live, id) => {
    if (!live) return;
    const geom = getArrowGeom(id);
    if (cull && (geom.maxX < vx0 || geom.minX > vx1 || geom.maxY < vy0 || geom.minY > vy1)) {
      culled++;
      return;
    }
    drawn++;
    const col = arrowPalette(id);
    const g = svgEl('g', {
      role: 'button',
      tabindex: 0,
      'aria-label': label(id),
      'data-id': id,
      style: `--arrow-top:${col.top};--arrow-mid:${col.mid};--arrow-side:${col.side};--arrow-hi:${col.hi}`
    });
    const isLocked = board.rules === 2 && (board.spec.locks || []).some(([a, k]) => a === id && state.live[k]);
    if (lessonActive() && id === state.live.findIndex(Boolean)) g.classList.add('coach');
    let cls = 'ink';
    if (id === mark) { cls += ' signal'; g.classList.add('is-signal'); }
    else if (id === previewId) { cls += ' preview'; g.classList.add('is-preview'); }
    else if (id === selectedMech) { cls += ' selected'; g.classList.add('is-selected'); }
    else if (breakthroughIds.has(id)) cls += ' breakthrough';
    if (isLocked) { cls += ' locked'; g.classList.add('is-locked'); }
    if (id === recoilId) {
      g.classList.add('recoil');
      g.style.setProperty('--rx', recoilDelta[0] + 'px');
      g.style.setProperty('--ry', recoilDelta[1] + 'px');
      // The nudge plays once; later redraws (pan culling, long-press, settings) must not replay it.
      g.addEventListener('animationend', () => { if (recoilId === id) recoilId = -1; g.classList.remove('recoil'); }, { once: true });
    }

    const shTf = `translate(1.3, ${(extrudeY + 1.9).toFixed(2)})`;
    const sdTf = `translate(0.55, ${extrudeY.toFixed(2)})`;
    g.append(svgEl('path', {
      d: geom.d,
      class: 'arrow-shadow',
      'stroke-width': sw + 1.2,
      transform: shTf
    }));
    g.append(svgEl('path', {
      d: geom.headD,
      class: 'arrow-head-shadow',
      'stroke-width': 1.2,
      transform: shTf
    }));
    g.append(svgEl('path', {
      d: geom.d,
      class: 'arrow-side',
      'stroke-width': sw + 0.5,
      transform: sdTf
    }));
    g.append(svgEl('path', {
      d: geom.headD,
      class: 'arrow-head-side',
      'stroke-width': 1.2,
      transform: sdTf
    }));
    if (!fast3D) {
      g.append(svgEl('path', {
        d: geom.d,
        class: 'arrow-mid',
        'stroke-width': sw + 0.25,
        transform: `translate(0.28, ${(extrudeY * 0.5).toFixed(2)})`
      }));
    }
    g.append(svgEl('path', { d: geom.headD, class: 'arrow-head', 'stroke-width': 1.2 }));
    g.append(svgEl('path', { d: geom.d, class: cls, 'stroke-width': sw }));
    if (!fast3D && !isLocked) {
      g.append(svgEl('path', {
        d: geom.specD,
        class: 'arrow-spec',
        'stroke-width': (sw * 0.28).toFixed(2),
        transform: 'translate(-0.4, -0.95)'
      }));
    }

    let badge = '';
    if (id === mark) badge = '!';
    else if (board.rules === 2) {
      if (isLocked) badge = 'L';
      else if ((board.spec.rotating || []).includes(id)) badge = '↻';
      else if ((board.spec.reversible || []).includes(id)) badge = '⇄';
    }
    if (badge) {
      const tag = svgEl('text', { x: geom.midPt[0], y: geom.midPt[1] - 6, class: 'glyph' });
      tag.textContent = badge;
      g.append(tag);
    }

    g.addEventListener('keydown', e => {
      if (['Enter', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) act(id); }
    });
    g.addEventListener('click', e => { if (!e.detail) act(id); });
    svg.append(g);
  });
  window._renderStats = { drawn, culled };
  if (!skipCamUpdate) updateCamera();
}

function updateMetaBadge() {
  const pill = by('metaBadge');
  if (timed()) {
    pill.textContent = Math.floor(timeLeft / 60) + ':' + String(timeLeft % 60).padStart(2, '0');
    pill.classList.toggle('urgent', timeLeft <= 10);
    return;
  }
  if (book.mode === 'expert') { pill.textContent = 'Expert · ' + board.n + '×' + board.n; return; }
  if (book.mode === 'art' && activeShapeName) { pill.textContent = activeShapeName; return; }
  if (book.mode === 'adventure' && board.chapter) { pill.textContent = board.chapter.id.toUpperCase(); return; }

  pill.textContent = '';
}

function render() {
  document.documentElement.dataset.font = book.prefs.fontScale;
  document.body.dataset.theme = book.prefs.theme;
  document.body.classList.toggle('mono', book.mode === 'normal');
  if (window.DeviceFeedback?.setThemeMode) DeviceFeedback.setThemeMode(book.mode === 'normal' || !['night', 'neon'].includes(book.prefs.theme));
  updateAmbient();
  const mode = book.mode, remaining = state.live.filter(Boolean).length;
  const isCube = Boolean(board?.isCube3D);
  by('title').textContent = mode === 'custom' ? board.name || book.custom.name : 'Level ' + Campaign.level(index);
  by('mode').textContent = modes[mode] + ' ▾';
  updateMetaBadge();
  by('lives').textContent = unlimited() ? '∞  Unlimited' : ('♥ '.repeat(state.lives) + '♡ '.repeat(3 - state.lives)).trim();
  by('lives').setAttribute('aria-label', unlimited() ? 'Unlimited lives' : state.lives + ' lives');
  const totalCount = isCube ? board.pieces.length : board.arrows.length;
  by('remaining').textContent = remaining + ' of ' + totalCount + (isCube ? ' left on cube' : ' arrows left');
  document.body.classList.toggle('cube-mode', isCube);
  document.body.classList.toggle('still', !motionAllowed());

  const mechBar = by('mechActions');
  const showMech = !isCube && board.rules === 2 && selectedMech >= 0 && state.live[selectedMech];
  mechBar.hidden = !showMech;
  if (showMech) {
    by('mechRotate').disabled = !(board.spec.rotating || []).includes(selectedMech);
    by('mechReverse').disabled = !(board.spec.reversible || []).includes(selectedMech);
  }

  const lesson = [
    'Tap an arrow with a clear path beyond its tip.',
    'Trace the last segment to see which way an arrow leaves.',
    'Use Hint to find a clear arrow. Tap Hint again to see why.'
  ];
  const role = campaignMode() ? LEVELS[index]?.role : 'standard';
  by('message').textContent = viewMessage || (isCube ? 'Drag to turn. Tap a piece with a clear exit.' : role === 'tutorial' ? lesson[index] : role === 'milestone' ? 'Milestone puzzle. Trace the dependency chain carefully.' : 'Find a clear exit.');
  by('undo').disabled = !state.history.length;
  by('hintCount').textContent = assists.hints;
  by('undoCount').textContent = assists.undos;
  if (lessonActive() && !state.paused && state.live.some(Boolean) && !viewMessage.includes('recovered')) {
    by('message').textContent = state.live[0] ? 'Tap the teal arrow. Its path to the left is clear.' : 'Now tap the last arrow to finish the level.';
  }

  if (isCube) {
    svg.hidden = true;
    svg.style.display = 'none';
    if (minimap) { minimap.hidden = true; minimap.style.display = 'none'; }
    const vp = ensureCubeViewport();
    if (vp) {
      vp.show(true);
      vp.updateState(state, { themeId: activeCubeSkin, mixed: book.prefs.cubeSkin === 'auto', mark, hint: hintRay });
      updateZoomLabel(vp.getZoom());
    }
  } else {
    cubeViewport?.show(false);
    svg.hidden = false;
    svg.style.display = 'block';
    drawBoard();
  }
}

const WAV_MAP = {
  ambient: 'ambient_calm.wav'
};

function ensureAudio() {
  tone ??= new AudioContext();
  if (!masterGain && tone) {
    masterGain = tone.createGain();
    masterGain.gain.value = duckScale;
    masterGain.connect(tone.destination);
  }
  return tone;
}

function preloadWav(name) {
  const file = WAV_MAP[name];
  if (!file || wavCache.has(name) || typeof fetch !== 'function') return;
  wavCache.set(name, null);
  fetch(file).then(r => r.ok ? r.arrayBuffer() : null).then(buf => buf && ensureAudio().decodeAudioData(buf)).then(decoded => {
    if (decoded) { wavCache.set(name, decoded); window._wavStatus[name] = true; }
  }).catch(() => {});
}

function updateAmbient() {
  if (book.prefs.quiet || !book.prefs.ambient || document.hidden || state?.paused) {
    if (ambientSrc) { try { ambientSrc.stop(); } catch {} ambientSrc = null; }
    return;
  }
  preloadWav('ambient');
  const buf = wavCache.get('ambient');
  if (!buf || ambientSrc) return;
  try {
    const ctx = ensureAudio();
    ctx.resume().catch(() => {});
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.25;
    src.connect(g); g.connect(masterGain);
    src.start();
    ambientSrc = src;
  } catch {}
}

window.atlasAudioFocus = focusChange => {
  if (focusChange === -1 || focusChange === -2) {
    duckScale = 0;
    if (masterGain && tone) masterGain.gain.setTargetAtTime(0, tone.currentTime, 0.02);
    if (ambientSrc) { try { ambientSrc.stop(); } catch {} ambientSrc = null; }
  } else if (focusChange === -3) {
    duckScale = 0.25;
    if (masterGain && tone) masterGain.gain.setTargetAtTime(0.25, tone.currentTime, 0.03);
  } else if (focusChange >= 1) {
    duckScale = 1.0;
    if (masterGain && tone) masterGain.gain.setTargetAtTime(1.0, tone.currentTime, 0.03);
    updateAmbient();
  }
};

function sound(kind) {
  if (book.prefs.haptic && window.DeviceFeedback) {
    if (typeof DeviceFeedback.hasVibrator !== 'function' || DeviceFeedback.hasVibrator()) {
      if (typeof DeviceFeedback.haptic === 'function') DeviceFeedback.haptic(kind);
      else DeviceFeedback.tap();
    }
  }
  if (book.prefs.quiet || document.hidden || activeVoices >= 4) return;
  if (window.DeviceFeedback?.requestAudioFocus) DeviceFeedback.requestAudioFocus();
  try {
    const ctx = ensureAudio();
    ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    const playTone = (freqStart, freqEnd, dur, gainPeak, delay = 0) => {
      activeVoices++;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freqStart, t + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + delay + dur);
      g.gain.setValueAtTime(0, t + delay);
      g.gain.linearRampToValueAtTime(gainPeak, t + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      g.gain.linearRampToValueAtTime(0, t + delay + dur + 0.015);
      o.connect(g); g.connect(masterGain || ctx.destination);
      o.start(t + delay); o.stop(t + delay + dur + 0.02);
      o.onended = () => { activeVoices = Math.max(0, activeVoices - 1); };
    };
    if (kind === 'removed' || kind === 'breakthrough') {
      activeVoices++;
      try {
        Celebration.swoosh(ctx, masterGain, combo, () => activeVoices--);
      } catch (error) { activeVoices--; throw error; }
    } else if (kind === 'blocked') playTone(196, 146.83, 0.17, 0.032);
    else if (kind === 'hint') playTone(600, 740, 0.12, 0.03);
    else playTone(380, 420, 0.08, 0.02);
  } catch {}
}

function command(type, id) {
  const cmd = { type, id, seq: state.serial + 1 };
  const r = dispatchGame(board, state, cmd);
  state = r.state;
  cmdLog.push({ cmd, event: r.event, blocker: r.blocker ?? -1, lives: state.lives, serial: state.serial });
  if (cmdLog.length > 500) cmdLog.shift();
  return r;
}

function startFlight(id, pts) {


  // Slide each tail through the entire path and beyond the visible viewport.
  // Crossings must not delete an earlier flight partway through its exit.
  const h = pts.at(-1), a = pts.at(-2);
  const len = Math.hypot(h[0]-a[0], h[1]-a[1]) || 1;
  const dx = (h[0]-a[0])/len, dy = (h[1]-a[1])/len;
  const body = pts.slice(1).reduce((sum,p,i) => sum + Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0);
  const view = svg.viewBox.baseVal;
  const aspect = svg.clientWidth / Math.max(1,svg.clientHeight);
  const margin = span() * Math.max(aspect,1/aspect,1) * 0.5 + unit;
  const distance = body + margin + Math.max(0,dx*(view.x+view.width/2-h[0])+dy*(view.y+view.height/2-h[1]));
  const extended = [...pts,[h[0]+dx*distance,h[1]+dy*distance]];
  const duration = Math.min(680, 340 + 92 * distance/span());
  const col = arrowPalette(id);
  const sw = book.prefs.thick ? 5.1 : 3.9;
  const extrudeY = book.prefs.thick ? 3.5 : 2.9;
  const styleVar = `--arrow-top:${col.top};--arrow-mid:${col.mid};--arrow-side:${col.side};--arrow-hi:${col.hi}`;
  const shadow = svgEl('path', { class: 'arrow-shadow', 'stroke-width': sw + 1.2, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const headShadow = svgEl('path', { class: 'arrow-head-shadow', 'stroke-width': 1.2, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const side = svgEl('path', { class: 'arrow-side', style: styleVar, 'stroke-width': sw + 0.5, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const headSide = svgEl('path', { class: 'arrow-head-side', style: styleVar, 'stroke-width': 1.2, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const headEl = svgEl('path', { class: 'arrow-head', style: styleVar, 'stroke-width': 1.2, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const ghost = svgEl('path', { class: 'ink', style: styleVar, 'stroke-width': sw, 'pointer-events': 'none', 'aria-hidden': 'true' });
  const spec = svgEl('path', { class: 'arrow-spec', style: styleVar, 'stroke-width': (sw * 0.28).toFixed(2), 'pointer-events': 'none', 'aria-hidden': 'true' });
  const sample = Touch.prepareTravel(extended);
  const travel = t => {
    const path = sample(t);
    // The old tip is collinear with the extension. Drop it so shaft trim stays constant.
    if (path.at(-2) === h && path.length > 2) path.splice(-2,1);
    return path;
  };
  svg.append(shadow, headShadow, side, headSide, headEl, ghost, spec);
  const start = null;
  flights.set(id, { shadow, headShadow, side, headSide, head: headEl, ghost, spec, start, duration, distance, travel, extrudeY });
  busy = true;
  if (!raf) {
    const tick = now => {
      for (const [fid, f] of flights.entries()) {
        f.start ??= now;
        const frac = Math.max(0,Math.min(1, (now - f.start) / f.duration));
        const ease = frac * frac * (1.8 - 0.8 * frac);
        const cur = f.travel(f.distance * ease);
        const curHead = headDartD(cur);
        const curD = shape(cur);

        const shTf = 'translate(1.3,' + (f.extrudeY + 1.9) + ')';
        const sdTf = 'translate(0.55,' + f.extrudeY + ')';

        f.shadow.setAttribute('d', curD);
        f.shadow.setAttribute('transform', shTf);
        f.headShadow.setAttribute('d', curHead);
        f.headShadow.setAttribute('transform', shTf);
        f.side.setAttribute('d', curD);
        f.side.setAttribute('transform', sdTf);
        f.headSide.setAttribute('d', curHead);
        f.headSide.setAttribute('transform', sdTf);
        f.head.setAttribute('d', curHead);
        f.ghost.setAttribute('d', curD);
        f.spec.setAttribute('d', specShape(cur));
        f.spec.setAttribute('transform','translate(-0.4,-0.95)');
        if (frac >= 1) {
          f.shadow.remove();
          f.headShadow.remove();
          f.side.remove();
          f.headSide.remove();
          f.head.remove();
          f.spec.remove();
          f.ghost.remove();
          flights.delete(fid);
        }
      }
      if (flights.size) {
        raf = requestAnimationFrame(tick);
      } else {
        busy = false;
        raf = 0;
        terminal();
      }
    };
    raf = requestAnimationFrame(tick);
  }
}

function actCube(id) {
  if (!board?.isCube3D || sheet.open || Engine.status(state) !== 'playing') return;
  const r = command('attempt', id);
  if (r.event === 'ignored') return;
  hintRay = -1;
  hintSerial = -1;
  mark = r.blocker >= 0 ? r.blocker : -1;
  const vp = ensureCubeViewport();
  if (r.event === 'blocked') {
    combo = 0;
    if (book.prefs.analytics) book.mastery.mistakes++;
    viewMessage = r.blocker >= 0
      ? 'Blocked! Spin the cube or trace piece ' + (r.blocker + 1) + ' (dashed outline).'
      : 'Path is blocked!';

    sound('blocked');
  } else if (r.event === 'removed') {
    combo++;
    const freed = board.unlocks[id].filter(u => state.live[u] && board.blockers[u].every(b => !state.live[b]));
    viewMessage = freed.length >= 2
      ? 'Breakthrough! Unblocked ' + freed.length + ' paths across the cube!'
      : 'Nice! Piece ' + (id + 1) + ' cleared.';
    if (Engine.status(state) === 'won') celebrateWin();
    else sound(freed.length >= 2 ? 'breakthrough' : 'removed');
    if (motionAllowed()) vp?.triggerFlight(id);
  }
  save();
  render();
  if (r.event === 'removed') {
    if (Engine.status(state) === 'won') {
      const finished = state;
      setTimeout(() => { if (state === finished && !sheet.open) terminal(); }, motionAllowed() ? 620 : 0);
    }
    else terminal();
  } else {
    terminal();
  }
}

function act(id, actionType = 'attempt') {
  if (board?.isCube3D) { actCube(id); return; }
  if (sheet.open || (timed() && timeLeft === 0) || Engine.status(state) !== 'playing' || flights.has(id)) return;
  if (board.rules === 2 && actionType === 'attempt' && ((board.spec.rotating || []).includes(id) || (board.spec.reversible || []).includes(id)) && selectedMech !== id) {
    selectedMech = id;
    viewMessage = 'Arrow ' + (id + 1) + ' selected. Tap again to exit, or use Rotate / Flip below.';
    sound('tap');
    render();
    return;
  }
  const r = command(actionType, id);
  if (r.event === 'ignored') return;
  selectedMech = (actionType === 'rotate' || actionType === 'reverse') ? id : -1;
  hintRay = -1;
  hintSerial = -1;
  mark = r.blocker >= 0 ? r.blocker : -1;
  recoilId = -1;
  breakthroughIds.clear();

  if (r.event === 'blocked') {
    combo = 0;
    if (book.prefs.analytics) book.mastery.mistakes++;
    viewMessage = r.blocker >= 0
      ? 'Blocked by arrow ' + (r.blocker + 1) + '. Its dashed outline marks the blocker.'
      : 'Path is blocked by a lock, gate, or loop.';
    if (motionAllowed()) {
      const pts = arrowVisualPts(id), h = pts.at(-1), a = pts.at(-2), len = Math.hypot(h[0] - a[0], h[1] - a[1]) || 1;
      recoilId = id;
      recoilDelta = [((h[0] - a[0]) / len) * 6, ((h[1] - a[1]) / len) * 6];
    }
  } else if (r.event === 'removed') {
    combo++;
    const freed = board.rules === 2 ? [] : board.unlocks[id].filter(u => state.live[u] && board.blockers[u].every(b => !state.live[b]));
    let regBox = null;
    if (state.live.includes(true) && boardComps.length) {
      for (let ci = 0; ci < boardComps.length; ci++) {
        if (!clearedRegions.has(ci) && boardComps[ci].every(k => !state.live[k])) {
          clearedRegions.add(ci);
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const k of boardComps[ci]) for (const c of board.arrows[k]) {
            const [cx, cy] = point(c);
            if (cx < x0) x0 = cx; if (cy < y0) y0 = cy; if (cx > x1) x1 = cx; if (cy > y1) y1 = cy;
          }
          regBox = { x: x0 - unit * 0.4, y: y0 - unit * 0.4, w: (x1 - x0) + unit * 0.8, h: (y1 - y0) + unit * 0.8 };
          break;
        }
      }
    }
    viewMessage = regBox
      ? 'Region complete! Keep chaining remaining clusters.'
      : freed.length >= 2
      ? 'Breakthrough! Arrow ' + (id + 1) + ' unlocked ' + freed.length + ' paths.'
      : 'Arrow ' + (id + 1) + ' escaped.';
    if (Engine.status(state) === 'won') celebrateWin();
    else sound((freed.length >= 2 || regBox) ? 'breakthrough' : 'removed');
    if (regBox && motionAllowed() && book.mode !== 'normal') {
      const pulse = svgEl('rect', { x: regBox.x, y: regBox.y, width: regBox.w, height: regBox.h, rx: 8, class: 'region-pulse' });
      pulse.onanimationend = () => pulse.remove();
      svg.append(pulse);
    }
  } else if (r.event === 'rotated' || r.event === 'reversed') {
    viewMessage = 'Arrow ' + (id + 1) + ' ' + r.event + '.';
    sound('tap');
  }

  save();
  render();
  if (r.event === 'blocked') sound('blocked');

  if (r.event === 'removed' && !book.prefs.reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    startFlight(id, arrowVisualPts(id));
  } else {
    terminal();
  }
}

function close() { if (sheet.open) sheet.close(); }
function panel(title, description, actions, extra) {
  lastTap = null;
  if (busy) { stopMotion(); if (!board?.isCube3D) drawBoard(); }
  close();
  const target = by('sheetContent');
  target.replaceChildren();
  target.classList.remove('victory');
  const h = document.createElement('h2'); h.id = 'sheetTitle'; h.textContent = title; target.append(h);
  if (description) { const p = document.createElement('p'); p.textContent = description; target.append(p); }
  if (extra) extra(target);
  const rows = document.createElement('div'); rows.className = 'rows'; target.append(rows);
  actions.forEach(([name, fn], i) => {
    const b = document.createElement('button');
    b.textContent = name;
    if (i === 0) b.className = 'primary';
    b.onclick = () => { if (sheet.open && b.isConnected) { close(); fn(); } };
    rows.append(b);
  });
  sheet.showModal();
}

function undo() {
  if (!state.history.length || state.paused || sheet.open) return;
  if (!assists.undos) { offerHelp('undo'); return; }
  assists.undos--;
  stopMotion(); lastTap = null; command('undo'); mark = -1; hintRay = -1; hintSerial = -1; recoilId = -1; breakthroughIds.clear(); combo = 0; viewMessage = 'Last attempt undone.'; save(); render(); }
function restart() {
  rewardRequest = null;
  assists = freshAssists();
  stopMotion();
  lastTap = null;
  if (book.mode === 'endless' && book.prefs.personalize && state && Engine.status(state) === 'lost') {
    book.adaptive = PuzzleDNA.evaluateSkillStep(book.adaptive, { won: false, mistakes: 3, hints: boardHints, retries: boardRetries + 1, personalize: true });
  }
  boardRetries++;
  clearedRegions.clear();
  breakthroughIds.clear();
  command('restart'); mark = -1; hintRay = -1; hintSerial = -1; recoilId = -1; timeLeft = 90; combo = 0; viewMessage = 'Puzzle restarted.'; save(); render(); startTimer();
}

function terminal(forceShow = false) {
  const st = Engine.status(state);
  if (st === 'playing' && timed() && timeLeft === 0) { expired(); return; }
  if (st === 'won') {
    const firstShow = terminalSerial !== state.serial;
    if (!forceShow && !firstShow) return;
    terminalSerial = state.serial;
    const completedIndex = index, completedKey = sessionKey;
    stopTimer();
    panel('Board cleared', book.mode === 'daily'
      ? 'Daily challenge complete for ' + sessionKey.slice(6) + ' (' + book.dailyDates.length + ' total days).'
      : board.isCube3D
      ? 'All ' + board.pieces.length + ' pieces cleared across all 6 faces!'
      : 'All ' + board.arrows.length + ' arrows found their exit.',
      [
        ...(book.mode !== 'daily' && (campaignMode() || index < limitIndex()) ? [['Next puzzle', () => {
          if (index === completedIndex && sessionKey === completedKey && Engine.status(state) === 'won') load(Campaign.next(index));
        }]] : []),
        ['Change mode', chooseMode],
        ['Play again', restart]
      ],
      target => {
        target.classList.add('victory');
        const medal = document.createElement('div');
        medal.className = 'medal';
        medal.textContent = '✓';
        target.prepend(medal);
        if (firstShow && pendingFinale && motionAllowed() && !document.hidden) {
          medal.classList.add('arrive');
          clearConfetti = Celebration.burst(medal);
        }
        const freshWin = pendingFinale;
        pendingFinale = false;
        if (firstShow && freshWin) {
          const lvl = index + 1;
          if (lvl === 3 || lvl === 5 || lvl === 10 || lvl === 20 || (lvl > 20 && lvl % 10 === 0)) {
            window.ArrowReviewBridge?.onLevelCleared?.(lvl);
          }
        }
      });
  } else if (st === 'lost') {
    stopTimer();
    panel('Out of lives', 'Try another route or switch modes.', [
      ...(assists.undos ? [['Undo last attempt', () => { undo(); startTimer(); }]] : []),
      ['Retry puzzle', restart],
      ['Change mode', chooseMode]
    ]);
  }
}

function clearGesture() { pointers.clear(); gesture = null; }
function pause() {
  clearGesture();
  if (sheet.open) return;
  stopTimer();
  stopMotion();
  command('pause');
  render();
  if (state.paused) { save(); showPause(); } else terminal(true);
}
function showPause() {
  panel('Paused', 'Your board is saved on this device.', [
    ['Resume', () => { command('resume'); save(); render(); startTimer(); }],
    ['Restart puzzle', restart]
  ]);
}

function chooseMode() {
  let clock;
  const pick = mode => {
    save();
    book.mode = mode;
    book.prefs.timed = clock.checked;
    load();
  };
  panel('Choose a mode', '', [
    ['3D Cube', () => pick('cube3d')],
    ['Normal', () => pick('normal')],
    ['Back', () => terminal(true)]
  ], target => {
    const label = document.createElement('label');
    label.textContent = '90-second timer';
    clock = document.createElement('input');
    clock.type = 'checkbox'; clock.checked = timed(); clock.id = 'timed';
    label.append(clock); target.append(label);
  });
  const rows = by('sheetContent').querySelector('.rows');
  rows.classList.add('mode-list');
  ['Turn and clear all six faces', 'Black and white'].forEach((desc,i) => {
    const button = rows.children[i];
    button.dataset.detail = desc;
    button.classList.toggle('primary', ['cube3d','normal'][i] === book.mode);
    button.setAttribute('aria-label', button.textContent + ', ' + desc);
  });
}

function library() {
  panel('My puzzle', 'Create a puzzle from scratch. One puzzle is saved on this device.', [
    ...(book.custom ? [['Play my puzzle', () => { book.mode = 'custom'; load(); }]] : []),
    ['Create puzzle', () => openStudio('editor')],
    ['Back', () => terminal(true)]
  ]);
}

function settings() {
  const sandboxAllowed = sandboxEnabled && allowSandbox();
  panel('Settings', '', [['How to play', () => tutorialModal(0)], ['Done', () => { render(); terminal(true); }]], target => {
    const row = (text, el) => { const l = document.createElement('label'); l.textContent = text; l.append(el); target.append(l); };
    const select = document.createElement('select');
    for (const [v, name] of Object.entries(themes)) select.add(new Option(name, v));
    select.value = book.prefs.theme;
    select.onchange = () => { book.prefs.theme = select.value; persist(); render(); };
    row('Theme', select);

    const fontSel = document.createElement('select');
    for (const [v, name] of [['normal', 'Standard'], ['large', 'Large'], ['xlarge', 'Extra large']]) fontSel.add(new Option(name, v));
    fontSel.value = book.prefs.fontScale;
    fontSel.onchange = () => { book.prefs.fontScale = fontSel.value; persist(); render(); };
    row('Text size', fontSel);

    const skinSel = document.createElement('select');
    for (const [v, name] of [['auto', 'Auto • mixed after level 5'], ['snakes', '3D Snakes'], ['jelly', 'Squishy Jelly'], ['trains', 'Bullet Trains'], ['cyber', 'Cyber Flux'], ['cables', 'Fidget Plugs']]) skinSel.add(new Option(name, v));
    skinSel.value = book.prefs.cubeSkin || 'auto';
    skinSel.onchange = () => {
      book.prefs.cubeSkin = skinSel.value;
      if (board?.isCube3D) activeCubeSkin = skinSel.value === 'auto' ? board.themeId : skinSel.value;
      persist();
      render();
    };
    if (board.isCube3D) row('Cube style', skinSel);

    if (sandboxAllowed) {
      const consentSel = document.createElement('select');
      for (const [v, name] of [['unknown', 'Not asked'], ['non_personalized', 'Non-personalized ads'], ['personalized', 'Personalized ads'], ['denied', 'Ads disabled / No consent']]) consentSel.add(new Option(name, v));
      consentSel.value = book.prefs.adConsent || 'unknown';
      consentSel.onchange = () => {
        book.prefs.adConsent = consentSel.value;
        if (adAdapter) adAdapter.setConsent(consentSel.value);
        persist();
      };
      row('Ad consent (sandbox)', consentSel);
    }

    for (const [v, name] of [
      ['sound', 'Sound effects'],
      ['ambient', 'Ambient pad'],
      ['haptic', 'Haptics'],
      ['thick', 'Thicker arrows'],
      ['assist', 'Larger tap area'],
      ['reduced', 'Reduce motion'],
      ['analytics', 'Local mastery stats']
    ]) {
      const el = document.createElement('input');
      el.type = 'checkbox';
      el.checked = v === 'sound' ? !book.prefs.quiet : !!book.prefs[v];
      el.onchange = () => {
        if (v === 'sound') {
          book.prefs.quiet = !el.checked;
          if (!el.checked) cancelCelebration();
          if (tone && masterGain) masterGain.gain.setTargetAtTime(el.checked ? duckScale : 0, tone.currentTime, 0.012);
          if (el.checked) sound('removed');
        } else book.prefs[v] = el.checked;
        persist(); render();
      };
      row(name, el);
    }

    const remEl = document.createElement('input');
    remEl.type = 'checkbox';
    remEl.checked = Boolean(book.reminders?.enabled);
    remEl.onchange = () => {
      book.reminders = { enabled: remEl.checked, hour: 19, minute: 0, tzOffset: new Date().getTimezoneOffset() };
      if (remEl.checked) {
        const res = window.DeviceFeedback?.scheduleDailyReminder?.(19, 0);
        if (res === 'denied') remEl.checked = book.reminders.enabled = false;
      } else {
        window.DeviceFeedback?.cancelDailyReminder?.();
      }
      persist();
    };
    if (window.DeviceFeedback?.scheduleDailyReminder) row('Daily reminder (19:00)', remEl);

    if (sandboxAllowed) {
      const actionRow = document.createElement('div'); actionRow.className = 'choices';
      const shopBtn = document.createElement('button');
      shopBtn.textContent = 'Shop & Sandbox Purchases';
      shopBtn.onclick = shopModal;
      const syncBtn = document.createElement('button');
      syncBtn.textContent = 'Cloud & Leaderboard Status';
      syncBtn.onclick = servicesStatusModal;
      actionRow.append(shopBtn, syncBtn);
      target.append(actionRow);
    }

    if (window.RewardAds?.privacyRequired?.()) {
      const privacy = document.createElement('button');
      privacy.textContent = 'Ad privacy options';
      privacy.onclick = () => RewardAds.privacy();
      target.append(privacy);
    }
    const resetBtn = document.createElement('button');
    resetBtn.textContent = 'Reset local mastery & analytics';
    resetBtn.onclick = () => { book.mastery = structuredClone(defaults.mastery); persist(); settings(); };
    if (book.prefs.analytics) target.append(resetBtn);
  });
}

function shopModal() {
  if (!purchaseMachine || !allowSandbox()) return;
  const pm = purchaseMachine;
  const ownedNames = Object.values(book.entitlements?.owned || {}).filter(r => r.state === 'owned').map(r => r.sku);
  panel('Shop & Purchases (Local Sandbox)', 'Sandbox test double for Play Billing flows. Production purchases require Play Console merchant credentials. Active entitlements: ' + (ownedNames.length ? ownedNames.join(', ') : 'None'), [
    ['Restore sandbox purchases', () => {
      if (pm) {
        const prevOwned = Object.values(book.entitlements?.owned || {}).filter(r => r.state === 'owned');
        pm.restore(prevOwned);
        if (adAdapter) adAdapter.setAdFree(Boolean(book.entitlements.adFree));
        persist();
      }
      shopModal();
    }],
    ['Back to Settings', settings]
  ], target => {
    if (!pm) return;
    const list = document.createElement('div'); list.className = 'badge-list';
    for (const sku of Object.values(pm.CATALOG)) {
      const rec = book.entitlements?.owned?.[sku.id];
      const isOwned = rec?.state === 'owned';
      const item = document.createElement('div');
      item.className = 'badge-item' + (isOwned ? ' done' : '');
      const labelDiv = document.createElement('div');
      labelDiv.innerHTML = '<b>' + sku.title + '</b><br><small>$' + sku.priceUsd.toFixed(2) + ' · State: ' + (rec?.state || 'available') + '</small>';
      const btn = document.createElement('button');
      btn.textContent = isOwned ? 'Refund (Test)' : 'Buy (Sandbox)';
      btn.onclick = () => {
        if (isOwned) {
          pm.revokePurchase(sku.id, rec.txnId, 'refund', 'refund-' + Date.now());
        } else {
          const txn = 'txn-' + sku.id + '-' + Date.now();
          pm.startPending(sku.id, txn);
          pm.commitPurchase(sku.id, txn, 'sandbox-ok');
        }
        if (adAdapter) adAdapter.setAdFree(Boolean(book.entitlements?.adFree));
        persist();
        shopModal();
      };
      item.append(labelDiv, btn);
      list.append(item);
    }
    target.append(list);
  });
}

function servicesStatusModal() {
  const cid = typeof AtlasServices !== 'undefined' ? AtlasServices.challengeId(today(), 1) : 'daily:' + today();
  const adChk = adAdapter ? adAdapter.canShowInterstitial('level_complete') : { allowed: false, reason: 'unavailable' };
  const desc = 'Guest ID: ' + book.guestId + ' · Daily Challenge ID: ' + cid + ' · Ad-free: ' + Boolean(book.entitlements?.adFree) + ' · Ad gate: ' + (adChk.allowed ? 'eligible' : adChk.reason) + '. Live cloud hosting & production Play/AdMob keys remain cleanly separated from offline play.';
  panel('Online & Compliance Status', desc, [['Back to Settings', settings]]);
}

function achievementsModal() {
  checkAchievements();
  panel('Mastery & Achievements', book.xp + ' XP · ' + Object.keys(book.wins).length + ' clears · ' + book.dailyDates.length + ' Daily challenges', [['Back', terminal]], target => {
    const grid = document.createElement('div'); grid.className = 'stat-grid';
    for (const [k, v] of [
      ['Logical clears', book.mastery.solved],
      ['Mistakes', book.mastery.mistakes],
      ['Near-miss taps', book.mastery.ambiguities],
      ['Shapes mastered', Object.keys(book.silhouettes).length + '/' + Workshop.shapes.length]
    ]) {
      const c = document.createElement('div'); c.className = 'stat-card';
      c.innerHTML = '<span>' + k + '</span><strong>' + v + '</strong>';
      grid.append(c);
    }
    target.append(grid);
    const list = document.createElement('div'); list.className = 'badge-list';
    for (const a of ACHIEVEMENTS) {
      const item = document.createElement('div');
      const done = Boolean(book.achievements[a.id]);
      item.className = 'badge-item' + (done ? ' done' : '');
      item.innerHTML = '<div><b>' + a.name + '</b><br><small>' + a.desc + '</small></div><span>' + (done ? '✓ ' + a.xp + ' XP' : a.xp + ' XP') + '</span>';
      list.append(item);
    }
    target.append(list);
  });
}

function openStudio(tab = 'editor') {
  panel('Create puzzle', 'Tap neighbouring dots from tail to tip. Add an arrow, then draw another or play.', [['Close', () => terminal(true)]], target => {
    const tabs = document.createElement('div'); tabs.className = 'tabs';
    for (const [id, name] of [['editor', 'Visual Editor'], ['text', 'Text Puzzle'], ['solver', 'Solver Graph'], ['lab', 'Gen Lab'], ['replay', 'Replay Debugger']]) {
      const b = document.createElement('button');
      b.textContent = name;
      if (id === tab) b.className = 'active';
      b.onclick = () => openStudio(id);
      tabs.append(b);
    }
    if (tab !== 'editor') target.append(tabs);

    if (tab === 'editor') {
      const edN = 6, edPaths = [];
      let draft = [];
      const statusP = document.createElement('p');
      const grid = document.createElement('div'); grid.className = 'grid-editor';
      const redrawGrid = () => {
        grid.style.gridTemplateColumns = 'repeat(' + edN + ', 1fr)';
        grid.replaceChildren();
        const occ = new Set(edPaths.flat());
        for (let c = 0; c < edN * edN; c++) {
          const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'grid-cell';
          if (draft.includes(c)) { btn.classList.add('active'); btn.textContent = draft.indexOf(c) + 1; }
          else if (occ.has(c)) {
            const path = edPaths.find(p => p.includes(c));
            const at = path.indexOf(c);
            const delta = at === path.length - 1 ? c - path[at-1] : path[at+1] - c;
            btn.classList.add('occ');
            btn.textContent = at === path.length - 1 ? ({1:'→','-1':'←',6:'↓','-6':'↑'})[delta] : Math.abs(delta) === 1 ? '─' : '│';
          }
          else btn.textContent = '·';
          btn.setAttribute('aria-label', 'Row ' + (Math.floor(c/edN)+1) + ', column ' + (c%edN+1));
          btn.onclick = () => {
            if (occ.has(c)) { statusP.textContent = 'That dot is already in use.'; return; }
            if (draft.length) {
              const last = draft.at(-1);
              const d = Math.abs(c % edN - last % edN) + Math.abs(Math.floor(c / edN) - Math.floor(last / edN));
              if (d !== 1 || draft.includes(c)) { statusP.textContent = 'Choose a free dot directly beside the last one.'; return; }
            }
            draft.push(c);
            redrawGrid();
          };
          grid.append(btn);
        }
        statusP.textContent = 'Arrows: ' + edPaths.length + ' · Draft cells: ' + draft.length;
      };

      const rowBtns = document.createElement('div'); rowBtns.className = 'choices';
      const addArrow = document.createElement('button'); addArrow.textContent = 'Add arrow';
      addArrow.onclick = () => {
        if (draft.length < 2) { statusP.textContent = 'Select at least 2 adjacent cells.'; return; }
        edPaths.push(draft.slice()); draft = []; redrawGrid();
      };
      const clearDraft = document.createElement('button'); clearDraft.textContent = 'Undo';
      clearDraft.onclick = () => { if (draft.length) draft.pop(); else draft = edPaths.pop() || []; redrawGrid(); };
      const validateBtn = document.createElement('button'); validateBtn.textContent = 'Play'; validateBtn.className = 'primary';
      validateBtn.onclick = () => {
        try {
          if (draft.length === 1 || (!draft.length && !edPaths.length)) throw Error('Draw an arrow using at least two dots.');
          const paths = draft.length ? [...edPaths,draft] : edPaths;
          const p = Workshop.decode(JSON.stringify({rules:1,name:'My puzzle',n:edN,paths}));
          if (JSON.stringify(book.custom) !== JSON.stringify(p)) { delete book.sessions.custom; delete book.wins['custom/0']; }
          delete book.sessions['timed/custom'];
          delete book.wins['timed/custom/0'];
          book.custom = p; book.mode = 'custom'; close(); load(0);
        } catch (e) { statusP.textContent = 'Error: ' + e.message; }
      };
      rowBtns.append(addArrow, clearDraft, validateBtn);
      target.append(statusP, grid, rowBtns);
      redrawGrid();
    } else if (tab === 'text') {
      const lbl = document.createElement('p');
      lbl.textContent = 'Enter 1–8 characters (A–Z, 0–9, -) to synthesize an original text-shaped puzzle mask.';
      const txtInput = document.createElement('input'); txtInput.type = 'text'; txtInput.maxLength = 8; txtInput.value = 'ATLAS'; txtInput.setAttribute('aria-label', 'Puzzle text');
      const statusP = document.createElement('p');
      const preview = document.createElement('textarea'); preview.rows = 6; preview.readOnly = true;
      let built = null;
      const runBuild = () => {
        try {
          const res = Generator.generateTextPuzzle(txtInput.value, studioSeed(707));
          if (!res.valid) { built = null; statusP.textContent = 'Unavailable: ' + res.reason; preview.value = ''; return; }
          built = { rules: 1, name: 'Text: ' + res.text, n: res.n, paths: res.paths };
          statusP.textContent = `Valid "${res.text}" on ${res.n}x${res.n} grid (${res.paths.length} arrows, ${res.mask.length} glyph cells).`;
          preview.value = JSON.stringify(built);
        } catch (e) {
          built = null;
          statusP.textContent = 'Error: ' + e.message;
          preview.value = '';
        }
      };
      const rowBtns = document.createElement('div'); rowBtns.className = 'choices';
      const genBtn = document.createElement('button'); genBtn.textContent = 'Preview & Generate'; genBtn.onclick = runBuild;
      const playBtn = document.createElement('button'); playBtn.textContent = 'Play Text Puzzle';
      playBtn.onclick = () => {
        if (!built) runBuild();
        if (!built) return;
        const p = Workshop.decode(JSON.stringify(built));
        delete book.sessions.custom; delete book.wins['custom/0'];
        book.custom = p; book.mode = 'custom'; close(); load();
      };
      rowBtns.append(genBtn, playBtn);
      target.append(lbl, txtInput, rowBtns, statusP, preview);
      runBuild();
    } else if (tab === 'solver') {
      const infoP = document.createElement('p');
      if (board.isCube3D) {
        const res = Cube3D.solveBoard(board);
        infoP.textContent = '3D Cube Solver: ' + (res.solved ? 'SOLVED' : 'UNSOLVED') + ' (' + res.order.length + ' pieces across 6 faces)';
        const pre = document.createElement('textarea'); pre.rows = 7; pre.readOnly = true;
        pre.value = JSON.stringify({ theme: board.themeId, n: board.n, order: res.order }, null, 2);
        target.append(infoP, pre);
      } else if (board.rules === 2) {
        const res = Mechanics.solveAStar(board.mech, 20000);
        infoP.textContent = 'Rules v2 Solver: ' + res.status + ' (' + res.actions.length + ' steps, ' + res.visited + ' visited states)';
        const pre = document.createElement('textarea'); pre.rows = 7; pre.readOnly = true;
        pre.value = JSON.stringify(res.actions, null, 2);
        target.append(infoP, pre);
      } else {
        const info = Studio.inspectBoard(board);
        infoP.textContent = 'Solved: ' + info.solved + ' · Depth: ' + info.dna.depth + ' · Personality: ' + info.personality.primary + ' · Cleanup: ' + Math.round(info.dna.endgame.cleanupRatio * 100) + '%';
        const pre = document.createElement('textarea'); pre.rows = 8; pre.readOnly = true;
        pre.value = JSON.stringify({ solution: info.solution, legalNow: info.legalNow, critical: info.critical.slice(0, 5), edges: info.edges }, null, 2);
        target.append(infoP, pre);
      }
    } else if (tab === 'lab') {
      const res = Studio.runBatchLab({ seed: studioSeed(500), width: 10, height: 10, count: 13, template: 'cascade', batch: 6 });
      const info = document.createElement('p');
      info.textContent = 'Batch of 6 candidates: ' + res.accepted.length + ' accepted, ' + res.uniqueStructures + ' unique structures.';
      target.append(info);
      const list = document.createElement('div'); list.className = 'rows';
      res.accepted.slice(0, 4).forEach(item => {
        const b = document.createElement('button');
        b.textContent = 'Seed ' + item.seed + ' · ' + item.personality + ' · Depth ' + item.depth + ' · Q=' + item.quality;
        b.onclick = () => {
          book.custom = { rules: 1, name: 'Lab ' + item.seed, n: item.board.n, paths: item.board.arrows };
          book.mode = 'custom'; close(); load();
        };
        list.append(b);
      });
      target.append(list);
    } else if (tab === 'replay') {
      const inv = (board.isCube3D || board.rules === 2) ? [] : Engine.checkInvariants(board, state);
      const p = document.createElement('p');
      p.textContent = 'Recorded commands: ' + cmdLog.length + ' · Live invariants: ' + (inv.length ? inv.join('; ') : 'PASS');
      const pre = document.createElement('textarea'); pre.rows = 5; pre.readOnly = true;
      pre.value = JSON.stringify({ mode: book.mode, index, serial: state.serial, lives: state.lives, commands: cmdLog.slice(-20) }, null, 2);

      const diffHdr = document.createElement('p');
      diffHdr.textContent = 'First-Divergence Replay Diff (Rules v1) & Consented Playtest Export:';
      const defaultCmds = board.rules === 2 ? [] : [{ type: 'attempt', id: 0, seq: 1 }, { type: 'attempt', id: Math.min(1, board.arrows.length - 1), seq: 2 }];
      const boxA = document.createElement('textarea'); boxA.rows = 3; boxA.setAttribute('aria-label', 'Expected command JSON');
      boxA.value = JSON.stringify(defaultCmds);
      const boxB = document.createElement('textarea'); boxB.rows = 3; boxB.setAttribute('aria-label', 'Observed command JSON');
      boxB.value = JSON.stringify(defaultCmds.map((c, idx) => idx === 1 ? { ...c, type: 'undo' } : c));
      const diffOut = document.createElement('textarea'); diffOut.rows = 5; diffOut.readOnly = true;

      const diffBtns = document.createElement('div'); diffBtns.className = 'choices';
      const runDiffBtn = document.createElement('button'); runDiffBtn.textContent = 'Find First Divergence';
      runDiffBtn.onclick = () => {
        try {
          const seqA = JSON.parse(boxA.value), seqB = JSON.parse(boxB.value);
          const spec = board.rules === 2 ? board.spec : { rules: 1, n: board.n, paths: board.arrows };
          diffOut.value = JSON.stringify(Studio.diffReplays(spec, seqA, seqB), null, 2);
        } catch (e) {
          diffOut.value = 'Error: ' + e.message;
        }
      };
      const expBtn = document.createElement('button'); expBtn.textContent = 'Export Anonymized Telemetry';
      expBtn.onclick = () => {
        if (!book.prefs.analytics) {
          diffOut.value = 'Local mastery/analytics disabled by user preference.';
          return;
        }
        diffOut.value = JSON.stringify({
          schema: 'arrow-atlas-playtest-v1',
          consented: true,
          exportedAtIso: new Date().toISOString(),
          deviceProfile: {
            viewport: { w: window.innerWidth, h: window.innerHeight },
            assist: book.prefs.assist,
            thick: book.prefs.thick,
            fontScale: book.prefs.fontScale,
            theme: book.prefs.theme,
            reduced: book.prefs.reduced
          },
          metrics: {
            solved: book.mastery.solved,
            confirmedLogicalMistakes: book.mastery.mistakes,
            motorAmbiguityEvents: book.mastery.ambiguities,
            hintsUsed: book.mastery.hintsUsed,
            xp: book.xp
          }
        }, null, 2);
      };
      diffBtns.append(runDiffBtn, expBtn);
      target.append(p, pre, diffHdr, boxA, boxB, diffBtns, diffOut);
    }
  });
}

function workshop() {
  const field = document.createElement('textarea'), error = document.createElement('p');
  field.rows = 7; field.maxLength = 65536;
  field.setAttribute('aria-label', 'Puzzle JSON');
  field.value = JSON.stringify(book.custom || { rules: 1, name: 'My puzzle', n: board.n, paths: board.arrows });
  function show() {
    panel('Puzzle workshop', 'Edit or paste rules 1 or rules 2 puzzle JSON to play or share.', [
      ['Play this puzzle', () => {
        try {
          const puzzle = Workshop.decode(field.value);
          if (JSON.stringify(book.custom) !== JSON.stringify(puzzle)) { delete book.sessions.custom; delete book.wins['custom/0']; }
          book.custom = puzzle; book.mode = 'custom'; load();
        } catch (e) { error.textContent = e.message; show(); }
      }],
      ['Visual Editor & Studio', () => openStudio('editor')],
      ['Select text to copy', () => { show(); field.focus(); field.select(); }],
      ['Back', terminal]
    ], target => { target.append(field, error); });
  }
  show();
}

function tutorialModal(step = 0) {
  const steps = [
    { t: '1 · Clear Exits', d: 'Follow the last segment of an arrow past its tip. If every cell to the board edge is empty, tap it to escape!' },
    { t: '2 · Blocked Paths & Lives', d: 'You have 3 lives. Tapping a blocked arrow highlights its nearest blocker with a dashed accent outline.' },
    { t: '3 · Zoom, Hints & Undo', d: 'Pinch to zoom, drag to pan, hold an arrow to inspect it, tap Hint for an educational suggestion, or Undo anytime.' },
    { t: '4 · Cube', d: 'Drag to turn the cube. Tap a piece whose head can slide to the edge of its face. Use Hint to bring a free piece into view.' }
  ];
  const cur = steps[step];
  panel('Tutorial · ' + cur.t, cur.d, [
    ...(step < steps.length - 1 ? [['Next tip', () => tutorialModal(step + 1)]] : [['Start playing', () => { book.tutorialDone = true; persist(); terminal(); }]]),
    ['Skip tutorial', () => { book.tutorialDone = true; persist(); terminal(); }]
  ]);
}

by('settings').onclick = settings;
by('library').onclick = () => library();
by('pause').onclick = pause;
by('undo').onclick = undo;
by('mechEscape').onclick = () => { if (selectedMech >= 0) act(selectedMech, 'escape'); };
by('mechRotate').onclick = () => { if (selectedMech >= 0) act(selectedMech, 'rotate'); };
by('mechReverse').onclick = () => { if (selectedMech >= 0) act(selectedMech, 'reverse'); };
by('mode').onclick = chooseMode;

function offerHelp(kind) {
  const actions = [];
  if (window.RewardAds && board.rules !== 2) {
    const request = benefit => {
      const id = ++rewardSerial;
      rewardRequest = { id, benefit, board, serial:state.serial };
      panel('Loading video', 'You can cancel and keep playing.', [
        ['Cancel', () => { cancelReward(); terminal(true); }]
      ]);
      try { RewardAds.watch(id); } catch { window.rewardResult(id,false); }
    };
    actions.push(kind === 'undo' ? ['Watch ad · 2 undos', () => request('undos')]
      : ['Watch ad · 2 hints', () => request('hints')]);
    actions.push(['Watch ad · clear one piece', () => request('move')]);
  }
  actions.push(['Keep playing', () => terminal(true)], ['Restart with fresh help', restart]);
  panel(kind === 'undo' ? 'No undos left' : 'No hints left',
    'Each attempt starts with 2 hints and 3 undos. Restarting resets this board.', actions);
}
window.rewardResult = (id,granted) => {
  const r = rewardRequest;
  if (!r || r.id !== id || board !== r.board || state.serial !== r.serial) return;
  rewardRequest = null;
  close();
  startTimer();
  if (granted !== true) { viewMessage = 'No reward received. You can keep playing.'; render(); return; }
  if (r.benefit === 'move') {
    const h = queryHint(board,state);
    if (Number.isInteger(h.id) && h.id >= 0 && state.live[h.id]) act(h.id);
    return;
  }
  assists[r.benefit] += 2;
  viewMessage = 'Added 2 ' + r.benefit + '.';
  save(); render();
};
by('hint').onclick = () => {
  if (sheet.open || Engine.status(state) !== 'playing') return;
  const h = queryHint(board, state);
  const id = h.id ?? -1;
  if (id < 0) return;
  if (hintSerial !== state.serial) {
    if (!assists.hints) { offerHelp('hint'); return; }
    assists.hints--;
    hintSerial = state.serial;
    boardHints++;
    if (book.prefs.analytics) book.mastery.hintsUsed++;
    save();
  }
  if (board.isCube3D) {
    viewMessage = h.reason;
    mark = -1;
    hintRay = id;
    ensureCubeViewport()?.focusFace(h.face);
    render();
    sound('hint');
    return;
  }
  if (board.rules === 2) {
    viewMessage = h.type === 'rotate' ? 'Hint: Select arrow ' + (id + 1) + ' and rotate it ↻.'
      : h.type === 'reverse' ? 'Hint: Select arrow ' + (id + 1) + ' and flip its direction ⇄.'
      : 'Hint: Arrow ' + (id + 1) + ' can escape now.';
  } else {
    const next = board.unlocks[id].filter(a => state.live[a] && board.blockers[a].every(b => b === id || !state.live[b]));
    viewMessage = mark === id
      ? (h.reason || (next.length ? 'Removing this arrow opens the exit for arrow ' + (next[0] + 1) + '.' : 'Follow its final segment to the edge. Every cell ahead is empty.'))
      : label(id) + '. Its exit line is clear.';
  }
  mark = id;
  hintRay = id;
  render();
  sound('hint');
};

by('fit').onclick = () => {
  if (board?.isCube3D) {
    const vp = ensureCubeViewport();
    if (!vp) return;
    const nz = vp.getZoom() > 1.15 ? 1.0 : 1.42;
    vp.setZoom(nz);
    vp.resetView();
    updateZoomLabel(nz);
    return;
  }
  cam = cam.z === 1 ? { z: 2, x: 0, y: 0 } : { z: 1, x: 0, y: 0 }; updateCamera(); save();
};

// Keyboard board navigation shortcuts for accessibility (TalkBack / hardware keyboards)
document.addEventListener('keydown', e => {
  if (sheet.open) return;
  if (e.key === 'h' || e.key === 'H') by('hint').click();
  else if (e.key === 'u' || e.key === 'U') by('undo').click();
  else if (e.key === '[' || e.key === ']') {
    const buttons = [...svg.querySelectorAll('g[role=button]')];
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement);
    const next = e.key === ']' ? (idx + 1) % buttons.length : (idx - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  }
});

function cancelReward() {
  if (rewardRequest) window.RewardAds?.cancel?.(rewardRequest.id);
  rewardRequest = null;
}
function back() {
  cancelReward();
  if (sheet.open) {
    close();
    if (state.paused) { command('resume'); save(); startTimer(); }
    render();
    terminal(true);
    return true;
  }
  pause();
  return true;
}
window.atlasBack = () => { if (sheet.open && state.paused) { return false; } return back(); };
window.atlasPause = () => {
  clearGesture(); stopMotion(); stopTimer(); save(); pause();
  if (ambientSrc) { try { ambientSrc.stop(); } catch {} ambientSrc = null; }
  if (tone) tone.suspend().catch(() => {});
  if (window.DeviceFeedback?.abandonAudioFocus) DeviceFeedback.abandonAudioFocus();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) window.atlasPause();
  else if (book.mode === 'daily' && key() !== sessionKey) { close(); load(); }
  else { updateAmbient(); startTimer(); }
});
sheet.addEventListener('cancel', e => { e.preventDefault(); back(); });

function local(x, y) { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(svg.getScreenCTM().inverse()); }
function transformAnchor(p, x, y, z) { cam.z = z; updateCamera(); const after = local(x, y); cam.x += p.x - after.x; cam.y += p.y - after.y; updateCamera(); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function midpoint(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

function setPreview(id) {
  if (previewId === id) return;
  previewId = id;
  for (const el of svg.querySelectorAll('g[role=button] path.ink')) {
    const g = el.parentNode;
    const gId = Number(g?.dataset?.id ?? -1);
    const active = gId === id;
    el.classList.toggle('preview', active);
    g?.classList?.toggle('is-preview', active);
  }
}

function getTouchIndex() {
  const revKey = board.rules === 2 && state?.reversed ? state.reversed.join(',') : '';
  const turnKey = board.rules === 2 && state?.turns ? state.turns.join(',') : '';
  const liveKey = state ? state.live.map(v => v ? '1' : '0').join('') : '';
  const key = `${board.n}|${liveKey}|${revKey}|${turnKey}`;
  if (touchIndex && touchIndexKey === key) return touchIndex;
  const specs = [];
  for (let i = 0; i < board.arrows.length; i++) {
    if (!state.live[i]) continue;
    const pts = arrowVisualPts(i);
    specs.push({ id: i, lines: [pts], headTri: head(pts) });
  }
  touchIndex = Touch.buildIndex(specs, { pad, gap: unit });
  touchIndexKey = key;
  return touchIndex;
}

function resolveTouch(clientX, clientY) {
  const p = local(clientX, clientY), scale = svg.getScreenCTM().a;
  const cellCss = unit * scale;
  const tolCss = book.prefs.assist
    ? Math.max(12.5, Math.min(18, cellCss * 0.62))
    : Math.max(8.5, Math.min(11, cellCss * 0.45));
  const gapCss = Math.max(3, Math.min(4.8, cellCss * 0.14));
  return Touch.pickIndexed(p.x, p.y, getTouchIndex(), tolCss / scale, gapCss / scale, { scale, headBias: 0.84 });
}

function clearLongPress() {
  if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
}

svg.onpointerdown = e => {
  if (sheet.open) return;
  svg.setPointerCapture(e.pointerId);
  const p = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, p);
  clearLongPress();
  longPressTriggered = false;
  if (pointers.size === 1) {
    gesture = { origin: p, last: p, moved: false, start: performance.now() };
    if (performance.now() >= panSettleUntil && board && state) {
      const hit = resolveTouch(e.clientX, e.clientY);
      setPreview(hit.id >= 0 ? hit.id : -1);
      if (hit.id >= 0) {
        longPressTimer = setTimeout(() => {
          if (!gesture || gesture.moved || gesture.multi || sheet.open) return;
          longPressTriggered = true;
          mark = hit.id;
          viewMessage = label(hit.id) + '. Release or tap again to launch.';
          if (book.prefs.haptic && window.DeviceFeedback?.haptic) DeviceFeedback.haptic('light');
          render();
        }, 380);
      }
    }
  }
  if (pointers.size === 2) {
    setPreview(-1);
    const [a, b] = pointers.values(), m = midpoint(a, b);
    gesture = { multi: true, d: dist(a, b), anchor: local(m.x, m.y), z: cam.z };
  }
};
svg.onpointermove = e => {
  if (!pointers.has(e.pointerId) || !gesture) return;
  const p = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, p);
  if (gesture.multi) {
    if (pointers.size === 2) {
      const [a, b] = pointers.values(), m = midpoint(a, b);
      transformAnchor(gesture.anchor, m.x, m.y, gesture.z * dist(a, b) / Math.max(1, gesture.d));
    }
    return;
  }
  if (dist(p, gesture.origin) > 7) {
    gesture.moved = true;
    clearLongPress();
    setPreview(-1);
  }
  if (gesture.moved) {
    const a = local(gesture.last.x, gesture.last.y), b = local(p.x, p.y);
    cam.x += a.x - b.x; cam.y += a.y - b.y;
    updateCamera();
  }
  gesture.last = p;
};
function end(e, cancel) {
  if (!pointers.has(e.pointerId)) return;
  const g = gesture;
  pointers.delete(e.pointerId);
  clearLongPress();
  setPreview(-1);
  if (!pointers.size) gesture = null;
  if (!g || cancel || g.multi || g.moved || dist(g.origin, { x: e.clientX, y: e.clientY }) > 7) {
    if (g && (g.multi || g.moved)) panSettleUntil = performance.now() + 120;
    save();
    return;
  }
  if (performance.now() < panSettleUntil) return;
  const hitRes = resolveTouch(e.clientX, e.clientY);
  const hit = hitRes.id;
  if (hit === -2) {
    if (book.prefs.analytics) { book.mastery.ambiguities++; persist(); }
    viewMessage = 'Two arrows are close. Pinch to zoom in and tap cleanly.';
    render();
  } else if (hit >= 0 && !longPressTriggered && performance.now() - g.start < 550) {
    const now = performance.now(), pt = { x: e.clientX, y: e.clientY };
    if (lastTap && now - lastTap.time < 300 && dist(lastTap, pt) <= 8) return;
    lastTap = { ...pt, time: now };
    act(hit);
  } else if (hit >= 0) {
    mark = hit;
    viewMessage = label(hit) + '. Tap to try its exit.';
    render();
  }
}
svg.onpointerup = e => end(e, false);
svg.onpointercancel = e => end(e, true);
svg.onlostpointercapture = e => end(e, true);

load();
