'use strict';
const fs = require('node:fs');
const Mechanics = require('../app/src/main/assets/mechanics.js');

if (require.main === module) {
  const result = Mechanics.solve(Mechanics.compile(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))));
  console.log(JSON.stringify(result));
  if (result.status !== 'solved') process.exitCode = 1;
}
module.exports = Mechanics;
