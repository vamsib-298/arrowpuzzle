'use strict';
// R002-04B research copy of app/src/main/assets/mechanics.js with escape-first pruning in solveAStar,
// solve (BFS) and createSession().hint. Only the require path and the marked ESCAPE-FIRST blocks differ.
// solveAStarInstrumented is research-only (metrics); it is not part of the proposed production diff.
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

  // ESCAPE-FIRST helpers. Removing a group never blocks another action (rays, locks and gates only
  // lose blockers), so when some group can escape, an optimal plan starts with that escape.
  function groupReps(puzzle) {
    const reps = [];
    for (let i = 0; i < puzzle.count; i++) if (Math.min(...puzzle.group[i]) === i) reps.push(i);
    return reps;
  }

  // Lowest-representative group that can escape now, with its successor state (null when none can).
  function firstEscape(puzzle, s, reps) {
    for (let i = 0; i < reps.length; i++) {
      const id = reps[i];
      if (!(s.live & (1 << id))) continue;
      const next = puzzle.step(s, { type: 'escape', id });
      if (next) return { action: { type: 'escape', id }, next };
    }
    return null;
  }

  function solve(puzzle, limit = 100000) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    if (!puzzle.initial.live) return { status: 'solved', actions: [], visited: 1 };
    const records = [{ state: puzzle.initial, parent: -1 }], seen = new Set();
    seen.add(stateKey(puzzle.initial));
    const reps = groupReps(puzzle); // ESCAPE-FIRST
    for (let i = 0; i < records.length; i++) {
      const forced = firstEscape(puzzle, records[i].state, reps); // ESCAPE-FIRST
      for (let id = 0; id < puzzle.count; id++) {
        for (const type of ['escape', 'rotate', 'reverse']) {
          if (forced && (type !== 'escape' || id !== forced.action.id)) continue; // ESCAPE-FIRST
          const action = { type, id }, state = forced ? forced.next : puzzle.step(records[i].state, action);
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

  function solveAStar(puzzle, limit = 100000) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    // Distinct linked-group representatives: each live group needs >= 1 escape action.
    const reps = [];
    const seenRep = new Set();
    for (let i = 0; i < puzzle.count; i++) {
      const r = Math.min(...puzzle.group[i]);
      if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); }
    }
    // Admissible & consistent heuristic: live linked groups + 1 if no group can escape now.
    const heuristic = s => {
      if (!s.live) return 0;
      let groups = 0, anyEscape = false;
      for (let i = 0; i < reps.length; i++) {
        const r = reps[i];
        if (s.live & (1 << r)) {
          groups++;
          if (!anyEscape) {
            const members = puzzle.group[r];
            let ok = true;
            for (let m = 0; m < members.length; m++) {
              if (!puzzle.clear(s, members[m], members)) { ok = false; break; }
            }
            if (ok) anyEscape = true;
          }
        }
      }
      return groups + (anyEscape ? 0 : 1);
    };
    const nodes = [{ state: puzzle.initial, g: 0, f: heuristic(puzzle.initial), parent: -1, action: null }];
    const bestG = new Map([[stateKey(puzzle.initial), 0]]);
    // Binary min-heap ordered by (f, g) for O(log N) priority extraction.
    const heap = [0];
    const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g);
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
      if (!cur.state.live) {
        const actions = [];
        for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
        actions.reverse();
        const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
        if (end.live) throw Error('Witness replay failed');
        return { status: 'solved', actions, visited: bestG.size };
      }
      const forced = firstEscape(puzzle, cur.state, reps); // ESCAPE-FIRST
      for (let id = 0; id < puzzle.count; id++) {
        if (!(cur.state.live & (1 << id))) continue;
        for (const type of ['escape', 'rotate', 'reverse']) {
          // ESCAPE-FIRST: expand only the lowest enabled escape; otherwise only rotations/reversals
          // (firstEscape already showed that no group can escape).
          if (forced ? type !== 'escape' || id !== forced.action.id : type === 'escape') continue;
          const action = { type, id }, next = type === 'escape' ? forced.next : puzzle.step(cur.state, action);
          if (!next) continue;
          const k = stateKey(next), ng = cur.g + 1;
          if (ng < (bestG.get(k) ?? Infinity)) {
            if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
            bestG.set(k, ng);
            const ni = nodes.length;
            nodes.push({ state: next, g: ng, f: ng + heuristic(next), parent: idx, action });
            push(ni);
          }
        }
      }
    }
    return { status: 'deadlock', visited: bestG.size };
  }

  // Research-only twin of solveAStar with counters. prune=false reproduces the production expansion
  // exactly, prune=true the ESCAPE-FIRST expansion above; the benchmark checks both are output-identical.
  // snapAt > 0 records the counters at the exact point where a run with limit = snapAt returns 'budget'.
  function solveAStarInstrumented(puzzle, limit = 100000, prune = true, snapAt = 0) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    const reps = [];
    const seenRep = new Set();
    for (let i = 0; i < puzzle.count; i++) {
      const r = Math.min(...puzzle.group[i]);
      if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); }
    }
    const stats = { expanded: 0, generated: 0, pushed: 1, peakOpen: 1, stale: 0, forcedExpansions: 0, stepCalls: 0 };
    const step = (s, a) => { stats.stepCalls++; return puzzle.step(s, a); };
    const heuristic = s => {
      if (!s.live) return 0;
      let groups = 0, anyEscape = false;
      for (let i = 0; i < reps.length; i++) {
        const r = reps[i];
        if (s.live & (1 << r)) {
          groups++;
          if (!anyEscape) {
            const members = puzzle.group[r];
            let ok = true;
            for (let m = 0; m < members.length; m++) {
              if (!puzzle.clear(s, members[m], members)) { ok = false; break; }
            }
            if (ok) anyEscape = true;
          }
        }
      }
      return groups + (anyEscape ? 0 : 1);
    };
    const nodes = [{ state: puzzle.initial, g: 0, f: heuristic(puzzle.initial), parent: -1, action: null }];
    const bestG = new Map([[stateKey(puzzle.initial), 0]]);
    const heap = [0];
    const less = (i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g);
    const push = v => {
      let i = heap.length;
      heap.push(v);
      if (heap.length > stats.peakOpen) stats.peakOpen = heap.length;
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
    let snap = null;
    const done = r => Object.assign(r, stats, { nodes: nodes.length }, snap ? { snap } : {});
    while (heap.length) {
      const idx = pop();
      const cur = nodes[idx];
      if (cur.g > bestG.get(stateKey(cur.state))) { stats.stale++; continue; }
      if (!cur.state.live) {
        const actions = [];
        for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
        actions.reverse();
        const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
        if (end.live) throw Error('Witness replay failed');
        return done({ status: 'solved', actions, visited: bestG.size });
      }
      stats.expanded++;
      let forced = null;
      if (prune) {
        for (let i = 0; i < reps.length && !forced; i++) {
          const id = reps[i];
          if (!(cur.state.live & (1 << id))) continue;
          const next = step(cur.state, { type: 'escape', id });
          if (next) forced = { action: { type: 'escape', id }, next };
        }
        if (forced) stats.forcedExpansions++;
      }
      for (let id = 0; id < puzzle.count; id++) {
        if (!(cur.state.live & (1 << id))) continue;
        const rep = Math.min(...puzzle.group[id]);
        for (const type of ['escape', 'rotate', 'reverse']) {
          if (prune) {
            if (forced ? type !== 'escape' || id !== forced.action.id : type === 'escape') continue;
          } else if (type === 'escape' && id !== rep) continue;
          const action = { type, id }, next = prune && type === 'escape' ? forced.next : step(cur.state, action);
          if (!next) continue;
          stats.generated++;
          const k = stateKey(next), ng = cur.g + 1;
          if (ng < (bestG.get(k) ?? Infinity)) {
            if (snapAt && !snap && !bestG.has(k) && bestG.size >= snapAt) snap = { ...stats, nodes: nodes.length, visited: bestG.size };
            if (!bestG.has(k) && bestG.size >= limit) return done({ status: 'budget', visited: bestG.size });
            bestG.set(k, ng);
            const ni = nodes.length;
            nodes.push({ state: next, g: ng, f: ng + heuristic(next), parent: idx, action });
            stats.pushed++;
            push(ni);
          }
        }
      }
    }
    return done({ status: 'deadlock', visited: bestG.size });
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
      const hintReps = groupReps(puzzle); // ESCAPE-FIRST
      for (let i = 0; i < q.length && seen.size < 4000; i++) {
        const forced = firstEscape(puzzle, q[i].st, hintReps); // ESCAPE-FIRST
        for (let id = 0; id < puzzle.count; id++) if (q[i].st.live & (1 << id)) {
          for (const t of ['escape', 'rotate', 'reverse']) {
            if (forced ? t !== 'escape' || id !== forced.action.id : t === 'escape') continue; // ESCAPE-FIRST
            const ns = t === 'escape' ? forced.next : puzzle.step(q[i].st, { type: t, id });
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

  return { compile, solve, solveAStar, analyzeSolvability, createSession, solveAStarInstrumented, stateKey };
})();
if (typeof module !== 'undefined') module.exports = Mechanics;
