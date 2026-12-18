# Guía Completa de Instalación - AI Chat Skill para Alexa

Guía paso a paso para instalar y configurar desde cero una Alexa Skill de chat conversacional con inteligencia artificial. Usa Google Gemini por defecto, que tiene capa gratuita, y opcionalmente Claude (Anthropic) u OpenAI, que son pagos. Pensada para que cualquier persona pueda seguirla sin conocimiento previo del código.

## Arquitectura

```
Usuario habla → Alexa → Amazon Cloud → AWS Lambda (src/lambda.handler) →
  ask-sdk-core (src/skill.js) → Gemini (o Claude / OpenAI) →
  respuesta de vuelta a Alexa → parlante
```

No hace falta servidor propio, dominio ni certificado SSL: Alexa invoca la función Lambda directamente. El servidor Express (`src/index.js`) queda solo para correr la skill en tu máquina.

> **Sobre los pasos de consola**: los pasos de las consolas de AWS y de Alexa de esta guía están escritos a partir de la documentación oficial y **no fueron verificados** ejecutándolos contra una cuenta real desde este repositorio. Los nombres de botones y menús pueden variar.

## Cuentas Necesarias (Paso 0)

### 1. Amazon Developer Account

- Ir a: https://developer.amazon.com
- Registrarse con la misma cuenta de Amazon que usa tu dispositivo Alexa
- Es gratis, solo necesitás aceptar los términos de desarrollador
- Esta cuenta te da acceso a la Alexa Developer Console donde vas a crear la skill

### 2. API Key del proveedor de IA

**Google Gemini**, el proveedor por defecto y el único con capa gratuita:

