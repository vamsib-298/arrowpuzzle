'use strict';
const Studio = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');
  const G = typeof module === 'undefined' ? Generator : require('./generator.js');
  const D = typeof module === 'undefined' ? PuzzleDNA : require('./dna.js');
  const W = typeof module === 'undefined' ? Workshop : require('./workshop.js');
  const M = typeof module === 'undefined' ? Mechanics : require('./mechanics.js');

  /** Curated Adventure Chapters introducing Classic and Rules v2 mechanics step by step. */
  const ADVENTURE_CHAPTERS = [
    {
      id: 'ch1',
      title: 'Chapter 1 · Foundations',
      subtitle: 'Master straight exits, bends, and dependency chains.',
      rules: 1,
      levels: [
        { name: 'Ch 1-1 · First Opening', rules: 1, n: 5, paths: [[12, 7], [10, 11], [16, 21, 22], [4, 3]] },
        { name: 'Ch 1-2 · Corner Chain', rules: 1, n: 6, paths: [[7, 8, 2], [14, 15, 9], [20, 21, 15], [30, 31]].map((p, i) => i === 2 ? [19, 20, 26] : p) }
      ]
    },
    {
      id: 'ch2',
      title: 'Chapter 2 · Locks & Keys',
      subtitle: 'Locked arrows require their key arrow to escape first.',
      rules: 2,
      levels: [
        { name: 'Ch 2-1 · Brass Lock', rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], locks: [[1, 2]] },
        { name: 'Ch 2-2 · Double Key', rules: 2, n: 6, paths: [[6, 7], [13, 14, 8], [26, 20], [33, 34]], locks: [[0, 2], [2, 3]] }
      ]
    },
    {
      id: 'ch3',
      title: 'Chapter 3 · Linked Pairs',
      subtitle: 'Linked arrows exit together only when every member is clear.',
      rules: 2,
      levels: [
        { name: 'Ch 3-1 · Twin Escapes', rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], links: [[0, 2]] },
        { name: 'Ch 3-2 · Synchronized Trio', rules: 2, n: 6, paths: [[0, 1], [12, 6], [24, 25], [31, 32]], links: [[0, 2]], locks: [[1, 3]] }
      ]
    },
    {
      id: 'ch4',
      title: 'Chapter 4 · Rotations & Reversals',
      subtitle: 'Turn heads 90° clockwise or flip tail-to-head to uncover exits.',
      rules: 2,
      levels: [
        { name: 'Ch 4-1 · Quarter Turn', rules: 2, n: 5, paths: [[10, 11], [12, 7], [23, 24]], rotating: [0], locks: [[1, 0]] },
        { name: 'Ch 4-2 · Two-Way Flip', rules: 2, n: 5, paths: [[11, 12], [14, 9], [20, 21]], reversible: [0], locks: [[1, 0]] }
      ]
    },
    {
      id: 'ch5',
      title: 'Chapter 5 · Portals & Gates',
      subtitle: 'Exit rays warp through portals and stop at closed gates.',
      rules: 2,
      levels: [
        { name: 'Ch 5-1 · Warp Gate', rules: 2, n: 5, paths: [[10, 11], [23, 24]], portals: [[12, 22]] },
        { name: 'Ch 5-2 · Shielded Exit', rules: 2, n: 5, paths: [[10, 11], [23, 24]], gates: [[12, 1]] }
      ]
    },
    {
      id: 'ch6',
      title: 'Chapter 6 · Grand Synthesis',
      subtitle: 'Combine locks, links, rotations, reversals, portals, and gates.',
      rules: 2,
      levels: [
        { name: 'Ch 6-1 · Clockwork Vault', rules: 2, n: 6, paths: [[6, 7], [14, 8], [26, 27], [30, 31]], rotating: [0], reversible: [2], locks: [[1, 0]], gates: [[28, 1]] }
      ]
    }
  ];

  // Fix Ch 1-2 geometry dynamically to ensure 100% valid certified Classic layout
  ADVENTURE_CHAPTERS[0].levels[1] = (() => {
    const b = G.generateBoard(9102, { width: 6, height: 6, count: 6, template: 'cascade', maxLength: 4 });
    return { name: 'Ch 1-2 · Corner Chain', rules: 1, n: b.n, paths: b.arrows };
  })();

  function canonicalHash(boardOrSpec, state) {
    const payload = JSON.stringify({
      live: state.live,
      lives: state.lives,
      paused: Boolean(state.paused),
      rot: state.rot || null,
      rev: state.rev || null,
      mode: state.mode || 'classic'
    });
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'st-' + (h >>> 0).toString(16).padStart(8, '0');
  }

  function diffReplays(boardOrSpec, commandsA, commandsB) {
    const isAdv = boardOrSpec.rules === 2;
    const compiled = isAdv ? M.compile(boardOrSpec) : E.compile(boardOrSpec.n, boardOrSpec.paths || boardOrSpec.arrows);
    const traceA = replayTrace(boardOrSpec, commandsA || []);
    const traceB = replayTrace(boardOrSpec, commandsB || []);
    const sA = traceA.steps, sB = traceB.steps;
    const maxLen = Math.max(sA.length, sB.length);
    let firstDivergenceStep = -1;
    let reason = 'Identical replay outcomes';
    let changedArrows = [];
    for (let i = 0; i < maxLen; i++) {
      const a = sA[i], b = sB[i];
      if (!a || !b || a.event !== b.event || a.livesAfter !== b.livesAfter || a.remaining !== b.remaining || a.blocker !== b.blocker || a.cmd?.type !== b.cmd?.type || a.cmd?.id !== b.cmd?.id) {
        firstDivergenceStep = i + 1;
        reason = !a ? 'Replay B has extra command at step ' + firstDivergenceStep
          : !b ? 'Replay A has extra command at step ' + firstDivergenceStep
          : `Step ${firstDivergenceStep} diverged: expected (${a.cmd?.type}:${a.cmd?.id} -> ${a.event}, lives=${a.livesAfter}, rem=${a.remaining}) vs actual (${b.cmd?.type}:${b.cmd?.id} -> ${b.event}, lives=${b.livesAfter}, rem=${b.remaining})`;
        if (a?.cmd?.id >= 0) changedArrows.push(a.cmd.id);
        if (b?.cmd?.id >= 0 && !changedArrows.includes(b.cmd.id)) changedArrows.push(b.cmd.id);
        break;
      }
    }
    const finalHashA = canonicalHash(boardOrSpec, traceA.finalState);
    const finalHashB = canonicalHash(boardOrSpec, traceB.finalState);
    if (firstDivergenceStep === -1 && finalHashA !== finalHashB) {
      firstDivergenceStep = maxLen;
      reason = 'Final canonical state hash mismatch: ' + finalHashA + ' vs ' + finalHashB;
    }
    const blockerNeighborhood = isAdv ? [] : changedArrows.map(id => ({
      arrow: id,
      blockedBy: compiled.blockers[id] || [],
      unlocks: compiled.unlocks[id] || []
    }));
    const minimalRepro = firstDivergenceStep > 0 ? {
      n: boardOrSpec.n,
      rules: isAdv ? 2 : 1,
      paths: boardOrSpec.paths || boardOrSpec.arrows,
      prefixA: (commandsA || []).slice(0, firstDivergenceStep),
      prefixB: (commandsB || []).slice(0, firstDivergenceStep)
    } : null;
    return {
      identical: firstDivergenceStep === -1,
      firstDivergenceStep,
      reason,
      changedArrows,
      finalHashA,
      finalHashB,
      blockerNeighborhood,
      minimalRepro
    };
  }

  function replayTrace(boardOrSpec, commands) {
    const isAdv = boardOrSpec.rules === 2;
    const compiled = isAdv ? M.compile(boardOrSpec) : E.compile(boardOrSpec.n, boardOrSpec.paths || boardOrSpec.arrows);
    const session = isAdv ? M.createSession(compiled) : null;
    let state = isAdv ? session.getState() : E.initial(compiled, 'classic');
    const log = [];
    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      const beforeLives = state.lives;
      const r = isAdv ? session.dispatch(cmd) : E.dispatch(compiled, state, cmd);
      state = r.state;
      const invErrors = isAdv ? [] : E.checkInvariants(compiled, state);
      log.push({
        step: i + 1,
        cmd,
        event: r.event,
        blocker: r.blocker ?? -1,
        livesBefore: beforeLives,
        livesAfter: state.lives,
        serial: state.serial,
        remaining: state.live.filter(Boolean).length,
        invariantsOk: invErrors.length === 0,
        invErrors
      });
    }
    return { valid: log.every(x => x.invariantsOk), finalState: state, steps: log };
  }

  function inspectBoard(board) {
    const sol = E.solve(board);
    const scc = E.scc(board).filter(g => g.length > 1);
    const dna = D.extract(board);
    const pers = D.classify(board, dna);
    const pacing = D.analyzePacing(board);
    const legalNow = board.arrows.map((_, id) => id).filter(id => board.blockers[id].length === 0);
    const critical = board.arrows
      .map((_, id) => ({ id, unlocks: board.unlocks[id].length }))
      .filter(x => x.unlocks > 0)
      .sort((a, b) => b.unlocks - a.unlocks);
    return {
      n: board.n,
      count: board.arrows.length,
      solved: sol.solved,
      solution: sol.order,
      cycles: scc,
      edges: board.blockers.map((bs, id) => ({ arrow: id, blockedBy: bs, unlocks: board.unlocks[id] })),
      legalNow,
      critical,
      dna,
      personality: pers,
      pacing
    };
  }

  function runBatchLab({ seed = 100, width = 10, height = 10, count = 13, template = 'cascade', mask = 'rectangle', batch = 12 }) {
    const accepted = [], rejected = [];
    const seen = new Set();
    for (let i = 0; i < batch; i++) {
      const s = seed + i;
      const trace = {};
      const b = G.generateBoard(s, { width, height, count, template, mask }, trace);
      if (!b) {
        rejected.push({ seed: s, reason: trace.reason || 'budget_exhausted', placed: trace.placed });
        continue;
      }
      const q = D.scoreQuality(b, template, seen);
      seen.add(q.dna.structuralSignature);
      accepted.push({ seed: s, board: b, quality: Number(q.quality.toFixed(3)), personality: q.personality.primary, depth: q.dna.depth, cleanupRatio: Number(q.dna.endgame.cleanupRatio.toFixed(2)), pacing: Number(q.pacing.pacingScore.toFixed(2)) });
    }
    accepted.sort((a, b) => b.quality - a.quality);
    return { accepted, rejected, uniqueStructures: seen.size };
  }

  return { ADVENTURE_CHAPTERS, canonicalHash, diffReplays, replayTrace, inspectBoard, runBatchLab };
})();
if (typeof module !== 'undefined') module.exports = Studio;
