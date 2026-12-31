// Understands a curl command, such as the one that the browser gives in Network > Copy > Copy as cURL.
import fs from 'node:fs';

const LONG = { '--request': 'X', '--header': 'H', '--data': 'd', '--data-ascii': 'd', '--data-raw': 'raw', '--data-binary': 'bin', '--data-urlencode': 'enc', '--json': 'json', '--user': 'u', '--user-agent': 'A', '--referer': 'e', '--cookie': 'b', '--url': 'url', '--insecure': 'k', '--get': 'G', '--head': 'I', '--http1.1': '1', '--http1.0': '1', '--http2': '2', '--resolve': 'resolve', '--oauth2-bearer': 'bearer' };
const TAKES = new Set(['X', 'H', 'd', 'raw', 'bin', 'enc', 'json', 'u', 'A', 'e', 'b', 'url', 'resolve', 'bearer']);
// They ask for something of theirs, and it does not change the request.
const IGNORED = new Set(['--output', '--max-time', '--connect-timeout', '--write-out', '--retry', '--retry-delay', '--cacert', '--limit-rate', '--trace', '--trace-ascii', '--stderr', '--dump-header', '--cookie-jar', '--max-redirs', '--ciphers', '--proxy']);
const SHORT_IGNORED = 'omwDcCx';

/** { url, method, headers, body, insecure, version, resolve } from the words after "curl". */
export function curl(words, read = (file) => fs.readFileSync(file === '-' ? 0 : file, 'utf8')) {
  const out = { url: null, method: null, headers: {}, body: null, insecure: false, version: null, resolve: null };
  const header = (name, value) => { const old = Object.keys(out.headers).find((each) => each.toLowerCase() === name.toLowerCase()); if (old) delete out.headers[old]; if (value !== '') out.headers[name] = value; };
  const missing = (name, value) => { if (!Object.keys(out.headers).some((each) => each.toLowerCase() === name.toLowerCase())) out.headers[name] = value; };
  let data = [], get = false, json = false;
  const from = (text, strip) => (text.startsWith('@') ? (strip ? read(text.slice(1)).replace(/[\r\n]/g, '') : read(text.slice(1))) : text);
  const use = (flag, value) => {
    if (flag === 'X') out.method = value;
    else if (flag === 'H') { const at = value.indexOf(':'); if (at > 0) header(value.slice(0, at).trim(), value.slice(at + 1).trim()); }
    else if (flag === 'd') data.push(from(value, true));
    else if (flag === 'bin') data.push(from(value, false));
    else if (flag === 'raw') data.push(value);
    else if (flag === 'json') { data.push(from(value, false)); json = true; }
    else if (flag === 'enc') { const at = value.indexOf('='); data.push(at > 0 ? `${value.slice(0, at)}=${encodeURIComponent(value.slice(at + 1))}` : encodeURIComponent(value.replace(/^=/, ''))); }
    else if (flag === 'u') header('Authorization', `Basic ${Buffer.from(value).toString('base64')}`);
    else if (flag === 'bearer') header('Authorization', `Bearer ${value}`);
    else if (flag === 'A') header('User-Agent', value);
    else if (flag === 'e') header('Referer', value);
    else if (flag === 'b') header('Cookie', value);
    else if (flag === 'url') out.url = value;
    else if (flag === 'k') out.insecure = true;
    else if (flag === 'G') get = true;
    else if (flag === 'I') out.method = 'HEAD';
    else if (flag === '1' || flag === '2') out.version = flag;
    else if (flag === 'resolve') out.resolve = value.split(':').slice(2).join(':') || null;
  };
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    // The line breaks of a command that somebody pasted.
    if (!word.trim() || word === '\\' || word === '^') continue;
    if (word.startsWith('--')) {
      const [name, value] = word.includes('=') && !LONG[word] ? [word.slice(0, word.indexOf('=')), word.slice(word.indexOf('=') + 1)] : [word];
      if (LONG[name]) use(LONG[name], TAKES.has(LONG[name]) ? value ?? words[++i] ?? '' : undefined);
      else if (IGNORED.has(name) && value === undefined) i++;
    } else if (/^-\w/.test(word)) {
      for (let at = 1; at < word.length; at++) {
        const flag = word[at];
        if (TAKES.has(flag) || SHORT_IGNORED.includes(flag)) { const rest = word.slice(at + 1); const value = rest || words[++i] || ''; if (TAKES.has(flag)) use(flag, value); break; }
        if ('kGI'.includes(flag)) use(flag);
      }
    } else out.url ??= word;
  }
  if (!out.url) return out;
  if (!/^https?:\/\//i.test(out.url)) out.url = `http://${out.url}`;
  if (data.length) {
    const body = data.join('&');
    if (get) out.url += (out.url.includes('?') ? '&' : '?') + body;
    else { out.body = body; missing('Content-Type', json ? 'application/json' : 'application/x-www-form-urlencoded'); if (json) missing('Accept', 'application/json'); }
  }
  out.method ??= out.body === null ? 'GET' : 'POST';
  return out;
}
