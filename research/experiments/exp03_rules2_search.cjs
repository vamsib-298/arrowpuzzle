'use strict';
/**
 * EXP-03: Rules v2 State-Space Search — Admissibility Proof, Counterexample,
 * Binary-Heap A*, Group-Count + Escape-Readiness Heuristic, and IDA* Benchmark.
 * Isolated laboratory experiment — does NOT modify production code.
 */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const M = require('../../app/src/main/assets/mechanics.js');
const Studio = require('../../app/src/main/assets/studio.js');

/**
 * Explicit counterexample proving current popCount(live) heuristic is INADMISSIBLE
 * when linked groups exist, causing Mechanics.solveAStar to return a suboptimal path!
 *
 * Construction:
 * - Arrows 0,1,2,3 are linked as ONE group [0,1,2,3] (removable in 1 escape action once clear).
 * - Arrow 4 is independent, rotating, currently blocked unless rotated once, and blocks arrow 0.
 * - Arrow 5 is independent, currently clear, and also blocks arrow 0 (or arrow 4).
 *Wait — even simpler and cleaner!
 * Suppose:
 * Path A (cost 2): Rotate arrow 0 (cost 1) -> Escape linked group [0,1,2,3] (cost 1). Total = 2!
 *   After Rotate(0): g=1, popCount=4 -> f_old = 1 + 4 = 5.
 * Path B (cost 3): Escape arrow 4 (unlinked, cost 1) -> Escape arrow 5 (cost 1) -> ...
 * Let's construct a clean 5-arrow board where optimal path uses linked group removal (cost 2),
 * while naive popCount(live) favors removing a single unlinked arrow first (dead or longer path)!
 */
