# Guía Completa de Instalación - AI Chat Skill para Alexa

Guía paso a paso para instalar y configurar desde cero una Alexa Skill de chat conversacional con inteligencia artificial (Google Gemini). Pensada para que cualquier persona pueda seguirla sin conocimiento previo del código.

## Arquitectura

```
Usuario habla → Alexa → Amazon Cloud → HTTPS POST →
  tu-dominio.duckdns.org/alexa-chat → Nginx (SSL/443) →
  localhost:3000/alexa → Node.js (Express + ask-sdk) →
  Google Gemini API → respuesta de vuelta a Alexa → parlante
```

## Cuentas Necesarias (Paso 0)

Antes de empezar, vas a necesitar crear cuentas en estos servicios. Todos son gratuitos.

### 1. Amazon Developer Account

- Ir a: https://developer.amazon.com
- Registrarse con la misma cuenta de Amazon que usa tu dispositivo Alexa
- Es gratis, solo necesitas aceptar los términos de desarrollador
- Esta cuenta te da acceso a la Alexa Developer Console donde vas a crear la skill

### 2. Google AI Studio (API Key de Gemini)

- Ir a: https://aistudio.google.com/apikey
- Iniciar sesión con tu cuenta de Google
- Hacer clic en "Create API Key"
- Copiar la key y guardarla en un lugar seguro
- El tier gratuito permite 15 requests por minuto, suficiente para uso personal

### 3. DuckDNS (Dominio gratuito con DNS dinámico)

- Ir a: https://www.duckdns.org
- Iniciar sesión con tu cuenta de Google/GitHub/etc.
- Crear un subdominio (ej: `mi-servidor.duckdns.org`)
- Apuntar el subdominio a la IP pública de tu servidor
- Guardar el token de DuckDNS para actualización automática

### 4. DigitalOcean (o cualquier VPS con IP pública)

- Ir a: https://www.digitalocean.com
- Crear un Droplet (el más barato de ~$4/mes con Ubuntu 22.04 alcanza)
- Anotar la IP pública del servidor
- Acceder por SSH: `ssh root@TU_IP`

> **Nota**: Puede ser cualquier servidor con IP pública, no tiene que ser DigitalOcean. Lo importante es que tenga Ubuntu/Debian, acceso root y los puertos 80 y 443 abiertos.

---

## Paso 1: Preparar el Servidor (SSH)

Conectarse al servidor por SSH:

```bash
ssh root@TU_IP_PUBLICA
```

### 1.1 Actualizar el sistema

```bash
apt update && apt upgrade -y
```

### 1.2 Instalar Node.js (v18 o superior)

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
```

Verificar:

```bash
node --version   # debería mostrar v22.x.x o similar
npm --version    # debería mostrar 10.x.x o similar
```

### 1.3 Instalar Nginx

```bash
apt install -y nginx
systemctl enable nginx
systemctl start nginx
```

### 1.4 Instalar Certbot (para SSL gratuito con Let's Encrypt)

```bash
apt install -y certbot python3-certbot-nginx
```

### 1.5 Instalar PM2 (gestor de procesos Node.js)

```bash
npm install -g pm2
```

---

## Paso 2: Configurar DuckDNS

### 2.1 Apuntar el dominio a tu servidor

Ir a https://www.duckdns.org y actualizar tu subdominio con la IP pública del servidor.

### 2.2 (Opcional) Configurar actualización automática

Crear un script de actualización:

```bash
mkdir -p /opt/duckdns
cat > /opt/duckdns/duck.sh << 'EOF'
#!/bin/bash
echo url="https://www.duckdns.org/update?domains=TU_SUBDOMINIO&token=TU_TOKEN_DUCKDNS&ip=" | curl -k -o /opt/duckdns/duck.log -K -
EOF
chmod +x /opt/duckdns/duck.sh
```

Agregar al cron para que se actualice cada 5 minutos:

```bash
crontab -e
# Agregar esta línea:
*/5 * * * * /opt/duckdns/duck.sh >/dev/null 2>&1
```

Reemplazar `TU_SUBDOMINIO` con tu subdominio (sin `.duckdns.org`) y `TU_TOKEN_DUCKDNS` con tu token.

---

## Paso 3: Clonar e Instalar el Proyecto

### 3.1 Clonar el repositorio

```bash
cd /opt
git clone https://github.com/TU_USUARIO/ai-chat-skill.git
cd ai-chat-skill
```

> Si no tenés el repo en GitHub, podés copiar los archivos manualmente con `scp` desde tu máquina local:
> ```bash
> scp -r ./ai-chat-skill root@TU_IP:/opt/ai-chat-skill
> ```

### 3.2 Instalar dependencias

```bash
cd /opt/ai-chat-skill
npm install
```

Esto va a instalar:
- `ask-sdk-core` — SDK de Alexa para Node.js
- `ask-sdk-express-adapter` — Adaptador para usar Alexa con Express
- `express` — Servidor web
- `@google/generative-ai` — SDK de Google Gemini
- `dotenv` — Para leer variables de entorno del archivo `.env`

### 3.3 Configurar las variables de entorno

```bash
cp .env.example .env
nano .env
```

Editar el archivo `.env` con tus valores:

```env
# Tu API Key de Google Gemini (obligatorio)
GEMINI_API_KEY=tu-api-key-de-gemini-aqui

