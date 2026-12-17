const DEFAULT_SYSTEM_PROMPT =
  'Eres un asistente de voz amigable y conciso. Tu respuesta se va a leer en voz alta, así que responde en español hablado, natural y breve, sin markdown, listas, emojis ni símbolos. Limita tus respuestas a 2 o 3 oraciones a menos que te pidan más detalle.';

const DEFAULT_MAX_HISTORY_TURNS = 10;

// Alexa drops the request after about 8 seconds, so the model call gets less.
const DEFAULT_TIMEOUT_MS = 6000;

class ChatTimeoutError extends Error {
  constructor(timeoutMs) {
    super(`Model did not answer within ${timeoutMs} ms`);
    this.name = 'ChatTimeoutError';
  }
}

class EmptyReplyError extends Error {
  constructor() {
    super('Model returned an empty reply');
    this.name = 'EmptyReplyError';
  }
}

function readInt(value, fallback, min) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= min ? parsed : fallback;
}

function readChatConfig(env = process.env) {
  return {
    systemPrompt: (env.SYSTEM_PROMPT || '').trim() || DEFAULT_SYSTEM_PROMPT,
    maxHistoryTurns: readInt(env.MAX_HISTORY_TURNS, DEFAULT_MAX_HISTORY_TURNS, 0),
    timeoutMs: readInt(env.LLM_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 1)
  };
}

// Session attributes round-trip through Alexa, so only well-formed turns are kept.
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.filter(
    (turn) =>
      turn &&
      (turn.role === 'user' || turn.role === 'assistant') &&
      typeof turn.content === 'string' &&
      turn.content.length > 0
  );
}

function trimHistory(history, maxHistoryTurns) {
  const maxMessages = maxHistoryTurns * 2;
  if (maxMessages === 0) return [];
  return history.length > maxMessages ? history.slice(-maxMessages) : history;
}

function createChat({
  provider,
  systemPrompt = DEFAULT_SYSTEM_PROMPT,
  maxHistoryTurns = DEFAULT_MAX_HISTORY_TURNS,
  timeoutMs = DEFAULT_TIMEOUT_MS
}) {
  /**
   * Sends one user turn. Resolves with the reply and the new history, or rejects
   * (timeout, provider error, empty reply) without touching the history passed in.
   */
  return async function chat(userMessage, history) {
    const previous = trimHistory(sanitizeHistory(history), maxHistoryTurns);
    const messages = [...previous, { role: 'user', content: userMessage }];

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new ChatTimeoutError(timeoutMs));
      }, timeoutMs);
    });

    let text;
    try {
      text = await Promise.race([
        provider.complete({ system: systemPrompt, messages, signal: controller.signal }),
        timeout
      ]);
    } finally {
      clearTimeout(timer);
    }

    const reply = typeof text === 'string' ? text.trim() : '';
    if (!reply) throw new EmptyReplyError();

    return {
      reply,
      history: trimHistory([...messages, { role: 'assistant', content: reply }], maxHistoryTurns)
    };
  };
}

module.exports = {
  createChat,
  readChatConfig,
  ChatTimeoutError,
  EmptyReplyError,
  DEFAULT_SYSTEM_PROMPT
};