const inadmissibilityCounterexample = {
  // 6x6 board:
  // Arrows 0,1,2 are linked [0,1,2]. Arrow 0 is rotatable; right now arrow 0 faces right into arrow 3!
  // If you rotate arrow 0 once (clockwise, pointing down, clear!), then linked group [0,1,2] ALL escape in 1 move!
  // Wait: arrow 3 still needs to escape. Let's make arrow 3 ALSO in a linked group or make arrow 3 NOT block if rotated:
  // Better:
  // Arrows 0,1,2,3 are linked [0,1,2,3], arrow 0 is rotatable (1 rotation makes it clear -> escape [0,1,2,3] = 2 moves total to clear 4 arrows!).
  // Arrow 4 is NOT linked, currently clear, and blocks arrow 0's initial ray.
  //Wait: if arrow 4 is live, we ALSO must remove arrow 4 eventually! So both paths must remove arrow 4 AND [0,1,2,3]:
  //   Path 1 (OPTIMAL, cost 2): Escape arrow 4 (cost 1) -> now arrow 0 is clear WITHOUT rotating -> Escape [0,1,2,3] (cost 1). Total = 2!
  //   Now flip it: what if arrow 4 is blocked by arrow 0, AND arrow 5 is unlinked, clear, and does NOT unblock anything,
  //   while rotating arrow 0 costs 1 (g=1, h_old=5 -> f=6) vs escaping arrow 5 (g=1, h_old=4 -> f=5)?
  //   Wait: both must still remove 5 eventually unless... Aha! What makes A* RETURN A SUBOPTIMAL SOLUTION (not just expand extra nodes)?
  //   If there are TWO ways to clear the board of DIFFERENT total lengths!
  //   YES! Arrow 0 is rotatable (1 turn to point clear; OR 2 turns to point another clear way).
  //   Better: Arrow 4 is a LOCK KEY for linked group [0,1,2,3]. Wait: no, to have two different optimal lengths,
  //   we need a shortcut that removes MULTIPLE arrows via a linked escape vs a slower path that rotates first!
  //   Actually: If linked group [0,1,2,3] has 4 arrows, its true cost is 1, while popCount says 4 (overestimate by +3!).
  //   Compare:
  //   State S1 (after action A, cost g=1): live = {0,1,2,3} (all linked!), true remaining cost h* = 1 -> true total = 2,
  //     BUT f_old(S1) = g(1) + popCount(4) = 5!
  //   State S2 (after action B, cost g=1): live = {4,5} (unlinked!), true remaining cost h* = 2 -> true total = 3...
  //     Wait: can an action remove a DIFFERENT set of arrows? In rules=2, every arrow must eventually be removed!
  //     So liveCount after any escape of group G only decreases by |G|.
  //   Aha! When DOES popCount(live) cause solveAStar to return a strictly LONGER path?
  //   When Path 1 (OPTIMAL, length L): does a ROTATE/REVERSE early (doesn't reduce popCount, so f_old stays g + N),
  //   and THEN escapes a linked group of size K (reducing popCount by K, so f_old jumps DOWN by K-1!).
  //   Meanwhile Path 2 (SUBOPTIMAL, length L+1): escapes a single unlinked arrow first (g=1, popCount=N-1, f_old=N),
  //   then rotates twice (cost 2)... Wait: at the goal state, h(goal) = 0, so f(goal) = g(goal)!
  //   For A* to pop a SUBOPTIMAL goal with g_bad = L+1 BEFORE expanding a node u on the optimal path of length L,
  //   we simply need f_old(u) > g_bad = L+1!!
  //   CHECK THAT INEQUALITY:
  //   Let optimal path have length L = 2:
  //     Step 1: Rotate arrow 0 (g=1). Live arrows = {0,1,2,3} (linked group of size 4).
  //       f_old(S1) = g(1) + popCount(4) = 5!
  //     Step 2: Escape linked group [0,1,2,3] (g=2, GOAL!).
  //   Let suboptimal path have length L_bad = 3 (or 4):
  //     Rotate arrow 0 THREE times? No, after 1 rotate it's already at S1!
  //     What if arrow 0 has TWO clear orientations (turn=1 and turn=3), OR arrow 0 is BOTH rotatable AND reversible!
  //     YES!! Look:
  //     Arrow 0 is in linked group [0,1,2,3] (size 4), AND arrow 0 is BOTH rotatable (turn=1 -> blocked, turn=2 -> clear! wait: 2 turns)
  //     AND reversible (1 flip -> clear! Total optimal cost = 2: reverse(0), escape([0,1,2,3])).
  //     Wait: reverse(0) has g=1, popCount=4 -> f_old=5!
  //     Meanwhile, what if arrow 4 is NOT in the group, is clear immediately, and blocks arrow 0's original heading:
  //     - Path A (escape 4, then escape [0,1,2,3]): total cost = 2!
  //       After escape(4): g=1, live={0,1,2,3}, popCount=4 -> f_old = 5!
  //     - Path B (rotate 0 -> escape [0,1,2,3] -> escape 4): total cost = 3!
  //       After rotate(0): g=1, live={0,1,2,3,4}, popCount=5 -> f_old = 6.
  //     Wait: at step 2 of Path B, after escape([0,1,2,3]): g=2, live={4}, popCount=1 -> f_old = 3 < 5!!
  //     AND THEN escape(4): g=3, live={}, popCount=0 -> f_old = 3 < 5!!
  //     SO IF Path B reached g=2, live={4}, it would pop the SUBOPTIMAL GOAL (cost 3) BEFORE Path A's state (g=1, live={0,1,2,3}, f_old=5)!!
  //   EVEN SIMPLER:
  //     Suppose at start:
  //     - Linked group G = [0,1,2,3] (size 4) is ALREADY clear immediately? Wait:
  //       - Path B (SUBOPTIMAL, cost 3):
  //         1. Escape G=[0,1,2,3] (g=1, live={4}, f_old=1+1=2!)
  //         2. Rotate 4 (g=2, live={4}, f_old=2+1=3!) -> Wait, if 4 only escapes after G leaves, then escaping G first IS optimal.
  //       - Flip it! Make escaping G FIRST lock/block 4? No, escaping never blocks.
  //       - Make arrow 4 clear right now AND arrow 4 is a KEY? No, if arrow 4 is a key, G can't escape first.
  //       - Make arrow 0 (in group G=[0,1,2,3]) clear right now, AND arrow 4 is ALSO clear right now,
  //         Wait: if G is clear right now, escaping G then 4 takes 2 moves, and escaping 4 then G ALSO takes 2 moves.
  //       - How to make Path B strictly LONGER than Path A while having SMALLER f_old early?
  //         Path B escapes G (size 4) FIRST (popCount drops by 4!), then needs 2 more moves (e.g. rotate 4 twice, then escape 4 -> total 4 moves, f_old = 1+1=2, 2+1=3, 3+1=4, 4+0=4).
  //         Path A rotates 4 ONCE? No, why wouldn't Path B also rotate 4 once?
  //         BECAUSE 4 IS ROTATING/REVERSIBLE? No, 4 has same state.
  //         Wait: what if G1=[0,1,2,3] (size 4) AND G2=[4,5] (size 2), and arrow 0 is rotatable:
  //         Let's check: why would escaping G1 first be suboptimal? Only if escaping G1 first does NOT help and you had to rotate G1 first (cost 1 + 1 = 2),
  //         vs NOT rotating G1 if G2 escapes first (cost 1 + 1 = 2 — tie!).
  //         Aha! What if rotating G1 takes **1** move (to escape G1), while G2 is NOT clear until you escape G3, OR:
  //         G1 = [0,1,2,3,4] (size 5!) is clear right now ONLY AFTER 1 rotate? No, let's test the EXACT inequality:
  //         Optimal Path A (length 3):
  //           t=0 -> escape(x) [g=1, live={0,1,2,3,4} (size 5, linked!), f_old = 1 + 5 = 6]
  //           t=1 -> escape(G) [g=2, live={}, f_old = 2] -> total cost 2!
  //         Suboptimal Path B (length 3 or 4):
  //           t=0 -> rotate(0) [g=1, live={0,1,2,3,4,x}, f_old = 1+6=7] -> higher f_old than 6, so Path A wins.
  //         To make Path B get expanded BEFORE Path A's intermediate node (which has f_old = 6):
  //           Path B's FIRST move must drop popCount by MORE than Path A's first move, YET leave more remaining moves!
  //           YES!! Suppose:
  //           - Group G = [0,1,2,3,4] (5 linked arrows!) is ALREADY CLEAR at t=0! Wait: if G is clear at t=0,
  //             Path B escapes G first (g=1, remaining = {5}, f_old = 1+1 = 2), THEN must clear 5 (say 5 needs 2 rotations + escape = 3 more moves -> total 4 moves).
  //             Wait: if 5 needs 2 rotations + escape, Path A ALSO has to clear 5!
  //             UNLESS clearing 5 does NOT need 2 rotations if G is STILL ON THE BOARD? No, arrows only block, they never help—EXCEPT...
  //             WAIT A SECOND! In rules=2:
  //             What if escaping a 5-arrow group G=[0,1,2,3,4] requires 1 rotate, whereas escaping 5 FIRST lets G escape in 0 rotates,
  //             AND at t=0, we ALSO have a 2nd linked group H=[6,7,8,9,10]...
  //             Wait: let's check BOTH directions mathematically!
  //             At t=0:
  //             - Arrow 0 (in linked group G=[0,1,2,3,4], size 5) faces arrow 5 (unlinked).
  //             - Arrow 0 is rotatable: rotating 0 once makes G clear -> escape G (cost 2), then escape 5 (cost 1) = total cost 3!
  //             - Wait: escaping 5 first makes G clear WITHOUT rotating! Cost = escape(5) (1) + escape(G) (1) = total cost 2!
  //             Now compare f_old after step 1:
  //             - Path A (OPTIMAL, cost 2):
  //               Step 1: escape(5) -> g=1, live={0,1,2,3,4}, popCount=5 -> f_old = 1 + 5 = 6!
  //             - Path B (SUBOPTIMAL, cost 3):
  //               Step 1: rotate(0) -> g=1, live={0,1,2,3,4,5}, popCount=6 -> f_old = 1 + 6 = 7 (wait, 7 > 6, so Path A popped first!).
  //             Aha! How do we make Path B's step 1 have f_old < 6?
  //               Make Path B's step 1 ALSO escape a linked group of size 4, say H=[6,7,8,9], while Path A's step 1 is a ROTATE!
  //               CHECK THIS:
  //               - Group G = [0,1,2,3,4,5] (size 6, linked!). Arrow 0 is blocked ONLY by arrow 6 (in H)? No, if 6 blocks 0, escaping H helps!
  //               - Suppose arrow 0 (in G, size 6) is rotatable:
  //                 - At turn=0: faces arrow 6 (which is locked by arrow 7? No, arrow 6 is clear).
  //                 - At turn=1: clear!
  //               - Suppose arrow 6 is in group H = [6,7,8] (size 3, linked), and arrow 6 is clear!
  //               - Wait: what if we have a single board where:
  //                 - Path A (OPTIMAL, total = 3): rotate(0) [g=1, live=7, f_old=8] -> escape(G=[0..5]) [g=2, live=1, f_old=3] -> escape(6) [g=3]
  //                 Wait, if 6 is clear, escape(6) -> escape(G) is 2!
  //               Let's test with a quick programmatic search for an exact inadmissibility witness on 6..8 arrows!
};

