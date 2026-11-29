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

// Audit 003 A003-02.03: Verify arrowhead triangle polygon, spatial bucket index, and CSS-scaled pickIndexed
const specs = [
  { id: 0, lines: [[[15, 15], [43, 15]]] }, // Arrow 0 heading right at (43, 15)
  { id: 1, lines: [[[43, 43], [15, 43]]] }, // Arrow 1 heading left at (15, 43)
  { id: 2, lines: [[[71, 15], [71, 43], [43, 43]]] } // L-bent arrow whose head shares cell near Arrow 1
];
const idx = T.buildIndex(specs, { pad: 15, gap: 28, headLen: 7, halfWing: 5 });
assert.ok(idx.buckets.size >= 4, 'Spatial buckets populated');
// Exact interior of Arrow 0 arrowhead triangle -> distance 0 inside triangle!
const tri0 = T.arrowHeadTriangle([43, 15], [15, 15], 7, 5);
assert.equal(T.triangleDistance(40, 15, tri0[0], tri0[1], tri0[2]), 0);
const hitHead0 = T.pickIndexed(40, 15, idx, 16, 4, { scale: 1.1 });
assert.equal(hitHead0.id, 0);
assert.equal(hitHead0.ambiguous, false);
// Equal midpoint between Arrow 0 (y=15) and horizontal y=43 within tol=20, gap=4 -> safely marked ambiguous (-2)
const specsClose = [
  { id: 10, lines: [[[15, 15], [43, 15]]] },
  { id: 11, lines: [[[15, 35], [43, 35]]] }
];
const idxClose = T.buildIndex(specsClose, { pad: 15, gap: 28 });
const hitMid = T.pickIndexed(29, 25, idxClose, 17, 4, { scale: 1.0 });
assert.equal(hitMid.id, -2);
assert.equal(hitMid.ambiguous, true);

// R002-04J: a zero-area head triangle (head == prev, or collinear corners) must not contain every point.
const degenerateTri = T.arrowHeadTriangle([43, 15], [43, 15], 7, 5);
assert.equal(T.triangleDistance(43, 15, ...degenerateTri), 0);
assert.equal(T.triangleDistance(1000, -1000, ...degenerateTri), Math.hypot(957, 1015));
assert.equal(T.triangleDistance(30, 0, [0, 0], [10, 0], [20, 0]), 10);
assert.equal(T.triangleDistance(15, 0, [0, 0], [10, 0], [20, 0]), 0);
const idxDegenerate = T.buildIndex([
  { id: 20, lines: [[[15, 15], [71, 15], [71, 15]]] }, // duplicated tail point -> zero-length head direction
  { id: 21, lines: [[[15, 43], [71, 43]]] }
], { pad: 15, gap: 28 });
const hitDegenerate = T.pickIndexed(40, 30, idxDegenerate, 16, 4, { scale: 1 });
assert.equal(hitDegenerate.id, 21, 'nearest shaft (13 units) wins over a degenerate head 15 units away');
assert.equal(hitDegenerate.distanceCss, 13);

console.log(JSON.stringify({touchCases:100000,ambiguous,empty,lengthChecks:61,indexedBuckets:idx.buckets.size,headTriangleAndAmbiguityPass:true}));
