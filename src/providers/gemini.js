const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

// Thinking tokens are billed against maxOutputTokens. A tight cap is what made the
// original skill return empty text, so the cap leaves room; the system prompt and the
// speech cap keep the spoken answer short.
const MAX_OUTPUT_TOKENS = 2048;

// Gemini 2.x models take a token budget (0 turns thinking off); later models take a
// level, and the current Flash model does not accept anything below LOW.
function thinkingConfigFor(model) {
  return /^gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: 'LOW' };
}

const toContent = ({ role, content }) => ({
  role: role === 'assistant' ? 'model' : 'user',
  parts: [{ text: content }]
});

function createGeminiProvider({ apiKey, model = DEFAULT_MODEL, client } = {}) {
  let sdkClient = client;

  function getClient() {
    if (!sdkClient) {
      const { GoogleGenAI } = require('@google/genai');
      sdkClient = new GoogleGenAI({ apiKey });
    }
    return sdkClient;
  }

  async function complete({ system, messages, signal }) {
    const response = await getClient().models.generateContent({
      model,
      contents: messages.map(toContent),
      config: {
        systemInstruction: system,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingConfig: thinkingConfigFor(model),
        abortSignal: signal
      }
    });

    const blockReason = response.promptFeedback && response.promptFeedback.blockReason;
    if (blockReason) {
      throw new Error(`Gemini blocked the prompt (blockReason: ${blockReason})`);
    }

    const candidate = (response.candidates || [])[0] || {};
    const text = ((candidate.content && candidate.content.parts) || [])
      .filter((part) => typeof part.text === 'string' && !part.thought)
      .map((part) => part.text)
      .join('');

    const { finishReason } = candidate;
    if (finishReason === 'MAX_TOKENS') {
      if (!text.trim()) {
        throw new Error('Gemini spent the whole output budget before writing any text (finishReason: MAX_TOKENS)');
      }
    } else if (finishReason && finishReason !== 'STOP') {
      throw new Error(`Gemini stopped without a usable reply (finishReason: ${finishReason})`);
    }

    return text;
  }

  return { name: 'gemini', model, complete };
}

module.exports = { createGeminiProvider, DEFAULT_MODEL };
