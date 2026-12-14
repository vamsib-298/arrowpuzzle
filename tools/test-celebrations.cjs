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
    for(let step=1;step<=4;step++){
      const ctx=new OfflineAudioContext(1,44100,44100);
      Celebration.chime(ctx,ctx.destination,step);
      const pcm=(await ctx.startRendering()).getChannelData(0);
      let sum=0,peak=0,last=0;
      for(let i=0;i<pcm.length;i++){sum+=pcm[i]*pcm[i];peak=Math.max(peak,Math.abs(pcm[i]));if(Math.abs(pcm[i])>.001)last=i;}
      results.push({step,rms:Math.sqrt(sum/pcm.length),peak,end:last/44100});
    }
    return results;
  })()`);
  for(const [i,row] of rendered.entries()){
    assert.ok(row.rms>0.005 && row.peak<0.13);
    if(i)assert.ok(row.end>rendered[i-1].end);
  }
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await js("book.prefs.quiet=false;book.prefs.reduced=false;window.stepsPlayed=[];const originalChime=Celebration.chime;Celebration.chime=(ctx,out,step)=>{stepsPlayed.push(step);return originalChime(ctx,out,step)}");
  for(let step=1;step<=4;step++){
    await tap(await js('Engine.hint(board,state)'));
    await wait(step===4?"sheet.open && document.querySelector('.finale')":"document.querySelector('#progressTrack .confetti') && !busy");
    assert.equal(await js("Number(by('fill').parentElement.getAttribute('aria-valuenow'))"),step*25);
    assert.equal(await js('highestQuarter'),step);
    if(step===2||step===4)await capture('cleared-'+step*25);
    if(step===1){
      await click('undo');
      await tap(await js('Engine.hint(board,state)'));
      await wait('!busy');
      assert.equal(await js("document.querySelector('.confetti')===null"),true);
    }
  }
  assert.deepEqual(await js('stepsPlayed'),[1,2,3,4]);
  await send('Page.reload',{});
  await wait("document.querySelector('dialog[open] h2')?.textContent==='Board cleared'");
  assert.equal(await js("document.querySelector('.confetti')===null"),true);
  await btn('Play again');
  await js("book.prefs.quiet=true;book.prefs.reduced=true");
  await tap(await js('Engine.hint(board,state)'));
  assert.equal(await js("highestQuarter===1 && document.querySelector('.confetti')===null && tone===null"),true);
  // Linked removals may cross several thresholds in a single command.
  await js("close();book.custom={rules:2,n:4,name:'Pair',paths:[[0,1],[8,9]],links:[[0,1]]};book.mode='custom';load(0);act(0,'escape')");
  assert.equal(await js('highestQuarter'),4);
  assert.equal(await js("by('sheetTitle').textContent"),'Board cleared');
  assert.equal(await js("document.querySelector('.confetti')===null"),true);
  fs.writeFileSync(path.join(out,'audio-render.json'),JSON.stringify(rendered,null,2)+'\n');
  await js(`close();book.mode='cube3d';load(0);book.prefs.reduced=false;book.prefs.quiet=false;
    window.cubeChimes=[];const playCube=Celebration.chime;
    Celebration.chime=(ctx,dest,step)=>{cubeChimes.push(step);return playCube(ctx,dest,step)}`);
  const count=await js('board.pieces.length');
  for(let i=1;i<=count;i++){
    await js('actCube(Cube3D.explainHint(board,state).id)');
    assert.equal(await js("by('percent').textContent"),Math.floor(i*100/count)+'%');
  }
  await wait("sheet.open && document.querySelector('.victory .medal')");
  assert.deepEqual(await js('cubeChimes'),[1,2,3,4]);
  for(const [mode,index] of [['classic',480],['classic',960],['expert',12]]){
    await js("close();book.mode='"+mode+"';load("+index+");document.activeElement.blur()");
    await wait("document.querySelectorAll('#board g[data-id]').length>0");
    await capture(mode+'-'+(index+1));
  }
  console.log('PASS 3D Cube milestone sequence and intermediate, advanced and Expert renders');
  console.log('PASS four milestone scores, PCM output, undo suppression, restored win, restart, linked removal, mute and reduced motion');
};
