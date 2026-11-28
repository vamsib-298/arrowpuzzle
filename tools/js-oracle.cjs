'use strict';
/**
 * Node JS Differential Parity Oracle for Kotlin :engine tests (A003-05 / A003-06).
 * Reads newline-delimited JSON requests on stdin and emits matching Engine / Mechanics results on stdout.
 */
const readline = require('node:readline');
const E = require('../app/src/main/assets/engine.js');
const M = require('../app/src/main/assets/mechanics.js');
const { generateBoard } = require('../app/src/main/assets/generator.js');

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', line => {
  if (!line.trim()) return;
  try {
    const req = JSON.parse(line);
    if (req.op === 'r1_session') {
      const board = generateBoard(req.seed, { width: req.n, height: req.n, count: req.count, maxLength: 5, template: req.template || 'balanced' });
      if (!board) { process.stdout.write(JSON.stringify({ skipped: true }) + '\n'); return; }
      const sol = E.solve(board);
      let state = E.initial(board, req.mode || 'classic');
      const steps = [];
      for (const cmd of req.commands) {
        const res = E.dispatch(board, state, cmd);
        state = res.state;
        steps.push({
          event: res.event,
          blocker: res.blocker,
          serial: state.serial,
          lives: state.lives,
          paused: state.paused,
          live: state.live.slice(),
          historyLen: state.history.length,
          hint: E.hint(board, state)
        });
      }
      process.stdout.write(JSON.stringify({ n: board.n, paths: board.arrows, solution: sol.order, depth: sol.depth, steps }) + '\n');
    } else if (req.op === 'r2_session') {
      const puzzle = M.compile(req.spec);
      const sess = M.createSession(puzzle, ['zen', 'flow'].includes(req.mode));
      const astar = M.solveAStar(puzzle, 5000);
      const steps = [];
      for (const cmd of req.commands) {
        const res = sess.dispatch(cmd);
        const st = res.state;
        steps.push({
          event: res.event,
          serial: st.serial,
          lives: st.lives,
          paused: st.paused,
          live: st.live.slice(),
          turns: st.turns.slice(),
          reversed: st.reversed.slice(),
          historyLen: st.history.length,
          hint: sess.hint()
        });
      }
      process.stdout.write(JSON.stringify({ solveStatus: astar.status, solveLen: (astar.actions || []).length, steps }) + '\n');
    } else if (req.op === 'validate_invalid') {
      let rejected = false;
      try {
        if (req.rules === 2) M.compile(req.spec);
        else E.compile(req.n, req.paths);
      } catch {
        rejected = true;
      }
      process.stdout.write(JSON.stringify({ rejected }) + '\n');
    }
  } catch (err) {
    process.stdout.write(JSON.stringify({ error: err.message }) + '\n');
  }
});
