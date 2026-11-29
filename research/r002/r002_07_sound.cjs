'use strict';
// R002-07 (G07-SOUND): sound synthesis and psychoacoustics audit for Arrow Atlas.
// Reproduce:  node research\r002\r002_07_sound.cjs [--dir <assetsDir>] [--out <json>] [--check]
//   --dir    folder holding sfx_*.wav / ambient_calm.wav (default app\src\main\assets)
//   --out    results JSON path (default research\r002\results_r002_07_sound.json)
//   --check  exit 1 if any click/seam/format check fails (failing-first test for the asset fix)
// Pure Node, no dependencies, fully deterministic (no randomness).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const DIR = path.resolve(opt('--dir', path.join(ROOT, 'app', 'src', 'main', 'assets')));
const OUT = path.resolve(opt('--out', path.join(__dirname, 'results_r002_07_sound.json')));
const CHECK = argv.includes('--check');
const FILES = ['sfx_tap.wav', 'sfx_escape.wav', 'sfx_blocked.wav', 'sfx_breakthrough.wav', 'sfx_won.wav', 'ambient_calm.wav'];
const db = x => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const r3 = x => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : (x > 0 ? 'Infinity' : '-Infinity'));
const r6 = x => (Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 : String(x));

// ---------- 1. RIFF/WAVE parser ----------
function parseWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not RIFF/WAVE');
  const riffSize = buf.readUInt32LE(4);
  let off = 12, fmt = null, data = null;
  const chunks = [];
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4), body = off + 8;
    chunks.push({ id, size });
    if (id === 'fmt ') {
      fmt = {
        formatTag: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), sampleRate: buf.readUInt32LE(body + 4),
        byteRate: buf.readUInt32LE(body + 8), blockAlign: buf.readUInt16LE(body + 12), bitsPerSample: buf.readUInt16LE(body + 14)
      };
    } else if (id === 'data') data = { off: body, size };
    off = body + size + (size & 1);
  }
  if (!fmt || !data) throw new Error('missing fmt/data chunk');
  if (fmt.formatTag !== 1 || fmt.bitsPerSample !== 16) throw new Error('only 16-bit PCM supported');
  const frames = Math.floor(data.size / fmt.blockAlign);
  const x = new Float64Array(frames);
  for (let i = 0; i < frames; i++) x[i] = buf.readInt16LE(data.off + i * fmt.blockAlign) / 32768;
  return {
    header: { ...fmt, riffSize, riffSizeConsistent: riffSize === buf.length - 8, byteRateConsistent: fmt.byteRate === fmt.sampleRate * fmt.blockAlign, chunks, frames },
    sr: fmt.sampleRate, x
  };
}

