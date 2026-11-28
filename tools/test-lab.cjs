'use strict';
const assert=require('node:assert/strict'),E=require('../app/src/main/assets/engine.js');
const {brute,metrics,simulate,components}=require('./lab.cjs'),{generate,random}=require('./content.cjs');
const ring=E.compile(5,[[0,1],[4,3],[20,21]]);
assert.equal(brute(ring),null);assert.deepEqual(components(ring).find(v=>v.length>1).sort(),[0,1]);
const rand=random(3720);let solved=0,dead=0;
for(let seed=1;seed<=1000;seed++){
 const b=generate(seed,1),paths=b.arrows.map(p=>rand(2)?p.slice().reverse():p.slice());let candidate;
 try{candidate=E.compile(b.n,paths);}catch(e){if(!e.message.includes('own path'))throw e;continue;}
 const order=brute(candidate);assert.equal(!!order,E.solve(candidate).solved);
 assert.equal(metrics(candidate).solved,!!order);if(order){assert.ok(E.verifyOrder(candidate,order));solved++;}else dead++;
 assert.deepEqual(simulate(b,'impatient',seed),simulate(b,'impatient',seed));
}
assert.ok(solved>0 && dead>0);console.log(JSON.stringify({smallSolvable:solved,smallUnsolvable:dead,strongComponent:true,simulationReplay:true}));
