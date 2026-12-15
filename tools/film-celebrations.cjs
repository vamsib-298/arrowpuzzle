'use strict';
// node tools/browser-test.cjs --film. Capture real Chrome frames and mix the
// game's offline Web Audio scores at their measured start times.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict');
module.exports=async({js,send,tap,wait})=>{
  const dir=fs.mkdtempSync(path.resolve(__dirname,'../.work/film-'));
  const dest=path.resolve(__dirname,'../docs/testing/evidence/audit003/celebrations/arrow-exits.mp4');
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await js(`book.prefs.quiet=false;book.prefs.reduced=false;window.notes=[];
    const playScore=Celebration.chime, playExit=Celebration.swoosh;
    Celebration.chime=(...args)=>{notes.push(['win',Date.now()]);return playScore(...args)};
    Celebration.swoosh=(ctx,out,s,done)=>{notes.push([s,Date.now()]);return playExit(ctx,out,s,done)}`);
  const frames=[];
  async function capture(ms){
    const end=Date.now()+ms;
    do{
      const t=Date.now(),name=frames.length+'.png';
      const shot=await send('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(dir,name),Buffer.from(shot.data,'base64'));
      frames.push({name,t});
      await new Promise(r=>setTimeout(r,Math.max(0,33-Date.now()+t)));
    }while(Date.now()<end);
  }
  await capture(580);
  for(let step=1;step<=4;step++){
    await tap(await js('Engine.hint(board,state)'));
    await capture(step===4?2200:1380);
    await wait('!busy');
  }
  const events=await js('notes');
  assert.deepEqual(events.map(e=>e[0]),[1,2,3,'win']);
  const length=(Date.now()-frames[0].t)/1000;
  const samples=Buffer.alloc(Math.ceil(length*44100)*4);
  for(const [s,t] of events){
    const data=await js(`(async()=>{
      const ctx=new OfflineAudioContext(1,44100,44100);
      ${s==='win'?'playScore(ctx,ctx.destination)':'playExit(ctx,ctx.destination,'+s+')'};
      const bytes=new Uint8Array((await ctx.startRendering()).getChannelData(0).buffer);
      let b='';for(let i=0;i<bytes.length;i+=8192)b+=String.fromCharCode(...bytes.subarray(i,i+8192));
      return btoa(b);
    })()`);
    Buffer.from(data,'base64').copy(samples,4*Math.round((t-frames[0].t)*44.1));
  }
  fs.writeFileSync(path.join(dir,'sound.f32'),samples);
  fs.writeFileSync(path.join(dir,'frames.txt'),frames.map(({name,t},i)=>'file '+name+'\nduration '+(((frames[i+1]?.t??(t+50))-t)/1000)+'\n').join(''));
  const ff=cp.execFileSync('python',['-c','import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'],{encoding:'utf8'}).trim();
  cp.execFileSync(ff,['-v','error','-f','concat','-i','frames.txt','-f','f32le','-ar','44100','-ac','1','-i','sound.f32','-vf','fps=30','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart','-y',dest],{cwd:dir,windowsHide:true});
  console.log({frames:frames.length,length,events,dest});
};