// ---------- 2. Biquads, K-weighting (ITU-R BS.1770-4), loudness ----------
function biquad(c, x) {
  const [b0, b1, b2] = c.b, [a1, a2] = c.a, y = new Float64Array(x.length);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], o = b0 * v + s1;
    s1 = b1 * v - a1 * o + s2; s2 = b2 * v - a2 * o; y[i] = o;
  }
  return y;
}
// BS.1770-4 Table 1 and Table 2 (48 kHz), read from the ITU PDF (see report).
const BS1770_48K = {
  pre: { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] },
  rlb: { b: [1.0, -2.0, 1.0], a: [-1.99004745483398, 0.99007225036621] }
};
// Inverse bilinear (z = (c+s)/(c-s), c = 2*fs1) gives the analog prototype that the 48 kHz biquad realises.
function toAnalog(c, fs1) {
  const [b0, b1, b2] = c.b, [a1, a2] = c.a, k = 2 * fs1;
  return { B: [k * k * (b0 + b1 + b2), 2 * k * (b0 - b2), b0 - b1 + b2], A: [k * k * (1 + a1 + a2), 2 * k * (1 - a2), 1 - a1 + a2] };
}
// Forward bilinear s = K (1 - z^-1)/(1 + z^-1); K is chosen so that physical frequency fMatch maps exactly
// (pre-warping) onto the same analog frequency that the 48 kHz filter used for fMatch.
function toDigital(an, fs1, fs2, fMatch) {
  const omega = 2 * fs1 * Math.tan(Math.PI * fMatch / fs1);
  const K = omega / Math.tan(Math.PI * fMatch / fs2), K2 = K * K;
  const [B0, B1, B2] = an.B, [A0, A1, A2] = an.A;
  const d0 = A2 * K2 + A1 * K + A0;
  return {
    b: [(B2 * K2 + B1 * K + B0) / d0, (-2 * B2 * K2 + 2 * B0) / d0, (B2 * K2 - B1 * K + B0) / d0],
    a: [(-2 * A2 * K2 + 2 * A0) / d0, (A2 * K2 - A1 * K + A0) / d0]
  };
}
const MATCH = { pre: 1681.97, rlb: 38.13 };
function kCoeffs(fs) {
  if (fs === 48000) return BS1770_48K;
  return {
    pre: toDigital(toAnalog(BS1770_48K.pre, 48000), 48000, fs, MATCH.pre),
    rlb: toDigital(toAnalog(BS1770_48K.rlb, 48000), 48000, fs, MATCH.rlb)
  };
}
function magDb(c, f, fs) {
  const w = 2 * Math.PI * f / fs, cr = Math.cos(w), ci = -Math.sin(w), c2r = Math.cos(2 * w), c2i = -Math.sin(2 * w);
  const nr = c.b[0] + c.b[1] * cr + c.b[2] * c2r, ni = c.b[1] * ci + c.b[2] * c2i;
  const dr = 1 + c.a[0] * cr + c.a[1] * c2r, di = c.a[0] * ci + c.a[1] * c2i;
  return 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
}
const kResp = (k, f, fs) => magDb(k.pre, f, fs) + magDb(k.rlb, f, fs);
function kWeight(x, fs) { const k = kCoeffs(fs); return biquad(k.rlb, biquad(k.pre, x)); }
const meanSq = (y, a = 0, b = y.length) => { let s = 0; for (let i = a; i < b; i++) s += y[i] * y[i]; return s / Math.max(1, b - a); };
const lufs = ms => -0.691 + 10 * Math.log10(ms);
// BS.1770-4 gated integrated loudness: 400 ms blocks, 75 % overlap, -70 LKFS absolute gate, -10 LU relative gate.
function integratedLoudness(y, fs) {
  const T = Math.round(0.4 * fs), hop = Math.round(0.1 * fs), blocks = [];
  for (let s = 0; s + T <= y.length; s += hop) blocks.push(meanSq(y, s, s + T));
  if (!blocks.length) return { blocks: 0, integrated: null };
  const abs = blocks.filter(z => lufs(z) > -70);
  if (!abs.length) return { blocks: blocks.length, integrated: -Infinity };
  const rel = lufs(abs.reduce((p, q) => p + q, 0) / abs.length) - 10;
  const g = abs.filter(z => lufs(z) > rel);
  return { blocks: blocks.length, integrated: lufs(g.reduce((p, q) => p + q, 0) / g.length) };
}
function loudness(x, fs, { loopCopies = 0 } = {}) {
  let src = x;
  if (loopCopies) { src = new Float64Array(x.length * loopCopies); for (let k = 0; k < loopCopies; k++) src.set(x, k * x.length); }
  const pad = Math.round(0.4 * fs);
  const padded = new Float64Array(src.length + 2 * pad); padded.set(src, pad);
  const y = kWeight(padded, fs);
  const clip = lufs(meanSq(y, pad, pad + src.length)); // ungated, averaged over the clip itself (filter tail excluded)
  let mMax = -Infinity; // EBU momentary (400 ms) maximum, 1-sample hop over zero padded signal
  const T = pad; let acc = 0;
  for (let i = 0; i < y.length; i++) { acc += y[i] * y[i]; if (i >= T) acc -= y[i - T] * y[i - T]; if (i >= T - 1) mMax = Math.max(mMax, lufs(Math.max(acc, 1e-30) / T)); }
  const out = { clipLufsUngated: clip, momentaryMaxLufs: mMax };
  if (loopCopies) {
    // Steady-state measurement: drop the first copy (filter warm-up), gate the rest.
    out.integratedLufs = integratedLoudness(y.subarray(pad + x.length, pad + src.length), fs).integrated;
  }
  return out;
}

// ---------- 3. True peak (approximate, 4x windowed-sinc oversampling) ----------
function truePeak(x) {
  const L = 4, H = 32; // 32 input taps each side, Hann-windowed sinc
  let tp = 0;
  for (let i = -H; i < x.length + H; i++) {
    for (let p = 0; p < L; p++) {
      const frac = p / L; let acc = 0;
      for (let j = -H + 1; j <= H; j++) {
        const n = i + j; if (n < 0 || n >= x.length) continue;
        const d = j - frac, w = 0.5 + 0.5 * Math.cos(Math.PI * d / (H + 1));
        acc += x[n] * (d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d)) * w;
      }
      tp = Math.max(tp, Math.abs(acc));
    }
  }
  return tp;
}

