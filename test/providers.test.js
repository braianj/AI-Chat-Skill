const test = require('node:test');
const assert = require('node:assert/strict');

const { resolveProvider } = require('../src/providers');
const { createClaudeProvider } = require('../src/providers/claude');
const { createOpenAIProvider } = require('../src/providers/openai');

const MESSAGES = [{ role: 'user', content: 'hola' }];

test('gemini is the default provider', () => {
  const provider = resolveProvider({ GEMINI_API_KEY: 'example-key-123', ANTHROPIC_API_KEY: 'sk-example123' });

  assert.equal(provider.name, 'gemini');
  assert.equal(provider.model, 'gemini-3.5-flash-lite');
});

test('AI_PROVIDER=claude selects Claude', () => {
  const provider = resolveProvider({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'sk-example123' });

  assert.equal(provider.name, 'claude');
  assert.equal(provider.model, 'claude-haiku-5-5');
});

test('AI_PROVIDER=openai selects OpenAI, ignoring case and spaces', () => {
  const provider = resolveProvider({ AI_PROVIDER: ' OpenAI ', OPENAI_API_KEY: 'sk-example123' });

  assert.equal(provider.name, 'openai');
  assert.equal(provider.model, 'gpt-5.4-mini');
});

test('AI_MODEL overrides the default model', () => {
  const provider = resolveProvider({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: 'sk-example123', AI_MODEL: 'claude-sonnet-5-5' });

  assert.equal(provider.model, 'claude-sonnet-5-5');
});

test('an unknown AI_PROVIDER is rejected by name', () => {
  assert.throws(
    () => resolveProvider({ AI_PROVIDER: 'mistral', GEMINI_API_KEY: 'example-key-123' }),
    /Unknown AI_PROVIDER "mistral"/
  );
});

test('a missing or blank API key for the selected provider is rejected', () => {
  assert.throws(() => resolveProvider({}), /GEMINI_API_KEY is required when AI_PROVIDER=gemini/);
  assert.throws(
    () => resolveProvider({ GEMINI_API_KEY: ' ', ANTHROPIC_API_KEY: 'sk-example123', OPENAI_API_KEY: 'sk-example123' }),
    /GEMINI_API_KEY is required/
  );
  assert.throws(
    () => resolveProvider({ AI_PROVIDER: 'claude', ANTHROPIC_API_KEY: '  ', OPENAI_API_KEY: 'sk-example123' }),
    /ANTHROPIC_API_KEY is required/
  );
  assert.throws(
    () => resolveProvider({ AI_PROVIDER: 'openai', ANTHROPIC_API_KEY: 'sk-example123' }),
    /OPENAI_API_KEY is required/
  );
});

test('the claude provider sends the request shape and joins only text blocks', async () => {
  const calls = [];
  const signal = new AbortController().signal;
  const client = {
    messages: {
      async create(body, options) {
        calls.push({ body, options });
        return {
          stop_reason: 'end_turn',
          content: [
            { type: 'thinking', thinking: '' },
            { type: 'text', text: 'Hola, ' },
            { type: 'text', text: 'mundo.' }
          ]
        };
      }
    }
  };

  const text = await createClaudeProvider({ client }).complete({ system: 'sys', messages: MESSAGES, signal });

  assert.equal(text, 'Hola, mundo.');
  assert.deepEqual(calls[0].body, {
    model: 'claude-haiku-5-5',
    max_tokens: 1024,
    system: 'sys',
    output_config: { effort: 'low' },
    messages: MESSAGES
  });
  assert.equal(calls[0].options.signal, signal);
});

test('the claude provider rejects a refusal instead of returning its content', async () => {
  const client = {
    messages: { create: async () => ({ stop_reason: 'refusal', content: [{ type: 'text', text: 'partial' }] }) }
  };

  await assert.rejects(
    createClaudeProvider({ client }).complete({ system: 'sys', messages: MESSAGES }),
    /refusal/
  );
});

test('the openai provider sends the system prompt first and low reasoning effort', async () => {
  const calls = [];
  const signal = new AbortController().signal;
  const client = {
    chat: {
      completions: {
        async create(body, options) {
          calls.push({ body, options });
          return { choices: [{ message: { content: 'Hola.' } }] };
        }
      }
    }
  };

  const text = await createOpenAIProvider({ client }).complete({ system: 'sys', messages: MESSAGES, signal });

  assert.equal(text, 'Hola.');
  assert.deepEqual(calls[0].body, {
    model: 'gpt-5.4-mini',
    max_completion_tokens: 1024,
    messages: [{ role: 'system', content: 'sys' }, ...MESSAGES],
    reasoning_effort: 'low'
  });
  assert.equal(calls[0].options.signal, signal);
});

test('the openai provider omits reasoning_effort for a non-reasoning model', async () => {
  let sent;
  const client = {
    chat: { completions: { create: async (body) => { sent = body; return { choices: [{ message: { content: 'ok' } }] }; } } }
  };

  await createOpenAIProvider({ client, model: 'gpt-4.1-mini' }).complete({ system: 'sys', messages: MESSAGES });

  assert.equal('reasoning_effort' in sent, false);
});

test('the openai provider returns an empty string when there is no content and rejects a refusal', async () => {
  const withMessage = (message) => ({
    chat: { completions: { create: async () => ({ choices: message ? [{ message }] : [] }) } }
  });
  const args = { system: 'sys', messages: MESSAGES };

  assert.equal(await createOpenAIProvider({ client: withMessage(null) }).complete(args), '');
  assert.equal(await createOpenAIProvider({ client: withMessage({ content: null }) }).complete(args), '');
  await assert.rejects(
    createOpenAIProvider({ client: withMessage({ content: null, refusal: 'no' }) }).complete(args),
    /refusal/
  );
});
