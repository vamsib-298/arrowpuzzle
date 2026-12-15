'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const C = require('../app/src/main/assets/campaign.js');
const E = require('../app/src/main/assets/engine.js');
const Cube = require('../app/src/main/assets/cube3d.js');
const levels = vm.runInNewContext(fs.readFileSync('app/src/main/assets/levels.js','utf8')+';LEVELS');
for (const mode of ['normal','cube']) {
  const rows = [], signatures = new Set();
  for (let i=0; i<1100; i++) {
    if (mode==='normal' && i===1000) break;
    let b;
    if (mode==='normal') {
      const level=C.normalLevel(levels,i);
      b=E.compile(level.n,level.paths);
      assert.ok(E.verifyOrder(b,level.solution));
    } else {
      b=Cube.getLevel(i);
      const solution=Cube.solveBoard(b);
      assert.ok(solution.solved);
      assert.equal(new Set(b.pieces.flatMap(p=>p.cells.map(c=>c.f))).size,6);
      if(i%20===0) {
        assert.deepEqual(Cube.getLevel(i,'trains').arrows,b.arrows);
        assert.deepEqual(Cube.restore('r1:'+b.n+':'+JSON.stringify(b.arrows),b).arrows,b.arrows);
      }
    }
    const sig=b.n+':'+JSON.stringify(b.arrows);
    assert.ok(!signatures.has(sig),mode+' duplicate '+i);
    signatures.add(sig);
    const plan=E.solve(b);
    assert.ok(plan.solved);
    rows.push([b.arrows.length,plan.depth,b.blockers.filter(x=>x.length).length]);
  }
  const means=(start,end)=>[0,1,2].map(k=>+(rows.slice(start,end).reduce((a,x)=>a+x[k],0)/(end-start)).toFixed(2));
  const first=means(0,50),mid=means(450,500),last=means(rows.length-50,rows.length);
  console.log(mode,rows.length,{first,mid,last});
  for(let k=0;k<3;k++) assert.ok(first[k]<mid[k] && mid[k]<last[k]);
}
