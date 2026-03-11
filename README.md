# AI Chat Skill - Alexa + ChatGPT

Alexa custom skill that integrates OpenAI GPT-4o for natural conversational AI in Spanish.

## Architecture

- **Backend**: Node.js + Express + ask-sdk-core
- **AI**: OpenAI GPT-4o API
- **Memory**: Session-based conversation history via Alexa sessionAttributes
- **Deployment**: DigitalOcean Droplet (Express on port 3000, Nginx reverse proxy, SSL)

## Setup

```bash
# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env
# Edit .env with your OpenAI API key

# Run locally
npm start
```

## Deployment on Droplet

```bash
# Install PM2 globally
npm install -g pm2

# Start with PM2
pm2 start src/index.js --name ai-chat-skill
pm2 save
pm2 startup
```

### Nginx config (add to existing config)

```nginx
location /alexa-chat {
    proxy_pass http://localhost:3000/alexa;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

## Alexa Developer Console Setup

1. Create new Custom Skill (es-MX)
2. Import interaction model from `alexa-config/interaction-model-es-MX.json`
3. Set endpoint to: `https://ushuaia-apps.duckdns.org/alexa-chat`
4. Build and test

## Wake Word

"Alexa, abre chat g p t" → triggers the skill
Then just speak naturally to have a conversation.
