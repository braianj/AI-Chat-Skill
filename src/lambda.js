/**
 * AWS Lambda entry point (handler string: src/lambda.handler).
 * Lambda authenticates the caller through the Alexa Skills Kit trigger, so there is
 * no signature verifier here; ALEXA_SKILL_ID additionally pins the skill allowed in.
 */
const { createChat, readChatConfig } = require('./chat');
const { resolveProvider } = require('./providers');
const { createSkillBuilder } = require('./skill');

function createHandler({ env = process.env, provider = resolveProvider(env), logger = console } = {}) {
  const chat = createChat({ provider, ...readChatConfig(env) });
  const builder = createSkillBuilder({ chat, logger });

  const skillId = (env.ALEXA_SKILL_ID || '').trim();
  if (skillId) builder.withSkillId(skillId);

  const invoke = builder.lambda();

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
