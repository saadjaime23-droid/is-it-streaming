<div align="center">

# is-it-streaming

**¿Por qué la respuesta de la IA llega de golpe?**

En tu computadora las palabras aparecen una por una. En producción hay un silencio largo, y luego todo junto. Esto mide cuándo llega cada pedazo, averigua quién los está guardando y te dice qué escribir para arreglarlo.

[**Mira cómo pasa**](https://saadjaime23-droid.github.io/is-it-streaming/es/) · [English](README.md)

![Las palabras viajan por tubos del modelo al navegador. nginx las guarda todas en su caja y las suelta juntas. Con el encabezado X-Accel-Buffering: no, pasan una por una](docs/demo.es.gif)

</div>

```sh
npx github:saadjaime23-droid/is-it-streaming https://mi.app/api/chat --json '{"message": "Cuéntame un cuento"}'
```

Acepta las mismas opciones que curl. O pega lo que da tu navegador en **Red > Copiar > Copiar como cURL**:

```sh
npx github:saadjaime23-droid/is-it-streaming curl 'https://mi.app/api/chat' -H 'cookie: …' --data-raw '…'
```

Necesitas Node.js 20 o más nuevo. No instala nada más, y tus claves solo van a la dirección que escribes. Habla en inglés.

![La respuesta: llega de golpe, después de 4.2 segundos. La app sí manda por pedazos cuando se le pregunta directo, así que alguien en el camino la detiene. Pasa por nginx, y estas son las líneas que hay que escribir](docs/report.svg)

## Cómo lo averigua

**Mira el reloj.** Pregunta como lo haría un navegador, compresión incluida, y apunta cuándo se puede leer cada pedazo. Los puntos son silencio, las barras son palabras.

**Si las palabras vienen juntas, pregunta otra vez sin compresión.** Si ahora llegan una por una, la compresión las estaba guardando. Si la respuesta no venía comprimida, prueba con `Accept: text/event-stream`. Es cuando mucho una pregunta más; con `--once` solo hay una.

**Con `--direct` también le pregunta a la app misma**, sin nadie en medio, y compara:

```sh
npx github:saadjaime23-droid/is-it-streaming https://mi.app/api/chat --direct http://localhost:3000
```

**Luego lee los encabezados** que cada quien deja en el camino: nginx, Cloudflare, API Gateway, Kong, Envoy, Next.js, Express, FastAPI… y enseña qué cambiar en los que tú tienes. [Aquí están todos](https://saadjaime23-droid.github.io/is-it-streaming/es/#nginx).

## Qué más ve

| | |
|---|---|
| **Alguien cuelga a la mitad** | Después de cuánto, si estaba en silencio, y quién tiene ese límite de fábrica: 60 s en nginx y en los balanceadores de AWS, 125 s en Cloudflare, 30 s en CloudFront, 29 s en API Gateway |
| **Eventos partidos en dos** | Un pedazo de la red no es un evento. El código que hace `JSON.parse` con cada pedazo funciona en casa y se rompe en producción |
| **Pedazos grandes, siempre de 4 u 8 KB** | Alguien manda cuando se llena su búfer |
| **El último evento sin su línea vacía** | El navegador lo tira |
| **Una respuesta que no viene por pedazos** | Falta `"stream": true`, o la app espera la respuesta completa |
| **Cuánto tarda la primera palabra** | Y cuántos pedazos de texto por segundo vienen después |

Conoce los eventos de OpenAI, Anthropic, Gemini, Ollama y el Vercel AI SDK. Con cualquier otro (Server-Sent Events, líneas de JSON, texto) hace lo mismo, sin las palabras.

## La cura que le sirve a casi todos

Si tu app manda estos tres encabezados, casi todo lo que está en medio deja la respuesta en paz:

```
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
X-Accel-Buffering: no
```

## ¿Es mi app o es mi proxy?

Apaga tu app y pon esta en su lugar:

```sh
npx github:saadjaime23-droid/is-it-streaming serve --port 3000
```

Se sabe que manda bien por pedazos. Pregúntale en tu dirección pública: si ahí llega de golpe, el culpable es tu proxy.

| Dirección | Qué hace |
|---|---|
| `/` | Manda los tres encabezados |
| `/plain` | Solo manda `Content-Type: text/event-stream`, como casi todas las apps |
| `/text` | Texto, sin ninguna ayuda |
| `/quiet?seconds=70` | Una palabra, un silencio y otra palabra, para saber quién cuelga |

## En tus pruebas

El código de salida es 0 si llega por pedazos, 1 si no, y 2 si no se puede saber. Así, esto marca error el día que alguien agregue un middleware que guarde las palabras:

```yaml
- run: npx github:saadjaime23-droid/is-it-streaming http://localhost:3000/api/chat --json '{"message":"Cuenta hasta 50"}'
```

`--json-report` imprime todo: cuándo llegó cada pedazo, de qué tamaño y qué opina.

## Lo que no ve

- Lo que pasa después de que llegan las palabras. Si vienen una por una y la pantalla las enseña juntas, busca en tu código: un `await response.text()`, o un estado que solo se pinta al final.
- HTTP/3 y WebSockets.
- Los proxies que no dejan rastro, como Traefik con su configuración de siempre. Dice que algo en el camino detiene la respuesta, pero no quién.
- Si la respuesta termina en un tercio de segundo, nadie puede saber. Pide algo más largo.

[Contribuir](CONTRIBUTING.md) · [Cambios](CHANGELOG.md) · MIT © Jaime Saad
