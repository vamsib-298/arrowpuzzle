'use strict';
const Campaign = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');
  const G = typeof module === 'undefined' ? Generator : require('./generator.js');
  const packaged = 1000;
  // Reserve a playable first lesson. Rank the rest once by amount of
  // information on screen and the longest chain of forced removals.
  const rankings = new WeakMap();
  function normalLevel(levels,index) {
    if (index === 0) return {n:4,paths:[[1,0],[14,15]],solution:[0,1],depth:1};
    if (index === 1) return levels[0];
    if (!rankings.has(levels)) {
      const cost = b => b.paths.length * 4 + b.n * 2 + (b.depth || 1) * 4 - (b.cleanupRatio || 0) * 8 +
        b.paths.reduce((sum,p) => sum + Math.max(0,p.length-2),0) * 0.25;
      const ranked = levels.map((level,i) => ({level,i,cost:cost(level)})).slice(1)
        .sort((a,b)=>a.cost-b.cost || a.i-b.i);
      rankings.set(levels,ranked);
    }
    const entry = rankings.get(levels)[index-2];
    if (entry.board) return entry.board;
    const base = entry.level;
    if (index < 20) return base;
    // Divide long paths at straight sections. Each new tail points directly
    // at its successor. Check the new exit rays for cycles.
    const paths = [];
    let budget = Math.min(12, 1 + Math.floor(index / 85));
    for (const path of base.paths) {
      let start = 0;
      for (let i=2; budget && i<=path.length-2; i++) {
        if (i-start < 2 || path[i]-path[i-1] !== path[i-1]-path[i-2]) continue;
        paths.push(path.slice(start,i));
        start = i;
        budget--;
      }
      paths.push(path.slice(start));
    }
    if (paths.length === base.paths.length) return base;
    const board = E.compile(base.n, paths);
    const plan = E.solve(board);
    if (!plan.solved || !E.verifyOrder(board,plan.order)) return base;
    return entry.board = {n:base.n,paths,solution:plan.order,depth:plan.depth};
  }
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
    const id = 'campaign:2:g2:r1:' + level(i);
    let h = 2166136261;
    for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
    const seed = h >>> 0;
    const stage = i < 1500 ? 0 : i < 2500 ? 1 : i < 5000 ? 2 : i < 10000 ? 3 : 4;
    const slot = Number((BigInt(i) - BigInt(packaged)) % 8n);
    const template = ['cascade', 'gateway', 'island', 'knot', 'cascade', 'spiral', 'knot', 'breather'][slot];
    const config = { version: 2, rules: 1, n: 16 + stage * 2, count: 30 + stage * 9 + (slot === 7 ? -4 : slot % 3),
      maxLength: 6 + Math.floor(stage/2), template, budget: 1800 };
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

  return { normalLevel, packaged, validIndex, fromLevel, level, next, describe, generate };
})();
if (typeof module !== 'undefined') module.exports = Campaign;
