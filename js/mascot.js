// תקתוקי: הדמות שמלווה את הילד במסך. פינה קבועה, מגיבה לסימון משימה, לנעילה, לטעות ולחנות.
const BASE = new URL('../assets/taktuki/s/', import.meta.url).href;
const POSES = ['idle', 'wave', 'run', 'focus', 'cheer', 'gift', 'stop', 'message', 'oops'];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

let el = null, img = null, bub = null, restPose = 'idle', tBubble = 0, tRest = 0;

const CHEERS = ['תיקתקתי!', 'כל הכבוד!', 'יפה מאוד!', 'איזה כיף!', 'וואו, זריז!', 'ככה עושים!'];
export const pickCheer = () => CHEERS[Math.floor(Math.random() * CHEERS.length)];

export const EVENING_MSG = 'יש לך עדיין משימות שלא סימנת, לא חבל?';
export const MORNING_MSG = 'בוקר טוב! מה מתחילים?';
export const ALL_DONE_MSG = 'וואו, סיימת את כל המשימות! איזה כיף לראות!';

// ההקלטה של כל משפט: assets/help/k-<id>.mp3. המפתח הוא המשפט בלי אימוג'י.
const VOICE = {
  'היי! מי משחק היום?': 'hello', 'ממשיכים! איזו משימה עכשיו?': 'continue', 'קדימה, בואו נתחיל! איזו משימה קודם?': 'start',
  'רגע, הזמן עומד להיגמר! קדימה!': 'hurry', 'יום מלא! קיבלת בונוס': 'fullbonus',
  'תיקתקתי!': 'cheer1', 'כל הכבוד!': 'cheer2', 'יפה מאוד!': 'cheer3', 'איזה כיף!': 'cheer4', 'וואו, זריז!': 'cheer5', 'ככה עושים!': 'cheer6',
  'הזמן למשימה הזאת נגמר אפשר לבקש מאבא או אמא לפתוח': 'locked',
  'המנוי הסתיים, ולכן אני לא יכול לשמור. ספרו להורים': 'expired', 'אופס, לא נשמר. בדקו את האינטרנט': 'offline',
  'יש לך מה לקנות! מה נבחר?': 'shop', 'אוספים נקודות וקונים הפתעה!': 'save',
  [EVENING_MSG]: 'evening', [ALL_DONE_MSG]: 'alldone', [MORNING_MSG]: 'morning',
};
const voiceOf = text => String(text).startsWith('⚡') ? 'early'
  : VOICE[String(text).replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim()];

let audio = null, lastText = '', voiceOn = true;
// ההורים יכולים לכבות את הקול ממסך הניהול
export function setVoice(on) { voiceOn = on; if (!on) audio?.pause(); }
export function speak(text) {
  const id = voiceOf(text);
  audio?.pause();
  if (!id || !voiceOn) return;
  audio = new Audio(new URL(`../assets/help/k-${id}.mp3`, import.meta.url).href);
  audio.play().catch(() => {}); // דפדפן שחוסם ניגון: הטקסט עדיין בבועה
}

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
  // לחיצה על תקתוקי: אומר בקול את מה שכתוב בבועה; אם אין בועה, מעודד
  el.addEventListener('click', () => {
    const text = bub.classList.contains('on') ? lastText : pickCheer();
    say(Math.random() < .5 ? 'wave' : 'cheer', text, 3200);
    speak(text);
  });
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
  audio?.pause();
  if (el) { el.remove(); el = img = bub = null; }
}

function hideBubble() { if (bub) bub.classList.remove('on'); }

// אומר משהו בתנוחה מסוימת, ואחרי זמן חוזר לתנוחת המנוחה
export function say(pose, text, ms = 2400) {
  if (!el) return;
  setPose(pose);
  if (text) { lastText = text; bub.textContent = text; bub.classList.add('on'); }
  clearTimeout(tBubble); clearTimeout(tRest);
  tBubble = setTimeout(hideBubble, ms);
  tRest = setTimeout(() => setPose(restPose), ms + 300);
}

export function mascotMounted() { return !!el; }
