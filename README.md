# AI Chat Skill - Alexa + Gemini / Claude / OpenAI

Alexa custom skill (es-MX) for free-form spoken conversation with an LLM. The model is Google Gemini by default, which has a free tier, with Claude (Anthropic) and OpenAI as optional paid alternatives. The provider is selected with one environment variable.

The full step-by-step guide, in Spanish, is in [SETUP.md](SETUP.md).

## Architecture

- **Skill logic**: Node.js + `ask-sdk-core` (`src/skill.js`), shared by both entry points
- **Production**: AWS Lambda with an Alexa Skills Kit trigger (`src/lambda.js`, handler `src/lambda.handler`)
- **Local**: Express server (`src/index.js`) with Alexa signature and timestamp verification
- **AI**: `src/providers/gemini.js` (`@google/genai`, the default), `src/providers/claude.js` (`@anthropic-ai/sdk`) or `src/providers/openai.js` (`openai`), behind `src/chat.js`, which owns history trimming and the timeout
- **Memory**: conversation history in Alexa `sessionAttributes`, trimmed to `MAX_HISTORY_TURNS`; a failed turn leaves it unchanged
- **Voice output**: `src/voice.js` strips markdown, caps the length and escapes SSML before anything is spoken

Every response that keeps the session open returns a `Dialog.ElicitSlot` directive for the `query` slot of `CatchAllIntent`. That is what lets the user speak freely after the greeting: the next utterance arrives whole in the slot, without a carrier phrase. It requires the dialog model in `alexa-config/interaction-model-es-MX.json`.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_PROVIDER` | no | `gemini` | `gemini`, `claude` or `openai` |
| `GEMINI_API_KEY` | when `AI_PROVIDER=gemini` (the default) | | Google AI Studio API key |
| `ANTHROPIC_API_KEY` | when `AI_PROVIDER=claude` | | Anthropic API key |
| `OPENAI_API_KEY` | when `AI_PROVIDER=openai` | | OpenAI API key |
| `AI_MODEL` | no | `gemini-3.5-flash-lite` / `claude-haiku-5-5` / `gpt-5.4-mini` | Model override |
| `MAX_HISTORY_TURNS` | no | `10` | Conversation turns kept in the session |
| `LLM_TIMEOUT_MS` | no | `6000` | Model call timeout. Alexa drops the request at about 8 s |
| `SYSTEM_PROMPT` | no | built-in Spanish voice prompt | Assistant personality |
| `ALEXA_SKILL_ID` | yes, except with `VERIFY_ALEXA_SIGNATURE=false` | | Requests from any other skill ID are rejected |
| `PORT` | no (Express) | `3000` | Local server port |
| `VERIFY_ALEXA_SIGNATURE` | no (Express) | on | Only `false` disables signature and timestamp verification |

Startup fails with a clear message if the selected provider's key is missing or `AI_PROVIDER` is unknown.

## Providers

**Gemini (default, free tier).** Create an API key at [Google AI Studio](https://aistudio.google.com/apikey) and set it as `GEMINI_API_KEY`. The default model, `gemini-3.5-flash-lite`, answers on a free-tier key with no billing account and replies in about one second; check Google's [pricing page](https://ai.google.dev/gemini-api/docs/pricing) for the current terms. Larger models such as `gemini-3.8-flash` took 10 seconds or more on the free tier in testing, past Alexa's limit. The free tier is rate limited per project in requests per minute and requests per day; the current numbers are shown in [AI Studio](https://aistudio.google.com/rate-limit). When a limit is hit the call fails and the skill answers with its spoken error message.

On the free tier, Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) say the content you submit and the generated responses are used to provide, improve and develop Google products and machine learning technologies, that human reviewers may read them, and that you should not submit sensitive, confidential or personal information. Paid usage is not used that way.

**Claude and OpenAI (optional, paid).** Set `AI_PROVIDER=claude` with `ANTHROPIC_API_KEY`, or `AI_PROVIDER=openai` with `OPENAI_API_KEY`. Both bill per use through their own API accounts.

## Deploy to AWS Lambda

```bash
npm ci
npm run package:lambda   # writes dist/ai-chat-skill-lambda.zip (src + production dependencies)
```

1. In the Alexa developer console create a Custom skill (es-MX, "Provision your own"), paste `alexa-config/interaction-model-es-MX.json` into Build > JSON Editor, then Save and Build. Copy the Skill ID from Build > Endpoint.
2. In AWS Lambda, region `us-east-1`, create a function with a supported Node.js runtime (`nodejs22.x` or `nodejs24.x`) and upload `dist/ai-chat-skill-lambda.zip`.
3. Runtime settings: handler `src/lambda.handler`. General configuration: timeout 10 s.
4. Environment variables: `GEMINI_API_KEY` (or `AI_PROVIDER` plus the matching key for another provider) and `ALEXA_SKILL_ID`.
5. Add trigger: Alexa Skills Kit, Skill ID verification enabled, with the Skill ID from step 1.
6. Back in the Alexa console, Build > Endpoint > AWS Lambda ARN: paste the function ARN as the default region, Save Endpoints, Build.

The console steps above were written from the AWS and Alexa documentation and have not been run against a live account from this repository.

## Run locally with Express

```bash
npm ci
cp .env.example .env   # set GEMINI_API_KEY (or another provider and its key)
npm start              # POST /alexa, GET /health
```

`GET /health` reports the provider and model in use. `POST /alexa` rejects requests that are not signed by Alexa unless `VERIFY_ALEXA_SIGNATURE=false`, which is meant only for posting hand-written requests to a local server.

## Tests

```bash
npm test
```

The tests use a fake provider and make no network calls.

## Usage

"Alexa, abre chat inteligente", then speak naturally. Say "alto" or "cancela" to leave.
