// What people see in the terminal.
const BARS = ' ▁▂▃▄▅▆▇█';

export const seconds = (ms) => (ms < 950 ? `${Math.round(ms / 10) / 100} s` : ms < 9950 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`);
export const size = (bytes) => (bytes < 1000 ? `${bytes} bytes` : bytes < 1e6 ? `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

/** A line of time: a dot when nothing arrives, and a bar as high as what did. */
export function strip(pieces, end, width) {
  const cells = Array(width).fill(0);
  for (const { at, bytes } of pieces) cells[Math.min(width - 1, Math.floor((at / Math.max(end, 1)) * width))] += bytes.length ?? bytes;
  const top = Math.max(...cells, 1), all = cells.reduce((sum, each) => sum + each, 0);
  // One bar with everything is as high as it can be. Many small ones are all seen.
  return cells.map((each) => (each ? BARS[Math.max(all === each ? 8 : 2, Math.round((each / top) * 8))] : '·')).join('');
}

const TITLES = {
  streams: () => 'Yes. It arrives little by little',
  once: ({ about }) => `No. It arrives all at once, after ${seconds(about.bulk)}`,
  lumps: ({ about }) => `Not really. It arrives in ${about.bursts.length} big pieces`,
  cut: ({ about }) => `Somebody hung up after ${seconds(about.total)}, before the end`,
  json: () => 'No. It is one answer in JSON, not a stream',
  short: () => 'It is too quick to tell',
  empty: () => 'The answer is empty',
  refused: ({ result }) => `The server said no: ${result.status}`,
};

const wrap = (text, width, indent) => text.split('\n').flatMap((part) => { const out = ['']; for (const word of part.split(' ')) { if (out.at(-1) && out.at(-1).length + word.length + 1 > width - indent.length) out.push(''); out[out.length - 1] += (out.at(-1) ? ' ' : '') + word; } return out; }).map((line) => indent + line).join('\n');

export function terminal(found, { color = false, width = 80 } = {}) {
  const paint = (code) => (text) => (color ? `\x1b[${code}m${text}\x1b[0m` : String(text));
  const red = paint(31), green = paint(32), yellow = paint(33), dim = paint(2), bold = paint(1);
  const { request, runs, verdict, blame, people, app } = found, [first] = runs, { result, body, about } = first;
  const good = verdict === 'streams', out = [''], room = Math.min(width, 96), say = (text, indent = '  ') => out.push(wrap(text, room, indent));
  const mark = good ? green('✓') : ['short', 'lumps'].includes(verdict) ? yellow('!') : red('✗');
  out.push(`  ${dim(`${request.method} ${result.url}`)}`, '', `  ${mark} ${bold(TITLES[verdict]({ about, result }))}`, '');

  if (!['refused', 'empty'].includes(verdict)) {
    const names = runs.length > 1 ? Math.max(...runs.map(({ label }) => label.length)) + 2 : 0, long = Math.max(20, room - names - 16);
    for (const each of runs) {
      const line = strip(each.clear ?? each.result.pieces, each.result.end, long), tint = ['streams', 'cut'].includes(each.about.verdict) ? green : each.about.verdict === 'lumps' ? yellow : red;
      out.push(`  ${each.label.padEnd(names).slice(0, names)}${names ? '' : '0 s '}${line.replace(/·+|[^·]+/g, (part) => (part[0] === '·' ? dim(part) : tint(part)))} ${seconds(each.result.end)}${each.about.verdict === 'cut' ? red(' ✗') : ''}`);
    }
    out.push('');
    const facts = [];
    if (body.events.length) facts.push(`${body.events.length} ${body.kind === 'lines' ? 'line' : 'event'}${body.events.length === 1 ? '' : 's'}${body.family ? ` of ${body.family}` : ''} in ${about.bursts.length} ${about.bursts.length === 1 ? 'piece' : 'pieces'}`); else facts.push(`${about.bursts.length} ${about.bursts.length === 1 ? 'piece' : 'pieces'}`);
    facts.push(size(result.pieces.reduce((sum, { bytes }) => sum + bytes.length, 0)) + (result.headers['content-encoding'] ? ` with ${result.headers['content-encoding']}` : ''));
    if (about.firstWord !== null) facts.push(`first word at ${seconds(about.firstWord)}`);
    if (good && about.pace) facts.push(`${about.pace < 10 ? about.pace.toFixed(1) : Math.round(about.pace)} pieces of text per second`);
    say(dim(facts.join(', ')));
    if (people.length || app) say(dim(`It goes through ${[...people, app].filter(Boolean).map(({ name }) => name).join(', ')}`));
    out.push('');
  }

  const advice = ({ name, fix, code, read }) => { say(bold(name === 'nginx' ? name : name[0].toUpperCase() + name.slice(1)), '    '); say(fix, '    '); if (code) out.push('', ...code.split('\n').map((line) => `      ${yellow(line)}`)); if (read) out.push(`    ${dim(read)}`); out.push(''); };
  if (blame) {
    out.push(`  ${bold(blame.sure ? { squeeze: 'The compression holds it', accept: 'It has to be asked for', path: 'Something on the way holds it', app: 'The app holds it', whole: 'Somebody waits until it is complete' }[blame.what] : 'Who can be holding it')}`);
    say(blame.because); out.push('');
    if (blame.what === 'accept') { say('Send Accept: text/event-stream in your request.'); out.push(''); } else {
      const missing = found.trio.filter(({ good: fine }) => !fine);
      if (missing.length) {
        say('First, the cure that works for almost everybody. The app should send:'); out.push('');
        for (const { name, value, good: fine, maybe, why } of found.trio) out.push(`    ${fine ? green('✓') : maybe ? dim('?') : red('✗')} ${yellow(`${name}: ${value}`)}`, dim(wrap(why, room, '      ')));
        out.push('');
      }
      for (const each of blame.who.slice(0, 3)) advice(blame.what === 'squeeze' ? { ...each, fix: each.squeeze, code: null } : each);
      if (!blame.who.length) { say(blame.what === 'squeeze' ? 'Look for what compresses: a middleware of the app (compression, GZipMiddleware), nginx (gzip), or the CDN.' : 'In the app, look for code that waits for the whole answer before it returns, or that writes and does not flush.'); out.push(''); }
      if (!blame.sure && !runs.some(({ key }) => key === 'direct')) { say('To know for sure, ask the app without anybody in between:'); out.push('', `    ${yellow('--direct http://localhost:3000')}`, ''); }
    }
  } else if (verdict === 'cut') {
    const { clock } = about.cut, long = about.tail > 1500;
    say(long ? `It had been silent for ${seconds(about.tail)}, and the end never came.` : 'It was still talking, so it was not for being silent: somebody has a limit for the whole answer, or the app failed halfway.');
    if (clock) say(`${seconds(clock.seconds * 1000)} is the limit of ${clock.who}. ${clock.fix}`);
    else if (long) say(`Look for a limit of ${seconds(about.tail)} in ${people.length ? people.map(({ name }) => name).join(', ') : 'what is between the app and you'}${people.some(({ key }) => key === 'nginx') ? ' (proxy_read_timeout)' : ''}. Raise it, or send a comment (": ping" and an empty line) every 15 seconds while the model thinks: nobody shows it, and everybody sees that you are there.`);
    out.push('');
  } else if (verdict === 'json') {
    let sent; try { sent = JSON.parse(request.body); } catch { /* It is not JSON. */ }
    if (sent && sent.stream !== true && !/generateContent/i.test(result.url)) say('Your request does not ask for a stream. Add "stream": true to what you send.');
    else if (/:generateContent/i.test(result.url)) say('Gemini streams at another address: change :generateContent to :streamGenerateContent?alt=sse');
    else say('The app waits for the whole answer and then sends it. Ask the model with stream: true, and pass on each piece as it comes.');
    out.push('');
  } else if (verdict === 'short') { say('Everything was over at once. Ask for something longer, such as "write 300 words about the sea".'); out.push(''); }
  else if (verdict === 'refused' || verdict === 'empty') { if (about.tired) { say(`It said so after ${seconds(result.headed)}, which is how long ${about.tired.who} waits for the first byte. Answer at once with the headers and a comment (": ping" and an empty line), and then ask the model.`); out.push(''); } const text = (body?.text ?? '').trim().slice(0, 600); if (text) { say(text, '    '); out.push(''); } }

  for (const { text, quiet } of found.notes) if (!quiet || good) { const [head, ...rest] = wrap(text, room, '    ').split('\n'); out.push(`  ${quiet ? dim('i') : yellow('!')} ${head.trimStart()}`, ...rest); }
  if (found.notes.some(({ quiet }) => !quiet || good)) out.push('');
  return out.join('\n');
}

/** Everything, without the bytes. */
export const json = (found) => JSON.stringify({
  verdict: found.verdict, blame: found.blame && { ...found.blame, who: found.blame.who.map(({ key, name }) => ({ key, name })) }, path: [...found.people, found.app].filter(Boolean).map(({ key }) => key), notes: found.notes,
  runs: found.runs.map(({ key, label, result, body, about }) => ({ key, label, url: result.url, status: result.status, http: result.version, how: result.how, headers: result.headers, headersAt: Math.round(result.headed), firstPieceAt: Math.round(about.wait), firstWordAt: about.firstWord === null ? null : Math.round(about.firstWord), endAt: Math.round(result.end), longestSilence: Math.round(about.quiet), verdict: about.verdict, kind: body?.kind ?? null, family: body?.family ?? null, events: body?.events.length ?? 0, bytes: result.pieces.reduce((sum, { bytes }) => sum + bytes.length, 0), pieces: about.bursts.map(({ at, bytes, events }) => ({ at: Math.round(at), bytes, events })) })),
}, null, 2);
