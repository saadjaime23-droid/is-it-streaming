#!/usr/bin/env node
import fs from 'node:fs';
import { curl } from '../src/curl.js';
import { investigate } from '../src/index.js';
import { json, seconds, strip, terminal } from '../src/report.js';
import { serve } from '../src/serve.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const HELP = `
  Why does my AI answer arrive all at once?

  is-it-streaming <url> [the same options as curl: -H, -d, -X, --json, -u, -k…]
  is-it-streaming curl <a command copied from the browser: Network > Copy > Copy as cURL>
  is-it-streaming serve [--port 4020]     An app that streams well, to put in the place of yours

  It measures when each piece arrives. If they come together, it asks again in another way
  to find out who holds them, and says how to fix it.

  --direct http://localhost:3000   Ask the app too, without anybody in between, and compare
  --once                           Only one request, although it does not stream
  --patience 180                   Seconds to wait for the answer
  --json-report                    Print everything as JSON
  --version  --help

  Examples
    is-it-streaming https://my.app/api/chat --json '{"message":"Tell me a story"}'
    is-it-streaming https://api.openai.com/v1/chat/completions -H "Authorization: Bearer $OPENAI_API_KEY" \\
      --json '{"model":"gpt-5","stream":true,"messages":[{"role":"user","content":"Tell me a story"}]}'

  Exit code: 0 it streams, 1 it does not, 2 nobody knows.
`;

const stop = (message) => { console.error(`\n  ${String(message).split('\n').join('\n  ')}\n`); process.exit(2); };
const words = process.argv.slice(2), own = { direct: null, once: false, patience: 180, report: false };
// Ours go out first, wherever they are. The rest is for curl.
const take = (name) => { const at = words.findIndex((word) => word === name || word.startsWith(`${name}=`)); if (at < 0) return null; const [word] = words.splice(at, 1); return word.includes('=') ? word.slice(name.length + 1) : words.splice(at, 1)[0] ?? ''; };
const flag = (...names) => names.some((name) => { const at = words.indexOf(name); if (at >= 0) words.splice(at, 1); return at >= 0; });

if (!words.length || (flag('--help') | (words.length === 1 && flag('-h')))) { console.log(HELP); process.exit(words.length || process.argv.length > 2 ? 0 : 2); }
if (flag('--version') || (words.length === 1 && flag('-V'))) { console.log(version); process.exit(0); }

if (words[0] === 'serve') {
  const port = Number(take('--port') ?? 4020);
  await serve({ port, onRequest: (req) => console.log(`  ${req.method} ${req.url}  ${req.headers['accept-encoding'] ? `accepts ${req.headers['accept-encoding']}` : ''}`) }).catch((error) => stop(error.code === 'EADDRINUSE' ? `The port ${port} is taken. Try --port ${port + 1}.` : error.message));
  console.log(`
  http://localhost:${port}/                   with the three headers that keep a stream alive
  http://localhost:${port}/plain              only with Content-Type: text/event-stream
  http://localhost:${port}/text               as text/plain
  http://localhost:${port}/quiet?seconds=70   a long silence in the middle

  Point your proxy here and ask it: is-it-streaming https://your.site/
`);
} else {
  own.direct = take('--direct'); own.patience = Number(take('--patience') ?? 180); own.once = flag('--once'); own.report = flag('--json-report');
  if (!(own.patience > 0)) stop('--patience needs a number of seconds.');
  if (own.direct && !/^https?:\/\//.test(own.direct)) own.direct = `http://${own.direct}`;
  if (words[0] === 'curl') words.shift();
  let request;
  try { request = curl(words); if (!request.url) stop('Which address? Try --help.'); new URL(request.url); if (own.direct) new URL(own.direct); } catch (error) { stop(error.code === 'ENOENT' ? `There is no file ${error.path}.` : error.code === 'ERR_INVALID_URL' ? `"${error.input ?? request?.url}" is not an address.` : error.message); }

  const live = process.stderr.isTTY && !own.report, color = process.stdout.isTTY ? !process.env.NO_COLOR : Boolean(process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0');
  let ticker = null, start = 0, pieces = [], label = '';
  // The line of time grows while the answer arrives.
  const draw = () => { const now = performance.now() - start; process.stderr.write(`\r\x1b[2K  ${label} ${strip(pieces, now, Math.max(20, Math.min(70, (process.stderr.columns ?? 80) - label.length - 14)))} ${seconds(now)}`); };
  const quiet = () => { clearInterval(ticker); if (live) process.stderr.write('\r\x1b[2K'); };
  try {
    const found = await investigate(request, {
      direct: own.direct, alone: own.once, patience: own.patience * 1000,
      onRun: (run) => { if (!live) return; clearInterval(ticker); label = run.label; pieces = []; start = performance.now(); ticker = setInterval(draw, 80); },
      onPiece: ({ at, bytes }) => pieces.push({ at, bytes }),
    });
    quiet();
    console.log(own.report ? json(found) : terminal(found, { color, width: process.stdout.columns ?? 96 }));
    process.exitCode = found.verdict === 'streams' ? 0 : ['once', 'lumps', 'json', 'cut'].includes(found.verdict) ? 1 : 2;
  } catch (error) {
    quiet();
    const why = { ENOTFOUND: 'There is no such address.', ECONNREFUSED: 'Nobody answers there. Is the server on?', ECONNRESET: 'The connection was closed without an answer.', DEPTH_ZERO_SELF_SIGNED_CERT: 'The certificate is not from an authority that this computer knows. If it is yours, add -k.', SELF_SIGNED_CERT_IN_CHAIN: 'The certificate is not from an authority that this computer knows. If it is yours, add -k.', CERT_HAS_EXPIRED: 'The certificate has expired. To go on, add -k.' }[error.code ?? error.errors?.[0]?.code];
    stop(`${why ?? error.message}\n${request.url}`);
  }
}