- Ir a Google AI Studio: https://aistudio.google.com/apikey
- Iniciar sesión con tu cuenta de Google y hacer click en "Create API key"
- Copiar la key y guardarla en un lugar seguro
- No hace falta cargar una tarjeta. El modelo por defecto (`gemini-3.5-flash-lite`) responde con una key de la capa gratuita, sin cuenta de facturación, en alrededor de un segundo. Las condiciones vigentes están en la página de precios de Google: https://ai.google.dev/gemini-api/docs/pricing. Los modelos más grandes, como `gemini-3.8-flash`, tardaron 10 segundos o más en la capa gratuita en las pruebas, por encima del límite de Alexa
- La capa gratuita tiene límites de requests por minuto y por día, que se aplican por proyecto. Los valores vigentes se ven en https://aistudio.google.com/rate-limit. Si se supera un límite, la skill responde con su mensaje de error hasta que el límite se renueva
- **Privacidad**: según los términos de la API de Gemini (https://ai.google.dev/gemini-api/terms), en la capa gratuita Google usa lo que enviás y las respuestas generadas para mejorar sus productos y modelos, y revisores humanos pueden leerlo. Google pide no enviar información sensible, confidencial o personal por la capa gratuita. Con uso pago eso no aplica

Los otros dos proveedores son alternativas opcionales y pagas. Solo necesitás la key del proveedor que elijas.

**Claude (Anthropic)**, opcional:

- Ir a: https://platform.claude.com/settings/keys
- Crear una API key y guardarla en un lugar seguro
- Requiere cargar crédito en la cuenta (se paga por uso)

**OpenAI**, opcional:

- Ir a: https://platform.openai.com/api-keys
- Crear una API key y guardarla en un lugar seguro
- Requiere cargar crédito en la cuenta (se paga por uso)

### 3. Cuenta de AWS

- Ir a: https://aws.amazon.com
- Crear una cuenta (pide tarjeta, pero el uso personal de esta skill entra normalmente en la capa gratuita de Lambda)

---

## Paso 1: Preparar el Proyecto

Necesitás Node.js 20 o superior en tu máquina.

```bash
git clone git@github.com:TU_USUARIO/ai-chat-skill.git
cd ai-chat-skill
npm ci
npm test
```

`npm ci` instala:

- `ask-sdk-core` — SDK de Alexa para Node.js
- `@google/genai` — SDK oficial de Google Gemini
- `@anthropic-ai/sdk` — SDK oficial de Claude
- `openai` — SDK oficial de OpenAI
- `ask-sdk-express-adapter`, `express` y `dotenv` — solo para correr la skill localmente

---

## Paso 2: Crear la Skill en Alexa Developer Console

### 2.1 Crear una nueva skill

1. Ir a: https://developer.amazon.com/alexa/console/ask
2. Click en **"Create Skill"**
3. Configurar:
   - **Skill name**: `chat inteligente` (o el nombre que quieras)
   - **Primary locale**: `Spanish (MX)` — es-MX
   - **Choose a type of experience**: Other
   - **Choose a model**: Custom
   - **Hosting services**: Provision your own
4. Click en **"Create Skill"**

### 2.2 Configurar el Interaction Model (JSON Editor)

1. En el menú lateral ir a **Build → JSON Editor**
2. Borrar todo el contenido y pegar el contenido completo del archivo `alexa-config/interaction-model-es-MX.json` del repositorio
3. Click en **"Save"**
4. Click en **"Build Skill"** y esperar a que termine (puede tardar 1-2 minutos)

El archivo ya trae el nombre de invocación `chat inteligente` (el que decís para abrir la skill: "Alexa, abre **chat inteligente**"), el dialog model y todas las utterances. No hace falta agregar nada a mano.

### 2.3 Copiar el Skill ID

1. Ir a **Build → Endpoint**
2. Seleccionar **"AWS Lambda ARN"**
3. Copiar el valor de **"Your Skill ID"** (empieza con `amzn1.ask.skill.`). Lo vas a usar en el Paso 3

---

## Paso 3: Crear la Función en AWS Lambda

### 3.1 Generar el zip

```bash
npm run package:lambda
```

Esto crea `dist/ai-chat-skill-lambda.zip` con la carpeta `src/` y solo las dependencias de producción. No incluye el `.env`, los tests ni archivos locales.

### 3.2 Crear la función

1. Ir a https://console.aws.amazon.com/lambda y elegir la región **US East (N. Virginia) `us-east-1`** arriba a la derecha. Es la región que Alexa recomienda para skills de Norteamérica (es-MX), y el trigger de Alexa no está disponible en todas las regiones
2. Click en **"Create function"** → **"Author from scratch"**
3. Configurar:
   - **Function name**: `ai-chat-skill`
   - **Runtime**: `Node.js 24.x` (o `Node.js 22.x`). Node.js 20 ya no figura entre los runtimes soportados de Lambda
   - **Architecture**: cualquiera de las dos
4. Click en **"Create function"**

### 3.3 Subir el código

1. En la pestaña **Code**, click en **"Upload from"** → **".zip file"** y elegir `dist/ai-chat-skill-lambda.zip`
2. En **Runtime settings** → **Edit**, poner el **Handler**: `src/lambda.handler`

### 3.4 Timeout

En **Configuration → General configuration → Edit**, poner **Timeout** en `10` segundos. El valor por defecto de Lambda (3 segundos) es menor que lo que puede tardar el modelo.

### 3.5 Variables de entorno

En **Configuration → Environment variables → Edit**, agregar:

| Variable | Valor |
| --- | --- |
| `GEMINI_API_KEY` | tu API key de Google AI Studio |
| `ALEXA_SKILL_ID` | el Skill ID del Paso 2.3 |

Para usar otro proveedor en lugar de Gemini, agregar `AI_PROVIDER` con `claude` u `openai` y la key correspondiente (`ANTHROPIC_API_KEY` u `OPENAI_API_KEY`) en lugar de `GEMINI_API_KEY`.

Opcionales: `AI_MODEL`, `MAX_HISTORY_TURNS`, `LLM_TIMEOUT_MS` y `SYSTEM_PROMPT` (ver "Personalización"). Sin `AI_PROVIDER` se usa Gemini.

### 3.6 Agregar el trigger de Alexa

1. Click en **"Add trigger"**
2. Elegir **"Alexa"** → **"Alexa Skills Kit"**
3. Dejar **Skill ID verification** en **Enable** y pegar el Skill ID del Paso 2.3
4. Click en **"Add"**

Con esto solo tu skill puede invocar la función. `ALEXA_SKILL_ID` repite el mismo chequeo dentro del código y es obligatoria: sin ella la función falla con `ALEXA_SKILL_ID is required`.

### 3.7 Copiar el ARN

Copiar el **Function ARN** que aparece arriba a la derecha (empieza con `arn:aws:lambda:us-east-1:`).

---

## Paso 4: Conectar la Skill con la Función

1. Volver a la Alexa Developer Console → **Build → Endpoint**
2. Con **"AWS Lambda ARN"** seleccionado, pegar el ARN en **Default Region**
3. Click en **"Save Endpoints"**
4. Click en **"Build Skill"** una última vez

---

## Paso 5: Probar la Skill

### 5.1 Probar en el Simulador

1. Ir a la pestaña **"Test"** en la Developer Console
2. Cambiar el dropdown de "Off" a **"Development"**
3. Escribir: `abre chat inteligente`
4. Debería responder con el saludo
5. Luego escribir directamente la pregunta, sin frase previa: `cuál es el planeta más grande del sistema solar`
6. Debería responder y quedarse esperando la siguiente pregunta

### 5.2 Probar en el Dispositivo Físico

1. Tu dispositivo Alexa debe estar registrado con la **misma cuenta de Amazon** que usaste para crear la skill, y configurado en español
2. Decir: **"Alexa, abre chat inteligente"**
3. Esperar el saludo
4. Preguntar normalmente: **"¿Cuál es el planeta más grande del sistema solar?"**
5. Para salir: **"alto"** o **"cancela"**

### 5.3 Verificar en los logs

En la consola de Lambda: **Monitor → View CloudWatch logs**. Cada conversación genera entradas como:

```
Request type=LaunchRequest intent=N/A
Request type=IntentRequest intent=CatchAllIntent
Chat turn answered in 1240 ms (118 chars)
Request type=SessionEndedRequest intent=N/A
Session ended: USER_INITIATED
```

Los logs no incluyen el texto de las preguntas ni de las respuestas, ni las API keys.

---

## Correr Localmente con Express

Sirve para desarrollar sin subir nada a AWS.

```bash
cp .env.example .env
nano .env        # poner GEMINI_API_KEY (u otro proveedor y su key)
npm start
```

Al arrancar muestra:

```
AI Chat Skill listening on port 3000
Provider: gemini (gemini-3.5-flash-lite)
Alexa signature verification: on
```

- `GET http://localhost:3000/health` devuelve el proveedor y el modelo en uso
- `POST http://localhost:3000/alexa` es el endpoint de Alexa. Por defecto verifica la firma y el timestamp de Alexa, rechaza cualquier otro request con un 400 y exige `ALEXA_SKILL_ID` para arrancar. Para mandarle requests armados a mano, poner `VERIFY_ALEXA_SIGNATURE=false` en el `.env` (solo en tu máquina, nunca en un servidor expuesto a internet)

---

## Cómo Funciona el Modelo de Interacción

El archivo `alexa-config/interaction-model-es-MX.json` tiene tres partes que trabajan juntas:

1. **`CatchAllIntent` con un slot `query` de tipo `AMAZON.SearchQuery`**, que captura texto libre. Alexa exige que cada utterance de un intent con este tipo de slot tenga una frase previa (carrier phrase), por ejemplo `dime {query}`. Una utterance que sea solo `{query}` no es válida y el modelo no compila.
2. **El dialog model** (`dialog` y `prompts`), con `elicitationRequired: true` para el slot `query` y `delegationStrategy: "SKILL_RESPONSE"`. Esto habilita a la skill a pedirle el slot al usuario.
3. **La muestra `{query}` a nivel del slot**. Cuando la skill está pidiendo el slot, ahí sí se acepta la frase completa del usuario sin carrier phrase.

El código cierra el circuito: cada respuesta que deja la sesión abierta (saludo, respuesta, ayuda, errores) incluye la directiva `Dialog.ElicitSlot` para el slot `query`. Por eso, después del saludo, lo próximo que diga el usuario llega entero a la skill, empiece como empiece. Sin esa directiva, solo llegan las frases que empiezan con una carrier phrase y el resto lo responde Alexa por su cuenta o se pierde.

Las carrier phrases siguen sirviendo para invocar la skill en una sola frase: "Alexa, pregúntale a chat inteligente qué es un agujero negro".

---

## Estructura del Proyecto

```
ai-chat-skill/
├── .env.example          # Template de variables de entorno
├── package.json          # Dependencias y scripts
├── SETUP.md              # Esta guía
├── alexa-config/
│   └── interaction-model-es-MX.json   # Modelo de interacción completo
├── scripts/
│   └── package-lambda.sh # Arma el zip para Lambda
├── src/
│   ├── lambda.js         # Entry point de AWS Lambda (src/lambda.handler)
│   ├── index.js          # Servidor Express para correr localmente
│   ├── skill.js          # Handlers de Alexa, compartidos por los dos entry points
│   ├── chat.js           # Historial, timeout y llamada al proveedor
│   ├── voice.js          # Limpia la respuesta del modelo para que se pueda leer en voz alta
│   └── providers/
│       ├── index.js      # Elige el proveedor según AI_PROVIDER
│       ├── gemini.js     # Google Gemini (por defecto)
│       ├── claude.js     # Claude (Anthropic)
│       └── openai.js     # OpenAI
└── test/                 # Tests (npm test)
```

---

## Solución de Problemas

### La skill se abre pero no responde a preguntas

1. **El modelo de interacción no es el del repo** — Pegá de nuevo el JSON completo de `alexa-config/interaction-model-es-MX.json`, que incluye las secciones `dialog` y `prompts`
2. **No se hizo Build** después de cambiar el modelo — Cada vez que modificás el JSON Editor tenés que hacer click en "Build Skill"
3. **El código desplegado es viejo** — Volvé a generar el zip con `npm run package:lambda` y subilo de nuevo

### Error "There was a problem with the requested skill's response"

Revisar los logs en CloudWatch (Paso 5.3). Causas habituales:

1. **`GEMINI_API_KEY is required when AI_PROVIDER=gemini`** (o el equivalente de Claude u OpenAI) — falta la variable de entorno de la API key del proveedor elegido
2. **`Unknown AI_PROVIDER`** — el valor tiene que ser `gemini`, `claude` u `openai`
3. **`CustomSkill ID verification failed!`** — `ALEXA_SKILL_ID` no coincide con el Skill ID de la skill
4. **`Task timed out after 3.00 seconds`** — falta subir el timeout de la función a 10 segundos (Paso 3.4)
5. **`Cannot find module`** — el handler no es `src/lambda.handler` o el zip se armó a mano sin `node_modules`

### Alexa dice "Tuve un problema para responder" o "Me estoy tardando demasiado"

La skill funcionó pero la llamada al modelo falló. En los logs aparece una línea `Chat turn failed after ... ms:` con el motivo:

1. **`ChatTimeoutError`** — el modelo tardó más que `LLM_TIMEOUT_MS` (6000 ms por defecto). Alexa corta a los 8 segundos aproximadamente, así que no conviene subirlo por encima de 7000. Si pasa seguido, usá un modelo más rápido
2. **Error 401 o de autenticación** — la API key es inválida o fue revocada
3. **Error 429** — límite de uso. En la capa gratuita de Gemini son los límites por minuto o por día (se ven en https://aistudio.google.com/rate-limit); en Claude y OpenAI también puede ser falta de crédito
4. **Error 404 o de modelo** — el valor de `AI_MODEL` no existe para ese proveedor
5. **`EmptyReplyError`** — el modelo devolvió una respuesta vacía
6. **`Gemini blocked the prompt`** o **`Gemini stopped without a usable reply (finishReason: ...)`** — los filtros de seguridad de Gemini bloquearon la pregunta o la respuesta
7. **`finishReason: MAX_TOKENS`** — el modelo gastó todo el presupuesto de salida sin escribir texto

### El servidor local no arranca

1. `Cannot start: GEMINI_API_KEY is required when AI_PROVIDER=gemini` — falta la API key en el `.env`
2. Verificar que se hizo `npm ci`

---

## Personalización

### Cambiar de proveedor o de modelo

En las variables de entorno de la función Lambda (o en el `.env` local):

- `AI_PROVIDER`: `gemini` (por defecto, con capa gratuita), `claude` u `openai` (pagos)
- `AI_MODEL`: opcional. Por defecto `gemini-3.5-flash-lite` para Gemini, `claude-haiku-5-5` para Claude y `gpt-5.4-mini` para OpenAI, modelos rápidos pensados para responder dentro del límite de tiempo de Alexa. Un modelo más grande responde mejor pero más lento

### Cambiar la personalidad del asistente

Definir la variable `SYSTEM_PROMPT`. Ejemplo para un asistente de cocina:

```env
SYSTEM_PROMPT=Sos un chef argentino experto. Respondé preguntas sobre cocina y recetas en español rioplatense hablado, de forma breve y práctica, sin markdown ni listas.
```

Conviene mantener la indicación de responder en español hablado y sin markdown, porque la respuesta se lee en voz alta.

### Cambiar cuánta conversación recuerda

`MAX_HISTORY_TURNS` (10 por defecto) es la cantidad de turnos que se mantienen durante la sesión. El historial se pierde cuando se cierra la skill.

### Cambiar el nombre de invocación

1. Ir a **Build → Invocation** en la Developer Console
2. Cambiar el nombre (mínimo 2 palabras, sin marcas registradas)
3. Hacer Build

### Agregar más utterances

Para invocar la skill en una sola frase con otras formas de preguntar, agregá carrier phrases en `alexa-config/interaction-model-es-MX.json` con el formato `frase {query}`, pegá el JSON en el JSON Editor y hacé Build. Dentro de la conversación no hace falta: la skill recibe cualquier frase.

### Actualizar el código

```bash
git pull
npm ci
npm run package:lambda
```

Y subir de nuevo `dist/ai-chat-skill-lambda.zip` en la pestaña **Code** de la función.