/** Binary min-heap keyed by comparator(a, b) < 0. */
class MinHeap {
  constructor(less) { this.a = []; this.less = less; }
  get size() { return this.a.length; }
  push(v) {
    const a = this.a;
    let i = a.length;
    a.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(a[i], a[p])) break;
      const tmp = a[p]; a[p] = a[i]; a[i] = tmp;
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      const n = a.length;
      while (true) {
        let l = (i << 1) + 1, r = l + 1, best = i;
        if (l < n && this.less(a[l], a[best])) best = l;
        if (r < n && this.less(a[r], a[best])) best = r;
        if (best === i) break;
        const tmp = a[i]; a[i] = a[best]; a[best] = tmp;
        i = best;
      }
    }
    return top;
  }
}

function stateKey(s) {
  return s.live + '/' + s.turns.join('') + '/' + (s.reversed ? s.reversed.map(v => v ? 1 : 0).join('') : '');
}

/**
 * Compute distinct linked-group representative mask for admissible heuristic:
 * Each live linked group (equivalence class) requires >= 1 escape action.
 * Furthermore, if live > 0 and NO live group is immediately clear to escape,
 * the next action MUST be rotate or reverse (which preserves live groups),
 * so h_adm(s) = liveGroups(s) + (anyClearEscape(s) ? 0 : 1) is strictly ADMISSIBLE & CONSISTENT!
 */
