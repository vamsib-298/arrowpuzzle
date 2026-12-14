'use strict';

// Quarter steps are based on committed removals, including every member of a linked group.
const Celebration = (() => {
  const scores = [
    [72, 76],
    [72, 76, 79],
    [76, 79, 81, 84],
    [72, 76, 79, 84, 88]
  ];
  function quarter(live) {
    if (!live.length) return 0;
    return Math.floor(4 * (live.length - live.filter(Boolean).length) / live.length);
  }

  // Original pentatonic motifs share a root and resolve higher as the board clears.
  // One oscillator carries the phrase, giving even the final flourish a fixed voice budget.
  function chime(ctx, output, step) {
    const notes = scores[step - 1];
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
    const start = ctx.currentTime + 0.008;
    oscillator.type = 'sine';
    envelope.gain.setValueAtTime(0.0001, ctx.currentTime);
    notes.forEach((midi, i) => {
      const at = start + i * 0.119;
      const release = i === notes.length - 1 ? 0.32 : 0.112;
      oscillator.frequency.setValueAtTime(440 * 2 ** ((midi - 74) / 12), at);
      envelope.gain.setValueAtTime(0.0001, at);
      envelope.gain.exponentialRampToValueAtTime(0.074, at + 0.018);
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

  function burst(host, step) {
    const layer = document.createElement('div');
    layer.className = 'confetti' + (step === 4 ? ' finale' : '');
    layer.setAttribute('aria-hidden', 'true');
    const count = step === 4 ? 38 : 7 + step * 3;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      const side = i % 2 ? 1 : -1;
      piece.style.setProperty('--start', (step === 4 ? 50 : step * 25) + '%');
      piece.style.setProperty('--dx', side * (12 + (i * 37 % (step === 4 ? 150 : 55))) + 'px');
      piece.style.setProperty('--lift', -(8 + (i * 19 % 32)) + 'px');
      piece.style.setProperty('--fall', (step === 4 ? 78 + i * 17 % 84 : 20 + i * 11 % 23) + 'px');
      piece.style.setProperty('--spin', side * (60 + i * 43 % 310) + 'deg');
      piece.style.setProperty('--delay', (i * 19 % 110) + 'ms');
      layer.append(piece);
    }
    host.append(layer);
    const timer = setTimeout(() => layer.remove(), 1450);
    return () => { clearTimeout(timer); layer.remove(); };
  }
  return {quarter, chime, burst};
})();
if (typeof module !== 'undefined') module.exports = Celebration;
