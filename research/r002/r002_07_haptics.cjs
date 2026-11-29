'use strict';
// R002 G07-HAPTIC: haptics, audio focus and multi-sensory ordering audit.
// Static source checks + a source-feature-driven audio-focus protocol model + WAV onset and flight-onset analysis.
// It does NOT run on a phone; device behaviour is listed as a test plan in research/r002/agents/G07-HAPTIC.md.
// Run: node research\r002\r002_07_haptics.cjs [--out research\r002\results_r002_07_haptics.json] [--label name] [--java-rev HEAD --dry]
// Exit code 0 = every check passed, 1 = at least one check failed (failures are listed in the JSON).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const GAME = path.join(ROOT, 'app', 'src', 'main', 'assets', 'game.js');
const CELEB = path.join(ROOT, 'app', 'src', 'main', 'assets', 'celebration.js');
const MAIN = path.join(ROOT, 'app', 'src', 'main', 'java', 'studio', 'arrowpuzzle', 'game', 'MainActivity.java');
const ASSETS = path.join(ROOT, 'app', 'src', 'main', 'assets');
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(ROOT, argVal('--out', path.join('research', 'r002', 'results_r002_07_haptics.json')));
const LABEL = argVal('--label', 'current');
// --java-rev REV reads MainActivity.java from git (read-only `git show`) to re-check the pre-fix source; --dry skips writing OUT.
const JAVA_REV = argVal('--java-rev', null);
const DRY = args.includes('--dry');

const game = fs.readFileSync(GAME, 'utf8');
const celeb = fs.readFileSync(CELEB, 'utf8');
const main = JAVA_REV
  ? require('node:child_process').execFileSync('git', ['show', JAVA_REV + ':' + path.relative(ROOT, MAIN).split(path.sep).join('/')], { cwd: ROOT, encoding: 'utf8' })
  : fs.readFileSync(MAIN, 'utf8');
const lineAt = (src, idx) => idx < 0 ? -1 : src.slice(0, idx).split('\n').length;
const checks = [];
const check = (id, title, pass, evidence, owner = 'G07-HAPTIC') => checks.push({ id, title, pass: Boolean(pass), owner, evidence });

// Body of a brace block that starts at the first "{" after `startIdx`.
function blockAt(src, startIdx) {
  const open = src.indexOf('{', startIdx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return { start: open, end: i + 1, text: src.slice(open, i + 1) };
  }
  throw Error('unbalanced block at ' + startIdx);
}
// Argument text of a call that starts at `idx` (idx points at the callee name).
function callArgs(src, idx) {
  const open = src.indexOf('(', idx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) return src.slice(open + 1, i);
  }
  return '';
}

// ---------------------------------------------------------------- 1. Haptic vocabulary: JS sends -> Java maps
const HFC = { // android.view.HapticFeedbackConstants (developer.android.com reference, fetched 2026-11-28)
  LONG_PRESS: { value: 0, addedApi: 3 }, VIRTUAL_KEY: { value: 1, addedApi: 5 }, CONTEXT_CLICK: { value: 6, addedApi: 23 },
  CONFIRM: { value: 16, addedApi: 30 }, REJECT: { value: 17, addedApi: 30 }
};
// AOSP framework mapping constant -> VibrationEffect, transcribed from the fetched sources (see report "Commands run").
const AOSP = {
  'oreo-release (API 26) PhoneWindowManager.getVibrationEffect L7711-7737': {
    api: 26, VIRTUAL_KEY: 'EFFECT_CLICK', LONG_PRESS: 'config mLongPressVibePattern', CONTEXT_CLICK: 'config mContextClickVibePattern', CONFIRM: null, REJECT: null
  },
  'android10-release (API 29) PhoneWindowManager.getVibrationEffect L5307-5345': {
    api: 29, VIRTUAL_KEY: 'EFFECT_CLICK', LONG_PRESS: 'EFFECT_HEAVY_CLICK', CONTEXT_CLICK: 'EFFECT_TICK', CONFIRM: 'EFFECT_CLICK', REJECT: 'EFFECT_DOUBLE_CLICK'
  },
  'android11-release (API 30) PhoneWindowManager.getVibrationEffect L5244-5272': {
    api: 30, VIRTUAL_KEY: 'EFFECT_CLICK', LONG_PRESS: 'EFFECT_HEAVY_CLICK', CONTEXT_CLICK: 'EFFECT_TICK', CONFIRM: 'EFFECT_CLICK', REJECT: 'EFFECT_DOUBLE_CLICK'
  },
  'android14-qpr3-release (API 34) HapticFeedbackVibrationProvider L101-146': {
    api: 34, VIRTUAL_KEY: 'EFFECT_CLICK', LONG_PRESS: 'EFFECT_HEAVY_CLICK', CONTEXT_CLICK: 'EFFECT_TICK', CONFIRM: 'EFFECT_CLICK', REJECT: 'EFFECT_DOUBLE_CLICK'
  }
};

