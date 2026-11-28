'use strict';
const {generate,certify}=require('./content.cjs');
const fs=require('node:fs');
for(let seed=1;seed<=100000;seed++){
  const board=generate(seed,seed%5);
  const witness=board?[seed,board.n,board.arrows,certify(board).order]:[seed];
  fs.writeSync(1,JSON.stringify(witness)+'\n');
}
