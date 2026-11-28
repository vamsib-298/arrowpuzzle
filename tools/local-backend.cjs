'use strict';
/**
 * Local loopback HTTP development server for P20 offline-first contract verification.
 * Runs exclusively on 127.0.0.1 in dev/test mode — NOT a hosted multi-user production backend.
 */
const http = require('node:http');
const E = require('../app/src/main/assets/engine.js');
const S = require('../app/src/main/assets/services.js');
const G = require('../app/src/main/assets/generator.js');

function startLocalBackend() {
  const profiles = new Map();
  const submissions = new Map();
  const seenSubIds = new Set();
  const receipts = new Map();

  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 262144) req.destroy();
    });
    req.on('end', () => {
      const json = (code, obj) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(obj));
      };
      try {
        const url = req.url.split('?')[0];
        if (req.method === 'POST' && url === '/v1/sync') {
          const { guestId, profile } = JSON.parse(body || '{}');
          if (!guestId || !profile) return json(400, { error: 'Missing guestId or profile' });
          const merged = S.mergeProfiles(profiles.get(guestId) || {}, profile);
          profiles.set(guestId, merged);
          return json(200, { status: 'synced', guestId, profile: merged, env: 'LOCAL_DEV_TEST_DOUBLE' });
        }
        if (req.method === 'GET' && url === '/v1/challenge/daily') {
          const dateStr = new Date().toISOString().slice(0, 10);
          const seed = Number(dateStr.replace(/-/g, '')) % 100000;
          const b = G.generateBoard(seed, { width: 9, height: 9, count: 14, template: 'cascade' });
          return json(200, { challengeId: S.challengeId(dateStr, 1), n: b.n, paths: b.arrows, env: 'LOCAL_DEV_TEST_DOUBLE' });
        }
        if (req.method === 'POST' && url === '/v1/leaderboard/submit') {
          const { challengeId, guestId, submissionId, n, paths, commands, assisted, clientScore } = JSON.parse(body || '{}');
          if (!submissionId || seenSubIds.has(submissionId)) return json(409, { error: 'Duplicate submissionId rejected' });
          const board = E.compile(n, paths);
          const check = S.validateReplay(board, commands, { assisted: Boolean(assisted), clientScore: clientScore ?? null });
          if (!check.valid) return json(422, { error: check.reason, details: check });
          seenSubIds.add(submissionId);
          const list = submissions.get(challengeId) || [];
          list.push({ guestId, score: check.score, bracket: check.bracket, ts: Date.now() });
          list.sort((a, b) => b.score - a.score);
          submissions.set(challengeId, list);
          return json(200, { accepted: true, score: check.score, bracket: check.bracket, rank: list.findIndex(x => x.guestId === guestId && x.score === check.score) + 1 });
        }
        if (req.method === 'GET' && url.startsWith('/v1/leaderboard')) {
          const q = new URLSearchParams(req.url.split('?')[1] || '');
          const cid = q.get('challengeId') || S.challengeId(new Date().toISOString().slice(0, 10), 1);
          const offset = Math.max(0, Number(q.get('offset') || 0));
          const limit = Math.max(1, Math.min(50, Number(q.get('limit') || 20)));
          const all = submissions.get(cid) || [];
          return json(200, { challengeId: cid, total: all.length, entries: all.slice(offset, offset + limit) });
        }
        if (req.method === 'POST' && url === '/v1/purchases/verify') {
          const { sku, txnId, token } = JSON.parse(body || '{}');
          if (!Object.hasOwn(S.CATALOG, sku) || !txnId || token !== 'sandbox-ok') return json(400, { verified: false, error: 'Invalid sandbox purchase token' });
          if (receipts.has(txnId)) return json(200, { verified: true, duplicate: true, sku, txnId });
          receipts.set(txnId, { sku, ts: Date.now() });
          return json(200, { verified: true, duplicate: false, sku, txnId, env: 'LOCAL_DEV_TEST_DOUBLE' });
        }
        json(404, { error: 'Not found' });
      } catch (e) {
        json(400, { error: e.message });
      }
    });
  });

  return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
    resolve({ server, port: server.address().port, close: () => new Promise(ok => server.close(ok)) });
  }));
}

if (require.main === module) {
  startLocalBackend().then(({ port }) => console.log('Local Atlas dev backend listening on 127.0.0.1:' + port));
} else {
  module.exports = { startLocalBackend };
}
