// Vercel entry point. Vercel only detects an entry file that imports express itself and exports the app.
const express = require('express');
const { createApp } = require('./src/http');

const app = express();
app.use(createApp().app);

module.exports = app;
