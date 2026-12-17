# AI Chat Skill - Alexa + Claude / OpenAI

Alexa custom skill (es-MX) for free-form spoken conversation with an LLM. The model is Claude (Anthropic) or OpenAI, selected with one environment variable.

The full step-by-step guide, in Spanish, is in [SETUP.md](SETUP.md).

## Architecture

- **Skill logic**: Node.js + `ask-sdk-core` (`src/skill.js`), shared by both entry points
- **Production**: AWS Lambda with an Alexa Skills Kit trigger (`src/lambda.js`, handler `src/lambda.handler`)
- **Local**: Express server (`src/index.js`) with Alexa signature and timestamp verification
- **AI**: `src/providers/claude.js` (`@anthropic-ai/sdk`) or `src/providers/openai.js` (`openai`), behind `src/chat.js`, which owns history trimming and the timeout
- **Memory**: conversation history in Alexa `sessionAttributes`, trimmed to `MAX_HISTORY_TURNS`; a failed turn leaves it unchanged
- **Voice output**: `src/voice.js` strips markdown, caps the length and escapes SSML before anything is spoken

Every response that keeps the session open returns a `Dialog.ElicitSlot` directive for the `query` slot of `CatchAllIntent`. That is what lets the user speak freely after the greeting: the next utterance arrives whole in the slot, without a carrier phrase. It requires the dialog model in `alexa-config/interaction-model-es-MX.json`.

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AI_PROVIDER` | no | `claude` | `claude` or `openai` |
| `ANTHROPIC_API_KEY` | when `AI_PROVIDER=claude` | | Anthropic API key |
| `OPENAI_API_KEY` | when `AI_PROVIDER=openai` | | OpenAI API key |
| `AI_MODEL` | no | `claude-haiku-5-5` / `gpt-5.4-mini` | Model override |
| `MAX_HISTORY_TURNS` | no | `10` | Conversation turns kept in the session |
| `LLM_TIMEOUT_MS` | no | `6000` | Model call timeout. Alexa drops the request at about 8 s |
| `SYSTEM_PROMPT` | no | built-in Spanish voice prompt | Assistant personality |
| `ALEXA_SKILL_ID` | yes, except with `VERIFY_ALEXA_SIGNATURE=false` | | Requests from any other skill ID are rejected |
| `PORT` | no (Express) | `3000` | Local server port |
| `VERIFY_ALEXA_SIGNATURE` | no (Express) | on | Only `false` disables signature and timestamp verification |

Startup fails with a clear message if the selected provider's key is missing or `AI_PROVIDER` is unknown.

## Deploy to AWS Lambda

```bash
npm ci
npm run package:lambda   # writes dist/ai-chat-skill-lambda.zip (src + production dependencies)
```

1. In the Alexa developer console create a Custom skill (es-MX, "Provision your own"), paste `alexa-config/interaction-model-es-MX.json` into Build > JSON Editor, then Save and Build. Copy the Skill ID from Build > Endpoint.
2. In AWS Lambda, region `us-east-1`, create a function with a supported Node.js runtime (`nodejs22.x` or `nodejs24.x`) and upload `dist/ai-chat-skill-lambda.zip`.
3. Runtime settings: handler `src/lambda.handler`. General configuration: timeout 10 s.
4. Environment variables: `AI_PROVIDER`, the matching API key, and `ALEXA_SKILL_ID`.
5. Add trigger: Alexa Skills Kit, Skill ID verification enabled, with the Skill ID from step 1.
6. Back in the Alexa console, Build > Endpoint > AWS Lambda ARN: paste the function ARN as the default region, Save Endpoints, Build.

The console steps above were written from the AWS and Alexa documentation and have not been run against a live account from this repository.

## Run locally with Express

```bash
npm ci
cp .env.example .env   # set AI_PROVIDER and the matching API key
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