// JS call sites of the native haptic bridge.
const gameLines = game.split(/\r?\n/);
const jsSites = [];
gameLines.forEach((l, i) => {
  if (!/DeviceFeedback\.(haptic|tap)\(/.test(l)) return;
  const ctx = gameLines.slice(Math.max(0, i - 3), i + 1).join('\n');
  jsSites.push({
    line: i + 1,
    code: l.trim(),
    prefsGuarded: /book\.prefs\.haptic/.test(ctx),
    literalKinds: (() => { const i = l.search(/DeviceFeedback\.(haptic|tap)\(/); return [...callArgs(l, i).matchAll(/'([a-z]+)'/g)].map(m => m[1]); })(),
    forwardsSoundKind: /haptic\(kind\)/.test(l)
  });
});
// Every sound(kind) call: its kind literals (the sound() helper forwards kind to DeviceFeedback.haptic).
const soundCalls = [];
for (const m of game.matchAll(/(?<![\w.])sound\(/g)) {
  if (game.slice(Math.max(0, m.index - 9), m.index) === 'function ') continue;
  const a = callArgs(game, m.index);
  soundCalls.push({ line: lineAt(game, m.index), args: a, kinds: [...a.matchAll(/'([a-z]+)'/g)].map(x => x[1]) });
}
const sentKinds = [...new Set([
  ...soundCalls.flatMap(c => c.kinds),
  ...jsSites.flatMap(s => s.literalKinds)
])].sort();

// Interpret the Java if/else chain of Feedback.haptic(String kind) for (kind, sdk).
const hapticIdx = main.indexOf('public void haptic(String kind)');
const hapticBody = blockAt(main, hapticIdx).text;
const branchRe = /(?:else\s+)?if\s*\(([^{]*)\)\s*\{\s*code\s*=\s*HapticFeedbackConstants\.([A-Z_]+);\s*\}|else\s*\{\s*code\s*=\s*HapticFeedbackConstants\.([A-Z_]+);\s*\}/g;
const branches = [];
for (const m of hapticBody.matchAll(branchRe)) {
  if (m[1] !== undefined) {
    const js = m[1].replace(/"([a-z_]+)"\.equals\(kind\)/g, '(kind === "$1")').replace(/Build\.VERSION\.SDK_INT/g, 'sdk');
    branches.push({ cond: m[1].trim(), test: new Function('kind', 'sdk', 'return (' + js + ');'), constant: m[2] });
  } else branches.push({ cond: 'else', test: () => true, constant: m[3] });
}
const javaConstant = (kind, sdk) => (branches.find(b => b.test(kind, sdk)) || { constant: null }).constant;
const SDKS = []; for (let s = 26; s <= 36; s++) SDKS.push(s);
const mapping = {};
for (const kind of sentKinds) mapping[kind] = Object.fromEntries(SDKS.map(s => [s, javaConstant(kind, s)]));
const effectTable = {};
for (const [src, tbl] of Object.entries(AOSP)) {
  effectTable[src] = Object.fromEntries(sentKinds.map(k => {
    const c = javaConstant(k, tbl.api);
    return [k, { constant: c, effect: c in tbl ? tbl[c] : 'not transcribed' }];
  }));
}
const distinctEffects = Object.fromEntries(Object.entries(effectTable).map(([src, t]) => [src, [...new Set(Object.values(t).map(v => String(v.effect)))]]));

check('H1', "Collision event 'blocked' reaches the error branch (REJECT on API>=30, LONG_PRESS below) instead of the success tap constant",
  SDKS.every(s => mapping.blocked && mapping.blocked[s] === (s >= 30 ? 'REJECT' : 'LONG_PRESS')),
  { blocked: mapping.blocked, removed: mapping.removed, branches: branches.map(b => ({ cond: b.cond, constant: b.constant })) });
check('H2', 'No API-30 constant (CONFIRM/REJECT) is ever sent on API 26-29',
  sentKinds.every(k => SDKS.filter(s => s < 30).every(s => HFC[mapping[k][s]] && HFC[mapping[k][s]].addedApi <= s)),
  Object.fromEntries(sentKinds.map(k => [k, Object.fromEntries([26, 29, 30].map(s => [s, mapping[k][s]]))])));
check('H3', 'performHapticFeedback is called without flags (honours the system touch-feedback setting and the view setting)',
  /performHapticFeedback\(code\)/.test(hapticBody) && !/FLAG_IGNORE_(GLOBAL|VIEW)_SETTING/.test(main),
  { line: lineAt(main, main.indexOf('performHapticFeedback(')), code: (hapticBody.match(/web\.performHapticFeedback\([^)]*\)/) || [''])[0] });
check('H4', 'Bridge haptic call (JavaBridge background thread) is posted to the UI thread before touching the View',
  /runOnUiThread\(\(\)\s*->\s*\{[\s\S]*performHapticFeedback/.test(hapticBody),
  { hapticLine: lineAt(main, hapticIdx), runOnUiThreadLine: lineAt(main, hapticIdx + hapticBody.indexOf('runOnUiThread')) });
check('H5', 'Every JS haptic call site is gated by the in-app Haptics setting (book.prefs.haptic)',
  jsSites.every(s => s.prefsGuarded),
  { sites: jsSites, ungated: jsSites.filter(s => !s.prefsGuarded).map(s => 'game.js:' + s.line) }, 'game.js owner');

// ---------------------------------------------------------------- 2. Haptics setting: default, toggle, persistence (static)
const prefsBlock = (game.match(/prefs:\s*\{([\s\S]*?)\}/) || ['', ''])[1];
const toggleRow = /\['haptic',\s*'Haptics'\]/.test(game);
const toggleWrites = /el\.onchange = \(\) => \{ if \(v === 'sound'\) book\.prefs\.quiet = !el\.checked; else book\.prefs\[v\] = el\.checked; persist\(\);/.test(game);
const migrateCopies = /for \(const \[name, value\] of Object\.entries\(defaults\.prefs\)\) \{\s*if \(typeof data\.prefs\[name\] === typeof value\) out\.prefs\[name\] = data\.prefs\[name\];/.test(game);
check('S1', "Haptics default is off ('haptic: false'), the settings row writes book.prefs.haptic and persists it, and migrateBook keeps a boolean value",
  /haptic:\s*false/.test(prefsBlock) && toggleRow && toggleWrites && migrateCopies,
  { defaultOff: /haptic:\s*false/.test(prefsBlock), defaultLine: lineAt(game, game.indexOf('haptic: false')), toggleRow, toggleWrites, migrateCopies });

// ---------------------------------------------------------------- 3. Audio focus: static features + protocol model
const listenerIdx = main.indexOf('OnAudioFocusChangeListener focusListener');
const listenerBody = blockAt(main, listenerIdx).text;
const requestIdx = main.indexOf('public boolean requestAudioFocus()');
const requestBody = blockAt(main, requestIdx).text;
const helperIdx = main.indexOf('private void notifyPageAudioFocus(');
const helperReachesPage = helperIdx >= 0 && /atlasAudioFocus/.test(blockAt(main, helperIdx).text);
const feat = {
  clearsHeldOnPermanentLoss: /AUDIOFOCUS_LOSS\)[\s\S]*?hasAudioFocus\s*=\s*false/.test(listenerBody),
  listenerRecordsLoss: /focusLossReported\s*=\s*focusChange\s*<\s*0/.test(listenerBody),
  notifiesPageAfterRegrant: /atlasAudioFocus/.test(requestBody) ||
    (helperReachesPage && /if \(hasAudioFocus && focusLossReported\)[\s\S]*?notifyPageAudioFocus\(AudioManager\.AUDIOFOCUS_GAIN\)/.test(requestBody)),
  earlyReturnWhenHeld: /if \(hasAudioFocus\) return true;/.test(requestBody),
  focusFlagVolatile: /volatile\s+boolean\s+hasAudioFocus/.test(main)
};
// Real page handler from game.js, executed in a sandbox with stand-ins for the Web Audio objects it touches.
const handlerSrc = (game.match(/window\.atlasAudioFocus = focusChange => \{[\s\S]*?\n\};/) || [''])[0];
function runScenario(steps) {
  const ctx = {
    duckScale: 1, ambientSrc: null, updateAmbientCalls: 0,
    tone: { currentTime: 0 },
    masterGain: { gain: { value: 1, setTargetAtTime(v) { this.value = v; } } }
  };
  ctx.window = ctx;
  ctx.updateAmbient = () => { ctx.updateAmbientCalls++; };
  vm.createContext(ctx);
  vm.runInContext(handlerSrc, ctx);
  // Java side, driven by the features detected in MainActivity.java. System semantics from the Android audio-focus
  // guide: after AUDIOFOCUS_LOSS the app "won't ever receive an AUDIOFOCUS_GAIN callback"; a granted request gives no callback.
  const java = { held: false, lossReported: false, systemHasUs: false, requests: 0 };
  const toPage = code => ctx.atlasAudioFocus(code);
  const trace = [];
  for (const step of steps) {
    if (step === 'request') {
      if (!(feat.earlyReturnWhenHeld && java.held)) {
        java.requests++;
        java.held = true; java.systemHasUs = true;
        if (feat.notifiesPageAfterRegrant && java.lossReported) { java.lossReported = false; toPage(1); }
      }
    } else if (step === 'pause') {
      if (java.held) { java.held = false; java.systemHasUs = false; }
    } else if (/^focus/.test(step)) {
      const code = Number(step.slice(5));
      if (!java.systemHasUs) { trace.push(step + ' (not delivered: not a focus holder)'); continue; }
      if (code === -1) { java.systemHasUs = false; if (feat.clearsHeldOnPermanentLoss) java.held = false; }
      if (feat.listenerRecordsLoss) java.lossReported = code < 0;
      toPage(code);
    }
    trace.push(step + ' -> duckScale=' + ctx.duckScale + ' gain=' + ctx.masterGain.gain.value + ' javaHeld=' + java.held);
  }
  return { finalGain: ctx.masterGain.gain.value, duckScale: ctx.duckScale, systemRequests: java.requests, trace };
}
const scenarios = {
  'A: permanent loss while playing (music app starts), then user taps an arrow': { steps: ['request', 'focus-1', 'request'], expectGain: 1 },
  'B: transient loss (incoming call), app paused by call screen, resumed, user taps': { steps: ['request', 'focus-2', 'pause', 'request'], expectGain: 1 },
  'C: permanent loss, leave app and return, user taps': { steps: ['request', 'focus-1', 'pause', 'request'], expectGain: 1 },
  'D (control): transient loss then AUDIOFOCUS_GAIN while in foreground': { steps: ['request', 'focus-2', 'focus1'], expectGain: 1 },
  'E (control): duck then gain': { steps: ['request', 'focus-3', 'focus1'], expectGain: 1 },
  'F (control): pause and resume without any loss': { steps: ['request', 'pause', 'request'], expectGain: 1 }
};
const scenarioResults = {};
for (const [name, sc] of Object.entries(scenarios)) {
  const r = runScenario(sc.steps);
  scenarioResults[name] = { ...r, expectGain: sc.expectGain, pass: r.finalGain === sc.expectGain };
}
check('A1', 'Audio-focus listener forgets the request after a permanent AUDIOFOCUS_LOSS so the next requestAudioFocus() asks the system again',
  feat.clearsHeldOnPermanentLoss, { listenerLine: lineAt(main, listenerIdx), features: feat });
check('A2', 'After a loss, a later granted request restores the page gain (no GAIN callback follows a fresh grant)',
  Object.values(scenarioResults).every(r => r.pass),
  { handlerFound: handlerSrc.length > 0, scenarios: Object.fromEntries(Object.entries(scenarioResults).map(([k, v]) => [k, { pass: v.pass, finalGain: v.finalGain, systemRequests: v.systemRequests }])) });

// ---------------------------------------------------------------- 4. Event ordering inside the code paths
const actIdx = game.indexOf('function act(id');
const act = blockAt(game, actIdx);
const posIn = (blk, needle, from = 0) => { const i = blk.text.indexOf(needle, from); return i < 0 ? -1 : lineAt(game, blk.start + i); };
const orderAct = {
  mechSelectSoundTap: posIn(act, "sound('tap');"),
  commandDispatch: posIn(act, 'const r = command(actionType, id);'),
  celebrateQuarter: posIn(act, 'celebrateQuarter(reached);'),
  soundRemovedOrBreakthrough: posIn(act, "sound((freed.length >= 2 || regBox) ? 'breakthrough' : 'removed')"),
  soundTapRotatedReversed: posIn(act, "sound('tap');", act.text.indexOf("r.event === 'rotated'")),
  save: posIn(act, 'save();'),
  render: posIn(act, 'render();', act.text.indexOf('save();')),
  soundBlocked: posIn(act, "if (r.event === 'blocked') sound('blocked');"),
  startFlight: posIn(act, 'startFlight(id, arrowVisualPts(id));'),
  terminalImmediate: posIn(act, 'terminal();', act.text.indexOf('startFlight(id'))
};
const soundFn = blockAt(game, game.indexOf('function sound(kind)'));
const celebFn = blockAt(game, game.indexOf('function celebrateQuarter(step)'));
const hintFn = blockAt(game, game.indexOf("by('hint').onclick"));
const longPress = blockAt(game, game.indexOf('longPressTimer = setTimeout('));
const orderOther = {
  sound_hapticLine: posIn(soundFn, 'DeviceFeedback.haptic(kind)'),
  sound_quietOrVoiceCapReturn: posIn(soundFn, 'if (book.prefs.quiet || activeVoices >= 4) return;'),
  sound_requestAudioFocus: posIn(soundFn, 'DeviceFeedback.requestAudioFocus()'),
  sound_wavStart: posIn(soundFn, 'src.start();'),
  sound_oscStart: posIn(soundFn, 'o.start(t + delay)'),
  celebrate_confettiBurst: posIn(celebFn, 'Celebration.burst(by('),
  celebrate_haptic: posIn(celebFn, 'DeviceFeedback.haptic('),
  celebrate_chime: posIn(celebFn, 'Celebration.chime('),
  hint_render: posIn(hintFn, 'render();'),
  hint_sound: posIn(hintFn, "sound('hint');"),
  longPress_haptic: posIn(longPress, "DeviceFeedback.haptic('light')"),
  longPress_render: posIn(longPress, 'render();'),
  longPressDelayMs: Number((game.slice(longPress.end, longPress.end + 20).match(/(\d+)\)/) || [])[1])
};
const flightMs = Number((game.match(/\(now - f\.start\) \/ (\d+)/) || [])[1]);
const chimeOffset = Number((celeb.match(/ctx\.currentTime \+ ([\d.]+);/) || [])[1]);
const chimeRampS = Number((celeb.match(/exponentialRampToValueAtTime\(0\.11, at \+ ([\d.]+)\)/) || [])[1]);
const toneAttackS = Number((game.match(/linearRampToValueAtTime\(gainPeak, t \+ delay \+ ([\d.]+)\)/) || [])[1]);
// Chime gain rises exponentially 0.0001 -> 0.11 over chimeRampS: time to 10 % of peak = ramp * ln(0.011/0.0001)/ln(0.11/0.0001).
const chimeTo10pctMs = 1000 * chimeRampS * Math.log(0.011 / 0.0001) / Math.log(0.11 / 0.0001);
// Oscillator tones rise linearly 0.001 -> peak over toneAttackS: time to 10 % of peak (peaks used in sound(): 0.02..0.04).
const toneTo10pctMs = peak => 1000 * toneAttackS * (0.1 * peak - 0.001) / (peak - 0.001);
check('O1', 'sound(kind) dispatches the haptic before the quiet/voice-cap return and before any audio start (haptic is never dropped by the 4-voice cap)',
  orderOther.sound_hapticLine > 0 && orderOther.sound_hapticLine < orderOther.sound_quietOrVoiceCapReturn && orderOther.sound_quietOrVoiceCapReturn < orderOther.sound_wavStart,
  orderOther);

// ---------------------------------------------------------------- 5. WAV onset (bundled samples) and flight motion onset
function wavInfo(file) {
  const b = fs.readFileSync(file);
  let off = 12, fmt = null, data = null;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(off + 10), rate: b.readUInt32LE(off + 12), bits: b.readUInt16LE(off + 22) };
    if (id === 'data') data = b.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) return { error: 'unsupported', fmt };
  const n = Math.floor(data.length / 2 / fmt.channels);
  const s = i => Math.abs(data.readInt16LE(i * 2 * fmt.channels)) / 32768;
  let peak = 0, peakAt = 0;
  for (let i = 0; i < n; i++) { const v = s(i); if (v > peak) { peak = v; peakAt = i; } }
  const first = thr => { for (let i = 0; i < n; i++) if (s(i) >= thr) return i; return -1; };
  const ms = i => i < 0 ? null : Math.round(100000 * i / fmt.rate) / 100;
  return {
    rate: fmt.rate, channels: fmt.channels, durationMs: ms(n), peakDbfs: Math.round(200 * Math.log10(peak)) / 10,
    onsetMinus40dBFSMs: ms(first(0.01)), onset10pctPeakMs: ms(first(0.1 * peak)), onset50pctPeakMs: ms(first(0.5 * peak)), peakAtMs: ms(peakAt)
  };
}
const wavMap = {};
const wavMapSrc = (game.match(/const WAV_MAP = \{([\s\S]*?)\};/) || ['', ''])[1];
for (const m of wavMapSrc.matchAll(/(\w+):\s*'([\w.]+)'/g)) wavMap[m[1]] = m[2];
const wavs = Object.fromEntries(Object.entries(wavMap).map(([k, f]) => [k, { file: f, ...wavInfo(path.join(ASSETS, f)) }]));
const kindsPlayedViaSound = [...new Set(soundCalls.flatMap(c => c.kinds))].sort();
const wavNeverPlayed = Object.keys(wavMap).filter(k => k !== 'ambient' && !kindsPlayedViaSound.includes(k));

// Flight: displacement s(t) = D * u^3 (2 - u), u = t / flightMs, D = 2 * span + unit * pts (game.js startFlight).
const { LEVELS } = require('./r002_02_proof_audit.cjs');
const unit = 28, pad = 15;
const ease = u => u * u * u * (2 - u);
const timeTo = (D, d) => { let lo = 0, hi = 1; for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (D * ease(mid) < d) lo = mid; else hi = mid; } return hi * flightMs; };
const t1 = [], tQuarter = [];
let arrows = 0;
for (const L of LEVELS) {
  const span = (L.n - 1) * unit + 2 * pad;
  for (const p of L.paths) { const D = 2 * span + unit * p.length; t1.push(timeTo(D, 1)); tQuarter.push(timeTo(D, unit / 4)); arrows++; }
}
const stats = a => { const s = [...a].sort((x, y) => x - y); const q = f => Math.round(100 * s[Math.min(s.length - 1, Math.floor(f * s.length))]) / 100; return { n: s.length, min: q(0), p50: q(0.5), p95: q(0.95), max: Math.round(100 * s[s.length - 1]) / 100 }; };

const out = {
  generatedAt: new Date().toISOString(),
  label: LABEL,
  command: 'node research\\r002\\r002_07_haptics.cjs --out ' + path.relative(ROOT, OUT) + ' --label ' + LABEL,
  scope: 'Static source checks of game.js / celebration.js / MainActivity.java, an audio-focus protocol model that executes the real window.atlasAudioFocus handler, WAV onset measurement of bundled samples, and flight onset over all shipped LEVELS. No device run.',
  summary: { checks: checks.length, passed: checks.filter(c => c.pass).length, failed: checks.filter(c => !c.pass).map(c => c.id + ' (' + c.owner + ')') },
  checks,
  haptics: { hapticFeedbackConstants: HFC, jsSites, soundCalls, sentKinds, javaMapping: mapping, aospEffectByKind: effectTable, distinctEffectsPerRelease: distinctEffects },
  audioFocus: { features: feat, scenarios: scenarioResults },
  ordering: {
    act: orderAct, other: orderOther, flightMs, chimeScheduleOffsetMs: chimeOffset * 1000,
    chimeTo10pctOfPeakAfterScheduleMs: Math.round(100 * (chimeOffset * 1000 + chimeTo10pctMs)) / 100,
    oscillatorTo10pctOfPeakMs: Object.fromEntries([0.02, 0.03, 0.035, 0.04].map(p => [p, Math.round(100 * toneTo10pctMs(p)) / 100]))
  },
  wav: { map: wavMap, samples: wavs, kindsPlayedViaSound, wavNeverPlayedViaSound: wavNeverPlayed },
  flightOnset: {
    model: 's(t) = D*u^3*(2-u), u=t/' + flightMs + 'ms, D = 2*((n-1)*28+30) + 28*cells (SVG user units)', arrowsEnumerated: arrows, levels: LEVELS.length,
    msToMove1SvgUnit: stats(t1), msToMoveQuarterCell: stats(tQuarter)
  }
};
// Keep the failing-first evidence: a previous run labelled "baseline" is embedded when re-running with another label.
if (LABEL !== 'baseline' && fs.existsSync(OUT)) {
  try {
    const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    const base = prev.label === 'baseline' ? prev : prev.beforeFix;
    if (base) out.beforeFix = {
      generatedAt: base.generatedAt, label: 'baseline', command: base.command, summary: base.summary,
      checks: base.checks.map(c => ({ id: c.id, pass: c.pass, owner: c.owner })),
      blockedMapping: base.haptics ? base.haptics.javaMapping.blocked : base.blockedMapping,
      audioFocusScenarios: base.audioFocus ? Object.fromEntries(Object.entries(base.audioFocus.scenarios).map(([k, v]) => [k, { pass: v.pass, finalGain: v.finalGain }])) : base.audioFocusScenarios
    };
  } catch { /* unreadable previous file: write a fresh one */ }
}
if (!DRY) fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
for (const c of checks) console.log((c.pass ? 'PASS ' : 'FAIL ') + c.id + ' [' + c.owner + '] ' + c.title);
console.log('sentKinds=' + sentKinds.join(',') + ' | blocked@26,29,30,34=' + [26, 29, 30, 34].map(s => mapping.blocked[s]).join(','));
for (const [k, v] of Object.entries(distinctEffects)) console.log('distinct effects ' + k.split(' ')[0] + ': ' + v.join(', '));
for (const [k, v] of Object.entries(scenarioResults)) console.log((v.pass ? 'ok   ' : 'MUTE ') + k + ' -> finalGain=' + v.finalGain);
console.log('flight ms to move 1 unit ' + JSON.stringify(out.flightOnset.msToMove1SvgUnit) + ' quarter cell ' + JSON.stringify(out.flightOnset.msToMoveQuarterCell));
console.log((DRY ? 'dry run (not written) ' : 'wrote ') + path.relative(ROOT, OUT) + ' passed ' + out.summary.passed + '/' + out.summary.checks + (JAVA_REV ? ' javaRev=' + JAVA_REV : ''));
process.exitCode = out.summary.failed.length ? 1 : 0;
