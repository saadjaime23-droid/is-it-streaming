const $ = (id) => document.getElementById(id), words = JSON.parse($('words').textContent), m = words.machine;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = $('pipes'), pen = canvas.getContext('2d'), machine = canvas.parentElement;
const stations = [...document.querySelectorAll('.station')], levers = Object.fromEntries([...document.querySelectorAll('[data-lever]')].map((input) => [input.dataset.lever, input]));
const KEYS = stations.map((each) => each.dataset.key), LAST = KEYS.length - 1, text = m.say.split(' ');
levers.nginx.checked = true;

/** Does this one keep the words? The headers of the app can tell it not to. */
const holds = (key) => ({ app: levers.app.checked, squeeze: levers.squeeze.checked && !levers.transform.checked, nginx: levers.nginx.checked && !levers.accel.checked })[key] ?? false;

let ports = [], wide = true, ratio = 1, W = 0, H = 0;
function measure() {
  const box = machine.getBoundingClientRect();
  ratio = Math.min(2, devicePixelRatio || 1); W = box.width; H = box.height;
  canvas.width = W * ratio; canvas.height = H * ratio;
  wide = getComputedStyle(machine).getPropertyValue('--wide').trim() === '1';
  ports = stations.map((each) => { const { left, top, width, height } = each.getBoundingClientRect(); return wide ? { x: left - box.left + width / 2, y: 92, from: left - box.left, to: left - box.left + width } : { x: 27, y: top - box.top + 27, from: top - box.top, to: top - box.top + height }; });
}

// Each word goes from one station to the next. In a station that holds, it waits for the last one.
let flow = [], start = 0, last = 0, arrived = [], firstAt = null, over = false, frame = 0;
const PACE = 150;
function ask() {
  flow = text.map((word, i) => ({ word, i, at: 0, f: 0, born: 500 + i * PACE, state: 'unborn' }));
  start = last = performance.now(); arrived = []; firstAt = null; over = false;
  $('answer').textContent = ''; $('answer').classList.add('waiting'); $('answer').dataset.waiting = m.waiting;
  $('state').textContent = m.none; $('state').className = '';
  frame ||= requestAnimationFrame(tick);
}
const kept = (station) => flow.filter((each) => each.state === 'kept' && each.at === station);

function step(now, gone) {
  const time = now - start;
  for (const each of flow) if (each.state === 'unborn' && time > each.born) each.state = 'moving';
  for (const each of flow) {
    if (each.state !== 'moving') continue;
    const length = wide ? ports[each.at + 1].x - ports[each.at].x : ports[each.at + 1].y - ports[each.at].y;
    each.f += (gone * 0.42) / Math.max(60, length);
    if (each.f < 1) continue;
    each.at++; each.f = 0;
    if (each.at === LAST) {
      each.state = 'home'; arrived.push(each.word); firstAt ??= time;
      $('answer').classList.remove('waiting'); $('answer').textContent = arrived.join(' ');
    } else if (holds(KEYS[each.at])) each.state = 'kept';
  }
  for (let i = 1; i < LAST; i++) {
    const here = kept(i);
    if (!here.length) continue;
    // When everything that was still behind has come, or somebody opens the valve, all of them leave.
    const behind = flow.some((each) => each.at < i);
    if (!holds(KEYS[i]) || !behind) here.forEach((each, n) => { each.state = 'moving'; each.f = -n * 0.012; });
  }
  if (!over && arrived.length === flow.length) {
    over = true;
    const who = KEYS.filter(holds).map((key) => m[key]);
    const seconds = `${m.first} ${(firstAt / 1000).toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s.`;
    $('state').textContent = `${who.length ? m.bad.replace('%', who.join(', ')) : m.good} ${seconds}`;
    $('state').className = who.length ? 'bad' : 'good';
  } else if (!over && firstAt !== null && !$('state').textContent.startsWith(m.first)) $('state').textContent = `${m.first} ${(firstAt / 1000).toFixed(1)} s.`;
}