// ---------- 4. FFT, spectral centroid, critical-band energy ----------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai; re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// Critical-band edges (Hz) as commonly tabulated after Zwicker (1961); last band clipped at Nyquist.
const BARK_EDGES = [0, 100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400, 7700, 9500, 12000, 15500];
function spectrum(x, fs) {
  let n = 1; while (n < Math.max(x.length, 16384)) n <<= 1;
  const re = new Float64Array(n), im = new Float64Array(n); re.set(x); fft(re, im);
  const half = n / 2, P = new Float64Array(half + 1);
  for (let k = 0; k <= half; k++) P[k] = re[k] * re[k] + im[k] * im[k];
  let num = 0, den = 0, pk = 0;
  for (let k = 1; k <= half; k++) { const f = k * fs / n; num += f * P[k]; den += P[k]; if (P[k] > P[pk]) pk = k; }
  const bands = [];
  for (let b = 0; b + 1 < BARK_EDGES.length; b++) {
    let e = 0;
    for (let k = 1; k <= half; k++) { const f = k * fs / n; if (f >= BARK_EDGES[b] && f < BARK_EDGES[b + 1]) e += P[k]; }
    bands.push(e);
  }
  const tot = bands.reduce((p, q) => p + q, 0);
  // Absolute band energy (sum x^2 over time, Parseval) so different clips can be compared directly.
  const scale = meanSq(x) * x.length / tot;
  return { centroidHz: num / den, peakHz: pk * fs / n, bandShare: bands.map(e => e / tot), bandEnergy: bands.map(e => e * scale) };
}

// ---------- 5. Click / discontinuity detector ----------
// 4th-order Butterworth high-pass (two RBJ-cookbook biquads, Q = 0.5412, 1.3066) at 4 kHz. The audited sounds have no
// intended content near/above 4 kHz (WAV tones <= 1 kHz), so HF residual energy marks value/slope discontinuities.
function hp4(x, fs, f0 = 4000) {
  let y = x;
  for (const Q of [0.5411961, 1.3065630]) {
    const w = 2 * Math.PI * f0 / fs, al = Math.sin(w) / (2 * Q), a0 = 1 + al, cw = Math.cos(w);
    y = biquad({ b: [(1 + cw) / 2 / a0, -(1 + cw) / a0, (1 + cw) / 2 / a0], a: [-2 * cw / a0, (1 - al) / a0] }, y);
  }
  return y;
}
function regionPeak(y, a, b) { let m = 0, at = a; for (let i = Math.max(0, a); i < Math.min(y.length, b); i++) if (Math.abs(y[i]) > m) { m = Math.abs(y[i]); at = i; } return { peak: m, at }; }
function clickProfile(x, fs) {
  const pre = Math.round(0.02 * fs), post = Math.round(0.03 * fs), w = Math.round(0.003 * fs);
  const z = new Float64Array(pre + x.length + post); z.set(x, pre);
  const y = hp4(z, fs), N = x.length;
  const on = regionPeak(y, pre - w, pre + w), end = regionPeak(y, pre + N - w, pre + N + post), mid = regionPeak(y, pre + w, pre + N - w);
  const ms = i => (i - pre) / fs * 1000;
  return { onsetHfPeakDbfs: db(on.peak), onsetAtMs: ms(on.at), interiorHfPeakDbfs: db(mid.peak), interiorAtMs: ms(mid.at), endHfPeakDbfs: db(end.peak), endAtMs: ms(end.at) };
}
function envelopeTimes(x, fs) {
  const blk = Math.max(1, Math.round(0.001 * fs)), env = [];
  for (let i = 0; i < x.length; i += blk) { let m = 0; for (let j = i; j < Math.min(x.length, i + blk); j++) m = Math.max(m, Math.abs(x[j])); env.push(m); }
  const pk = Math.max(...env), ipk = env.indexOf(pk);
  const first = th => env.findIndex(v => v >= th * pk);
  const tail = Math.max(...env.slice(-2));
  return { t10ms: first(0.1), t90ms: first(0.9), peakAtMs: ipk, tailLastTwoMsRelPeakDb: db(tail / pk) };
}
function maxStep(x, a = 1, b = x.length) { let m = 0, at = a; for (let i = Math.max(1, a); i < b; i++) { const d = Math.abs(x[i] - x[i - 1]); if (d > m) { m = d; at = i; } } return { step: m, at }; }

