'use strict';
const PuzzleDNA = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');

  function classifyArrowShape(path, n) {
    let bends = 0, dirChanges = [];
    for (let i = 2; i < path.length; i++) {
      const d1x = (path[i - 1] % n) - (path[i - 2] % n);
      const d1y = Math.floor(path[i - 1] / n) - Math.floor(path[i - 2] / n);
      const d2x = (path[i] % n) - (path[i - 1] % n);
      const d2y = Math.floor(path[i] / n) - Math.floor(path[i - 1] / n);
      if (d1x !== d2x || d1y !== d2y) {
        bends++;
        const cross = d1x * d2y - d1y * d2x; // +1 right turn, -1 left turn
        dirChanges.push(cross);
      }
    }
    if (bends === 0) return { bends, shape: 'straight' };
    if (bends === 1) return { bends, shape: 'L' };
    if (bends === 2 && dirChanges[0] === dirChanges[1]) return { bends, shape: 'U' };
    if (bends >= 2 && dirChanges.some((v, idx) => idx > 0 && v !== dirChanges[idx - 1])) return { bends, shape: 'zigzag' };
    return { bends, shape: 'long' };
  }

  function percentile(sorted, q) {
    if (!sorted.length) return 0;
    return sorted[Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * q) - 1))];
  }

  function extract(board, playableArea = board.n * board.n) {
    const count = board.arrows.length, n = board.n;
    const lengths = [], bends = [], shapeCounts = { straight: 0, L: 0, U: 0, zigzag: 0, long: 0 };
    const directionCounts = [0, 0, 0, 0];
    const owner = new Int16Array(n * n).fill(-1);
    let occupiedCells = 0, totalRayLen = 0;

    board.arrows.forEach((p, id) => {
      lengths.push(p.length);
      occupiedCells += p.length;
      for (const c of p) owner[c] = id;
      const cls = classifyArrowShape(p, n);
      bends.push(cls.bends);
      shapeCounts[cls.shape]++;
      const head = p.at(-1), prev = p.at(-2);
      const dx = head % n - prev % n, dy = Math.floor(head / n) - Math.floor(prev / n);
      const dIdx = E.directions.findIndex(([vx, vy]) => vx === dx && vy === dy);
      if (dIdx >= 0) directionCounts[dIdx]++;
      totalRayLen += E.ray(n, p).length;
    });

    const sortedLen = lengths.slice().sort((a, b) => a - b);
    const totalBends = bends.reduce((a, b) => a + b, 0);
    const graph = E.solve(board);
    const comps = E.components(board);
    const nonTrivialComps = comps.filter(g => g.length > 1);
    const singletons = comps.filter(g => g.length === 1).length;
    const edges = board.blockers.reduce((s, v) => s + v.length, 0);
    const freeAtStart = board.blockers.filter(v => !v.length).length;
    const initialLegalRatio = freeAtStart / count;
    const maxUnlock = Math.max(0, ...board.unlocks.map(v => v.length));
    const breakthroughs = board.unlocks.filter(v => v.length >= 2).length;

    // Direction Shannon entropy normalized to [0, 1]
    let entropy = 0;
    for (const c of directionCounts) {
      if (c > 0) {
        const p = c / count;
        entropy -= p * Math.log2(p);
      }
    }
    const directionEntropy = entropy / 2;

    // Touch accessibility: fraction of arrow cells touching an orthogonal DIFFERENT arrow (tight packing)
    let adjacentContacts = 0;
    for (let id = 0; id < count; id++) {
      for (const c of board.arrows[id]) {
        const x = c % n, y = Math.floor(c / n);
        for (const [dx, dy] of E.directions) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < n && ny < n) {
            const other = owner[ny * n + nx];
            if (other >= 0 && other !== id) adjacentContacts++;
          }
        }
      }
    }
    const crowdingRatio = adjacentContacts / Math.max(1, occupiedCells * 2);
    const touchAccessibility = Math.max(0, Math.min(1, 1 - crowdingRatio));

    // Endgame cleanup length along solver order
    const availablePerMove = [];
    let s = E.initial(board);
    while (E.status(s) === 'playing') {
      const legal = s.live.filter((live, i) => live && board.blockers[i].every(b => !s.live[b])).length;
      if (!legal) break;
      availablePerMove.push(legal);
      const id = E.hint(board, s);
      if (id < 0) break;
      s = E.dispatch(board, s, { type: 'attempt', id, seq: s.serial + 1 }).state;
    }
    let cleanupLength = 0;
    for (let j = availablePerMove.length - 1; j >= 0 && availablePerMove[j] === count - j; j--) {
      cleanupLength++;
    }

    const density = occupiedCells / Math.max(1, playableArea);
    const meanLength = occupiedCells / count;
    const meanBends = totalBends / count;
    const visualSearchComplexity = Math.min(1,
      0.30 * directionEntropy +
      0.25 * Math.min(1, meanBends / 2) +
      0.25 * Math.min(1, (totalRayLen / count) / Math.max(1, n)) +
      0.20 * Math.min(1, edges / (count * 1.5))
    );

    const degreeProfile = board.arrows.map((_, id) => board.blockers[id].length + ':' + board.unlocks[id].length).sort().join(',');
    const structuralSignature = `${count}|d${graph.depth}|c${comps.length}|${degreeProfile}`;

    // Exact Poset Analytics (Dilworth width via Hopcroft-Karp, Hasse cover edges, CPM slack)
    let poset = null;
    if (graph.solved && count <= 128) {
      const reach = new Array(count).fill(0n);
      for (let i = count - 1; i >= 0; i--) {
        const u = graph.order[i];
        let m = 0n;
        for (const v of board.unlocks[u]) m |= (1n << BigInt(v)) | reach[v];
        reach[u] = m;
      }
      let hasseCoverEdges = 0;
      const adj = Array.from({ length: count }, () => []);
      for (let u = 0; u < count; u++) {
        let indirect = 0n;
        for (const w of board.unlocks[u]) indirect |= reach[w];
        for (const v of board.unlocks[u]) if (!((indirect >> BigInt(v)) & 1n)) hasseCoverEdges++;
        for (let v = 0; v < count; v++) if ((reach[u] >> BigInt(v)) & 1n) adj[u].push(v);
      }
      const pairU = new Int32Array(count).fill(-1), pairV = new Int32Array(count).fill(-1);
      const dist = new Int32Array(count), q = new Int32Array(count);
      const hkBfs = () => {
        let hd = 0, tl = 0, found = false;
        for (let u = 0; u < count; u++) {
          if (pairU[u] === -1) { dist[u] = 0; q[tl++] = u; } else dist[u] = -1;
        }
        while (hd < tl) {
          const u = q[hd++];
          for (const v of adj[u]) {
            const pu = pairV[v];
            if (pu === -1) found = true;
            else if (dist[pu] === -1) { dist[pu] = dist[u] + 1; q[tl++] = pu; }
          }
        }
        return found;
      };
      const hkDfs = u => {
        for (const v of adj[u]) {
          const pu = pairV[v];
          if (pu === -1 || (dist[pu] === dist[u] + 1 && hkDfs(pu))) {
            pairU[u] = v; pairV[v] = u; return true;
          }
        }
        dist[u] = -1;
        return false;
      };
      let matching = 0;
      while (hkBfs()) for (let u = 0; u < count; u++) if (pairU[u] === -1 && hkDfs(u)) matching++;
      const es = new Int32Array(count);
      for (const u of graph.order) for (const v of board.unlocks[u]) if (es[u] + 1 > es[v]) es[v] = es[u] + 1;
      let maxL = 0;
      for (let i = 0; i < count; i++) if (es[i] > maxL) maxL = es[i];
      const ls = new Int32Array(count).fill(maxL);
      for (let i = count - 1; i >= 0; i--) {
        const u = graph.order[i];
        for (const v of board.unlocks[u]) if (ls[v] - 1 < ls[u]) ls[u] = ls[v] - 1;
      }
      let criticalNodes = 0, slackSum = 0;
      for (let i = 0; i < count; i++) {
        const sl = ls[i] - es[i];
        slackSum += sl;
        if (sl === 0) criticalNodes++;
      }
      poset = {
        width: count - matching,
        height: maxL + 1,
        hasseCoverEdges,
        redundantEdges: edges - hasseCoverEdges,
        criticalNodes,
        criticalFraction: Number((criticalNodes / count).toFixed(4)),
        meanSlack: Number((slackSum / count).toFixed(4))
      };
    }

    return {
      arrows: count,
      n,
      density,
      occupiedCells,
      lengths: { min: sortedLen[0], max: sortedLen.at(-1), mean: meanLength, p50: percentile(sortedLen, 0.5), p95: percentile(sortedLen, 0.95) },
      bends: { total: totalBends, mean: meanBends, max: Math.max(0, ...bends), ...shapeCounts },
      directions: { counts: directionCounts, entropy: directionEntropy },
      depth: graph.solved ? graph.depth : 0,
      solved: graph.solved,
      initialLegalRatio,
      unlocking: { maxUnlock, meanUnlock: edges / count, breakthroughs, edges, edgeDensity: edges / Math.max(1, count * (count - 1)) },
      poset,
      visualSearchComplexity,
      structuralSignature,
      touchAccessibility,
      endgame: { cleanupLength, cleanupRatio: cleanupLength / count, singletons, components: comps.length, nonTrivialComponents: nonTrivialComps.length },
      availablePerMove
    };
  }

  function classify(board, dna = extract(board)) {
    const traits = [];
    const a = dna.arrows;
    if (!dna.solved) return { primary: 'Deadlock', traits: ['Deadlock'] };
    const epa = dna.unlocking.edges / a;
    if (dna.initialLegalRatio >= 0.52 && dna.depth <= 4) traits.push('Breather');
    if (epa >= 1.15 && dna.initialLegalRatio <= 0.34) traits.push('Knot');
    if (dna.unlocking.maxUnlock >= 3 && dna.initialLegalRatio <= 0.55) traits.push('Gateway');
    if (dna.bends.mean >= 1.10 && dna.lengths.mean >= 3.5) traits.push('Maze');
    if (dna.directions.entropy >= 0.88 && (dna.bends.U + dna.bends.zigzag) >= Math.max(2, Math.ceil(a * 0.22))) traits.push('Spiral');
    if (dna.endgame.nonTrivialComponents >= 2 && dna.endgame.singletons <= Math.floor(a * 0.25)) traits.push('Island');
    if (dna.depth >= Math.max(4, Math.ceil(a * 0.32))) traits.push('Cascade');
    if (dna.unlocking.breakthroughs >= 2 && dna.depth >= 4 && dna.endgame.cleanupRatio <= 0.42) traits.push('Symphony');
    if (dna.depth >= 6 && dna.initialLegalRatio <= 0.30 && dna.endgame.cleanupRatio <= 0.30 && dna.endgame.singletons <= 1 && dna.unlocking.breakthroughs >= 2) traits.push('Masterpiece');

    // Rank primary by specificity/strength rather than letting Symphony swallow everything.
    const scores = {
      Masterpiece: traits.includes('Masterpiece') ? 10 : 0,
      Breather: traits.includes('Breather') ? 9 + dna.initialLegalRatio : 0,
      Knot: traits.includes('Knot') ? 8.5 + (epa - 1) : 0,
      Gateway: traits.includes('Gateway') ? 8 + (dna.unlocking.maxUnlock - 2) * 0.4 : 0,
      Maze: traits.includes('Maze') ? 7.5 + (dna.bends.mean - 1) : 0,
      Spiral: traits.includes('Spiral') ? 7 + dna.directions.entropy : 0,
      Island: traits.includes('Island') ? 6.5 + dna.endgame.nonTrivialComponents * 0.3 : 0,
      Cascade: traits.includes('Cascade') ? 6 + dna.depth / Math.max(1, a) : 0,
      Symphony: traits.includes('Symphony') ? 5 + dna.unlocking.breakthroughs * 0.1 : 0
    };
    let primary = 'Mixed', best = 0;
    for (const [k, v] of Object.entries(scores)) {
      if (v > best) { best = v; primary = k; }
    }
    if (!traits.length) traits.push('Mixed');
    return { primary, traits };
  }

  function analyzePacing(board) {
    const n = board.arrows.length;
    if (!E.solve(board).solved) return { valid: false, pacingScore: 0, breakthroughs: 0, trivialRunMax: n, pathVariation: 0 };

    function runPolicy(pickFn) {
      let s = E.initial(board);
      const order = [], effort = [];
      let curTrivialRun = 0, maxTrivialRun = 0, breakthroughs = 0;
      while (E.status(s) === 'playing') {
        const legal = [];
        for (let i = 0; i < n; i++) if (s.live[i] && board.blockers[i].every(b => !s.live[b])) legal.push(i);
        if (!legal.length) break;
        const id = pickFn(legal, s);
        const unlockedNow = board.unlocks[id].filter(u => s.live[u] && board.blockers[u].every(b => b === id || !s.live[b])).length;
        if (unlockedNow >= 2) breakthroughs++;
        const allLeftFree = legal.length === s.live.filter(Boolean).length;
        if (allLeftFree) { curTrivialRun++; if (curTrivialRun > maxTrivialRun) maxTrivialRun = curTrivialRun; }
        else curTrivialRun = 0;
        effort.push(1 / legal.length);
        order.push(id);
        s = E.dispatch(board, s, { type: 'attempt', id, seq: s.serial + 1 }).state;
      }
      return { order, effort, breakthroughs, maxTrivialRun };
    }

    const hintRun = runPolicy((_, s) => E.hint(board, s));
    const minUnlockRun = runPolicy((legal, s) => legal.reduce((best, id) => {
      const u = board.unlocks[id].filter(x => s.live[x]).length;
      const bu = board.unlocks[best].filter(x => s.live[x]).length;
      return u < bu ? id : best;
    }, legal[0]));
    const reverseRun = runPolicy(legal => legal[legal.length - 1]);

    // Position difference across sampled solution orders
    let diffs = 0;
    for (let i = 0; i < n; i++) if (hintRun.order[i] !== minUnlockRun.order[i]) diffs++;
    for (let i = 0; i < n; i++) if (hintRun.order[i] !== reverseRun.order[i]) diffs++;
    const pathVariation = diffs / (2 * n);

    const meanEffort = hintRun.effort.reduce((a, b) => a + b, 0) / n;
    const pacingScore = Math.max(0, Math.min(1,
      0.35 * Math.min(1, hintRun.breakthroughs / Math.max(1, n * 0.25)) +
      0.30 * (1 - hintRun.maxTrivialRun / n) +
      0.20 * Math.min(1, meanEffort * 2) +
      0.15 * pathVariation
    ));

    return {
      valid: true,
      pacingScore,
      breakthroughs: hintRun.breakthroughs,
      trivialRunMax: hintRun.maxTrivialRun,
      pathVariation,
      meanEffort
    };
  }

  function scoreQuality(board, targetFamily = null, knownSignatures = null, opts = {}) {
    const dna = extract(board);
    const personality = classify(board, dna);
    const pacing = analyzePacing(board);
    if (!dna.solved || !E.verifyOrder(board, E.solve(board).order)) {
      return {
        valid: false,
        hardValid: false,
        hardReasons: ['unsolvable'],
        reasons: ['unsolvable'],
        quality: 0,
        subscores: { complexity: 0, spacingAndTouch: 0, visualClarity: 0, structuralNovelty: 0, unlockAndEndgamePacing: 0 },
        dna,
        personality,
        pacing
      };
    }
    const hardReasons = [];
    if (dna.arrows >= 5 && dna.depth < 2) hardReasons.push('shallow_depth_1');
    if (dna.endgame.cleanupRatio > 0.72) hardReasons.push('long_trivial_endgame');
    if (dna.endgame.singletons > Math.ceil(dna.arrows * 0.5)) hardReasons.push('too_many_singletons');

    const dev = diagnoseUsability(board, opts.viewportWidthPx || 390).device;
    const depthNorm = Math.min(1, (dna.depth - 1) / Math.max(2, Math.min(8, Math.ceil(dna.arrows * 0.5))));
    const breakNorm = Math.min(1, dna.unlocking.breakthroughs / Math.max(1, Math.ceil(dna.arrows * 0.35)));
    const lockDepthTerm = Math.max(0, 1 - dna.initialLegalRatio);
    const complexity = Number((0.55 * depthNorm + 0.25 * breakNorm + 0.20 * lockDepthTerm).toFixed(4));

    const pitchComfort = Math.min(1, dev.renderedCellCssPx / 32);
    const clearance = Math.max(0, 1 - dev.ambiguousTouchRatio * 0.65 - dev.headCrowdingRatio * 0.35);
    const spacingAndTouch = Number((0.45 * pitchComfort + 0.55 * clearance).toFixed(4));

    const visualClarity = Number(Math.max(0, Math.min(1, 0.55 * (1 - dev.clutterScore) + 0.45 * dna.touchAccessibility)).toFixed(4));
    const structuralNovelty = Number((knownSignatures ? (knownSignatures.has(dna.structuralSignature) ? 0.15 : 1) : 0.6).toFixed(4));
    const unlockAndEndgamePacing = Number(Math.max(0, Math.min(1,
      0.45 * (1 - dna.endgame.cleanupRatio) +
      0.30 * (1 - dna.endgame.singletons / dna.arrows) +
      0.25 * pacing.pacingScore
    )).toFixed(4));
    const familyMatch = !targetFamily || personality.primary.toLowerCase() === targetFamily.toLowerCase() || personality.traits.some(t => t.toLowerCase() === targetFamily.toLowerCase()) ? 1 : 0.25;

    const quality = Number(Math.max(0, Math.min(1,
      0.28 * complexity +
      0.22 * unlockAndEndgamePacing +
      0.20 * spacingAndTouch +
      0.14 * visualClarity +
      0.08 * structuralNovelty +
      0.08 * familyMatch
    )).toFixed(4));

    return {
      valid: hardReasons.length === 0,
      hardValid: hardReasons.length === 0,
      hardReasons,
      reasons: hardReasons,
      quality,
      subscores: { complexity, spacingAndTouch, visualClarity, structuralNovelty, unlockAndEndgamePacing },
      dna,
      personality,
      pacing
    };
  }

  function difficultyScore(board, dna = extract(board)) {
    const depthTerm = Math.min(1, (dna.depth - 1) / 6);
    const lockTerm = 1 - dna.initialLegalRatio;
    const densityTerm = Math.min(1, dna.density / 0.65);
    const edgeTerm = Math.min(1, dna.unlocking.edges / Math.max(1, dna.arrows * 1.4));
    const visualTerm = dna.visualSearchComplexity;
    return Math.round(100 * (0.32 * depthTerm + 0.26 * lockTerm + 0.16 * edgeTerm + 0.14 * visualTerm + 0.12 * densityTerm));
  }

  function diagnoseUsability(board, viewportOrOpts = 390) {
    const opts = typeof viewportOrOpts === 'number'
      ? { width: viewportOrOpts }
      : (viewportOrOpts || {});
    const vw = opts.width || 390;
    const vh = opts.height || 800;
    const dpr = opts.dpr || 3;
    const safeTop = opts.safeTopPx || 0;
    const safeBottom = opts.safeBottomPx || 0;
    const zoom = opts.zoom || 1;
    const svgPad = opts.svgPadUnits !== undefined ? opts.svgPadUnits : 15;
    const gridGap = opts.gridGapUnits || 28;
    const stagePadPx = opts.stagePadPx !== undefined ? opts.stagePadPx : 30;
    const stageVhFrac = opts.stageVhFrac || 0.51;
    const stageMaxCss = opts.stageMaxCss || 480;

    const n = board.n;
    const count = board.arrows.length;

    // 1. Unchanged Audit 002 Legacy Baseline Formula (preserved for apples-to-apples comparison)
    const cellPx = (vw - 48) / Math.max(1, n);
    let minTipDistCells = Infinity;
    let totalSegments = 0;
    let maxSpan = 0;
    let occupiedCells = 0;
    const cellOwner = new Int16Array(n * n).fill(-1);
    const heads = board.arrows.map(p => [p.at(-1) % n, Math.floor(p.at(-1) / n)]);
    for (let i = 0; i < count; i++) {
      const p = board.arrows[i];
      totalSegments += Math.max(1, p.length - 1);
      occupiedCells += p.length;
      for (const c of p) cellOwner[c] = i;
      let minX = n, maxX = 0, minY = n, maxY = 0;
      for (const c of p) {
        const x = c % n, y = Math.floor(c / n);
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
      maxSpan = Math.max(maxSpan, maxX - minX, maxY - minY);
      for (let j = i + 1; j < count; j++) {
        const d = Math.hypot(heads[i][0] - heads[j][0], heads[i][1] - heads[j][1]);
        if (d < minTipDistCells) minTipDistCells = d;
      }
    }
    const legacyTipCells = Number.isFinite(minTipDistCells) ? minTipDistCells : 1;
    const minTipSpacingPx = Number((legacyTipCells * cellPx).toFixed(1));
    const cellSizePx = Number(cellPx.toFixed(1));
    const requiresZoomAt390px = cellSizePx < 28 || minTipSpacingPx < 24;
    const maxSpanRatio = Number((maxSpan / Math.max(1, n)).toFixed(3));
    const clutterScore = Number(Math.min(1, (count / (n * 1.4)) * 0.55 + (1 - Math.min(1, cellSizePx / 36)) * 0.45).toFixed(3));
    const riskBand = clutterScore >= 0.72 || cellSizePx < 20 ? 'high' : clutterScore >= 0.45 || requiresZoomAt390px ? 'medium' : 'low';

    // 2. Device-Aware True Rendered Geometry & Spacing Metrics (A003-02.01 / 02.02)
    const spanUnits = 2 * svgPad + Math.max(1, n - 1) * gridGap;
    const stageWidthCss = Math.max(180, Math.min(vw, 540) - stagePadPx);
    const stageHeightCss = Math.min(Math.max(200, (vh - safeTop - safeBottom) * stageVhFrac - 2), stageMaxCss - 2);
    const boxCss = Math.min(stageWidthCss, stageHeightCss) * zoom;
    const scaleCssPerUnit = boxCss / spanUnits;
    const renderedCellCssPx = Number((gridGap * scaleCssPerUnit).toFixed(2));
    const strokeUnits = n >= 16 ? 3.5 : n >= 12 ? 4.0 : 4.6;
    const renderedStrokeCssPx = Number((strokeUnits * scaleCssPerUnit).toFixed(2));
    const renderedHeadWidthCssPx = Number((10 * scaleCssPerUnit).toFixed(2));

    let tightAdjacentCells = 0;
    let tightHeads = 0;
    const dirs4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < count; i++) {
      const p = board.arrows[i];
      const headCell = p[p.length - 1];
      let headAdjOther = false;
      for (const c of p) {
        const cx = c % n, cy = Math.floor(c / n);
        let hasOther = false;
        for (const [dx, dy] of dirs4) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          const owner = cellOwner[ny * n + nx];
          if (owner >= 0 && owner !== i) {
            hasOther = true;
            if (c === headCell) headAdjOther = true;
          }
        }
        if (hasOther) tightAdjacentCells++;
      }
      if (headAdjOther) tightHeads++;
    }

    const occupancy = occupiedCells / (n * n);
    const tightAdjRatio = tightAdjacentCells / Math.max(1, occupiedCells);
    const headCrowdingRatio = tightHeads / Math.max(1, count);
    const renderedGapCssPx = Number(Math.max(0, renderedCellCssPx - renderedStrokeCssPx).toFixed(2));
    const minTipGapCssPx = Number((legacyTipCells * renderedCellCssPx).toFixed(2));
    const ambiguousTouchRatio = Number((tightAdjRatio * (renderedCellCssPx < 24 ? 1 : renderedCellCssPx < 30 ? 0.55 : 0.22)).toFixed(3));
    const minPracticalZoom = Number(Math.max(1, 28 / Math.max(1, renderedCellCssPx)).toFixed(2));
    const requiresZoom = renderedCellCssPx < 25 || minTipGapCssPx < 22;
    const deviceClutterScore = Number(Math.min(1,
      Math.max(0, 1 - renderedCellCssPx / 34) * 0.42 +
      Math.min(1, occupancy / 0.65) * 0.30 +
      Math.min(1, tightAdjRatio * 0.7 + headCrowdingRatio * 0.3) * 0.28
    ).toFixed(3));
    const denseExpertIntent = n >= 12 && count >= 18 && occupancy <= 0.62 && minPracticalZoom <= 1.65;
    const deviceRiskBand = (renderedCellCssPx < 20.5 && !denseExpertIntent) || deviceClutterScore >= 0.72
      ? 'high'
      : deviceClutterScore >= 0.44 || requiresZoom
        ? 'medium'
        : 'low';

    return {
      gridSize: n,
      arrows: count,
      cellSizePx,
      minTipSpacingPx,
      avgSegments: Number((totalSegments / Math.max(1, count)).toFixed(2)),
      maxSpanRatio,
      requiresZoomAt390px,
      clutterScore,
      riskBand,
      device: {
        viewportWidthPx: vw,
        viewportHeightPx: vh,
        dpr,
        stageWidthCss: Number(stageWidthCss.toFixed(1)),
        stageHeightCss: Number(stageHeightCss.toFixed(1)),
        boardCoverageRatio: Number(((n - 1) * gridGap / spanUnits).toFixed(3)),
        renderedCellCssPx,
        renderedStrokeCssPx,
        renderedHeadWidthCssPx,
        renderedGapCssPx,
        minTipSpacingCells: Number(legacyTipCells.toFixed(2)),
        minTipGapCssPx,
        occupancy: Number(occupancy.toFixed(3)),
        tightAdjRatio: Number(tightAdjRatio.toFixed(3)),
        headCrowdingRatio: Number(headCrowdingRatio.toFixed(3)),
        ambiguousTouchRatio,
        minPracticalZoom,
        requiresZoom,
        denseExpertIntent,
        clutterScore: deviceClutterScore,
        riskBand: deviceRiskBand
      }
    };
  }

  /**
   * Adaptive Player Skill Controller (A003-04): confidence-weighted EMA with hints/retry penalties,
   * deadband hysteresis, volatility dampening, and guaranteed recovery after collapse.
   */
  function evaluateSkillStep(profile = {}, outcome = {}) {
    const curSkill = Number.isFinite(profile.skill) ? Math.max(0, Math.min(4, profile.skill)) : 1.0;
    const curConf = Number.isFinite(profile.confidence) ? Math.max(0.2, Math.min(0.9, profile.confidence)) : 0.35;
    const curTier = Number.isInteger(profile.tier) ? Math.max(0, Math.min(4, profile.tier)) : Math.round(curSkill);
    const recentFamilies = Array.isArray(profile.recentFamilies) ? profile.recentFamilies.slice(0, 3) : [];
    const personalize = outcome.personalize !== false;

    if (!personalize) {
      return {
        skill: Number(curSkill.toFixed(3)),
        confidence: Number(curConf.toFixed(3)),
        tier: curTier,
        recoveryPending: false,
        lastPerf: profile.lastPerf ?? 0.5,
        recentFamilies
      };
    }

    const won = outcome.won !== false;
    const mistakes = Math.max(0, outcome.mistakes || 0);
    const hints = Math.max(0, outcome.hints || 0);
    const retries = Math.max(0, outcome.retries || 0);
    const prefFam = typeof outcome.family === 'string' && outcome.family ? outcome.family.toLowerCase() : null;
    const nextRecent = prefFam ? [prefFam, ...recentFamilies.filter(f => f !== prefFam)].slice(0, 3) : recentFamilies;

    const perf = !won
      ? 0.05
      : Math.max(0.08, Math.min(1, 1.0 - mistakes * 0.26 - Math.min(2, hints) * 0.16 - Math.min(2, retries) * 0.22));
    const targetSkill = perf * 4.0;
    const residual = Math.abs(targetSkill - curSkill);

    // Volatility dampens confidence on wild swings so erratic players stabilize mid-band instead of ratcheting to Tier 4.
    const nextConf = (!won || mistakes >= 2 || residual >= 1.75)
      ? Math.max(0.22, curConf * 0.82)
      : Math.min(0.88, curConf + 0.08);
    const alpha = (!won || mistakes >= 2)
      ? 0.40
      : Math.max(0.18, Math.min(0.36, 0.38 - curConf * 0.22));

    const nextSkill = Math.max(0, Math.min(4, curSkill + alpha * (targetSkill - curSkill)));
    const recoveryNeeded = !won || mistakes >= 2 || retries >= 1 || hints >= 2;

    let nextTier = curTier;
    if (recoveryNeeded || nextSkill <= curTier - 0.45) {
      nextTier = Math.max(0, curTier - 1);
    } else if (perf >= 0.78 && mistakes === 0 && retries === 0 && nextSkill >= curTier + 0.55) {
      nextTier = Math.min(4, curTier + 1);
    }

    return {
      skill: Number(nextSkill.toFixed(3)),
      confidence: Number(nextConf.toFixed(3)),
      tier: nextTier,
      recoveryPending: recoveryNeeded,
      lastPerf: Number(perf.toFixed(3)),
      recentFamilies: nextRecent
    };
  }

  function pickEndlessFamily(index, adaptiveProfile, familiesList = ['cascade', 'gateway', 'knot', 'island', 'relaxing', 'maze', 'spiral', 'symphony']) {
    if (adaptiveProfile?.recoveryPending) return 'relaxing';
    const recent = Array.isArray(adaptiveProfile?.recentFamilies) ? adaptiveProfile.recentFamilies : [];
    for (let offset = 0; offset < familiesList.length; offset++) {
      const candidate = familiesList[(index + offset) % familiesList.length];
      if (!recent.includes(candidate)) return candidate;
    }
    return familiesList[index % familiesList.length];
  }

  return {
    classifyArrowShape, extract, classify, analyzePacing, scoreQuality, difficultyScore,
    diagnoseUsability, evaluateSkillStep, pickEndlessFamily
  };
})();
if (typeof module !== 'undefined') module.exports = PuzzleDNA;
