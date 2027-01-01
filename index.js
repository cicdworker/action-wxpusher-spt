'use strict';

const { appendFileSync } = require('node:fs');

const endpoint = 'https://wxpusher.zjiecode.com/api/send/message/simple-push';

class ActionError extends Error {}

async function run(env, request, append) {
  // Existing workflows without a mode keep sending. Never fall back from
  // an unrecognized value (including an empty expression) to a live request.
  const mode = env.INPUT_MODE === undefined ? 'send' : env.INPUT_MODE;
  if (mode !== 'preview' && mode !== 'send') {
    throw new ActionError('Choose preview or send for mode.');
  }
  const spt = (env.INPUT_SPT || '').trim();
  const content = env.INPUT_MESSAGE || '';
  const summary = (env.INPUT_SUMMARY || '').trim();

  if (mode === 'preview' && spt) {
    throw new ActionError('Remove the spt input for a preview.');
  }
  if (mode === 'send' && !/^SPT_[a-zA-Z0-9_-]+$/.test(spt)) {
    throw new ActionError('Provide a single Simple Push Token in spt.');
  }
  if (!content.trim() || content.length > 40000 || Buffer.byteLength(content) > 65535) {
    throw new ActionError('Provide a nonempty message within the character and byte limits.');
  }
  if (summary.length > 100) {
    throw new ActionError('The summary must be 100 UTF-16 code units or fewer.');
  }
  if (spt && (content.includes(spt) || summary.includes(spt))) {
    throw new ActionError('Remove the Simple Push Token from notification text.');
  }
  if (!env.GITHUB_OUTPUT) {
    throw new ActionError('GitHub Actions output file is missing.');
  }

  if (mode === 'preview') {
    try {
      append(env.GITHUB_OUTPUT, 'previewed=true\n');
    } catch {
      throw new ActionError('Preview output could not be written. No request was made.');
    }
    return;
  }

  let result;
  try {
    const response = await request(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spt, content, contentType: 1, summary: summary || undefined }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    result = await response.json();
  } catch {
    // A timeout can occur after acceptance. Never retry or expose transport details.
    throw new ActionError('WxPusher request failed. Check message history before retrying.');
  }

  // A contradictory success flag must never yield accepted=true.
  const accepted = row => row?.code === 1000 &&
    (row.success === undefined || row.success === true);
  if (!accepted(result) || !Array.isArray(result.data) ||
      result.data.length !== 1 || !accepted(result.data[0])) {
    throw new ActionError('WxPusher did not confirm acceptance for one recipient.');
  }

  try {
    append(env.GITHUB_OUTPUT, 'accepted=true\n');
  } catch {
    throw new ActionError('WxPusher accepted the request, but the output could not be written.');
  }
}

if (require.main === module) {
  run(process.env, fetch, appendFileSync).catch((error) => {
    console.error(error instanceof ActionError ? error.message : 'WxPusher action failed.');
    process.exitCode = 1;
  });
}

module.exports = { run };
