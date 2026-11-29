'use strict';
const Mechanics = (() => {
  const E = typeof module === 'undefined' ? Engine : require('../../../app/src/main/assets/engine.js');

  function compile(spec) {
    if (!spec || spec.rules !== 2) throw Error('Expected experimental rules 2');
    const {
      n,
      paths,
      locks = [],
      links = [],
      rotating = [],
      reversible = [],
      portals = [],
      gates = [],
      mask
    } = spec;
    const board = E.compile(n, paths);
    const count = paths.length;
    if (count > 30) throw Error('Bitmask mechanics engine supports up to 30 arrows');
    const owner = new Int16Array(n * n).fill(-1);
    paths.forEach((p, id) => p.forEach(c => { owner[c] = id; }));
    const index = (i, limit) => {
      if (!Number.isInteger(i) || i < 0 || i >= limit) throw Error('Invalid index');
    };
    let allowedSet = null;
    if (mask !== undefined && mask !== null) {
      allowedSet = new Set(mask);
      for (const c of allowedSet) index(c, owner.length);
      if (paths.some(p => p.some(c => !allowedSet.has(c)))) throw Error('Arrow outside silhouette');
    }
    const group = paths.map((_, id) => [id]), grouped = new Set();
    for (const members of links) {
      if (!Array.isArray(members) || members.length < 2) throw Error('Link needs two or more arrows');
      for (const id of members) {
        index(id, count);
        if (grouped.has(id)) throw Error('Repeated link');
        grouped.add(id);
        group[id] = members.slice();
      }
    }
    const keys = paths.map(() => []);
    for (const [id, key] of locks) { index(id, count); index(key, count); keys[id].push(key); }
    const turnable = new Set(rotating);
    for (const id of turnable) index(id, count);
    const flippable = new Set(reversible);
    for (const id of flippable) index(id, count);
    const portal = new Map(), gate = new Map();
    const tile = cell => {
      index(cell, owner.length);
      if (owner[cell] !== -1 || portal.has(cell) || gate.has(cell)) throw Error('Occupied tile');
    };
    for (const [a, b] of portals) {
      tile(a); tile(b);
      if (a === b) throw Error('Portal needs two endpoints');
      portal.set(a, b); portal.set(b, a);
    }
    for (const [cell, key] of gates) { tile(cell); index(key, count); gate.set(cell, key); }

    const initial = { live: (1 << count) - 1, turns: Array(count).fill(0), reversed: Array(count).fill(false) };
    const alive = (s, id) => Boolean(s.live & (1 << id));

    function blockerFor(s, id, members = group[id]) {
      for (const key of keys[id]) if (alive(s, key)) return key;
      const path = board.arrows[id];
      const rev = Boolean(s.reversed && s.reversed[id]);
      const head = rev ? path[0] : path.at(-1);
      const prev = rev ? path[1] : path.at(-2);
      let dx = head % n - prev % n, dy = Math.floor(head / n) - Math.floor(prev / n);
      for (let i = 0; i < (s.turns[id] || 0); i++) [dx, dy] = [-dy, dx];
      let cell = head;
      const visited = new Set();
      while (true) {
        const x = cell % n + dx, y = Math.floor(cell / n) + dy;
        if (!E.inGrid(n, x, y)) return -1;
        cell = y * n + x;
        if (visited.has(cell)) return -2; // Portal cycle
        visited.add(cell);
        const occupant = owner[cell];
        if (occupant === id) return id;
        if (occupant >= 0 && alive(s, occupant) && !members.includes(occupant)) return occupant;
        if (gate.has(cell) && alive(s, gate.get(cell))) return gate.get(cell);
        if (portal.has(cell)) cell = portal.get(cell);
      }
    }

    function clear(s, id, members = group[id]) {
      return blockerFor(s, id, members) === -1;
    }

    function step(s, { type, id }) {
      if (!Number.isInteger(id) || id < 0 || id >= count || !alive(s, id)) return null;
      if (type === 'rotate' && turnable.has(id)) {
        const turns = s.turns.slice();
        turns[id] = (turns[id] + 1) % 4;
        return { live: s.live, turns, reversed: (s.reversed || Array(count).fill(0)).slice() };
      }
      if (type === 'reverse' && flippable.has(id)) {
        const reversed = (s.reversed || Array(count).fill(false)).slice();
        reversed[id] = !reversed[id];
        return { live: s.live, turns: s.turns.slice(), reversed };
      }
      const members = group[id];
      if (type !== 'escape' || !members.every(a => clear(s, a, members))) return null;
      const turns = s.turns.slice();
      const reversed = (s.reversed || Array(count).fill(false)).slice();
      let live = s.live;
      for (const a of members) { live &= ~(1 << a); turns[a] = 0; reversed[a] = false; }
      return { live, turns, reversed };
    }

    return {
      n, count, board, spec, initial, step, clear, blockerFor,
      group, keys, turnable, flippable, portal, gate, allowedSet,
      alive: (s, id) => alive(s, id)
    };
  }

  function stateKey(s) {
    return s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');
  }

  function solve(puzzle, limit = 100000) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    if (!puzzle.initial.live) return { status: 'solved', actions: [], visited: 1 };
    const records = [{ state: puzzle.initial, parent: -1 }], seen = new Set();
    seen.add(stateKey(puzzle.initial));
    for (let i = 0; i < records.length; i++) {
      for (let id = 0; id < puzzle.count; id++) {
        for (const type of ['escape', 'rotate', 'reverse']) {
          const action = { type, id }, state = puzzle.step(records[i].state, action);
          if (!state || seen.has(stateKey(state))) continue;
          if (!state.live) {
            const actions = [action];
            for (let at = i; records[at].parent >= 0; at = records[at].parent) actions.push(records[at].action);
            actions.reverse();
            const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
            if (end.live) throw Error('Witness replay failed');
            return { status: 'solved', actions, visited: seen.size };
          }
          if (seen.size >= limit) return { status: 'budget', visited: seen.size };
          seen.add(stateKey(state));
          records.push({ state, parent: i, action });
        }
      }
    }
    return { status: 'deadlock', visited: seen.size };
  }

  // R002-04K research copy. Relaxed-board orientation table:
  // D[id][turns * 2 + reversed] = fewest rotate/reverse moves arrow id needs before its ray is clear on the
  // relaxed board where only its own linked group is live (every other arrow, its lock keys and its gates are
  // removed). Infinity means the arrow can never escape (key inside its own group, self-hit or portal cycle in
  // every reachable orientation, or a gate keyed by its own group on every reachable ray).
  function relaxedTable(puzzle) {
    const D = [];
    for (let id = 0; id < puzzle.count; id++) {
      const members = puzzle.group[id];
      let mask = 0;
      for (const m of members) mask |= 1 << m;
      const ok = [];
      for (let o = 0; o < 8; o++) {
        const turns = Array(puzzle.count).fill(0), reversed = Array(puzzle.count).fill(false);
        turns[id] = o >> 1; reversed[id] = Boolean(o & 1);
        ok.push(puzzle.clear({ live: mask, turns, reversed }, id, members));
      }
      const row = Array(8).fill(Infinity);
      for (let o = 0; o < 8; o++) for (let p = 0; p < 8; p++) if (ok[p]) {
        const dt = ((p >> 1) - (o >> 1) + 4) % 4, dr = (p & 1) !== (o & 1) ? 1 : 0;
        if (dt && !puzzle.turnable.has(id)) continue;
        if (dr && !puzzle.flippable.has(id)) continue;
        if (dt + dr < row[o]) row[o] = dt + dr;
      }
      D.push(row);
    }
    return D;
  }

  const orientOf = (s, m) => ((s.turns[m] || 0) << 1) | (s.reversed && s.reversed[m] ? 1 : 0);

  // Additive pattern database over disjoint pairs of linked groups (research only).
  // Pattern value = exact distance on the real puzzle with the live mask restricted to the pattern's arrows,
  // which is exactly the relaxed board for that pattern. maxAbstract caps the enumerated space per pair.
  function pairPatterns(puzzle, reps, D, maxAbstract = 4096) {
    const dom = id => {
      const out = [];
      for (let t = 0; t < (puzzle.turnable.has(id) ? 4 : 1); t++) for (let r = 0; r < (puzzle.flippable.has(id) ? 2 : 1); r++) out.push(t * 2 + r);
      return out;
    };
    let stepCalls = 0, abstractStates = 0, belowSingles = 0;
    const single = (r, s) => {
      let c = 1;
      for (const m of puzzle.group[r]) c += D[m][orientOf(s, m)];
      return c;
    };
    const build = groups => {
      const arrows = [].concat(...groups.map(r => puzzle.group[r]));
      if (arrows.length > 9) return null;
      const states = [];
      for (let L = 0; L < 1 << groups.length; L++) {
        const liveArrows = [];
        groups.forEach((r, gi) => { if (L & (1 << gi)) liveArrows.push(...puzzle.group[r]); });
        let combos = [[]];
        for (const a of liveArrows) combos = [].concat(...combos.map(c => dom(a).map(o => c.concat([[a, o]]))));
        for (const c of combos) {
          if (states.length >= maxAbstract) return null;
          let live = 0;
          const turns = Array(puzzle.count).fill(0), reversed = Array(puzzle.count).fill(false);
          for (const [a, o] of c) { live |= 1 << a; turns[a] = o >> 1; reversed[a] = Boolean(o & 1); }
          states.push({ live, turns, reversed });
        }
      }
      const code = s => {
        let x = 0;
        for (let i = arrows.length - 1; i >= 0; i--) {
          const a = arrows[i];
          x = x * 9 + ((s.live & (1 << a)) ? 1 + orientOf(s, a) : 0);
        }
        return x;
      };
      const index = new Map(states.map((s, i) => [code(s), i]));
      const rev = states.map(() => []);
      states.forEach((s, i) => {
        for (const a of arrows) if (s.live & (1 << a)) for (const type of ['escape', 'rotate', 'reverse']) {
          if (type === 'escape' && a !== Math.min(...puzzle.group[a])) continue;
          stepCalls++;
          const ns = puzzle.step(s, { type, id: a });
          if (ns) rev[index.get(code(ns))].push(i);
        }
      });
      abstractStates += states.length;
      const dist = new Map();
      const goal = index.get(0), q = [goal];
      const d = states.map(() => Infinity); d[goal] = 0;
      for (let i = 0; i < q.length; i++) for (const p of rev[q[i]]) if (d[p] === Infinity) { d[p] = d[q[i]] + 1; q.push(p); }
      let gainCount = 0;
      states.forEach((s, i) => {
        dist.set(code(s), d[i]);
        const base = groups.reduce((acc, r) => acc + ((s.live & (1 << r)) ? single(r, s) : 0), 0);
        if (d[i] < base) belowSingles++;
        if (d[i] > base) gainCount++;
      });
      return { groups, arrows, code, dist, gainCount };
    };
    const candidates = [];
    for (let i = 0; i < reps.length; i++) for (let j = i + 1; j < reps.length; j++) {
      const p = build([reps[i], reps[j]]);
      if (!p) continue;
      const s0 = puzzle.initial;
      const v0 = p.dist.get(p.code(s0));
      const base = single(reps[i], s0) + single(reps[j], s0);
      p.gain0 = v0 === undefined ? 0 : v0 === Infinity ? 1e9 : v0 - base;
      candidates.push(p);
    }
    // Greedy disjoint matching: largest gain at the start state first, then most abstract states with gain.
    candidates.sort((a, b) => b.gain0 - a.gain0 || b.gainCount - a.gainCount || a.groups[0] - b.groups[0] || a.groups[1] - b.groups[1]);
    const used = new Set(), parts = [];
    for (const p of candidates) {
      if (p.gainCount === 0) continue;
      if (used.has(p.groups[0]) || used.has(p.groups[1])) continue;
      used.add(p.groups[0]); used.add(p.groups[1]); parts.push(p);
    }
    const singles = reps.filter(r => !used.has(r));
    return { parts, singles, stepCalls, abstractStates, belowSingles, pairsBuilt: candidates.length };
  }

  // kind: 'prod' (production h), 'relaxed' (h2), 'relaxedMax' (max(h2, prod)), 'pdb', 'pdbMax'.
  function makeHeuristic(puzzle, kind = 'relaxedMax', info = {}) {
    const reps = [];
    const seenRep = new Set();
    for (let i = 0; i < puzzle.count; i++) {
      const r = Math.min(...puzzle.group[i]);
      if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); }
    }
    info.clearCalls = 0;
    const groupClear = (s, r) => {
      const members = puzzle.group[r];
      for (let m = 0; m < members.length; m++) {
        info.clearCalls++;
        if (!puzzle.clear(s, members[m], members)) return false;
      }
      return true;
    };
    const anyEscape = s => {
      for (let i = 0; i < reps.length; i++) if ((s.live & (1 << reps[i])) && groupClear(s, reps[i])) return true;
      return false;
    };
    if (kind === 'prod') {
      return s => {
        if (!s.live) return 0;
        let groups = 0, any = false;
        for (let i = 0; i < reps.length; i++) {
          const r = reps[i];
          if (s.live & (1 << r)) {
            groups++;
            if (!any && groupClear(s, r)) any = true;
          }
        }
        return groups + (any ? 0 : 1);
      };
    }
    const D = relaxedTable(puzzle);
    info.tableClearCalls = 8 * puzzle.count;
    if (kind === 'relaxed' || kind === 'relaxedMax') {
      const withMax = kind === 'relaxedMax';
      return s => {
        if (!s.live) return 0;
        let h = 0, groups = 0;
        for (let i = 0; i < reps.length; i++) {
          const r = reps[i];
          if (!(s.live & (1 << r))) continue;
          groups++; h++;
          const members = puzzle.group[r];
          for (let k = 0; k < members.length; k++) {
            const d = D[members[k]][orientOf(s, members[k])];
            if (d === Infinity) return Infinity;
            h += d;
          }
        }
        if (withMax && h === groups && !anyEscape(s)) h++;
        return h;
      };
    }
    if (kind === 'pdb' || kind === 'pdbMax') {
      const pat = pairPatterns(puzzle, reps, D, info.maxAbstract || 4096);
      Object.assign(info, { pdbParts: pat.parts.length, pdbSingles: pat.singles.length, pdbStepCalls: pat.stepCalls, pdbAbstractStates: pat.abstractStates, pdbPairsBuilt: pat.pairsBuilt, pdbBelowSingles: pat.belowSingles });
      const withMax = kind === 'pdbMax';
      return s => {
        if (!s.live) return 0;
        let h = 0, groups = 0;
        for (const p of pat.parts) {
          const v = p.dist.get(p.code(s));
          if (v === Infinity) return Infinity;
          for (const r of p.groups) if (s.live & (1 << r)) {
            groups++;
            if (v === undefined) {
              h++;
              for (const m of puzzle.group[r]) { const d = D[m][orientOf(s, m)]; if (d === Infinity) return Infinity; h += d; }
            }
          }
          if (v !== undefined) h += v;
        }
        for (const r of pat.singles) {
          if (!(s.live & (1 << r))) continue;
          groups++; h++;
          for (const m of puzzle.group[r]) {
            const d = D[m][orientOf(s, m)];
            if (d === Infinity) return Infinity;
            h += d;
          }
        }
        if (withMax && h === groups && !anyEscape(s)) h++;
        return h;
      };
    }
    throw Error('Unknown heuristic ' + kind);
  }

  // opts.heuristic: kind string (see makeHeuristic) or a function s => h; opts.tieBreak: 'lowG' (production) | 'highG'.
  // States with h = Infinity are provably unable to finish; they are counted in visited but never queued.
  function solveAStar(puzzle, limit = 100000, opts = {}) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    const info = { maxAbstract: opts.maxAbstract };
    const heuristic = typeof opts.heuristic === 'function' ? opts.heuristic : makeHeuristic(puzzle, opts.heuristic || 'relaxedMax', info);
    let expanded = 0, pruned = 0, heuristicCalls = 0;
    const H = s => { heuristicCalls++; return heuristic(s); };
    const stats = () => ({ expanded, pruned, heuristicCalls, info });
    const h0 = H(puzzle.initial);
    if (h0 === Infinity) return { status: 'deadlock', visited: 1, ...stats() };
    const nodes = [{ state: puzzle.initial, g: 0, f: h0, parent: -1, action: null }];
    const bestG = new Map([[stateKey(puzzle.initial), 0]]);
    // Binary min-heap ordered by (f, g) for O(log N) priority extraction.
    const heap = [0];
    const highG = opts.tieBreak === 'highG';
    const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && (highG ? nodes[i].g > nodes[j].g : nodes[i].g < nodes[j].g));
    const push = v => {
      let i = heap.length;
      heap.push(v);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(heap[i], heap[p])) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0, len = heap.length;
        while (true) {
          let l = (i << 1) + 1, r = l + 1, best = i;
          if (l < len && less(heap[l], heap[best])) best = l;
          if (r < len && less(heap[r], heap[best])) best = r;
          if (best === i) break;
          const tmp = heap[i]; heap[i] = heap[best]; heap[best] = tmp;
          i = best;
        }
      }
      return top;
    };
    while (heap.length) {
      const idx = pop();
      const cur = nodes[idx];
      if (cur.g > bestG.get(stateKey(cur.state))) continue;
      expanded++;
      if (!cur.state.live) {
        const actions = [];
        for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
        actions.reverse();
        const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
        if (end.live) throw Error('Witness replay failed');
        return { status: 'solved', actions, visited: bestG.size, ...stats() };
      }
      for (let id = 0; id < puzzle.count; id++) {
        if (!(cur.state.live & (1 << id))) continue;
        const rep = Math.min(...puzzle.group[id]);
        for (const type of ['escape', 'rotate', 'reverse']) {
          if (type === 'escape' && id !== rep) continue;
          const action = { type, id }, next = puzzle.step(cur.state, action);
          if (!next) continue;
          const k = stateKey(next), ng = cur.g + 1;
          if (ng < (bestG.get(k) ?? Infinity)) {
            if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size, ...stats() };
            bestG.set(k, ng);
            const h = H(next);
            if (h === Infinity) { pruned++; continue; }
            const ni = nodes.length;
            nodes.push({ state: next, g: ng, f: ng + h, parent: idx, action });
            push(ni);
          }
        }
      }
    }
    return { status: 'deadlock', visited: bestG.size, ...stats() };
  }

  // deadEndCount counts only proven dead ends: states whose whole future was expanded without a win.
  // When stateLimit cuts the search, states that can reach the unexpanded frontier are reported as
  // undeterminedStates instead of dead ends, and truncated is true.
  function analyzeSolvability(puzzle, stateLimit = 5000) {
    const bfs = solve(puzzle, stateLimit);
    if (bfs.status === 'deadlock') {
      return { hasSolution: false, allReachableSolvable: false, exploredStates: bfs.visited, deadEndCount: bfs.visited, undeterminedStates: 0, truncated: false, recoverableViaUndoOrRestart: false };
    }
    if (bfs.status !== 'solved') {
      return { hasSolution: false, allReachableSolvable: false, exploredStates: bfs.visited, deadEndCount: 0, undeterminedStates: bfs.visited, truncated: true, recoverableViaUndoOrRestart: false };
    }
    const states = new Map(), expanded = new Set(), rev = new Map();
    const k0 = stateKey(puzzle.initial);
    states.set(k0, puzzle.initial);
    const q = [k0];
    for (let i = 0; i < q.length; i++) {
      const k = q[i], s = states.get(k);
      let complete = true;
      if (s.live) {
        for (let id = 0; id < puzzle.count; id++) {
          for (const type of ['escape', 'rotate', 'reverse']) {
            const ns = puzzle.step(s, { type, id });
            if (!ns) continue;
            const nk = stateKey(ns);
            if (!states.has(nk)) {
              if (states.size >= stateLimit) { complete = false; continue; }
              states.set(nk, ns);
              q.push(nk);
            }
            if (!rev.has(nk)) rev.set(nk, []);
            rev.get(nk).push(k);
          }
        }
      }
      if (complete) expanded.add(k);
    }
    const reverseClosure = seeds => {
      const seen = new Set(seeds), rq = [...seeds];
      for (let i = 0; i < rq.length; i++) {
        for (const u of rev.get(rq[i]) || []) if (!seen.has(u)) { seen.add(u); rq.push(u); }
      }
      return seen;
    };
    const canWin = reverseClosure([...states].filter(([, s]) => !s.live).map(([k]) => k));
    const mayWin = reverseClosure([...states.keys()].filter(k => !expanded.has(k)));
    let deadEndCount = 0, undeterminedStates = 0;
    for (const k of states.keys()) {
      if (canWin.has(k)) continue;
      if (mayWin.has(k)) undeterminedStates++;
      else deadEndCount++;
    }
    const truncated = expanded.size < states.size;
    return { hasSolution: true, allReachableSolvable: !truncated && deadEndCount === 0, exploredStates: states.size, deadEndCount, undeterminedStates, truncated, recoverableViaUndoOrRestart: deadEndCount > 0 };
  }

  function createSession(puzzle, unlimited = false) {
    let cur = {
      live: Array(puzzle.count).fill(true),
      turns: puzzle.initial.turns.slice(),
      reversed: puzzle.initial.reversed.slice(),
      lives: 3,
      paused: false,
      serial: 0,
      history: []
    };
    const rawFromUi = st => {
      let mask = 0;
      for (let i = 0; i < puzzle.count; i++) if (st.live[i]) mask |= (1 << i);
      return { live: mask, turns: st.turns.slice(), reversed: st.reversed.slice() };
    };
    const uiFromRaw = (raw, lives, paused, serial, history) => ({
      live: Array.from({ length: puzzle.count }, (_, i) => Boolean(raw.live & (1 << i))),
      turns: raw.turns.slice(),
      reversed: raw.reversed.slice(),
      lives, paused, serial, history
    });
    const isPlaying = st => st.lives > 0 && !st.paused && st.live.includes(true);
    function dispatch(cmd) {
      if (!cmd || cmd.seq !== cur.serial + 1 || !Number.isSafeInteger(cmd.seq)) return { state: cur, event: 'ignored', blocker: -1 };
      const { type, id } = cmd;
      if (type === 'restart') {
        cur = uiFromRaw(puzzle.initial, 3, false, cmd.seq, []);
        return { state: cur, event: 'restarted', blocker: -1 };
      }
      if (type === 'pause') {
        if (!isPlaying(cur)) return { state: cur, event: 'ignored', blocker: -1 };
        cur = { ...cur, paused: true, serial: cmd.seq };
        return { state: cur, event: 'paused', blocker: -1 };
      }
      if (type === 'resume') {
        if (!cur.paused) return { state: cur, event: 'ignored', blocker: -1 };
        cur = { ...cur, paused: false, serial: cmd.seq };
        return { state: cur, event: 'resumed', blocker: -1 };
      }
      if (type === 'undo') {
        if (cur.paused || !cur.history.length) return { state: cur, event: 'ignored', blocker: -1 };
        const last = cur.history.at(-1);
        cur = { ...last.snapshot, serial: cmd.seq, history: cur.history.slice(0, -1) };
        return { state: cur, event: 'undone', blocker: -1 };
      }
      if (!isPlaying(cur) || !Number.isInteger(id) || id < 0 || id >= puzzle.count || !cur.live[id]) {
        return { state: cur, event: 'ignored', blocker: -1 };
      }
      const raw = rawFromUi(cur);
      if (type === 'rotate' || type === 'reverse') {
        const nextRaw = puzzle.step(raw, { type, id });
        if (!nextRaw) return { state: cur, event: 'ignored', blocker: -1 };
        const snap = { live: cur.live.slice(), turns: cur.turns.slice(), reversed: cur.reversed.slice(), lives: cur.lives, paused: cur.paused };
        cur = uiFromRaw(nextRaw, cur.lives, false, cmd.seq, [...cur.history, { id, type, lives: cur.lives, snapshot: snap }]);
        return { state: cur, event: type === 'rotate' ? 'rotated' : 'reversed', blocker: -1 };
      }
      if (type === 'attempt' || type === 'escape') {
        const nextRaw = puzzle.step(raw, { type: 'escape', id });
        if (nextRaw) {
          const snap = { live: cur.live.slice(), turns: cur.turns.slice(), reversed: cur.reversed.slice(), lives: cur.lives, paused: cur.paused };
          cur = uiFromRaw(nextRaw, cur.lives, false, cmd.seq, [...cur.history, { id, type: 'escape', lives: cur.lives, snapshot: snap }]);
          return { state: cur, event: 'removed', blocker: -1 };
        }
        const blocker = puzzle.blockerFor(raw, id);
        if (unlimited) {
          cur = { ...cur, serial: cmd.seq };
          return { state: cur, event: 'blocked', blocker };
        }
        const snap = { live: cur.live.slice(), turns: cur.turns.slice(), reversed: cur.reversed.slice(), lives: cur.lives, paused: cur.paused };
        cur = { ...cur, lives: Math.max(0, cur.lives - 1), serial: cmd.seq, history: [...cur.history, { id, type: 'blocked', lives: cur.lives, snapshot: snap }] };
        return { state: cur, event: 'blocked', blocker };
      }
      return { state: cur, event: 'ignored', blocker: -1 };
    }
    function hint() {
      if (!isPlaying(cur)) return { id: -1, type: 'none' };
      const raw = rawFromUi(cur);
      for (let id = 0; id < puzzle.count; id++) if (raw.live & (1 << id)) {
        if (puzzle.step(raw, { type: 'escape', id })) return { id, type: 'escape' };
      }
      const seen = new Set([stateKey(raw)]), q = [];
      for (let id = 0; id < puzzle.count; id++) if (raw.live & (1 << id)) {
        for (const t of ['rotate', 'reverse', 'escape']) {
          const ns = puzzle.step(raw, { type: t, id });
          if (!ns) continue;
          if (!ns.live) return { id, type: t };
          const k = stateKey(ns);
          if (!seen.has(k)) { seen.add(k); q.push({ st: ns, first: { id, type: t } }); }
        }
      }
      for (let i = 0; i < q.length && seen.size < 4000; i++) {
        for (let id = 0; id < puzzle.count; id++) if (q[i].st.live & (1 << id)) {
          for (const t of ['escape', 'rotate', 'reverse']) {
            const ns = puzzle.step(q[i].st, { type: t, id });
            if (!ns) continue;
            if (!ns.live) return q[i].first;
            const k = stateKey(ns);
            if (!seen.has(k)) { seen.add(k); q.push({ st: ns, first: q[i].first }); }
          }
        }
      }
      return { id: -1, type: 'none' };
    }
    return { getState: () => cur, dispatch, hint };
  }

  return { compile, solve, solveAStar, analyzeSolvability, createSession, relaxedTable, makeHeuristic, stateKey };
})();
if (typeof module !== 'undefined') module.exports = Mechanics;
