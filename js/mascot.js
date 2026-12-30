// תקתוקי: הדמות שמלווה את הילד במסך. פינה קבועה, מגיבה לסימון משימה, לנעילה, לטעות ולחנות.
const BASE = new URL('../assets/taktuki/s/', import.meta.url).href;
const POSES = ['idle', 'wave', 'run', 'focus', 'cheer', 'gift', 'stop', 'message', 'oops'];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let el = null, img = null, bub = null, restPose = 'idle', tBubble = 0, tRest = 0;

const CHEERS = ['תיקתקתי!', 'כל הכבוד!', 'יפה מאוד!', 'איזה כיף!', 'וואו, זריז!', 'ככה עושים!'];
export const pickCheer = () => CHEERS[Math.floor(Math.random() * CHEERS.length)];

export function preloadMascot() {
  POSES.forEach(p => { const i = new Image(); i.src = BASE + p + '.png'; });
}

function build() {
  el = document.createElement('div');
  el.id = 'tk';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'תקתוקי');
  el.innerHTML = '<div class="tk-bubble" id="tk-bubble" aria-live="polite"></div><img id="tk-img" alt="" draggable="false">';
  img = el.querySelector('#tk-img');
  bub = el.querySelector('#tk-bubble');
  el.addEventListener('click', () => say(Math.random() < .5 ? 'wave' : 'cheer', pickCheer(), 1800));
  document.body.appendChild(el);
}

function setPose(p) {
  if (!img) return;
  img.src = BASE + p + '.png';
  if (!reduce) { img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop'); }
}

// מציג את הדמות במסך (אם כבר מוצגת, רק משנה תנוחת מנוחה)
// dock: אלמנט שבו תקתוקי עומד כחלק מהדף (למשל ליד הבאנר); בלי dock הוא צף בפינה
export function mountMascot(pose = 'idle', text = '', ms = 3200, dock = null) {
  if (!el) build();
  const home = dock || document.body;
  if (el.parentNode !== home) home.appendChild(el);
  el.classList.toggle('docked', !!dock);
  restPose = pose;
  clearTimeout(tRest);
  setPose(pose);
  if (text) say(pose, text, ms); else hideBubble();
}

export function unmountMascot() {
  clearTimeout(tBubble); clearTimeout(tRest);
  if (el) { el.remove(); el = img = bub = null; }
}

function hideBubble() { if (bub) bub.classList.remove('on'); }

// אומר משהו בתנוחה מסוימת, ואחרי זמן חוזר לתנוחת המנוחה
export function say(pose, text, ms = 2400) {
  if (!el) return;
  setPose(pose);
  if (text) { bub.textContent = text; bub.classList.add('on'); }
  clearTimeout(tBubble); clearTimeout(tRest);
  tBubble = setTimeout(hideBubble, ms);
  tRest = setTimeout(() => setPose(restPose), ms + 300);
}

export function mascotMounted() { return !!el; }
