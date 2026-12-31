#!/usr/bin/env node
// Asks an app that streams well through an nginx with its usual settings, and draws what the terminal says. It needs nginx.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { investigate } from '../src/index.js';
import { terminal } from '../src/report.js';
import { serve } from '../src/serve.js';

const root = fileURLToPath(new URL('..', import.meta.url)), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'streaming-'));
const app = await serve({ port: 0, pace: 90 }), { port } = app.address();
fs.writeFileSync(`${folder}/nginx.conf`, `daemon off; pid ${folder}/pid; error_log stderr;\nevents {}\nhttp { access_log off; ${['client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'].map((name) => `${name}_temp_path ${folder}/${name};`).join(' ')}\n server { listen 4777; location / { rewrite .* /plain break; proxy_pass http://127.0.0.1:${port}; } } }`);
const nginx = spawn('nginx', ['-c', `${folder}/nginx.conf`], { stdio: 'inherit' });
await new Promise((done) => setTimeout(done, 700));
const found = await investigate({ url: 'http://localhost:4777/api/chat', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"message":"Tell me a story"}' }, { direct: `http://localhost:${port}/plain` });
nginx.kill(); app.close();
for (const run of found.runs) run.label = run.label.replace(/:\d+/, ':3000');
found.runs[0].result.url = 'https://my.app/api/chat';
const text = terminal(found, { color: true, width: 92 });
fs.writeFileSync(`${root}/docs/report.txt`, text);

const COLORS = { 1: '#ffffff', 2: '#a3bcd3', 31: '#ff8fa8', 32: '#7ee0a4', 33: '#ffd479' }, W = 8.43, H = 21, BARS = '▁▂▃▄▅▆▇█';
const lines = text.replace(/^\n+|\s+$/g, '').split('\n'), wide = Math.max(...lines.map((line) => line.replace(/\x1b\[\d+m/g, '').length));
const safe = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let body = '';
lines.forEach((line, row) => {
  let column = 0, code = '0';
  for (const part of line.split(/(\x1b\[\d+m)/)) {
    const change = /^\x1b\[(\d+)m$/.exec(part);
    if (change) { code = change[1]; continue; }
    if (!part) continue;
    const fill = COLORS[code] ?? '#e7f0f8', y = 30 + row * H;
    // The bars and the dots are drawn, because each font gives them another size.
    if (/^[·▁-█]+$/.test(part)) [...part].forEach((each, i) => { const x = 24 + (column + i) * W, high = (BARS.indexOf(each) + 1) * 1.9; body += each === '·' ? `<circle cx="${(x + W / 2).toFixed(1)}" cy="${y - 4}" r="1.200" fill="${fill}"/>` : `<rect x="${(x + 0.6).toFixed(1)}" y="${(y + 2 - high).toFixed(1)}" width="${(W - 1.2).toFixed(1)}" height="${high.toFixed(1)}" fill="${fill}"/>`; });
    else if (part.trim()) body += `<text x="${(24 + (column + part.search(/\S/)) * W).toFixed(1)}" y="${y}" textLength="${(part.trim().length * W).toFixed(1)}" fill="${fill}"${code === '1' ? ' font-weight="700"' : ''}>${safe(part.trim())}</text>`;
    column += part.length;
  }
});
const width = Math.ceil(48 + wide * W), height = 40 + lines.length * H;
fs.writeFileSync(`${root}/docs/report.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="14"><rect width="100%" height="100%" rx="10" fill="#0f2f52"/>${body}</svg>\n`);
