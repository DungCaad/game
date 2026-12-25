const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

test('browser entry parses as an ES module', () => {
  const source = readFileSync(join(__dirname, '..', 'game3d.js'), 'utf8');
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: source, encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr || String(result.error || ''));
});
