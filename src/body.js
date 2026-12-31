// Reads what arrived: takes off the compression without losing the times, and finds the events inside.
import zlib from 'node:zlib';

const OPEN = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress, ...(zlib.createZstdDecompress ? { zstd: zlib.createZstdDecompress } : {}) };
export const ACCEPT = ['gzip', 'deflate', 'br', ...(zlib.createZstdDecompress ? ['zstd'] : [])].join(', ');

/** Pieces with their text in the clear. What a piece lets us read, and not what comes later, is what a browser can show at that time. */
export async function decode(pieces, encoding) {
  const kind = (encoding ?? '').trim().toLowerCase();
  if (!kind || kind === 'identity' || kind === 'none') return pieces;
  if (!OPEN[kind]) return null;
  const machine = OPEN[kind]({ flush: kind === 'br' ? zlib.constants.BROTLI_OPERATION_FLUSH : undefined });
  let out = [], broken = false;
  let wake = () => {};
  machine.on('data', (bytes) => out.push(bytes)).on('error', () => { broken = true; wake(); });
  const list = [];
  for (const { at, bytes } of pieces) {
    if (broken) break;
    await new Promise((done) => { wake = done; machine.write(bytes, () => setImmediate(done)); });
    list.push({ at, bytes: Buffer.concat(out) });
    out = [];
  }
  machine.destroy();
  return list;
}

const parse = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

/** The words inside of an event, for the services that people use. */
export function words(data) {
  if (!data || typeof data !== 'object') return '';
  const { choices, candidates, delta, message, type } = data;
  if (Array.isArray(choices)) return choices.map((each) => each?.delta?.content ?? each?.text ?? '').filter((each) => typeof each === 'string').join('');
  if (Array.isArray(candidates)) return candidates.flatMap((each) => each?.content?.parts ?? []).map((part) => part?.text ?? '').join('');
  if (typeof delta === 'string' && /(^|[._-])(text|delta)/.test(type ?? '')) return delta;
  if (typeof delta?.text === 'string') return delta.text;
  if (typeof message?.content === 'string') return message.content;
  if (typeof data.response === 'string') return data.response;
  return typeof data.token === 'string' ? data.token : typeof data.text === 'string' ? data.text : typeof data.content === 'string' ? data.content : '';
}

const LAST = /^(message_stop|response\.(completed|incomplete|failed)|error|done|end|finish|complete|completed)$/i;
/** Does this event say that the answer is over? */
const ends = (name, text, data) => text.trim() === '[DONE]' || LAST.test(name ?? '') || LAST.test(data?.type ?? '') || data?.done === true || Boolean(data?.candidates?.some?.((each) => each?.finishReason)) || Boolean(data?.choices?.some?.((each) => each?.finish_reason));

const family = (data) => (Array.isArray(data?.choices) ? 'OpenAI Chat Completions' : /^response\./.test(data?.type ?? '') ? 'OpenAI Responses' : /^(message_start|content_block_)/.test(data?.type ?? '') ? 'Anthropic Messages' : Array.isArray(data?.candidates) ? 'Gemini' : typeof data?.done === 'boolean' && data.model ? 'Ollama' : /^(text-(start|delta|end)|start-step)$/.test(data?.type ?? '') ? 'Vercel AI SDK' : null);

/**
 * { kind: 'sse' | 'lines' | 'json' | 'text' | 'html' | 'empty', events: [{ at, from, to, name, text, words, last }], family, bytes, text, split, crowded }
 * An event exists since its last byte arrives.
 */
export function read(pieces, type = '') {
  const all = Buffer.concat(pieces.map(({ bytes }) => bytes)), text = all.toString('utf8');
  const starts = [];
  let sum = 0;
  for (const { bytes } of pieces) { starts.push(sum); sum += bytes.length; }
  /** The piece where a byte is. */
  const where = (byte) => { let low = 0, high = starts.length - 1; while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= byte) low = middle; else high = middle - 1; } return low; };
  const base = { bytes: all.length, text, events: [], family: null, split: 0, crowded: 0 };
  if (!all.length) return { ...base, kind: 'empty' };

  const event = (from, to, name, data, line = '') => {
    const json = parse(data);
    // The old way of the Vercel AI SDK: 0:"a word" for the text, and d:{…} at the end.
    const old = /^0:"/.test(line) && typeof json === 'string';
    return { at: pieces[where(to - 1)].at, from, to, name, text: data, words: old ? json : words(json), last: /^d:\{/.test(line) || ends(name, data, json), family: old ? 'Vercel AI SDK' : family(json) };
  };
  let kind, events = [];
  if (/text\/event-stream/i.test(type) || /^(:|data:|event:|id:|retry:)/.test(text.replace(/^\uFEFF/, ''))) {
    kind = 'sse';
    // Offsets are in bytes: latin1 has one letter for each.
    const flat = all.toString('latin1');
    let from = 0;
    for (const { 0: gap, index } of flat.matchAll(/\r\n\r\n|\n\n|\r\r/g)) {
      const block = all.subarray(from, index).toString('utf8').replace(/^\uFEFF/, ''), lines = block.split(/\r\n|\n|\r/);
      const data = lines.filter((line) => /^data(:|$)/.test(line)).map((line) => line.replace(/^data:? ?/, '')).join('\n'), name = lines.findLast((line) => /^event:/.test(line))?.replace(/^event: ?/, '') ?? null;
      if (lines.some((line) => /^data(:|$)/.test(line))) events.push(event(from, index + gap.length, name, data));
      from = index + gap.length;
    }
    base.rest = all.subarray(from).toString('utf8').trim();
    base.comments = (text.match(/^:/gm) ?? []).length;
  } else {
    const whole = parse(text), lines = text.trim().split('\n').filter((line) => line.trim());
    if (whole !== undefined && typeof whole === 'object' && !(Array.isArray(whole) && whole.length > 2)) kind = 'json';
    else if (lines.length > 2 && lines.slice(0, 20).filter((line) => parse(line) !== undefined || /^\w:/.test(line)).length >= Math.min(lines.length, 20) * 0.8) {
      kind = 'lines';
      let from = 0;
      // The last line can come without its line break.
      const flat = all.toString('latin1'), breaks = [...[...flat.matchAll(/\n/g)].map(({ index }) => index), ...(flat.endsWith('\n') ? [] : [flat.length])];
      for (const index of breaks) { const line = all.subarray(from, index).toString('utf8').trim(); if (line) events.push(event(from, Math.min(index + 1, all.length), null, line.replace(/^\w:/, ''), line)); from = index + 1; }
    } else kind = /^\s*(<!doctype|<html)/i.test(text) ? 'html' : 'text';
  }
  // Where a piece ends has nothing to do with where an event ends. Code that forgets it works at home and breaks in production.
  const homes = events.map(({ from, to }) => [where(from), where(to - 1)]);
  const split = homes.filter(([a, b]) => a !== b).length, crowded = new Set(homes.map(([, b]) => b).filter((b, i, list) => list.indexOf(b) !== i)).size;
  return { ...base, kind, events, family: events.find((each) => each.family)?.family ?? null, split, crowded };
}