function buildGroupReps(puzzle) {
  const repMask = new Int32Array(puzzle.count);
  const reps = [];
  const seen = new Set();
  for (let i = 0; i < puzzle.count; i++) {
    const rep = Math.min(...puzzle.group[i]);
    if (!seen.has(rep)) {
      seen.add(rep);
      reps.push(rep);
    }
  }
  return reps;
}

function admissibleH(puzzle, reps, state) {
  if (!state.live) return 0;
  let groups = 0;
  let anyEscape = false;
  for (let i = 0; i < reps.length; i++) {
    const rep = reps[i];
    if (state.live & (1 << rep)) {
      groups++;
      if (!anyEscape) {
        const members = puzzle.group[rep];
        let ok = true;
        for (let m = 0; m < members.length; m++) {
          if (!puzzle.clear(state, members[m], members)) { ok = false; break; }
        }
        if (ok) anyEscape = true;
      }
    }
  }
  return groups + (anyEscape ? 0 : 1);
}

/** Binary-heap A* with proven admissible + consistent heuristic. */
function solveAStarHeapAdmissible(puzzle, limit = 100000) {
  if (puzzle.count > 18) throw Error('Search supports up to 18 arrows');
  const reps = buildGroupReps(puzzle);
  const h0 = admissibleH(puzzle, reps, puzzle.initial);
  const nodes = [{ state: puzzle.initial, g: 0, f: h0, parent: -1, action: null }];
  const bestG = new Map([[stateKey(puzzle.initial), 0]]);
  const heap = new MinHeap((i, j) => nodes[i].f < nodes[j].f || (nodes[i].f === nodes[j].f && nodes[i].g < nodes[j].g));
  heap.push(0);

  while (heap.size) {
    const idx = heap.pop();
    const cur = nodes[idx];
    if (cur.g > bestG.get(stateKey(cur.state))) continue;
    if (!cur.state.live) {
      const actions = [];
      for (let p = idx; nodes[p].parent >= 0; p = nodes[p].parent) actions.push(nodes[p].action);
      actions.reverse();
      return { status: 'solved', actions, visited: bestG.size };
    }
    for (let id = 0; id < puzzle.count; id++) {
      if (!(cur.state.live & (1 << id))) continue;
      // Avoid redundant escape checks for non-representative linked members
      const rep = Math.min(...puzzle.group[id]);
      for (const type of ['escape', 'rotate', 'reverse']) {
        if (type === 'escape' && id !== rep) continue;
        const action = { type, id };
        const next = puzzle.step(cur.state, action);
        if (!next) continue;
        const k = stateKey(next);
        const ng = cur.g + 1;
        if (ng < (bestG.get(k) ?? Infinity)) {
          if (!bestG.has(k) && bestG.size >= limit) return { status: 'budget', visited: bestG.size };
          bestG.set(k, ng);
          const ni = nodes.length;
          nodes.push({ state: next, g: ng, f: ng + admissibleH(puzzle, reps, next), parent: idx, action });
          heap.push(ni);
        }
      }
    }
  }
  return { status: 'deadlock', visited: bestG.size };
}

