'use strict';

// Replay the public Action with synthetic inputs. No runner, network or output file.
const assert = require('node:assert/strict');
const { run } = require('../index.js');

const cases = [
  // Scenario, expected requests, output attempts, exact failure (if any).
  ['missing-secret', 0, 0, 'Provide a single Simple Push Token in spt.'],
  ['missing-output', 0, 0, 'GitHub Actions output file is missing.'],
  ['rejected',       1, 0, 'WxPusher did not confirm acceptance for one recipient.'],
  ['timeout',        1, 0, 'WxPusher request failed. Check message history before retrying.'],
  ['output-error',   1, 1, 'WxPusher accepted the request, but the output could not be written.'],
  ['accepted',       1, 1, null],
];

async function replay([scenario, requests, writes, expected]) {
  const inputs = {
    INPUT_SPT: scenario === 'missing-secret' ? '' : 'SPT_demo',
    INPUT_MESSAGE: 'Check CI run #42',
    GITHUB_OUTPUT: scenario === 'missing-output' ? '' : 'in-memory',
  };
  const attempts = [];
  const outputs = [];
  async function request(_url, options) {
    attempts.push(options.method);
    if (scenario === 'timeout') throw new Error('simulated timeout');
    const recipient = scenario === 'rejected' ? 1001 : 1000;
    return Response.json({ code: 1000, data: [{ code: recipient }] });
  }
  function append(path, line) {
    outputs.push([path, line]);
    if (scenario === 'output-error') throw new Error('simulated write failure');
  }
  if (expected === null) await run(inputs, request, append);
  else await assert.rejects(run(inputs, request, append), { message: expected });
  assert.deepEqual(attempts, Array(requests).fill('POST'));
  assert.deepEqual(outputs, Array(writes).fill(['in-memory', 'accepted=true\n']));
  console.log(scenario.padEnd(17), attempts.length, '   ', outputs.length, '     ', expected ? 'error' : 'ok');
}

async function main() {
  console.log('Scenario          POST   Output   Action');
  for (const row of cases) await replay(row);
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