# Puerto del servidor (no cambiar a menos que sepas lo que hacés)
PORT=3000

# Modelo de Gemini a usar
GEMINI_MODEL=gemini-2.5-flash

# Cantidad de turnos de conversación a recordar
MAX_HISTORY_TURNS=10

# Prompt del sistema - personalidad del asistente
# Podés cambiar esto para darle otra personalidad
SYSTEM_PROMPT=Sos un asistente de voz amigable que habla en español rioplatense. Respondé de forma natural y breve, como si estuvieras charlando. Limitá tus respuestas a 2-3 oraciones a menos que te pidan más detalle.
```

---

## Paso 4: Configurar Nginx como Reverse Proxy con SSL

### 4.1 Crear la configuración de Nginx

```bash
nano /etc/nginx/sites-available/alexa-chat
```

Pegar este contenido (reemplazar `TU_SUBDOMINIO` por tu dominio DuckDNS completo):

```nginx
server {
    server_name TU_SUBDOMINIO.duckdns.org;

    # AI Chat Skill (Alexa endpoint)
    location /alexa-chat {
        proxy_pass http://127.0.0.1:3000/alexa;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
        proxy_connect_timeout 10s;
    }

    # Health check (opcional, para monitorear)
    location /health {
        proxy_pass http://127.0.0.1:3000/health;
        proxy_set_header Host $host;
    }

    listen 80;
}
```

### 4.2 Habilitar el sitio

```bash
ln -s /etc/nginx/sites-available/alexa-chat /etc/nginx/sites-enabled/
nginx -t          # verificar que no haya errores de sintaxis
systemctl reload nginx
```

### 4.3 Obtener certificado SSL con Certbot

Alexa **requiere HTTPS**. Sin SSL la skill no va a funcionar.

```bash
certbot --nginx -d TU_SUBDOMINIO.duckdns.org
```

Certbot va a:
1. Verificar que el dominio apunta a tu servidor
2. Obtener un certificado SSL gratuito de Let's Encrypt
3. Modificar automáticamente la config de Nginx para usar HTTPS
4. Configurar renovación automática

Verificar que funciona:

```bash
curl https://TU_SUBDOMINIO.duckdns.org/health
# Debería responder: {"status":"ok","service":"ai-chat-skill",...}
```

---

## Paso 5: Iniciar la Aplicación con PM2

### 5.1 Iniciar el servidor

```bash
cd /opt/ai-chat-skill
pm2 start src/index.js --name ai-chat-skill
```

### 5.2 Verificar que está corriendo

```bash
pm2 status
```

Deberías ver algo como:

```
│ id │ name            │ mode │ status │ cpu │ mem    │
│ 0  │ ai-chat-skill   │ fork │ online │ 0%  │ 30mb   │
```

### 5.3 Configurar inicio automático al reiniciar el servidor

```bash
pm2 save
pm2 startup
```

Esto hace que PM2 inicie automáticamente la skill cuando se reinicia el servidor.

### 5.4 Comandos útiles de PM2

```bash
pm2 logs ai-chat-skill          # ver logs en tiempo real
pm2 logs ai-chat-skill --lines 50  # ver últimas 50 líneas
pm2 restart ai-chat-skill       # reiniciar la app
pm2 stop ai-chat-skill          # detener la app
pm2 flush ai-chat-skill         # limpiar logs
```

---

## Paso 6: Crear la Skill en Alexa Developer Console

### 6.1 Crear una nueva skill

1. Ir a: https://developer.amazon.com/alexa/console/ask
2. Click en **"Create Skill"**
3. Configurar:
   - **Skill name**: `chat inteligente` (o el nombre que quieras)
   - **Primary locale**: `Spanish (MX)` — es-MX
   - **Choose a type of experience**: Other
   - **Choose a model**: Custom
   - **Hosting services**: Provision your own (vamos a usar nuestro servidor)
4. Click en **"Create Skill"**

### 6.2 Configurar el Invocation Name

1. En el menú lateral ir a **Build → Invocation**
2. Poner el nombre de invocación: `chat inteligente`
   - Este es el nombre que decís para abrir la skill: "Alexa, abre **chat inteligente**"
   - Debe tener al menos 2 palabras
   - No usar marcas registradas

### 6.3 Configurar el Interaction Model (JSON Editor)

1. En el menú lateral ir a **Build → JSON Editor**
2. Borrar todo el contenido y pegar el modelo de interacción del archivo `alexa-config/interaction-model-es-MX.json` del repositorio

> **IMPORTANTE**: El archivo del repo tiene una versión básica. Para que funcione correctamente en dispositivos físicos necesitás agregar el **dialog model** y más utterances. Podés usar el modelo completo que está más abajo en esta guía (sección "Modelo de Interacción Completo").

3. Click en **"Save"**
4. Click en **"Build Skill"** y esperar a que termine (puede tardar 1-2 minutos)

### 6.4 Configurar el Endpoint

1. En el menú lateral ir a **Build → Endpoint**
2. Seleccionar **"HTTPS"**
3. En **Default Region** poner: `https://TU_SUBDOMINIO.duckdns.org/alexa-chat`
4. En **Select SSL certificate type** elegir: **"My development endpoint has a certificate from a trusted certificate authority"**
   - Esto es correcto porque usamos Let's Encrypt que es una CA reconocida