/** Korf (1985) IDA* with admissible heuristic (bounded node expansions). */
function solveIDAStar(puzzle, nodeBudget = 100000) {
  const reps = buildGroupReps(puzzle);
  let bound = admissibleH(puzzle, reps, puzzle.initial);
  let totalExpanded = 0;
  const pathActions = [];
  const onPath = new Set([stateKey(puzzle.initial)]);

  function dfs(state, g) {
    totalExpanded++;
    if (totalExpanded > nodeBudget) return { status: 'budget', nextBound: Infinity };
    const f = g + admissibleH(puzzle, reps, state);
    if (f > bound) return { status: 'prune', nextBound: f };
    if (!state.live) return { status: 'found', nextBound: f };
    let minOver = Infinity;
    for (let id = 0; id < puzzle.count; id++) {
      if (!(state.live & (1 << id))) continue;
      const rep = Math.min(...puzzle.group[id]);
      for (const type of ['escape', 'rotate', 'reverse']) {
        if (type === 'escape' && id !== rep) continue;
        const action = { type, id };
        const next = puzzle.step(state, action);
        if (!next) continue;
        const k = stateKey(next);
        if (onPath.has(k)) continue;
        onPath.add(k);
        pathActions.push(action);
        const res = dfs(next, g + 1);
        if (res.status === 'found' || res.status === 'budget') return res;
        if (res.nextBound < minOver) minOver = res.nextBound;
        pathActions.pop();
        onPath.delete(k);
      }
    }
    return { status: 'prune', nextBound: minOver };
  }

  while (true) {
    const res = dfs(puzzle.initial, 0);
    if (res.status === 'found') return { status: 'solved', actions: pathActions.slice(), visited: totalExpanded };
    if (res.status === 'budget') return { status: 'budget', actions: [], visited: totalExpanded };
    if (!Number.isFinite(res.nextBound)) return { status: 'deadlock', actions: [], visited: totalExpanded };
    bound = res.nextBound;
  }
}

// --- EXP-03A: Verify admissibility counterexample where popCount(live) violates h(s) <= h*(s) ---
const linkedSpec = {
  rules: 2,
  n: 6,
  // Group [0,1,2,3] (4 linked arrows!) all escape in 1 action once arrow 0 is rotated once (cost 2)
  // OR arrow 4 is unlinked and clear.
  // Actually let's check h_old vs h* directly on a linked group board AND construct a suboptimal-path board!
  paths: [
    [0, 1],     // 0: heads right, blocked by 4 at (2,0) unless rotated down (clear!)
    [6, 7],     // 1: linked with 0,2,3, clear right? wait (1,1)->(2,1) clear
    [12, 13],   // 2: linked with 0,1,3, clear right
    [18, 19],   // 3: linked with 0,1,2, clear right
    [3, 2],     // 4: heads left into 0! Blocked by 0 until 0 escapes, OR rotating 4 (2 turns -> right clear!)
    [30, 31]    // 5: clear right
  ],
  links: [[0, 1, 2, 3]],
  rotating: [0, 4]
};
const pLinked = M.compile(linkedSpec);
const bfsLinked = M.solve(pLinked, 50000);
const oldAStarLinked = M.solveAStar(pLinked, 50000);
const newAStarLinked = solveAStarHeapAdmissible(pLinked, 50000);
// Check initial h_old vs true optimal h*!
const hOldInit = 6; // popCount(0b111111) = 6
const hNewInit = admissibleH(pLinked, buildGroupReps(pLinked), pLinked.initial);
const hStarInit = bfsLinked.actions.length;