function analyse(name, x, fs) {
  let peak = 0, sum = 0; for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v; }
  const rms = Math.sqrt(meanSq(x)), tp = truePeak(x), isLoop = name.startsWith('ambient');
  const sp = spectrum(x, fs);
  const res = {
    durationS: x.length / fs, peakDbfs: db(peak), truePeakDbtpApprox: db(tp), rmsDbfs: db(rms), crestDb: db(peak / rms), dcOffset: sum / x.length,
    firstSample: x[0], lastSample: x[x.length - 1], lastSampleDbfs: db(Math.abs(x[x.length - 1])),
    loudness: loudness(x, fs, isLoop ? { loopCopies: 10 } : {}),
    envelope: envelopeTimes(x, fs), clicks: clickProfile(x, fs), spectralCentroidHz: sp.centroidHz, spectralPeakHz: sp.peakHz,
    bandShare: sp.bandShare, _bandEnergy: sp.bandEnergy
  };
  if (isLoop) res.loop = loopSeam(x, fs);
  return res;
}
function loopSeam(x, fs) {
  const N = x.length, tri = new Float64Array(3 * N); tri.set(x, 0); tri.set(x, N); tri.set(x, 2 * N);
  const y = hp4(tri, fs), w = Math.round(0.003 * fs);
  const seam = regionPeak(y, 2 * N - w, 2 * N + w), inner = regionPeak(y, N + w, 2 * N - w);
  const st = maxStep(x);
  // 10 ms RMS frames: depth of any amplitude dip inside the loop.
  const fr = Math.round(0.01 * fs), rmsF = [];
  for (let i = 0; i + fr <= N; i += fr) rmsF.push(Math.sqrt(meanSq(x, i, i + fr)));
  const maxF = Math.max(...rmsF), minF = Math.min(...rmsF);
  const below = rmsF.filter(v => v < maxF * 0.5).length * 10;
  // Every HF burst above -60 dBFS inside one loop period (local maxima at least 5 ms apart).
  const events = [], sep = Math.round(0.005 * fs);
  for (let i = N; i < 2 * N; i++) {
    const v = Math.abs(y[i]); if (v < 0.001) continue;
    let isMax = true; for (let j = i - sep; j <= i + sep; j++) if (Math.abs(y[j]) > v) { isMax = false; break; }
    if (isMax && (!events.length || i - events[events.length - 1].i > sep)) events.push({ i, atS: (i - N) / fs, dbfs: db(v) });
  }
  return {
    hfEventsAboveMinus60: events.map(e => ({ atS: e.atS, dbfs: e.dbfs })),
    seamValueJump: x[0] - x[N - 1], slopeBefore: x[N - 1] - x[N - 2], slopeAfter: x[1] - x[0],
    seamSecondDiff: x[0] - 2 * x[N - 1] + x[N - 2], seamHfPeakDbfs: db(seam.peak), interiorHfPeakDbfs: db(inner.peak), interiorHfAtS: (inner.at - N) / fs,
    maxSampleStep: st.step, maxSampleStepAtS: st.at / fs,
    rmsFrameMaxDbfs: db(maxF), rmsFrameMinDbfs: db(minF), msBelowHalfRms: below
  };
}

