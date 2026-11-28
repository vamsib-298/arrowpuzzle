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
    let best=-1, score=-1, bestUnlocks=[];
    for(const [id,alive] of s.live.entries()) if(alive && board.blockers[id].every(b=>!s.live[b])) {
      const unlocks=board.unlocks[id].filter(next=>s.live[next] && board.blockers[next].every(b=>b===id || !s.live[b]));
      if(unlocks.length>score){score=unlocks.length;best=id;bestUnlocks=unlocks;}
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
  return {directions,inGrid,ray,compile,solve,components,scc,referenceBlocker,verifyOrder,initial,status,explainHint,hint,dispatch,checkInvariants};
})();
if(typeof module!=='undefined') module.exports=Engine;
