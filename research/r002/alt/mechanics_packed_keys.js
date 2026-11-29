'use strict';
// R002-04H research COPY of app/src/main/assets/mechanics.js (working tree, sha256 A67C45C4...F88CD6 at copy time).
// Changes: engine.js require path; packed state keys in solve/solveAStar/analyzeSolvability/hint;
// extra benchmark variants (solveAStarVariant). Never imported by production.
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

  // ---------------------------------------------------------------------------------------------
  // R002-04H research copy: packed integer state keys (production mechanics.js is unchanged).
  // Layout: word0 = live mask (count bits) + turn fields (2 bits) + reverse fields (1 bit) while
  // word0 stays <= 53 bits; remaining fields go to word1. 'full' stores a turn and a reverse field
  // for every arrow (no invariant needed). 'compact' stores them only for puzzle.turnable /
  // puzzle.flippable: step() changes turns[i] only for turnable i, reversed[i] only for flippable i,
  // escape resets both to 0/false and the initial state is all 0/false, so the omitted fields are
  // constant on every reachable state and the compact key is injective on reachable states.
  // ---------------------------------------------------------------------------------------------
  const TYPES = ['escape', 'rotate', 'reverse'];
  const POW2 = Array.from({ length: 128 }, (_, i) => 2 ** i);

  function makePacker(puzzle, mode = 'compact') {
    const count = puzzle.count;
    const all = Array.from({ length: count }, (_, i) => i);
    const turnIds = mode === 'full' ? all : [...puzzle.turnable].sort((a, b) => a - b);
    const revIds = mode === 'full' ? all : [...puzzle.flippable].sort((a, b) => a - b);
    const fields = [[], []], used = [count, 0];
    const place = (kind, id, width) => {
      const w = used[0] + width <= 53 ? 0 : 1;
      fields[w].push({ kind, id, mul: POW2[used[w]], radix: 1 << width });
      used[w] += width;
    };
    turnIds.forEach(id => place(0, id, 2));
    revIds.forEach(id => place(1, id, 1));
    const bits = used[0] + used[1];
    if (used[1] > 53) return { mode, bits, words: 0, key: stateKey, lo: null, hi: null, decode: null };
    const encoder = (list, withLive) => {
      const t = list.filter(f => f.kind === 0), r = list.filter(f => f.kind === 1);
      const tId = Int32Array.from(t, f => f.id), tMul = Float64Array.from(t, f => f.mul);
      const rId = Int32Array.from(r, f => f.id), rMul = Float64Array.from(r, f => f.mul);
      const nt = tId.length, nr = rId.length;
      return s => {
        let k = withLive ? s.live : 0;
        const tv = s.turns, rv = s.reversed;
        for (let j = 0; j < nt; j++) k += tv[tId[j]] * tMul[j];
        if (rv) for (let j = 0; j < nr; j++) if (rv[rId[j]]) k += rMul[j];
        return k;
      };
    };
    const lo = encoder(fields[0], true), hi = encoder(fields[1], false);
    const words = used[1] ? 2 : 1;
    const key = words === 1 ? lo : s => lo(s) + ':' + hi(s);
    const liveRange = POW2[count];
    const decode = (a, b) => {
      const turns = Array(count).fill(0), reversed = Array(count).fill(false);
      for (let w = 0; w < words; w++) {
        const v = w ? b : a;
        for (const f of fields[w]) {
          const x = Math.floor(v / f.mul) % f.radix;
          if (f.kind === 0) turns[f.id] = x; else reversed[f.id] = x === 1;
        }
      }
      return { live: a % liveRange, turns, reversed };
    };
    return { mode, bits, words, key, lo, hi, decode, liveRange };
  }

  function splitmix32(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x9e3779b9) >>> 0;
      let z = s;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) | 0;
    };
  }

  // Variant A: production solveAStar with stateKey replaced by a packed key and the key cached per node.
  function solveAStarMap(puzzle, limit = 100000, mode = 'compact') {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    const key = makePacker(puzzle, mode).key;
    const reps = [];
    const seenRep = new Set();
    for (let i = 0; i < puzzle.count; i++) {
      const r = Math.min(...puzzle.group[i]);
      if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); }
    }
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
    const k0 = key(puzzle.initial);
    const nodes = [{ state: puzzle.initial, k: k0, g: 0, f: heuristic(puzzle.initial), parent: -1, action: null }];
    const bestG = new Map([[k0, 0]]);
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
      if (cur.g > bestG.get(cur.k)) continue;
      if (!cur.state.live) {
        const actions = [];
        for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
        actions.reverse();
        const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
        if (end.live) throw Error('Witness replay failed');
        return { status: 'solved', actions, visited: bestG.size };
      }
      for (let id = 0; id < puzzle.count; id++) {
        if (!(cur.state.live & (1 << id))) continue;
        const rep = Math.min(...puzzle.group[id]);
        for (const type of TYPES) {
          if (type === 'escape' && id !== rep) continue;
          const action = { type, id }, next = puzzle.step(cur.state, action);
          if (!next) continue;
          const k = key(next), ng = cur.g + 1;
          if (ng < (bestG.get(k) ?? Infinity)) {
            if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
            bestG.set(k, ng);
            const ni = nodes.length;
            nodes.push({ state: next, k, g: ng, f: ng + heuristic(next), parent: idx, action });
            push(ni);
          }
        }
      }
    }
    return { status: 'deadlock', visited: bestG.size };
  }

  // Variants B/C: no per-node state objects. Nodes live in typed arrays, the open list is an
  // Int32Array binary heap with the same (f, g) order and sift rules as production, and the state is
  // decoded from its packed key when a node is expanded. closed = 'map' uses Map<packedKey, g>;
  // closed = 'zobrist' uses an open-addressing table indexed by a 64-bit Zobrist hash (two int32
  // halves, updated incrementally per action) and every hash hit is verified against the stored
  // exact packed state, so identity never rests on the hash alone.
  function solveAStarTyped(puzzle, limit = 100000, closed = 'zobrist', stats = null) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    const count = puzzle.count;
    const pk = makePacker(puzzle, 'compact');
    if (!pk.decode) throw Error('State does not fit two packed words');
    const two = pk.words === 2, liveRange = pk.liveRange;
    const reps = [];
    const seenRep = new Set();
    for (let i = 0; i < count; i++) {
      const r = Math.min(...puzzle.group[i]);
      if (!seenRep.has(r)) { seenRep.add(r); reps.push(r); }
    }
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
    const acts = TYPES.map(type => Array.from({ length: count }, (_, id) => Object.freeze({ type, id })));
    const zob = closed === 'zobrist';
    // Zobrist tables: index 4*id + t for turns (t = 0 contributes 0), live and reverse per arrow.
    const rnd = splitmix32(0x4a04);
    const LZl = new Int32Array(count), LZh = new Int32Array(count), RZl = new Int32Array(count), RZh = new Int32Array(count);
    const TZl = new Int32Array(4 * count), TZh = new Int32Array(4 * count);
    for (let i = 0; i < count; i++) {
      LZl[i] = rnd(); LZh[i] = rnd(); RZl[i] = rnd(); RZh[i] = rnd();
      for (let t = 1; t < 4; t++) { TZl[4 * i + t] = rnd(); TZh[4 * i + t] = rnd(); }
    }
    let zl = 0, zh = 0;
    const zobristOf = s => {
      let a = 0, b = 0;
      for (let i = 0; i < count; i++) if (s.live & (1 << i)) {
        a ^= LZl[i] ^ TZl[4 * i + s.turns[i]]; b ^= LZh[i] ^ TZh[4 * i + s.turns[i]];
        if (s.reversed[i]) { a ^= RZl[i]; b ^= RZh[i]; }
      }
      zl = a; zh = b;
    };
    // State store (one entry per distinct state) and closed set.
    let scap = 64, ssize = 0;
    let SLo = new Float64Array(scap), SHi = two ? new Float64Array(scap) : null, SG = new Int32Array(scap);
    let SZl = zob ? new Int32Array(scap) : null, SZh = zob ? new Int32Array(scap) : null;
    let tcap = 128, tmask = tcap - 1, slots = zob ? new Int32Array(tcap) : null;
    const map = zob ? null : new Map();
    let fullHashCollisions = 0, probes = 0;
    const growStates = () => {
      scap *= 2;
      const g = (a, T) => { const b = new T(scap); b.set(a); return b; };
      SLo = g(SLo, Float64Array); if (two) SHi = g(SHi, Float64Array); SG = g(SG, Int32Array);
      if (zob) { SZl = g(SZl, Int32Array); SZh = g(SZh, Int32Array); }
    };
    const rehash = () => {
      tcap *= 2; tmask = tcap - 1; slots = new Int32Array(tcap);
      for (let s = 0; s < ssize; s++) {
        let i = SZl[s] & tmask;
        while (slots[i] !== 0) i = (i + 1) & tmask;
        slots[i] = s + 1;
      }
    };
    // Returns the state index, or -1 - slot when absent (zobrist) / -1 (map).
    const find = (lo, hi) => {
      if (!zob) { const s = map.get(two ? lo + ':' + hi : lo); return s === undefined ? -1 : s; }
      let i = zl & tmask;
      while (true) {
        probes++;
        const e = slots[i];
        if (e === 0) return -1 - i;
        const s = e - 1;
        if (SZl[s] === zl && SZh[s] === zh) {
          if (SLo[s] === lo && (!two || SHi[s] === hi)) return s;
          fullHashCollisions++;
        }
        i = (i + 1) & tmask;
      }
    };
    const insert = (lo, hi, g, absent) => {
      if (ssize === scap) growStates();
      const s = ssize++;
      SLo[s] = lo; if (two) SHi[s] = hi; SG[s] = g;
      if (zob) {
        SZl[s] = zl; SZh[s] = zh; slots[-1 - absent] = s + 1;
        if (ssize * 2 > tcap) rehash();
      } else map.set(two ? lo + ':' + hi : lo, s);
      return s;
    };
    // Node store + typed binary heap (same order and sift rules as production).
    let ncap = 64, nsize = 0;
    let NS = new Int32Array(ncap), NG = new Int32Array(ncap), NF = new Int32Array(ncap), NP = new Int32Array(ncap), NA = new Int32Array(ncap);
    let heap = new Int32Array(ncap), hlen = 0;
    const growNodes = () => {
      ncap *= 2;
      const g = a => { const b = new Int32Array(ncap); b.set(a); return b; };
      NS = g(NS); NG = g(NG); NF = g(NF); NP = g(NP); NA = g(NA); heap = g(heap);
    };
    const less = (i, j) => NF[i] < NF[j] || (NF[i] === NF[j] && NG[i] < NG[j]);
    const push = v => {
      let i = hlen++;
      heap[i] = v;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(heap[i], heap[p])) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0], last = heap[--hlen];
      if (hlen) {
        heap[0] = last;
        let i = 0;
        const len = hlen;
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
    const addNode = (s, g, f, parent, act) => {
      if (nsize === ncap) growNodes();
      const ni = nsize++;
      NS[ni] = s; NG[ni] = g; NF[ni] = f; NP[ni] = parent; NA[ni] = act;
      push(ni);
    };
    const done = res => {
      if (stats) Object.assign(stats, { fullHashCollisions, probes, states: ssize, nodes: nsize, tableCapacity: zob ? tcap : 0, words: pk.words, bits: pk.bits });
      return res;
    };
    const init = puzzle.initial;
    const lo0 = pk.lo(init), hi0 = two ? pk.hi(init) : 0;
    if (zob) zobristOf(init);
    addNode(insert(lo0, hi0, 0, zob ? find(lo0, hi0) : -1), 0, heuristic(init), -1, -1);
    while (hlen) {
      const idx = pop();
      const si = NS[idx], g = NG[idx];
      if (g > SG[si]) continue;
      const lo = SLo[si];
      if (lo % liveRange === 0) {
        const actions = [];
        for (let p = idx; NP[p] >= 0; p = NP[p]) actions.push({ type: TYPES[NA[p] & 3], id: NA[p] >> 2 });
        actions.reverse();
        const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
        if (end.live) throw Error('Witness replay failed');
        return done({ status: 'solved', actions, visited: ssize });
      }
      const cur = pk.decode(lo, two ? SHi[si] : 0);
      const pzl = zob ? SZl[si] : 0, pzh = zob ? SZh[si] : 0;
      const ng = g + 1;
      for (let id = 0; id < count; id++) {
        if (!(cur.live & (1 << id))) continue;
        const rep = Math.min(...puzzle.group[id]);
        for (let t = 0; t < 3; t++) {
          if (t === 0 && id !== rep) continue;
          const next = puzzle.step(cur, acts[t][id]);
          if (!next) continue;
          const nlo = pk.lo(next), nhi = two ? pk.hi(next) : 0;
          if (zob) {
            zl = pzl; zh = pzh;
            if (t === 1) {
              const o = 4 * id + cur.turns[id], q = 4 * id + next.turns[id];
              zl ^= TZl[o] ^ TZl[q]; zh ^= TZh[o] ^ TZh[q];
            } else if (t === 2) { zl ^= RZl[id]; zh ^= RZh[id]; } else {
              const members = puzzle.group[id];
              for (let m = 0; m < members.length; m++) {
                const a = members[m], o = 4 * a + cur.turns[a];
                zl ^= LZl[a] ^ TZl[o]; zh ^= LZh[a] ^ TZh[o];
                if (cur.reversed[a]) { zl ^= RZl[a]; zh ^= RZh[a]; }
              }
            }
            if (stats && stats.checkHash) {
              const il = zl, ih = zh;
              zobristOf(next);
              if (il !== zl || ih !== zh) throw Error('Incremental Zobrist mismatch');
            }
          }
          const s = find(nlo, nhi);
          if (s >= 0) {
            if (ng >= SG[s]) continue;
            SG[s] = ng;
            addNode(s, ng, ng + heuristic(next), idx, (id << 2) | t);
          } else {
            if (ssize >= limit) return done({ status: 'budget', visited: ssize });
            addNode(insert(nlo, nhi, ng, s), ng, ng + heuristic(next), idx, (id << 2) | t);
          }
        }
      }
    }
    return done({ status: 'deadlock', visited: ssize });
  }

  function solveAStarVariant(puzzle, limit, variant, stats) {
    if (variant === 'key-full') return solveAStarMap(puzzle, limit, 'full');
    if (variant === 'key-compact') return solveAStarMap(puzzle, limit, 'compact');
    if (variant === 'typed-map') return solveAStarTyped(puzzle, limit, 'map', stats);
    if (variant === 'typed-zobrist') return solveAStarTyped(puzzle, limit, 'zobrist', stats);
    throw Error('Unknown variant ' + variant);
  }

  function solve(puzzle, limit = 100000) {
    if (!Number.isInteger(limit) || limit < 1) throw Error('Invalid state budget');
    if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
    if (!puzzle.initial.live) return { status: 'solved', actions: [], visited: 1 };
    const key = makePacker(puzzle).key;
    const records = [{ state: puzzle.initial, parent: -1 }], seen = new Set();
    seen.add(key(puzzle.initial));
    for (let i = 0; i < records.length; i++) {
      for (let id = 0; id < puzzle.count; id++) {
        for (const type of ['escape', 'rotate', 'reverse']) {
          const action = { type, id }, state = puzzle.step(records[i].state, action);
          if (!state) continue;
          const k = key(state);
          if (seen.has(k)) continue;
          if (!state.live) {
            const actions = [action];
            for (let at = i; records[at].parent >= 0; at = records[at].parent) actions.push(records[at].action);
            actions.reverse();
            const end = actions.reduce((s, a) => puzzle.step(s, a), puzzle.initial);
            if (end.live) throw Error('Witness replay failed');
            return { status: 'solved', actions, visited: seen.size };
          }
          if (seen.size >= limit) return { status: 'budget', visited: seen.size };
          seen.add(k);
          records.push({ state, parent: i, action });
        }
      }
    }
    return { status: 'deadlock', visited: seen.size };
  }

  function solveAStar(puzzle, limit = 100000) {
    return solveAStarMap(puzzle, limit, 'compact');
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
    const stateKey = makePacker(puzzle).key;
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
      const stateKey = makePacker(puzzle).key;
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

  return { compile, solve, solveAStar, analyzeSolvability, createSession, stateKey, makePacker, solveAStarVariant };
})();
if (typeof module !== 'undefined') module.exports = Mechanics;