const BLUE = '#1c63b7', DEEP = '#0f2f52', WATER = '#ffffff', RED = '#cf1d4a', PALE = '#a9c9e2';
function draw() {
  pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.clearRect(0, 0, W, H);
  const [a, z] = [ports[0], ports[LAST]], thick = wide ? 30 : 22;
  // The pipe
  pen.lineCap = 'butt';
  for (const [width, color] of [[thick + 8, DEEP], [thick, PALE]]) { pen.strokeStyle = color; pen.lineWidth = width; pen.beginPath(); pen.moveTo(a.x, a.y); pen.lineTo(z.x, z.y); pen.stroke(); }
  // Where it is empty or full: the part before somebody who holds has water, the part after it does not.
  for (const each of flow) {
    if (each.state !== 'moving' || each.f < 0) continue;
    const from = ports[each.at], to = ports[each.at + 1], x = from.x + (to.x - from.x) * each.f, y = from.y + (to.y - from.y) * each.f;
    pen.fillStyle = BLUE; pen.beginPath(); pen.roundRect(x - 11, y - (wide ? 9 : 7), 22, wide ? 18 : 14, 5); pen.fill();
    pen.fillStyle = WATER; pen.fillRect(x - 6, y - 1.5, 5 + Math.min(7, each.word.length), 3);
  }
  // The stations: a box where the words are piled up when somebody keeps them
  ports.forEach((port, i) => {
    const key = KEYS[i], hold = holds(key), here = kept(i), size = wide ? 72 : 46, r = 12, x = port.x - size / 2, y = port.y - size / 2;
    pen.fillStyle = '#fff'; pen.strokeStyle = hold ? RED : DEEP; pen.lineWidth = wide ? 5 : 4;
    pen.beginPath(); pen.roundRect(x, y, size, size, r); pen.fill();
    if (here.length) {
      pen.save(); pen.beginPath(); pen.roundRect(x, y, size, size, r); pen.clip();
      const across = wide ? 4 : 3, w = size / across, rows = Math.ceil(text.length / across), h = size / rows;
      here.forEach((_, n) => { const row = Math.floor(n / across), column = n % across; pen.fillStyle = (row + column) % 2 ? RED : '#e4406a'; pen.fillRect(x + column * w + 1, y + size - (row + 1) * h + 1, w - 2, h - 1.5); });
      pen.restore();
    }
    pen.beginPath(); pen.roundRect(x, y, size, size, r); pen.stroke();
    if (!here.length) sign(key, port.x, port.y, wide ? 1 : 0.68, hold ? RED : DEEP, hold);
  });
}
/** A drawing for each station. */
function sign(key, x, y, k, color, hold) {
  pen.save(); pen.translate(x, y); pen.scale(k, k); pen.strokeStyle = pen.fillStyle = color; pen.lineWidth = 5; pen.lineCap = pen.lineJoin = 'round';
  const line = (...points) => { pen.beginPath(); points.forEach(([px, py], i) => (i ? pen.lineTo(px, py) : pen.moveTo(px, py))); pen.stroke(); };
  if (key === 'model') { for (const [px, py, r] of [[-12, 8, 5], [0, -10, 5], [13, 6, 5]]) { pen.beginPath(); pen.arc(px, py, r, 0, 7); pen.fill(); } line([-12, 8], [0, -10], [13, 6], [-12, 8]); }
  else if (key === 'browser') { pen.strokeRect(-19, -15, 38, 30); line([-19, -6], [19, -6]); }
  else if (hold) { pen.beginPath(); pen.arc(0, 0, 15, 0, 7); pen.stroke(); line([-10, 10], [10, -10]); } else { line([-15, 0], [14, 0]); line([4, -10], [15, 0], [4, 10]); }
  pen.restore();
}

function labels() {
  for (const key of ['app', 'squeeze', 'nginx']) {
    const n = kept(KEYS.indexOf(key)).length, hold = holds(key), say = hold ? m.kept.replace('%', n) : m.passes, tag = document.querySelector(`[data-kept=${key}]`);
    if (tag.textContent !== say) tag.textContent = say;
    tag.classList.toggle('red', hold);
  }
}
function tick(now) {
  const gone = Math.min(50, now - last);
  last = now;
  step(now, calm.matches ? gone * 6 : gone); draw(); labels();
  frame = over ? 0 : requestAnimationFrame(tick);
}
const repaint = () => { measure(); draw(); labels(); };
new ResizeObserver(repaint).observe(machine);
for (const input of Object.values(levers)) input.addEventListener('change', ask); // In real life too: a change is seen in the next answer.
$('again').addEventListener('click', ask);
measure();
// It begins when somebody can see it.
new IntersectionObserver(([entry], watcher) => { if (entry.isIntersecting) { watcher.disconnect(); ask(); } }, { threshold: 0.3 }).observe(machine);
draw(); labels();

document.addEventListener('click', async ({ target }) => {
  const key = target.dataset?.copy;
  if (!key) return;
  try { await navigator.clipboard.writeText($(key).textContent); target.textContent = words.copied; } catch { const range = document.createRange(); range.selectNodeContents($(key)); getSelection().removeAllRanges(); getSelection().addRange(range); }
  setTimeout(() => { target.textContent = words.copy; }, 1600);
});
// A link to one of the people opens it.
const open = () => { const found = location.hash && document.getElementById(location.hash.slice(1)); if (found?.tagName === 'DETAILS') found.open = true; };
addEventListener('hashchange', open); open();
