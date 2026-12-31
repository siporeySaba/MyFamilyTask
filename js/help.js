// הסברים של תקתוקי במסך ההורים: חלון קופץ עם טקסט והקלטה, וכפתור "?" קטן ליד כל נושא.
// match: טקסט מתוך הכותרת שלידה מוסיפים את הכפתור (פעם אחת בלבד בכל מסך). page: ברירת מחדל admin. ההקלטה: assets/help/<id>.mp3
export const HELP = [
  { id: 'welcome', title: 'ברוכים הבאים', text: 'היי! אני תקתוקי. ברוכים הבאים למסך ההורים. ליד כל נושא חשוב יש כפתור קטן עם סימן שאלה. לוחצים עליו, ואני מסביר.' },
  { id: 'agent', match: 'תנו לתקתוקי', title: 'תקתוקי עובד בשבילכם', text: 'כאן כותבים לי במשפט אחד מה לעשות, למשל: תסמן לדני שיעורי בית. אני מראה מה הבנתי, ושום דבר לא קורה עד שמאשרים.' },
  { id: 'report', match: 'הדוח השבועי', title: 'הדוח השבועי', text: 'זה הדוח השבועי. בכל יום שישי הוא מתחלף. רואים בו כמה כל ילד צבר והוציא, ואיזה משימות היו לו קשות. אפשר גם להדפיס אותו.' },
  { id: 'kid', title: 'הכרטיס של הילד', text: 'זה הכרטיס של הילד. לוחצים עליו ונפתחים הנקודות, המשימות של היום, שיעורי הבית והבונוסים.' },
  { id: 'points', title: 'הנקודות', text: 'יש שלושה מספרים. היום, זה מה שהילד צבר היום. יתרה, זה מה שאפשר לקנות איתו. וסך הכול, כל מה שצבר מההתחלה.' },
  { id: 'timed', match: 'משימות היום', title: 'משימות היום', text: 'כאן רואים את המשימות של היום. אפשר להפעיל טיימר בדקות, לנעול משימה, לפתוח אותה, לסמן שבוצעה, או לבטל סימון.' },
  { id: 'orders', match: 'מחנות ההפתעות', title: 'מחכה למסירה', text: 'כאן מחכות ההפתעות שהילד קנה בחנות. אחרי שנתתם לו אותן, לוחצים: נמסר.' },
  { id: 'redeem', match: 'מימוש תגמול –', title: 'מימוש תגמול', text: 'מימוש תגמול מוריד נקודות מהיתרה. בוחרים הפתעה מהרשימה, או כותבים כמה נקודות, ולוחצים על הכפתור.' },
  { id: 'grant', match: 'בונוס –', title: 'בונוס', text: 'רוצים לפרגן? כאן מוסיפים נקודות בונוס. הן נכנסות מיד ליתרה של הילד.' },
  { id: 'homework', match: 'שיעורי בית להיום', title: 'שיעורי בית', text: 'כאן כותבים את שיעורי הבית של היום. הילד רואה אותם במסך שלו.' },
  { id: 'goal', match: 'היעד המשפחתי', title: 'היעד המשפחתי', text: 'זה היעד המשפחתי. כשהילדים צוברים יחד מאה ועשרים נקודות, כל הבית מקבל פרס. אתם בוחרים מה הפרס.' },
  { id: 'stock', match: 'מלאי בחנות', title: 'מלאי בחנות', text: 'נגמר משהו בבית? מסמנים אותו ולוחצים: אזל מהמלאי. הילדים לא יוכלו לקנות אותו, עד שתחזירו אותו.' },
  { id: 'blessing', match: 'מילה מאבא ואמא', title: 'מילה מאבא ואמא', text: 'כאן כותבים מילה טובה מאבא ואמא. אפשר גם ללחוץ: הציעו לי משפט. היא מופיעה לכל הילדים במסך הראשי.' },
  { id: 'voice', match: 'הקול של תקתוקי', title: 'הקול של תקתוקי', text: 'כאן קובעים אם אני מדבר במסך הילדים, ומאיזו שעה בערב אני מזכיר להם משימות שלא סימנו.' },
  { id: 'devices', match: 'מכשירי ילדים', title: 'מכשירי ילדים', text: 'כאן מחברים את הטאבלט של הילדים. כותבים למי המכשיר, לוחצים: הוספת מכשיר, ומקלידים בטאבלט את הקוד שמקבלים.' },
  { id: 'referral', match: 'חבר מביא חבר', title: 'חבר מביא חבר', text: 'אהבתם? שתפו את הקוד שלכם עם חברים. על כל שלוש משפחות שמצטרפות ומשלמות, מקבלים חודש חינם.' },
  { id: 'pin', match: 'שינוי קוד הורים', title: 'קוד הורים', text: 'קוד ההורים פותח את מסך הניהול. כאן אפשר להחליף אותו. בחרו קוד שהילדים לא יודעים.' },
  { id: 'delete', match: 'מחיקת המשפחה', title: 'מחיקת המשפחה', text: 'זהירות! הכפתור כאן מוחק את המשפחה ואת כל הנתונים לתמיד. אי אפשר לשחזר.' },
  { id: 'nav', match: 'עוד באפשרותכם', title: 'עוד מסכים', text: 'כאן יש עוד מסכים: הוספת ילדים ומשימות, שינוי הפרסים בחנות, מחירון להדפסה ומדריך.' },
  { id: 'setup-welcome', page: 'setup', title: 'הגדרת המשפחה', text: 'כאן מגדירים את המשפחה: שם, ילדים ומשימות. אפשר לשנות הכול גם אחר כך.' },
  { id: 'setup-tasks', page: 'setup', match: 'בחירת משימות', title: 'בחירת משימות', text: 'לוחצים על משימה כדי לבחור אותה. לכל משימה קובעים נקודות, ואם רוצים, גם שעת נעילה ובונוס לזריזים.' },
  { id: 'setup-bonus', page: 'setup', match: 'ליום מלא', title: 'בונוס יום מלא', text: 'בונוס יום מלא ניתן כשהילד מסיים את כל המשימות של היום.' },
  { id: 'catalog-welcome', page: 'catalog', title: 'החנות והמשימות שלי', text: 'כאן מתאימים את החנות והמשימות למשפחה שלכם. בסוף לוחצים על שמירה.' },
  { id: 'catalog-shop', page: 'catalog', match: 'חנות ההפתעות', title: 'חנות ההפתעות', text: 'לכל הפתעה כותבים שם, אימוג׳י ומחיר בנקודות. אפשר למחוק, להוסיף פריט חדש, או לחזור לחנות המקורית.' },
  { id: 'catalog-tasks', page: 'catalog', match: 'משימות משלי', title: 'משימות משלי', text: 'חסרה משימה ברשימה? מוסיפים אותה כאן, ואחר כך בוחרים אותה לכל ילד.' },
  { id: 'print', page: 'print', title: 'מחירון להדפסה', text: 'זה המחירון של החנות. מדפיסים ותולים בבית, כדי שהילדים יראו למה הם חוסכים.' },
];

