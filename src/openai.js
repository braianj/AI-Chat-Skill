/**
 * Google Gemini Integration
 * Handles conversation with Gemini, maintaining history
 * Using @google/generative-ai SDK (free tier: 15 RPM)
 */
const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const MAX_HISTORY = parseInt(process.env.MAX_HISTORY_TURNS || '10', 10);
const SYSTEM_PROMPT = process.env.SYSTEM_PROMPT ||
  'Eres un asistente de voz amigable y conciso. Responde en español de forma natural y breve, como si estuvieras conversando. Limita tus respuestas a 2-3 oraciones a menos que te pidan mas detalle.';

/**
 * Send a message to Gemini with conversation history
 * @param {string} userMessage - The user's spoken message
 * @param {Array} history - Previous conversation turns [{role, content}, ...]
 * @returns {Object} { reply: string, updatedHistory: Array }
 */
async function chatWithGPT(userMessage, history = []) {
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: SYSTEM_PROMPT
  });

  // Convert history from OpenAI format to Gemini format
  const geminiHistory = history.map(msg => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }]
  }));

  const chat = model.startChat({
    history: geminiHistory,
    generationConfig: {
      maxOutputTokens: 300,
      temperature: 0.7
    }
  });

  const result = await chat.sendMessage(userMessage);
  const reply = result.response.text().trim();

  // Update history in OpenAI-compatible format (for session storage)
  const updatedHistory = [
    ...history,
    { role: 'user', content: userMessage },
    { role: 'assistant', content: reply }
  ];

  // Trim history to MAX_HISTORY turns (each turn = 2 messages)
  const maxMessages = MAX_HISTORY * 2;
  if (updatedHistory.length > maxMessages) {
    updatedHistory.splice(0, updatedHistory.length - maxMessages);
  }

  return { reply, updatedHistory };
}

module.exports = { chatWithGPT };
