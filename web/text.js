export const SITE = 'https://saadjaime23-droid.github.io/is-it-streaming/';
export const REPO = 'https://github.com/saadjaime23-droid/is-it-streaming';

export const en = {
  title: 'is-it-streaming: why does the AI answer arrive all at once?',
  description: 'At home the words appear one by one. In production there is a long silence and then the whole answer. This measures when each piece arrives, finds who holds it back, and tells you what to write to fix it.',
  heading: 'Why does the answer arrive all at once?',
  lead: 'At home the words appear one by one. In production there is a long silence, and then everything. Somebody on the way is keeping them. This finds out who.',
  copy: 'Copy', copied: 'Copied', other: 'Español',
  machine: {
    title: 'Try it: turn things on and off', again: 'Ask again',
    model: 'The model', app: 'Your app', squeeze: 'Compression', nginx: 'nginx', browser: 'The browser',
    writes: 'writes one word at a time', whole: 'waits for the whole answer', gzip: 'gzip', buffer: 'proxy_<wbr>buffering', kept: 'keeps % words', passes: 'lets them pass',
    headers: 'The app sends', waiting: 'Waiting…', question: 'Why is the sea salty?', first: 'First word at', none: 'Nothing yet',
    say: 'Rain dissolves a little salt out of the rocks, and the rivers carry it to the sea. The water goes back to the sky, and the salt stays.',
    good: 'The words arrive one by one.', bad: 'Everything arrived together. It was held by: %.',
  },
  ask: { heading: 'Ask your own server', text: 'It takes the same options as curl. You can also paste what the browser gives in Network, Copy, Copy as cURL.', out: 'Here nginx is in the middle, with its usual settings:' },
  how: {
    heading: 'How it finds out',
    steps: [['It looks at the clock', 'It writes down when each piece arrives, as a browser would see it. Not how fast the page is: whether the words come alone or in a crowd.'], ['It asks again in another way', 'If they come together, it repeats the question without compression. If now they come one by one, the compression was holding them. No guessing.'], ['It asks the app directly', 'With --direct, it compares the public address with the app itself. The one who holds the words is in between, or it is not.']],
    more: 'It also sees who hangs up in the middle and after how long, events cut in two that break JSON.parse, and silences that a proxy will not forgive.',
  },
  trio: { heading: 'Three headers that cure almost everybody', text: 'If your app sends these three, most of what is in between leaves the answer alone.', why: ['Many proxies only let this type through as it comes.', 'Nobody may compress it on the way.', 'nginx and Kong do not keep it in their buffers.'] },
  who: { heading: 'And if that is not enough', text: 'What to write for each one.', squeeze: 'If it is the compression' },
  serve: { heading: 'Is it your app or your proxy?', text: 'Put this one in the place of your app. It is known to stream well. If through your proxy it does not, your proxy is the one.' },
  foot: 'Free and open source, under the MIT license.', code: 'See the code on GitHub', made: 'Made in Mexico by Jaime Saad.',
};

export const es = {
  title: 'is-it-streaming: ¿por qué la respuesta de la IA llega de golpe?',
  description: 'En tu computadora las palabras aparecen una por una. En producción hay un silencio largo y luego la respuesta completa. Esto mide cuándo llega cada pedazo, encuentra quién lo detiene y te dice qué escribir para arreglarlo.',
  heading: '¿Por qué la respuesta llega de golpe?',
  lead: 'En tu computadora las palabras aparecen una por una. En producción hay un silencio largo, y luego todo junto. Alguien en el camino las está guardando. Esto averigua quién.',
  copy: 'Copiar', copied: 'Copiado', other: 'English',
  machine: {
    title: 'Pruébalo: prende y apaga cosas', again: 'Preguntar otra vez',
    model: 'El modelo', app: 'Tu app', squeeze: 'Compresión', nginx: 'nginx', browser: 'El navegador',
    writes: 'escribe una palabra a la vez', whole: 'espera la respuesta completa', gzip: 'gzip', buffer: 'proxy_<wbr>buffering', kept: 'guarda % palabras', passes: 'las deja pasar',
    headers: 'La app manda', waiting: 'Esperando…', question: '¿Por qué el mar es salado?', first: 'Primera palabra a los', none: 'Nada todavía',
    say: 'La lluvia disuelve un poco de sal de las rocas, y los ríos la llevan al mar. El agua regresa al cielo, y la sal se queda.',
    good: 'Las palabras llegan una por una.', bad: 'Todo llegó junto. Lo detuvo: %.',
  },
  ask: { heading: 'Pregúntale a tu servidor', text: 'Acepta las mismas opciones que curl. También puedes pegar lo que da el navegador en Red, Copiar, Copiar como cURL.', out: 'Aquí nginx está en medio, con su configuración de siempre:' },
  how: {
    heading: 'Cómo lo averigua',
    steps: [['Mira el reloj', 'Apunta cuándo llega cada pedazo, como lo vería un navegador. No qué tan rápida es la página: si las palabras vienen solas o en montón.'], ['Pregunta otra vez de otra manera', 'Si vienen juntas, repite la pregunta sin compresión. Si ahora llegan una por una, la compresión las detenía. Sin adivinar.'], ['Le pregunta directo a la app', 'Con --direct compara la dirección pública con la app misma. Quien guarda las palabras está en medio, o no.']],
    more: 'También ve quién cuelga a la mitad y después de cuánto, los eventos partidos en dos que rompen JSON.parse, y los silencios que un proxy no perdona.',
  },
  trio: { heading: 'Tres encabezados que curan a casi todos', text: 'Si tu app manda estos tres, casi todo lo que está en medio deja la respuesta en paz.', why: ['Muchos proxies solo dejan pasar este tipo como llega.', 'Nadie la puede comprimir en el camino.', 'nginx y Kong no la guardan en sus búferes.'] },
  who: { heading: 'Y si eso no alcanza', text: 'Qué escribir en cada caso.', squeeze: 'Si es la compresión' },
  serve: { heading: '¿Es tu app o tu proxy?', text: 'Pon esta en el lugar de tu app. Se sabe que manda bien por pedazos. Si a través de tu proxy no lo hace, el culpable es tu proxy.' },
  foot: 'Libre y de código abierto, con licencia MIT.', code: 'Ver el código en GitHub', made: 'Hecho en México por Jaime Saad.',
};
