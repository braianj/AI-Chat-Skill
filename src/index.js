/**
 * Express server for running the skill locally or on a self-hosted HTTPS endpoint.
 * Production runs on AWS Lambda through src/lambda.js.
 */
const express = require('express');
const { ExpressAdapter } = require('ask-sdk-express-adapter');
const { createChat, readChatConfig } = require('./chat');
const { resolveProvider } = require('./providers');
const { createSkillBuilder, readSkillId } = require('./skill');

function createApp({ env = process.env, provider = resolveProvider(env), logger = console } = {}) {
  // Only the literal "false" turns verification off, so a typo cannot open the endpoint.
  const verify = env.VERIFY_ALEXA_SIGNATURE !== 'false';

  // The signature only proves that Alexa sent the request, not which skill it is for.
  const skillId = readSkillId(env);
  if (verify && !skillId) throw new Error('ALEXA_SKILL_ID is required unless VERIFY_ALEXA_SIGNATURE=false');

  const chat = createChat({ provider, ...readChatConfig(env) });
  const skill = createSkillBuilder({ chat, logger, skillId }).create();
  const adapter = new ExpressAdapter(skill, verify, verify);

  const app = express();

  // The adapter verifies the signature over the raw body: no body parser before this route.
  app.post('/alexa', adapter.getRequestHandlers());

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'ai-chat-skill',
      provider: provider.name,
      model: provider.model,
      signatureVerification: verify
    });
  });

  return { app, skill, provider, verify };
}

if (require.main === module) {
  require('dotenv').config();

  let created;
  try {
    created = createApp();
  } catch (error) {
    console.error(`Cannot start: ${error.message}`);
    process.exit(1);
  }

  const port = Number.parseInt(process.env.PORT, 10) || 3000;
  created.app.listen(port, () => {
    console.log(`AI Chat Skill listening on port ${port}`);
    console.log(`Provider: ${created.provider.name} (${created.provider.model})`);
    console.log(`Alexa signature verification: ${created.verify ? 'on' : 'OFF (local testing only)'}`);
  });
}

module.exports = { createApp };
