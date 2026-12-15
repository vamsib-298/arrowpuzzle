'use strict';
// Drive a local Chromium build over the DevTools pipe. Only the test HTTP server can serve app assets.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../app/src/main/assets'),out=path.resolve(__dirname,'../.work');
fs.mkdirSync(out,{recursive:true});
const browser=process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const {keepAlive,stopBrowser}=require('./browser-process.cjs');
// Whole responses with Content-Length over a long-lived keep-alive socket (see browser-process.cjs).
const server=keepAlive(http.createServer((req,res)=>{
 const name=req.url==='/'?'index.html':req.url.slice(1);
 if(!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)){res.writeHead(404).end();return;}
 const body=fs.readFileSync(path.join(assets,name));
 res.writeHead(200,{'Content-Type':({js:'application/javascript',html:'text/html',css:'text/css',wav:'audio/wav',svg:'image/svg+xml'})[name.split('.').at(-1)],'Content-Length':body.length});
 res.end(body);
}));
// Chromium may still hold DevToolsActivePort open for writing when it first appears (EBUSY on Windows).
async function readPortFile(portFile){
 for(let i=0;;i++){
  try{const text=fs.existsSync(portFile)?fs.readFileSync(portFile,'utf8').trim():'';if(text.includes('\n'))return text.split(/\r?\n/);}
  catch(e){if(e.code!=='EBUSY'&&e.code!=='EPERM')throw e;}
  if(i>=150)throw Error('DevToolsActivePort not ready');
  await new Promise(r=>setTimeout(r,100));
 }
}
let chrome,socket,profile;
const shutdown=()=>stopBrowser(chrome,{socket,server,profile});
async function run(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 profile=fs.mkdtempSync(path.join(out,'chrome-test-'));
 chrome=spawn(browser,['--headless','--disable-gpu','--no-sandbox','--disable-breakpad','--disable-crash-reporter','--no-first-run','--disable-component-update','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true,env:{...process.env,TMP:profile,TEMP:profile}});
 const [port,route]=await readPortFile(path.join(profile,'DevToolsActivePort'));
 socket=new WebSocket('ws://127.0.0.1:'+port+route);
 await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail;});
 const pending=new Map(),errors=[];let serial=0;
 socket.onmessage=e=>{const msg=JSON.parse(e.data);
   if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
   const p=pending.get(msg.id);if(!p)return;pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);
 };
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>reject(Error('Timed out '+method)),15000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,sessionId}));});
 const {targetId}=await call('Target.createTarget',{url:'about:blank'}),{sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
 const send=(m,p)=>call(m,p,sessionId);
 await send('Runtime.enable');await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:true});
 const js=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);return r.result.value;};
 async function wait(test,tries=80){for(let i=0;i<tries;i++){if(await js(test))return;await new Promise(r=>setTimeout(r,80));}throw Error('UI timeout '+test+' '+errors.join());}
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await wait("typeof book !== 'undefined' && book.mode==='normal' && board?.arrows.length===2",200);
 if(process.argv.includes('--journey')){
   await require('./test-journey.cjs')({js,send,tap,click,btn,wait});
   assert.deepEqual(errors,[]); return;
 }
 await click('mode');await btn('3D Cube');
 await wait("board?.isCube3D && !by('cubeCanvas').hidden");
 const milestones=process.argv.includes('--milestones');
 if(milestones){
   const outDir=path.resolve(__dirname,'../docs/testing/evidence/audit003/celebrations');
   fs.mkdirSync(outDir,{recursive:true});
   await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
   fs.writeFileSync(path.join(outDir,'cube.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 await click('mode'); await btn('Normal');
 await js('load(1)');
 await wait("document.querySelectorAll('#board g[data-id]').length===4",200);
 async function click(id){await js("document.getElementById("+JSON.stringify(id)+").click()");}
 async function btn(name){await js("[...document.querySelectorAll('dialog button')].find(b=>b.textContent==="+JSON.stringify(name)+").click()");}
 async function tap(id){
  const [x,y]=await js('(()=>{const p=svg.createSVGPoint();[p.x,p.y]=point(board.arrows['+id+'].at(-1));const t=p.matrixTransform(svg.getScreenCTM());return [t.x,t.y];})()');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
 }
 if(process.argv.includes('--minimal')){
   await require('./test-minimal.cjs')({js,send,tap,click,btn,wait});
   assert.deepEqual(errors,[]); return;
 }
 if(milestones || process.argv.includes('--film')){
   const exercise = milestones ? './test-celebrations.cjs' : './film-celebrations.cjs';
   await require(exercise)({js,send,tap,click,btn,wait});
   assert.deepEqual(errors,[]);
   return;
 }
 await click('hint');assert.equal(await js("by('message').textContent.includes('clear')"),true);
 await tap(1);await tap(1);assert.equal(await js('state.lives'),2);await click('undo');assert.equal(await js('state.lives'),3);
 // Reduced motion: a blocked arrow must stay visible and still; with motion on, the nudge plays once and is not replayed by later redraws.
 const blockedView="(()=>{const g=document.querySelector('svg g[data-id=\"1\"]');return {opacity:getComputedStyle(g).opacity,recoil:g.classList.contains('recoil'),running:g.getAnimations().length}})()";
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await js('act(1)');assert.deepEqual(await js(blockedView),{opacity:'1',recoil:false,running:0});await click('undo');
 await send('Emulation.setEmulatedMedia',{features:[]});
 await js('act(1)');assert.equal((await js(blockedView)).recoil,true);
 await wait("!document.querySelector('svg g.recoil')");await js('render()');assert.deepEqual(await js(blockedView),{opacity:'1',recoil:false,running:0});
 await click('undo');assert.equal(await js('state.lives'),3);
 await js('restart()');await click('fit');assert.equal(await js('cam.z'),2);
 await tap(0);await wait('!busy');assert.equal(await js('state.live[0]'),false);
 await send('Page.reload',{});await wait("document.querySelectorAll('svg g').length===3",200);assert.equal(await js('cam.z'),2);
 if(await js('state.paused'))await btn('Resume');
 await click('fit');await click('undo');for(let i=0;i<3;i++){await tap(1);await new Promise(r=>setTimeout(r,320));}
 await wait("document.querySelector('dialog[open] h2')?.textContent==='Out of lives'");await btn('Retry puzzle');
 await click('pause');await send('Page.reload',{});await wait("document.querySelector('dialog[open] h2')?.textContent==='Paused'",200);
 await btn('Resume');assert.equal(await js('state.paused'),false);
 while(await js("Engine.status(state)==='playing'")){await tap(await js('Engine.hint(board,state)'));await wait('!busy');}
 assert.equal(await js("by('sheetTitle').textContent"),'Board cleared');await btn('Next puzzle');
 await click('settings');await js("const sel=document.querySelector('dialog select');sel.value='night';sel.onchange()");await btn('Done');
 assert.equal(await js('document.body.dataset.theme'),'night');
 await js("book.mode='zen';load(0)");await tap(1);assert.equal(await js('state.lives'),3);
 await js("book.mode='daily';load()");assert.equal(await js('book.mode'),'daily');await click('mode');await btn('Normal');
 await click('settings');await js("document.querySelector('dialog select').value='light';document.querySelector('dialog select').onchange()");await btn('Done');
 await js('load(41)');
 await wait("by('title').textContent==='Level 42'");await js("document.activeElement.blur()");
 const pic=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'gameplay.png'),Buffer.from(pic.data,'base64'));
 for(const [width,height] of [[320,568],[800,1280],[800,390]]){await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));}
 // Touch cancel, pinch and empty input must preserve the entire session.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:true});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
 const before=await js('JSON.stringify(state)');
 const pt=(x,y,id)=>({x,y,id,radiusX:4,radiusY:4});
 const cy=await js('svg.getBoundingClientRect().y+100');
 const dispatch=(type,touchPoints)=>send('Input.dispatchTouchEvent',{type,touchPoints});
 await dispatch('touchStart',[pt(140,cy,1)]);await dispatch('touchCancel',[]);
 await dispatch('touchStart',[pt(140,cy,1),pt(210,cy,2)]);
 await dispatch('touchMove',[pt(115,cy,1),pt(250,cy,2)]);await dispatch('touchEnd',[]);
 assert.ok(await js('cam.z>1'));assert.equal(await js('JSON.stringify(state)'),before);
 // Recover the previous committed profile, including its puzzle and achievements.
 const previous=await js("JSON.parse(localStorage.getItem(storageKey+'.previous'))");
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('arrow-atlas-1','broken json')"});await send('Page.reload',{});
 await wait("document.querySelectorAll('svg g').length>0 && document.getElementById('message').textContent.includes('recovered')",200);
 assert.equal(await js('index'),previous.sessions[previous.mode].index);
 assert.deepEqual(await js('book.wins'),previous.wins);
 if(await js('state.paused'))await btn('Resume');
 await js("book.mode='endless';load()");
 const tier=await js('endlessTier');
 await js("book.prefs.reduced=true;for(let i=0;i<board.arrows.length;i++)act(Engine.hint(board,state))");
 await btn('Next puzzle');
 assert.equal(await js('endlessTier'),Math.min(4,tier+1));
 const nextBoard=await js('JSON.stringify(board.arrows)');
 await js('load()');assert.equal(await js('JSON.stringify(board.arrows)'),nextBoard);
 await js("book.mode='art';load()");assert.equal(await js('Workshop.valid(board)'),true);
 await js('workshop()');
 await js("document.querySelector('textarea').value=JSON.stringify({rules:1,n:4,paths:[[0,1],[3,2]]})");
 await btn('Play this puzzle');assert.ok((await js("document.querySelector('dialog').textContent")).includes('no complete solution'));
 await js("document.querySelector('textarea').value=JSON.stringify({rules:1,n:3,name:'Turn',paths:[[0,3,4]]})");
 await btn('Play this puzzle');assert.equal(await js("by('title').textContent"),'Turn');
 await click('settings');
 for(const theme of ['neon','pastel','nature']){
   await js("{const picker=document.querySelector('dialog select');picker.value="+JSON.stringify(theme)+";picker.onchange()}");
   assert.equal(await js('document.body.dataset.theme'),theme);
 }
 await btn('Done');
 assert.deepEqual(errors,[]);console.log('PASS Chromium UI: hint, double tap, undo, zoom, loss, retry, paused reload, progression, themes, Zen, Daily, adaptive Endless, silhouette, editor rejection and play, three viewport widths, gesture cancellation, pinch and previous-save recovery');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(shutdown);



