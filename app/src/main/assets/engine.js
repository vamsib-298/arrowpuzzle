'use strict';
const Engine = (() => {
  const directions = [[1,0],[0,1],[-1,0],[0,-1]];
  const inGrid = (n,x,y) => x >= 0 && y >= 0 && x < n && y < n;
  function delta(a,b,n) { return [b%n-a%n, Math.floor(b/n)-Math.floor(a/n)]; }
  function ray(n,path) {
    if (!Array.isArray(path) || path.length < 2) throw Error('Invalid path length');
    const head = path[path.length-1];
    const [dx,dy] = delta(path[path.length-2],head,n);
    if (!Number.isInteger(n) || n<2 || n>48 || Math.abs(dx)+Math.abs(dy)!==1) throw Error("Invalid escape direction");
    const cells = [];
    let x = head%n + dx, y = Math.floor(head/n) + dy;
    while (inGrid(n,x,y)) { cells.push(y*n+x); x += dx; y += dy; }
    return cells;
  }
  function compile(n,paths) {
    if (!Number.isInteger(n) || n<2 || n>48 || !Array.isArray(paths) || !paths.length || paths.length>n*n/2) throw Error('Invalid dimensions');
    const grid = new Int16Array(n*n).fill(-1);
    const arrows = Array.from(paths,(p,id) => {
      if (!Array.isArray(p) || p.length<2 || p.length>n*n) throw Error('Invalid path length');
      for (let i=0;i<p.length;i++) {
        const c=p[i];
        if (!Number.isInteger(c) || c<0 || c>=grid.length || grid[c]!==-1) throw Error('Invalid occupancy');
        if (i && delta(p[i-1],c,n).reduce((s,v)=>s+Math.abs(v),0)!==1) throw Error('Invalid segment');
        grid[c]=id;
      }
      return Object.freeze(p.slice());
    });
    const blockers = arrows.map((p,id) => {
      const ids = [...new Set(ray(n,p).map(c=>grid[c]).filter(v=>v>=0))];
      if (ids.includes(id)) throw Error('Arrow faces its own path');
      return Object.freeze(ids);
    });
    const unlocks = arrows.map(()=>[]);
    blockers.forEach((ids,i)=>ids.forEach(b=>unlocks[b].push(i)));
    return Object.freeze({n, arrows:Object.freeze(arrows), blockers:Object.freeze(blockers), unlocks:Object.freeze(unlocks.map(Object.freeze))});
  }
  function solve(board) {
    const counts = board.blockers.map(a=>a.length);
    const queue = [], depth = counts.map(()=>1);
    counts.forEach((v,i)=>{if(!v) queue.push(i);});
    for(let i=0;i<queue.length;i++) for(const next of board.unlocks[queue[i]]) {
      depth[next]=Math.max(depth[next],depth[queue[i]]+1);
      if(--counts[next]===0) queue.push(next);
    }
    const solved = queue.length===counts.length;
    return {order:queue,solved,depth:solved?Math.max(...depth):0};
  }
  function components(board) {
    const seen=new Uint8Array(board.arrows.length), groups=[];
    for(let root=0;root<board.arrows.length;root++){
      if(seen[root])continue;
      const g=[], q=[root]; seen[root]=1;
      for(let i=0;i<q.length;i++){
        const v=q[i]; g.push(v);
        for(const w of board.blockers[v])if(!seen[w]){seen[w]=1;q.push(w);}
        for(const w of board.unlocks[v])if(!seen[w]){seen[w]=1;q.push(w);}
      }
      groups.push(g);
    }
    return groups;
  }
  function scc(board) {
    let seq=0;const n=board.arrows.length,idx=new Int32Array(n).fill(-1),low=new Int32Array(n),on=new Uint8Array(n),st=[],groups=[];
    function visit(v){
      idx[v]=low[v]=seq++; st.push(v); on[v]=1;
      for(const w of board.unlocks[v]){
        if(idx[w]===-1){visit(w);low[v]=Math.min(low[v],low[w]);}
        else if(on[w])low[v]=Math.min(low[v],idx[w]);
      }
      if(low[v]===idx[v]){
        const g=[]; let w;
        do{w=st.pop();on[w]=0;g.push(w);}while(w!==v);
        groups.push(g);
      }
    }
    for(let v=0;v<n;v++)if(idx[v]===-1)visit(v);
    return groups;
  }
  // Independent oracle inspects coordinates of every active path without using ray or the occupancy index.
  function referenceBlocker(board,id,live) {
    const p=board.arrows[id], h=p.at(-1), prev=p.at(-2), n=board.n;
    const hx=h%n, hy=Math.floor(h/n), dx=hx-prev%n, dy=hy-Math.floor(prev/n);
    let best=Infinity, found=-1;
    for(const other of live) if(other!==id) for(const cell of board.arrows[other]) {
      const x=cell%n-hx, y=Math.floor(cell/n)-hy, forward=x*dx+y*dy;
      if(x*dy===y*dx && forward>0 && forward<best) { best=forward; found=other; }
    }
    return found;
  }
  function verifyOrder(board,order) {
    if(!Array.isArray(order) || order.length!==board.arrows.length) return false;
    const live=new Set(board.arrows.keys());
    for(const id of order) {
      if(!live.has(id) || referenceBlocker(board,id,live)!==-1) return false;
      live.delete(id);
    }
    return !live.size;
  }
  function initial(board,mode='classic') {
    return {live:board.arrows.map(()=>true),lives:3,mode,history:[],paused:false,serial:0};
  }
  function status(s) { return !s.live.includes(true)?'won':s.lives===0?'lost':s.paused?'paused':'playing'; }
  function explainHint(board,s) {
    if(status(s)!=='playing') return {id:-1,unlocks:[],reason:'No active move available.'};
    const n=board.arrows.length;
    // Compute longest remaining directed dependent chain height per live arrow in O(A + E).
    const indeg=new Int32Array(n), topo=new Int32Array(n), remHeight=new Int32Array(n);
    for(let u=0;u<n;u++) if(s.live[u]) for(const v of board.unlocks[u]) if(s.live[v]) indeg[v]++;
    let head=0, tail=0;
    for(let u=0;u<n;u++) if(s.live[u] && indeg[u]===0) topo[tail++]=u;
    while(head<tail){
      const u=topo[head++];
      for(const v of board.unlocks[u]) if(s.live[v] && --indeg[v]===0) topo[tail++]=v;
    }
    for(let i=tail-1;i>=0;i--){
      const u=topo[i];
      let h=1;
      for(const v of board.unlocks[u]) if(s.live[v] && remHeight[v]+1>h) h=remHeight[v]+1;
      remHeight[u]=h;
    }
    let best=-1, score=-1, bestHeight=-1, bestUnlocks=[];
    for(const [id,alive] of s.live.entries()) if(alive && board.blockers[id].every(b=>!s.live[b])) {
      const unlocks=board.unlocks[id].filter(next=>s.live[next] && board.blockers[next].every(b=>b===id || !s.live[b]));
      const h=remHeight[id];
      if(unlocks.length>score || (unlocks.length===score && h>bestHeight)){
        score=unlocks.length;bestHeight=h;best=id;bestUnlocks=unlocks;
      }
    }
    if(best<0) return {id:-1,unlocks:[],reason:'No clear arrow remains.'};
    const reason=bestUnlocks.length
      ?'Removing arrow '+(best+1)+' opens the exit for arrow '+(bestUnlocks[0]+1)+'.'
      :'Arrow '+(best+1)+' has an unobstructed exit path to the edge.';
    return {id:best,unlocks:bestUnlocks,reason};
  }
  function hint(board,s) { return explainHint(board,s).id; }
  function dispatch(board,s,cmd) {
    if(!cmd || cmd.seq!==s.serial+1 || !Number.isSafeInteger(cmd.seq)) return {state:s,event:'ignored',blocker:-1};
    const type=cmd.type, id=cmd.id;
    let next={...s,serial:cmd.seq}, event='ignored', blocker=-1;
    if(type==='restart') {next={...initial(board,s.mode),serial:cmd.seq};event='restarted';}
    else if(type==='pause' && status(s)==='playing') {next.paused=true;event='paused';}
    else if(type==='resume' && s.paused) {next.paused=false;event='resumed';}
    else if(type==='undo' && !s.paused && s.history.length) {
      const last=s.history.at(-1);
      next.live=s.live.slice();next.live[last.id]=true;next.lives=last.lives;
      next.history=s.history.slice(0,-1);event='undone';
    } else if(type==='attempt' && status(s)==='playing' && Number.isInteger(id) && id>=0 && id<board.arrows.length && s.live[id]) {
      blocker=board.blockers[id].find(b=>s.live[b]) ?? -1;
      if(blocker===-1) {next.live=s.live.slice();next.live[id]=false;event='removed';}
      else {if(!['zen','flow'].includes(s.mode)) next.lives=Math.max(0,next.lives-1);event='blocked';}
      if(event==='removed' || next.lives!==s.lives) next.history=[...s.history,{id,lives:s.lives}];
    }
    return {state:event==='ignored'?s:next,event,blocker};
  }
  function checkInvariants(board,s) {
    const errors=[];
    if(!s || !Array.isArray(s.live) || s.live.length!==board.arrows.length) errors.push('Invalid live mask');
    if(!Number.isInteger(s.lives) || s.lives<0) errors.push('Invalid life count');
    if(!Number.isInteger(s.serial) || s.serial<0) errors.push('Invalid serial');
    if(errors.length) return errors;
    const liveIds=[], seen=new Set();
    for(let id=0;id<board.arrows.length;id++) if(s.live[id]){
      liveIds.push(id);
      for(const c of board.arrows[id]){if(seen.has(c))errors.push('Overlapping live cell '+c);seen.add(c);}
    }
    for(const id of liveIds){
      const fast=board.blockers[id].find(b=>s.live[b]) ?? -1;
      const oracle=referenceBlocker(board,id,liveIds);
      if(fast!==oracle) errors.push('Blocker mismatch on '+id+': '+fast+' vs '+oracle);
    }
    return errors;
  }
  function buildRowColIndex(n, paths) {
    const rows = Array.from({ length: n }, () => []);
    const cols = Array.from({ length: n }, () => []);
    for (let id = 0; id < paths.length; id++) {
      for (const c of paths[id]) {
        const x = c % n, y = Math.floor(c / n);
        rows[y].push({ pos: x, id });
        cols[x].push({ pos: y, id });
      }
    }
    const cmp = (a, b) => a.pos - b.pos;
    for (let i = 0; i < n; i++) { rows[i].sort(cmp); cols[i].sort(cmp); }
    return {
      n,
      rows,
      cols,
      insertCell(cell, id) {
        const x = cell % n, y = Math.floor(cell / n);
        const r = rows[y]; let i = 0; while (i < r.length && r[i].pos < x) i++; r.splice(i, 0, { pos: x, id });
        const c = cols[x]; let j = 0; while (j < c.length && c[j].pos < y) j++; c.splice(j, 0, { pos: y, id });
      },
      removeCell(cell, id) {
        const x = cell % n, y = Math.floor(cell / n);
        const r = rows[y]; const ri = r.findIndex(e => e.pos === x && e.id === id); if (ri >= 0) r.splice(ri, 1);
        const c = cols[x]; const ci = c.findIndex(e => e.pos === y && e.id === id); if (ci >= 0) c.splice(ci, 1);
      }
    };
  }
  function lowerBound(arr, target) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (arr[mid].pos < target) lo = mid + 1; else hi = mid; }
    return lo;
  }
  function rayMeta(n, path) {
    const h = path[path.length - 1], prev = path[path.length - 2];
    return { hx: h % n, hy: Math.floor(h / n), dx: h % n - prev % n, dy: Math.floor(h / n) - Math.floor(prev / n) };
  }
  function queryRowColBlockers(index, n, path, selfId, live, all = false) {
    const { hx, hy, dx, dy } = rayMeta(n, path);
    const list = dy === 0 ? index.rows[hy] : index.cols[hx];
    const origin = dy === 0 ? hx : hy, step = dy === 0 ? dx : dy;
    const out = all ? [] : null, seen = all ? new Set() : null;
    if (step > 0) {
      for (let i = lowerBound(list, origin + 1); i < list.length; i++) {
        const id = list[i].id;
        if (id === selfId) continue;
        if (!live || live[id]) {
          if (!all) return id;
          if (!seen.has(id)) { seen.add(id); out.push(id); }
        }
      }
    } else {
      for (let i = lowerBound(list, origin) - 1; i >= 0; i--) {
        const id = list[i].id;
        if (id === selfId) continue;
        if (!live || live[id]) {
          if (!all) return id;
          if (!seen.has(id)) { seen.add(id); out.push(id); }
        }
      }
    }
    return all ? out : -1;
  }
  function benchmarkRepresentations(boards) {
    const report = {};
    for (const [label, b] of Object.entries(boards)) {
      if (!b || b.rules === 2) continue;
      const n = b.n, count = b.arrows.length, words = Math.ceil((n * n) / 32);
      const rcIndex = buildRowColIndex(n, b.arrows);
      const liveArr = new Uint8Array(count).fill(1);
      // Bitset ray-mask & active-cell word masks
      const liveCellMask = new Uint32Array(words);
      const cellToArrow = new Int16Array(n * n).fill(-1);
      for (let id = 0; id < count; id++) for (const c of b.arrows[id]) {
        liveCellMask[c >>> 5] |= (1 << (c & 31));
        cellToArrow[c] = id;
      }
      const rayMasks = b.arrows.map(p => {
        const mask = new Uint32Array(words);
        for (const c of ray(n, p)) mask[c >>> 5] |= (1 << (c & 31));
        return mask;
      });
      const iters = label === 'extreme' ? 800 : label === 'large' ? 3000 : 12000;
      let s1 = 0, s2 = 0, s3 = 0;
      const t1 = performance.now();
      for (let k = 0; k < iters; k++) { const id = k % count; s1 += (b.blockers[id].find(x => liveArr[x]) ?? -1); }
      const d1 = performance.now() - t1;
      const t2 = performance.now();
      for (let k = 0; k < iters; k++) { const id = k % count; s2 += queryRowColBlockers(rcIndex, n, b.arrows[id], id, liveArr, false); }
      const d2 = performance.now() - t2;
      const t3 = performance.now();
      for (let k = 0; k < iters; k++) {
        const id = k % count, rm = rayMasks[id];
        let hit = -1;
        for (let w = 0; w < words; w++) {
          const overlap = rm[w] & liveCellMask[w];
          if (overlap) { const bit = Math.clz32(overlap & -overlap) ^ 31; hit = cellToArrow[(w << 5) + bit]; break; }
        }
        s3 += hit >= 0 ? 1 : -1;
      }
      const d3 = performance.now() - t3;
      const memFlat = b.blockers.reduce((s, r) => s + r.length * 4 + 32, n * n * 2);
      const memRowCol = n * 2 * 32 + b.arrows.reduce((s, a) => s + a.length * 2 * 24, 0);
      const memBitset = count * words * 4 + words * 4 + n * n * 2;
      report[label] = {
        n, arrows: count,
        flatPrecomputed: { nsPerQuery: Number(((d1 * 1e6) / iters).toFixed(1)), approxBytes: memFlat, checksum: s1 },
        rowColIndex: { nsPerQuery: Number(((d2 * 1e6) / iters).toFixed(1)), approxBytes: memRowCol, checksum: s2 },
        bitsetMask: { nsPerQuery: Number(((d3 * 1e6) / iters).toFixed(1)), approxBytes: memBitset, checksum: s3 }
      };
    }
    return report;
  }
  // Ring-buffer incremental DAG tracker (strictly scoped to static rules=1 boards).
  function createIncrementalGraph(board) {
    if (!board || board.rules === 2) throw Error('Static incremental DAG requires Classic rules=1 board');
    const count = board.arrows.length;
    const pending = new Int32Array(count);
    const live = new Uint8Array(count).fill(1);
    const queue = new Int32Array(count);
    const scratchPending = new Int32Array(count);
    let legalCount = 0;
    for (let i = 0; i < count; i++) {
      pending[i] = board.blockers[i].length;
      if (pending[i] === 0) legalCount++;
    }
    function reset() {
      live.fill(1); legalCount = 0;
      for (let i = 0; i < count; i++) {
        pending[i] = board.blockers[i].length;
        if (pending[i] === 0) legalCount++;
      }
    }
    function remove(id) {
      if (id < 0 || id >= count || !live[id] || pending[id] !== 0) return false;
      live[id] = 0;
      legalCount--;
      for (const dep of board.unlocks[id]) {
        if (--pending[dep] === 0 && live[dep]) legalCount++;
      }
      return true;
    }
    function undo(id) {
      // live[id] is undefined for non-index ids (undefined, NaN, 1.5), which must be rejected, not thrown on.
      if (id < 0 || id >= count || live[id] !== 0) return false;
      live[id] = 1;
      if (pending[id] === 0) legalCount++;
      for (const dep of board.unlocks[id]) {
        if (live[dep] && pending[dep] === 0) legalCount--;
        pending[dep]++;
      }
      return true;
    }
    function restoreFromLive(liveMask) {
      live.fill(0); legalCount = 0; pending.fill(0);
      for (let i = 0; i < count; i++) if (liveMask[i]) live[i] = 1;
      // pending counts live blockers for dead arrows too, so later undo/remove stay exact.
      for (let i = 0; i < count; i++) {
        let rem = 0;
        for (const b of board.blockers[i]) if (live[b]) rem++;
        pending[i] = rem;
        if (live[i] && rem === 0) legalCount++;
      }
    }
    function solveRemaining() {
      scratchPending.set(pending);
      let head = 0, tail = 0, alive = 0;
      for (let i = 0; i < count; i++) if (live[i]) { alive++; if (scratchPending[i] === 0) queue[tail++] = i; }
      const order = [];
      while (head < tail) {
        const cur = queue[head++];
        order.push(cur);
        for (const dep of board.unlocks[cur]) {
          if (live[dep] && --scratchPending[dep] === 0) queue[tail++] = dep;
        }
      }
      return { solved: tail === alive, order };
    }
    function available() {
      const out = [];
      for (let i = 0; i < count; i++) if (live[i] && pending[i] === 0) out.push(i);
      return out;
    }
    return { pending, live, getLegalCount: () => legalCount, reset, remove, undo, restoreFromLive, solveRemaining, available };
  }
  return {
    directions, inGrid, ray, compile, solve, components, scc, referenceBlocker, verifyOrder,
    initial, status, explainHint, hint, dispatch, checkInvariants,
    buildRowColIndex, queryRowColBlockers, benchmarkRepresentations, createIncrementalGraph
  };
})();
if(typeof module!=='undefined') module.exports=Engine;
