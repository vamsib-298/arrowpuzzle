'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const E=require('../app/src/main/assets/engine'), W=require('../app/src/main/assets/workshop');
const {generate,canonical}=require('./content.cjs'), {metrics}=require('./lab.cjs');
const levels=vm.runInNewContext(fs.readFileSync('app/src/main/assets/levels.js','utf8')+';JSON.stringify(LEVELS)');
const catalog=JSON.parse(levels), batch=Number(process.argv[2]||80);
const compile=level=>E.compile(level.n,level.paths);
const fallback=compile(catalog[0]);
function summary(values){
  const sorted=values.slice().sort((a,b)=>a-b);
  return Object.fromEntries([.5,.95,.99,1].map(q=>[q,sorted[Math.ceil(q*sorted.length)-1]]));
}
function replay(b){
  const cells=new Map();
  b.arrows.forEach((path,id)=>path.forEach(c=>{assert.ok(!cells.has(c));cells.set(c,id)}));
  let s=E.initial(b);
  const t=performance.now(),order=E.solve(b).order,solveMs=performance.now()-t;
  assert.equal(order.length,b.arrows.length);
  for(const id of order){
    const p=b.arrows[id],head=p.at(-1),prev=p.at(-2);
    const dx=head%b.n-prev%b.n,dy=Math.floor(head/b.n)-Math.floor(prev/b.n);
    for(let x=head%b.n+dx,y=Math.floor(head/b.n)+dy;x>=0&&x<b.n&&y>=0&&y<b.n;x+=dx,y+=dy)assert.ok(!cells.has(y*b.n+x));
    const cmd={type:'attempt',seq:s.serial+1,id},r=E.dispatch(b,s,cmd);
    assert.equal(r.event,'removed'); assert.equal(r.state.lives,3);
    assert.deepEqual(E.dispatch(b,r.state,cmd).state,r.state);
    assert.deepEqual(E.dispatch(b,r.state,{seq:r.state.serial+1,type:'undo'}).state.live,s.live);
    for(const c of p){assert.equal(cells.get(c),id);cells.delete(c)}
    s=r.state;
  }
  assert.equal(cells.size,0);assert.equal(E.status(s),'won');return solveMs;
}
const matrix=[];
for(const [low,high] of [[3,8],[9,20],[21,40],[41,80],[81,150],[151,300],[1152,1152]]){
 const gen=[],solve=[],row={low,high,attempts:0,accepted:0,capacityRejected:0};
 for(let seed=0;seed<(low===1152?Math.min(batch,12):batch);seed++){
  const count=low+seed%(high-low+1), mask=['rectangle','steps','diamond'][seed%3];
  const width=Math.min(48,Math.ceil(Math.sqrt(count*(2+seed%4)))),height=Math.min(48,width+seed%5);
  const start=performance.now(),b=W.layout(seed,{width,height,count,mask,maxLength:2+seed%13});
  gen.push(performance.now()-start);row.attempts++;
  if(!b){row.capacityRejected++;assert.ok(W.valid(fallback));continue;}
  assert.equal(b.arrows.length,count);solve.push(replay(b));row.accepted++;
 }
 matrix.push({...row,generationMs:summary(gen),solverMs:summary(solve)});
}
const hist={}, canonicalSeen=new Set(),geometrySeen=new Set(),shapes=new Map(),scores=[],cleanup=[];
let equivalent=0,exact=0,transforms=0;
const inc=(name,key)=>{const h=hist[name]??={};h[key]=(h[key]||0)+1};
for(const [i,l] of catalog.entries()){
 const b=compile(l),m=metrics(b),w=W.measure(b);
 for(const [name,x] of Object.entries({size:b.n,count:m.arrows,depth:m.depth,components:w.islands,family:m.family,openingDecile:Math.floor(10*m.initialLegalRatio),densityDecile:Math.floor(10*m.density),maxUnlock:m.maxUnlock}))inc(name,x);
 m.bends.forEach(x=>inc('bends',x));m.lengths.forEach(x=>inc('length',x));
 m.directionCounts.forEach((v,k)=>{for(let j=0;j<v;j++)inc('directionESWN',k)});
 let tail=0;for(let j=m.arrows-1;j>=0&&m.availablePerMove[j]===m.arrows-j;j--)tail++;
 cleanup.push(tail);(scores[Math.floor(i/100)]??=[]).push(l.difficulty);
 const geo=JSON.stringify(b.arrows),sig=canonical(b);if(geometrySeen.has(geo))exact++;if(canonicalSeen.has(sig))equivalent++;geometrySeen.add(geo);canonicalSeen.add(sig);
 const signature=b.arrows.map((_,id)=>b.blockers[id].length+'/'+b.unlocks[id].length).sort().join(',');
 shapes.set(signature,(shapes.get(signature)||0)+1);
 for(let k=0;k<6;k++){
  const n=k===4?b.n+2:b.n;
  let paths=b.arrows.map(p=>p.map(c=>{const x=c%b.n,y=Math.floor(c/b.n);
   const [a,d]=[[b.n-1-y,x],[b.n-1-x,b.n-1-y],[b.n-1-x,y],[x,b.n-1-y],[x+1,y+1],[x,y]][k];return d*n+a}));
  if(k===5)paths.reverse();
  const v=E.compile(n,paths),rename=id=>k===5?paths.length-1-id:id;
  for(let id=0;id<paths.length;id++)assert.deepEqual(v.blockers[rename(id)],b.blockers[id].map(rename));
  assert.ok(E.verifyOrder(v,l.solution.map(rename)));transforms++;
 }
}
let trace={};assert.equal(generate(42794,4,trace),null);
assert.equal(W.choose(42794,4,'cascade',fallback,1).source,'packaged');
console.log(JSON.stringify({batch,matrix,trace,peakRssKiB:process.resourceUsage().maxRSS,transforms,hist,exact,equivalent,degreeSignatures:shapes.size,largestSignatureGroup:Math.max(...shapes.values()),endgame:summary(cleanup),difficultyByHundred:scores.map(s=>s.reduce((a,b)=>a+b)/s.length)},null,2));
