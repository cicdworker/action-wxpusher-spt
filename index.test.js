'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('./index');

const env = {
  INPUT_SPT: 'SPT_demo',
  INPUT_MESSAGE: 'Script finished',
  GITHUB_OUTPUT: 'synthetic-output',
};
const accepted = () => Response.json({ code: 1000, data: [{ code: 1000 }] });

function harness(response = accepted) {
  const calls = [];
  const outputs = [];
  const invoke = (inputs = {}) => run(
    { ...env, ...inputs },
    async (url, options) => {
      calls.push({ url, options });
      return response();
    },
    (...entry) => outputs.push(entry),
  );
  return { calls, outputs, invoke };
}

test('sends a single plain-text POST with no shell interpolation or redirects', async () => {
  const { calls, outputs, invoke } = harness();
  const message = 'Build "sample"\n::warning::demo\naccepted=false\n测试 🚀';
  await invoke({ INPUT_SPT: ' SPT_demo ', INPUT_MESSAGE: message, INPUT_SUMMARY: ' CI ' });
  assert.equal(calls.length, 1);
  const { url, options } = calls[0];
  assert.equal(url, 'https://wxpusher.zjiecode.com/api/send/message/simple-push');
  assert.equal(options.method, 'POST');
  assert.deepEqual(options.headers, { 'Content-Type': 'application/json' });
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(options.body), {
    spt: 'SPT_demo', content: message, contentType: 1, summary: 'CI',
  });
  assert.deepEqual(outputs, [['synthetic-output', 'accepted=true\n']]);
});

test('accepts boundary lengths and omits a blank summary', async () => {
  const { calls, invoke } = harness();
  await invoke({ INPUT_MESSAGE: 'x'.repeat(40000), INPUT_SUMMARY: '  ' });
  await invoke({ INPUT_MESSAGE: '测'.repeat(21845), INPUT_SUMMARY: 'x'.repeat(100) });
  assert.equal('summary' in JSON.parse(calls[0].options.body), false);
  assert.equal(JSON.parse(calls[1].options.body).summary.length, 100);
});

for (const [name, invalid] of [
  ['missing token', { INPUT_SPT: '' }],
  ['app token', { INPUT_SPT: 'AT_demo' }],
  ['multiple recipients', { INPUT_SPT: 'SPT_demo,SPT_other' }],
  ['URL', { INPUT_SPT: 'https://example.com/SPT_demo' }],
  ['missing message', { INPUT_MESSAGE: ' \n ' }],
  ['long message', { INPUT_MESSAGE: 'x'.repeat(40001) }],
  ['oversize UTF-8 message', { INPUT_MESSAGE: '测'.repeat(21846) }],
  ['long emoji summary', { INPUT_SUMMARY: '🔔'.repeat(51) }],
  ['whitespace inside token', { INPUT_SPT: 'SPT_ab cd' }],
  ['long summary', { INPUT_SUMMARY: 'x'.repeat(101) }],
  ['token in message', { INPUT_MESSAGE: 'private SPT_demo' }],
  ['token in summary', { INPUT_SUMMARY: 'SPT_demo' }],
  ['missing output file', { GITHUB_OUTPUT: '' }],
]) {
  test('rejects ' + name + ' before dispatch', async () => {
    const { calls, outputs, invoke } = harness();
    await assert.rejects(invoke(invalid), (error) => !error.message.includes('SPT_demo'));
    assert.equal(calls.length, 0);
    assert.equal(outputs.length, 0);
  });
}

