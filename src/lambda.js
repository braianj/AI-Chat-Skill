/**
 * AWS Lambda entry point (handler string: src/lambda.handler).
 * There is no signature verifier here: the Alexa Skills Kit trigger authenticates the
 * caller. Its Skill ID check can be switched off in the console, so ALEXA_SKILL_ID is
 * required and pins the skill allowed in regardless of how the trigger is configured.
 */
const { createChat, readChatConfig } = require('./chat');
const { resolveProvider } = require('./providers');
const { createSkillBuilder, readSkillId } = require('./skill');

function createHandler({ env = process.env, provider = resolveProvider(env), logger = console } = {}) {
  const skillId = readSkillId(env);
  if (!skillId) throw new Error('ALEXA_SKILL_ID is required');

  const chat = createChat({ provider, ...readChatConfig(env) });
  const invoke = createSkillBuilder({ chat, logger, skillId }).lambda();

  // The builder returns a callback-style handler, which Node.js 24+ Lambda runtimes reject.
  return (event, context) =>
    new Promise((resolve, reject) => {
      invoke(event, context, (error, response) => (error ? reject(error) : resolve(response)));
    });
}

let cachedHandler;

// Built on first use so a missing API key surfaces as a readable invocation error
// in CloudWatch, and so the module can be imported without credentials.
async function handler(event, context) {
  if (!cachedHandler) cachedHandler = createHandler();
  return cachedHandler(event, context);
}

module.exports = { handler, createHandler };
