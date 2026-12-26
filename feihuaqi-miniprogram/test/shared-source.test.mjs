import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {mpRoot} from '../scripts/shared-source.mjs';

for (const name of ['sync-config', 'build-engine']) {
  test('双端一致性 ' + name, () => {
    const r = spawnSync(process.execPath, [join(mpRoot, 'scripts', name + '.mjs'), '--check'], {encoding:'utf8'});
    assert.equal(r.status, 0, r.stderr);
  });
}
