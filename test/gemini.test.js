const test = require('node:test');
const assert = require('node:assert/strict');

const { createChat } = require('../src/chat');
const { createGeminiProvider } = require('../src/providers/gemini');

const MESSAGES = [
  { role: 'user', content: 'hola' },
  { role: 'assistant', content: 'Hola, ¿qué tal?' },
  { role: 'user', content: 'cuál es el planeta más grande' }
];

const reply = (parts, finishReason = 'STOP') => ({
  candidates: [{ finishReason, content: { role: 'model', parts } }]
});

function fakeClient(respond) {
  const calls = [];
  return {
    calls,
    models: {
      generateContent(params) {
        calls.push(params);
        return respond(params);
      }
    }
  };
}

const complete = (client, options = {}) =>
  createGeminiProvider({ client, ...options }).complete({ system: 'sys', messages: MESSAGES });

test('gemini: sends the model, system instruction, mapped roles, thinking and output config', async () => {
  const client = fakeClient(async () => reply([{ text: 'Júpiter.' }]));
  const signal = new AbortController().signal;

  await createGeminiProvider({ client }).complete({ system: 'sys', messages: MESSAGES, signal });

  assert.deepEqual(client.calls, [
    {
      model: 'gemini-3.5-flash-lite',
      contents: [
        { role: 'user', parts: [{ text: 'hola' }] },
        { role: 'model', parts: [{ text: 'Hola, ¿qué tal?' }] },
        { role: 'user', parts: [{ text: 'cuál es el planeta más grande' }] }
      ],
      config: {
        systemInstruction: 'sys',
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: 'LOW' },
        abortSignal: signal
      }
    }
  ]);
});

test('gemini: a 2.x model override turns thinking off with a zero budget', async () => {
  const client = fakeClient(async () => reply([{ text: 'ok' }]));

  await complete(client, { model: 'gemini-2.5-flash-lite' });

  assert.equal(client.calls[0].model, 'gemini-2.5-flash-lite');
  assert.deepEqual(client.calls[0].config.thinkingConfig, { thinkingBudget: 0 });
});

test('gemini: joins the text parts and leaves thought parts out', async () => {
  const client = fakeClient(async () =>
    reply([{ text: 'razonando...', thought: true }, { text: 'Júpiter es ' }, { inlineData: {} }, { text: 'el más grande.' }])
  );

  assert.equal(await complete(client), 'Júpiter es el más grande.');
});

test('gemini: a reply cut by MAX_TOKENS that still has text is returned', async () => {
  const client = fakeClient(async () => reply([{ text: 'Júpiter es' }], 'MAX_TOKENS'));

  assert.equal(await complete(client), 'Júpiter es');
});

test('gemini: a reply truncated to nothing by MAX_TOKENS is an error', async () => {
  for (const parts of [[], [{ text: ' ' }], [{ text: 'solo pensamiento', thought: true }]]) {
    const client = fakeClient(async () => reply(parts, 'MAX_TOKENS'));
    await assert.rejects(complete(client), /MAX_TOKENS/);
  }
  const noContent = fakeClient(async () => ({ candidates: [{ finishReason: 'MAX_TOKENS' }] }));
  await assert.rejects(complete(noContent), /MAX_TOKENS/);
});

for (const finishReason of ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'OTHER']) {
  test(`gemini: finish reason ${finishReason} is an error even when partial text came back`, async () => {
    const client = fakeClient(async () => reply([{ text: 'texto parcial' }], finishReason));

    await assert.rejects(complete(client), new RegExp(`finishReason: ${finishReason}`));
  });
}

test('gemini: a blocked prompt is an error', async () => {
  const client = fakeClient(async () => ({ promptFeedback: { blockReason: 'SAFETY' } }));

  await assert.rejects(complete(client), /blockReason: SAFETY/);
});

test('gemini: an empty reply reaches the chat layer as EmptyReplyError', async () => {
  for (const response of [{}, { candidates: [] }, reply([]), reply([{ text: '' }])]) {
    const provider = createGeminiProvider({ client: fakeClient(async () => response) });
    assert.equal(await provider.complete({ system: 'sys', messages: MESSAGES }), '');
    await assert.rejects(createChat({ provider })('hola', []), { name: 'EmptyReplyError' });
  }
});

test('gemini: the chat timeout aborts the request through abortSignal', async () => {
  let aborted = false;
  const client = fakeClient(
    ({ config }) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(reply([{ text: 'tarde' }])), 2000);
        config.abortSignal.addEventListener('abort', () => {
          aborted = true;
          clearTimeout(timer);
          reject(new Error('aborted'));
        });
      })
  );
  const chat = createChat({ provider: createGeminiProvider({ client }), timeoutMs: 20 });

  await assert.rejects(chat('hola', []), { name: 'ChatTimeoutError' });
  assert.equal(aborted, true);
});