5. Click en **"Save Endpoints"**

### 6.5 Build final

1. Ir a **Build** y asegurarte de que todo esté en verde
2. Click en **"Build Skill"** una última vez

---

## Paso 7: Probar la Skill

### 7.1 Probar en el Simulador

1. Ir a la pestaña **"Test"** en la Developer Console
2. Cambiar el dropdown de "Off" a **"Development"**
3. Escribir: `abre chat inteligente`
4. Debería responder con el saludo
5. Luego escribir: `pregunta qué es la inteligencia artificial`
6. Debería responder con información sobre IA

### 7.2 Probar en el Dispositivo Físico

1. Tu dispositivo Alexa debe estar registrado con la **misma cuenta de Amazon** que usaste para crear la skill
2. Decir: **"Alexa, abre chat inteligente"**
3. Esperar el saludo
4. Luego preguntar normalmente: **"¿Cuál es el planeta más grande del sistema solar?"**

### 7.3 Verificar en los logs del servidor

En otra terminal SSH:

```bash
pm2 logs ai-chat-skill --lines 0
```

Deberías ver entradas como:

```
>>> INCOMING type=LaunchRequest intent=N/A slots={}
>>> HANDLER: LaunchRequest
>>> INCOMING type=IntentRequest intent=CatchAllIntent slots={"query":{"name":"query","value":"cuál es el planeta más grande",...}}
>>> HANDLER: CatchAllIntent
GPT replied: "Júpiter es el planeta más grande..."
>>> RESPONSE shouldEndSession: false
```

---

## Modelo de Interacción Completo

Este es el JSON completo que debe ir en el **JSON Editor** de la Alexa Developer Console. Incluye el dialog model y todas las utterances necesarias para que funcione correctamente en dispositivos físicos.

