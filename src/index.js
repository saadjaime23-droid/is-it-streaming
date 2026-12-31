import { ACCEPT, decode, read } from './body.js';
import { bufferSize, bursts, judge } from './judge.js';
import { path, trio } from './path.js';
import { follow } from './request.js';

export { bufferSize, bursts, decode, judge, path, read, trio };

const named = (headers, name) => Object.entries(headers ?? {}).find(([each]) => each.toLowerCase() === name)?.[1];
const STREAMS = new Set(['streams', 'lumps']);

/** One request, seen from the beginning to the end. */
export async function look(options) {
  const result = await follow(options);
  const clear = await decode(result.pieces, result.headers['content-encoding']);
  const body = clear && read(clear, result.headers['content-type']);
  return { result, clear, body, about: judge(result, body, clear) };
}

const better = (one, two) => { const order = ['once', 'lumps', 'streams']; return order.indexOf(two) > order.indexOf(one); };

/** Who holds it, as far as the runs let us know: { what, sure, because, who }. */
export function blame({ runs, people, app }) {
  const [first] = runs, { result, about } = first, { verdict } = about;
  if (!['once', 'lumps'].includes(verdict)) return null;
  const plain = runs.find(({ key }) => key === 'plain'), asked = runs.find(({ key }) => key === 'asked'), direct = runs.find(({ key }) => key === 'direct');
  const squeezers = [app, ...people].filter((each) => each?.squeezes), holders = people.filter((each) => each.holds);
  if (plain && better(verdict, plain.about.verdict)) return { what: 'squeeze', sure: true, because: `With ${result.headers['content-encoding']} it arrives like this. The same request without compression streams.`, who: squeezers };
  if (asked && better(verdict, asked.about.verdict)) return { what: 'accept', sure: true, because: 'With the header Accept: text/event-stream the same request streams. The server asks for it.', who: [] };
  if (direct && STREAMS.has(direct.about.verdict) && better(verdict, direct.about.verdict)) return { what: 'path', sure: true, because: 'The app streams when it is asked directly. Something on the way holds the answer.', who: holders.length ? holders : people };
  if (direct && ['once', 'lumps'].includes(direct.about.verdict)) return { what: 'app', sure: true, because: 'Asked directly, without anybody in between, the app does the same.', who: [app].filter(Boolean) };
  const length = result.headers['content-length'], never = people.find((each) => each.never);
  if (never) return { what: 'path', sure: true, because: `This address goes through ${never.name}.`, who: [never] };
  if (length) return { what: 'whole', sure: true, because: `It comes with Content-Length: ${length}. Whoever wrote that had the whole answer before sending the first byte.`, who: [...holders, app].filter(Boolean) };
  const early = about.wait - result.headed > 300;
  const size = verdict === 'lumps' && !result.headers['content-encoding'] ? bufferSize(bursts(result.pieces)) : null;
  if (size) return { what: 'buffer', sure: false, because: `The pieces are always about ${size / 1024} KB. That is somebody who sends when their buffer is full.`, who: [...holders, app].filter(Boolean) };
  return { what: 'unknown', sure: false, because: early ? 'The headers came early and the words did not. The app began to answer, and somebody kept the words.' : 'The headers and the words came together, at the end. Either the app waits for the whole answer, or somebody on the way does.', who: [...holders, app].filter(Boolean) };
}

