'use strict';

const Celebration = (() => {
  // Sweep a narrow band of air down in pitch as the arrow recedes.
  const air = new WeakMap();
  function swoosh(ctx, output, combo, done) {
    if (!air.has(ctx)) {
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
      air.set(ctx, buffer);
    }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = air.get(ctx);
    const t = ctx.currentTime;
    filter.type = 'bandpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(1650 + (combo % 4) * 70, t + 0.05);
    filter.frequency.exponentialRampToValueAtTime(380, t + 0.23);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.19, t + 0.045);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.235);
    source.connect(filter).connect(gain).connect(output);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); done?.(); };
    source.start(t);
  }

  function chime(ctx, output) {
    const notes = [69, 73, 76, 81];
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
    const start = ctx.currentTime + 0.008;
    oscillator.type = 'sine';
    envelope.gain.setValueAtTime(0.0001, ctx.currentTime);
    notes.forEach((midi, i) => {
      const at = start + i * 0.119;
      const release = i === notes.length - 1 ? 0.32 : 0.112;
      oscillator.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), at);
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(0.055, at + 0.018);
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + release);
    });
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(start);
    oscillator.stop(start + (notes.length - 1) * 0.119 + 0.34);
    return () => {
      const now = ctx.currentTime;
      if (envelope.gain.cancelAndHoldAtTime) envelope.gain.cancelAndHoldAtTime(now);
      else envelope.gain.cancelScheduledValues(now);
      envelope.gain.linearRampToValueAtTime(0,now+0.025);
      try { oscillator.stop(now+0.03); } catch {}
    };
  }

  function burst(host) {
    const layer = document.createElement('div');
    layer.className = 'confetti finale';
    layer.setAttribute('aria-hidden', 'true');
    const count = 38;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      const side = i % 2 ? 1 : -1;
      piece.style.setProperty('--start', '50%');
      piece.style.setProperty('--dx', side * (12 + (i * 37 % 150)) + 'px');
      piece.style.setProperty('--lift', -(8 + (i * 19 % 32)) + 'px');
      piece.style.setProperty('--fall', (78 + i * 17 % 84) + 'px');
      piece.style.setProperty('--spin', side * (60 + i * 43 % 310) + 'deg');
      piece.style.setProperty('--delay', (i * 19 % 110) + 'ms');
      layer.append(piece);
    }
    host.append(layer);
    const timer = setTimeout(() => layer.remove(), 1450);
    return () => { clearTimeout(timer); layer.remove(); };
  }
  return {swoosh, chime, burst};
})();
if (typeof module !== 'undefined') module.exports = Celebration;
