'use strict';
// R002-08d zero-credit play: a player who never watches ads and never buys anything.
// Real headless Edge run of the shipped assets. Ads: consent denied + fill disabled. Purchases: started then cancelled.
// Network: every non-local request is failed (like the Android WebView, which has no INTERNET permission),
// then the browser is switched fully offline for the rest of the session.
// Reproduce: $env:CHROME_BIN="C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe";
//   node .work\swarm\slot.cjs browser --tag E08-ZERO --timeout 20 -- node research\r002\r002_08d_zero_credit.cjs
const fs = require('node:fs');
const path = require('node:path');
const { launch, ROOT } = require('../lib/cdp.cjs');

const OUT = path.join(ROOT, 'research', 'r002', 'results_r002_08d_zero_credit.json');
const EVID = path.join(ROOT, 'research', 'r002', 'evidence', 'zero_credit');
fs.mkdirSync(EVID, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const res = { started: new Date().toISOString(), steps: [], classic: [], zen: [], late: [], outOfLives: [], hints: {}, network: { external: [], failedLocal: [] }, dialogsSeen: {}, adCalls: null, purchaseCalls: null, errors: [], consoleErrors: [] };
  const b = await launch({ width: 390, height: 800, mobile: true, initScript: "try{localStorage.clear()}catch(e){}" });
  const { send, js, wait, shot } = b;
  try {
    await send('Network.enable');
    await send('Log.enable');
    // Block every remote scheme; the local asset server (http://127.0.0.1) stays reachable for the first load only.
    await send('Network.setBlockedURLs', { urls: ['https://*', 'wss://*', 'ws://*', 'http://*.com*', 'http://*.net*', 'http://*.org*'] });
    await send('Page.reload', {});
    await wait("typeof board!=='undefined' && board && document.querySelectorAll('svg g').length>0", 250);

    const dlg = () => js("(()=>{const d=document.querySelector('dialog[open]');return d?{title:(d.querySelector('h2')||{}).textContent||'',buttons:[...d.querySelectorAll('button')].map(x=>x.textContent)}:null})()");
    const note = d => { if (d) res.dialogsSeen[d.title] = (res.dialogsSeen[d.title] || 0) + 1; };
    const btn = name => js('(()=>{const x=[...document.querySelectorAll("dialog[open] button")].find(b=>b.textContent===' + JSON.stringify(name) + ');if(!x)return false;x.click();return true})()');
    const dismiss = async () => {
      for (let i = 0; i < 6; i++) {
        const d = await dlg(); if (!d) return; note(d);
        const pick = d.buttons.find(t => /^(Resume|Start|Play|Skip|Done|Close|Got it|Begin|Continue|Back)/i.test(t)) || d.buttons.at(-1);
        res.steps.push({ dismissed: d.title, via: pick });
        if (pick) await btn(pick); else await js("document.querySelector('dialog[open]').close()");
        await sleep(150);
      }
    };
    await dismiss();
    await shot(path.join(EVID, '01_start.png'));

    // Ads declined and failing; purchases never completed. Count every adapter / purchase call made by the game itself.
    await js(`(()=>{book.prefs.reduced=true;book.prefs.adConsent='denied';adAdapter.setConsent('denied');adAdapter.setSimulateFill(false);
      window.__adCalls={};window.__pmCalls={};
      for(const k of Object.keys(adAdapter)) if(typeof adAdapter[k]==='function'){const f=adAdapter[k];adAdapter[k]=function(...a){__adCalls[k]=(__adCalls[k]||0)+1;return f.apply(this,a)}}
      for(const k of Object.keys(purchaseMachine)) if(typeof purchaseMachine[k]==='function'){const f=purchaseMachine[k];purchaseMachine[k]=function(...a){__pmCalls[k]=(__pmCalls[k]||0)+1;return f.apply(this,a)}}
      return true})()`);

    // Cancelled purchase: start pending, user cancels. Must not grant anything.
    res.cancelledPurchase = await js(`(()=>{const xp0=book.xp;const s=purchaseMachine.startPending('remove_ads','txn-cancel-1');const c=purchaseMachine.cancelPurchase('txn-cancel-1');
      return {start:s.status,cancel:c.status,adFree:book.entitlements.adFree,owned:Object.values(book.entitlements.owned).filter(r=>r.state==='owned').length,xpDelta:book.xp-xp0}})()`);
    // Failed rewarded ad: no reward, no throw.
    res.failedRewarded = await js("(()=>{const xp0=book.xp;const r=adAdapter.requestRewarded('rw-1','hint_boost');return {r,xpDelta:book.xp-xp0}})()");
    res.interstitialGate = await js("adAdapter.canShowInterstitial('level_complete')");

    // From here on the browser is fully offline.
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    res.steps.push({ offline: true, navigatorOnLine: await js('navigator.onLine') });

    const solveCurrent = async (useHintButton = true) => {
      let hints = 0, guard = 0;
      while (await js("Engine.status(state)==='playing'") && guard++ < 400) {
        await wait('!busy && !document.querySelector("dialog[open]")', 120).catch(() => {});
        let id;
        if (useHintButton) { await js("by('hint').click()"); id = await js('hintRay'); hints++; }
        if (!(id >= 0)) id = await js('Engine.hint(board,state)');
        await js('act(' + id + ')');
        await wait('!busy', 120).catch(() => {});
      }
      return hints;
    };
    const blockedArrow = "board.arrows.map((_,i)=>i).find(i=>state.live[i]&&board.blockers[i].some(x=>x!==i&&state.live[x]))";

    const playRun = async (bucket, count, tag) => {
      for (let k = 0; k < count; k++) {
        const info = await js("({index,mode:book.mode,title:by('title').textContent,arrows:board.arrows.length,n:board.n,lives:state.lives,xp:book.xp})");
        // one deliberate wrong tap per board when a blocked arrow exists
        const bad = await js(blockedArrow);
        let livesAfterBad = null;
        if (bad !== undefined && bad !== null) { await js('act(' + bad + ')'); await wait('!busy', 120).catch(() => {}); livesAfterBad = await js('state.lives'); }
        const hints = await solveCurrent(true);
        await sleep(120);
        const d = await dlg(); note(d);
        const row = { ...info, livesAfterBad, hints, status: await js('Engine.status(state)'), xpAfter: await js('book.xp'), dialog: d };
        bucket.push(row);
        if (k === 0) await shot(path.join(EVID, tag + '_first_win.png'));
        if (!d || d.title !== 'Board cleared') break;
        if (!d.buttons.includes('Next puzzle')) { row.noNext = true; break; }
        await btn('Next puzzle'); await sleep(150);
        const after = await dlg(); if (after) { note(after); row.extraDialogAfterNext = after; await dismiss(); }
      }
    };

    // Classic: 30 boards in sequence from the first board.
    await play('classic');
    async function play(mode) {
      if (mode === 'classic') await js("book.mode='classic';load(0)");
      await dismiss();
      await playRun(res.classic, 30, 'classic');
    }

    // Unlimited free hints: press Hint 60 times on one fresh board.
    await js("load(index)"); await dismiss();
    res.hints = await js(`(()=>{const h0=boardHints;let msgs=new Set();for(let i=0;i<60;i++){by('hint').click();msgs.add(by('message').textContent.slice(0,30))}
      return {pressed:60,counted:boardHints-h0,hintRayAfter:hintRay,distinctMessages:msgs.size,anyPaywallDialog:!!document.querySelector('dialog[open]'),lives:state.lives}})()`);
    await shot(path.join(EVID, '02_hint60.png'));

    // Out of lives (Classic): three blocked taps, then each recovery path.
    for (const choice of ['Retry puzzle', 'Undo last attempt', 'Continue in Zen mode']) {
      await js("book.mode='classic';load(5)"); await dismiss();
      let taps = 0;
      while (await js("Engine.status(state)==='playing'") && taps < 6) {
        const bad = await js(blockedArrow); if (bad === undefined || bad === null) break;
        await js('act(' + bad + ')'); taps++; await wait('!busy', 120).catch(() => {});
      }
      await sleep(200);
      const d = await dlg(); note(d);
      if (choice === 'Retry puzzle') await shot(path.join(EVID, '03_out_of_lives.png'));
      const ok = d ? await btn(choice) : false;
      await sleep(200);
      const after = await js("({mode:book.mode,status:Engine.status(state),lives:state.lives,index})");
      const after2 = await dlg();
      let recoveredWin = null;
      if (after.status === 'playing') { await solveCurrent(false); await sleep(120); recoveredWin = await js('Engine.status(state)'); const dd = await dlg(); note(dd); if (dd) await dismiss(); }
      res.outOfLives.push({ choice, taps, dialog: d, clicked: ok, after, dialogAfter: after2, recoveredWin });
    }

    // Zen: 15 boards, wrong taps never cost lives.
    await js("book.mode='zen';load(30)"); await dismiss();
    await js(`(()=>{for(let k=0;k<5;k++){const b=${blockedArrow};if(b!==undefined)act(b)}return state.lives})()`);
    await playRun(res.zen, 15, 'zen');

    // Later chapters: open the last 6 shipped boards from the library and play through to the end.
    await js("book.mode='classic';load(LEVELS.length-6)"); await dismiss();
    await playRun(res.late, 6, 'late');
    await shot(path.join(EVID, '04_last_board_cleared.png'));
    res.levelCount = await js('LEVELS.length');

    // Adventure (rules 2) first board with free hints only.
    await js("book.mode='adventure';load(0)"); await dismiss();
    let g = 0;
    while (await js("Engine.status(state)==='playing'") && g++ < 200) { await js("by('hint').click()"); const id = await js('hintRay'); const t = await js('(()=>{const h=queryHint(board,state);return h.type||"remove"})()');
      if (t === 'rotate' || t === 'reverse') { res.adventureNote = 'hint asked for ' + t + '; stopped (UI gesture not scripted)'; break; }
      await js('act(' + id + ')'); await wait('!busy', 120).catch(() => {}); }
    res.adventure = await js("({status:Engine.status(state),title:by('title').textContent})");
    const ad = await dlg(); note(ad); res.adventureDialog = ad;
    await shot(path.join(EVID, '05_adventure.png'));

    res.adCalls = await js('__adCalls'); res.purchaseCalls = await js('__pmCalls');
    res.network.resources = await js("(()=>{const all=performance.getEntriesByType('resource').map(e=>e.name);return {total:all.length,nonLocal:all.filter(u=>!u.startsWith(location.origin))}})()");
    res.final = await js("({xp:book.xp,wins:Object.keys(book.wins).length,ledger:Object.keys(book.ledger).length,adFree:book.entitlements.adFree,owned:Object.values(book.entitlements.owned).filter(r=>r.state==='owned').length,canceled:Object.values(book.entitlements.txns||{}).filter(r=>r.state==='canceled').length,onLine:navigator.onLine,wav:window._wavStatus})");
  } catch (e) {
    res.fatal = String(e && e.stack || e);
  } finally {
    res.errors = b.errors.slice();
    res.consoleErrors = b.logs.filter(l => /^(error|assert)/.test(l));
    await b.close();
  }
  res.finished = new Date().toISOString();
  const sum = a => a.filter(r => r.status === 'won').length;
  res.summary = {
    classicWon: sum(res.classic) + '/' + res.classic.length,
    zenWon: sum(res.zen) + '/' + res.zen.length,
    lateWon: sum(res.late) + '/' + res.late.length,
    zenLivesAfterWrongTaps: res.zen.map(r => r.lives),
    outOfLives: res.outOfLives.map(o => o.choice + ' -> ' + JSON.stringify(o.after) + ' win=' + o.recoveredWin),
    hints: res.hints, adCalls: res.adCalls, purchaseCalls: res.purchaseCalls,
    dialogsSeen: res.dialogsSeen, errors: res.errors.length, consoleErrors: res.consoleErrors.length, fatal: res.fatal || null
  };
  fs.writeFileSync(OUT, JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res.summary, null, 2));
  console.log('cancelledPurchase', JSON.stringify(res.cancelledPurchase), 'failedRewarded', JSON.stringify(res.failedRewarded), 'gate', JSON.stringify(res.interstitialGate));
  console.log('final', JSON.stringify(res.final), 'adventure', JSON.stringify(res.adventure), res.adventureNote || '');
  process.exitCode = res.fatal ? 1 : 0;
})();
