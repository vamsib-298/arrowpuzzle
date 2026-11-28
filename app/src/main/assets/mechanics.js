'use strict';
const Mechanics = (() => {
  const E = typeof module === 'undefined' ? Engine : require('./engine.js');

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

  function solveAStar(puzzle, limit = 100000) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    const popCount = x => { let c = 0; while (x) { x &= x - 1; c++; } return c; };
    const nodes = [{ state: puzzle.initial, g: 0, f: popCount(puzzle.initial.live), parent: -1, action: null }];
    const bestG = new Map([[stateKey(puzzle.initial), 0]]);
    const open = [0];
    while (open.length) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (nodes[open[i]].f < nodes[open[bestPos]].f || (nodes[open[i]].f === nodes[open[bestPos]].f && nodes[open[i]].g < nodes[open[bestPos]].g)) bestPos = i;
      }
      const idx = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();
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
      for (let id = 0; id < puzzle.count; id++) {
        for (const type of ['escape', 'rotate', 'reverse']) {
          const action = { type, id }, next = puzzle.step(cur.state, action);
          if (!next) continue;
          const k = stateKey(next), ng = cur.g + 1;
          if (ng < (bestG.get(k) ?? Infinity)) {
            if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
            bestG.set(k, ng);
            const ni = nodes.length;
            nodes.push({ state: next, g: ng, f: ng + popCount(next.live), parent: idx, action });
            open.push(ni);
          }
        }
      }
    }
    return { status: 'deadlock', visited: bestG.size };
  }

  function analyzeSolvability(puzzle, stateLimit = 5000) {
    const bfs = solve(puzzle, stateLimit);
    if (bfs.status !== 'solved') {
      return { hasSolution: false, allReachableSolvable: false, exploredStates: bfs.visited, deadEndCount: 1, recoverableViaUndoOrRestart: false };
    }
    const states = new Map(), adj = new Map(), rev = new Map();
    const k0 = stateKey(puzzle.initial);
    states.set(k0, puzzle.initial);
    const q = [k0];
    for (let i = 0; i < q.length && states.size < stateLimit; i++) {
      const k = q[i], s = states.get(k), out = [];
      adj.set(k, out);
      if (!s.live) continue;
      for (let id = 0; id < puzzle.count; id++) {
        for (const type of ['escape', 'rotate', 'reverse']) {
          const ns = puzzle.step(s, { type, id });
          if (!ns) continue;
          const nk = stateKey(ns);
          out.push(nk);
          if (!rev.has(nk)) rev.set(nk, []);
          rev.get(nk).push(k);
          if (!states.has(nk) && states.size < stateLimit) { states.set(nk, ns); q.push(nk); }
        }
      }
    }
    const canWin = new Set(), rq = [];
    for (const [k, s] of states) if (!s.live) { canWin.add(k); rq.push(k); }
    for (let i = 0; i < rq.length; i++) {
      for (const u of rev.get(rq[i]) || []) if (!canWin.has(u)) { canWin.add(u); rq.push(u); }
    }
    let deadEndCount = 0;
    for (const k of states.keys()) if (!canWin.has(k)) deadEndCount++;
    return { hasSolution: true, allReachableSolvable: deadEndCount === 0, exploredStates: states.size, deadEndCount, recoverableViaUndoOrRestart: deadEndCount > 0 };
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

  return { compile, solve, solveAStar, analyzeSolvability, createSession };
})();
if (typeof module !== 'undefined') module.exports = Mechanics;
