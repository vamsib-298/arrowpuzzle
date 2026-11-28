'use strict';
const assert=require('node:assert/strict');
const {compile,solve}=require('./mechanics.cjs');
const spec={rules:2,n:5,paths:[[10,11],[12,7],[23,24]]};
function test(options){return compile({...spec,...options});}
function escape(p,s,id){return p.step(s,{type:'escape',id});}
let p=test({locks:[[1,2]]});
assert.equal(escape(p,p.initial,1),null);
assert.deepEqual(solve(p).actions.map(a=>a.id),[2,1,0]);
assert.equal(solve(test({locks:[[1,0]]})).status,'deadlock');
p=test({links:[[0,1]]});assert.equal(escape(p,p.initial,0).live,4);
p=test({rotating:[0],locks:[[1,0]]});
assert.equal(solve(p).actions[0].type,'rotate');
p=test({paths:[[10,11],[23,24]],portals:[[12,22]]});
assert.equal(escape(p,p.initial,0),null);
assert.equal(solve(p).actions[0].id,1);
p=test({paths:[[10,11],[23,24]],portals:[[12,14]]});
assert.ok(escape(p,p.initial,0));
p=test({paths:[[11,12]],portals:[[13,10]]});
assert.equal(solve(p).status,'deadlock'); // The redirected ray encounters its own tail.
p=test({paths:[[11,12]],rotating:[0]});
const turned=p.step(p.step(p.initial,{type:'rotate',id:0}),{type:'rotate',id:0});
assert.equal(escape(p,turned,0),null);
p=test({links:[[0,1]],locks:[[1,0]]});
assert.equal(solve(p).status,'deadlock');
p=test({paths:[[10,11],[23,24]],gates:[[12,1]]});
assert.equal(escape(p,p.initial,0),null);assert.ok(escape(p,escape(p,p.initial,1),0));
assert.throws(()=>test({mask:[10,11]}));
assert.equal(solve(test({mask:spec.paths.flat()})).status,'solved');
assert.throws(()=>test({links:[[0,1],[1,2]]}));
assert.equal(solve(test({}),1).status,'budget');
console.log('PASS experimental locks, links, rotations, portal redirection, gates, silhouette masks, deadlock and bounded search');
