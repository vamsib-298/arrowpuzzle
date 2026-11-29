'use strict';
// Shared lifecycle helpers for the headless-browser test harnesses.
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

// Keep-alive with a long idle timeout: Node's default 5 s keepAliveTimeout let the server close a socket
// that Chromium was about to reuse for a reload. With Connection: close, headless Edge occasionally cancelled
// parser-blocking script fetches (2/130 loads vs 0/140 with keep-alive; see docs/research/ADVANCED_EXPERIMENT_RESULTS.md).
function keepAlive(server) {
  server.keepAliveTimeout = 120000;
  server.headersTimeout = 121000;
  return server;
}

// Browser.close lets Chromium stop its helpers. If it does not exit in time, kill the whole process tree:
// a bare ChildProcess.kill() on Windows ends only the parent and orphans crashpad/utility processes.
async function stopBrowser(chrome, { socket = null, server = null, profile = null, graceMs = 4000 } = {}) {
  if (chrome && chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise(r => chrome.once('exit', r));
    try { if (socket && socket.readyState === 1) socket.send(JSON.stringify({ id: 1e9, method: 'Browser.close' })); } catch {}
    await Promise.race([exited, new Promise(r => setTimeout(r, socket && socket.readyState === 1 ? graceMs : 0).unref())]);
    if (chrome.exitCode === null && chrome.signalCode === null) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      else chrome.kill('SIGKILL');
      await Promise.race([exited, new Promise(r => setTimeout(r, 3000).unref())]);
    }
  }
  try { socket?.close(); } catch {}
  if (server) { server.closeAllConnections?.(); server.close(); }
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {} }
}

module.exports = { keepAlive, stopBrowser };
