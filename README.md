<div align="center">

# is-it-streaming

**Why does my AI's answer arrive all at once?**

At home the words appear one by one. In production there is a long silence, and then everything. This measures when each piece arrives, finds out who is keeping them, and tells you what to write to fix it.

[**See how it happens**](https://saadjaime23-droid.github.io/is-it-streaming/) · [Español](README.es.md)

![Words travel through pipes from the model to the browser. nginx keeps them all in its box and lets them go together. With the header X-Accel-Buffering: no, they pass one by one](docs/demo.gif)

</div>

```sh
npx github:saadjaime23-droid/is-it-streaming https://my.app/api/chat --json '{"message": "Tell me a story"}'
```

It takes the same options as curl. Or paste what your browser gives in **Network > Copy > Copy as cURL**:

```sh
npx github:saadjaime23-droid/is-it-streaming curl 'https://my.app/api/chat' -H 'cookie: …' --data-raw '…'
```

You need Node.js 20 or newer. It installs nothing else, and your keys go only to the address that you write.

![The answer: it arrives all at once, after 4.2 seconds. The app streams when it is asked directly, so something on the way holds it. It goes through nginx, and these are the lines to write](docs/report.svg)

## How it finds out

**It looks at the clock.** It asks as a browser would, compression included, and writes down when each piece can be read. Dots are silence, bars are words.

**If the words arrive together, it asks again without compression.** If they now arrive one by one, the compression was holding them. If the answer was not compressed, it tries with `Accept: text/event-stream`. That is at most one more request; with `--once` there is only one.

**With `--direct` it also asks the app itself**, without anybody in between, and compares:

```sh
npx github:saadjaime23-droid/is-it-streaming https://my.app/api/chat --direct http://localhost:3000
```

**Then it reads the headers** that each one leaves on the way: nginx, Cloudflare, API Gateway, Kong, Envoy, Next.js, Express, FastAPI… and shows what to change in the ones that you have. [All of them are here](https://saadjaime23-droid.github.io/is-it-streaming/#nginx).

## What else it sees

| | |
|---|---|
| **Somebody hangs up in the middle** | After how long, whether it was silent, and who has that limit by default: 60 s in nginx and AWS load balancers, 125 s in Cloudflare, 30 s in CloudFront, 29 s in API Gateway |
| **Events cut in two** | A piece of the network is not an event. Code that does `JSON.parse` on each piece works at home and breaks in production |
| **Big pieces, always of 4 or 8 KB** | Somebody sends when their buffer is full |
| **The last event without its empty line** | The browser throws it away |
| **An answer that is not a stream** | `"stream": true` is missing, or the app waits for the whole answer |
| **How long the first word takes** | And how many pieces of text per second come after it |

It knows the events of OpenAI, Anthropic, Gemini, Ollama and the Vercel AI SDK. With any other stream (Server-Sent Events, lines of JSON, plain text) it does the same, without the words.

## The cure that works for almost everybody

If your app sends these three headers, most of what is in between leaves the answer alone:

```
Content-Type: text/event-stream
Cache-Control: no-cache, no-transform
X-Accel-Buffering: no
```

## Is it my app or my proxy?

Turn your app off and put this one in its place:

```sh
npx github:saadjaime23-droid/is-it-streaming serve --port 3000
```

It is known to stream well. Then ask your public address: if it still arrives all at once, your proxy is to blame.

| Address | What it does |
|---|---|
| `/` | Sends the three headers |
| `/plain` | Only sends `Content-Type: text/event-stream`, as most apps do |
| `/text` | Plain text, without any help |
| `/quiet?seconds=70` | A word, a silence and another word, to find out who hangs up |

## In your tests

The exit code is 0 if it streams, 1 if it does not, and 2 if nobody can tell. So this breaks the build on the day when somebody adds a middleware that keeps the words:

```yaml
- run: npx github:saadjaime23-droid/is-it-streaming http://localhost:3000/api/chat --json '{"message":"Count to 50"}'
```

`--json-report` prints everything: when each piece came, how big it was, and what it thinks of it.

## What it does not see

- What happens after the words arrive. If they arrive one by one and the screen shows them together, look in your code: an `await response.text()`, or a state that is only painted at the end.
- HTTP/3 and WebSockets.
- Proxies that leave no trace, such as Traefik with its usual settings. It says that something on the way holds the answer, but not who.
- If the answer is over in a third of a second, nobody can tell. Ask for something longer.

[Contribute](CONTRIBUTING.md) · [Changes](CHANGELOG.md) · MIT © Jaime Saad
