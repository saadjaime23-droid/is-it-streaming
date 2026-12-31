// Makes one request and writes down when each piece of the answer arrives, before anything is decoded.
import http from 'node:http';
import http2 from 'node:http2';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

const ms = () => performance.now();
// HTTP/2 does not have these: the connection is shared.
const ONLY_1 = /^(connection|host|keep-alive|proxy-connection|transfer-encoding|upgrade)$/i;

/** The proxy that the environment asks for, as curl reads it. */
export function proxyFor(url, env = process.env) {
  const skip = (env.no_proxy ?? env.NO_PROXY ?? '').split(',').map((each) => each.trim().replace(/^\*?\./, '')).filter(Boolean);
  if (skip.some((each) => each === '*' || url.hostname === each || url.hostname.endsWith(`.${each}`)) || /^(localhost|127\.|\[?::1)/.test(url.hostname)) return null;
  const found = url.protocol === 'https:' ? env.https_proxy ?? env.HTTPS_PROXY ?? env.all_proxy ?? env.ALL_PROXY : env.http_proxy ?? env.all_proxy ?? env.ALL_PROXY;
  return found && /^http:/.test(found) ? new URL(found) : null;
}

const once = (socket, name) => new Promise((done, fail) => { socket.once(name, done); socket.once('error', fail); });

async function connect(url, { insecure, version, proxy, resolve }) {
  const secure = url.protocol === 'https:', port = Number(url.port) || (secure ? 443 : 80), host = url.hostname.replace(/^\[|\]$/g, '');
  let socket;
  if (proxy && secure) {
    socket = net.connect(Number(proxy.port) || 80, proxy.hostname);
    await once(socket, 'connect');
    const pass = proxy.username ? `Proxy-Authorization: Basic ${Buffer.from(decodeURIComponent(`${proxy.username}:${proxy.password}`)).toString('base64')}\r\n` : '';
    socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n${pass}\r\n`);
    const answer = String(await once(socket, 'data'));
    if (!/^HTTP\/1\.\d 200/.test(answer)) throw new Error(`The proxy ${proxy.host} said: ${answer.split('\r\n')[0]}`);
  } else {
    socket = net.connect(proxy ? { port: Number(proxy.port) || 80, host: proxy.hostname } : { port, host: resolve ?? host });
    await once(socket, 'connect');
  }
  socket.setNoDelay(true);
  if (!secure) return { socket, h2: false };
  const safe = tls.connect({ socket, servername: net.isIP(host) ? undefined : host, ALPNProtocols: version === '1' ? ['http/1.1'] : ['h2', 'http/1.1'], rejectUnauthorized: !insecure });
  await once(safe, 'secureConnect');
  return { socket: safe, h2: safe.alpnProtocol === 'h2' };
}

/**
 * { status, headers, version, connected, headed, pieces: [{ at, bytes }], end, how, error }, with times in milliseconds since the request.
 * how: 'end' (it finished), 'cut' (somebody closed it), 'patience' (we got tired), 'enough' (it is long and we have seen enough).
 */
export async function request({ url, method = 'GET', headers = {}, body = null, insecure = false, version = null, resolve = null, patience = 180000, onPiece = () => {}, env = process.env }) {
  const target = new URL(url), start = ms(), at = () => ms() - start, proxy = proxyFor(target, env);
  const result = { url: target.href, method, sent: headers, status: 0, headers: {}, version: '1.1', connected: 0, headed: 0, pieces: [], end: 0, how: 'end', error: null };
  const { socket, h2 } = await connect(target, { insecure, version, proxy, resolve });
  result.connected = at();
  return new Promise((done, fail) => {
    let session = null, stream = null, finished = false;
    const finish = (how, error = null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      Object.assign(result, { how, error, end: at() });
      stream?.on('error', () => {}).destroy?.();
      session?.destroy();
      socket.destroy();
      if (!result.status) fail(error ?? new Error(how === 'patience' ? `No answer in ${Math.round(patience / 1000)} s.` : 'The connection was closed without an answer.'));
      else done(result);
    };
    const timer = setTimeout(() => finish('patience'), patience);
    const listen = (from) => {
      from.on('data', (bytes) => { const piece = { at: at(), bytes }; result.pieces.push(piece); onPiece(piece, result); });
      from.on('end', () => finish(from.complete === false ? 'cut' : 'end'));
      from.on('error', (error) => finish('cut', error));
      from.on('close', () => finish('cut'));
    };
    if (h2) {
      result.version = '2';
      session = http2.connect(target.origin, { createConnection: () => socket });
      session.on('error', (error) => finish('cut', error));
      const own = Object.fromEntries(Object.entries(headers).filter(([name]) => !ONLY_1.test(name)).map(([name, value]) => [name.toLowerCase(), value]));
      const named = Object.entries(headers).find(([name]) => /^host$/i.test(name))?.[1];
      stream = session.request({ ':method': method, ':path': `${target.pathname}${target.search}`, ...(named ? { ':authority': named } : {}), ...own }, { endStream: !body });
      stream.on('response', (got) => { Object.assign(result, { status: got[':status'], headers: Object.fromEntries(Object.entries(got).filter(([name]) => !name.startsWith(':')).map(([name, value]) => [name, String(value)])), headed: at() }); });
      listen(stream);
      if (body) stream.end(body);
    } else {
      const { request: ask } = target.protocol === 'https:' ? https : http;
      stream = ask({ host: target.hostname.replace(/^\[|\]$/g, ''), port: target.port || undefined, path: proxy && target.protocol === 'http:' ? target.href : `${target.pathname}${target.search}`, method, headers: { ...headers, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}) }, agent: false, createConnection: () => socket });
      stream.on('error', (error) => finish('cut', error));
      stream.on('response', (got) => {
        Object.assign(result, { status: got.statusCode, headers: Object.fromEntries(Object.entries(got.headers).map(([name, value]) => [name, String(value)])), version: got.httpVersion, headed: at() });
        listen(got);
      });
      stream.end(body ?? undefined);
    }
    result.stop = () => finish('enough');
  });
}

/** The same, going after the redirects. */
export async function follow(options, left = 5) {
  const result = await request(options);
  const { location } = result.headers;
  if (!left || !location || ![301, 302, 303, 307, 308].includes(result.status)) return result;
  const from = new URL(options.url), to = new URL(location, from), headers = { ...options.headers };
  // The keys of one site are not for another one.
  if (from.origin !== to.origin) for (const name of Object.keys(headers)) if (/^(authorization|cookie|x-api-key|api-key|x-goog-api-key|host)$/i.test(name)) delete headers[name];
  const again = result.status === 307 || result.status === 308 ? {} : { method: options.method === 'HEAD' ? 'HEAD' : 'GET', body: null };
  return follow({ ...options, ...again, url: to.href, headers }, left - 1);
}
