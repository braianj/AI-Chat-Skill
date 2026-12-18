const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createApp } = require('../src/index');
const lambda = require('../src/lambda');
const { SPEECH } = require('../src/skill');
const {
  SKILL_ID,
  silentLogger,
  fakeProvider,
  launchRequest,
  chatRequest,
  elicitDirective,
  ssml
} = require('./helpers');

async function withServer(env, run) {
  const provider = fakeProvider(async () => 'Respuesta de prueba.');
  const { app } = createApp({ env, provider, logger: silentLogger });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, provider);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const post = (base, body) =>
  fetch(`${base}/alexa`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

test('express: an unsigned request is rejected by default', async () => {
  await withServer({ ALEXA_SKILL_ID: SKILL_ID }, async (base) => {
    const response = await post(base, launchRequest());

    assert.equal(response.status, 400);
    assert.match(await response.text(), /verification failed/i);
  });
});

test('express: only VERIFY_ALEXA_SIGNATURE=false turns verification off', async () => {
  await withServer({ VERIFY_ALEXA_SIGNATURE: 'no', ALEXA_SKILL_ID: SKILL_ID }, async (base) => {
    const response = await post(base, launchRequest());
    await response.text();
    assert.equal(response.status, 400);
  });

  await withServer({ VERIFY_ALEXA_SIGNATURE: 'false' }, async (base) => {
    const response = await post(base, chatRequest('hola'));

    assert.equal(response.status, 200);
    assert.equal(ssml(await response.json()), '<speak>Respuesta de prueba.</speak>');
  });
});

test('express: /health reports provider and model and no configuration values', async () => {
  const env = { GEMINI_API_KEY: 'example-key-123', ANTHROPIC_API_KEY: 'sk-example123', OPENAI_API_KEY: 'sk-example456', ALEXA_SKILL_ID: SKILL_ID };
  await withServer(env, async (base) => {
    const response = await fetch(`${base}/health`);
    const body = await response.json();

    assert.deepEqual(body, {
      status: 'ok',
      service: 'ai-chat-skill',
      provider: 'fake',
      model: 'fake-model',
      signatureVerification: true
    });
  });
});

test('express: createApp fails when the selected provider has no API key', () => {
  assert.throws(() => createApp({ env: { AI_PROVIDER: 'openai' } }), /OPENAI_API_KEY is required/);
});

test('express: createApp fails without ALEXA_SKILL_ID while verification is on', () => {
  const provider = fakeProvider(async () => 'Respuesta de prueba.');

  for (const env of [{}, { ALEXA_SKILL_ID: '  ' }, { VERIFY_ALEXA_SIGNATURE: 'no' }]) {
    assert.throws(() => createApp({ env, provider, logger: silentLogger }), /ALEXA_SKILL_ID is required/);
  }
});

test('express: with ALEXA_SKILL_ID set, another skill id is rejected and the matching one is served', async () => {
  await withServer({ VERIFY_ALEXA_SIGNATURE: 'false', ALEXA_SKILL_ID: SKILL_ID }, async (base, provider) => {
    const rejected = await post(base, chatRequest('hola', { applicationId: 'amzn1.ask.skill.other' }));
    await rejected.text();
    assert.equal(rejected.status, 500);
    assert.equal(provider.calls.length, 0);

    const served = await post(base, chatRequest('hola'));
    assert.equal(served.status, 200);
    assert.equal(ssml(await served.json()), '<speak>Respuesta de prueba.</speak>');
  });
});

function lambdaHandler(env = { ALEXA_SKILL_ID: SKILL_ID }, reply = 'Respuesta de prueba.') {
  const provider = fakeProvider(async () => reply);
  return { provider, handler: lambda.createHandler({ env, provider, logger: silentLogger }) };
}

test('lambda: a LaunchRequest greets and elicits the query slot', async () => {
  const { handler } = lambdaHandler();

  const result = await handler(launchRequest(), {});

  assert.equal(ssml(result), `<speak>${SPEECH.launch}</speak>`);
  assert.equal(elicitDirective(result).slotToElicit, 'query');
  assert.equal(result.response.shouldEndSession, false);
});

test('lambda: a CatchAllIntent is answered by the provider and stored in history', async () => {
  const { handler, provider } = lambdaHandler();

  const result = await handler(chatRequest('qué hora es'), {});

  assert.equal(ssml(result), '<speak>Respuesta de prueba.</speak>');
  assert.equal(elicitDirective(result).updatedIntent.name, 'CatchAllIntent');
  assert.deepEqual(provider.calls[0].messages, [{ role: 'user', content: 'qué hora es' }]);
  assert.deepEqual(result.sessionAttributes.history, [
    { role: 'user', content: 'qué hora es' },
    { role: 'assistant', content: 'Respuesta de prueba.' }
  ]);
});

test('lambda: with ALEXA_SKILL_ID set, another skill id is rejected and the matching one is served', async () => {
  const { handler, provider } = lambdaHandler({ ALEXA_SKILL_ID: SKILL_ID });

  await assert.rejects(
    handler(chatRequest('hola', { applicationId: 'amzn1.ask.skill.other' }), {}),
    /ID verification failed/
  );
  assert.equal(provider.calls.length, 0);

  const result = await handler(chatRequest('hola'), {});
  assert.equal(ssml(result), '<speak>Respuesta de prueba.</speak>');
});

test('lambda: createHandler fails without ALEXA_SKILL_ID', () => {
  for (const env of [{}, { ALEXA_SKILL_ID: '  ' }]) {
    assert.throws(() => lambdaHandler(env), /ALEXA_SKILL_ID is required/);
  }
});

test('lambda: the exported handler fails with the missing key name when no API key is set', async () => {
  const saved = { ...process.env };
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.AI_PROVIDER;
  try {
    await assert.rejects(lambda.handler(launchRequest(), {}), /GEMINI_API_KEY is required/);
  } finally {
    process.env = saved;
  }
});

test('interaction model: carrier phrases only, with the dialog model that elicitation needs', () => {
  const file = path.join(__dirname, '..', 'alexa-config', 'interaction-model-es-MX.json');
  const { interactionModel } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { languageModel, dialog, prompts } = interactionModel;
  const chatIntent = languageModel.intents.find((intent) => intent.name === 'CatchAllIntent');

  assert.equal(languageModel.invocationName, 'chat inteligente');
  assert.ok(chatIntent.samples.length > 0);
  for (const sample of chatIntent.samples) {
    assert.match(sample, /^\S.* \{query\}$/, `sample needs a carrier phrase: "${sample}"`);
    assert.equal(sample.match(/\{/g).length, 1);
  }
  assert.equal(new Set(chatIntent.samples).size, chatIntent.samples.length);
  assert.deepEqual(chatIntent.slots, [{ name: 'query', type: 'AMAZON.SearchQuery', samples: ['{query}'] }]);

  for (const name of [
    'AMAZON.HelpIntent',
    'AMAZON.StopIntent',
    'AMAZON.CancelIntent',
    'AMAZON.NavigateHomeIntent'
  ]) {
    assert.ok(languageModel.intents.some((intent) => intent.name === name), `${name} is missing`);
  }

  // With AMAZON.FallbackIntent in the model Alexa routed every free-form question to it instead of the chat intent.
  assert.ok(!languageModel.intents.some((intent) => intent.name === 'AMAZON.FallbackIntent'));

  assert.equal(dialog.delegationStrategy, 'SKILL_RESPONSE');
  const dialogSlot = dialog.intents.find((intent) => intent.name === 'CatchAllIntent').slots[0];
  assert.equal(dialogSlot.name, 'query');
  assert.equal(dialogSlot.elicitationRequired, true);
  const prompt = prompts.find((entry) => entry.id === dialogSlot.prompts.elicitation);
  assert.ok(prompt.variations.length > 0);
});

test('vercel: app.js exports the Express app and fails to load without the provider key', () => {
  const entry = require.resolve('../app');
  const saved = { ...process.env };
  try {
    delete process.env.AI_PROVIDER;
    delete process.env.GEMINI_API_KEY;
    delete require.cache[entry];
    assert.throws(() => require('../app'), /GEMINI_API_KEY is required/);

    process.env.GEMINI_API_KEY = 'example-key';
    process.env.ALEXA_SKILL_ID = SKILL_ID;
    delete require.cache[entry];
    const app = require('../app');
    assert.equal(typeof app, 'function');
    assert.equal(typeof app.handle, 'function');
  } finally {
    process.env = saved;
    delete require.cache[entry];
  }
});
