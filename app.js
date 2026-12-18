// Vercel entry point: Vercel serves the Express app exported from this path as one function.
const { createApp } = require('./src/index');

module.exports = createApp().app;
