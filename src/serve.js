// An app that streams well, to put in the place of yours. If this one does not stream through your proxy, your proxy is the one.
import http from 'node:http';
import zlib from 'node:zlib';

const TEXT = 'This answer leaves the server one word at a time. If you see it grow, nobody on the way is holding it. If it shows up all at once, somebody keeps it until it is complete, and now you know that it is not your app.'.split(' ');
export const GOOD = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' };

/**
 * /            with the three headers
 * /plain       only with Content-Type: text/event-stream, as most apps do
 * /text        text/plain, without any help
 * /quiet?seconds=70   a word, a silence and another word, to find out who hangs up
 */
export function serve({ port = 4020, pace = 60, onRequest = () => {} } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost'), mode = url.pathname.split('/').at(-1);
    onRequest(req);
    req.resume();
    const headers = { ...(mode === 'text' ? { 'Content-Type': 'text/plain; charset=utf-8' } : mode === 'plain' ? { 'Content-Type': GOOD['Content-Type'] } : GOOD), 'Access-Control-Allow-Origin': '*' };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...headers, 'Access-Control-Allow-Headers': '*' }).end(); return; }
    // For our own tests: an app that compresses without flushing.
    const out = mode === 'gzip' ? zlib.createGzip() : res;
    res.writeHead(200, mode === 'gzip' ? { 'Content-Type': GOOD['Content-Type'], ...(/gzip/.test(req.headers['accept-encoding'] ?? '') ? { 'Content-Encoding': 'gzip' } : {}) } : headers);
    res.flushHeaders();
    const squeeze = mode === 'gzip' && /gzip/.test(req.headers['accept-encoding'] ?? '');
    if (squeeze) out.pipe(res);
    const to = squeeze ? out : res;
    const word = (text) => (mode === 'text' ? `${text} ` : `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `${text} ` } }] })}\n\n`);
    const end = () => { if (mode !== 'text') to.write('data: [DONE]\n\n'); to.end(); };
    if (mode === 'quiet') {
      to.write(word('Now'));
      const timer = setTimeout(() => { to.write(word('and later.')); end(); }, Math.min(3600, Number(url.searchParams.get('seconds')) || 70) * 1000);
      res.on('close', () => clearTimeout(timer));
      return;
    }
    let i = 0;
    const timer = setInterval(() => { to.write(word(TEXT[i])); if (++i === TEXT.length) { clearInterval(timer); end(); } }, pace);
    res.on('close', () => clearInterval(timer));
  });
  return new Promise((done, fail) => { server.once('error', fail).listen(port, () => done(server)); });
}
