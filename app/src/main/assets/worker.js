'use strict';
/* Background level generation & certification Web Worker for Arrow Atlas. */
if (typeof importScripts === 'function') {
  importScripts('engine.js', 'generator.js', 'dna.js', 'workshop.js');
}

const cancelledIds = new Set();

function handleWorkerMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'cancel') {
    if (msg.requestId !== undefined) cancelledIds.add(msg.requestId);
    return;
  }
  if (msg.type === 'generate') {
    const id = msg.requestId;
    if (cancelledIds.has(id)) {
      cancelledIds.delete(id);
      if (typeof postMessage === 'function') postMessage({ requestId: id, status: 'cancelled' });
      return;
    }
    const t0 = performance.now();
    const timeoutMs = Number.isFinite(msg.timeoutMs) ? msg.timeoutMs : 2500;
    try {
      const cfg = { ...(msg.config || {}), rules: msg.rules || 1, version: msg.version || 2 };
      const b = Generator.generateBoard(msg.seed, cfg);
      const elapsed = performance.now() - t0;
      if (cancelledIds.has(id) || elapsed > timeoutMs) {
        cancelledIds.delete(id);
        if (typeof postMessage === 'function') postMessage({ requestId: id, status: elapsed > timeoutMs ? 'timeout' : 'cancelled', elapsedMs: elapsed });
        return;
      }
      if (!b) {
        if (typeof postMessage === 'function') postMessage({ requestId: id, status: 'exhausted', elapsedMs: elapsed });
        return;
      }
      const sol = Engine.solve(b);
      if (!sol.solved || !Engine.verifyOrder(b, sol.order)) {
        if (typeof postMessage === 'function') postMessage({ requestId: id, status: 'invalid', elapsedMs: elapsed });
        return;
      }
      const dna = typeof PuzzleDNA !== 'undefined' ? PuzzleDNA.extract(b) : null;
      const pers = typeof PuzzleDNA !== 'undefined' ? PuzzleDNA.classify(b, dna) : null;
      if (typeof postMessage === 'function') {
        postMessage({
          requestId: id,
          status: 'ok',
          seed: msg.seed,
          version: cfg.version,
          rules: cfg.rules,
          n: b.n,
          paths: b.arrows.map(a => a.slice()),
          solution: sol.order,
          dna,
          personality: pers,
          elapsedMs: Number(elapsed.toFixed(3))
        });
      }
    } catch (e) {
      if (typeof postMessage === 'function') postMessage({ requestId: id, status: 'error', error: e.message });
    }
  }
}

if (typeof self !== 'undefined' && typeof postMessage === 'function') {
  self.onmessage = e => handleWorkerMessage(e.data);
}
if (typeof module !== 'undefined') module.exports = { handleWorkerMessage };
