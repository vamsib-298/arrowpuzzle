'use strict';
const Campaign = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');
  const G = typeof module === 'undefined' ? Generator : require('./generator.js');
  const packaged = 1000;
  const maxSafe = BigInt(Number.MAX_SAFE_INTEGER);

  function validIndex(i) {
    return typeof i === 'number' ? Number.isSafeInteger(i) && i >= 0
      : typeof i === 'string' && /^[1-9]\d*$/.test(i) && BigInt(i) > maxSafe;
  }
  function stored(i) { return i <= maxSafe ? Number(i) : String(i); }
  function fromLevel(text) {
    if (typeof text !== 'string' || !/^0*[1-9]\d*$/.test(text)) throw RangeError('Enter a whole puzzle number, starting at 1.');
    return stored(BigInt(text) - 1n);
  }
  function level(i) { return String(BigInt(i) + 1n); }
  function next(i) { return stored(BigInt(i) + 1n); }

  function describe(i) {
    if (!validIndex(i) || i < packaged) throw RangeError('Expected a generated campaign index');
    const id = 'campaign:1:g2:r1:' + level(i);
    let h = 2166136261;
    for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
    const seed = h >>> 0;
    const stage = i < 2000 ? 0 : i < 10000 ? 1 : 2;
    const slot = Number((BigInt(i) - BigInt(packaged)) % 8n);
    const template = ['cascade', 'gateway', 'island', 'knot', 'cascade', 'spiral', 'knot', 'breather'][slot];
    const config = { version: 2, rules: 1, n: 15, count: slot === 7 ? 20 : 22 + stage * 2,
      maxLength: 5, template, budget: 600 };
    return { id, seed, config, fallbackIndex: packaged - 16 + seed % 16 };
  }

  function generate(spec, levels) {
    const b = G.generateBoard(spec.seed, spec.config);
    if (b) {
      const plan = E.solve(b);
      if (plan.solved && E.verifyOrder(b, plan.order)) return { board: b, source: 'generated' };
    }
    const backup = levels[spec.fallbackIndex];
    const board = E.compile(backup.n, backup.paths);
    if (!E.verifyOrder(board, backup.solution)) throw Error('Invalid campaign fallback: ' + backup.id);
    return { board, source: 'packaged' };
  }

  return { packaged, validIndex, fromLevel, level, next, describe, generate };
})();
if (typeof module !== 'undefined') module.exports = Campaign;