for (const [name, response] of [
  ['network error', () => { throw new Error('SPT_demo'); }],
  ['timeout', () => { throw new DOMException('SPT_demo', 'TimeoutError'); }],
  ['redirect', () => new Response('SPT_demo', { status: 307 })],
  ['HTTP failure', () => new Response('SPT_demo', { status: 503 })],
  ['invalid JSON', () => new Response('SPT_demo')],
  ['null response', () => Response.json(null)],
  ['rejected request', () => Response.json({ code: 1001, msg: 'SPT_demo', data: [{ code: 1000 }] })],
  ['string result code', () => Response.json({ code: '1000', data: [{ code: 1000 }] })],
  ['missing recipients', () => Response.json({ code: 1000 })],
  ['no recipients', () => Response.json({ code: 1000, data: [] })],
  ['multiple results', () => Response.json({ code: 1000, data: [{ code: 1000 }, { code: 1000 }] })],
  ['rejected recipient', () => Response.json({ code: 1000, data: [{ code: 1001, status: 'SPT_demo' }] })],
]) {
  test('fails privately without retry on ' + name, async () => {
    const { calls, outputs, invoke } = harness(response);
    await assert.rejects(invoke(), (error) =>
      !error.message.includes('SPT_demo') && !error.message.includes(env.INPUT_MESSAGE));
    assert.equal(calls.length, 1);
    assert.equal(outputs.length, 0);
  });
}

test('distinguishes output failure from a rejected notification', async () => {
  const invoke = run(env, async () => accepted(), () => { throw new Error('SPT_demo'); });
  await assert.rejects(invoke, /^Error: WxPusher accepted the request, but the output could not be written\.$/);
});

test('preview needs only a message and writes one non-receipt flag', async () => {
  const writes = [];
  await run({
    INPUT_MODE: 'preview', INPUT_MESSAGE: 'Only a preview', GITHUB_OUTPUT: 'result',
  }, undefined, (...args) => writes.push(args));
  assert.deepEqual(writes, [['result', 'previewed=true\n']]);
});

test('preview output failure exposes no content and cannot send', async () => {
  const inputs = { ...env, INPUT_MODE: 'preview', INPUT_SPT: '' };
  await assert.rejects(run(inputs, undefined, () => { throw new Error('private output'); }), {
    message: 'Preview output could not be written. No request was made.',
  });
});

for (const [label, patch] of [
  ['unexpected secret', {}],
  ['empty message', { INPUT_SPT: '', INPUT_MESSAGE: '  ' }],
  ['long message', { INPUT_SPT: '', INPUT_MESSAGE: '测'.repeat(21846) }],
  ['long summary', { INPUT_SPT: '', INPUT_SUMMARY: 'x'.repeat(101) }],
  ['missing output', { INPUT_SPT: '', GITHUB_OUTPUT: '' }],
  ['blank mode', { INPUT_MODE: '' }],
  ['unrecognized mode', { INPUT_MODE: 'PREVIEW' }],
  ['padded mode', { INPUT_MODE: ' send' }],
  ['send with no token', { INPUT_MODE: 'send', INPUT_SPT: '' }],
]) {
  test('stops before dispatch on ' + label, async () => {
    const { calls, outputs, invoke } = harness();
    await assert.rejects(invoke({ INPUT_MODE: 'preview', ...patch }),
      e => !e.message.includes(env.INPUT_SPT) && !e.message.includes(env.INPUT_MESSAGE));
    assert.deepEqual([calls, outputs], [[], []]);
  });
}

test('explicit send accepts a consistent response', async () => {
  const { calls, outputs, invoke } = harness(() => Response.json({
    code: 1000, success: true, data: [{ code: 1000, success: true }],
  }));
  await invoke({ INPUT_MODE: 'send' });
  assert.equal(calls.length, 1);
  assert.deepEqual(outputs, [['synthetic-output', 'accepted=true\n']]);
});

for (const flag of [false, null, 0, 'true', 'false']) {
  for (const level of ['request', 'recipient']) {
    test('rejects inconsistent ' + level + ' flag ' + JSON.stringify(flag), async () => {
      const data = { code: 1000, data: [{ code: 1000 }] };
      (level === 'request' ? data : data.data[0]).success = flag;
      const { calls, outputs, invoke } = harness(() => Response.json(data));
      await assert.rejects(invoke(), {
        message: 'WxPusher did not confirm acceptance for one recipient.',
      });
      assert.equal(calls.length, 1);
      assert.deepEqual(outputs, []);
    });
  }
}
