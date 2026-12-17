const SKILL_ID = 'amzn1.ask.skill.00000000-0000-0000-0000-000000000000';

const silentLogger = { log() {}, error() {} };

function fakeProvider(complete) {
  const calls = [];
  return {
    name: 'fake',
    model: 'fake-model',
    calls,
    complete(args) {
      calls.push(args);
      return complete(args);
    }
  };
}

function envelope(request, { attributes, isNew = false, applicationId = SKILL_ID } = {}) {
  return {
    version: '1.0',
    session: {
      new: isNew,
      sessionId: 'amzn1.echo-api.session.example',
      application: { applicationId },
      attributes,
      user: { userId: 'amzn1.ask.account.example' }
    },
    context: {
      System: {
        application: { applicationId },
        user: { userId: 'amzn1.ask.account.example' },
        device: { deviceId: 'amzn1.ask.device.example', supportedInterfaces: {} },
        apiEndpoint: 'https://api.amazonalexa.com'
      }
    },
    request: {
      requestId: 'amzn1.echo-api.request.example',
      timestamp: new Date().toISOString(),
      locale: 'es-MX',
      ...request
    }
  };
}

const launchRequest = (options) => envelope({ type: 'LaunchRequest' }, { isNew: true, ...options });

function intentRequest(name, slots = {}, options) {
  return envelope(
    { type: 'IntentRequest', dialogState: 'IN_PROGRESS', intent: { name, confirmationStatus: 'NONE', slots } },
    options
  );
}

function chatRequest(query, options) {
  const slot = { name: 'query', confirmationStatus: 'NONE' };
  if (query !== undefined) slot.value = query;
  return intentRequest('CatchAllIntent', { query: slot }, options);
}

function elicitDirective(responseEnvelope) {
  return (responseEnvelope.response.directives || []).find((d) => d.type === 'Dialog.ElicitSlot');
}

const ssml = (responseEnvelope) => responseEnvelope.response.outputSpeech.ssml;

module.exports = {
  SKILL_ID,
  silentLogger,
  fakeProvider,
  launchRequest,
  intentRequest,
  chatRequest,
  elicitDirective,
  ssml
};