const byId = id => HELP.find(h => h.id === id);
const asset = p => new URL('../assets/' + p, import.meta.url).href;
const SEEN = 'tk-help-';

if (typeof document !== 'undefined') {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../css/help.css', import.meta.url).href;
  document.head.append(link);
}
let audio;

const stop = () => { audio?.pause(); audio = null; };

export function openHelp(id, { autoplay = true } = {}) {
  const h = byId(id);
  if (!h) return;
  stop();
  document.querySelector('dialog.tk-help')?.remove();
  const d = document.createElement('dialog');
  d.className = 'tk-help';
  d.innerHTML = `
    <img src="${asset('taktuki/s/wave.png')}" alt="" width="110" height="110">
    <h3></h3><p></p>
    <div class="tk-help-actions">
      <button type="button" class="btn" data-play></button>
      <button type="button" class="btn ghost" data-close>הבנתי</button>
    </div>`;
  d.querySelector('h3').textContent = h.title;
  d.querySelector('p').textContent = h.text;
  const play = d.querySelector('[data-play]');
  const label = on => { play.textContent = on ? '⏸️ עצירה' : '▶️ שמעו את תקתוקי'; };
  label(false);
  const start = () => {
    stop();
    const a = audio = new Audio(asset(`help/${id}.mp3`));
    a.onended = a.onpause = () => label(false);
    // דפדפן עלול לחסום ניגון אוטומטי; אז נשאר כפתור ההשמעה
    a.play().then(() => label(true)).catch(() => label(false));
  };
  play.onclick = () => audio && !audio.paused ? stop() : start();
  d.querySelector('[data-close]').onclick = () => d.close();
  d.onclick = e => { if (e.target === d) d.close(); };
  d.onclose = () => { stop(); d.remove(); };
  document.body.append(d);
  d.showModal();
  if (autoplay) start();
}

export const helpButton = id => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tk-q';
  b.dataset.help = id;
  b.textContent = '?';
  b.setAttribute('aria-label', 'הסבר: ' + byId(id).title);
  // בתוך כותרת של חלונית: לא לפתוח או לסגור אותה
  b.onclick = e => { e.preventDefault(); e.stopPropagation(); openHelp(id); };
  return b;
};

// מוסיף כפתורי "?" אחרי כל ציור של המסך (בטוח להריץ שוב ושוב). כל נושא מקבל כפתור אחד,
// כך שבכרטיסי הילדים הכפתורים מופיעים רק אצל הראשון.
export function addHelp(root, page = 'admin') {
  const put = (el, id) => { if (el && !root.querySelector(`.tk-q[data-help="${id}"]`)) el.append(helpButton(id)); };
  const titles = [...root.querySelectorAll('h2, summary, label, .pts-box-title, .adm-orders-title')]
    .filter(el => !el.closest('.stock-grid, .report > div'));
  for (const h of HELP) {
    if (!h.match || (h.page || 'admin') !== page) continue;
    const el = titles.find(t => t.textContent.includes(h.match));
    if (el) put(el.querySelector(':scope > .kid-title') || el, h.id);
  }
  // ליד כותרת המסך: לשמוע שוב את ההסבר שקפץ בכניסה הראשונה
  put(root.querySelector('.tk-hero h1'), page === 'admin' ? 'welcome' : page + '-welcome');
  if (page !== 'admin') return;
  const first = [...root.querySelectorAll('.kid-panel.adm')].find(p => !['agent', 'report', 'stock', 'tip'].includes(p.dataset.id));
  if (!first) return;
  put(first.querySelector(':scope > summary > .kid-title'), 'kid');
  put(first.querySelector('.points-row'), 'points');
}

// חלון הפתיחה של כל מסך, פעם אחת בלבד
export function welcomeOnce(id = 'welcome') {
  const key = SEEN + id;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, '1');
  } catch { return; }
  openHelp(id);
}
