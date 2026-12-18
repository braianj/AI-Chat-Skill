/**
 * Local and self-hosted entry point: starts the Express app on PORT.
 * This file must not import the web framework itself: Vercel picks the first known path that does
 * as its entry point, and that has to be app.js.
 */
const { createApp } = require('./http');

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