```json
{
  "interactionModel": {
    "languageModel": {
      "invocationName": "chat inteligente",
      "intents": [
        {
          "name": "CatchAllIntent",
          "slots": [
            {
              "name": "query",
              "type": "AMAZON.SearchQuery"
            }
          ],
          "samples": [
            "{query}",
            "pregunta {query}",
            "preguntale {query}",
            "dime {query}",
            "decime {query}",
            "contame {query}",
            "quiero saber {query}",
            "quiero saber sobre {query}",
            "necesito saber {query}",
            "me gustaria saber {query}",
            "explica {query}",
            "explicame {query}",
            "responde {query}",
            "respondeme {query}",
            "consulta {query}",
            "busca {query}",
            "busca informacion sobre {query}",
            "investiga {query}",
            "averigua {query}",
            "me podes decir {query}",
            "me podrias decir {query}",
            "podrias decirme {query}",
            "me podes explicar {query}",
            "que es {query}",
            "que son {query}",
            "que significa {query}",
            "como funciona {query}",
            "como se hace {query}",
            "donde esta {query}",
            "donde queda {query}",
            "cuando fue {query}",
            "cuando es {query}",
            "quien es {query}",
            "quien fue {query}",
            "quienes son {query}",
            "por que {query}",
            "para que sirve {query}",
            "para que es {query}",
            "cual es {query}",
            "cual {query}",
            "cuales son {query}",
            "cuanto {query}",
            "cuantos {query}",
            "cuantas {query}",
            "cuanto cuesta {query}",
            "cuanto mide {query}",
            "cuanto pesa {query}",
            "cuanto tarda {query}",
            "cuanto dura {query}",
            "cuando {query}",
            "donde {query}",
            "como {query}",
            "dame informacion sobre {query}",
            "dame informacion de {query}",
            "dame datos sobre {query}",
            "hablame de {query}",
            "hablame sobre {query}",
            "contame sobre {query}",
            "contame de {query}",
            "que opinas de {query}",
            "que opinas sobre {query}",
            "que pensas de {query}",
            "que pensas sobre {query}",
            "sabes {query}",
            "sabes algo de {query}",
            "sabes algo sobre {query}",
            "sabes que es {query}",
            "conoces {query}",
            "tenes idea de {query}",
            "que onda con {query}",
            "che {query}",
            "y {query}",
            "a ver {query}",
            "dale {query}",
            "bueno {query}",
            "ok {query}",
            "entonces {query}",
            "ahora {query}",
            "otra cosa {query}",
            "tambien {query}",
            "y tambien {query}",
            "una pregunta {query}",
            "tengo una pregunta {query}",
            "otra pregunta {query}",
            "y sobre {query}",
            "quiero preguntar {query}",
            "te pregunto {query}",
            "te consulto {query}",
            "necesito que me digas {query}",
            "me interesa saber {query}",
            "me interesa {query}",
            "estoy buscando {query}",
            "quiero saber mas sobre {query}",
            "podes buscar {query}",
            "como puedo {query}",
            "que hay de {query}",
            "que hay sobre {query}",
            "que onda {query}",
            "que me podes decir de {query}",
            "que me podes contar de {query}",
            "hace cuanto {query}",
            "desde cuando {query}",
            "hasta cuando {query}",
            "en que consiste {query}"
          ]
        },
        {
          "name": "AMAZON.HelpIntent",
          "samples": []
        },
        {
          "name": "AMAZON.StopIntent",
          "samples": []
        },
        {
          "name": "AMAZON.CancelIntent",
          "samples": []
        },
        {
          "name": "AMAZON.FallbackIntent",
          "samples": []
        }
      ]
    },
    "dialog": {
      "intents": [
        {
          "name": "CatchAllIntent",
          "confirmationRequired": false,
          "prompts": {},
          "slots": [
            {
              "name": "query",
              "type": "AMAZON.SearchQuery",
              "confirmationRequired": false,
              "elicitationRequired": true,
              "prompts": {
                "elicitation": "Elicit.Slot.query"
              }
            }
          ]
        }
      ],
      "delegationStrategy": "SKILL_RESPONSE"
    },
    "prompts": [
      {
        "id": "Elicit.Slot.query",
        "variations": [
          {
            "type": "PlainText",
            "value": "Contame, qué querés saber?"
          },
          {
            "type": "PlainText",
            "value": "Dale, preguntame lo que quieras."
          }
        ]
      }
    ]
  }
}
```

### Por qué es importante el Dialog Model

