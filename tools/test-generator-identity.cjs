'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Engine = require('../app/src/main/assets/engine.js');
const Generator = require('../app/src/main/assets/generator.js');
const ProfileJournal = require('../app/src/main/assets/journal.js');
const Worker = require('../app/src/main/assets/worker.js');

const levelsPath = path.resolve(__dirname, '../app/src/main/assets/levels.js');
const levels = vm.runInNewContext(fs.readFileSync(levelsPath, 'utf8') + '\nLEVELS;');

describe('Generator identity and saved-board compatibility', () => {
  it('keeps every shipped level tagged with the runtime generator version', () => {
    assert.ok(levels.length > 0);
    for (const level of levels) {
      assert.equal(level.generatorVersion, Generator.version, level.id);
    }
  });

  it('rejects unsupported generator versions instead of returning a mislabeled board', () => {
    const config = { width: 10, height: 10, count: 8, template: 'cascade' };
    const implicit = Generator.generateBoard(1234, config);
    const explicit = Generator.generateBoard(1234, { ...config, version: Generator.version });
    assert.deepEqual(explicit.arrows, implicit.arrows);
    assert.throws(
      () => Generator.generateBoard(1234, { ...config, version: Generator.version + 1 }),
      /Unsupported generator version/
    );

    const previousGenerator = global.Generator;
    const previousPostMessage = global.postMessage;
    let response;
    global.Generator = Generator;
    global.postMessage = value => { response = value; };
    try {
      Worker.handleWorkerMessage({
        type: 'generate',
        requestId: 1,
        seed: 1234,
        version: Generator.version + 1,
        rules: 1,
        config,
        timeoutMs: 5000
      });
    } finally {
      if (previousGenerator === undefined) delete global.Generator;
      else global.Generator = previousGenerator;
      if (previousPostMessage === undefined) delete global.postMessage;
      else global.postMessage = previousPostMessage;
    }
    assert.equal(response.status, 'error');
    assert.match(response.error, /Unsupported generator version/);
  });

  it('restores the saved active board when the current generated candidate changes', () => {
    const savedBoard = Engine.compile(4, [[0, 1], [4, 5]]);
    const changedCandidate = Engine.compile(4, [[0, 1], [8, 9]]);
    const restored = ProfileJournal.resolveBoard(
      { boardSig: ProfileJournal.signature(savedBoard) },
      changedCandidate,
      (n, paths) => Engine.compile(n, paths)
    );
    assert.deepEqual(restored.arrows, savedBoard.arrows);
  });
});
