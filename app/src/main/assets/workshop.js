'use strict';
const Workshop = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');
  const G = typeof module === 'undefined' ? Generator : require('./generator.js');
  const D = typeof module === 'undefined' ? (typeof PuzzleDNA !== 'undefined' ? PuzzleDNA : null) : require('./dna.js');
  const M = typeof module === 'undefined' ? (typeof Mechanics !== 'undefined' ? Mechanics : null) : require('./mechanics.js');

  const families = ['cascade', 'gateway', 'knot', 'island', 'relaxing', 'maze', 'spiral', 'symphony'];
  const shapes = G.SILHOUETTES.filter(s => s !== 'rectangle');

  function measure(board) {
    if (D) {
      const dna = D.extract(board);
      return {
        depth: dna.depth,
        opening: dna.initialLegalRatio,
        breadth: dna.unlocking.maxUnlock,
        islands: dna.endgame.components,
        edges: dna.unlocking.edges,
        bends: dna.bends.mean,
        cleanupRatio: dna.endgame.cleanupRatio,
        singletons: dna.endgame.singletons
      };
    }
    const solution = E.solve(board), count = board.arrows.length;
    const edges = board.blockers.reduce((sum, ids) => sum + ids.length, 0);
    const opening = board.blockers.filter(ids => !ids.length).length / count;
    const breadth = Math.max(...board.unlocks.map(ids => ids.length));
    const comps = E.components(board);
    return { depth: solution.depth, opening, breadth, islands: comps.length, edges };
  }

  function score(d, family, count) {
    switch (family) {
      case 'relaxing':
      case 'breather': return d.opening;
      case 'cascade': return d.depth / count;
      case 'gateway': return d.breadth / count;
      case 'knot': return d.edges / (count * count) + (1 - d.opening) * 0.5;
      case 'island': return (d.islands === count ? 0 : d.islands / count);
      case 'maze': return (d.bends || 0) * 0.5 + (1 - (d.cleanupRatio || 0)) * 0.5;
      case 'spiral': return (d.bends || 0) * 0.4 + d.depth / count;
      case 'symphony': return d.depth / count + (1 - (d.cleanupRatio || 0)) * 0.6;
      case 'masterpiece': return (d.depth / count) + (1 - d.opening) * 0.5 + (1 - (d.cleanupRatio || 0)) * 0.5;
      default: throw Error('Unknown family');
    }
  }

  // Pack consecutive segments of a serpentine walk. Every escape ray can
  // encounter only later segments, so reverse insertion order is a witness.
  function layout(seed, { width, height, count, mask = 'rectangle', maxLength = 6 }) {
    if (![width, height, count, maxLength].every(Number.isSafeInteger) || width < 2 || height < 2 ||
       width > 48 || height > 48 || count < 1 || count > 1152 || maxLength < 2 || maxLength > 2304) {
      throw RangeError('Invalid layout configuration');
    }
    const n = Math.max(width, height), rnd = G.random(seed), runs = [];
    const allowedSet = new Set(G.maskCells(width, height, mask));
    let run = [];
    for (let y = 0; y < height; y++) for (let col = 0; col < width; col++) {
      const x = y % 2 ? width - 1 - col : col;
      const cell = y * n + x;
      if (allowedSet.has(cell)) run.push(cell);
      else if (run.length) { runs.push(run); run = []; }
    }
    if (run.length) runs.push(run);
    let capacity = runs.reduce((v, r) => v + Math.floor(r.length / 2), 0);
    if (capacity < count) return null;
    const paths = [], flip = rnd(2), rotate = rnd(4);
    function orient(c) {
      let x = c % n, y = Math.floor(c / n); if (flip) x = n - 1 - x;
      for (let i = 0; i < rotate; i++) [x, y] = [n - 1 - y, x];
      return y * n + x;
    }
    for (const cells of runs) {
      capacity -= Math.floor(cells.length / 2);
      const remaining = count - paths.length;
      const need = Math.max(0, remaining - capacity);
      const limit = Math.min(remaining, Math.floor(cells.length / 2));
      const take = need + rnd(limit - need + 1);
      let at = 0;
      for (let i = 0; i < take; i++) {
        const spare = cells.length - at - 2 * (take - i);
        at += rnd(1 + Math.min(3, spare));
        const available = cells.length - at - 2 * (take - i - 1);
        const len = 2 + rnd(Math.min(maxLength, available) - 1);
        paths.push(cells.slice(at, at + len).map(orient));
        at += len;
      }
    }
    return E.compile(n, paths);
  }

  function valid(board) {
    if (!board) return false;
    const plan = E.solve(board);
    return plan.solved && E.verifyOrder(board, plan.order);
  }

  /** Bounded mutation operator: removes 1-2 low-coupling arrows and inserts coupled replacements. */
  function mutate(board, seed) {
    const rnd = G.random(seed), n = board.n, count = board.arrows.length;
    if (count < 4) return null;
    // Identify weakest arrows (zero blockers AND zero unlocks = singletons, or low degree)
    const ranked = board.arrows.map((_, id) => ({
      id,
      degree: board.blockers[id].length + board.unlocks[id].length
    })).sort((a, b) => a.degree - b.degree);
    const dropCount = Math.min(2, Math.max(1, ranked.filter(r => r.degree === 0).length));
    const dropIds = new Set(ranked.slice(0, dropCount).map(r => r.id));

    // Preserve remaining arrows in topological reverse removal order so new arrows go in front!
    const sol = E.solve(board);
    if (!sol.solved) return null;
    const kept = sol.order.filter(id => !dropIds.has(id)).reverse().map(id => board.arrows[id].slice());
    const occupied = new Uint8Array(n * n);
    for (const p of kept) for (const c of p) occupied[c] = 1;

    // Collect cells along existing arrows' exit rays so replacements actually couple into the DAG!
    const rayCells = [];
    for (const p of kept) {
      for (const c of E.ray(n, p)) if (!occupied[c]) rayCells.push(c);
    }

    for (let added = 0; added < dropCount; added++) {
      let placed = null;
      for (let attempt = 0; attempt < 90 && !placed; attempt++) {
        const start = rayCells.length ? rayCells[rnd(rayCells.length)] : rnd(n * n);
        if (occupied[start]) continue;
        const cells = [start], set = new Set(cells);
        const len = 2 + rnd(4);
        let dir = rnd(4);
        while (cells.length < len) {
          if (cells.length % 2 === 0) dir = (dir + 1 + 2 * rnd(2)) % 4;
          const last = cells[cells.length - 1];
          const x = last % n + E.directions[dir][0], y = Math.floor(last / n) + E.directions[dir][1];
          if (!E.inGrid(n, x, y)) break;
          const c = y * n + x;
          if (occupied[c] || set.has(c)) break;
          cells.push(c); set.add(c);
        }
        if (cells.length < 2) continue;
        if (!E.ray(n, cells).some(c => occupied[c] || set.has(c))) placed = cells;
        else {
          const rev = cells.slice().reverse();
          if (!E.ray(n, rev).some(c => occupied[c] || set.has(c))) placed = rev;
        }
      }
      if (!placed) return null;
      kept.push(placed);
      for (const c of placed) occupied[c] = 1;
    }
    const candidate = E.compile(n, kept);
    return valid(candidate) ? candidate : null;
  }

  function choose(seed, tier, family, backup, limit = 6) {
    if (!Number.isInteger(limit) || limit < 0 || limit > 24) throw RangeError('Invalid candidate budget');
    const n = 6 + tier, target = 5 + 2 * tier;
    let board = null, best = -Infinity, examined = 0;
    const signatures = new Set();
    const template = family === 'relaxing' ? 'breather' : family;

    for (let i = 0; i < limit; i++) {
      const s = (seed + Math.imul(i, 2654435761)) >>> 0;
      const candidate = G.generateBoard(s, { width: n, height: n, count: target, maxLength: 3 + tier, template, budget: 360 }) || G.generate(s, tier);
      if (!candidate) continue;
      const d = measure(candidate), sig = JSON.stringify([d.depth, d.edges, d.islands]);
      if (signatures.has(sig)) continue;
      signatures.add(sig);
      examined++;
      const quality = D ? D.scoreQuality(candidate, family).quality : score(d, family, candidate.arrows.length);
      if (quality > best) { board = candidate; best = quality; }
    }
    // Bounded mutation polish on the best candidate
    if (board && D) {
      const m = mutate(board, (seed ^ 0x9e3779b9) >>> 0);
      if (m) {
        const mq = D.scoreQuality(m, family).quality;
        if (mq > best) { board = m; best = mq; }
      }
    }
    if (valid(board)) return { board, source: 'generated', score: best, examined };
    if (!valid(backup)) throw Error('No certified fallback');
    return { board: backup, source: 'packaged', score: D ? D.scoreQuality(backup, family).quality : score(measure(backup), family, backup.arrows.length), examined };
  }

  function silhouette(seed, shapeName, count, tier = 2) {
    const n = Math.max(8, 7 + tier);
    const mask = shapes.includes(shapeName) ? shapeName : 'diamond';
    const cand = G.generateBoard(seed, { width: n, height: n, count, mask, maxLength: 4 + tier, template: 'cascade', budget: 480 });
    if (valid(cand)) return cand;
    return layout(seed, { width: n, height: n, count: Math.min(count, 8), mask });
  }

  function decode(text) {
    if (typeof text !== 'string' || text.length > 262144) throw Error('Use a puzzle under 256 KiB');
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.paths)) throw Error('Expected paths array');
    if (data.name !== undefined && (typeof data.name !== 'string' || data.name.length > 64)) {
      throw Error('Use a name up to 64 characters');
    }
    if (data.rules === 2) {
      if (!M) throw Error('Advanced rules engine unavailable');
      const puzzle = M.compile(data);
      const sol = M.solveAStar(puzzle, 50000);
      if (sol.status !== 'solved') throw Error('Advanced puzzle has no verified solution');
      return { ...data, rules: 2, name: data.name || 'Advanced puzzle', solution: sol.actions };
    }
    if (data.rules !== 1 || !Object.keys(data).every(k => ['rules', 'n', 'paths', 'name'].includes(k))) {
      throw Error('Expected rules (1 or 2), n and paths');
    }
    const board = E.compile(data.n, data.paths);
    if (!valid(board)) throw Error('Puzzle has no complete solution');
    return { name: data.name || 'My puzzle', n: board.n, paths: board.arrows, rules: 1 };
  }

  const MAX_PREFETCH = 3;
  const prefetchCache = new Map();
  let worker = null, seqReq = 0, activeReqId = 0, consecutiveFailures = 0;
  const inflight = new Map();

  function ensureWorker() {
    if (worker || typeof Worker === 'undefined') return worker;
    try {
      worker = new Worker('worker.js');
      const owner = worker;
      worker.onmessage = e => {
        const msg = e.data;
        if (!msg || !inflight.has(msg.requestId)) return;
        const entry = inflight.get(msg.requestId);
        inflight.delete(msg.requestId);
        clearTimeout(entry.timer);
        if (msg.status === 'ok' && msg.paths) {
          let board;
          try {
            board = E.compile(msg.n, msg.paths);
            if (!E.verifyOrder(board, msg.solution)) throw Error('Invalid worker witness');
          } catch (error) {
            consecutiveFailures++;
            entry.resolve({ requestId: msg.requestId, status: 'invalid', error: error.message, board: null });
            return;
          }
          consecutiveFailures = 0;
          const payload = { ...msg, board, stale: msg.requestId < activeReqId };
          if (prefetchCache.size >= MAX_PREFETCH) prefetchCache.delete(prefetchCache.keys().next().value);
          prefetchCache.set(entry.cacheKey, payload);
          entry.resolve(payload);
        } else {
          if (msg.status !== 'cancelled') consecutiveFailures++;
          entry.resolve({ ...msg, board: null, stale: msg.requestId < activeReqId });
        }
      };
      worker.onerror = e => {
        if (worker !== owner) return;
        for (const [id, entry] of inflight) {
          if (entry.worker !== owner) continue;
          clearTimeout(entry.timer);
          inflight.delete(id);
          consecutiveFailures++;
          entry.resolve({ requestId: id, status: 'error', error: e.message, board: null });
        }
        worker.terminate();
        worker = null;
      };
    } catch (error) {
      console.warn('Generation worker unavailable:', error.message);
      worker = null;
    }
    return worker;
  }

  function requestAsync(seed, config = {}, { timeoutMs = 2500, isActive = true, signal } = {}) {
    const reqId = ++seqReq;
    if (signal?.aborted) return Promise.resolve({ requestId: reqId, status: 'cancelled', board: null, stale: true });
    if (isActive) activeReqId = reqId;
    const key = G.cacheKey(seed, config);
    if (prefetchCache.has(key)) {
      return Promise.resolve({ ...prefetchCache.get(key), requestId: reqId, fromCache: true, stale: reqId < activeReqId });
    }
    const request = runRequest(reqId, seed, config, key, timeoutMs);
    if (!signal) return request;
    const cancel = () => cancelAsync(reqId);
    signal.addEventListener('abort', cancel, { once: true });
    return request.finally(() => signal.removeEventListener('abort', cancel));
  }

  function runRequest(reqId, seed, config, key, timeoutMs) {
    const w = ensureWorker();
    if (!w) {
      return new Promise(resolve => {
        const timer = setTimeout(() => {
          inflight.delete(reqId);
          try {
            const b = G.generateBoard(seed, config);
            if (!b) { consecutiveFailures++; resolve({ requestId: reqId, status: 'exhausted', board: null, stale: reqId < activeReqId }); return; }
            const sol = E.solve(b);
            if (!sol.solved || !E.verifyOrder(b, sol.order)) { consecutiveFailures++; resolve({ requestId: reqId, status: 'invalid', board: null, stale: reqId < activeReqId }); return; }
            consecutiveFailures = 0;
            const out = { requestId: reqId, status: 'ok', seed, n: b.n, board: b, paths: b.arrows, solution: sol.order, stale: reqId < activeReqId };
            if (prefetchCache.size >= MAX_PREFETCH) prefetchCache.delete(prefetchCache.keys().next().value);
            prefetchCache.set(key, out);
            resolve(out);
          } catch (err) {
            consecutiveFailures++;
            resolve({ requestId: reqId, status: 'error', error: err.message, board: null, stale: reqId < activeReqId });
          }
        }, 0);
        inflight.set(reqId, { resolve, timer, cacheKey: key, worker: w });
      });
    }
    return new Promise(resolve => {
      const timer = setTimeout(() => {
        if (!inflight.has(reqId)) return;
        consecutiveFailures++;
        cancelAsync(reqId, 'timeout');
      }, timeoutMs);
      inflight.set(reqId, { resolve, timer, cacheKey: key });
      w.postMessage({ type: 'generate', requestId: reqId, seed, config, timeoutMs });
    });
  }

  function cancelAsync(reqId, status = 'cancelled') {
    if (inflight.has(reqId)) {
      const entry = inflight.get(reqId);
      clearTimeout(entry.timer);
      inflight.delete(reqId);
      // An occupied worker cannot read a cancel message until its synchronous search ends.
      if (worker && !inflight.size) { worker.terminate(); worker = null; }
      entry.resolve({ requestId: reqId, status, board: null, stale: true });
    }
  }

  /** Expert mode selector: scales up to 24x24 grids enforcing deep chain complexity & low opening freedom. */
  function chooseExpert(seed, levelIdx, backup) {
    const n = Math.min(24, 12 + levelIdx * 2);
    const count = Math.min(96, 22 + levelIdx * 8);
    let bestBoard = null, bestScore = -1, examined = 0;
    for (let i = 0; i < 10; i++) {
      const s = (seed + Math.imul(i + 1, 2246822519)) >>> 0;
      const cand = G.generateBoard(s, { width: n, height: n, count, maxLength: 6, template: i % 2 ? 'knot' : 'cascade', budget: Math.max(700, count * 26) });
      if (!cand || !valid(cand)) continue;
      const dna = D ? D.extract(cand) : { depth: E.solve(cand).depth, initialLegalRatio: 0.4, endgame: { cleanupRatio: 0.3, singletons: 2 } };
      examined++;
      const depthBonus = dna.depth >= 6 ? 1.5 : 0;
      const tightBonus = dna.initialLegalRatio <= 0.35 ? 1.2 : 0;
      const sc = dna.depth * 0.25 + (1 - dna.initialLegalRatio) * 2.0 + (1 - dna.endgame.cleanupRatio) * 1.5 + depthBonus + tightBonus;
      if (sc > bestScore) { bestScore = sc; bestBoard = cand; }
    }
    if (bestBoard) {
      const m = mutate(bestBoard, (seed ^ 0x517cc1b7) >>> 0);
      if (m && valid(m) && E.solve(m).depth >= E.solve(bestBoard).depth) bestBoard = m;
      return { board: bestBoard, source: 'expert', score: bestScore, examined };
    }
    return { board: backup, source: 'packaged', score: 0, examined };
  }

  /** Topology-preserving spacer expansion (A003-02.05): inserts an extra empty row/column while stretching orthogonal segments cleanly. */
  function expandBoard(board, targetN = board.n + 1) {
    let cur = board;
    while (cur && cur.n < targetN && cur.n < 48) {
      const n = cur.n;
      const mid = Math.floor(n / 2);
      const nextN = n + 1;
      const remapPath = p => {
        const out = [];
        for (let i = 0; i < p.length; i++) {
          const x = p[i] % n, y = Math.floor(p[i] / n);
          const nx = x >= mid ? x + 1 : x;
          const ny = y >= mid ? y + 1 : y;
          const mapped = ny * nextN + nx;
          if (out.length) {
            const prev = out[out.length - 1];
            const px = prev % nextN, py = Math.floor(prev / nextN);
            if (Math.abs(nx - px) + Math.abs(ny - py) === 2) {
              const bridgeX = Math.round((nx + px) / 2);
              const bridgeY = Math.round((ny + py) / 2);
              out.push(bridgeY * nextN + bridgeX);
            }
          }
          out.push(mapped);
        }
        return out;
      };
      try {
        const nextBoard = E.compile(nextN, cur.arrows.map(remapPath));
        if (!valid(nextBoard)) break;
        cur = nextBoard;
      } catch {
        break;
      }
    }
    return cur;
  }

  /** Layout optimizer (A003-02.05): selects spacing-friendly D4 orientation or topology-preserving spacer expansion when cramped. */
  function optimizeLayout(board, { targetN = board.n, maxClutter = 0.71, viewportWidthPx = 390 } = {}) {
    let cur = board.n < targetN ? expandBoard(board, targetN) : board;
    if (D) {
      let diag = D.diagnoseUsability(cur, viewportWidthPx);
      while ((diag.clutterScore > maxClutter || diag.device.requiresZoom) && cur.n < Math.min(12, board.n + 2)) {
        const expanded = expandBoard(cur, cur.n + 1);
        if (!expanded || expanded.n === cur.n) break;
        cur = expanded;
        diag = D.diagnoseUsability(cur, viewportWidthPx);
      }
    }
    return cur;
  }

  return {
    layout, measure, score, mutate, expandBoard, optimizeLayout, choose, chooseExpert, silhouette, valid, decode, families, shapes,
    background: { requestAsync, cancelAsync, stats: () => ({ queued: inflight.size, cached: prefetchCache.size, activeReqId, consecutiveFailures }) }
  };
})();
if (typeof module !== 'undefined') module.exports = Workshop;