/** Things that work today and will hurt another day: [{ key, text }]. */
export function notes({ runs, request }) {
  const [{ result, body, about }] = runs, list = [], n = (count, one, many) => (count === 1 ? one : many.replace('#', count));
  if (!body || !['streams', 'lumps', 'once', 'short', 'cut'].includes(about.verdict)) return list;
  if (result.how === 'patience') list.push({ key: 'patience', text: `I stopped listening after ${Math.round(about.total / 1000)} s. With --patience I wait longer.` });
  if (about.cut && !about.cut.sure && !body.rest) list.push({ key: 'cut', text: `It ends without the last event that ${body.family} sends. The answer may be incomplete.` });
  if (body.kind === 'sse' && body.rest && !/^:/.test(body.rest) && result.how === 'end') list.push({ key: 'rest', text: 'After the last event there is no empty line. A browser throws that event away. End each event with two line breaks.' });
  // When everything comes together, the pieces say nothing.
  const flows = ['streams', 'lumps', 'cut'].includes(about.verdict);
  if (flows && body.split) list.push({ key: 'split', text: `${n(body.split, 'One event arrived cut in two.', '# events arrived cut in two.')} Code that does JSON.parse on each piece breaks here. Keep what is left until the next empty line.` });
  else if (flows && body.crowded > Math.max(2, about.bursts.length * 0.1)) list.push({ key: 'crowded', text: `${n(body.crowded, 'One piece brought several events together.', '# pieces brought several events together.')} Your code has to look for the empty lines, and not take each piece as one event.` });
  if (about.quiet > 25000 && about.verdict !== 'cut') list.push({ key: 'quiet', text: `It was silent for ${Math.round(about.quiet / 1000)} s. Many proxies hang up at 60. Send a comment (": ping" and an empty line) every 15 seconds while the model thinks.` });
  if (/text\/html/i.test(result.headers['content-type'] ?? '')) list.push({ key: 'type', text: 'It says that it is text/html. Browsers and proxies can hold the beginning of a page. Use text/event-stream.' });
  if (body.kind === 'sse' && !/event-stream/i.test(result.headers['content-type'] ?? '')) list.push({ key: 'type', text: `These are Server-Sent Events, but the Content-Type is ${result.headers['content-type'] ?? 'missing'}. EventSource will not open it, and proxies will not recognize it.` });
  if (request?.method === 'POST' && body.kind === 'sse') list.push({ key: 'post', quiet: true, text: 'EventSource can only do GET. In the browser, read this one with fetch() and response.body.getReader().' });
  return list;
}

/**
 * Asks, and if the answer does not stream, asks again in other ways to find out who holds it.
 * request: { url, method, headers, body, insecure, version, resolve }. direct: the address of the app itself, without anybody in between.
 */
export async function investigate(request, { direct = null, alone = false, patience, onRun = () => {}, onPiece = () => {}, env } = {}) {
  const base = { ...request, patience, env, headers: { ...request.headers } };
  if (!named(base.headers, 'accept-encoding')) base.headers['Accept-Encoding'] = ACCEPT;
  if (!named(base.headers, 'accept')) base.headers.Accept = '*/*';
  if (!named(base.headers, 'user-agent')) base.headers['User-Agent'] = 'is-it-streaming (https://github.com/saadjaime23-droid/is-it-streaming)';
  const runs = [];
  const run = async (key, label, options) => { onRun({ key, label, n: runs.length }); const seen = await look({ ...options, onPiece: (piece, result) => onPiece(piece, result, key) }); runs.push({ key, label, ...seen }); return seen; };
  const without = (headers, name, value) => Object.fromEntries([...Object.entries(headers).filter(([each]) => each.toLowerCase() !== name), [name, value]]);

  const { result, body, about } = await run('first', 'as a browser', base);
  const bad = ['once', 'lumps'].includes(about.verdict);
  if (bad && !alone) {
    if (result.headers['content-encoding']) await run('plain', 'without compression', { ...base, headers: without(base.headers, 'accept-encoding', 'identity') });
    else if (!/event-stream/.test(named(base.headers, 'accept')) && !/event-stream/i.test(result.headers['content-type'] ?? '')) await run('asked', 'with Accept: text/event-stream', { ...base, headers: without(base.headers, 'accept', 'text/event-stream') });
  }
  if (direct) {
    const own = new URL(direct), from = new URL(request.url);
    // Only the address of the app: the rest of the path is the same.
    if (own.pathname === '/' && !own.search) { own.pathname = from.pathname; own.search = from.search; }
    await run('direct', `straight to ${own.host}`, { ...base, url: own.href, resolve: null });
  }
  const { people, app } = path(result.headers, result.url), own = runs.find(({ key }) => key === 'direct'), found = { runs, people, app: app ?? (own ? path(own.result.headers, own.result.url).app : null) };
  return { request, ...found, verdict: about.verdict, blame: blame(found), trio: body ? trio(result.headers, body.kind, people) : [], notes: notes({ runs, request }) };
}
