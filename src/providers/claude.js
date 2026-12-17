const DEFAULT_MODEL = 'claude-haiku-5-5';

// Thinking tokens count toward max_tokens, so the cap leaves room for them;
// reply length is steered by the system prompt and capped again for speech.
const MAX_TOKENS = 1024;

function createClaudeProvider({ apiKey, model = DEFAULT_MODEL, client } = {}) {
  let sdkClient = client;

  function getClient() {
    if (!sdkClient) {
      const Anthropic = require('@anthropic-ai/sdk');
      sdkClient = new Anthropic({ apiKey });
    }
    return sdkClient;
  }

  async function complete({ system, messages, signal }) {
    const response = await getClient().messages.create(
      {
        model,
        max_tokens: MAX_TOKENS,
        system,
        output_config: { effort: 'low' },
        messages
      },
      { signal, maxRetries: 1 }
    );

    if (response.stop_reason === 'refusal') {
      throw new Error('Claude declined the request (stop_reason: refusal)');
    }

    return response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
  }

  return { name: 'claude', model, complete };
}

module.exports = { createClaudeProvider, DEFAULT_MODEL };
