const DEFAULT_MODEL = 'gpt-5.4-mini';

// Reasoning tokens count toward max_completion_tokens, so the cap leaves room for them.
const MAX_COMPLETION_TOKENS = 1024;

// `reasoning_effort` is rejected by non-reasoning models (gpt-4.1, gpt-4o), so it is
// only sent to the model families that accept it.
const REASONING_MODEL = /^(gpt-5|o\d)/;

function createOpenAIProvider({ apiKey, model = DEFAULT_MODEL, client } = {}) {
  let sdkClient = client;

  function getClient() {
    if (!sdkClient) {
      const OpenAI = require('openai');
      sdkClient = new OpenAI({ apiKey });
    }
    return sdkClient;
  }

  async function complete({ system, messages, signal }) {
    const body = {
      model,
      max_completion_tokens: MAX_COMPLETION_TOKENS,
      messages: [{ role: 'system', content: system }, ...messages]
    };
    if (REASONING_MODEL.test(model)) {
      body.reasoning_effort = 'low';
    }

    const completion = await getClient().chat.completions.create(body, { signal, maxRetries: 1 });
    const message = completion.choices[0] && completion.choices[0].message;

    if (message && message.refusal) {
      throw new Error('OpenAI declined the request (refusal)');
    }

    return (message && message.content) || '';
  }

  return { name: 'openai', model, complete };
}

module.exports = { createOpenAIProvider, DEFAULT_MODEL };
