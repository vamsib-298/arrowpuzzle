'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const generator = require('../app/src/main/assets/generator.js');
const sourcePath = path.resolve(__dirname, '../research/v6/bench_generator_solver.cjs');
const source = fs.readFileSync(sourcePath, 'utf8');
const start = source.indexOf('function runFrontierGenerator(');
const end = source.indexOf('\nconst categories =', start);
if (start < 0 || end < 0) throw Error('Could not isolate runFrontierGenerator');

const extracted = source.slice(start, end).replace(
  /return \{\s+n,/,
  'return { paths,\n    n,'
);
if (extracted === source.slice(start, end)) throw Error('Could not expose model paths');

const directions = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const context = {
  Generator: generator,
  DIRS: directions,
  ALL8: [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]
};
vm.createContext(context);
vm.runInContext(`${extracted}\nthis.runFrontierGenerator = runFrontierGenerator;`, context);

let totalPaths = 0;
let headingMismatches = 0;
let selfBodyOnDeclaredExitRay = 0;
const seedCount = 25;

for (let seed = 70001; seed < 70001 + seedCount; seed++) {
  const result = context.runFrontierGenerator(seed, {
    n: 6,
    maxLen: 4,
    maxRecursionNodes: 2000
  });

  for (const arrow of result?.paths ?? []) {
    if (arrow.body.length < 2) continue;
    totalPaths++;

    const head = arrow.body[0];
    const next = arrow.body[1];
    const bodyDirection = directions.findIndex(([dx, dy]) =>
      dx === next % 6 - head % 6 &&
      dy === Math.floor(next / 6) - Math.floor(head / 6)
    );
    const expectedExitDirection = (bodyDirection + 2) % 4;
    if (arrow.dir !== expectedExitDirection) headingMismatches++;

    const [dx, dy] = directions[arrow.dir];
    let x = head % 6 + dx;
    let y = Math.floor(head / 6) + dy;
    while (x >= 0 && y >= 0 && x < 6 && y < 6) {
      if (arrow.body.includes(y * 6 + x)) {
        selfBodyOnDeclaredExitRay++;
        break;
      }
      x += dx;
      y += dy;
    }
  }
}

console.log(JSON.stringify({
  model: path.relative(process.cwd(), sourcePath),
  seeds: seedCount,
  board: '6x6',
  maxLength: 4,
  recursionNodeBudget: 2000,
  modelPaths: totalPaths,
  headDirectionMismatch: headingMismatches,
  mismatchRate: Number((headingMismatches / Math.max(1, totalPaths)).toFixed(4)),
  selfBodyOnDeclaredExitRay
}, null, 2));
