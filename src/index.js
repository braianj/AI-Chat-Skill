/**
 * AI Chat Alexa Skill - Express Backend
 * Integrates OpenAI GPT-4o with Alexa via ask-sdk-core
 */
require('dotenv').config();

const express = require('express');
const Alexa = require('ask-sdk-core');
const { ExpressAdapter } = require('ask-sdk-express-adapter');
const { chatWithGPT } = require('./openai');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// Alexa Handlers
// ============================================================

const LaunchRequestHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'LaunchRequest';
  },
  handle(handlerInput) {
    const speechText = '¡Hola! Soy tu asistente con inteligencia artificial. Pregúntame lo que quieras.';
    return handlerInput.responseBuilder
      .speak(speechText)
      .reprompt('¿En qué te puedo ayudar?')
      .getResponse();
  }
};

/**
 * CatchAllIntent - catches any user utterance via AMAZON.SearchQuery
 * This is the main handler that sends user speech to ChatGPT
 */
const CatchAllIntentHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'IntentRequest'
      && Alexa.getIntentName(handlerInput.requestEnvelope) === 'CatchAllIntent';
  },
  async handle(handlerInput) {
    const slots = handlerInput.requestEnvelope.request.intent.slots;
    const userMessage = slots && slots.query ? slots.query.value : '';

    if (!userMessage) {
      return handlerInput.responseBuilder
        .speak('No entendí lo que dijiste. ¿Puedes repetirlo?')
        .reprompt('¿En qué te puedo ayudar?')
        .getResponse();
    }

    console.log(`User said: "${userMessage}"`);

    // Get conversation history from session attributes
    const sessionAttributes = handlerInput.attributesManager.getSessionAttributes();
    const history = sessionAttributes.history || [];

    try {
      const { reply, updatedHistory } = await chatWithGPT(userMessage, history);

      // Save updated history to session
      sessionAttributes.history = updatedHistory;
      handlerInput.attributesManager.setSessionAttributes(sessionAttributes);

      console.log(`GPT replied: "${reply}"`);

      return handlerInput.responseBuilder
        .speak(reply)
        .reprompt('¿Algo más?')
        .getResponse();
    } catch (error) {
      console.error('ChatGPT error:', error.message);
      return handlerInput.responseBuilder
        .speak('Hubo un error al procesar tu pregunta. Intenta de nuevo.')
        .reprompt('¿Puedes repetir tu pregunta?')
        .getResponse();
    }
  }
};

const HelpIntentHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'IntentRequest'
      && Alexa.getIntentName(handlerInput.requestEnvelope) === 'AMAZON.HelpIntent';
  },
  handle(handlerInput) {
    const speechText = 'Puedes preguntarme cualquier cosa y te responderé usando inteligencia artificial. Por ejemplo, pregúntame sobre historia, ciencia, recetas, o simplemente conversemos.';
    return handlerInput.responseBuilder
      .speak(speechText)
      .reprompt('¿Qué quieres saber?')
      .getResponse();
  }
};

const CancelAndStopIntentHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'IntentRequest'
      && (Alexa.getIntentName(handlerInput.requestEnvelope) === 'AMAZON.CancelIntent'
        || Alexa.getIntentName(handlerInput.requestEnvelope) === 'AMAZON.StopIntent');
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak('¡Hasta luego! Fue un gusto conversar contigo.')
      .withShouldEndSession(true)
      .getResponse();
  }
};

const FallbackIntentHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'IntentRequest'
      && Alexa.getIntentName(handlerInput.requestEnvelope) === 'AMAZON.FallbackIntent';
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak('No estoy seguro de cómo ayudarte con eso. Intenta preguntarme de otra forma.')
      .reprompt('¿En qué te puedo ayudar?')
      .getResponse();
  }
};

const SessionEndedRequestHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'SessionEndedRequest';
  },
  handle(handlerInput) {
    console.log(`Session ended: ${JSON.stringify(handlerInput.requestEnvelope.request)}`);
    return handlerInput.responseBuilder.getResponse();
  }
};

const ErrorHandler = {
  canHandle() {
    return true;
  },
  handle(handlerInput, error) {
    console.error('Error handled:', error.message);
    return handlerInput.responseBuilder
      .speak('Ocurrió un error. Intenta de nuevo.')
      .reprompt('¿Puedes repetir?')
      .getResponse();
  }
};

// ============================================================
// Skill Builder
// ============================================================

const skill = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchRequestHandler,
    CatchAllIntentHandler,
    HelpIntentHandler,
    CancelAndStopIntentHandler,
    FallbackIntentHandler,
    SessionEndedRequestHandler
  )
  .addErrorHandlers(ErrorHandler)
  .create();

const adapter = new ExpressAdapter(skill, false, false);

// ============================================================
// Express Routes
// ============================================================

app.post('/alexa', adapter.getRequestHandlers());

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ai-chat-skill',
    version: '1.0.0',
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash'
  });
});

app.listen(PORT, () => {
  console.log(`AI Chat Skill server running on port ${PORT}`);
  console.log(`Alexa endpoint: POST /alexa`);
  console.log(`Health check: GET /health`);
});