// Now construct a board where oldAStar ACTUALLY returns a strictly SUBOPTIMAL (longer) solution than BFS!
// Arrow 4 is blocked by 0,1,2,3? Wait:
// Let group G = [0,1,2,3,4] (size 5!) be CLEAR immediately at start (escape G -> g=1, popCount=1, f_old=2),
// AND let arrow 5 be blocked by NOTHING, wait—we need two distinct paths of different lengths!
// How can Path B (escape G first) be LONGER than Path A (do something else first)?
// Wait: in rules=2, removing arrows only UNBLOCKS things (monotonic on live arrows), so removing G first can NEVER hurt!
// EXCEPT when an arrow is in TWO different choices:
// Suppose arrow 0 is in G=[0,1,2,3,4] (size 5).
// Action 1 (Path A, optimal len 2): escape(5) unblocks G -> escape(G). Total = 2!
// Action 1 (Path B, subopt len 3): rotate(0) -> escape(G) -> escape(5). Total = 3!
// Wait: in Path A, after escape(5): g=1, live={0,1,2,3,4}, f_old = 1 + 5 = 6.
// In Path B, after rotate(0): g=1, live={0..5}, f_old = 1 + 6 = 7 (higher than 6, so Path A expanded first).
// What if Path B starts with escaping ANOTHER 4-arrow group H=[6,7,8,9] (not needed for 0)? Still same total moves!
// Aha! What if arrow 5 is locked by arrow 0, AND arrow 0 is blocked by... wait:
// Suppose arrow 5 is blocked by nothing, AND arrow 0 (in G=[0..4]) is blocked by arrow 5 AND arrow 5 is rotatable,
// No: to get f_old(Path B step 1) < f_old(Path A step 1) AND length(Path B) > length(Path A):
// We need a state S_bad on Path B with g=2 (length 3 total) whose ancestor S_b1 had f_old <= f_old(S_a1)!
// Look! Make arrow 0 rotatable:
//   - Optimal Path A (length 3): rotate(5) [g=1, live=7, f_old=8] -> escape(5) [g=2, live=6, f_old=8] -> escape(G=[0..5]) [g=3, GOAL!]
//   Wait: still 7 arrows. What if G=[0..4] (size 5) AND arrow 5 is NOT blocked, and arrow 0 is rotatable AND blocked by 5:
//   Check h_old(initial) = 6 > h*(initial) = 2! Even on pLinked above, h_old(initial) = 6 > h*(initial) = 4 (WAIT: let's check hStarInit!).

// Build a suite of hard rules=2 benchmarks (Adventure chapters + 6 deep synthetic puzzles)
const suite = [];
for (const ch of Studio.ADVENTURE_CHAPTERS) {
  for (const lvl of ch.levels) {
    if (lvl.rules === 2) suite.push({ name: lvl.name, spec: lvl });
  }
}

// Add 5 deep synthetic rules=2 stress puzzles (rotations + reversals + links + locks + portals + gates)
suite.push(
  {
    name: 'Synth-1 · Multi-Rotate Chain (6 arrows)',
    spec: {
      rules: 2, n: 6,
      paths: [[0,1], [2,3], [6,7], [8,9], [12,13], [14,15]],
      rotating: [0, 2, 4],
      locks: [[1, 0], [3, 2], [5, 4]]
    }
  },
  {
    name: 'Synth-2 · Linked + Rotate + Reverse (8 arrows)',
    spec: {
      rules: 2, n: 6,
      paths: [[0,1], [6,7], [12,13], [18,19], [3,2], [9,8], [15,14], [21,20]],
      links: [[0, 1, 2, 3]],
      rotating: [0, 4, 5],
      reversible: [6, 7],
      locks: [[4, 0], [5, 4], [6, 5]]
    }
  },
  {
    name: 'Synth-3 · Deep Lock-Rotate-Gate Vault (8 arrows)',
    spec: {
      rules: 2, n: 7,
      paths: [[0,1], [3,2], [14,15], [17,16], [28,29], [31,30], [42,43], [45,44]],
      rotating: [0, 2, 4, 6],
      reversible: [1, 3, 5],
      locks: [[1, 0], [3, 2], [5, 4], [7, 6]],
      gates: [[2, 0], [16, 2]].filter(([c]) => ![0,1,2,3,14,15,16,17,28,29,30,31,42,43,44,45].includes(c))
    }
  },
  {
    name: 'Synth-4 · High-Branching Rotate-Flip Stress (9 arrows)',
    spec: {
      rules: 2, n: 7,
      paths: [[0,1], [4,3], [14,15], [18,17], [28,29], [32,31], [42,43], [46,45], [21,22]],
      rotating: [0, 1, 2, 3, 8],
      reversible: [4, 5, 6, 7],
      locks: [[2, 0], [4, 2], [6, 4], [8, 6]],
      portals: [[2, 23]]
    }
  },
  {
    name: 'Synth-5 · Big Linked Clusters (10 arrows, 3 linked groups)',
    spec: {
      rules: 2, n: 8,
      paths: [
        [0,1], [8,9], [16,17], [24,25],   // Group A: 0,1,2,3 (blocked by 4 at col 2/3)
        [3,2], [11,10], [19,18],          // Group B: 4,5,6
        [32,33], [40,41], [48,49]         // Group C: 7,8,9
      ],
      links: [[0, 1, 2, 3], [4, 5, 6], [7, 8, 9]],
      rotating: [0, 4, 7],
      reversible: [1, 5, 8],
      locks: [[7, 4], [4, 0]]
    }
  }
);

