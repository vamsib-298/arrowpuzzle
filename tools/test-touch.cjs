const assert=require('node:assert/strict');
const T=require('../app/src/main/assets/touch.js');
const {random}=require('./content.cjs');
const rand=random(213),traces=[[0,[[[0,0],[40,0]]]], [1,[[[0,20],[40,20]]]]];
let ambiguous=0,empty=0;
for(let i=0;i<100000;i++){
  const x=(rand(800)-200)/10,y=(rand(600)-200)/10;
  const outside=Math.max(-x,0,x-40);
  const a=Math.hypot(outside,y),b=Math.hypot(outside,y-20);
  const expected=Math.min(a,b)>15?-1:Math.max(a,b)<=15 && Math.abs(a-b)<=4?-2:a<b?0:1;
  assert.equal(T.pick(x,y,traces,15,4),expected);if(expected===-1)empty++;if(expected===-2)ambiguous++;
}
const p=[[0,10],[10,10],[10,0],[10,-100]];
for(let i=0;i<=60;i++){const curve=T.samplePath(p,i);assert.ok(Math.abs(curve.slice(1).reduce((s,v,j)=>s+Math.hypot(v[0]-curve[j][0],v[1]-curve[j][1]),0)-20)<1e-9);}
console.log(JSON.stringify({touchCases:100000,ambiguous,empty,lengthChecks:61}));
