'use strict';
const ProfileJournal = (() => {
  function checksum(profile) {
    const clean = { ...profile };
    delete clean.schemaDigest;
    const text = JSON.stringify(clean);
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return 'fnv1a-' + (h >>> 0).toString(16).padStart(8, '0');
  }
  function parse(raw) {
    const data = JSON.parse(raw);
    if (!data || ![1, 2, 3].includes(data.version)) throw Error('Invalid profile version');
    if (data.saveGeneration !== undefined && (!Number.isSafeInteger(data.saveGeneration) || data.saveGeneration < 0)) {
      throw Error('Invalid save generation');
    }
    if ((data.saveGeneration || data.schemaDigest) && data.schemaDigest !== checksum(data)) throw Error('Invalid profile checksum');
    return data;
  }
  function recover(storage, key) {
    const valid = [];
    let damaged = false;
    for (const slot of [key, key + '.previous']) {
      const raw = storage.getItem(slot);
      if (raw === null) continue;
      try { valid.push({raw, data: parse(raw), slot}); }
      catch { damaged = true; }
    }
    valid.sort((a, b) => (b.data.saveGeneration || 0) - (a.data.saveGeneration || 0));
    return {current: valid[0] || null, damaged: damaged || (valid.length > 0 && valid[0].slot !== key)};
  }
  function commit(storage, key, profile, lastGood) {
    const next = {...profile};
    next.schemaDigest = checksum(next);
    let raw = JSON.stringify(next);
    if (raw === lastGood) {
      if (storage.getItem(key) !== raw) storage.setItem(key,raw);
      return raw;
    }
    next.saveGeneration = (next.saveGeneration || 0) + 1;
    if (!Number.isSafeInteger(next.saveGeneration)) throw Error('Save generation exhausted');
    next.schemaDigest = checksum(next);
    raw = JSON.stringify(next);
    if (lastGood !== null && storage.getItem(key + '.previous') !== lastGood) storage.setItem(key + '.previous',lastGood);
    storage.setItem(key,raw);
    profile.saveGeneration = next.saveGeneration;
    profile.schemaDigest = next.schemaDigest;
    return raw;
  }
  function signature(board) {
    return board.rules === 2 ? 'r2s:' + JSON.stringify(board.spec) : 'r1:' + board.n + ':' + JSON.stringify(board.arrows);
  }
  function restoreStatic(sig, compile) {
    if (typeof sig !== 'string' || sig.length > 262144) throw Error('Invalid saved content');
    const match = /^r1:(\d{1,2}):(.+)$/.exec(sig);
    if (!match) throw Error('Unknown content revision');
    return compile(Number(match[1]), JSON.parse(match[2]));
  }
  function resolveBoard(saved, candidate, compile, wrapAdvanced) {
    if (!saved?.boardSig) return candidate;
    const sig = saved.boardSig;
    if (sig === signature(candidate)) return candidate;
    if (candidate.rules === 2 && sig === 'r2:' + JSON.stringify(candidate.arrows)) return candidate;
    if (typeof sig !== 'string' || sig.length > 262144) throw Error('Invalid saved content');
    if (sig.startsWith('r2s:')) return wrapAdvanced(JSON.parse(sig.slice(4)));
    return restoreStatic(sig, compile);
  }
  return {checksum, recover, commit, signature, restoreStatic, resolveBoard};
})();
if(typeof module !== 'undefined') module.exports=ProfileJournal;
