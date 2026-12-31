import assert from 'node:assert/strict';
import { test } from 'node:test';
import { read } from '../src/body.js';
import { blame, notes } from '../src/index.js';
import { bufferSize, bursts, judge } from '../src/judge.js';
import { APPS, path, PEOPLE, trio } from '../src/path.js';
import { json, strip, terminal } from '../src/report.js';

const word = (text = 'word ') => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`, DONE = 'data: [DONE]\n\n';
/** An answer that somebody makes up: [[time, text], …]. */
const run = (list, { end = list.at(-1)[0] + 1, how = 'end', status = 200, headers = {}, headed = 5, key = 'first' } = {}) => {
  const result = { url: 'https://my.app/chat', status, how, headers: { 'content-type': 'text/event-stream', ...headers }, headed, connected: 1, end, version: '2', pieces: list.map(([at, text]) => ({ at, bytes: Buffer.from(text) })) };
  const body = read(result.pieces, result.headers['content-type']);
  return { key, label: key, result, clear: result.pieces, body, about: judge(result, body) };
};
const flowing = (n = 30, every = 50) => [...Array.from({ length: n }, (_, i) => [100 + i * every, word()]), [100 + n * every, DONE]];
const together = (at = 3000, n = 30) => [[at, word().repeat(n) + DONE]];

test('what each one is', () => {
  assert.equal(run(flowing()).about.verdict, 'streams');
  assert.equal(run(together()).about.verdict, 'once');
  // It said hello on time, and then it kept the rest.
  assert.equal(run([[100, word('')], [3000, word().repeat(40) + DONE]]).about.verdict, 'once');
  assert.equal(run([0, 1, 2, 3, 4].map((i) => [500 + i * 800, word().repeat(20)])).about.verdict, 'lumps');
  assert.equal(run(together(150)).about.verdict, 'short');
  assert.equal(run([[900, '{"choices":[]}']], { headers: { 'content-type': 'application/json' } }).about.verdict, 'json');
  assert.equal(run([[90, 'no']], { status: 401 }).about.verdict, 'refused');
  assert.equal(run(flowing(5), { how: 'cut', end: 60300 }).about.verdict, 'cut');
  // A fast model that sends several words at a time still streams.
  assert.equal(run(Array.from({ length: 12 }, (_, i) => [200 + i * 60, word().repeat(5)])).about.verdict, 'streams');
});

test('who gets tired before the first byte', () => {
  const tired = (status, seconds) => run([[seconds * 1000, 'Application error']], { status, headed: seconds * 1000 });
  assert.match(tired(503, 30.1).about.tired.who, /Heroku/); assert.match(tired(504, 60.2).about.tired.who, /nginx/); assert.match(tired(524, 125.3).about.tired.who, /Cloudflare/); assert.match(tired(504, 29.1).about.tired.who, /API Gateway/);
  assert.equal(tired(503, 2).about.tired, null); assert.equal(tired(500, 30.1).about.tired, null);
});

test('who hangs up after how long', () => {
  const quiet = (seconds) => run([[1000, word()]], { how: 'cut', end: 1000 + seconds * 1000 }).about.cut.clock?.who;
  assert.match(quiet(60.1), /nginx/);
  assert.match(quiet(125.4), /Cloudflare/);
  assert.match(quiet(30.2), /CloudFront/);
  // Thirty seconds of talking are not a silence of thirty seconds.
  assert.equal(run(flowing(480, 62), { how: 'cut', end: 30100 }).about.cut.clock, null);
  assert.equal(quiet(42), undefined);
  // It was talking until the end: what matters is the whole time, and not the silence.
  assert.match(run(flowing(480, 60), { how: 'cut', end: 29050 }).about.cut.clock.who, /API Gateway/);
  assert.equal(run(flowing().slice(0, -1)).about.cut.sure, false);
  assert.equal(run(flowing()).about.cut, null);
});

test('pieces as big as a buffer', () => {
  const sizes = (...list) => bufferSize(list.map((bytes) => ({ bytes })));
  assert.equal(sizes(4096, 4096, 8192, 4096, 700), 4096);
  assert.equal(sizes(8190, 8192, 16384, 12), 8192);
  assert.equal(sizes(120, 95, 130, 88), null);
  assert.equal(bursts([{ at: 1, bytes: 'ab' }, { at: 5, bytes: 'c' }, { at: 90, bytes: 'd' }]).length, 2);
});

test('the blame', () => {
  const none = { people: [], app: null }, nginx = PEOPLE.find(({ key }) => key === 'nginx'), express = APPS.find(({ key }) => key === 'express');
  assert.equal(blame({ runs: [run(flowing())], ...none }), null);
  const squeeze = blame({ runs: [run(together(), { headers: { 'content-encoding': 'gzip' } }), run(flowing(), { key: 'plain' })], people: [], app: express });
  assert.deepEqual([squeeze.what, squeeze.sure, squeeze.who[0].key], ['squeeze', true, 'express']);
  const path_ = blame({ runs: [run(together()), run(flowing(), { key: 'direct' })], people: [nginx], app: null });
  assert.deepEqual([path_.what, path_.sure, path_.who[0].key], ['path', true, 'nginx']);
  assert.equal(blame({ runs: [run(together()), run(together(), { key: 'direct' })], people: [nginx], app: express }).what, 'app');
  assert.equal(blame({ runs: [run(together(), { headers: { 'content-length': '900' } })], ...none }).what, 'whole');
  assert.equal(blame({ runs: [run(together())], people: [nginx], app: null }).sure, false);
  const size = word().repeat(100).slice(0, 4096);
  assert.equal(blame({ runs: [run([0, 1, 2, 3, 4].map((i) => [500 + i * 800, size]))], ...none }).what, 'buffer');
});

test('who is in between, by what they leave in the headers', () => {
  const keys = (headers, url = 'https://my.app/') => { const { people, app } = path(headers, url); return [...people, app].filter(Boolean).map(({ key }) => key).join(' '); };
  assert.equal(keys({ server: 'nginx/1.27', 'x-powered-by': 'Express' }), 'nginx express');
  assert.equal(keys({ server: 'cloudflare', 'cf-ray': '1-MEX', 'x-powered-by': 'Next.js' }), 'cloudflare next');
  assert.equal(keys({ 'x-amz-apigw-id': 'x' }), 'apigw');
  assert.equal(keys({ server: 'cloudflare' }, 'https://a-b.trycloudflare.com/'), 'quick cloudflare');
  assert.equal(keys({ server: 'uvicorn' }), 'fastapi');
  assert.equal(keys({}), '');
  for (const { key, name, seen, holds, squeezes, fix, squeeze } of [...PEOPLE, ...APPS]) { assert.ok(name && seen, key); if (holds) assert.ok(fix, key); if (squeezes) assert.ok(squeeze, key); }
  assert.deepEqual(trio({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' }).map(({ good }) => good), [true, true, false]);
});

test('advice for another day', () => {
  const keys = (one, request) => notes({ runs: [one], request }).map(({ key }) => key).join(' ');
  assert.equal(keys(run(flowing())), '');
  const text = word().repeat(20) + DONE;
  assert.equal(keys(run(Array.from({ length: Math.ceil(text.length / 70) }, (_, i) => [100 + i * 30, text.slice(i * 70, i * 70 + 70)]))), 'split');
  assert.equal(keys(run([[100, word()], ...flowing(20).slice(1).map(([at, each]) => [at + 40000, each])])), 'quiet');
  assert.equal(keys(run([...flowing().slice(0, -1), [2000, 'data: [DONE]']])), 'rest');
  assert.equal(keys(run(flowing(), { headers: { 'content-type': 'text/plain' } })), 'type');
  assert.equal(keys(run(flowing()), { method: 'POST' }), 'post');
});

test('the line of time', () => {
  assert.equal(strip([{ at: 99, bytes: 10 }], 100, 10), '·········█');
  assert.equal(strip([{ at: 0, bytes: 1 }, { at: 50, bytes: 8 }], 100, 4), '▂·█·');
  const one = run(together(), { headers: { server: 'nginx' } }), request = { url: 'https://my.app/chat', method: 'POST', headers: {}, body: '{}' }, { people, app } = path(one.result.headers, one.result.url);
  const found = { request, runs: [one], people, app, verdict: 'once', blame: blame({ runs: [one], people, app }), trio: trio(one.result.headers, 'sse', people), notes: [] };
  const text = terminal(found, { width: 80 });
  assert.match(text, /all at once, after 3\.0 s/);
  assert.match(text, /proxy_buffering off;/);
  assert.ok(text.split('\n').every((line) => line.length <= 80 || /https?:/.test(line)), text);
  assert.equal(JSON.parse(json(found)).blame.who[0].key, 'nginx');
});
