// Looks at the times and says what happened. It knows nothing about networks: only when things arrived.

// What arrives this close together arrives together, for a person and for a proxy.
const TOGETHER = 12;

/** Groups of pieces that arrived at the same time: [{ at, until, bytes, events }]. */
export function bursts(pieces, events = []) {
  const list = [];
  for (const { at, bytes } of pieces) {
    if (!bytes.length) continue;
    const last = list.at(-1);
    if (last && at - last.until <= TOGETHER) { last.until = at; last.bytes += bytes.length; } else list.push({ at, until: at, bytes: bytes.length, events: 0 });
  }
  let i = 0;
  for (const { at } of events) { while (i < list.length - 1 && at > list[i].until) i++; if (list[i]) list[i].events++; }
  return list;
}

// Who cuts a connection that has been quiet, or open, for this long. In seconds, by default.
export const CLOCKS = [
  { seconds: 15, quiet: false, who: 'the routes of Envoy by default (Istio turns this limit off)', fix: 'Set timeout: 0s in the route, and use idle_timeout.' },
  { seconds: 29, quiet: false, who: 'Amazon API Gateway', fix: 'Use a REST API with responseTransferMode STREAM: it allows up to 15 minutes.' },
  { seconds: 30, quiet: true, who: 'CloudFront (the response timeout of the origin)', fix: 'Send a comment (": ping") every 15 seconds while the model thinks. Or raise it in the origin.' },
  { seconds: 55, quiet: true, who: 'Heroku', fix: 'Send a comment (": ping") every 15 seconds while the model thinks.' },
  { seconds: 60, quiet: true, who: 'nginx (proxy_read_timeout) and the load balancers of AWS (idle timeout)', fix: 'Send a comment (": ping") every 15 seconds while the model thinks. Or raise it: proxy_read_timeout 1h;' },
  { seconds: 100, quiet: true, who: 'YARP', fix: 'Send a comment (": ping") every 15 seconds while the model thinks.' },
  { seconds: 125, quiet: true, who: 'Cloudflare', fix: 'Send a comment (": ping") every 15 seconds while the model thinks.' },
  { seconds: 300, quiet: false, who: 'Vercel and Cloud Run by default', fix: 'Raise the time limit of the function: maxDuration in Vercel (in its free plan, 300 is the most), --timeout in Cloud Run.' },
];
// Who gets tired of waiting for the first byte, and says it with an error.
export const FIRST = [
  { seconds: 29, status: [504], who: 'Amazon API Gateway' },
  { seconds: 30, status: [503], who: 'Heroku (H12)', key: 'heroku' },
  { seconds: 30, status: [504], who: 'CloudFront', key: 'cloudfront' },
  { seconds: 60, status: [504], who: 'nginx (proxy_read_timeout) and the load balancers of AWS' },
  { seconds: 125, status: [524], who: 'Cloudflare' },
];
const tired = (status, wait) => FIRST.find((each) => each.status.includes(status) && Math.abs(wait / 1000 - each.seconds - 0.5) < 1.5) ?? null;
const clock = (quiet, total) => CLOCKS.find((each) => { const seconds = (each.quiet ? quiet : total) / 1000; return seconds >= each.seconds - 0.7 && seconds <= each.seconds + Math.max(0.9, each.seconds * 0.02); }) ?? null;

/**
 * verdict: 'streams', 'cut' (somebody hung up before the end), 'once' (all at the end), 'lumps' (in big pieces), 'json' (not a stream), 'short' (too quick to tell), 'empty', 'refused'.
 * With what it is based on: { verdict, bursts, wait, span, total, quiet, cut, firstWord, pace }. `clear` are the pieces without the compression.
 */
export function judge(result, body, clear = result.pieces) {
  const list = bursts(clear ?? result.pieces, body?.events), events = body?.events ?? [], units = events.length || Math.ceil((body?.bytes ?? 0) / 24);
  const first = list[0]?.at ?? result.end, last = list.at(-1)?.until ?? result.end, span = last - first, total = result.end;
  const gaps = list.slice(1).map((each, i) => each.at - list[i].until);
  // The silence of a model that thinks counts too: it is what a proxy sees.
  const quiet = Math.max(first - result.headed, ...gaps, 0), tail = result.end - last;
  const talk = events.filter((each) => each.words), biggest = Math.max(0, ...list.map((each) => each.bytes)), bytes = list.reduce((sum, each) => sum + each.bytes, 0);
  const about = { bursts: list, wait: first, span, total, quiet, tail, units, firstWord: talk[0]?.at ?? null, pace: talk.length > 4 && span > 250 ? talk.length / ((talk.at(-1).at - talk[0].at) / 1000) : null, biggest: bytes ? biggest / bytes : 0, bulk: list.find((each) => each.bytes === biggest)?.at ?? first, cut: null };

  if (result.status >= 500) about.tired = tired(result.status, result.headed);
  const said = events.some((each) => each.last);
  if (result.how === 'cut' || (result.how === 'end' && !said && events.length > 3 && body.family)) about.cut = { sure: result.how === 'cut', clock: clock(tail, total) };

  const verdict = () => {
    if (result.status >= 400) return 'refused';
    if (!bytes || !body || body.kind === 'empty') return 'empty';
    if (result.how === 'cut') return 'cut';
    if (body.kind === 'json' || (units <= 2 && list.length <= 2)) return 'json';
    // Nobody can say anything of an answer that is over at once.
    if (total - result.connected < 350 && list.length < 5) return 'short';
    if (list.length === 1 || about.biggest > 0.85 || span < Math.max(60, (total - result.connected) * 0.06)) return 'once';
    const middle = gaps.toSorted((a, b) => a - b)[gaps.length >> 1] ?? 0, each = units / list.length;
    if (list.length < 4 || (each >= 6 && middle > 350)) return 'lumps';
    return 'streams';
  };
  about.verdict = verdict();
  return about;
}

/** Pieces that are always as big as a buffer say that somebody waits until it is full. */
export function bufferSize(list) {
  const sizes = list.slice(0, -1).map((each) => each.bytes);
  if (sizes.length < 2) return null;
  return [65536, 32768, 16384, 8192, 4096, 2048, 1024].find((size) => sizes.filter((bytes) => bytes >= size * 0.92 && Math.abs(bytes / size - Math.round(bytes / size)) < 0.06).length >= sizes.length * 0.7) ?? null;
}
