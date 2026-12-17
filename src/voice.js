const { escapeXmlCharacters } = require('ask-sdk-core');

// Alexa rejects responses over 8000 characters; this keeps answers a comfortable listen.
const MAX_SPEECH_CHARS = 1200;

function stripMarkdown(text) {
  return text
    .replace(/```[^\n]*\n?/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, '')
    .replace(/\*|`|~~|__/g, '');
}

// Line breaks carry the pauses in a written list; spoken, they need a full stop.
function joinLines(text) {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (/[.!?:;,…]$/.test(line) ? line : `${line}.`))
    .join(' ');
}

function capLength(text, maxChars) {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const lastSentenceEnd = Math.max(
    cut.lastIndexOf('. '),
    cut.lastIndexOf('! '),
    cut.lastIndexOf('? ')
  );
  if (lastSentenceEnd > maxChars / 2) return cut.slice(0, lastSentenceEnd + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim()}.`;
}

/**
 * Turns raw model text into a string that is safe inside <speak>: no markdown,
 * single-spaced, bounded in length, XML special characters escaped.
 */
function toSpeech(text, maxChars = MAX_SPEECH_CHARS) {
  const plain = joinLines(stripMarkdown(String(text || ''))).replace(/\s+/g, ' ').trim();
  if (!plain) return '';
  return escapeXmlCharacters(capLength(plain, maxChars));
}

module.exports = { toSpeech, MAX_SPEECH_CHARS };
