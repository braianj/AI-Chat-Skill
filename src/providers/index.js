const { createClaudeProvider } = require('./claude');
const { createGeminiProvider } = require('./gemini');
const { createOpenAIProvider } = require('./openai');

const DEFAULT_PROVIDER = 'gemini';

const PROVIDERS = {
  gemini: { keyVar: 'GEMINI_API_KEY', create: createGeminiProvider },
  claude: { keyVar: 'ANTHROPIC_API_KEY', create: createClaudeProvider },
  openai: { keyVar: 'OPENAI_API_KEY', create: createOpenAIProvider }
};

/**
 * Builds the provider selected by AI_PROVIDER. Throws when the name is unknown
 * or its API key is missing, so a misconfigured server fails at startup.
 */
function resolveProvider(env = process.env) {
  const name = (env.AI_PROVIDER || DEFAULT_PROVIDER).trim().toLowerCase();
  const entry = PROVIDERS[name];

  if (!entry) {
    throw new Error(
      `Unknown AI_PROVIDER "${name}". Expected one of: ${Object.keys(PROVIDERS).join(', ')}`
    );
  }

  const apiKey = (env[entry.keyVar] || '').trim();
  if (!apiKey) {
    throw new Error(`${entry.keyVar} is required when AI_PROVIDER=${name}`);
  }

  const model = (env.AI_MODEL || '').trim() || undefined;
  return entry.create({ apiKey, model });
}

module.exports = { resolveProvider };
