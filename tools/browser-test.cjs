'use strict';
// Drive a local Chromium build over the DevTools pipe. Only the test HTTP server can serve app assets.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
const assets=path.resolve(__dirname,'../app/src/main/assets'),out=path.resolve(__dirname,'../.work');
fs.mkdirSync(out,{recursive:true});
const browser=process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const server=http.createServer((req,res)=>{
 const name=req.url==='/'?'index.html':req.url.slice(1);
 if(!/^[a-z0-9_-]+\.(html|css|js|wav|svg)$/.test(name)){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',({js:'application/javascript',html:'text/html',css:'text/css',wav:'audio/wav',svg:'image/svg+xml'})[name.split('.').at(-1)]);
 fs.createReadStream(path.join(assets,name)).pipe(res);
});
let chrome;
async function run(){
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const profile=fs.mkdtempSync(path.join(out,'chrome-test-'));
 chrome=spawn(browser,['--headless','--disable-gpu','--no-sandbox','--disable-breakpad','--disable-crash-reporter','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true,env:{...process.env,TMP:out,TEMP:out}});
 const portFile=path.join(profile,'DevToolsActivePort');
 for(let i=0;i<100 && !fs.existsSync(portFile);i++)await new Promise(r=>setTimeout(r,100));
 const [port,route]=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);
 const socket=new WebSocket('ws://127.0.0.1:'+port+route);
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
 async function wait(test){for(let i=0;i<80;i++){if(await js(test))return;await new Promise(r=>setTimeout(r,80));}throw Error('UI timeout '+test+' '+errors.join());}
 await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await wait("document.querySelectorAll('svg g').length===4");
 async function click(id){await js("document.getElementById("+JSON.stringify(id)+").click()");}
 async function btn(name){await js("[...document.querySelectorAll('dialog button')].find(b=>b.textContent==="+JSON.stringify(name)+").click()");}
 async function tap(id){
  const [x,y]=await js('(()=>{const p=svg.createSVGPoint();[p.x,p.y]=point(board.arrows['+id+'].at(-1));const t=p.matrixTransform(svg.getScreenCTM());return [t.x,t.y];})()');
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
 }
 await click('hint');assert.equal(await js("by('message').textContent.includes('clear')"),true);
 await tap(1);await tap(1);assert.equal(await js('state.lives'),2);await click('undo');assert.equal(await js('state.lives'),3);
 await click('fit');assert.equal(await js('cam.z'),2);
 await tap(0);await wait('!busy');assert.equal(await js('state.live[0]'),false);
 await send('Page.reload',{});await wait("document.querySelectorAll('svg g').length===3");assert.equal(await js('cam.z'),2);
 if(await js('state.paused'))await btn('Resume');
 await click('fit');await click('undo');for(let i=0;i<3;i++){await tap(1);await new Promise(r=>setTimeout(r,320));}
 await wait("document.querySelector('dialog[open] h2')?.textContent==='Out of lives'");await btn('Retry puzzle');
 await click('pause');await send('Page.reload',{});await wait("document.querySelector('dialog[open] h2')?.textContent==='Paused'");
 await btn('Resume');assert.equal(await js('state.paused'),false);
 while(await js("Engine.status(state)==='playing'")){await tap(await js('Engine.hint(board,state)'));await wait('!busy');}
 assert.equal(await js("by('sheetTitle').textContent"),'Board cleared');await btn('Next puzzle');
 await click('settings');await js("const sel=document.querySelector('dialog select');sel.value='night';sel.onchange()");await btn('Done');
 assert.equal(await js('document.body.dataset.theme'),'night');
 await click('mode');await btn('Zen · unlimited lives');await tap(1);assert.equal(await js('state.lives'),3);
 await click('mode');await btn('Daily · same board all day (UTC)');assert.equal(await js("by('title').textContent"),'Daily puzzle');
 await click('settings');await js("document.querySelector('dialog select').value='light';document.querySelector('dialog select').onchange()");await btn('Done');
 await click('library');await js("document.querySelector('dialog input').value=42");await btn('Open puzzle');
 await wait("by('title').textContent==='Puzzle 42'");await js("document.activeElement.blur()");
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
 await wait("document.querySelectorAll('svg g').length>0 && document.getElementById('message').textContent.includes('recovered')");
 assert.equal(await js('index'),previous.sessions[previous.mode].index);
 assert.deepEqual(await js('book.wins'),previous.wins);
 if(await js('state.paused'))await btn('Resume');
 await click('mode');await btn('Endless');
 const tier=await js('endlessTier');
 await js("book.prefs.reduced=true;for(let i=0;i<board.arrows.length;i++)act(Engine.hint(board,state))");
 await btn('Next puzzle');
 assert.equal(await js('endlessTier'),Math.min(4,tier+1));
 const nextBoard=await js('JSON.stringify(board.arrows)');
 await js('load()');assert.equal(await js('JSON.stringify(board.arrows)'),nextBoard);
 await click('mode');await btn('Silhouettes');assert.equal(await js('Workshop.valid(board)'),true);
 await click('mode');await btn('Puzzle workshop');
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
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{chrome?.kill();server.close();});