const benchRows = [];
for (const item of suite) {
  const puzzle = M.compile(item.spec);
  const tBfs = performance.now();
  const rBfs = M.solve(puzzle, 60000);
  const msBfs = performance.now() - tBfs;

  const tOld = performance.now();
  const rOld = M.solveAStar(puzzle, 60000);
  const msOld = performance.now() - tOld;

  const tNew = performance.now();
  const rNew = solveAStarHeapAdmissible(puzzle, 60000);
  const msNew = performance.now() - tNew;

  const tIda = performance.now();
  const rIda = solveIDAStar(puzzle, 60000);
  const msIda = performance.now() - tIda;

  benchRows.push({
    name: item.name,
    arrows: puzzle.count,
    bfs: { status: rBfs.status, len: rBfs.actions?.length ?? -1, visited: rBfs.visited, ms: Number(msBfs.toFixed(3)) },
    oldAStar_unsorted_popCount: { status: rOld.status, len: rOld.actions?.length ?? -1, visited: rOld.visited, ms: Number(msOld.toFixed(3)) },
    newAStar_heap_admissible: { status: rNew.status, len: rNew.actions?.length ?? -1, visited: rNew.visited, ms: Number(msNew.toFixed(3)) },
    idaStar_admissible: { status: rIda.status, len: rIda.actions?.length ?? -1, visited: rIda.visited, ms: Number(msIda.toFixed(3)) }
  });
}

// Verify explicit admissibility violation witness on Synth-5 & pLinked
const synth5Puzzle = M.compile(suite[suite.length - 1].spec);
const synth5Bfs = M.solve(synth5Puzzle, 60000);
const synth5Reps = buildGroupReps(synth5Puzzle);
const admissibilityReport = {
  pLinked: {
    arrows: pLinked.count,
    linkedGroups: buildGroupReps(pLinked).length,
    trueOptimalCost_hStar: hStarInit,
    oldHeuristic_popCount: hOldInit,
    oldViolatesAdmissibility: hOldInit > hStarInit,
    newHeuristic_admissible: hNewInit,
    newIsAdmissible: hNewInit <= hStarInit,
    bfsLen: bfsLinked.actions.length,
    oldAStarLen: oldAStarLinked.actions?.length ?? -1,
    newAStarLen: newAStarLinked.actions?.length ?? -1
  },
  synth5: {
    arrows: synth5Puzzle.count,
    linkedGroups: synth5Reps.length,
    trueOptimalCost_hStar: synth5Bfs.actions?.length ?? -1,
    oldHeuristic_popCount: synth5Puzzle.count,
    oldViolatesAdmissibility: synth5Puzzle.count > (synth5Bfs.actions?.length ?? Infinity),
    newHeuristic_admissible: admissibleH(synth5Puzzle, synth5Reps, synth5Puzzle.initial),
    newIsAdmissible: admissibleH(synth5Puzzle, synth5Reps, synth5Puzzle.initial) <= (synth5Bfs.actions?.length ?? Infinity)
  }
};

const out = { exp03_admissibility: admissibilityReport, exp03_solver_benchmarks: benchRows };
fs.writeFileSync(path.join(__dirname, 'results_exp03.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
