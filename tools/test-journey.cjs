'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({js,send,tap,click,btn,wait})=>{
 const out=path.resolve(__dirname,'../docs/testing/evidence/journey');
 fs.mkdirSync(out,{recursive:true});
 async function shot(name){
   await js('document.activeElement.blur();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
   fs.writeFileSync(path.join(out,name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await shot('lesson');
 assert.deepEqual(await js(`(()=>{
   const old={version:2,cube3dIntroduced:true,mode:'classic',wins:{'classic/3':true},
     sessions:{classic:{index:4},'timed/classic':{index:8}},ledger:{'win:classic/3':{xp:15}}};
   const migrated=migrateBook(structuredClone(old));
   old.sessions.normal={index:29};
   return [migrated.mode,migrated.sessions.normal.index,migrated.sessions['timed/normal'].index,
     Object.keys(migrated.wins),Object.keys(migrated.ledger),migrateBook(old).sessions.normal.index];
 })()`),['normal',4,8,['normal/3'],['win:normal/3'],29]);
 assert.ok(await js('lessonActive() && !!document.querySelector(".coach")'));
 await click('library');
 assert.equal(await js('sheet.querySelector("input")===null'),true);
 await btn('Back');
 await tap(0);await wait('!busy');await tap(1);await wait('sheet.open');
 assert.equal(await js('book.tutorialDone'),true);
 await btn('Next puzzle');assert.equal(await js('index'),1);
 assert.equal(await js('board.arrows.length'),4);
 await js('setPreview(0)');
 assert.equal(await js('getComputedStyle(document.querySelector(".preview")).transform'),'none');
 await js('setPreview(-1);act(0)');
 await wait('!!flights.get(0)?.ghost.getAttribute("d")');
 assert.equal(await js('flights.get(0).ghost.hasAttribute("transform")'),false);
 await wait('!busy');await click('undo');
 await click('hint');await click('hint');assert.equal(await js('assists.hints'),1);
 await js('act(0)');await wait('!busy');await click('hint');await click('undo');
 await click('hint');assert.equal(await js('sheet.querySelectorAll("button").length'),2);
 await btn('Keep playing');
 await js('window.RewardAds={watch(id){window.ticket=id}}');
 await click('hint');await shot('reward-test');
 await btn('Watch ad · 2 hints');await js('rewardResult(ticket,false)');
 assert.equal(await js('assists.hints'),0);
 await click('hint');await btn('Watch ad · 2 hints');
 await js('rewardResult(ticket,true);rewardResult(ticket,true)');
 assert.equal(await js('assists.hints'),2);
 await js('act(0)');await wait('!busy');await click('undo');
 assert.equal(await js('assists.undos'),0);
 await js('act(0)');await wait('!busy');await click('undo');
 await btn('Watch ad · clear one piece');await js('rewardResult(ticket,true);rewardResult(ticket,true)');
 await wait('!busy');assert.equal(await js('state.live.filter(Boolean).length'),2);
 await send('Page.reload',{});await wait("typeof state !== 'undefined' && book.mode==='normal' && state.live.filter(Boolean).length===2");
 if(await js('state.paused'))await btn('Resume');
 assert.equal(await js('assists.undos'),0);
 await click('mode');await btn('3D Cube');
 await js('load(5)');await wait('cubeViewport.getStateSnapshot().styles.length===5');
 await shot('mixed-cube');
 await js("load(2)");await shot('trains');
 await js("load(1)");await shot('jelly');
 await js("load(0)");await shot('snakes');
 await js('load(1050)');
 await wait('board.n===8 && cubeViewport.getStateSnapshot().hits>0');
 await shot('advanced-cube');
 await js('actCube(Cube3D.explainHint(board,state).id)');
 await send('Page.reload',{});
 await wait("typeof board!=='undefined' && board?.isCube3D && index===1050 && state.live.filter(v=>!v).length===1");
 console.log('PASS guided play, flat transforms, progression, saved limits, offline help, refused and duplicate rewards, single auto-move, mixed pieces');
};
