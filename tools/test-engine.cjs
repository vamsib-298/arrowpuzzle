const assert=require('node:assert/strict');
const E=require('../app/src/main/assets/engine.js');
const b=E.compile(5,[[0,1],[7,2],[23,22,17]]);
assert.deepEqual(b.blockers[0],[1]);
assert.equal(E.referenceBlocker(b,0,[0,1,2]),1);
assert.equal(E.verifyOrder(b,E.solve(b).order),true);
assert.equal(E.verifyOrder(b,[0,1,2]),false);
const cycle=E.compile(5,[[0,1],[4,3]]);
assert.equal(E.solve(cycle).solved,false);
for(const p of [[[0,0]],[[4,5]],[[0,1],[1,2]],[[0,5,6,7,2,1]],[[0,25]],[[0]]]) assert.throws(()=>E.compile(5,p));
let s=E.initial(b);
const move=(type,id)=>s=E.dispatch(b,s,{seq:s.serial+1,type,id}).state;
for(let i=0;i<3;i++)move('attempt',0);
assert.equal(E.status(s),'lost');
const lost=s;move('attempt',1);assert.equal(s,lost);
move('undo');assert.equal(s.lives,1);
move('restart');assert.equal(s.lives,3);
move('pause');const paused=s;move('attempt',1);assert.equal(s,paused);move('resume');
for(const id of E.solve(b).order)move('attempt',id);
assert.equal(E.status(s),'won');move('undo');assert.equal(E.status(s),'playing');
const cmd={seq:s.serial+1,type:'attempt',id:E.hint(b,s)};
s=E.dispatch(b,s,cmd).state;assert.equal(E.dispatch(b,s,cmd).state,s);
assert.equal(E.dispatch(b,E.initial(b,'zen'),{seq:1,type:'attempt',id:0}).state.lives,3);
assert.equal(E.components(b).length,1);
assert.equal(E.scc(cycle).some(g=>g.length===2),true);
assert.deepEqual(E.checkInvariants(b,s),[]);
assert.ok(E.checkInvariants(b,{live:[true],lives:-1,serial:-1}).length>=2);
assert.ok(E.explainHint(b,E.initial(b)).reason.length>0);
assert.equal(E.explainHint(b,E.initial(b)).id>=0,true);
assert.equal(E.explainHint(b,s).id,-1);

// Verify Row/Col spatial occupancy index + incremental ring-buffer DAG parity on move, undo, restore
const rc=E.buildRowColIndex(b.n,b.arrows);
let testState=E.initial(b);
const inc=E.createIncrementalGraph(b);
assert.equal(inc.getLegalCount(),b.blockers.filter(x=>!x.length).length);
for(const stepId of E.solve(b).order){
  for(let i=0;i<b.arrows.length;i++){
    if(!testState.live[i]) continue;
    assert.equal(E.queryRowColBlockers(rc,b.n,b.arrows[i],i,testState.live,false),E.referenceBlocker(b,i,testState.live.flatMap((v,k)=>v?[k]:[])));
    const allB=E.queryRowColBlockers(rc,b.n,b.arrows[i],i,testState.live,true);
    assert.deepEqual(allB,b.blockers[i].filter(x=>testState.live[x]));
  }
  assert.equal(inc.remove(stepId),true);
  testState=E.dispatch(b,testState,{seq:testState.serial+1,type:'attempt',id:stepId}).state;
  const fullRem=E.solve(b).order.filter(id=>testState.live[id]);
  const incRem=inc.solveRemaining();
  assert.equal(incRem.solved,true);
  assert.equal(incRem.order.length,fullRem.length);
}
assert.equal(inc.undo(E.solve(b).order.at(-1)),true);
assert.equal(inc.getLegalCount(),1);
assert.throws(()=>E.createIncrementalGraph({rules:2,n:5,arrows:[]}));
console.log('PASS geometry, cycle, independent replay, life budget, undo, restart, pause, victory, duplicate delivery, invariants, SCC, RowCol, IncrementalDAG and Zen');
