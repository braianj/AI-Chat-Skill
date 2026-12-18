const test = require('node:test');
const assert = require('node:assert/strict');

const { createChat } = require('../src/chat');
const { createSkillBuilder, SPEECH } = require('../src/skill');
const {
  silentLogger,
  fakeProvider,
  launchRequest,
  intentRequest,
  chatRequest,
  elicitDirective,
  ssml
} = require('./helpers');

function buildSkill(provider, chatOptions = {}) {
  const chat = createChat({ provider, systemPrompt: 'system', ...chatOptions });
  return createSkillBuilder({ chat, logger: silentLogger }).create();
}

function assertKeepsListening(responseEnvelope) {
  assert.deepEqual(elicitDirective(responseEnvelope), {
    type: 'Dialog.ElicitSlot',
    slotToElicit: 'query',
    updatedIntent: {
      name: 'CatchAllIntent',
      confirmationStatus: 'NONE',
      slots: { query: { name: 'query', confirmationStatus: 'NONE' } }
    }
  });
  assert.equal(responseEnvelope.response.shouldEndSession, false);
  assert.ok(responseEnvelope.response.reprompt.outputSpeech.ssml);
}

const HISTORY = [
  { role: 'user', content: 'hola' },
  { role: 'assistant', content: 'Hola, ¿qué tal?' }
];

test('launch greets and elicits the query slot', async () => {
  const provider = fakeProvider(async () => 'unused');
  const result = await buildSkill(provider).invoke(launchRequest());

  assert.equal(ssml(result), `<speak>${SPEECH.launch}</speak>`);
  assertKeepsListening(result);
  assert.equal(provider.calls.length, 0);
});

test('a question is answered, stored in history, and the session keeps listening', async () => {
  const provider = fakeProvider(async () => '  Júpiter es el planeta más grande.  ');
  const result = await buildSkill(provider).invoke(
    chatRequest('cuál es el planeta más grande', { attributes: { history: HISTORY, other: 1 } })
  );

  assert.equal(ssml(result), '<speak>Júpiter es el planeta más grande.</speak>');
  assertKeepsListening(result);
  assert.deepEqual(provider.calls[0].messages, [
    ...HISTORY,
    { role: 'user', content: 'cuál es el planeta más grande' }
  ]);
  assert.equal(provider.calls[0].system, 'system');
  assert.deepEqual(result.sessionAttributes, {
    other: 1,
    history: [
      ...HISTORY,
      { role: 'user', content: 'cuál es el planeta más grande' },
      { role: 'assistant', content: 'Júpiter es el planeta más grande.' }
    ]
  });
});

for (const [label, request] of [
  ['missing', chatRequest(undefined)],
  ['blank', chatRequest('   ')],
  ['absent slots', intentRequest('CatchAllIntent', undefined)]
]) {
  test(`an empty query (${label}) asks again without calling the model`, async () => {
    const provider = fakeProvider(async () => 'unused');
    const result = await buildSkill(provider).invoke(request);

    assert.equal(ssml(result), `<speak>${SPEECH.emptyQuery}</speak>`);
    assertKeepsListening(result);
    assert.equal(provider.calls.length, 0);
  });
}

test('a provider error speaks the error message and leaves history unchanged', async () => {
  const errors = [];
  const provider = fakeProvider(async () => {
    throw new Error('upstream 500');
  });
  const chat = createChat({ provider });
  const skill = createSkillBuilder({
    chat,
    logger: { log() {}, error: (line) => errors.push(line) }
  }).create();

  const result = await skill.invoke(chatRequest('hola', { attributes: { history: HISTORY } }));

  assert.equal(ssml(result), `<speak>${SPEECH.chatError}</speak>`);
  assertKeepsListening(result);
  assert.deepEqual(result.sessionAttributes, { history: HISTORY });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /upstream 500/);
});

