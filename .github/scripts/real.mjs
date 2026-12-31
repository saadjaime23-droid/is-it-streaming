// Puts real programs in the middle and checks that each one is caught, and that its cure works. It needs nginx, express and compression.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { investigate } from '../../src/index.js';
import { serve, GOOD } from '../../src/serve.js';

const { default: express } = await import('express'), { default: compression } = await import('compression');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'real-'));
const app = await serve({ port: 4101, pace: 40 });

const other = express();
other.use(compression());
const answer = (headers, flush) => (req, res) => { res.set(headers); let i = 0; const timer = setInterval(() => { res.write(`data: {"text":"word ${i}"}\n\n`); if (flush) res.flush(); if (++i === 40) { clearInterval(timer); res.end(); } }, 40); };
other.get('/bad', answer({ 'Content-Type': 'text/event-stream' }));
other.get('/flush', answer({ 'Content-Type': 'text/event-stream' }, true));
other.get('/headers', answer(GOOD));
const second = other.listen(4102);

const zip = 'gzip on; gzip_min_length 0; gzip_proxied any; gzip_types text/event-stream;';
fs.writeFileSync(`${folder}/nginx.conf`, `daemon off; pid ${folder}/pid; error_log stderr;
events {}
http { access_log off; ${['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'].map((name) => `${name}_temp_path ${folder}/${name};`).join(' ')}
  server { listen 4103; location / { proxy_pass http://127.0.0.1:4101; proxy_read_timeout 3s; } location /off/ { proxy_buffering off; proxy_pass http://127.0.0.1:4101/; } location /zip/ { ${zip} proxy_buffering off; proxy_pass http://127.0.0.1:4101/; } } }`);
const nginx = spawn('nginx', ['-c', `${folder}/nginx.conf`], { stdio: 'inherit' });
await new Promise((done) => setTimeout(done, 800));

let wrong = 0;
const check = async (name, url, verdict, what = null, options = {}) => {
  try {
    const found = await investigate({ url, method: 'GET', headers: {}, body: null }, options);
    assert.deepEqual([found.verdict, found.blame?.what ?? null], [verdict, what]);
    console.log(`✓ ${name}`);
  } catch (error) { wrong++; console.log(`✗ ${name}: ${error.message}`); }
};
const NGINX = 'http://localhost:4103', EXPRESS = 'http://localhost:4102';
await check('nginx with its usual settings keeps it', `${NGINX}/plain`, 'once', 'unknown');
await check('and it is caught when the app is asked too', `${NGINX}/plain`, 'once', 'path', { direct: 'http://localhost:4101' });
await check('X-Accel-Buffering: no cures it', `${NGINX}/`, 'streams');
await check('proxy_buffering off cures it', `${NGINX}/off/plain`, 'streams');
await check('nginx hangs up when the model is quiet', `${NGINX}/quiet?seconds=9`, 'cut');
await check('the compression of Express keeps it', `${EXPRESS}/bad`, 'once', 'squeeze');
await check('res.flush() cures it', `${EXPRESS}/flush`, 'streams');
await check('no-transform cures it', `${EXPRESS}/headers`, 'streams');
nginx.kill(); second.close(); app.close(); second.closeAllConnections(); app.closeAllConnections();
process.exitCode = wrong ? 1 : 0;
