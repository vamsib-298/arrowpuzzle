'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const src = fs.readFileSync(require.resolve('../app/src/main/assets/game.js'), 'utf8');
const gate = src.slice(src.indexOf('function allowSandbox()'), src.indexOf('if (adAdapter)'));
for (const [scenario, bridge, hostname, expected] of [
  ['debug', { isDebugBuild: () => true }, 'game.arrowatlas.invalid', true],
  ['release', { isDebugBuild: () => false }, 'game.arrowatlas.invalid', false],
  ['missing method', {}, 'localhost', false],
  ['missing bridge', undefined, 'game.arrowatlas.invalid', false],
  ['non-boolean', { isDebugBuild: () => 'false' }, 'localhost', false],
  ['exception', { isDebugBuild: () => { throw Error(); } }, 'localhost', false],
  ['local browser QA', undefined, '127.0.0.1', true]
]) {
  test('Sandbox policy for ' + scenario, () => {
    const window = { DeviceFeedback: bridge, location: { hostname } };
    const AtlasServices = { createPurchaseStateMachine: () => ({}), createAdAdapter: () => ({}) };
    assert.equal(vm.runInNewContext(gate + '\nBoolean(purchaseMachine && adAdapter)', { window, AtlasServices, book: {} }), expected);
  });
}
