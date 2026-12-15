'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function testCelebrations({ js, send, tap, click, btn, wait }) {
  const out = path.resolve(__dirname,'../docs/testing/evidence/audit003/celebrations');
  fs.mkdirSync(out,{recursive:true});
  async function capture(name) {
    await js("for(const anim of document.querySelector('.confetti')?.getAnimations({subtree:true})||[]){anim.pause();anim.currentTime=440}");
    const shot=await send('Page.captureScreenshot',{format:'png'});
    fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));
  }
  // Compile the actual score via Web Audio and measure the rendered buffers.
  const rendered=await js(`(async()=>{
    const results=[];
    for(const step of ["exit","win"]){
      const ctx=new OfflineAudioContext(1,44100,44100);
      if(step==="exit") Celebration.swoosh(ctx,ctx.destination,1); else Celebration.chime(ctx,ctx.destination);
      const pcm=(await ctx.startRendering()).getChannelData(0);
      let sum=0,peak=0,last=0;
      for(let i=0;i<pcm.length;i++){sum+=pcm[i]*pcm[i];peak=Math.max(peak,Math.abs(pcm[i]));if(Math.abs(pcm[i])>.001)last=i;}
      results.push({step,rms:Math.sqrt(sum/pcm.length),peak,end:last/44100});
    }
    return results;
  })()`);
  for(const [i,row] of rendered.entries()){
    assert.ok(row.rms>0.003 && row.peak<0.20);
    if(i)assert.ok(row.end>rendered[i-1].end);
  }
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await js(`book.prefs.quiet=false;book.prefs.reduced=false;window.stepsPlayed=[];
    for(const key of ['swoosh','chime']){
      const play=Celebration[key];Celebration[key]=(...args)=>{stepsPlayed.push(key);return play(...args)};
    }`);
  assert.equal(await js("document.querySelector('#progressTrack,#percent,.completion')===null"),true);
  assert.equal(await js("getComputedStyle(by('stage')).boxShadow==='none' && getComputedStyle(by('stage')).borderTopWidth==='0px'"),true);
  for(let step=1;step<=4;step++){
    await tap(await js('Engine.hint(board,state)'));
    await wait(step===4?"sheet.open && document.querySelector('.finale')":"!busy");
    assert.equal(await js("by('message').textContent.includes('%')"),false);
    if(step<4)assert.equal(await js("document.querySelector('.confetti')===null"),true);
    if(step===2||step===4)await capture('cleared-'+step*25);
    if(step===1){
      await click('undo');
      await tap(await js('Engine.hint(board,state)'));
      await wait('!busy');
      assert.equal(await js("document.querySelector('.confetti')===null"),true);
    }
  }
  assert.deepEqual(await js('stepsPlayed'),['swoosh','swoosh','swoosh','swoosh','chime']);
  await send('Page.reload',{});
  await wait("document.querySelector('dialog[open] h2')?.textContent==='Board cleared'");
  assert.equal(await js("document.querySelector('.confetti')===null"),true);
  await btn('Play again');
  await js("book.prefs.quiet=true;book.prefs.reduced=true");
  await tap(await js('Engine.hint(board,state)'));
  assert.equal(await js("document.querySelector('.confetti')===null && tone===null"),true);
  // Linked removals can finish in a single command.
  await js("close();book.custom={rules:2,n:4,name:'Pair',paths:[[0,1],[8,9]],links:[[0,1]]};book.mode='custom';load(0);act(0,'escape')");
  assert.equal(await js('Engine.status(state)'), 'won');
  assert.equal(await js("by('sheetTitle').textContent"),'Board cleared');
  assert.equal(await js("document.querySelector('.confetti')===null"),true);
  fs.writeFileSync(path.join(out,'audio-render.json'),JSON.stringify(rendered,null,2)+'\n');
  await js(`close();book.mode='cube3d';load(0);book.prefs.reduced=false;book.prefs.quiet=false;
    window.cubeSounds=[];
    for(const key of ['swoosh','chime']){
      const play=Celebration[key];Celebration[key]=(...args)=>{cubeSounds.push(key);return play(...args)};
    }`);
  const count=await js('board.pieces.length');
  for(let i=1;i<=count;i++){
    await js('actCube(Cube3D.explainHint(board,state).id)');
    await wait('activeVoices===0');
    assert.equal(await js("state.live.filter(Boolean).length"),count-i);
  }
  await wait("sheet.open && document.querySelector('.victory .medal')");
  assert.deepEqual(await js('cubeSounds'),[...Array(count-1).fill('swoosh'),'chime']);
  for(const [mode,index] of [['normal',480],['normal',960]]){
    await js("close();book.mode='"+mode+"';load("+index+");document.activeElement.blur()");
    await wait("document.querySelectorAll('#board g[data-id]').length>0");
    await capture(mode+'-'+(index+1));
  }
  console.log('PASS 3D Cube exit and win cues and intermediate, advanced renders');
  console.log('PASS exit sound and win chime, PCM output, undo suppression, restored win, restart, linked removal, mute and reduced motion');
};
