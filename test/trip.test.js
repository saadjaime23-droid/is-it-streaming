// Real servers, in this computer: one that streams, one that keeps everything, one that hangs up, one with HTTP/2.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import http2 from 'node:http2';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { investigate } from '../src/index.js';
import { proxyFor } from '../src/request.js';
import { serve } from '../src/serve.js';
import { CERT, KEY } from './certificate.js';

const command = promisify(execFile), BIN = fileURLToPath(new URL('../bin/is-it-streaming.js', import.meta.url));
let app, proxy, good, through;
before(async () => {
  app = await serve({ port: 0, pace: 25 });
  good = `http://localhost:${app.address().port}`;
  // Somebody in between who keeps everything until the end, or hangs up after a while.
  proxy = http.createServer((req, res) => {
    if (req.url === '/moved') { res.writeHead(307, { location: '/x' }).end(); return; }
    http.get(`${good}${req.url === '/cut' ? '/quiet?seconds=30' : '/plain'}`, (from) => {
      if (req.url === '/cut') { res.writeHead(200, from.headers); from.pipe(res); setTimeout(() => { res.destroy(); from.destroy(); }, 700); return; }
      const all = [];
      from.on('data', (bytes) => all.push(bytes)).on('end', () => { res.writeHead(200, { ...from.headers, server: 'nginx' }); res.end(Buffer.concat(all)); });
    });
  });
  await new Promise((done) => proxy.listen(0, done));
  through = `http://localhost:${proxy.address().port}`;
});
after(() => { app.close(); proxy.close(); app.closeAllConnections(); proxy.closeAllConnections(); });

test('one that streams', async () => {
  const { verdict, runs: [{ body, about }] } = await investigate({ url: good, method: 'GET', headers: {}, body: null });
  assert.equal(verdict, 'streams');
  assert.equal(body.family, 'OpenAI Chat Completions');
  assert.ok(about.firstWord < 500 && about.pace > 5, JSON.stringify(about.pace));
});

test('one that keeps everything, compared with the app, after a redirect', async () => {
  const found = await investigate({ url: `${through}/moved`, method: 'POST', headers: {}, body: '{}' }, { direct: good });
  assert.equal(found.verdict, 'once');
  assert.deepEqual([found.blame.what, found.blame.sure, found.blame.who[0].key], ['path', true, 'nginx']);
});

test('the compression that keeps everything', async () => {
  const found = await investigate({ url: `${good}/gzip`, method: 'GET', headers: {}, body: null });
  assert.deepEqual([found.verdict, found.blame.what, found.runs.length], ['once', 'squeeze', 2]);
});

test('one that hangs up', async () => {
  const { verdict, runs: [{ about }] } = await investigate({ url: `${through}/cut`, method: 'GET', headers: {}, body: null });
  assert.equal(verdict, 'cut');
  assert.ok(about.tail > 400 && about.total < 5000);
});

test('HTTP/2, with a certificate of our own', async () => {
  const server = http2.createSecureServer({ key: KEY, cert: CERT });
  server.on('stream', (stream, headers) => {
    let body = '', i = 0;
    stream.on('data', (bytes) => { body += bytes; }).on('end', () => {
      stream.respond({ ':status': 200, 'content-type': 'text/event-stream' });
      const timer = setInterval(() => { stream.write(`data: ${JSON.stringify({ text: `${headers[':method']}${headers['x-key']}${body}` })}\n\n`); if (++i === 25) { clearInterval(timer); stream.end(); } }, 25);
    });
  });
  await new Promise((done) => server.listen(0, done));
  const url = `https://localhost:${server.address().port}/chat`, request = { url, method: 'POST', headers: { 'X-Key': '7', Host: 'localhost', Connection: 'close' }, body: '!' };
  await assert.rejects(investigate(request), /self.signed/i);
  const { verdict, runs: [{ result, body }] } = await investigate({ ...request, insecure: true });
  assert.deepEqual([verdict, result.version, body.events[0].words], ['streams', '2', 'POST7!']);
  server.close();
});

test('the command and its exit code', async () => {
  const env = { ...process.env, NO_COLOR: '1' };
  const yes = await command(process.execPath, [BIN, good], { env });
  assert.match(yes.stdout, /✓ Yes\. It arrives little by little/);
  const no = await command(process.execPath, [BIN, 'curl', `${through}/x`, '--json-report', '--once', '-d', '{}'], { env }).catch((error) => error);
  assert.equal(no.code, 1);
  assert.equal(JSON.parse(no.stdout).runs.length, 1);
  const nobody = await command(process.execPath, [BIN, 'http://localhost:1/'], { env }).catch((error) => error);
  assert.equal(nobody.code, 2);
  assert.match(nobody.stderr, /Nobody answers there/);
  assert.match((await command(process.execPath, [BIN, '--help'], { env })).stdout, /Exit code/);
});

test('the proxy that the environment asks for', () => {
  const env = { HTTPS_PROXY: 'http://proxy:3128', no_proxy: '.inside.net,exact.com' }, of = (url) => proxyFor(new URL(url), env)?.host ?? null;
  assert.equal(of('https://api.example.com'), 'proxy:3128');
  assert.equal(of('https://a.inside.net'), null);
  assert.equal(of('https://exact.com'), null);
  assert.equal(of('https://localhost'), null);
  assert.equal(of('http://api.example.com'), null);
});