test('a provider slower than the timeout is aborted and leaves history unchanged', async () => {
  let aborted = false;
  const provider = fakeProvider(
    ({ signal }) =>
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve('too late'), 2000);
        signal.addEventListener('abort', () => {
          aborted = true;
          clearTimeout(timer);
        });
      })
  );

  const result = await buildSkill(provider, { timeoutMs: 20 }).invoke(
    chatRequest('hola', { attributes: { history: HISTORY } })
  );

  assert.equal(ssml(result), `<speak>${SPEECH.timeout}</speak>`);
  assertKeepsListening(result);
  assert.deepEqual(result.sessionAttributes, { history: HISTORY });
  assert.equal(aborted, true);
});

for (const [label, reply] of [
  ['empty string', ''],
  ['whitespace', ' \n '],
  ['markdown with no text', '**  **'],
  ['not a string', undefined]
]) {
  test(`an empty reply (${label}) speaks the error message and leaves history unchanged`, async () => {
    const provider = fakeProvider(async () => reply);
    const result = await buildSkill(provider).invoke(
      chatRequest('hola', { attributes: { history: HISTORY } })
    );

    assert.equal(ssml(result), `<speak>${SPEECH.chatError}</speak>`);
    assertKeepsListening(result);
    assert.deepEqual(result.sessionAttributes, { history: HISTORY });
  });
}

test('a reply with markdown and XML characters becomes safe SSML', async () => {
  const provider = fakeProvider(
    async () => '## Resumen\n**Tom & Jerry** dicen que 2 < 3 y 5 > 4.\n- Usa `npm`\n- Lee [la guía](https://example.com/a?b=1&c=2)'
  );
  const result = await buildSkill(provider).invoke(chatRequest('hola'));

  assert.equal(
    ssml(result),
    '<speak>Resumen. Tom &amp; Jerry dicen que 2 &lt; 3 y 5 &gt; 4. Usa npm. Lee la guía.</speak>'
  );
});

for (const name of ['AMAZON.StopIntent', 'AMAZON.CancelIntent', 'AMAZON.NavigateHomeIntent']) {
  test(`${name} says goodbye and ends the session`, async () => {
    const result = await buildSkill(fakeProvider(async () => 'unused')).invoke(intentRequest(name));

    assert.equal(ssml(result), `<speak>${SPEECH.goodbye}</speak>`);
    assert.equal(result.response.shouldEndSession, true);
    assert.equal(elicitDirective(result), undefined);
    assert.equal(result.response.reprompt, undefined);
  });
}

for (const [name, speech] of [
  ['AMAZON.HelpIntent', SPEECH.help],
  ['AMAZON.FallbackIntent', SPEECH.fallback],
  ['SomeUnknownIntent', SPEECH.unexpected]
]) {
  test(`${name} answers and keeps listening`, async () => {
    const result = await buildSkill(fakeProvider(async () => 'unused')).invoke(intentRequest(name));

    assert.equal(ssml(result), `<speak>${speech}</speak>`);
    assertKeepsListening(result);
  });
}

for (const phrase of ['alto', 'Alto.', 'para', 'Alexa, para', 'adiós', 'nada más', 'eso es todo']) {
  test(`the exit phrase "${phrase}" captured as a question ends the session without calling the model`, async () => {
    const provider = fakeProvider(async () => 'unused');
    const result = await buildSkill(provider).invoke(chatRequest(phrase));

    assert.equal(provider.calls.length, 0);
    assert.equal(ssml(result), `<speak>${SPEECH.goodbye}</speak>`);
    assert.equal(result.response.shouldEndSession, true);
    assert.equal(elicitDirective(result), undefined);
  });
}

for (const question of ['para qué sirve el sol', 'qué significa alto en música', 'nada de nada es una canción']) {
  test(`a question that only contains an exit word ("${question}") still reaches the model`, async () => {
    const provider = fakeProvider(async () => 'Respuesta.');
    const result = await buildSkill(provider).invoke(chatRequest(question));

    assert.equal(provider.calls.length, 1);
    assertKeepsListening(result);
  });
}
