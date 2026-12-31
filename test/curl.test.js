import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curl } from '../src/curl.js';

test('what the browser copies', () => {
  assert.deepEqual(curl(['https://my.app/api/chat', '-H', 'accept: */*', '-H', 'content-type: application/json', '-b', 'session=1', '--data-raw', '{"a":"@b"}', '--compressed']), {
    url: 'https://my.app/api/chat', method: 'POST', headers: { accept: '*/*', 'content-type': 'application/json', Cookie: 'session=1' }, body: '{"a":"@b"}', insecure: false, version: null, resolve: null,
  });
});

test('what people write by hand', () => {
  const { url, method, headers, body, insecure } = curl(['-sSNk', '-XPUT', 'localhost:3000/chat', '-HX-Key: 1', '--json', '{"b":1}', '-o', '/dev/null', '-m', '20', '-u', 'me:secret']);
  assert.deepEqual([url, method, body, insecure], ['http://localhost:3000/chat', 'PUT', '{"b":1}', true]);
  assert.deepEqual(headers, { 'X-Key': '1', Authorization: 'Basic bWU6c2VjcmV0', 'Content-Type': 'application/json', Accept: 'application/json' });
});

test('data from a file, from pieces and in the address', () => {
  const read = (file) => `<${file}>\n`;
  assert.equal(curl(['x.com', '-d', '@body.json'], read).body, '<body.json>');
  assert.equal(curl(['x.com', '--data-binary', '@body.json'], read).body, '<body.json>\n');
  assert.equal(curl(['x.com', '-d', 'a=1', '--data-urlencode', 'q=a b&c']).body, 'a=1&q=a%20b%26c');
  const get = curl(['x.com/s', '-G', '-d', 'a=1', '-d', 'b=2']);
  assert.deepEqual([get.url, get.method, get.body], ['http://x.com/s?a=1&b=2', 'GET', null]);
});

test('options that we do not know do not eat the address', () => {
  assert.equal(curl(['--no-buffer', '--fail', '--location', 'https://x.com']).url, 'https://x.com');
  assert.equal(curl(['--max-time', '10', 'https://x.com']).url, 'https://x.com');
  assert.equal(curl(['--url=https://x.com', '--http1.1']).version, '1');
  assert.equal(curl(['\\', '\n', 'https://x.com', '\\']).url, 'https://x.com');
  assert.equal(curl([]).url, null);
});
