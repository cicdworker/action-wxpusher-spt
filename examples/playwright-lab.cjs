'use strict';

// Only generate our own two tiny tests. No browser, site, token or real reports.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { run } = require('../index.js');

async function preview(reason) {
  const output = [];
  await run({
    INPUT_MODE: 'preview', INPUT_MESSAGE: reason, GITHUB_OUTPUT: 'memory'
  }, () => assert.fail('unexpected HTTP request'), (key, line) => {
    assert.equal(key, 'memory');
    output.push(line);
  });
  assert.deepEqual(output, ['previewed=true\n']);
  console.log('  PREVIEW', reason);
}

function decision(complete, codes, result) {
  if (!complete || codes.length !== 2) return 'Playwright 分片报告不完整，请检查流水线。';
  if (result !== 'passed' || codes.some(code => code !== 0)) return 'Playwright 测试未通过。';
  return '';
}

async function main() {
  if (process.argv.length !== 3) throw new Error('Pass one clean npm installation directory.');
  const pkg = resolve(process.argv[2], 'node_modules/@playwright/test');
  const manifest = JSON.parse(fs.readFileSync(join(pkg, 'package.json'), 'utf8'));
  assert.equal(manifest.name, '@playwright/test');
  assert.equal(manifest.version, '1.66.1');
  const cli = join(pkg, 'cli.js');
  const dir = fs.mkdtempSync(join(tmpdir(), 'playwright-wxpusher-'));
  try {
    const put = (path, body) => fs.writeFileSync(join(dir, path), body);
    const blobs = join(dir, 'blobs');
    fs.mkdirSync(blobs);
    fs.mkdirSync(join(dir, 'specs'));
    put('package.json', '{"private":true}');
    put('playwright.config.cjs', "module.exports = { workers: 1, testDir: './specs' };");
    put('merge.config.cjs', "module.exports = { testDir: './specs', reporter: [['./result.cjs']] };");
    put('result.cjs', "module.exports = class { onEnd(r) { console.log('RESULT', r.status) } };");
    const prefix = 'const { test } = require(' + JSON.stringify(pkg) + ');\n';
    put('specs/part1.spec.js', prefix + "test('one', () => {});");
    put('specs/part2.spec.js', prefix + "test('two', () => { throw Error('exercise') });");

    function execute(args) {
      const child = spawnSync(process.execPath, [cli, ...args], {
        encoding: 'utf8', cwd: dir, timeout: 30000,
        env: { HOME: dir, TMPDIR: dir, PATH: '/usr/bin:/bin', TZ: 'UTC' }
      });
      if (child.error || child.signal) throw new Error('Local Playwright run failed to finish.');
      return child;
    }

    const codes = [];
    for (const number of [1, 2]) {
      const shard = execute(['test', '--reporter=blob', '--shard=' + number + '/2']);
      assert.equal(shard.status, number - 1);
      codes.push(shard.status);
      const reports = join(dir, 'blob-report');
      const files = fs.readdirSync(reports).filter(f => f.endsWith('.zip'));
      assert.equal(files.length, 1);
      const source = join(reports, files[0]);
      assert.ok(fs.statSync(source).size > 0);
      fs.renameSync(source, join(blobs, 'part' + number + '.zip'));

      // Deliberate counterexample. In CI, stop on missing reports before merging.
      const complete = fs.readdirSync(blobs).sort().join(',') === 'part1.zip,part2.zip';
      // merge-reports extracts files into its input directory. Isolate each case.
      const input = 'merge-' + number;
      fs.cpSync(blobs, join(dir, input), {recursive: true});
      const merged = execute(['merge-reports', '--config=merge.config.cjs', input]);
      const status = /^RESULT (\w+)$/m.exec(merged.stdout)?.[1];
      assert.equal(complete, number === 2);
      assert.equal(merged.status, 0);
      assert.equal(status, complete ? 'failed' : 'passed');
      console.log(number + '/2 reports | merge exit', merged.status, '| onEnd', status);
      await preview(decision(complete, codes, status));
    }
    assert.equal(decision(true, [0, 0], 'passed'), '');
    assert.ok(decision(true, [0, 1], 'passed'));
    assert.ok(decision(true, [0, 0], 'failed'));
    assert.ok(decision(true, [0, 0], undefined));
    console.log('2/2 successful control | no reminder');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