// ---------- 6. Offline Web Audio renderer (W3C Web Audio API, REC 2021-06-17 automation formulas) ----------
class Param {
  constructor(def) { this.def = def; this.ev = []; }
  set(v, t) { this.ev.push({ type: 'set', v, t }); return this; }
  lin(v, t) { this.ev.push({ type: 'lin', v, t }); return this; }
  exp(v, t) { this.ev.push({ type: 'exp', v, t }); return this; }
  value(t) {
    let v = this.def, T0 = -Infinity;
    for (let i = 0; i < this.ev.length; i++) {
      const e = this.ev[i];
      if (e.type === 'set') { if (t < e.t) return v; v = e.v; T0 = e.t; continue; }
      if (t < e.t) {
        if (T0 === -Infinity) return v;
        const r = (t - T0) / (e.t - T0);
        if (e.type === 'lin') return v + (e.v - v) * r;
        return (v === 0 || v * e.v < 0) ? v : v * Math.pow(e.v / v, r);
      }
      v = e.v; T0 = e.t;
    }
    return v;
  }
}
// One OscillatorNode -> GainNode voice. Triangle is a band-limited Fourier sum (approximation of the browser wavetable).
function renderVoice(out, fs, { type, freq, gain, start, stop }) {
  let phase = 0;
  const a = Math.ceil(start * fs), b = Math.min(out.length, Math.ceil(stop * fs));
  for (let n = a; n < b; n++) {
    const t = n / fs, f = freq.value(t);
    let s;
    if (type === 'sine') s = Math.sin(2 * Math.PI * phase);
    else { s = 0; for (let k = 1; k * f < fs / 2; k += 2) s += (8 / (Math.PI * Math.PI)) * ((k - 1) / 2 % 2 ? -1 : 1) * Math.sin(2 * Math.PI * k * phase) / (k * k); }
    out[n] += s * gain.value(t);
    phase += f / fs; phase -= Math.floor(phase);
  }
  return { gainAtStop: gain.value(b / fs), lastOut: b - 1 >= a ? out[b - 1] : 0, stopIndex: b };
}
// Mirror of game.js sound() oscillator fallback (playTone) and celebration.js chime(), currentTime t = 0.
function playTone(voices, kind, freqStart, freqEnd, dur, gainPeak, delay = 0) {
  const t = 0, freq = new Param(440).set(freqStart, t + delay).exp(Math.max(40, freqEnd), t + delay + dur);
  const gain = new Param(1).set(0.001, t + delay).lin(gainPeak, t + delay + 0.015).exp(0.001, t + delay + dur);
  voices.push({ type: kind === 'blocked' ? 'triangle' : 'sine', freq, gain, start: t + delay, stop: t + delay + dur + 0.02, gainPeak });
}
function oscKind(kind, combo = 0, flow = false) {
  const v = [], scaleStep = flow ? Math.pow(1.06, Math.min(8, combo)) : 1;
  if (kind === 'removed') playTone(v, kind, 440 * scaleStep, 600 * scaleStep, 0.13, 0.035);
  else if (kind === 'breakthrough') { playTone(v, kind, 520, 680, 0.12, 0.04, 0); playTone(v, kind, 780, 960, 0.14, 0.03, 0.05); }
  else if (kind === 'blocked') playTone(v, kind, 185, 130, 0.14, 0.04);
  else if (kind === 'hint') playTone(v, kind, 600, 740, 0.12, 0.03);
  else if (kind === 'won') { playTone(v, kind, 523, 523, 0.12, 0.035, 0); playTone(v, kind, 659, 659, 0.12, 0.035, 0.09); playTone(v, kind, 784, 987, 0.22, 0.04, 0.18); }
  else playTone(v, kind, 380, 420, 0.08, 0.02);
  return v;
}
const SCORES = [[72, 76], [72, 76, 79], [76, 79, 81, 84], [72, 76, 79, 84, 88]];
function chimeVoice(step) {
  const notes = SCORES[step - 1], cur = 0, start = cur + 0.008;
  const freq = new Param(440), gain = new Param(1).set(0.0001, cur);
  notes.forEach((midi, i) => {
    const at = start + i * 0.093, release = i === notes.length - 1 ? 0.22 : 0.082;
    freq.set(440 * 2 ** ((midi - 69) / 12), at);
    gain.set(0.0001, at).exp(0.11, at + 0.009).exp(0.0001, at + release);
  });
  return [{ type: 'sine', freq, gain, start, stop: start + (notes.length - 1) * 0.093 + 0.24, gainPeak: 0.11 }];
}
function renderVoices(voices, fs = 48000) {
  const len = Math.ceil((Math.max(...voices.map(v => v.stop)) + 0.05) * fs), out = new Float64Array(len);
  const stops = voices.map(v => {
    const solo = new Float64Array(len), r = renderVoice(solo, fs, v);
    for (let i = 0; i < len; i++) out[i] += solo[i];
    return { gainAtStop: r.gainAtStop, gainAtStopDbfs: db(r.gainAtStop), floorRelPeakDb: db(r.gainAtStop / v.gainPeak), lastOutputSample: r.lastOut };
  });
  return { out, stops };
}

