const Alexa = require('ask-sdk-core');
const { toSpeech } = require('./voice');

const SPEECH = {
  launch: '¡Hola! Soy tu asistente con inteligencia artificial. Pregúntame lo que quieras.',
  help: 'Puedes preguntarme cualquier cosa y te respondo usando inteligencia artificial. Por ejemplo, sobre historia, ciencia o recetas. Para salir, di: alto. ¿Qué quieres saber?',
  fallback: 'No te entendí bien. ¿Me lo puedes preguntar de otra forma?',
  emptyQuery: 'No escuché tu pregunta. ¿Me la repites?',
  timeout: 'Me estoy tardando demasiado en responder. ¿Puedes preguntarme de nuevo?',
  chatError: 'Tuve un problema para responder. ¿Puedes intentar de nuevo?',
  unexpected: 'Ocurrió un error. ¿Puedes repetir tu pregunta?',
  goodbye: '¡Hasta luego! Fue un gusto conversar contigo.',
  reprompt: '¿Qué más quieres saber?'
};

const CHAT_INTENT = 'CatchAllIntent';
const QUERY_SLOT = 'query';

// Every turn that keeps the session open elicits the query slot, so the user's next
// utterance reaches the skill whole instead of having to start with a carrier phrase.
function ask(handlerInput, speech, reprompt = SPEECH.reprompt) {
  return handlerInput.responseBuilder
    .speak(speech)
    .reprompt(reprompt)
    .addElicitSlotDirective(QUERY_SLOT, {
      name: CHAT_INTENT,
      confirmationStatus: 'NONE',
      // Alexa ends the session with INVALID_RESPONSE unless every slot of the intent is listed.
      slots: { [QUERY_SLOT]: { name: QUERY_SLOT, confirmationStatus: 'NONE' } }
    })
    .getResponse();
}

function goodbye(handlerInput) {
  return handlerInput.responseBuilder.speak(SPEECH.goodbye).withShouldEndSession(true).getResponse();
}

const EXIT_PHRASES = new Set([
  'alto', 'para', 'basta', 'salir', 'sal', 'cancela', 'cancelar', 'termina', 'terminar',
  'adios', 'chau', 'hasta luego', 'nada', 'nada mas', 'eso es todo', 'ya esta', 'callate'
]);

// While the query slot is being elicited Alexa delivers "alto" as a question instead of AMAZON.StopIntent.
function isExitPhrase(query) {
  const normalized = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return EXIT_PHRASES.has(normalized) || EXIT_PHRASES.has(normalized.replace(/^alexa /, ''));
}

function isIntent(handlerInput, ...names) {
  const { requestEnvelope } = handlerInput;
  return (
    Alexa.getRequestType(requestEnvelope) === 'IntentRequest' &&
    names.includes(Alexa.getIntentName(requestEnvelope))
  );
}

function createSkillBuilder({ chat, logger = console, skillId }) {
  const LaunchRequestHandler = {
    canHandle: (handlerInput) =>
      Alexa.getRequestType(handlerInput.requestEnvelope) === 'LaunchRequest',
    handle: (handlerInput) => ask(handlerInput, SPEECH.launch)
  };

  const ChatIntentHandler = {
    canHandle: (handlerInput) => isIntent(handlerInput, CHAT_INTENT),
    async handle(handlerInput) {
      const query = (Alexa.getSlotValue(handlerInput.requestEnvelope, QUERY_SLOT) || '').trim();
      if (!query) return ask(handlerInput, SPEECH.emptyQuery);
      if (isExitPhrase(query)) return goodbye(handlerInput);

      const { attributesManager } = handlerInput;
      const sessionAttributes = attributesManager.getSessionAttributes();
      const startedAt = Date.now();

      let result;
      try {
        result = await chat(query, sessionAttributes.history);
      } catch (error) {
        logger.error(`Chat turn failed after ${Date.now() - startedAt} ms: ${error.name}: ${error.message}`);
        return ask(
          handlerInput,
          error.name === 'ChatTimeoutError' ? SPEECH.timeout : SPEECH.chatError
        );
      }

      const speech = toSpeech(result.reply);
      if (!speech) {
        logger.error('Chat turn failed: the reply had no speakable text');
        return ask(handlerInput, SPEECH.chatError);
      }

      attributesManager.setSessionAttributes({ ...sessionAttributes, history: result.history });
      logger.log(`Chat turn answered in ${Date.now() - startedAt} ms (${speech.length} chars)`);
      return ask(handlerInput, speech);
    }
  };

  const HelpIntentHandler = {
    canHandle: (handlerInput) => isIntent(handlerInput, 'AMAZON.HelpIntent'),
    handle: (handlerInput) => ask(handlerInput, SPEECH.help)
  };

  const ExitIntentHandler = {
    canHandle: (handlerInput) =>
      isIntent(
        handlerInput,
        'AMAZON.CancelIntent',
        'AMAZON.StopIntent',
        'AMAZON.NavigateHomeIntent'
      ),
    handle: goodbye
  };

  const FallbackIntentHandler = {
    canHandle: (handlerInput) => isIntent(handlerInput, 'AMAZON.FallbackIntent'),
    handle: (handlerInput) => ask(handlerInput, SPEECH.fallback)
  };

  const SessionEndedRequestHandler = {
    canHandle: (handlerInput) =>
      Alexa.getRequestType(handlerInput.requestEnvelope) === 'SessionEndedRequest',
    handle(handlerInput) {
      const { reason, error } = handlerInput.requestEnvelope.request;
      logger.log(`Session ended: ${reason}${error ? ` (${error.type}: ${error.message})` : ''}`);
      return handlerInput.responseBuilder.getResponse();
    }
  };

  const ErrorHandler = {
    canHandle: () => true,
    handle(handlerInput, error) {
      logger.error(`Unhandled skill error: ${error.name}: ${error.message}`);
      return ask(handlerInput, SPEECH.unexpected);
    }
  };

  const RequestLogInterceptor = {
    process(handlerInput) {
      const { request } = handlerInput.requestEnvelope;
      logger.log(
        `Request type=${request.type} intent=${request.intent ? request.intent.name : 'N/A'} locale=${request.locale || 'N/A'}`
      );
    }
  };

  const builder = Alexa.SkillBuilders.custom()
    .addRequestHandlers(
      LaunchRequestHandler,
      ChatIntentHandler,
      HelpIntentHandler,
      ExitIntentHandler,
      FallbackIntentHandler,
      SessionEndedRequestHandler
    )
    .addRequestInterceptors(RequestLogInterceptor)
    .addErrorHandlers(ErrorHandler);

  if (skillId) builder.withSkillId(skillId);
  return builder;
}

const readSkillId = (env) => (env.ALEXA_SKILL_ID || '').trim();

module.exports = { createSkillBuilder, readSkillId, SPEECH, CHAT_INTENT, QUERY_SLOT };
