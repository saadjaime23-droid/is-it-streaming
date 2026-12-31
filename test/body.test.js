import assert from 'node:assert/strict';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { decode, read, words } from '../src/body.js';

const at = (list) => list.map(([time, text]) => ({ at: time, bytes: Buffer.isBuffer(text) ? text : Buffer.from(text) }));
const sse = (data) => `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;

test('events, with the time of their last byte', () => {
  const body = read(at([[10, ': hello\n\nevent: ping\ndata: {}\n\nda'], [20, 'ta: a\ndata: b\n\ndata: ñ'], [30, '\n\n']]), 'text/event-stream');
  assert.deepEqual(body.events.map(({ at: time, name, text }) => [time, name, text]), [[10, 'ping', '{}'], [20, null, 'a\nb'], [30, null, 'ñ']]);
  assert.equal(body.kind, 'sse');
  assert.equal(body.split, 2);
  assert.equal(body.rest, '');
});

test('the three ways of ending a line, and an event that never ends', () => {
  const body = read(at([[1, 'data: a\r\n\r\ndata: b\r\rdata: c\n\ndata: d']]), 'text/event-stream');
  assert.deepEqual(body.events.map(({ text }) => text), ['a', 'b', 'c']);
  assert.equal(body.rest, 'data: d');
  assert.equal(body.crowded, 1);
});

test('a letter that arrives in two halves is not broken', () => {
  const bytes = Buffer.from(sse({ text: '¿qué? 🌊' })), cut = bytes.indexOf(0xf0) + 2;
  const [event] = read([{ at: 1, bytes: bytes.subarray(0, cut) }, { at: 2, bytes: bytes.subarray(cut) }], 'text/event-stream').events;
  assert.equal(event.words, '¿qué? 🌊');
});

test('each service, its words and its goodbye', () => {
  const cases = {
    'OpenAI Chat Completions': [{ choices: [{ delta: { content: 'hi' } }] }, '[DONE]'],
    'OpenAI Responses': [{ type: 'response.output_text.delta', delta: 'hi' }, { type: 'response.completed', response: {} }],
    'Anthropic Messages': [{ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'hi' } }, { type: 'message_stop' }],
    Gemini: [{ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }, { candidates: [{ content: { parts: [{ text: '' }] }, finishReason: 'STOP' }] }],
    'Vercel AI SDK': [{ type: 'text-delta', id: '0', delta: 'hi' }, '[DONE]'],
  };
  for (const [family, [first, last]] of Object.entries(cases)) {
    const body = read(at([[1, sse(first)], [2, sse(last)]]), 'text/event-stream');
    assert.equal(body.family, family);
    assert.deepEqual(body.events.map(({ words: said, last: over }) => [said, over]), [['hi', false], ['', true]], family);
  }
  const ollama = read(at([[1, '{"model":"x","response":"hi","done":false}\n'], [2, '{"model":"x","response":"hi","done":false}\n{"model":"x","done":true}\n']]), 'application/x-ndjson');
  assert.deepEqual([ollama.kind, ollama.family, ollama.events.length, ollama.events.at(-1).last], ['lines', 'Ollama', 3, true]);
  assert.equal(words(null), '');
});

test('what is not a stream', () => {
  assert.equal(read(at([[1, '{\n "choices": [\n 1\n ]\n}']]), 'application/json').kind, 'json');
  assert.equal(read(at([[1, '<!doctype html><p>']]), 'text/html').kind, 'html');
  assert.equal(read(at([[1, 'Once upon a time\nthere was a sea\nand it was salty']]), 'text/plain').kind, 'text');
  assert.equal(read([], '').kind, 'empty');
});

test('the compression comes off, and each piece keeps its time', async () => {
  for (const [name, make, flush] of [['gzip', zlib.createGzip, zlib.constants.Z_SYNC_FLUSH], ['br', zlib.createBrotliCompress, zlib.constants.BROTLI_OPERATION_FLUSH]]) {
    const machine = make(), pieces = [];
    let time = 0;
    machine.on('data', (bytes) => pieces.push({ at: time, bytes }));
    for (const text of ['one ', 'two ', 'three']) { time++; machine.write(text); await new Promise((done) => machine.flush(flush, done)); }
    machine.end(); await new Promise((done) => machine.once('end', done));
    const clear = await decode(pieces, name), by = {};
    for (const { at: when, bytes } of clear) by[when] = (by[when] ?? '') + bytes;
    assert.deepEqual([by[1], by[2], by[3]], ['one ', 'two ', 'three'], name);
  }
  assert.equal(await decode(at([[1, 'x']]), 'something-new'), null);
  assert.deepEqual((await decode(at([[1, 'this is not gzip']]), 'gzip')).map(({ bytes }) => bytes.length), [0]);
});

test('lines of JSON: the last one can come without its line break', () => {
  const body = read(at([[1, '{"response":"a","done":false,"model":"x"}\n{"response":"b","done":false,"model":"x"}\n'], [2, '{"response":"c","done":true,"model":"x"}']]), 'application/x-ndjson');
  assert.deepEqual(body.events.map((each) => [each.at, each.words, each.last]), [[1, 'a', false], [1, 'b', false], [2, 'c', true]]);
});

test('the old way of the Vercel AI SDK', () => {
  const body = read(at([[1, 'f:{"messageId":"x"}\n0:"Hel"\n'], [2, '0:"lo"\n'], [3, 'e:{"finishReason":"stop"}\nd:{"finishReason":"stop"}\n']]), 'text/plain; charset=utf-8');
  assert.equal(body.kind, 'lines'); assert.equal(body.family, 'Vercel AI SDK');
  assert.equal(body.events.map((each) => each.words).join(''), 'Hello'); assert.equal(body.events.at(-1).last, true);
});
