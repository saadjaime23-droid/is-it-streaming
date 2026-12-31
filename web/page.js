import { APPS, PEOPLE } from '../src/path.js';
import esPeople from './people.es.js';
import { REPO, SITE, en, es } from './text.js';

const html = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const RUN = 'npx github:saadjaime23-droid/is-it-streaming';
const ORDER = ['nginx', 'next', 'express', 'fastapi', 'django', 'cloudflare', 'quick', 'apigw', 'lambda', 'php', 'rails', 'dotnet', 'apache', 'caddy', 'traefik', 'envoy', 'kong', 'azure', 'apim', 'iis', 'cloudfront', 'fastly', 'railway', 'google', 'litespeed', 'varnish'];

export function page(lang, report) {
  const t = lang === 'es' ? es : en, m = t.machine, base = lang === 'es' ? '../' : '', here = lang === 'es' ? `${SITE}es/` : SITE;
  const all = [...PEOPLE, ...APPS], people = ORDER.map((key) => all.find((each) => each.key === key)).map((each) => { const [name, fix, squeeze] = lang === 'es' ? esPeople[each.key] : [each.name, each.fix, each.squeeze]; return { ...each, name: name[0] === 'n' && each.key === 'nginx' ? name : name[0].toUpperCase() + name.slice(1), fix, squeeze }; });
  const lines = (text) => html(text).split('\n').map((line) => `<p>${line.trim()}</p>`).join('');
  const station = (key, body, extra = '') => `<li class="station" data-key="${key}"${extra}><h3>${m[key]}</h3>${body}</li>`;
  const lever = (key, code) => `<label class="lever"><input type="checkbox" data-lever="${key}"><i aria-hidden="true"></i><span>${code}</span></label><p class="kept" data-kept="${key}"></p>`;
  const words = { copy: t.copy, copied: t.copied, machine: m };
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
<meta name="description" content="${html(t.description)}">
<meta name="theme-color" content="#cfe3f1">
<link rel="canonical" href="${here}">
<link rel="alternate" hreflang="en" href="${SITE}">
<link rel="alternate" hreflang="es" href="${SITE}es/">
<link rel="alternate" hreflang="x-default" href="${SITE}">
<meta property="og:type" content="website">
<meta property="og:title" content="${html(t.heading)}">
<meta property="og:description" content="${html(t.description)}">
<meta property="og:url" content="${here}">
<meta property="og:image" content="${SITE}social-preview.png">
<meta property="og:image:width" content="1280">
<meta property="og:image:height" content="640">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${base}icon.svg" type="image/svg+xml">
<link rel="preload" href="${base}fonts/overpass.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}style.css">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'is-it-streaming', description: t.description, url: here, applicationCategory: 'DeveloperApplication', operatingSystem: 'Linux, macOS, Windows', offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, author: { '@type': 'Person', name: 'Jaime Saad', url: 'https://github.com/saadjaime23-droid' } })}</script>
</head>
<body>
<nav><b>is-it-streaming</b><a href="${REPO}">GitHub</a><a href="${lang === 'es' ? '../' : 'es/'}" hreflang="${lang === 'es' ? 'en' : 'es'}" lang="${lang === 'es' ? 'en' : 'es'}">${t.other}</a></nav>
<main>
<header><h1>${t.heading}</h1><p>${t.lead}</p></header>
<section class="machine" aria-label="${m.title}">
  <canvas id="pipes" aria-hidden="true"></canvas>
  <ol class="stations">
    ${station('model', `<p>${m.writes}</p>`)}
    ${station('app', lever('app', m.whole))}
    ${station('squeeze', lever('squeeze', `<code>${m.gzip}</code>`))}
    ${station('nginx', lever('nginx', `<code>${m.buffer}</code>`))}
    ${station('browser', `<div class="chat"><p class="mine">${m.question}</p><p class="answer" id="answer"></p></div>`)}
  </ol>
  <div class="controls">
    <fieldset><legend>${m.headers}</legend>
      <label class="lever"><input type="checkbox" data-lever="transform"><i aria-hidden="true"></i><code>Cache-Control: no-transform</code></label>
      <label class="lever"><input type="checkbox" data-lever="accel"><i aria-hidden="true"></i><code>X-Accel-Buffering: no</code></label></fieldset>
    <button type="button" id="again">${m.again}</button>
    <p id="state" role="status"></p>
  </div>
</section>
<section class="ask"><h2>${t.ask.heading}</h2><p>${t.ask.text}</p>
  <div class="command"><pre tabindex="0"><code id="command">${html(`${RUN} https://my.app/api/chat \\\n  --json '{"message": "Tell me a story"}'`)}</code></pre><button type="button" data-copy="command">${t.copy}</button></div>
  <p>${t.ask.out}</p><pre class="terminal" tabindex="0">${report}</pre></section>
<section class="how"><h2>${t.how.heading}</h2><ol>${t.how.steps.map(([title, text]) => `<li><h3>${title}</h3><p>${text.replace(/--direct/, '<code>--direct</code>')}</p></li>`).join('')}</ol><p>${t.how.more.replace(/JSON\.parse/, '<code>JSON.parse</code>')}</p></section>
<section class="trio"><h2>${t.trio.heading}</h2><p>${t.trio.text}</p><dl>${['Content-Type: text/event-stream', 'Cache-Control: no-cache, no-transform', 'X-Accel-Buffering: no'].map((name, i) => `<div><dt><code>${name}</code></dt><dd>${t.trio.why[i]}</dd></div>`).join('')}</dl></section>
<section class="who"><h2>${t.who.heading}</h2><p>${t.who.text}</p><div class="people">${people.map(({ key, name, fix, code, squeeze, read }) => `<details id="${key}"><summary>${html(name)}</summary>${fix ? lines(fix) : ''}${code ? `<pre tabindex="0"><code>${html(code)}</code></pre>` : ''}${squeeze ? `<h4>${t.who.squeeze}</h4>${lines(squeeze)}` : ''}${read ? `<p><a href="${read}">${new URL(read).hostname.replace(/^www\./, '')}</a></p>` : ''}</details>`).join('')}</div></section>
<section class="serve"><h2>${t.serve.heading}</h2><p>${t.serve.text}</p><div class="command"><pre tabindex="0"><code id="serve">${RUN} serve --port 3000</code></pre><button type="button" data-copy="serve">${t.copy}</button></div></section>
</main>
<footer><p>${t.foot} <a href="${REPO}">${t.code}</a></p><p>${t.made}</p></footer>
<script type="application/json" id="words">${JSON.stringify(words).replace(/</g, '\\u003c')}</script>
<script type="module" src="${base}app.js"></script>
</body>
</html>
`;
}

export const sitemap = (date) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${['', 'es/'].map((path) => `<url><loc>${SITE}${path}</loc><lastmod>${date}</lastmod><xhtml:link rel="alternate" hreflang="en" href="${SITE}"/><xhtml:link rel="alternate" hreflang="es" href="${SITE}es/"/></url>`).join('\n')}
</urlset>
`;
