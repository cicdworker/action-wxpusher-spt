'use strict';

// Offline model only. Do not run workflow commands, read secrets or use the network.
const assert = require('node:assert/strict');
const { run } = require('../index.js');

const ok = 'success', fail = 'failure', skip = 'skipped';
const scheduled = { event: 'schedule', ref: 'refs/heads/main', attempt: 1, enabled: true };
const both = [fail, fail, skip];

// Each row specifies expected previews and mock requests for one workflow attempt.
const cases = [
  ['pass',      [ok, ok, ok],        {},                           0, 0],
  ['unit',      [fail, ok, skip],    {},                           1, 1],
  ['both',      both,                {},                           1, 1],
  ['package',   [ok, ok, fail],      {},                           1, 1],
  ['skip only', [ok, ok, skip],      {},                           0, 0],
  ['manual',    both,                { event: 'workflow_dispatch' }, 1, 0],
  ['disabled',  both,                { enabled: false },           1, 0],
  ['rerun',     both,                { attempt: 2 },               1, 0],
  ['cancelled', [fail, 'cancelled', skip], { cancelled: true },    0, 0],
  ['other ref', both,                { ref: 'refs/heads/dev' },    1, 0],
  ['PR',        both,                { event: 'pull_request' },    0, 0],
];

async function replay([label, states, change, previews, requests]) {
  const { event, ref, attempt, enabled, cancelled } = { ...scheduled, ...change };
  const preview = !cancelled && states.includes(fail) &&
    ['workflow_dispatch', 'schedule'].includes(event);
  assert.equal(Number(preview), previews);
  const [unit, lint, pack] = states;
  const message = `#42 attempt ${attempt} unit=${unit} lint=${lint} package=${pack}`;
  let posts = 0, outputs = 0;

  if (preview && event === 'schedule' && ref === 'refs/heads/main' && attempt === 1 && enabled) {
    await run({
      INPUT_SPT: 'SPT_demo',
      INPUT_MESSAGE: message,
      INPUT_SUMMARY: 'Nightly checks failed',
      GITHUB_OUTPUT: 'in-memory',
    }, async (_url, options) => {
      posts++;
      const payload = JSON.parse(options.body);
      assert.equal(options.method, 'POST');
      assert.equal(payload.content, message);
      assert.equal(payload.summary, 'Nightly checks failed');
      return Response.json({ code: 1000, data: [{ code: 1000 }] });
    }, (_path, line) => {
      assert.equal(line, 'accepted=true\n');
      outputs++;
    });
  }

  assert.equal(posts, requests);
  assert.equal(outputs, requests);
  console.log(label.padEnd(10), posts, '   ', preview ? message : '-');
}

async function main() {
  console.log('Scenario   POST  Preview');
  for (const row of cases) await replay(row);
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
