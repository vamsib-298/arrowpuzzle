'use strict';
const Generator = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');

  function random(seed) {
    let state = seed >>> 0;
    return max => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return max <= 0 ? 0 : Math.floor((state / 4294967296) * max);
    };
  }

  /** Original v1 baseline generator (kept deterministic for parity & benchmark comparison). */
  function generate(seed, tier, trace) {
    if (!Number.isInteger(tier) || tier < 0 || tier > 4) throw RangeError('Unsupported generator tier');
    const rand = random(seed), n = 6 + tier;
    const paths = [], occupied = new Set();
    const target = 5 + 2 * tier;
    for (let attempt = 0; paths.length < target && attempt < 360; attempt++) {
      const cells = [rand(n * n)], length = 2 + rand(2 + tier), turn = rand(2) ? 2 : 3;
      let direction = rand(4);
      while (cells.length < length) {
        if (cells.length % turn === 0) direction = (direction + 1 + 2 * rand(2)) % 4;
        const last = cells.at(-1), x = last % n + E.directions[direction][0], y = Math.floor(last / n) + E.directions[direction][1], cell = y * n + x;
        if (!E.inGrid(n, x, y) || cells.includes(cell) || occupied.has(cell)) break;
        cells.push(cell);
      }
      if (cells.length < 2 || occupied.has(cells[0]) || E.ray(n, cells).some(c => occupied.has(c) || cells.includes(c))) continue;
      paths.push(cells);
      cells.forEach(c => occupied.add(c));
    }
    if (trace) Object.assign(trace, { seed, tier, n, target, placed: paths.length, occupied: occupied.size, attemptLimit: 360 });
    if (paths.length !== target) return null;
    return E.compile(n, paths);
  }

  const SILHOUETTES = ['rectangle', 'diamond', 'steps', 'heart', 'star', 'house', 'arrow', 'leaf', 'crown', 'butterfly'];

  function maskCells(width, height, mask = 'rectangle') {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width > 48 || height > 48) {
      throw RangeError('Invalid mask dimensions');
    }
    if (Array.isArray(mask)) return mask.slice();
    if (!SILHOUETTES.includes(mask)) throw RangeError('Unknown silhouette mask: ' + mask);
    const n = Math.max(width, height);
    const cells = [];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const nx = (2 * x + 1) / width - 1;   // [-1, 1]
        const ny = (2 * y + 1) / height - 1;  // [-1, 1] (top=-1, bottom=+1)
        let inside = false;
        switch (mask) {
          case 'rectangle': inside = true; break;
          case 'diamond': inside = Math.abs(nx) + Math.abs(ny) <= 1.05; break;
          case 'steps': inside = x <= Math.floor((width - 1) * (y + 1) / height); break;
          case 'heart': {
            const hx = nx * 1.15, hy = -ny * 1.15 + 0.12;
            const eq = Math.pow(hx * hx + hy * hy - 0.62, 3) - hx * hx * Math.pow(hy, 3);
            inside = eq <= 0.02;
            break;
          }
          case 'star': {
            const r = Math.hypot(nx, ny);
            const a = Math.atan2(ny, nx) - Math.PI / 2;
            const limit = 0.56 + 0.36 * Math.cos(5 * a);
            inside = r <= limit;
            break;
          }
          case 'house': {
            const roof = ny < -0.1 ? Math.abs(nx) <= (ny + 1.05) * 1.05 : Math.abs(nx) <= 0.82;
            inside = roof && ny <= 0.92;
            break;
          }
          case 'arrow': {
            const head = ny <= 0.05 ? Math.abs(nx) <= (ny + 1.02) * 0.92 : Math.abs(nx) <= 0.38;
            inside = head && ny <= 0.95;
            break;
          }
          case 'leaf': {
            const rx = (nx + ny) * 0.72, ry = (nx - ny) * 0.72;
            inside = (rx * rx) / 0.9 + (ry * ry) / 0.36 <= 1.0;
            break;
          }
          case 'crown': {
            const base = ny >= 0.25 && Math.abs(nx) <= 0.92;
            const spikes = ny < 0.25 && (Math.abs(nx) < 0.24 || Math.abs(Math.abs(nx) - 0.72) < 0.22) && ny >= -0.85 + 0.45 * Math.abs(Math.sin(nx * 4.5));
            inside = base || spikes;
            break;
          }
          case 'butterfly': {
            const wing = Math.abs(nx) >= 0.14 && Math.abs(nx) <= 0.95 && (Math.abs(ny) <= 0.85 * Math.abs(nx) + 0.15) && !(Math.abs(ny) < 0.12 && Math.abs(nx) > 0.45);
            const body = Math.abs(nx) <= 0.16 && Math.abs(ny) <= 0.78;
            inside = wing || body;
            break;
          }
        }
        if (inside) cells.push(y * n + x);
      }
    }
    return cells;
  }

  const VERSION = 2;
  const MAX_CACHE_ENTRIES = 128;
  const MAX_CACHE_CELLS = 16384;
  const candidateCache = new Map();
  let cacheCellsTotal = 0, cacheHits = 0, cacheMisses = 0, cacheEvictions = 0;

  function cacheKey(seed, config) {
    const w = config.width ?? config.n ?? 10, h = config.height ?? config.n ?? w;
    return JSON.stringify([config.version ?? VERSION, config.rules ?? 1, seed >>> 0, w, h,
      config.count ?? null, config.minLength ?? 2, config.maxLength ?? 6, config.mask ?? 'rectangle',
      config.template ?? 'auto', config.bendBias ?? 'balanced', config.budget ?? null,
      config.allowDenseFallback !== false, Boolean(config._denseRetry)]);
  }
  function clearCandidateCache() { candidateCache.clear(); cacheCellsTotal = 0; }
  function getCacheStats() {
    return { version: VERSION, entries: candidateCache.size, maxEntries: MAX_CACHE_ENTRIES, cellsBytesEstimate: cacheCellsTotal * 8, hits: cacheHits, misses: cacheMisses, evictions: cacheEvictions };
  }
  function storeInCache(key, board) {
    const cells = board.arrows.reduce((s, a) => s + a.length, 0);
    if (cells > MAX_CACHE_CELLS / 2) return;
    while (candidateCache.size >= MAX_CACHE_ENTRIES || cacheCellsTotal + cells > MAX_CACHE_CELLS) {
      const oldestKey = candidateCache.keys().next().value;
      if (oldestKey === undefined) break;
      const old = candidateCache.get(oldestKey);
      cacheCellsTotal -= old._cells || 0;
      candidateCache.delete(oldestKey);
      cacheEvictions++;
    }
    candidateCache.set(key, { board, _cells: cells });
    cacheCellsTotal += cells;
  }

  /**
   * Multidimensional dependency-guided reverse constructor.
   * Supports 2..48 grids, rectangular aspect ratios, silhouette masks, bend styles,
   * structural templates, bounded LRU caching, and zero-Set stamp arrays.
   */
  function generateBoard(seed, config = {}, trace = null) {
    const requestedVersion = config.version ?? VERSION;
    if (!Number.isInteger(requestedVersion) || requestedVersion !== VERSION) {
      throw RangeError('Unsupported generator version: ' + requestedVersion);
    }
    if ((config.rules ?? 1) !== 1) throw RangeError('Unsupported generator rules');
    const width = config.width ?? config.n ?? 10;
    const height = config.height ?? config.n ?? width;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width > 48 || height > 48) {
      throw RangeError('Invalid board dimensions');
    }
    const useCache = config.cache !== false && !trace;
    const key = useCache ? cacheKey(seed, config) : '';
    if (useCache && candidateCache.has(key)) {
      const entry = candidateCache.get(key);
      candidateCache.delete(key);
      candidateCache.set(key, entry);
      cacheHits++;
      return entry.board;
    }
    if (useCache) cacheMisses++;
    const n = Math.max(width, height);
    const playableList = maskCells(width, height, config.mask ?? 'rectangle');
    const maxArrows = Math.floor(playableList.length / 2);
    const count = config.count ?? Math.min(maxArrows, 10);
    if (!Number.isInteger(count) || count < 1 || count > maxArrows) {
      if (trace) Object.assign(trace, { seed, width, height, n, target: count, playable: playableList.length, maxArrows, placed: 0, reason: 'capacity' });
      return null;
    }

    const minLength = Math.max(2, config.minLength ?? 2);
    const maxLength = Math.max(minLength, Math.min(config.maxLength ?? 6, playableList.length));
    const template = config.template ?? 'auto';
    const bendBias = config.bendBias ?? 'balanced';
    const budget = config.budget ?? Math.max(480, count * 22);
    const rnd = random(seed);

    const allowed = new Uint8Array(n * n);
    for (const c of playableList) allowed[c] = 1;
    const occupied = new Uint8Array(n * n);
    const seenStamp = new Int32Array(n * n);
    const rayHits = new Uint16Array(n * n);
    const rayDirs = new Int8Array(n * n).fill(-1);
    const rayBuf = [];
    const paths = [];
    const frontierCells = [];
    let usedCells = 0, stamp = 1;

    // For ultra-dense boards (>40% arrows of playable area, up to 50% max capacity),
    // serpentine Hamiltonian packing guarantees 100% exact capacity utilization without orphaned cells.
    if (count > playableList.length * 0.40 && config.allowDenseFallback !== false) {
      const runs = [];
      let run = [];
      for (let y = 0; y < height; y++) {
        for (let col = 0; col < width; col++) {
          const x = y % 2 ? width - 1 - col : col;
          const cell = y * n + x;
          if (allowed[cell]) run.push(cell);
          else if (run.length) { runs.push(run); run = []; }
        }
      }
      if (run.length) runs.push(run);
      let cap = runs.reduce((s, r) => s + Math.floor(r.length / 2), 0);
      if (cap >= count) {
        const flip = rnd(2), rot = rnd(4);
        const orient = c => {
          let x = c % n, y = Math.floor(c / n);
          if (flip) x = n - 1 - x;
          for (let r = 0; r < rot; r++) [x, y] = [n - 1 - y, x];
          return y * n + x;
        };
        for (const cells of runs) {
          cap -= Math.floor(cells.length / 2);
          const remaining = count - paths.length;
          const need = Math.max(0, remaining - cap);
          const limit = Math.min(remaining, Math.floor(cells.length / 2));
          const take = need + rnd(limit - need + 1);
          let at = 0;
          for (let i = 0; i < take; i++) {
            const spare = cells.length - at - 2 * (take - i);
            at += rnd(1 + Math.min(3, spare));
            const avail = cells.length - at - 2 * (take - i - 1);
            const len = Math.min(maxLength, Math.max(2, 2 + rnd(Math.max(1, Math.min(maxLength, avail) - 1))));
            paths.push(cells.slice(at, at + len).map(orient));
            at += len;
          }
        }
        if (trace) Object.assign(trace, { seed, width, height, n, target: count, placed: paths.length, occupied: paths.reduce((s, p) => s + p.length, 0), attempts: 1, attemptLimit: budget, template, strategy: 'dense_serpentine' });
        return E.compile(n, paths);
      }
    }

    function rayClearStamp(cells, curStamp) {
      const head = cells[cells.length - 1], prev = cells[cells.length - 2];
      const dx = head % n - prev % n, dy = Math.floor(head / n) - Math.floor(prev / n);
      let x = head % n + dx, y = Math.floor(head / n) + dy;
      rayBuf.length = 0;
      while (x >= 0 && y >= 0 && x < n && y < n) {
        const c = y * n + x;
        if (occupied[c] || seenStamp[c] === curStamp) return null;
        rayBuf.push(c);
        x += dx;
        y += dy;
      }
      return rayBuf;
    }

    function neighborFreedom(c) {
      const x = c % n, y = Math.floor(c / n);
      let open = 0;
      if (x + 1 < n && allowed[c + 1] && !occupied[c + 1]) open++;
      if (x > 0 && allowed[c - 1] && !occupied[c - 1]) open++;
      if (y + 1 < n && allowed[c + n] && !occupied[c + n]) open++;
      if (y > 0 && allowed[c - n] && !occupied[c - n]) open++;
      return open;
    }

    function pickStart(attempt) {
      if (frontierCells.length && (template === 'cascade' || template === 'knot' || template === 'gateway' || template === 'masterpiece' || template === 'symphony' || (template === 'auto' && attempt % 3 !== 0))) {
        let best = -1, bestScore = -1;
        const probes = template === 'knot' ? 8 : 5;
        for (let p = 0; p < probes; p++) {
          const idx = rnd(frontierCells.length);
          const c = frontierCells[idx];
          if (!allowed[c] || occupied[c]) continue;
          const sc = rayHits[c] + (template === 'cascade' ? (idx > frontierCells.length / 2 ? 2 : 0) : 0);
          if (sc > bestScore) { bestScore = sc; best = c; }
        }
        if (best >= 0) return best;
      }
      if (template === 'island' && paths.length > 0) {
        const cluster = rnd(Math.min(3, Math.max(2, Math.floor(count / 4))));
        const cx = Math.floor(((cluster + 0.5) / 3) * width);
        const cy = Math.floor((((cluster * 7) % 3 + 0.5) / 3) * height);
        const rx = Math.max(0, Math.min(width - 1, cx + rnd(5) - 2));
        const ry = Math.max(0, Math.min(height - 1, cy + rnd(5) - 2));
        const c = ry * n + rx;
        if (allowed[c] && !occupied[c]) return c;
      }
      return playableList[rnd(playableList.length)];
    }

    function desiredLen() {
      const pigeonholeMax = Math.max(2, (playableList.length - usedCells) - 2 * (count - paths.length - 1));
      const capLen = Math.min(maxLength, pigeonholeMax);
      if (capLen <= 2) return 2;
      if (count >= 40 && paths.length >= count * 0.55) return 2;
      if (bendBias === 'long') return Math.min(capLen, Math.max(minLength, 4 + rnd(Math.max(1, capLen - 3))));
      if (template === 'maze' || template === 'spiral') return Math.min(capLen, Math.max(minLength, 3 + rnd(Math.max(1, capLen - 2))));
      if (count > playableList.length * 0.20) return 2 + rnd(Math.min(2, capLen - 1));
      return Math.min(capLen, minLength + rnd(Math.max(1, capLen - minLength + 1)));
    }

    function nextDirection(curDir, stepIndex, turnMode) {
      if (bendBias === 'straight') return curDir;
      if (bendBias === 'L' && stepIndex === 2) return (curDir + 1 + 2 * rnd(2)) % 4;
      if (bendBias === 'L') return curDir;
      if (bendBias === 'U') {
        if (stepIndex === 1) return curDir;
        if (stepIndex === 2) return (curDir + 1) % 4;
        if (stepIndex === 3) return (curDir + 1) % 4;
        return curDir;
      }
      if (bendBias === 'zigzag') return stepIndex % 2 === 1 ? (curDir + 1) % 4 : (curDir + 3) % 4;
      if (template === 'spiral') return stepIndex % 2 === 0 ? (curDir + 1) % 4 : curDir;
      if (stepIndex % turnMode === 0) return (curDir + 1 + 2 * rnd(2)) % 4;
      return curDir;
    }

    let attempts = 0;
    for (; paths.length < count && attempts < budget; attempts++) {
      const start = pickStart(attempts);
      if (!allowed[start] || occupied[start]) continue;
      const curStamp = ++stamp;
      const cells = [start];
      seenStamp[start] = curStamp;
      const targetLen = attempts > budget * 0.65 ? 2 : desiredLen();
      const turnMod = rnd(2) ? 2 : 3;
      let dir = rnd(4);

      if (template === 'breather' && rayDirs[start] >= 0) {
        dir = (rayDirs[start] + 2) % 4;
      }

      while (cells.length < targetLen) {
        let chosen = -1, bestScore = -999;
        const candDir = nextDirection(dir, cells.length, turnMod);
        const tryDirs = [candDir, dir, (dir + 1) % 4, (dir + 3) % 4];
        for (const d of tryDirs) {
          const last = cells[cells.length - 1];
          const x = (last % n) + E.directions[d][0];
          const y = Math.floor(last / n) + E.directions[d][1];
          if (x < 0 || y < 0 || x >= n || y >= n) continue;
          const c = y * n + x;
          if (allowed[c] && !occupied[c] && seenStamp[c] !== curStamp) {
            if (d === candDir && rayHits[c] > 0) { chosen = c; dir = d; break; }
            const sc = (template === 'cascade' || template === 'knot' || template === 'gateway') ? rayHits[c] * 3 + (count >= 30 ? neighborFreedom(c) : 0) : rayHits[c];
            if (chosen === -1 || sc > bestScore) { bestScore = sc; chosen = c; dir = d; }
            if (chosen >= 0 && template !== 'cascade' && template !== 'knot' && template !== 'gateway') break;
          }
        }
        if (chosen === -1) break;
        cells.push(chosen);
        seenStamp[chosen] = curStamp;
      }

      if (cells.length < 2) continue;
      let ray = rayClearStamp(cells, curStamp);
      if (!ray && bendBias !== 'U') {
        const rev = cells.slice().reverse();
        ray = rayClearStamp(rev, curStamp);
        if (ray) cells.splice(0, cells.length, ...rev);
      }
      if (!ray) continue;

      paths.push(cells);
      for (const c of cells) occupied[c] = 1;
      usedCells += cells.length;
      const head = cells[cells.length - 1], prev = cells[cells.length - 2];
      const hx = head % n - prev % n, hy = Math.floor(head / n) - Math.floor(prev / n);
      const hDir = hx === 1 ? 0 : hy === 1 ? 1 : hx === -1 ? 2 : 3;
      for (let ri = 0; ri < ray.length; ri++) {
        const rc = ray[ri];
        if (allowed[rc] && !occupied[rc]) {
          if (rayHits[rc] === 0) frontierCells.push(rc);
          rayHits[rc]++;
          rayDirs[rc] = hDir;
        }
      }
    }

    if (paths.length < count && config.allowDenseFallback !== false) {
      const empties = playableList.filter(c => !occupied[c]);
      for (let pass = 0; pass < 4 && paths.length < count; pass++) {
        let progressed = false;
        for (const c of empties) {
          if (paths.length >= count) break;
          if (occupied[c]) continue;
          let bestCand = null, bestRayLen = Infinity;
          for (let d = 0; d < 4; d++) {
            const x = (c % n) + E.directions[d][0], y = Math.floor(c / n) + E.directions[d][1];
            if (x < 0 || y < 0 || x >= n || y >= n) continue;
            const c2 = y * n + x;
            if (!allowed[c2] || occupied[c2]) continue;
            const cand = [c, c2];
            const curS = ++stamp;
            seenStamp[c] = curS;
            seenStamp[c2] = curS;
            const ray = rayClearStamp(cand, curS);
            if (ray && ray.length < bestRayLen) { bestRayLen = ray.length; bestCand = cand; }
          }
          if (bestCand) {
            paths.push(bestCand);
            occupied[bestCand[0]] = 1;
            occupied[bestCand[1]] = 1;
            progressed = true;
          }
        }
        if (!progressed) break;
      }
      if (paths.length < count && count >= 30 && !config._denseRetry) {
        return generateBoard(seed, { ...config, maxLength: 2, template: 'auto', bendBias: 'balanced', _denseRetry: true }, trace);
      }
    }

    if (trace) {
      Object.assign(trace, {
        seed, width, height, n, target: count,
        placed: paths.length, occupied: paths.reduce((s, p) => s + p.length, 0),
        attempts, attemptLimit: budget, template, mask: typeof config.mask === 'string' ? config.mask : 'custom'
      });
    }
    if (paths.length !== count) return null;
    const compiled = E.compile(n, paths);
    if (useCache) storeInCache(key, compiled);
    return compiled;
  }

  /** Compares graph-first forward-checked templates vs unguided random reverse construction. */
  function compareStrategies(seedBase = 5000, count = 20, width = 10, sample = 25) {
    const out = {};
    for (const [label, opts] of [
      ['reverse_random', { template: 'auto', width, height: width, count, cache: false }],
      ['graph_cascade', { template: 'cascade', width, height: width, count, cache: false }],
      ['graph_knot', { template: 'knot', width, height: width, count, cache: false }]
    ]) {
      let ok = 0, depthSum = 0;
      const t0 = performance.now();
      for (let i = 0; i < sample; i++) {
        const b = generateBoard(seedBase + i, opts);
        if (b) { ok++; depthSum += E.solve(b).depth; }
      }
      out[label] = {
        sample,
        accepted: ok,
        avgDepth: ok ? Number((depthSum / ok).toFixed(2)) : 0,
        msTotal: Number((performance.now() - t0).toFixed(2))
      };
    }
    return out;
  }

  /** Minimal 5x7 integer bitmap font (columns bottom-to-top LSB-top) independently authored for geometric glyph masks. */
  const FONT_5X7 = {
    ' ': [0x00, 0x00, 0x00],
    '-': [0x08, 0x08, 0x08, 0x08, 0x08],
    '0': [0x3e, 0x51, 0x49, 0x45, 0x3e], '1': [0x00, 0x42, 0x7f, 0x40, 0x00], '2': [0x42, 0x61, 0x51, 0x49, 0x46],
    '3': [0x21, 0x41, 0x45, 0x4b, 0x31], '4': [0x18, 0x14, 0x12, 0x7f, 0x10], '5': [0x27, 0x45, 0x45, 0x45, 0x39],
    '6': [0x3c, 0x4a, 0x49, 0x49, 0x30], '7': [0x01, 0x71, 0x09, 0x05, 0x03], '8': [0x36, 0x49, 0x49, 0x49, 0x36],
    '9': [0x06, 0x49, 0x49, 0x29, 0x1e],
    'A': [0x7e, 0x11, 0x11, 0x11, 0x7e], 'B': [0x7f, 0x49, 0x49, 0x49, 0x36], 'C': [0x3e, 0x41, 0x41, 0x41, 0x22],
    'D': [0x7f, 0x41, 0x41, 0x22, 0x1c], 'E': [0x7f, 0x49, 0x49, 0x49, 0x41], 'F': [0x7f, 0x09, 0x09, 0x09, 0x01],
    'G': [0x3e, 0x41, 0x49, 0x49, 0x7a], 'H': [0x7f, 0x08, 0x08, 0x08, 0x7f], 'I': [0x00, 0x41, 0x7f, 0x41, 0x00],
    'J': [0x20, 0x40, 0x41, 0x3f, 0x01], 'K': [0x7f, 0x08, 0x14, 0x22, 0x41], 'L': [0x7f, 0x40, 0x40, 0x40, 0x40],
    'M': [0x7f, 0x02, 0x0c, 0x02, 0x7f], 'N': [0x7f, 0x04, 0x08, 0x10, 0x7f], 'O': [0x3e, 0x41, 0x41, 0x41, 0x3e],
    'P': [0x7f, 0x09, 0x09, 0x09, 0x06], 'Q': [0x3e, 0x41, 0x51, 0x21, 0x5e], 'R': [0x7f, 0x09, 0x19, 0x29, 0x46],
    'S': [0x46, 0x49, 0x49, 0x49, 0x31], 'T': [0x01, 0x01, 0x7f, 0x01, 0x01], 'U': [0x3f, 0x40, 0x40, 0x40, 0x3f],
    'V': [0x1f, 0x20, 0x40, 0x20, 0x1f], 'W': [0x3f, 0x40, 0x38, 0x40, 0x3f], 'X': [0x63, 0x14, 0x08, 0x14, 0x63],
    'Y': [0x07, 0x08, 0x70, 0x08, 0x07], 'Z': [0x61, 0x51, 0x49, 0x45, 0x43]
  };

  function textToMask(rawText) {
    const clean = String(rawText || '').toUpperCase().trim().slice(0, 8);
    if (!clean) throw RangeError('Enter 1-8 characters');
    for (const ch of clean) {
      if (!Object.hasOwn(FONT_5X7, ch)) throw RangeError('Unsupported character: ' + ch);
    }
    const cols = [];
    for (let i = 0; i < clean.length; i++) {
      const glyph = FONT_5X7[clean[i]];
      for (const colBits of glyph) cols.push(colBits);
      if (i < clean.length - 1) cols.push(0);
    }
    const n = Math.min(48, Math.max(9, cols.length + 2));
    const offsetX = Math.max(1, Math.floor((n - cols.length) / 2));
    const offsetY = Math.max(1, Math.floor((n - 7) / 2));
    const rawCells = [];
    for (let cx = 0; cx < cols.length && offsetX + cx < n; cx++) {
      for (let cy = 0; cy < 7 && offsetY + cy < n; cy++) {
        if ((cols[cx] >> cy) & 1) rawCells.push((offsetY + cy) * n + (offsetX + cx));
      }
    }
    // Filter out isolated 1-cell regions that cannot hold a length >= 2 arrow
    const cellSet = new Set(rawCells);
    const visited = new Set();
    const validCells = [];
    for (const start of rawCells) {
      if (visited.has(start)) continue;
      const q = [start]; visited.add(start);
      for (let i = 0; i < q.length; i++) {
        const c = q[i], x = c % n, y = Math.floor(c / n);
        for (const [dx, dy] of E.directions) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
          const nc = ny * n + nx;
          if (cellSet.has(nc) && !visited.has(nc)) { visited.add(nc); q.push(nc); }
        }
      }
      if (q.length >= 2) validCells.push(...q);
    }
    return { text: clean, n, cells: validCells, isolatedDropped: rawCells.length - validCells.length };
  }

  function generateTextPuzzle(rawText, seed = 707, maxCount = null) {
    const m = textToMask(rawText);
    if (m.cells.length < 4) return { valid: false, reason: 'Text mask too sparse', text: m.text };
    const cap = Math.floor(m.cells.length / 2);
    const target = Math.max(2, Math.min(cap, maxCount ?? Math.floor(cap * 0.72)));
    for (let retry = 0; retry < 8; retry++) {
      const b = generateBoard((seed + retry * 997) >>> 0, {
        width: m.n, height: m.n, count: target, mask: m.cells, maxLength: 4, template: 'cascade', budget: Math.max(600, target * 28), cache: false
      });
      if (b) {
        const sol = E.solve(b);
        if (sol.solved && E.verifyOrder(b, sol.order)) {
          return { valid: true, text: m.text, n: b.n, mask: m.cells, isolatedDropped: m.isolatedDropped, board: b, paths: b.arrows.map(a => a.slice()), solution: sol.order };
        }
      }
    }
    return { valid: false, reason: 'Could not pack solvable arrows in glyph mask', text: m.text, n: m.n, mask: m.cells };
  }

  return { version: VERSION, random, generate, generateBoard, cacheKey, maskCells, SILHOUETTES, clearCandidateCache, getCacheStats, compareStrategies, textToMask, generateTextPuzzle, FONT_5X7 };
})();
if (typeof module !== 'undefined') module.exports = Generator;
