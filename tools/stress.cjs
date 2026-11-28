'use strict';
const assert=require('node:assert/strict');
const E=require('../app/src/main/assets/engine.js');
const {generate,certify,random}=require('./content.cjs');
const count=Number(process.argv[2]||1000),rnd=random(73021);
let generated=0,exhausted=0,transitions=0,edges=0;const genMs=[],solveMs=[];
for(let seed=1;seed<=count;seed++){
  const start=performance.now(), b=generate(seed,seed%5);
  genMs.push(performance.now()-start);
  if(!b){exhausted++;continue;}
  const t=performance.now();const solution=certify(b);
  solveMs.push(performance.now()-t);generated++;
  let s=E.initial(b);
  for(const id of solution.order){
    const live=s.live.flatMap((v,i)=>v?[i]:[]);
    for(const a of live){assert.equal(b.blockers[a].find(x=>s.live[x])??-1,E.referenceBlocker(b,a,live));edges++;}
    const action={seq:s.serial+1,type:'attempt',id};
    const moved=E.dispatch(b,s,action);
    assert.equal(moved.event,'removed');s=moved.state;
  }
  assert.equal(E.status(s),'won');
  let a=E.initial(b),replay=E.initial(b);
  for(let j=0;j<12;j++){
    const type=['attempt','attempt','attempt','undo','pause','resume','restart'][rnd(7)];
    const cmd={seq:a.serial+1,type,id:rnd(b.arrows.length)};
    a=E.dispatch(b,a,cmd).state;replay=E.dispatch(b,replay,cmd).state;
    assert.deepEqual(a,replay);assert.ok(a.lives>=0&&a.lives<=3);
    transitions++;
  }
}
function stats(v){v.sort((a,b)=>a-b);return Object.fromEntries([.5,.95,.99,1].map(q=>[q,v[Math.ceil(v.length*q)-1]]));}
console.log(JSON.stringify({tested:count,generated,exhausted,transitions,collisionComparisons:edges,generationMs:stats(genMs),certificationMs:stats(solveMs)}));