Sin el dialog model y la propiedad `delegationStrategy: "SKILL_RESPONSE"`, Alexa intercepta preguntas de conocimiento general (como "cuál es el planeta más grande") y las responde ella misma en vez de enviarlas a tu skill. El dialog model le dice a Alexa que **siempre** envíe las respuestas del usuario a tu servidor.

Sin el `elicitationRequired: true`, cuando Alexa no puede matchear el slot `query`, simplemente descarta la pregunta. Con este flag, Alexa le pide al usuario que repita la pregunta.

---

## Estructura del Proyecto

```
ai-chat-skill/
├── .env.example          # Template de variables de entorno
├── .gitignore            # Ignora node_modules, .env y logs
├── package.json          # Dependencias y scripts
├── SETUP.md              # Esta guía
├── alexa-config/
│   └── interaction-model-es-MX.json   # Modelo de interacción base
└── src/
    ├── index.js          # Servidor Express + handlers de Alexa
    └── openai.js         # Integración con Google Gemini API
```

---

## Solución de Problemas

### La skill se abre pero no responde a preguntas (en dispositivo físico)

Este es el problema más común. Causas posibles:

1. **Falta el dialog model** en el interaction model — Asegurate de usar el JSON completo de esta guía que incluye la sección `dialog` y `prompts`
2. **Faltan utterances** — Si el usuario dice algo que no matchea ningún carrier phrase, Alexa lo responde ella misma. Agregá más variantes al modelo
3. **No se hizo Build** después de cambiar el modelo — Cada vez que modificás el JSON Editor tenés que hacer click en "Build Skill"

### Error "There was a problem with the requested skill's response"

1. Revisar logs: `pm2 logs ai-chat-skill`
2. Verificar que el SSL está funcionando: `curl https://TU_DOMINIO/health`
3. Verificar que el endpoint está bien configurado en la Developer Console

### El servidor no arranca

1. Verificar que el `.env` tiene la GEMINI_API_KEY configurada
2. Verificar que se hizo `npm install`
3. Verificar el puerto: `pm2 logs ai-chat-skill` — buscar "running on port 3000"
4. Verificar que Nginx está corriendo: `systemctl status nginx`

### Las respuestas tardan mucho o dan timeout

1. Verificar la API key de Gemini: puede estar excediendo el rate limit (15 RPM en free tier)
2. El timeout por defecto es de 7 segundos — si Gemini tarda más, Alexa corta la sesión
3. Verificar la conexión a internet del servidor

### Cómo ver los logs en tiempo real

```bash
# Limpiar logs viejos y empezar a monitorear
pm2 flush ai-chat-skill && pm2 logs ai-chat-skill --lines 0
```

Cada request de Alexa genera entradas como:

```
>>> INCOMING type=IntentRequest intent=CatchAllIntent slots={...}
>>> HANDLER: CatchAllIntent
User said: "cuál es el planeta más grande del sistema solar"
GPT replied: "Júpiter es el más grande..."
>>> RESPONSE shouldEndSession: false
```

### Renovar el certificado SSL

Certbot configura renovación automática. Para forzar renovación:

```bash
certbot renew
systemctl reload nginx
```

---

## Personalización

### Cambiar el nombre de invocación

1. Ir a **Build → Invocation** en la Developer Console
2. Cambiar el nombre (mínimo 2 palabras, sin marcas registradas)
3. Hacer Build

### Cambiar la personalidad del asistente

Editar la variable `SYSTEM_PROMPT` en el archivo `.env`:

```bash
nano /opt/ai-chat-skill/.env
```

Ejemplo para un asistente de cocina:

```env
SYSTEM_PROMPT=Sos un chef argentino experto. Respondé preguntas sobre cocina y recetas en español rioplatense. Sé breve y práctico.
```

Después reiniciar:

```bash
pm2 restart ai-chat-skill
```

### Cambiar el modelo de IA

Editar `GEMINI_MODEL` en `.env`. Opciones:
- `gemini-2.5-flash` — Rápido y económico (recomendado)
- `gemini-2.0-flash` — Versión anterior, también rápida
- `gemini-1.5-pro` — Más potente pero más lento

### Agregar más utterances

Si encontrás que Alexa no entiende cierta forma de preguntar, agregá más carrier phrases en el JSON Editor de la Developer Console. El formato es siempre: `frase {query}` donde `{query}` es lo que dice el usuario. Después hacé Build.