// ---------- 7. Main ----------
function main() {
  const t0 = Date.now();
  const files = {}, raw = {};
  for (const f of FILES) {
    const buf = fs.readFileSync(path.join(DIR, f)), w = parseWav(buf);
    raw[f] = w;
    files[f] = { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), header: w.header, ...analyse(f, w.x, w.sr) };
  }
  // K-weighting verification
  const k22 = kCoeffs(22050), k48rt = { pre: toDigital(toAnalog(BS1770_48K.pre, 48000), 48000, 48000, 1000), rlb: toDigital(toAnalog(BS1770_48K.rlb, 48000), 48000, 48000, 1000) };
  let rtErr = 0; for (const s of ['pre', 'rlb']) for (const key of ['b', 'a']) k48rt[s][key].forEach((v, i) => { rtErr = Math.max(rtErr, Math.abs(v - BS1770_48K[s][key][i])); });
  let devMax = 0, devAt = 0;
  for (let i = 0; i <= 200; i++) { const f = 20 * Math.pow(10000 / 20, i / 200), d = Math.abs(kResp(k22, f, 22050) - kResp(BS1770_48K, f, 48000)); if (d > devMax) { devMax = d; devAt = f; } }
  const sineTest = fsT => { const n = fsT * 4, x = new Float64Array(n); for (let i = 0; i < n; i++) x[i] = 0.1 * Math.sin(2 * Math.PI * 997 * i / fsT); return integratedLoudness(kWeight(x, fsT), fsT).integrated; };
  const kweighting = {
    published48k: BS1770_48K, derived22050: k22, matchFrequenciesHz: MATCH, roundTrip48kMaxAbsCoeffError: rtErr,
    response22050vs48kMaxDevDb_20Hz_10kHz: devMax, response22050vs48kMaxDevAtHz: devAt,
    responseAt997Hz_48k_db: kResp(BS1770_48K, 997, 48000), responseAt997Hz_22050_db: kResp(k22, 997, 22050),
    selfTest_997Hz_minus20dBFS_sine_48k_LUFS: sineTest(48000), selfTest_997Hz_minus20dBFS_sine_22050_LUFS: sineTest(22050),
    expectedSelfTestLUFS: -23.01
  };
  // SFX loudness consistency (file level and in-game level with GainNode 0.75)
  const sfx = FILES.filter(f => f.startsWith('sfx_'));
  const L = sfx.map(f => files[f].loudness.clipLufsUngated), M = sfx.map(f => files[f].loudness.momentaryMaxLufs);
  const played = sfx.filter(f => f !== 'sfx_won.wav');
  const Lp = played.map(f => files[f].loudness.clipLufsUngated);
  const consistency = {
    clipLufsSpreadAll: Math.max(...L) - Math.min(...L), clipLufsSpreadPlayed: Math.max(...Lp) - Math.min(...Lp),
    momentaryMaxSpreadAll: Math.max(...M) - Math.min(...M), gameGainNodeDb: db(0.75), ambientGainNodeDb: db(0.25)
  };
  // Web Audio fallback + celebration chime renders (48 kHz, masterGain = 1)
  const webaudio = {};
  const k48 = x => lufs(meanSq(kWeight(x, 48000)));
  const renderSet = { removed: oscKind('removed'), removed_flow8: oscKind('removed', 8, true), breakthrough: oscKind('breakthrough'), blocked: oscKind('blocked'), hint: oscKind('hint'), won: oscKind('won'), tap: oscKind('tap') };
  for (let s = 1; s <= 4; s++) renderSet['chime' + s] = chimeVoice(s);
  const rendered = {};
  for (const [k, v] of Object.entries(renderSet)) {
    const { out, stops } = renderVoices(v);
    rendered[k] = out;
    let pk = 0, last = 0; for (let i = 0; i < out.length; i++) { pk = Math.max(pk, Math.abs(out[i])); if (out[i] !== 0) last = i; }
    const activeLen = last + 1;
    webaudio[k] = {
      voices: v.length, peakDbfs: db(pk), clipLufsUngated: lufs(meanSq(kWeight(out, 48000), 0, activeLen)), firstSample: out[Math.ceil(v[0].start * 48000)],
      stops, maxSampleStep: maxStep(out).step, spectralCentroidHz: spectrum(out.subarray(0, activeLen), 48000).centroidHz
    };
  }
  // Path comparison: WAV path (file * 0.75) vs oscillator fallback for the same kind
  const pathGap = {};
  for (const [kind, f] of [['tap', 'sfx_tap.wav'], ['removed', 'sfx_escape.wav'], ['blocked', 'sfx_blocked.wav'], ['breakthrough', 'sfx_breakthrough.wav'], ['won', 'sfx_won.wav']]) {
    const wavL = files[f].loudness.clipLufsUngated + db(0.75);
    pathGap[kind] = { wavPathLufs: wavL, oscPathLufs: webaudio[kind].clipLufsUngated, oscMinusWavDb: webaudio[kind].clipLufsUngated - wavL };
  }
  // Overlap / masking (spectral distribution overlap and per-band SFX-to-ambient ratio at in-game gains)
  const amb = files['ambient_calm.wav'], ambDur = amb.durationS;
  const bandPow = (fileRes, gain) => fileRes._bandEnergy.map(e => e * gain * gain / fileRes.durationS);
  const ambP = bandPow(amb, 0.25);
  const overlap = (p, q) => p.reduce((s, v, i) => s + Math.min(v, q[i]), 0);
  const pairs = [['sfx_escape.wav', 'sfx_breakthrough.wav'], ['sfx_escape.wav', 'sfx_blocked.wav'], ['sfx_escape.wav', 'sfx_tap.wav'], ['sfx_breakthrough.wav', 'sfx_blocked.wav'], ['sfx_escape.wav', 'ambient_calm.wav'], ['sfx_breakthrough.wav', 'ambient_calm.wav'], ['sfx_blocked.wav', 'ambient_calm.wav'], ['sfx_tap.wav', 'ambient_calm.wav']];
  const masking = { pairs: {}, sfxVsAmbient: {}, mixPeaks: {} };
  for (const [a, b] of pairs) masking.pairs[a + '+' + b] = { spectralOverlap: overlap(files[a].bandShare, files[b].bandShare) };
  for (const f of sfx) {
    const p = bandPow(files[f], 0.75), share = files[f].bandShare;
    const ratios = p.map((v, i) => ({ band: i, share: share[i], ratioDb: 10 * Math.log10(v / Math.max(ambP[i], 1e-30)) })).filter(r => r.share >= 0.05);
    const worst = ratios.reduce((m, r) => (r.ratioDb < m.ratioDb ? r : m), { ratioDb: Infinity });
    masking.sfxVsAmbient[f] = {
      bandsWithAtLeast5PctEnergy: ratios.map(r => `${BARK_EDGES[r.band]}-${BARK_EDGES[r.band + 1]}Hz:${r.ratioDb.toFixed(1)}dB`),
      minRatioDb: worst.ratioDb, ambientLevelDiffLufs: (files[f].loudness.clipLufsUngated + db(0.75)) - (amb.loudness.integratedLufs + db(0.25))
    };
  }
  // Worst-case mix peak of two/four overlapping WAV voices at GainNode 0.75 (+ ambient at 0.25 is <= 0.04 extra)
  const mixPeak = (list, gap) => {
    const n = Math.max(...list.map((x, i) => x.length + Math.round(i * gap * 22050))), m = new Float64Array(n);
    list.forEach((x, i) => { const o = Math.round(i * gap * 22050); for (let j = 0; j < x.length; j++) m[o + j] += 0.75 * x[j]; });
    let pk = 0; for (const v of m) pk = Math.max(pk, Math.abs(v)); return pk;
  };
  const scan = (list) => {
    let best = { peak: 0, gapMs: 0 }; for (let g = 0; g <= 150; g += 1) { const p = mixPeak(list, g / 1000); if (p > best.peak) best = { peak: p, gapMs: g }; }
    let worst100 = 0; for (let g = 100; g <= 150; g += 1) worst100 = Math.max(worst100, mixPeak(list, g / 1000));
    return { peakLinear: best.peak, peakDbfs: db(best.peak), atGapMs: best.gapMs, worstPeakDbfsForGapsAtLeast100ms: db(worst100) };
  };
  const X = f => raw[f].x;
  masking.mixPeaks = {
    'escape+escape': scan([X('sfx_escape.wav'), X('sfx_escape.wav')]),
    'escape+breakthrough': scan([X('sfx_escape.wav'), X('sfx_breakthrough.wav')]),
    'blocked+blocked': scan([X('sfx_blocked.wav'), X('sfx_blocked.wav')]),
    '4x blocked (voice cap 4)': scan([X('sfx_blocked.wav'), X('sfx_blocked.wav'), X('sfx_blocked.wav'), X('sfx_blocked.wav')]),
    '4x breakthrough (voice cap 4)': scan([X('sfx_breakthrough.wav'), X('sfx_breakthrough.wav'), X('sfx_breakthrough.wav'), X('sfx_breakthrough.wav')])
  };
  masking.timeOverlapMs = Object.fromEntries(sfx.map(f => [f, files[f].durationS * 1000]));
  masking.chimeVsEscape = { spectralCentroidChime4Hz: webaudio.chime4.spectralCentroidHz, spectralCentroidEscapeHz: files['sfx_escape.wav'].spectralCentroidHz };

  // Checks (the failing-first test for the asset fix)
  const checks = [];
  const add = (id, file, pass, detail) => checks.push({ id, file, pass, detail });
  for (const f of FILES) {
    const r = files[f], h = r.header;
    // DC limit applies to the loop only: a short decaying sine has an inherent non-zero mean (about w/(a^2+w^2) per unit
    // amplitude, integrated), which is transient energy, not a constant bias.
    const loop = !f.startsWith('sfx_');
    add('C0-format', f, h.formatTag === 1 && h.bitsPerSample === 16 && h.channels === 1 && h.sampleRate === 22050 && h.riffSizeConsistent && h.byteRateConsistent && r.peakDbfs < -0.17 && (!loop || Math.abs(r.dcOffset) < 1e-3),
      `PCM16 mono 22050, riff/byteRate consistent, peak ${r.peakDbfs.toFixed(2)} dBFS (< -0.17 = 0.98 FS clamp), DC ${r.dcOffset.toExponential(2)}${loop ? ' (limit 1e-3)' : ' (not limited, transient)'}`);
    if (f.startsWith('sfx_')) {
      add('C1-end-step', f, Math.abs(r.lastSample) <= 0.001, `last sample ${r.lastSample.toFixed(5)} (${r.lastSampleDbfs.toFixed(1)} dBFS); limit 0.001 (-60 dBFS, the game.js envelope floor)`);
      add('C2-end-click', f, r.clicks.endHfPeakDbfs <= -60, `HF(>4 kHz) peak at end ${r.clicks.endHfPeakDbfs.toFixed(1)} dBFS; limit -60`);
    } else {
      add('C3-loop-seam', f, r.loop.seamHfPeakDbfs <= -60 && Math.abs(r.loop.seamValueJump) <= 0.02, `seam HF peak ${r.loop.seamHfPeakDbfs.toFixed(1)} dBFS, value jump ${r.loop.seamValueJump.toFixed(5)}`);
      add('C4-loop-interior', f, r.loop.interiorHfPeakDbfs <= -60, `interior HF peak ${r.loop.interiorHfPeakDbfs.toFixed(1)} dBFS at ${r.loop.interiorHfAtS.toFixed(4)} s; max sample step ${r.loop.maxSampleStep.toFixed(5)} at ${r.loop.maxSampleStepAtS.toFixed(4)} s`);
    }
  }
  const failed = checks.filter(c => !c.pass);
  for (const f of FILES) delete files[f]._bandEnergy;
  const round = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? (Math.abs(v) < 1e-3 && v !== 0 ? r6(v) : r3(v)) : v)));
  const result = round({
    id: 'R002-07-SOUND', command: 'node research\\r002\\r002_07_sound.cjs ' + argv.join(' '), dir: path.relative(ROOT, DIR) || '.',
    files, kweighting: null, consistency, webaudio, pathGap, masking, checks, checksFailed: failed.length, runtimeMs: Date.now() - t0
  });
  result.kweighting = JSON.parse(JSON.stringify(kweighting)); // full precision for filter coefficients
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log('dir', result.dir);
  for (const f of FILES) {
    const r = result.files[f];
    console.log(`${f.padEnd(21)} sr=${r.header.sampleRate} bits=${r.header.bitsPerSample} ch=${r.header.channels} N=${r.header.frames} peak=${r.peakDbfs} TP~${r.truePeakDbtpApprox} rms=${r.rmsDbfs} crest=${r.crestDb} dc=${r.dcOffset} clipLUFS=${r.loudness.clipLufsUngated} Mmax=${r.loudness.momentaryMaxLufs}${r.loudness.integratedLufs !== undefined ? ' I=' + r.loudness.integratedLufs : ''} last=${r.lastSampleDbfs}dBFS hf[on/mid/end]=${r.clicks.onsetHfPeakDbfs}/${r.clicks.interiorHfPeakDbfs}@${r.clicks.interiorAtMs}ms/${r.clicks.endHfPeakDbfs} centroid=${r.spectralCentroidHz}Hz`);
  }
  console.log('loop', JSON.stringify(result.files['ambient_calm.wav'].loop));
  console.log('kweighting', JSON.stringify({ rt: result.kweighting.roundTrip48kMaxAbsCoeffError, dev: result.kweighting.response22050vs48kMaxDevDb_20Hz_10kHz, at: result.kweighting.response22050vs48kMaxDevAtHz, st48: result.kweighting.selfTest_997Hz_minus20dBFS_sine_48k_LUFS, st22: result.kweighting.selfTest_997Hz_minus20dBFS_sine_22050_LUFS }));
  console.log('consistency', JSON.stringify(result.consistency));
  console.log('pathGap', JSON.stringify(result.pathGap));
  for (const [k, v] of Object.entries(result.webaudio)) console.log('webaudio', k, JSON.stringify({ peak: v.peakDbfs, lufs: v.clipLufsUngated, first: v.firstSample, stops: v.stops.map(s => [s.gainAtStopDbfs, s.floorRelPeakDb]) }));
  console.log('masking', JSON.stringify(result.masking));
  for (const c of result.checks) console.log(c.pass ? 'PASS' : 'FAIL', c.id, c.file, c.detail);
  console.log(`checks failed: ${failed.length}/${checks.length}; wrote ${path.relative(ROOT, OUT)} in ${result.runtimeMs} ms`);
  if (CHECK && failed.length) process.exitCode = 1;
}
main();
